import { spallMaterial, tornFragments } from './spall';
import { RAIL_STREAK, explosionSize, explosionSmoke, impactSize, impactSparks, pointDefenceBrightness, tracerColour, tracerShown, tracerSize } from './visualWeight';
import * as THREE from 'three';
import { Rng } from '@/core/rng';
import { KM } from './geometry';
import { HullBarriers } from './barriers';
import { breakupVelocity } from './breakup';
import { FragmentBatch, SparkBatch } from './effectBatches';
import { NuclearDetonations, planDetonation, type DetonationMoment } from './nuclear';
import { Wrecks } from './wrecks';
import { eclipseEnabled } from './eclipse';

/**
 * Pooled visual effects: tracer projectiles, beams, impact flashes, barrier
 * shimmer, explosions (sprite bursts + debris) and point-defence laser
 * flashes. Everything is driven from simulation events and state, so the
 * visuals never disagree with the results.
 */

function radialTexture(inner: string, mid: string, outer: string, size = 128): THREE.CanvasTexture {
  const c = document.createElement('canvas');
  c.width = c.height = size;
  const ctx = c.getContext('2d')!;
  const g = ctx.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  g.addColorStop(0, inner);
  g.addColorStop(0.12, mid);
  g.addColorStop(0.45, outer.replace(/[\d.]+\)$/, '0.18)'));
  g.addColorStop(1, outer);
  ctx.fillStyle = g;
  ctx.fillRect(0, 0, size, size);
  return new THREE.CanvasTexture(c);
}

interface Spark {
  /** Which batch draws it: one per texture, plus one that ignores depth. */
  batch: number;
  pos: THREE.Vector3;
  vel: THREE.Vector3;
  life: number;
  maxLife: number;
  startScale: number;
  endScale: number;
  profile: 'trail' | 'cloud' | 'glow';
  /** Linear colour. */
  r: number; g: number; b: number;
}

/** A generic debris fragment, drawn through an instanced batch of its shape. */
interface Fragment {
  span: number;
  stretch: number;
  shape: number;
  pos: THREE.Vector3;
  rotation: THREE.Euler;
  scale: number;
  vel: THREE.Vector3;
  spin: THREE.Vector3;
  life: number;
}

/** Loose plating in flight at once: past this a new piece is not thrown. */
const MAX_FRAGMENTS = 700;

/**
 * How long a piercing round's lance is drawn: `full` at most, and no longer than the way the round has flown
 * (`speed` in render units a second; its age is read from what is left of the life it was fired with).
 */
export function railStreak(full: number, speed: number, ttl: number | undefined, weapon: { range?: number; projectileSpeed?: number }): number {
  if (ttl === undefined || !weapon.range || !weapon.projectileSpeed) return full;
  const flown = Math.max(0, (weapon.range * 1.6) / weapon.projectileSpeed + 0.5 - ttl) * speed;
  return Math.max(0.05, Math.min(full, flown));
}

/**
 * The shape a round in flight is drawn as: a bolt one unit long and a tenth across, pointed ahead (+z) with its
 * widest part a fifth of the way back from its point and a long tail drawn to nothing. (It was a square stick.)
 */
export function boltGeometry(): THREE.BufferGeometry {
  const w = 0.05, shoulder = 0.3;
  const position = new Float32Array([0, 0, 0.5, w, 0, shoulder, 0, w, shoulder, -w, 0, shoulder, 0, -w, shoulder, 0, 0, -0.5]);
  const index = [0, 1, 2, 0, 2, 3, 0, 3, 4, 0, 4, 1, 5, 2, 1, 5, 3, 2, 5, 4, 3, 5, 1, 4];
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Use the existing instanced bolt and its exact simulation-owned tip.
 * The colour comes from the battery, the hottest part sits just aft of
 * the tip and the trail cools as it falls behind the round. */
function burnTracer(shader: {vertexShader: string; fragmentShader: string}): void {
  const vary = 'varying vec2 vBurn;\n';
  shader.vertexShader = vary + shader.vertexShader.replace('#include <project_vertex>', `#include <project_vertex>
    mat4 bolt = modelViewMatrix * instanceMatrix;
    vec3 side = cross(bolt[2].xyz, bolt[3].xyz);
    vec3 radial = mat3(bolt) * vec3(position.xy, 0.);
    vBurn = vec2(position.z + .5, dot(side, radial) / max(1.e-8, .05 * length(side) * length(bolt[0].xyz)));
  `);
  shader.fragmentShader = vary + shader.fragmentShader.replace('#include <opaque_fragment>', `
    float hot = smoothstep(.61,.95,vBurn.x);
    float line = exp2(-7. * vBurn.y * vBurn.y);
    float body = .23 + 1.43 * line + hot * .83;
    outgoingLight = mix(outgoingLight, vec3(1.), hot * .46) * body;
    diffuseColor.a *= smoothstep(.0, .71, vBurn.x);
    #include <opaque_fragment>
  `);
}

// Use the torus as a carrier for a thin, fragmented front of luminous
// vapour. Vary width in hull space rather than drawing two solid hoops.
function vapourArc(shader: {vertexShader:string; fragmentShader:string}): void {
  const varying = 'varying vec2 vArc;\n';
  shader.vertexShader = varying + shader.vertexShader.replace('#include <begin_vertex>', `
    #include <begin_vertex>
    vArc = uv;
    float a = uv.x*6.2831853;
    transformed.xy *= 1.0 + .015*sin(9.*a) + .009*sin(19.*a);
  `);
  shader.fragmentShader = varying + shader.fragmentShader.replace('#include <opaque_fragment>', `
    float a = vArc.x * 6.2831853;
    float materialMask = .34 + .22*sin(7.*a + .4) + .24*sin(17.*a) + .2*cos(41.*a);
    float hot = smoothstep(.18,.86,materialMask);
    float w = cos(6.2831853*vArc.y) + .13*sin(a*26.);
    float front = .29*exp2(-4.*w*w) + .77*exp2(-30.*w*w);
    diffuseColor.a *= front * (.11+hot*.89);
    outgoingLight *= mix(vec3(.35,.4,.78), vec3(.84,.92,1.2), hot);
    #include <opaque_fragment>
  `);
}

/** A missile's point of light: its radius in render units, its scale at a distance, and the widest it is drawn as an angle (radians). */
const MISSILE_RADIUS = 0.12, MISSILE_SCALE = 2.2, MISSILE_ANGLE = 0.006;
/** The scale a missile is drawn at from `distance` away (render units): never wider than MISSILE_ANGLE. */
export function missileScale(distance: number): number {
  return Math.min(MISSILE_SCALE, Math.max(0.02, (distance * MISSILE_ANGLE) / MISSILE_RADIUS));
}

/** How a beam is drawn: the Reapers' red, the Collectors' yellow, or a Thanix gun's blue. */
export type BeamLook = 'thanix' | 'reaper_beam' | 'collector';
export class EffectsSystem {
  readonly group = new THREE.Group();
  private readonly eclipse = eclipseEnabled();
  private readonly rng = new Rng('fx');
  private readonly flashTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,220,160,0.7)', 'rgba(255,120,40,0)');
  private readonly fireTex = radialTexture('rgba(255,250,230,1)', 'rgba(255,150,60,0.8)', 'rgba(120,30,10,0)');
  private readonly smokeTex = radialTexture('rgba(80,80,90,0.9)', 'rgba(40,40,50,0.5)', 'rgba(0,0,0,0)');
  private readonly blueTex = radialTexture('rgba(220,240,255,1)', 'rgba(120,180,255,0.7)', 'rgba(40,80,200,0)');
  private readonly redTex = radialTexture('rgba(255,240,230,1)', 'rgba(255,80,40,0.8)', 'rgba(120,10,0,0)');

  private sparks: Spark[] = [];
  /** Pieces of the destroyed ship's own model. Generic fragments are in `fragments`. */
  private fragments: Fragment[] = [];
  readonly barriers = new HullBarriers();
  /** One batch per spark texture, then one for the HADES core, which shows through hulls. */
  private readonly sparkTextures = [this.flashTex, this.fireTex, this.smokeTex, this.blueTex, this.redTex];
  private readonly sparkBatches = [...this.sparkTextures.map(texture => new SparkBatch(texture, true, 1024,
    this.eclipse && (texture === this.fireTex || texture === this.redTex || texture === this.smokeTex))),
    new SparkBatch(this.blueTex, false)];
  private readonly sparkColour = new THREE.Color();
  private nuclearRings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; life: number; size: number; span: number }[] = [];
  private ringPool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly nuclearRingGeometry = this.eclipse ? new THREE.TorusGeometry(1, .034, 8, 160) : new THREE.TorusGeometry(1, 0.025, 5, 64);
  get nuclearRingCount(): number { return this.nuclearRings.length; }
  /** Nuclear detonations: flash, vapour, light through plating (nuclear.ts). One draw call for all of them, two with light inside hulls. */
  readonly nuclear = new NuclearDetonations();
  /** What is left of destroyed hulls: torn sections and whole pieces, drifting, cooling and crumbling (wrecks.ts). */
  readonly wrecks = new Wrecks({
    ember: (position, velocity, life, size, colour) => this.spark(position, velocity, life, size, size * 0.15, this.fireTex, colour),
    shard: (position, velocity, size, life) => this.shard(position, velocity, size, life),
    fireball: (position, size, drift) => this.secondary(position, size, drift),
    blast: (position, size, drift, reaper) => this.fireballOf(position, size, reaper, drift, 1),
    busy: () => this.sparks.length / 900,
  });
  /** Told of each detonation at the moment it goes off (a penetrator's is a beat after its strike). */
  onDetonation?: (moment: DetonationMoment) => void;

  // Tracers (instanced).
  private readonly tracerMax = 1024;
  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracerColour = new THREE.Color();
  private readonly tracerDummy = new THREE.Object3D();
  private readonly tracerAxis = new THREE.Vector3();

  // Beams.
  private readonly beamPool: { core: THREE.Mesh; glow: THREE.Mesh; impact: THREE.Sprite }[] = [];
  private readonly beamGeometry = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  private readonly beamMid = new THREE.Vector3();
  private readonly beamCoreMatReaper = new THREE.MeshBasicMaterial({ color: 0xfff0e0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatReaper = new THREE.MeshBasicMaterial({ color: 0xff1738, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  // The Collectors' particle beam: a hot yellow, as it is seen cutting the first Normandy apart.
  private readonly beamCoreMatCollector = new THREE.MeshBasicMaterial({ color: 0xfffbe0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatCollector = new THREE.MeshBasicMaterial({ color: 0xffb21e, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamCoreMatThanix = new THREE.MeshBasicMaterial({ color: 0xf0f8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatThanix = new THREE.MeshBasicMaterial({ color: 0x4fa0ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });

  // Point defence lines.
  private readonly pdGeometry = new THREE.BufferGeometry();
  private readonly pdPositions = new Float32Array(512 * 6);
  private readonly pdColors = new Float32Array(512 * 6);
  private readonly pdLines: THREE.LineSegments;

  // Missiles (instanced points).
  private readonly missileMesh: THREE.InstancedMesh;

  private readonly debrisGeo = tornFragments();
  private readonly debrisTint = new THREE.Color();
  private readonly pieceBox = new THREE.Box3();
  private readonly pieceCentre = new THREE.Vector3();
  private readonly debrisMat = spallMaterial();
  private readonly fragmentBatches = this.debrisGeo.map(geometry => new FragmentBatch(geometry, this.debrisMat, this.group));
  private readonly fragmentDummy = new THREE.Object3D();
  private readonly sprayOut = new THREE.Vector3();

  /** Point light reused for the biggest explosions. */
  readonly flashLight = new THREE.PointLight(0xffa060, 0, 400 * KM, 1.5);
  private flashLightLife = 0;

  constructor() {
    this.beamGeometry.rotateX(Math.PI / 2);
    const tracerGeo = boltGeometry();
    // White, tinted for each round: amber for a slug, blue to violet for a round with a blast (see tracerColour).
    const tracerMat = new THREE.MeshBasicMaterial({ color: 0xffffff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    if (this.eclipse) tracerMat.onBeforeCompile = burnTracer;
    this.tracerMesh = new THREE.InstancedMesh(tracerGeo, tracerMat, this.tracerMax);
    this.tracerMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.tracerMesh.frustumCulled = false;
    this.tracerMesh.count = 0;
    this.group.add(this.tracerMesh);

    this.pdGeometry.setAttribute('position', new THREE.BufferAttribute(this.pdPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.pdGeometry.setAttribute('color', new THREE.BufferAttribute(this.pdColors, 3).setUsage(THREE.DynamicDrawUsage));
    this.pdLines = new THREE.LineSegments(this.pdGeometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.pdLines.frustumCulled = false;
    this.pdGeometry.setDrawRange(0, 0);
    this.group.add(this.pdLines);

    const mGeo = new THREE.SphereGeometry(MISSILE_RADIUS, 10, 6);
    const mMat = new THREE.MeshBasicMaterial({ color: 0x9fd0ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
    this.missileMesh = new THREE.InstancedMesh(mGeo, mMat, 512);
    this.missileMesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    this.missileMesh.frustumCulled = false;
    this.missileMesh.count = 0;
    this.group.add(this.missileMesh);

    this.group.add(this.flashLight, this.barriers.group, this.barriers.illumination, this.nuclear.group, this.wrecks.group);
    this.nuclear.onDetonation = (moment) => this.detonated(moment);
    for (const batch of this.sparkBatches) this.group.add(batch.mesh);
  }

  // ------------------------------------------------------------ primitives

  /**
   * Add a spark to its batch. It is drawn from this frame on: `shownScale` is its size until the first update.
   * `batch` is the index of its texture in `sparkTextures`, or the last batch for one that ignores depth.
   */
  private addSpark(batch: number, pos: THREE.Vector3, vel: THREE.Vector3, life: number, shownScale: number, startScale: number, endScale: number, color: number): void {
    const c = this.sparkColour.setHex(color);
    const burning = this.sparkTextures[batch] === this.fireTex || this.sparkTextures[batch] === this.redTex;
    const profile = this.eclipse && (burning || this.sparkTextures[batch] === this.smokeTex) && life > .32
      ? (endScale > startScale ? 'cloud' : 'trail') : 'glow';
    this.sparks.push({ batch, pos: pos.clone(), vel, life, maxLife: life, startScale, endScale, profile, r: c.r, g: c.g, b: c.b });
    const target = this.sparkBatches[batch];
    target.push(pos.x, pos.y, pos.z, shownScale, c.r, c.g, c.b, this.eclipse ? this.nuclear.flashScale : 1,
      profile === 'glow' ? undefined : vel, 0, life, profile === 'cloud');
    target.commit();
  }

  private spark(pos: THREE.Vector3, vel: THREE.Vector3, life: number, startScale: number, endScale: number, tex: THREE.Texture, color: number): void {
    if (this.sparks.length > 900) return;
    this.addSpark(this.sparkTextures.indexOf(tex as THREE.CanvasTexture), pos, vel, life, startScale, startScale, endScale, color);
  }

  // ------------------------------------------------------------ event hooks

  /** Muzzle flash for a mass accelerator shot. */
  muzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, size: number, reaper = false): void {
    this.spark(pos, dir.clone().multiplyScalar(size * 2), 0.1, size * 0.5, size * 1.3, reaper ? this.redTex : this.flashTex, 0xffffff);
  }

  /** Impact: barrier hit shimmer or hull hit sparks. */
  impact(pos: THREE.Vector3, barrierDamage: number, hullDamage: number, targetRadiusUnits: number, targetPos: () => THREE.Vector3 | undefined, damageType: string, glancing = false): void {
    const total = barrierDamage + hullDamage;
    if(glancing){
      // Glancing rounds leave a short grazing flare. Avoid using the same
      // large impact cloud as a direct HADES/NOVA penetration.
      const size=Math.min(1.6,.24+Math.sqrt(total)*.016);
      this.spark(pos,new THREE.Vector3(),.13,size*.4,size*1.1,
        hullDamage <= 0 ? this.blueTex:this.fireTex,
        hullDamage <= 0 ? 0x86c7ff:0xe8a876);
      return;
    }
    const size = impactSize(total);
    if (hullDamage <= 0 && barrierDamage > 0) {
      this.spark(pos, new THREE.Vector3(), 0.2, size * 0.6, size * 1.4, this.blueTex, 0x9fd0ff);
    } else if (total > 0) {
      const tex = damageType === 'reaper_beam' ? this.redTex : this.fireTex;
      this.spark(pos, new THREE.Vector3(), 0.25, size * 0.7, size * 1.6, tex, 0xffffff);
      // What a round throws off a hull goes away from the hull: a spray out of the wound, not a ball round it.
      const centre = targetPos();
      const out = centre ? this.sprayOut.copy(pos).sub(centre) : this.sprayOut.set(0, 0, 0);
      const aimed = out.lengthSq() > 1e-6;
      if (aimed) out.normalize();
      const n = impactSparks(hullDamage);
      for (let i = 0; i < n; i++) {
        const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * (aimed ? 1.3 : 2.5));
        if (aimed) v.addScaledVector(out, size * (2.2 + 2.6 * this.rng.next()));
        // White-hot as it leaves, orange as it goes.
        const hot = i % 3 === 0;
        this.spark(pos, v, 0.5 + this.rng.next() * 0.5, size * (hot ? 0.3 : 0.25), size * 0.04, this.fireTex, hot ? 0xfff0d0 : 0xffb060);
      }
      if (hullDamage > 400) {
        // A heavy round: a white core for an instant, plating thrown clear, and what is left burning in the wound.
        this.spark(pos, new THREE.Vector3(), 0.09, size * 0.9, size * 0.5, this.flashTex, 0xffffff);
        const plates = Math.min(5, 1 + Math.floor(hullDamage / 900));
        for (let i = 0; i < plates; i++) {
          const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.5);
          if (aimed) v.addScaledVector(out, size * (0.6 + this.rng.next()));
          this.shard(pos, v, size * (0.03 + 0.04 * this.rng.next()), 3 + this.rng.next() * 4);
        }
        this.spark(pos, aimed ? out.clone().multiplyScalar(size * 0.25) : new THREE.Vector3(0, 0.5, 0), 2.5, size * 0.8, size * 2.6, this.smokeTex, 0x888888);
      }
    }
  }

  /** A piece of loose plating, drawn with the other fragments. */
  private shard(position: THREE.Vector3, velocity: THREE.Vector3, size: number, life: number): void {
    if (this.fragments.length >= MAX_FRAGMENTS) return;
    const stretch = 0.65 + this.rng.next() * 0.87;
    this.fragments.push({ shape: this.rng.int(0, this.debrisGeo.length), span: life, stretch, scale: size * (0.5 + this.rng.next() * 0.4), pos: position.clone(), rotation: new THREE.Euler(this.rng.next() * 6, this.rng.next() * 6, 0), vel: velocity.clone(),
      spin: new THREE.Vector3(this.rng.gaussian(0, 2.5), this.rng.gaussian(0, 2.5), this.rng.gaussian(0, 2.5)), life });
  }

  /**
   * A hull parting into sections. Not the fireball a hull used to vanish in (that hid everything): a white flash
   * where it parts, fire in proportion to `flash`, molten metal thrown from the tear and plating thrown clear, so
   * that what is left of the ship is there to be seen as it comes apart.
   */
  rupture(pos: THREE.Vector3, lengthUnits: number, velocity: THREE.Vector3, flash: number, shards: number, reaper: boolean): void {
    const size = explosionSize(lengthUnits), big = size > 4;
    this.spark(pos, velocity.clone(), 0.28, size * 0.5, size * (0.9 + 1.2 * flash), this.flashTex, 0xffffff);
    const fires = Math.round((big ? 14 : size > 1.5 ? 8 : 4) * flash);
    for (let i = 0; i < fires; i++) {
      const off = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.3);
      const s = size * (0.14 + this.rng.next() * 0.22);
      this.spark(pos.clone().add(off), off.clone().multiplyScalar(0.5).add(velocity), 0.5 + this.rng.next() * 0.8, s * 0.3, s * 1.7, reaper && this.rng.chance(0.5) ? this.redTex : this.fireTex, 0xffffff);
    }
    // Molten metal, fast and bright, and plating, slower and for longer.
    const streaks = Math.min(26, Math.round(8 * shards + size));
    for (let i = 0; i < streaks; i++) {
      const way = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).normalize();
      this.spark(pos.clone().addScaledVector(way, size * 0.1), way.multiplyScalar(size * (0.5 + 1.1 * this.rng.next())).add(velocity), 0.6 + this.rng.next() * 1.1,
        size * 0.11, size * 0.012, this.fireTex, reaper ? 0xff7a48 : i % 2 ? 0xffb060 : 0xfff0d0);
    }
    const plates = Math.min(90, Math.floor(8 + size * 5 * shards));
    for (let i = 0; i < plates; i++) {
      const way = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1));
      this.shard(pos.clone().addScaledVector(way, size * 0.14), way.multiplyScalar(size * 0.22).add(velocity), size * (0.012 + this.rng.next() ** 2 * 0.05), 8 + this.rng.next() * 9);
    }
    this.drawFragments();
    if (big && 40 * size * flash > this.flashLight.intensity) {
      this.flashLight.position.copy(pos);
      this.flashLight.color.setHex(reaper ? 0xff6040 : 0xffb070);
      this.flashLight.intensity = 40 * size * Math.max(0.4, flash);
      this.flashLightLife = 1;
    }
  }

  /**
   * A drive core breaching as a hull parts: the flash and the cloud of a detonation in the open (nuclear.ts), sized
   * to the hull and to nothing in the simulation, which has already destroyed the ship.
   */
  coreBreach(position: THREE.Vector3, lengthUnits: number, velocity: THREE.Vector3, detail = 1): void {
    // A cloud three tenths of the hull's length across.
    const payload = Math.max(60, 40 * (10 ** ((0.3 * lengthUnits - 0.9) / 1.5) - 1));
    this.nuclear.detonate(planDetonation('external', Math.min(payload, 2900), lengthUnits, 1), position, new THREE.Vector3(0, 1, 0), velocity, undefined, detail);
  }

  /** A discharge: capacitors or a drive core letting go, in the ship's own drive colour, gone in an instant. */
  arc(pos: THREE.Vector3, size: number, colour: number, drift = new THREE.Vector3()): void {
    this.spark(pos, drift.clone(), 0.16, size * 0.9, size * 0.35, this.flashTex, colour);
    this.spark(pos, drift.clone(), 0.3, size * 0.3, size * 1.5, this.blueTex, colour);
    for (let i = 0; i < 6; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 1.6).add(drift);
      this.spark(pos, v, 0.25 + this.rng.next() * 0.3, size * 0.12, size * 0.02, this.flashTex, colour);
    }
  }

  /** A wound venting: what is burning inside a hull, blown out through a hole in it. */
  vent(pos: THREE.Vector3, outward: THREE.Vector3, size: number, drift = new THREE.Vector3()): void {
    this.spark(pos, outward.clone().multiplyScalar(size * 0.8).add(drift), 0.45, size * 0.35, size * 1.2, this.fireTex, 0xffffff);
    for (let i = 0; i < 3; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.6).addScaledVector(outward, size * (1.5 + 2 * this.rng.next())).add(drift);
      this.spark(pos, v, 0.5 + this.rng.next() * 0.6, size * 0.14, size * 0.02, this.fireTex, 0xffc080);
    }
  }

  /** Fire left behind by a burning craft: it stays where it was shed. */
  trail(pos: THREE.Vector3, velocity: THREE.Vector3, size: number): void {
    this.spark(pos, velocity.clone().multiplyScalar(0.25), 0.55 + this.rng.next() * 0.3, size * 0.5, size * 1.5, this.fireTex, 0xffffff);
    if (this.rng.chance(0.5)) this.spark(pos, new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size).addScaledVector(velocity, 0.3), 0.7, size * 0.16, size * 0.02, this.fireTex, 0xffb060);
  }

  /**
   * A HADES penetrator's warhead going off inside a hull: only ever called for a detonation the simulation has
   * confirmed (the round reached the hull). `entry` is where the round struck and `centre` the hull's centre: the
   * warhead goes off between them, deeper for a heavier round, a beat after the strike. See nuclear.ts for what is
   * drawn; nothing is drawn outside the hull but the light that gets out of it.
   */
  internalDetonation(entry: THREE.Vector3, centre: THREE.Vector3, payloadDamage: number, hullDamage: number, targetLength: number, velocity = new THREE.Vector3(),
    anchor?: () => THREE.Vector3 | undefined, detail = 1): void {
    const plan = planDetonation('internal', payloadDamage, targetLength, hullDamage);
    const outward = entry.clone().sub(centre);
    if (outward.lengthSq() < 1e-9) outward.set(0, 0, -1);
    const depth = 0.3 + 0.1 * plan.tier;
    this.nuclear.detonate(plan, entry.clone().lerp(centre, depth), outward, velocity, anchor, detail);
  }

  /** The old name and arguments (a burst at a hull's centre, travelling along `heading`), kept for the effects QA script. */
  hadesBurst(position: THREE.Vector3, length: number, payloadDamage: number, heading: THREE.Vector3, velocity = new THREE.Vector3()): void {
    this.internalDetonation(position.clone().addScaledVector(heading.clone().normalize(), -length * 0.3), position, payloadDamage, payloadDamage, length, velocity);
  }

  /**
   * A nuclear warhead going off against a barrier or a hull (a weapon marked `warhead: 'nuclear'`): the flash and
   * the cloud of vapour stand off the surface that stopped it. `outward` points from the hull toward where the
   * warhead came from.
   */
  externalDetonation(position: THREE.Vector3, outward: THREE.Vector3, payloadDamage: number, hullDamage: number, targetLength: number, velocity = new THREE.Vector3(),
    anchor?: () => THREE.Vector3 | undefined, detail = 1): void {
    this.nuclear.detonate(planDetonation('external', payloadDamage, targetLength, hullDamage), position, outward, velocity, anchor, detail);
  }

  /** At the moment a detonation goes off: its fragments, and its claim on the pooled light. Then whoever is listening (the camera, the bridge, the sound). */
  private detonated(moment: DetonationMoment): void {
    const { plan, position, outward, velocity } = moment;
    // Fragments are of the hull: white-hot and fast, cooling to orange as they slow. None where no hull was reached.
    const room = Math.max(0, 900 - this.sparks.length);
    const count = Math.min(plan.fragments.count, room);
    for (let i = 0; i < count; i++) {
      const way = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian()).normalize();
      // Thrown away from the hull more than into it.
      if (way.dot(outward) < 0 && i % 3 !== 0) way.negate();
      const speed = plan.fragments.speed * (0.5 + this.rng.next());
      const hot = i % 2 === 0;
      this.spark(position.clone().addScaledVector(way, plan.radius * 0.2), way.multiplyScalar(speed).add(velocity), hot ? 0.45 + this.rng.next() * 0.4 : 1.0 + this.rng.next() * 1.3,
        plan.radius * (hot ? 0.12 : 0.09), plan.radius * 0.015, this.fireTex, hot ? 0xfff2d6 : 0xffa24a);
    }
    if (plan.light.intensity > this.flashLight.intensity) {
      this.flashLight.position.copy(position).addScaledVector(outward, plan.radius * (plan.kind === 'external' ? 0.6 : 1.2));
      this.flashLight.color.setHex(plan.kind === 'external' ? 0xf4f8ff : 0xffe2b8);
      this.flashLight.intensity = plan.light.intensity * this.nuclear.flashScale;
      this.flashLightLife = plan.light.life;
    }
    this.onDetonation?.(moment);
  }

  /** The discharge of a gun whose round carries a blast: a flash in the round's own colour and a ring thrown back off the muzzle. */
  lanceDischarge(position: THREE.Vector3, direction: THREE.Vector3, size: number, colour: number): void {
    this.spark(position, direction.clone().multiplyScalar(size * 3), 0.22, size * 0.9, size * 2.6, this.flashTex, 0xffffff);
    this.spark(position, direction.clone().multiplyScalar(size * 1.2), 0.5, size * 0.6, size * 3.4, this.blueTex, colour);
    if (this.nuclearRings.length < 12) this.shockRing(position, direction, size * 0.5, 0.6, colour);
    this.flashLight.position.copy(position); this.flashLight.color.setHex(colour); this.flashLight.intensity = Math.max(this.flashLight.intensity, 40 * size); this.flashLightLife = 0.5;
  }

  /**
   * A round with a blast going off: `radius` is the blast's reach in render units. A white core, a ball of the
   * round's colour that swells to the blast's edge, two shock rings at right angles that run out to it, and
   * incandescent fragments. Drawn from the shared spark batches and the ring pool, so it costs no draw call.
   */
  kineticBlast(position: THREE.Vector3, radius: number, colour: number, travel = new THREE.Vector3(0, 0, 1)): void {
    // The flash: for a quarter of a second a white ball wider than the blast itself, then the fireball.
    this.addSpark(this.sparkBatches.length - 1, position, new THREE.Vector3(), 0.28, radius * 1.6, radius * 1.2, radius * 2.6, 0xffffff);
    this.addSpark(this.sparkBatches.length - 1, position, new THREE.Vector3(), 0.7, radius * 0.8, radius * 0.5, radius * 1.5, 0xffffff);
    this.spark(position, new THREE.Vector3(), 1.3, radius * 0.9, radius * 2.4, this.blueTex, colour);
    this.spark(position, new THREE.Vector3(), 2.6, radius * 0.7, radius * 2.8, this.blueTex, colour);
    this.spark(position, new THREE.Vector3(), 4.0, radius * 0.5, radius * 2.2, this.smokeTex, 0x6a5a8c);
    const axis = travel.clone().normalize();
    const across = new THREE.Vector3(0, 1, 0).cross(axis);
    if (across.lengthSq() < 1e-6) across.set(1, 0, 0);
    this.shockRing(position, axis, radius / 4.9, 1.5, colour);
    this.shockRing(position, across.normalize(), radius / 4.9 * 0.8, 1.9, 0xffffff);
    for (let i = 0; i < 40; i++) {
      const out = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian()).normalize();
      this.spark(position.clone().addScaledVector(out, radius * 0.05), out.multiplyScalar(radius * (0.35 + this.rng.next() * 0.5)), 1.4 + this.rng.next() * 1.6, radius * 0.11, radius * 0.015, this.fireTex, i % 3 ? colour : 0xffffff);
    }
    this.flashLight.position.copy(position); this.flashLight.color.setHex(colour); this.flashLight.intensity = Math.max(this.flashLight.intensity, 14 * radius); this.flashLightLife = 1.4;
  }

  /** A ring from the pool, facing along `axis`, that runs out to 4.9 times `size` over `span` seconds. */
  private shockRing(position: THREE.Vector3, axis: THREE.Vector3, size: number, span: number, colour: number): void {
    if (this.nuclearRings.length >= 12) return;
    const mesh = this.ringPool.pop() ?? new THREE.Mesh(this.nuclearRingGeometry, new THREE.MeshBasicMaterial({ color: colour, transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending, depthWrite: false, side: THREE.DoubleSide }));
    if (this.eclipse) {
      mesh.material.onBeforeCompile = vapourArc;
      mesh.material.customProgramCacheKey = ()=>'eclipse-vapour-v1';
      mesh.material.side = THREE.FrontSide;
      mesh.material.opacity = .72 * this.nuclear.flashScale;
    }
    mesh.material.color.setHex(colour);
    mesh.visible = true; mesh.position.copy(position); mesh.scale.setScalar(size * 0.4);
    mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis.clone().normalize());
    this.group.add(mesh); this.nuclearRings.push({ mesh, life: span, size, span });
  }

  /**
   * A hull gone in its fireball, scaled to the ship: what a fighter ends in, and any hull too far off to be drawn
   * coming apart. `pieces` are parts that come away whole (a Reaper's limbs): they drift off and crumble
   * (wrecks.ts). Returns duration in seconds.
   */
  explosion(pos: THREE.Vector3, lengthUnits: number, reaper: boolean, pieces: THREE.Object3D[] = [], velocity = new THREE.Vector3(), flash = 1): number {
    const size = explosionSize(lengthUnits);
    this.fireballOf(pos, size, reaper, velocity, flash);
    this.throwPieces(pos, size, pieces, velocity, reaper);
    return size > 4 ? 2.6 : 1.2;
  }

  /** Parts that come away whole, thrown outward from the centre of the break. */
  throwPieces(pos: THREE.Vector3, size: number, pieces: THREE.Object3D[], velocity: THREE.Vector3, reaper: boolean): void {
    pieces.forEach((piece, i) => {
      const box = this.pieceBox.setFromObject(piece);
      const offset = box.getCenter(this.pieceCentre).sub(pos);
      this.wrecks.addPiece(piece, breakupVelocity(offset, size, this.rng).add(velocity),
        new THREE.Vector3(this.rng.gaussian(0, 0.35), this.rng.gaussian(0, 0.35), this.rng.gaussian(0, 0.35)), 8 + this.rng.next() * 6,
        Math.max(0.2, box.getSize(new THREE.Vector3()).length()), reaper, `${i}:${Math.round(pos.x * 7 + pos.z * 13)}`);
    });
  }

  /** A fireball of the given size (render units): fire, a core flash, a cloud, plating, and the pooled light for a big one. */
  private fireballOf(pos: THREE.Vector3, size: number, reaper: boolean, velocity: THREE.Vector3, flash: number): void {
    const big = size > 4;
    const n = Math.round((big ? 30 : size > 1.5 ? 14 : 6) * flash);
    for (let i = 0; i < n; i++) {
      const off = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.45);
      const delay = this.rng.next() * (big ? 1.4 : 0.4);
      const life = 0.7 + this.rng.next() * 0.7 + delay;
      const s = size * (0.2 + this.rng.next() * 0.35);
      // Keep the same particle count and random sequence. Start overlapping
      // at the breach and carry hot pockets apart with the expansion.
      const drift = velocity.clone().multiplyScalar(.8);
      if (this.eclipse) {
        if (!i) off.set(0, 0, 0);
        drift.addScaledVector(off, .53);
        off.multiplyScalar(.2);
      }
      const start = this.eclipse ? (i === 0 ? size * .59 : s * .66) : s * .3;
      const end = this.eclipse ? (i === 0 ? size * 1.87 : s * 2.56) : s * 1.8;
      this.spark(pos.clone().add(off), drift, life, start, end, reaper && this.rng.chance(0.5) ? this.redTex : this.fireTex, 0xffffff);
    }
    // Core flash.
    this.spark(pos, velocity.clone(), 0.35, size * 0.8, size * 2.2, this.flashTex, 0xffffff);
    // Smoke / debris cloud.
    for (let i = 0; i < explosionSmoke(size); i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.5).add(velocity);
      this.spark(pos, v, 4 + this.rng.next() * 4, size * 0.4, size * 2.2, this.smokeTex, 0x9a9a9a);
    }
    // Plating thrown clear.
    const fragments = Math.min(60, Math.floor(size * 5));
    for (let i = 0; i < fragments; i++) {
      this.shard(pos.clone().add(new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.3)),
        new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.35).add(velocity), size * (0.02 + this.rng.next() ** 2 * 0.07), 12 + this.rng.next() * 10);
    }
    if (fragments > 0) this.drawFragments();
    if (big) {
      this.flashLight.position.copy(pos);
      this.flashLight.color.setHex(reaper ? 0xff6040 : 0xffb070);
      this.flashLight.intensity = 60 * size;
      this.flashLightLife = 1.2;
    }
  }

  /** Secondary explosion along a dying capital ship (pre-destruction sequence). */
  /** A secondary explosion on a dying hull. `drift` is the hull's own velocity, so the burst stays with it. */
  secondary(pos: THREE.Vector3, size: number, drift = new THREE.Vector3()): void {
    this.spark(pos, drift.clone(), 0.5, size * 0.3, size * 1.1, this.fireTex, 0xffffff);
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.5).add(drift);
      this.spark(pos, v, 0.8, size * 0.15, size * 0.03, this.fireTex, 0xffc080);
    }
  }

  // --------------------------------------------------------- per-frame sync

  /** Update tracers from simulation projectiles (positions in km). */
  setTracers(items: readonly { id?: number; prevPos?: { x: number; y: number; z: number }; pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number }; big?: boolean; ttl?: number; weapon?: { damage: number; blast?: unknown; pierce?: unknown; projectileSpeed?: number; range?: number } }[], alpha: number, dt: number): void {
    let n = 0;
    const dir = this.tracerAxis;
    const stride=Math.max(1,Math.ceil(items.length/this.tracerMax));
    for(let i=0;i<items.length;i+=stride){
      const it=items[i];
      const calibre=it.weapon?.damage??(it.big?900:50);
      const big=calibre>=600;
      if (n >= this.tracerMax) break;
      // A light cannon's rounds are drawn one in four, as tracer is loaded (see visualWeight.ts).
      if (!tracerShown(calibre, it.id ?? 0)) continue;
      // Match the hull interpolation interval. Extrapolating here drew
      // fast slugs through a deck before the next collision tick.
      const prev = it.prevPos ?? it.pos;
      const px = (prev.x + (it.pos.x - prev.x) * alpha) * KM;
      const py = (prev.y + (it.pos.y - prev.y) * alpha) * KM;
      const pz = (prev.z + (it.pos.z - prev.z) * alpha) * KM;
      dir.set(it.vel.x, it.vel.y, it.vel.z);
      const speed = dir.length() * KM;
      dir.normalize();
      this.tracerDummy.position.set(px, py, pz);
      this.tracerDummy.lookAt(px + dir.x, py + dir.y, pz + dir.z);
      // Subtle calibre-dependent visual thickness: large HADES/NOVA
      // projectiles read as heavy axial slugs, not a global bloom flash.
      // Projectile origin, timing, trajectory and impact remain sim-owned.
      const superHeavy=calibre>=10000?
        Math.min(2.7,1.6+Math.log10(calibre/10000)*0.55):1;
      // Secondary guns are fine streaks, so the main batteries read first (see visualWeight.ts).
      const size = tracerSize(calibre);
      // A piercing round is drawn as a long lance of light: it is through the line before the eye has followed it.
      let len = Math.max(big ? 1.5 : 0.8, speed * 0.06) * size.length * Math.sqrt(superHeavy) * (it.weapon?.pierce ? RAIL_STREAK : 1);
      // Keep the tip on the simulated round, the entire wake behind it.
      if (it.weapon && it.ttl !== undefined)
        len = railStreak(len, speed, it.ttl + (it.prevPos ? (1 - alpha) * dt : 0), it.weapon);
      this.tracerDummy.position.addScaledVector(dir, -len / 2);
      const w = size.width*superHeavy;
      this.tracerDummy.scale.set(w, w, len);
      this.tracerDummy.updateMatrix();
      this.tracerMesh.setColorAt(n, this.tracerColour.setHex(tracerColour(it.weapon)));
      this.tracerMesh.setMatrixAt(n++, this.tracerDummy.matrix);
    }
    this.tracerMesh.count = n;
    if (!n) return;
    for (const a of [this.tracerMesh.instanceMatrix, this.tracerMesh.instanceColor]) {
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, a.itemSize * n);
      a.needsUpdate = true;
    }
  }

  /**
   * A missile is drawn as a point of light. From a seat on the ship that launched it, it was a ball a few dozen
   * metres across leaving the bow, and filled the picture: `eye` is where the camera is, and a missile is drawn no
   * larger than a few pixels' worth of the way to it.
   */
  setMissiles(items: readonly { pos: { x: number; y: number; z: number }; vel: { x: number; y: number; z: number }; alive?: boolean }[], alpha: number, dt: number, eye?: THREE.Vector3): void {
    let n = 0;
    const stride=Math.max(1,Math.ceil(items.length/512));
    for(let i=0;i<items.length;i+=stride){
      const it=items[i];
      if(it.alive===false)continue;
      if (n >= 512) break;
      this.tracerDummy.position.set((it.pos.x + it.vel.x * alpha * dt) * KM, (it.pos.y + it.vel.y * alpha * dt) * KM, (it.pos.z + it.vel.z * alpha * dt) * KM);
      this.tracerDummy.rotation.set(0, 0, 0);
      this.tracerDummy.scale.setScalar(eye ? missileScale(this.tracerDummy.position.distanceTo(eye)) : MISSILE_SCALE);
      this.tracerDummy.updateMatrix();
      this.missileMesh.setMatrixAt(n++, this.tracerDummy.matrix);
    }
    this.missileMesh.count = n;
    this.missileMesh.instanceMatrix.needsUpdate = true;
  }

  /** Active beams: reuse geometry, meshes and impact sprites instead of
   * searching the pool and spawning a short-lived spark on every frame. */
  setBeams(beams: { start: THREE.Vector3; end: THREE.Vector3; kind: BeamLook; intensity: number }[]): void {
    let used = 0;
    for (const beam of beams) {
      let slot = this.beamPool[used++];
      if (!slot) {
        const core = new THREE.Mesh(this.beamGeometry, this.beamCoreMatReaper);
        const glow = new THREE.Mesh(this.beamGeometry, this.beamGlowMatReaper);
        const impact = new THREE.Sprite(new THREE.SpriteMaterial({
          map: this.redTex, color: 0xffffff, transparent: true, opacity: 0.85,
          blending: THREE.AdditiveBlending, depthWrite: false,
        }));
        core.frustumCulled = false;
        glow.frustumCulled = false;
        this.group.add(core, glow, impact);
        slot = { core, glow, impact };
        this.beamPool.push(slot);
      }
      const collector = beam.kind === 'collector', reaper = beam.kind === 'reaper_beam' || collector;
      slot.core.material = collector ? this.beamCoreMatCollector : reaper ? this.beamCoreMatReaper : this.beamCoreMatThanix;
      slot.glow.material = collector ? this.beamGlowMatCollector : reaper ? this.beamGlowMatReaper : this.beamGlowMatThanix;
      const len = beam.start.distanceTo(beam.end);
      const mid = this.beamMid.copy(beam.start).add(beam.end).multiplyScalar(0.5);
      const coreR = (reaper ? 0.09 : 0.05) * beam.intensity;
      slot.core.visible = true;
      slot.core.position.copy(mid);
      slot.core.lookAt(beam.end);
      slot.core.scale.set(coreR, coreR, len);
      slot.glow.visible = true;
      slot.glow.position.copy(mid);
      slot.glow.lookAt(beam.end);
      slot.glow.scale.set(coreR * 3.2, coreR * 3.2, len);
      slot.impact.visible = true;
      slot.impact.position.copy(beam.end);
      slot.impact.scale.setScalar(coreR * 9);
      const mat = slot.impact.material as THREE.SpriteMaterial;
      mat.map = reaper ? this.redTex : this.blueTex;
    }
    for (let i = used; i < this.beamPool.length; i++) {
      const slot = this.beamPool[i];
      slot.core.visible = false;
      slot.glow.visible = false;
      slot.impact.visible = false;
    }
  }

  /** Read fixed-tick GARDIAN/Reaper PD vectors directly; no GPU-frame
   * THREE.Vector3 allocations or array mapping per shot. Optional scale
   * converts km into render units. Uniform sampling retains all battle wings.
   */
  setPointDefence(lines: readonly { from: {x:number;y:number;z:number}; to: {x:number;y:number;z:number}; kind?: 'gardian'|'reaper_pd'; reaper?:boolean }[], positionScale = 1): void {
    let n=0;
    const capacity=512;
    const stride=Math.max(1,Math.ceil(lines.length/capacity));
    for(let index=0;index<lines.length&&n<capacity;index+=stride){
      const l=lines[index];
      const i=n++*6;
      this.pdPositions[i]=l.from.x*positionScale;
      this.pdPositions[i+1]=l.from.y*positionScale;
      this.pdPositions[i+2]=l.from.z*positionScale;
      this.pdPositions[i+3]=l.to.x*positionScale;
      this.pdPositions[i+4]=l.to.y*positionScale;
      this.pdPositions[i+5]=l.to.z*positionScale;
      const reaper=l.reaper??(l.kind==='reaper_pd');
      const glow=pointDefenceBrightness(reaper);
      const r=(reaper?1:.5)*glow, g=(reaper?.25:.95)*glow, b=(reaper?.15:1)*glow;
      this.pdColors[i]=r;this.pdColors[i+1]=g;this.pdColors[i+2]=b;
      this.pdColors[i+3]=r;this.pdColors[i+4]=g;this.pdColors[i+5]=b;
    }
    this.pdGeometry.setDrawRange(0,n*2);
    (this.pdGeometry.attributes.position as THREE.BufferAttribute).needsUpdate=true;
    (this.pdGeometry.attributes.color as THREE.BufferAttribute).needsUpdate=true;
  }

  update(dt: number, eye?: THREE.Vector3): void {
    const rings = [];
    for (const ring of this.nuclearRings) {
      ring.life -= dt;
      if (ring.life <= 0) { this.group.remove(ring.mesh); ring.mesh.visible = false; this.ringPool.push(ring.mesh); continue; }
      ring.mesh.scale.setScalar(ring.size * (0.4 + (1 - ring.life / ring.span) * 4.5));
      ring.mesh.material.opacity = 0.7 * ring.life / ring.span * (this.eclipse ? this.nuclear.flashScale : 1);
      rings.push(ring);
    }
    this.nuclearRings = rings;
    // Sparks.
    const keep: Spark[] = [];
    const brightness = this.eclipse ? this.nuclear.flashScale : 1;
    if (this.eclipse) (this.tracerMesh.material as THREE.MeshBasicMaterial).opacity = .95 * brightness;
    for (const batch of this.sparkBatches) batch.begin();
    for (const s of this.sparks) {
      s.life -= dt;
      if (s.life <= 0) continue;
      const t = 1 - s.life / s.maxLife;
      s.pos.addScaledVector(s.vel, dt);
      this.sparkBatches[s.batch].push(s.pos.x, s.pos.y, s.pos.z, s.startScale + (s.endScale - s.startScale) * t, s.r, s.g, s.b,
        brightness * (t < 0.1 ? t / 0.1 : 1 - (t - 0.1) / 0.9),
        s.profile === 'glow' ? undefined : s.vel, s.maxLife - s.life, s.maxLife, s.profile === 'cloud');
      keep.push(s);
    }
    this.sparks = keep;
    // Generic fragments.
    const keepF: Fragment[] = [];
    for (const f of this.fragments) {
      f.life -= dt;
      if (f.life <= 0) continue;
      f.pos.addScaledVector(f.vel, dt);
      f.rotation.x += f.spin.x * dt;
      f.rotation.y += f.spin.y * dt;
      f.rotation.z += f.spin.z * dt;
      if (f.life < 2) f.scale *= Math.max(0.6, 1 - dt * 0.3);
      if (this.eclipse && f.span - f.life < .74) {
        // An incandescent wake anchored to each existing piece of metal.
        // Spent fragments retain their own opaque mesh as the glow cools.
        const age = f.span - f.life;
        this.sparkBatches[1].push(f.pos.x, f.pos.y, f.pos.z, f.scale * 1.6, 1, .56, .28,
          brightness * (1 - age / .74) ** 2, f.vel, age);
      }
      keepF.push(f);
    }
    for (const batch of this.sparkBatches) batch.commit();
    this.fragments = keepF;
    this.drawFragments();
    this.wrecks.update(dt);
    this.barriers.update(dt, eye, this.nuclear.flashScale);
    this.nuclear.update(dt);
    if (this.flashLightLife > 0) {
      this.flashLightLife -= dt;
      this.flashLight.intensity *= Math.max(0, 1 - dt * 3);
      if (this.flashLightLife <= 0) this.flashLight.intensity = 0;
    }
  }

  /** Write every live fragment into the batch of its shape. */
  private drawFragments(): void {
    for (const batch of this.fragmentBatches) batch.begin();
    const dummy = this.fragmentDummy;
    for (const f of this.fragments) {
      dummy.position.copy(f.pos);
      dummy.rotation.copy(f.rotation);
      dummy.scale.set(f.scale / f.stretch, f.scale, f.scale * f.stretch);
      const heat = Math.exp(-1.65 * (f.span - f.life));
      this.debrisTint.setRGB(0.62 + 0.38 * heat, 0.63 - heat * 0.26, 0.67 - heat * 0.42);
      dummy.updateMatrix();
      this.fragmentBatches[f.shape].push(dummy.matrix, this.debrisTint);
    }
    for (const batch of this.fragmentBatches) batch.commit();
  }

  /**
   * The scene is drawn into the HDR target (bloom on): barrier shells convert their colours, and layers blend in linear light before tone mapping, so a beam core at 0.95 no longer
   * burns out the way it does when tone-mapped layers add up on the canvas. Give the cores real HDR brightness in the
   * beam's own hue instead (linear RGB): they read hot again, and their spill of light keeps the beam's colour.
   */
  setHdrScene(boost: number): void {
    this.barriers.hdr = true;
    this.nuclear.setHdr(boost);
    this.beamCoreMatReaper.color.setRGB(1.0 * boost, 0.42 * boost, 0.3 * boost);
    this.beamCoreMatThanix.color.setRGB(0.4 * boost, 0.62 * boost, 1.0 * boost);
    this.beamCoreMatCollector.color.setRGB(1.0 * boost, 0.78 * boost, 0.24 * boost);
  }

  dispose(): void {
    this.clear();
    this.barriers.dispose();
    const geometries = new Set<THREE.BufferGeometry>();
    const materials = new Set<THREE.Material>();
    this.group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const beam of this.beamPool) beam.impact.material.dispose();
    for (const texture of [this.flashTex, this.fireTex, this.smokeTex, this.blueTex, this.redTex]) texture.dispose();
    for (const batch of this.fragmentBatches) batch.dispose();
    for (const geometry of this.debrisGeo) geometry.dispose();
    this.debrisMat.dispose();
    this.nuclearRingGeometry.dispose();
    for (const ring of this.ringPool) ring.material.dispose();
  }

  clear(): void {
    this.sparks = [];
    for (const batch of this.sparkBatches) { batch.begin(); batch.commit(); }
    this.wrecks.clear();
    this.fragments = [];
    this.drawFragments();
    this.barriers.clear();
    this.nuclear.clear();
    for (const ring of this.nuclearRings) { this.group.remove(ring.mesh); ring.mesh.visible = false; this.ringPool.push(ring.mesh); }
    this.nuclearRings = [];
    this.setBeams([]);
    this.setPointDefence([]);
    this.tracerMesh.count = 0;
    this.missileMesh.count = 0;
    this.flashLight.intensity = 0;
  }
}
