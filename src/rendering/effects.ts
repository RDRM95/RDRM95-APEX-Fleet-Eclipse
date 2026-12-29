import { CoreDischarges } from './coreDischarge';
import { ruptureTexture } from './ruptureTexture';
import { spallMaterial, tornFragments } from './spall';
import { RAIL_STREAK, explosionSize, explosionSmoke, impactSize, impactSparks, pointDefenceBrightness, tracerColour, tracerShown, tracerSize } from './visualWeight';
import * as THREE from 'three';
import { Torpedoes } from './torpedoes';
export { missileScale } from './torpedoes';
import { projectileBatch, railStreak } from './projectileTrails';
export { railStreak } from './projectileTrails';
import type { BattleOptics } from './battleOptics';
import { SignatureBatch, type FlightDraw } from './signatures';
import { SIGNATURE_LOOKS } from './visualWeight';
import { TracerSelection } from './tracerSelection';
import { Rng } from '@/core/rng';
import { KM } from './geometry';
import { HullBarriers } from './barriers';
import { breakupVelocity } from './breakup';
import { FragmentBatch, SparkBatch } from './effectBatches';
import { NuclearDetonations, contactFlash, planDetonation, type DetonationMoment } from './nuclear';
import { Wrecks } from './wrecks';
import { eclipseEnabled } from './eclipse';
import type { BattleEvent } from '@/simulation/types';
import type { WeaponDef, WeaponSignature } from '@/data/types';

const COOLING_LIFE = .20;
const COOLING_LIMIT = 64;

function tracerScale(calibre: number): number {
  return calibre >= 10000 ? Math.min(2.7, 1.6 + Math.log10(calibre / 10000) * .55) : 1;
}

function wakeLength(speed: number, big: boolean, length: number, scale: number,
                    weapon?: { pierce?: unknown; blast?: unknown }): number {
  const seconds = weapon?.pierce ? .052 : big ? (weapon?.blast ? .067 : .098) : .083;
  return Math.max(big ? 1.5 : .8, speed * seconds) * length * Math.sqrt(scale) * (weapon?.pierce ? RAIL_STREAK : 1);
}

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
  /** Time to ignition. The cloud keeps its parent hull's momentum. */
  delay?: number;
  /** Direction relative to the parent, for a cooling tail. */
  ejecta?: THREE.Vector3;
  /** Velocity relative to the moving hull for a single, tapered hot chip. */
  splinter?: THREE.Vector3;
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

/** Local +Z points at the far end. A miss only loses its radius and
 * light in the second half. The same clear end is used by core and halo. */
function beamTube(miss: boolean): THREE.CylinderGeometry {
  const tube = new THREE.CylinderGeometry(1, 1, 1, 10, miss ? 4 : 1, true);
  const p = tube.getAttribute('position');
  const colour = new THREE.BufferAttribute(new Uint8Array(p.count * 4), 4, true);
  for (let i = 0; i < p.count; i++) {
    // Use one span for the straight section and three for the falloff.
    const z = miss && p.getY(i) > -.5 ? (p.getY(i) + .25) * (2 / 3) : p.getY(i);
    const fade = miss ? 1 - THREE.MathUtils.smoothstep(z, 0, .5) : 1;
    colour.setXYZW(i, 1, 1, 1, fade);
    p.setXYZ(i, p.getX(i) * fade, z, p.getZ(i) * fade);
  }
  tube.setAttribute('color', colour);
  return tube.rotateX(Math.PI / 2);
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

  private readonly softTex = radialTexture('rgba(255,255,255,1)', 'rgba(255,255,255,0.8)', 'rgba(255,255,255,0)');
  readonly signatures = new SignatureBatch(this.group, this.softTex);
  private nextBurn = 0;
  private readonly sigSide = new THREE.Vector3();
  private sparks: Spark[] = [];
  /** Pieces of the destroyed ship's own model. Generic fragments are in `fragments`. */
  private fragments: Fragment[] = [];
  readonly barriers = new HullBarriers();
  /** One batch per spark texture, then one for the HADES core, which shows through hulls. */
  private readonly cloud = ruptureTexture();
  private readonly sparkTextures: THREE.Texture[] = [this.flashTex, this.fireTex, this.smokeTex, this.blueTex, this.redTex, this.cloud, this.softTex];
  private readonly cloudBatch = this.sparkTextures.indexOf(this.cloud);
  private readonly sparkBatches = [...this.sparkTextures.map(texture => new SparkBatch(texture,true,1024,texture === this.fireTex || (this.eclipse && (texture === this.redTex || texture === this.smokeTex)), texture===this.cloud)), new SparkBatch(this.blueTex, false)];
  private readonly sparkColour = new THREE.Color();
  private nuclearRings: { mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>; life: number; size: number; span: number }[] = [];
  private ringPool: THREE.Mesh<THREE.BufferGeometry, THREE.MeshBasicMaterial>[] = [];
  private readonly nuclearRingGeometry = this.eclipse ? new THREE.TorusGeometry(1, .034, 8, 160) : new THREE.TorusGeometry(1, 0.025, 5, 64);
  get nuclearRingCount(): number { return this.nuclearRings.length; }
  /** Nuclear detonations: flash, vapour, light through plating (nuclear.ts). One draw call for all of them, two with light inside hulls. */
  readonly nuclear = new NuclearDetonations();
  readonly discharges = new CoreDischarges();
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
  private readonly tracerSelection = new TracerSelection(this.tracerMax);
  private readonly tracerMesh: THREE.InstancedMesh;
  private readonly tracerColour = new THREE.Color();
  private readonly tracerAxis = new THREE.Vector3();
  private readonly tracerRight = new THREE.Vector3();
  private readonly tracerUp = new THREE.Vector3();
  private readonly tracerFrame = new THREE.Matrix4();
  // Stationary terminal wakes share the live batch. Only a transform and
  // colour survive contact, never a reference to a projectile or hull.
  private readonly coolingWakes = Array.from({ length: COOLING_LIMIT }, () => ({
    frame: new THREE.Matrix4(), tint: new THREE.Color(), start: 0,
  }));
  private coolingNext = 0;
  private coolingCount = 0;
  private coolingTime = 0;

  // Beams.
  private readonly beamPool: { core: THREE.Mesh; glow: THREE.Mesh; impact: THREE.Sprite }[] = [];
  private readonly beamGeometry = beamTube(false);
  private readonly missedBeamGeometry = beamTube(true);
  private readonly beamMid = new THREE.Vector3();
  private readonly beamCoreMatReaper = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xfff0e0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatReaper = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xff1738, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  // The Collectors' particle beam: a hot yellow, as it is seen cutting the first Normandy apart.
  private readonly beamCoreMatCollector = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xfffbe0, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatCollector = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xffb21e, transparent: true, opacity: 0.45, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamCoreMatThanix = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0xf0f8ff, transparent: true, opacity: 0.95, blending: THREE.AdditiveBlending, depthWrite: false });
  private readonly beamGlowMatThanix = new THREE.MeshBasicMaterial({ vertexColors: true, color: 0x4fa0ff, transparent: true, opacity: 0.4, blending: THREE.AdditiveBlending, depthWrite: false });

  // Point defence lines.
  private readonly pdGeometry = new THREE.BufferGeometry();
  private readonly pdPositions = new Float32Array(512 * 6);
  private readonly pdColors = new Float32Array(512 * 6);
  private readonly pdLines: THREE.LineSegments;

  readonly torpedoes = new Torpedoes();

  private readonly debrisGeo = tornFragments();
  private readonly debrisTint = new THREE.Color();
  private readonly pieceBox = new THREE.Box3();
  private readonly pieceCentre = new THREE.Vector3();
  private readonly debrisMat = spallMaterial();
  private readonly fragmentBatches = this.debrisGeo.map(geometry => new FragmentBatch(geometry, this.debrisMat, this.group));
  private readonly fragmentDummy = new THREE.Object3D();
  private readonly sprayOut = new THREE.Vector3();
  private readonly sprayAlong = new THREE.Vector3();
  private readonly stationary = new THREE.Vector3();

  /** Point light reused for the biggest explosions. */
  readonly flashLight = new THREE.PointLight(0xffa060, 0, 400 * KM, 1.5);
  private flashLightLife = 0;

  constructor() {
    this.tracerMesh = projectileBatch(boltGeometry(), this.tracerMax);
    this.group.add(this.tracerMesh);

    this.pdGeometry.setAttribute('position', new THREE.BufferAttribute(this.pdPositions, 3).setUsage(THREE.DynamicDrawUsage));
    this.pdGeometry.setAttribute('color', new THREE.BufferAttribute(this.pdColors, 3).setUsage(THREE.DynamicDrawUsage));
    this.pdLines = new THREE.LineSegments(this.pdGeometry, new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: 0.85, blending: THREE.AdditiveBlending, depthWrite: false }));
    this.pdLines.frustumCulled = false;
    this.pdGeometry.setDrawRange(0, 0);
    this.group.add(this.pdLines);

    this.group.add(this.torpedoes.casings, this.torpedoes.trails);
    this.group.add(this.flashLight, this.barriers.group, this.barriers.illumination, this.nuclear.group, this.discharges.mesh, this.wrecks.group);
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

  private spark(pos: THREE.Vector3, vel: THREE.Vector3, life: number, startScale: number, endScale: number, tex: THREE.Texture, color: number): Spark | undefined {
    if (this.sparks.length > 900) return;
    this.addSpark(this.sparkTextures.indexOf(tex), pos, vel, life, startScale, startScale, endScale, color);
    return this.sparks[this.sparks.length - 1];
  }

  // ------------------------------------------------------------ event hooks

  /**
   * What an energy projector does to plating while it rests on it: metal boiled off and thrown back up the beam,
   * and a glow that crawls out over the hull from where it rests. Call it every frame the beam is on a hull: it
   * throws something fourteen times a second, whatever the number of beams.
   */
  projectorBurn(end: THREE.Vector3, start: THREE.Vector3, weight: number, drift?: THREE.Vector3): void {
    if (this.coolingTime < this.nextBurn) return;
    this.nextBurn = this.coolingTime + 0.07;
    const back = this.sigSide.copy(start).sub(end);
    if (back.lengthSq() < 1e-8) back.set(0, 1, 0); else back.normalize();
    const size = 0.5 * weight, look = SIGNATURE_LOOKS.energy_projector;
    for (let i = 0; i < 2; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 2.2).addScaledVector(back, size * (3 + 3 * this.rng.next()));
      if (drift) v.add(drift);
      this.spark(end, v, 0.35 + 0.4 * this.rng.next(), size * 0.3, size * 0.04, this.softTex, i ? look.colour : 0xffffff);
    }
    const crawl = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1));
    crawl.addScaledVector(back, -crawl.dot(back)).multiplyScalar(size * 1.2);
    if (drift) crawl.add(drift);
    this.spark(end, crawl, 0.9, size * 0.9, size * 2.4, this.softTex, look.colour);
  }

  /**
   * A MAC's discharge: a great white-yellow flash thrown forward off the bow, a ring of shock about it that opens
   * across the line of fire, and white-hot gas from the coils blown out ahead. `heavy`: a second, wider ring.
   */
  macDischarge(position: THREE.Vector3, direction: THREE.Vector3, size: number, heavy = false): void {
    if (this.sparks.length > 900) return;
    this.spark(position, direction.clone().multiplyScalar(size * 2.6), 0.16, size * 0.8, size * 2.6, this.flashTex, 0xfff4c8);
    this.spark(position, direction.clone().multiplyScalar(size * 0.6), 0.34, size * 0.5, size * 1.7, this.softTex, 0xffd884);
    this.shockRing(position, direction, size * 0.15, 0.4, 0xffe6b0);
    if (heavy) this.shockRing(position, direction, size * 0.26, 0.7, 0xffc070);
    for (let i = 0; i < (heavy ? 12 : 8); i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 1.1).addScaledVector(direction, size * (5 + 6 * this.rng.next()));
      this.spark(position, v, 0.18 + 0.2 * this.rng.next(), size * 0.16, size * 0.02, this.softTex, i % 2 ? 0xffe6b0 : 0xffffff);
    }
    this.flashLight.position.copy(position); this.flashLight.color.setHex(0xffe2a8);
    this.flashLight.intensity = Math.max(this.flashLight.intensity, (heavy ? 60 : 34) * size * this.nuclear.flashScale); this.flashLightLife = 0.4;
  }

  /**
   * A signature weapon's launch, where it leaves the hull. `outward` is the way it leaves (a unit vector).
   * - `archer`: the pod's cell blown open: a small hard flash and a pale puff.
   * - `javelin`: a cold launch: a puff of gas thrown off the rack, then the motor's light a little way out.
   * - `overload`: an electrical snap: a blue-white discharge at the tube.
   * - `plasma_torpedo`: plasma welling out of its bank: a magenta bloom.
   * - `plasma_cannon`, `pulse_laser`: a glint at the mount, in the weapon's own colour.
   */
  launchFlash(signature: WeaponSignature, position: THREE.Vector3, outward: THREE.Vector3, size = 1): void {
    if (this.sparks.length > 900) return;
    const look = SIGNATURE_LOOKS[signature];
    switch (signature) {
      case 'archer':
        this.spark(position, outward.clone().multiplyScalar(size * 1.5), 0.12, size * 0.35, size * 0.9, this.flashTex, 0xfff0d0);
        this.spark(position, outward.clone().multiplyScalar(size * 0.7), 0.6, size * 0.3, size * 1.3, this.softTex, 0x59606c);
        break;
      case 'javelin':
        this.spark(position, outward.clone().multiplyScalar(size * 1.2), 0.5, size * 0.3, size * 1.5, this.softTex, 0x6c7888);
        this.spark(position.clone().addScaledVector(outward, size * 0.9), outward.clone().multiplyScalar(size * 3), 0.16, size * 0.3, size * 0.8, this.softTex, look.core);
        break;
      case 'overload':
        this.arc(position, size * 0.9, look.colour);
        break;
      case 'plasma_torpedo':
        this.spark(position, outward.clone().multiplyScalar(size * 0.8), 0.45, size * 0.5, size * 2.2, this.softTex, look.colour);
        this.spark(position, outward.clone().multiplyScalar(size * 0.8), 0.2, size * 0.3, size * 0.9, this.softTex, look.core);
        break;
      default:
        this.spark(position, outward.clone().multiplyScalar(size), 0.12, size * 0.3, size * 0.8, this.softTex, look.colour);
    }
  }

  signatureImpact(signature: WeaponSignature, position: THREE.Vector3, barrierDamage: number, hullDamage: number, centre?: THREE.Vector3, drift?: THREE.Vector3): boolean {
    if (signature === 'archer' || signature === 'javelin' || signature === 'energy_projector') return false;
    if (this.sparks.length > 900) return true;
    const total = barrierDamage + hullDamage, look = SIGNATURE_LOOKS[signature];
    if (!(total > 0)) return true;
    const out = centre ? this.sprayOut.copy(position).sub(centre) : this.sprayOut.set(0, 0, 0);
    const aimed = out.lengthSq() > 1e-6;
    if (aimed) out.normalize(); else out.set(0, 1, 0);
    const still = drift ?? new THREE.Vector3();
    const random = (): THREE.Vector3 => new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1));
    /** A direction along the surface: across `out`. */
    const along = (): THREE.Vector3 => { const v = random(); v.addScaledVector(out, -v.dot(out)); return v.lengthSq() > 1e-6 ? v.normalize() : v.set(1, 0, 0); };
    if (signature === 'mac') {
      const size = impactSize(total), stopped = barrierDamage > hullDamage;
      this.spark(position, still.clone(), 0.12, size * (stopped ? 0.4 : 0.7), size * (stopped ? 0.9 : 1.5), this.softTex, 0xffffff);
      // Stopped by a shield or a barrier, that is all of it: the field's own flare is the rest (barriers.ts).
      if (stopped) return true;
      this.shockRing(position, out, size * 0.11, 0.36, 0xffd9a0);
      const n = Math.min(26, 10 + Math.floor(hullDamage / 250));
      for (let i = 0; i < n; i++) {
        // Out of the wound in a cone, and some of it along the plating.
        const v = random().multiplyScalar(size * 0.9).addScaledVector(out, size * (1.6 + 2.6 * this.rng.next()));
        if (i % 4 === 0) v.copy(along()).multiplyScalar(size * (1.4 + 1.6 * this.rng.next()));
        this.spark(position, v.add(still), 0.45 + this.rng.next() * 0.8, size * (i % 3 === 0 ? 0.3 : 0.22), size * 0.03, this.softTex, i % 3 === 0 ? 0xfff6e0 : i % 3 === 1 ? 0xffc860 : 0xff8a2a);
      }
      const plates = Math.min(6, 1 + Math.floor(hullDamage / 700));
      for (let i = 0; i < plates; i++) this.shard(position, random().multiplyScalar(size * 0.5).addScaledVector(out, size * (0.8 + this.rng.next())).add(still), size * (0.03 + 0.04 * this.rng.next()), 3 + this.rng.next() * 4);
      return true;
    }
    if (signature === 'plasma_torpedo' || signature === 'plasma_cannon') {
      const size = impactSize(total) * (signature === 'plasma_torpedo' ? 0.8 : 0.55);
      this.spark(position, still.clone(), 0.14, size * 0.35, size * 0.9, this.softTex, look.core);
      this.spark(position, still.clone(), 0.5, size * 0.6, size * 1.9, this.softTex, look.colour);
      const blobs = signature === 'plasma_torpedo' ? 16 : 5;
      for (let i = 0; i < blobs; i++) {
        // Slow, and along the surface: it spreads over what it has hit and stays to boil. Each is small; there are many.
        const v = along().multiplyScalar(size * (0.25 + 0.75 * this.rng.next())).addScaledVector(out, size * 0.06);
        this.spark(position.clone().addScaledVector(v, 0.25), v.add(still), 0.8 + 1.6 * this.rng.next(), size * (0.14 + 0.14 * this.rng.next()), size * (0.3 + 0.3 * this.rng.next()), this.softTex, i % 5 === 0 ? look.core : i % 2 ? look.colour : look.trail);
      }
      for (let i = 0; i < blobs / 2; i++) this.spark(position, random().multiplyScalar(size * 0.6).addScaledVector(out, size * (1.2 + 1.6 * this.rng.next())).add(still), 0.4 + 0.5 * this.rng.next(), size * 0.12, size * 0.02, this.softTex, look.colour);
      return true;
    }
    if (signature === 'overload') {
      const size = Math.max(1.2, impactSize(total) * 1.3);
      this.arc(position, size, look.colour, still);
      for (let i = 0; i < 14; i++) {
        const v = along().multiplyScalar(size * (4 + 7 * this.rng.next())).addScaledVector(out, size * 0.4);
        this.spark(position, v.add(still), 0.25 + 0.45 * this.rng.next(), size * 0.2, size * 0.03, this.softTex, i % 3 === 0 ? 0xffffff : i % 3 === 1 ? look.colour : look.trail);
      }
      return true;
    }
    // A pulse laser's bolt.
    this.spark(position, still.clone(), 0.1, 0.25, 0.7, this.softTex, look.core);
    return true;
  }

  /** Muzzle flash for a mass accelerator shot. */
  muzzleFlash(pos: THREE.Vector3, dir: THREE.Vector3, size: number, reaper = false): void {
    // A compact white release at the emitter. The flash stays at the
    // launch point instead of swelling and chasing the departing round.
    const heavy = size > 1;
    const tint = reaper ? 0xffe3c4 : heavy ? 0xcceaff : 0xffdebb;
    this.spark(pos, dir.clone().multiplyScalar(size * .26), heavy ? .14 : .10, size * .53, size * .24,
      reaper ? this.redTex : heavy ? this.softTex : this.flashTex, tint);
  }

  /** Hull spray inherits the target's motion. Its short luminous tail is
   * measured in that same frame, so a fast ship cannot bend it sideways. */
  impact(pos: THREE.Vector3, barrierDamage: number, hullDamage: number, targetRadiusUnits: number,
    targetPos: () => THREE.Vector3 | undefined, damageType: string, glancing = false,
    incoming?: THREE.Vector3, drift = this.stationary, face?: THREE.Vector3): void {
    const total = barrierDamage + hullDamage;
    if (!(total > 0)) return;
    const size = Math.min(impactSize(total), .25 + Math.max(0, targetRadiusUnits) * .87);
    if (hullDamage <= 0) {
      // A field strike produces a short contact glint. The travelling
      // caustic comes from the actual local envelope, even on a graze.
      const diameter = size * (glancing ? .35 : .63);
      this.spark(pos, drift.clone(), .14, diameter, diameter * 1.36, this.blueTex, 0xb7dcff);
      return;
    }
    // A glancing hit on the roof or wing throws chips along that panel.
    // A radius from the ship centre can point out through its nose instead.
    const centre = face ? undefined : targetPos();
    const out = face ? this.sprayOut.copy(face) : centre ? this.sprayOut.copy(pos).sub(centre) : this.sprayOut.set(0, 0, 0);
    const along = incoming ? this.sprayAlong.copy(pos).sub(incoming).normalize() : this.sprayAlong.set(0,0,0);
    if (out.lengthSq() < 1e-6) out.copy(along).negate();
    const aimed = out.lengthSq() > 1e-6;
    if (aimed) {
      out.normalize();
      // Tangential momentum pulls hot chips along the plating.
      along.addScaledVector(out, -along.dot(out));
    }
    if (glancing) {
      const v = along.multiplyScalar(size * 2.7).addScaledVector(out, size * .48);
      const chip = this.spark(pos, drift.clone().add(v), .19, size * .22, size * .045, this.fireTex, 0xffdbad);
      if (chip) chip.splinter = v.clone();
      return;
    }
    const reaper = damageType === 'reaper_beam', thanix = damageType === 'thanix_stream';
    // A solid round gives one compact white strike. Hot fragments carry
    // the warm afterglow. Reuse the flash slot of the softer thermal hit.
    if (damageType === 'kinetic') this.spark(pos, drift.clone(), .105, size * .75, size * .24, this.softTex, 0xeaf6ff);
    else this.spark(pos, drift.clone(), .23, size * .52, size * 1.1, reaper ? this.redTex : this.fireTex, 0xffffff);
    const n = impactSparks(hullDamage);
    for (let i = 0; i < n; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian());
      v.multiplyScalar(size * (aimed ? .86 : 1.65));
      if (aimed) {
        // Keep fragments on the visible side of the impact. One in
        // four skims the surface while the rest clear the wound.
        const lift = i % 4 === 0 ? .36 : 1.58;
        v.addScaledVector(out, size * (lift + 1.63 * this.rng.next()) - v.dot(out));
        v.addScaledVector(along, size * (i % 4 === 0 ? 2.3 : .85));
      }
      const hot = i % 3 === 0;
      const tint = hot ? 0xfff5e6 : reaper ? 0xff834c : 0xffba7a;
      const chip = this.spark(pos, v, .42 + this.rng.next() * .46, size * (hot ? .119 : .084), size * .012, this.fireTex, tint);
      if (chip) {
        chip.splinter = v.clone();
        v.add(drift);
      }
    }
    if (hullDamage > 400) {
      // A tight flash at contact, then torn plates drifting with the hull.
      this.spark(pos, drift.clone(), .094, size * .62, size * .31, this.softTex, thanix ? 0xc9e8ff : 0xffeed0);
      const plates = Math.min(5, 1 + Math.floor(hullDamage / 900));
      for (let i = 0; i < plates; i++) {
        const v = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian()).multiplyScalar(size * .43);
        if (aimed) v.addScaledVector(out, size * (.5 + this.rng.next()));
        this.shard(pos, v.add(drift), size * (.03 + .04 * this.rng.next()), 3 + this.rng.next() * 4);
      }
      this.spark(pos, drift.clone().addScaledVector(out,size * .23), .82, size * .12, size * .57, this.cloud,
        reaper ? 0xff754d : 0xffc496);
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
      // Each pocket starts at the seam. Its velocity carries it into space,
      // so the first frame has no detached fireballs hovering around the ship.
      off.clampLength(0, size * .81);
      this.spark(pos.clone().addScaledVector(off, .13), off.multiplyScalar(.58).add(velocity),
        .5 + this.rng.next() * .8, s * .45, s * 2.17, this.cloud, reaper ? 0xff7350 : 0xffffff);
    }
    // Molten metal, fast and bright, and plating, slower and for longer.
    const streaks = Math.min(26, Math.round(8 * shards + size), 900 - this.sparks.length);
    for (let i = 0; i < streaks; i++) {
      const way = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).normalize();
      const start = pos.clone().addScaledVector(way, size * .055);
      const ejecta = way.multiplyScalar(size * (.6 + 1.28 * this.rng.next()));
      this.spark(start, ejecta.clone().add(velocity), .6 + this.rng.next() * 1.1,
        size * .087, size * .007, this.fireTex, reaper ? 0xff7a48 : i % 2 ? 0xffb060 : 0xfff0d0);
      this.sparks[this.sparks.length-1].ejecta = ejecta;
    }
    const plates = Math.min(90, MAX_FRAGMENTS-this.fragments.length, Math.floor(8 + size * 5 * shards));
    for (let i = 0; i < plates; i++) {
      const way = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1));
      this.shard(pos.clone().addScaledVector(way, size * 0.14), way.multiplyScalar(size * 0.22).add(velocity), size * (0.012 + this.rng.next() ** 2 * 0.05), 8 + this.rng.next() * 9);
    }
    if (big && 40 * size * flash > this.flashLight.intensity) {
      this.flashLight.position.copy(pos);
      this.flashLight.color.setHex(reaper ? 0xff8a60 : 0xffb070);
      this.flashLight.intensity = (reaper ? 14 : 40) * size * Math.max(0.4, flash);
      this.flashLightLife = 1;
    }
  }

  /**
   * A drive core breaching as a hull parts: the flash and the cloud of a detonation in the open (nuclear.ts), sized
   * to the hull and to nothing in the simulation, which has already destroyed the ship.
   */
  coreBreach(position: THREE.Vector3, lengthUnits: number, velocity: THREE.Vector3, detail = 1, orientation = new THREE.Quaternion()): void {
    // A cloud three tenths of the hull's length across.
    const payload = Math.max(60, 40 * (10 ** ((0.3 * lengthUnits - 0.9) / 1.5) - 1));
    const plan = planDetonation('external', Math.min(payload, 2900), lengthUnits, 1);
    plan.drive = true;
    this.nuclear.detonate(plan, position, new THREE.Vector3(0, 1, 0).applyQuaternion(orientation), velocity, undefined, detail);
    if (detail >= .5) this.discharges.start(position, velocity, orientation, lengthUnits, false);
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
    anchor?: () => THREE.Vector3 | undefined, detail = 1, contactOnly = false): void {
    const plan = planDetonation('internal', payloadDamage, targetLength, hullDamage);
    const outward = entry.clone().sub(centre);
    if (outward.lengthSq() < 1e-9) outward.set(0, 0, -1);
    if (contactOnly) {
      this.nuclear.detonate(contactFlash(plan, targetLength), entry, outward, velocity, anchor, detail);
      return;
    }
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
  /** A narrow exit spray and a slower fan of incandescent armour, using the shared spark pool. */
  tearThrough(pos: THREE.Vector3, axis: THREE.Vector3, length: number): void {
    const plates = Math.min(12, MAX_FRAGMENTS - this.fragments.length);
    for (let i = 0; i < plates; i++) {
      const spray = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian())
        .normalize().multiplyScalar(.32).addScaledVector(axis, i % 3 ? .8 : -.3);
      this.shard(pos.clone(), spray.multiplyScalar(length * (.4 + this.rng.next())),
        length * (.025 + this.rng.next() * .055), 3 + this.rng.next() * 4);
    }
    const count = Math.min(24, 740 - this.sparks.length);
    for (let i = 0; i < count; i++) {
      const jet = i % 3 !== 0;
      const v = new THREE.Vector3(this.rng.gaussian(), this.rng.gaussian(), this.rng.gaussian())
        .multiplyScalar(.24).addScaledVector(axis, jet ? 1.35 : -.38).multiplyScalar(length);
      this.spark(pos.clone(), v, .65 + this.rng.next() * 1.1, length * (jet ? .074 : .12),
        length * .009, this.fireTex, jet ? 0xffedbb : 0xff5727);
    }
  }

  lanceDischarge(position: THREE.Vector3, direction: THREE.Vector3, size: number, colour: number, ring = true): void {
    this.spark(position, direction.clone().multiplyScalar(size * .34), .19, size * .92, size * .46, this.flashTex, 0xffffff);
    this.spark(position, direction.clone().multiplyScalar(size * .12), .43, size * .65, size * 1.55, this.blueTex, colour);
    if (ring && this.nuclearRings.length < 12) this.shockRing(position, direction, size * 0.5, 0.6, colour);
    this.flashLight.position.copy(position); this.flashLight.color.setHex(colour); this.flashLight.intensity = Math.max(this.flashLight.intensity, 40 * size); this.flashLightLife = 0.5;
  }

  /**
   * A round with a blast going off: `radius` is the blast's reach in render units. A white core, a ball of the
   * round's colour that swells to the blast's edge, two shock rings at right angles that run out to it, and
   * incandescent fragments. Drawn from the shared spark batches and the ring pool, so it costs no draw call.
   */
  kineticBlast(position: THREE.Vector3, radius: number, colour: number, travel = new THREE.Vector3(0, 0, 1)): void {
    if (this.sparks.length > 890 || this.nuclearRings.length >= 12) return;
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
    for (let i = 0; i < 40 && this.sparks.length < 900; i++) {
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
      // A Reaper's limb is hundreds of metres of solid carapace: it comes away slowly, and goes on being there.
      const loose = reaper ? .4 : 1;
      this.wrecks.addPiece(piece, breakupVelocity(offset, size, this.rng).multiplyScalar(loose).add(velocity),
        new THREE.Vector3(this.rng.gaussian(0, 0.35), this.rng.gaussian(0, 0.35), this.rng.gaussian(0, 0.35)).multiplyScalar(reaper ? .3 : 1), (8 + this.rng.next() * 6) * (reaper ? 5 : 1),
        Math.max(0.2, box.getSize(new THREE.Vector3()).length()), reaper, `${i}:${Math.round(pos.x * 7 + pos.z * 13)}`);
    });
  }

  /** A fireball of the given size (render units): fire, a core flash, a cloud, plating, and the pooled light for a big one. */
  private fireballOf(pos: THREE.Vector3, size: number, reaper: boolean, velocity: THREE.Vector3, flash: number): void {
    const big = size > 4;
    const n = Math.min(899 - this.sparks.length, Math.round((big ? 24 : size > 1.5 ? 12 : 6) * flash));
    for (let i = 0; i < n; i++) {
      const off = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.45);
      const delay = i < 2 ? 0 : this.rng.next() ** 1.5 * (big ? .86 : .24);
      const life = .58 + this.rng.next()*.85;
      const s = size * (.23 + this.rng.next()*.35);
      const jet = i%3 === 0;
      const relative = off.clone().multiplyScalar(jet ? 2.35 : .27);
      this.spark(pos.clone().addScaledVector(off,.34), velocity.clone().add(relative), life,
        jet ? size*.11 : s*.3, jet ? size*.008 : s*1.55,
        jet ? this.fireTex : this.cloud, jet ? 0xffc993 : reaper ? 0xff805f : 0xffffff);
      const spark = this.sparks[this.sparks.length-1];
      spark.delay = jet ? 0 : delay;
      if (jet) spark.ejecta = relative;
    }
    // Core flash.
    this.spark(pos, velocity.clone(), 0.35, size * 0.8, size * 2.2, this.flashTex, 0xffffff);
    // Smoke / debris cloud.
    for (let i = 0; i < explosionSmoke(size) && this.sparks.length < 900; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.5).add(velocity);
      this.spark(pos, v, 4 + this.rng.next() * 4, size * 0.4, size * 2.2, this.smokeTex, 0x9a9a9a);
    }
    // Plating thrown clear.
    const fragments = Math.min(60, MAX_FRAGMENTS-this.fragments.length, Math.floor(size * 5));
    for (let i = 0; i < fragments; i++) {
      this.shard(pos.clone().add(new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.3)),
        new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.35).add(velocity), size * (0.02 + this.rng.next() ** 2 * 0.07), 12 + this.rng.next() * 10);
    }
    // Fragments from all breakups are committed together in update().
    if (big) {
      this.flashLight.position.copy(pos);
      this.flashLight.color.setHex(reaper ? 0xff8a60 : 0xffb070);
      // A Reaper's own fire is a red light. Kept low, or it paints the whole hull.
      this.flashLight.intensity = (reaper ? 14 : 60) * size;
      this.flashLightLife = 1.2;
    }
  }

  /** Secondary explosion along a dying capital ship (pre-destruction sequence). */
  /** A secondary explosion on a dying hull. `drift` is the hull's own velocity, so the burst stays with it. */
  secondary(pos: THREE.Vector3, size: number, drift = new THREE.Vector3()): void {
    this.spark(pos, drift.clone(), .61, size*.23, size*1.2, this.cloud, 0xffffff);
    for (let i = 0; i < 4; i++) {
      const v = new THREE.Vector3(this.rng.gaussian(0, 1), this.rng.gaussian(0, 1), this.rng.gaussian(0, 1)).multiplyScalar(size * 0.5).add(drift);
      this.spark(pos, v, 0.8, size * 0.15, size * 0.03, this.fireTex, 0xffc080);
    }
  }

  // --------------------------------------------------------- per-frame sync

  /** Place the positive end of the stroke exactly on the tip. */
  private orientTracer(frame: THREE.Matrix4, px: number, py: number, pz: number, width: number, length: number): void {
    const dir = this.tracerAxis, right = this.tracerRight, up = this.tracerUp;
    if (Math.abs(dir.y) < .98) right.set(dir.z, 0, -dir.x);
    else right.set(0, -dir.z, dir.y);
    right.setLength(width);
    up.crossVectors(dir, right);
    dir.multiplyScalar(length);
    frame.makeBasis(right, up, dir).setPosition(px - dir.x * .5, py - dir.y * .5, pz - dir.z * .5);
  }

  /** The worker removes a stopped round before presenting its final tick.
   * Hold just the last length of hot wake, ending on the corrected surface.
   * Never stretch a short flight back past its launch point. */
  terminalTracer(e: Extract<BattleEvent, { type: 'projectile_impact' }>, pos: THREE.Vector3, weapon?: WeaponDef): void {
    const origin = e.trailOrigin;
    if (weapon?.signature || !origin || e.through !== undefined || weapon?.kind !== 'mass_accelerator' ||
        weapon.pierce || weapon.damage < 600 || !(e.hullDamage > 0 || e.barrierDamage > 0)) return;
    const dir = this.tracerAxis.set(pos.x - origin.x * KM, pos.y - origin.y * KM, pos.z - origin.z * KM);
    const flight = dir.length();
    if (!(flight > 1e-5)) return;
    dir.multiplyScalar(1 / flight);
    const size = tracerSize(weapon.damage), scale = tracerScale(weapon.damage);
    const length = Math.min(flight, wakeLength(weapon.projectileSpeed * KM, true, size.length, scale, weapon));
    const wake = this.coolingWakes[this.coolingNext];
    this.orientTracer(wake.frame, pos.x, pos.y, pos.z, size.width * scale, length);
    wake.tint.setHex(tracerColour(weapon));
    wake.start = this.coolingTime;
    this.coolingNext = (this.coolingNext + 1) % COOLING_LIMIT;
    this.coolingCount = Math.min(this.coolingCount + 1, COOLING_LIMIT);
  }

  /** Update tracers from simulation projectiles (positions in km). */
  setTracers(items: readonly FlightDraw[], alpha: number, dt: number, pinnedId?:number, optics?:BattleOptics): void {
    let n = 0;
    const dir = this.tracerAxis;
    let lastTint = -1;
    // Leave the common unsaturated path at one pass. A tracked round gets
    // the first slot even when it would normally be skipped by the belt.
    const selection = items.length > this.tracerMax || pinnedId !== undefined ? this.tracerSelection : undefined;
    const count = selection ? selection.select(items, pinnedId) : items.length;
    for (let i = 0; i < count; i++) {
      const it = items[selection ? selection.indices[i] : i];
      const calibre=it.weapon?.damage??(it.big?900:50);
      const big=calibre>=600;
      if (!selection && !it.weapon?.signature && !tracerShown(calibre, it.id ?? 0)) continue;
      // Match the hull interpolation interval. Extrapolating here drew
      // fast slugs through a deck before the next collision tick.
      const prev = it.prevPos ?? it.pos;
      const px = (prev.x + (it.pos.x - prev.x) * alpha) * KM;
      const py = (prev.y + (it.pos.y - prev.y) * alpha) * KM;
      const pz = (prev.z + (it.pos.z - prev.z) * alpha) * KM;
      dir.set(it.vel.x, it.vel.y, it.vel.z);
      const speed = dir.length() * KM;
      if (!(speed > 0)) continue;
      dir.multiplyScalar(KM / speed);
      if (optics && it.shooterId === optics.owner)
        optics.trace(it, px,py,pz,dir,speed,alpha,dt);
      const signature = it.weapon?.signature;
      if (signature) {
        if (signature === 'mac' || signature === 'plasma_cannon' || signature === 'pulse_laser')
          this.signatures.round(signature, it, calibre, alpha, dt, px, py, pz, dir, speed);
        continue;
      }
      // Subtle calibre-dependent visual thickness: large HADES/NOVA
      // projectiles read as heavy axial slugs, not a global bloom flash.
      // Projectile origin, timing, trajectory and impact remain sim-owned.
      const superHeavy = tracerScale(calibre);
      // Secondary guns are fine streaks, so the main batteries read first (see visualWeight.ts).
      const size = tracerSize(calibre);
      // A piercing round is drawn as a long lance of light: it is through the line before the eye has followed it.
      let len = wakeLength(speed, big, size.length, superHeavy, it.weapon);
      // Keep the tip on the simulated round, the entire wake behind it.
      if (it.weapon && it.ttl !== undefined)
        len = railStreak(len, speed, it.ttl + (it.prevPos ? (1 - alpha) * dt : 0), it.weapon);
      // Build the oriented frame directly. Thousands of lookAt calls would
      // also update world matrices and round-trip through Euler angles.
      this.orientTracer(this.tracerFrame, px, py, pz, size.width * superHeavy, len);
      const tint = tracerColour(it.weapon);
      if (tint !== lastTint) { this.tracerColour.setHex(tint); lastTint = tint; }
      this.tracerMesh.setColorAt(n, this.tracerColour);
      this.tracerMesh.setMatrixAt(n++, this.tracerFrame);
    }
    const cooling = this.tracerMesh.geometry.getAttribute('cooling') as THREE.InstancedBufferAttribute | undefined;
    if (cooling) {
      cooling.array.fill(0, 0, n);
      // Live tracks always win. Discard old or crowded-out wakes for good
      // so they cannot flash back on when the next volley clears.
      this.coolingCount = Math.min(this.coolingCount, this.tracerMax - n);
      for (let i = 0; i < this.coolingCount; i++) {
        const wake = this.coolingWakes[(this.coolingNext + COOLING_LIMIT - 1 - i) % COOLING_LIMIT];
        const age = (this.coolingTime - wake.start) / COOLING_LIFE;
        if (age >= 1) { this.coolingCount = i; break; }
        cooling.setX(n, Math.max(.001, age));
        this.tracerMesh.setColorAt(n, wake.tint);
        this.tracerMesh.setMatrixAt(n++, wake.frame);
      }
    }
    this.tracerMesh.count = n;
    if (!n) return;
    for (const a of [this.tracerMesh.instanceMatrix, this.tracerMesh.instanceColor, cooling]) {
      if (!a) continue;
      a.clearUpdateRanges();
      a.addUpdateRange(0, a.itemSize * n);
      a.needsUpdate = true;
    }
  }

  setMissiles(items: Parameters<Torpedoes['update']>[0], alpha: number, dt: number, eye?: THREE.Vector3, time = 0, reduced = false): void {
    this.torpedoes.update(items, alpha, dt, eye, time, reduced, this.signatures);
  }

  /** Active beams: reuse geometry, meshes and impact sprites instead of
   * searching the pool and spawning a short-lived spark on every frame. */
  setBeams(beams: { start: THREE.Vector3; end: THREE.Vector3; kind: BeamLook; intensity: number; miss?: boolean }[]): void {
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
      // Pooled slots can alternate between a miss and a contact every tick.
      slot.core.geometry = slot.glow.geometry = beam.miss ? this.missedBeamGeometry : this.beamGeometry;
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
      slot.impact.visible = !beam.miss;
      slot.impact.position.copy(beam.end);
      slot.impact.scale.setScalar(coreR * 9);
      const mat = slot.impact.material as THREE.SpriteMaterial;
      // Collectors leave an amber contact. Pooled slots can change
      // faction every frame, so restore the tint as well as the texture.
      mat.map = collector ? this.softTex : reaper ? this.redTex : this.blueTex;
      mat.color.setHex(collector ? 0xffce54 : 0xffffff);
      mat.opacity = .85 * this.nuclear.flashScale;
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
  setPointDefence(lines: readonly { from: {x:number;y:number;z:number}; to: {x:number;y:number;z:number}; kind?: 'gardian'|'reaper_pd'; reaper?:boolean; signature?: WeaponSignature; ttl?: number }[], positionScale = 1): void {
    let n=0;
    const capacity=512;
    const stride=Math.max(1,Math.ceil(lines.length/capacity));
    for(let index=0;index<lines.length&&n<capacity;index+=stride){
      const l=lines[index];
      if (l.signature) {
        this.signatures.pulse(l.from, l.to, positionScale, l.ttl ?? .07, l.signature === 'plasma_cannon');
        continue;
      }
      const i=n++*6;
      this.pdPositions[i]=l.from.x*positionScale;
      this.pdPositions[i+1]=l.from.y*positionScale;
      this.pdPositions[i+2]=l.from.z*positionScale;
      this.pdPositions[i+3]=l.to.x*positionScale;
      this.pdPositions[i+4]=l.to.y*positionScale;
      this.pdPositions[i+5]=l.to.z*positionScale;
      const reaper=l.reaper??(l.kind==='reaper_pd');
      // The thin interceptor line fades with the flash clock. Keep its
      // emitter brighter than the free tip, including on a paused frame.
      const age = THREE.MathUtils.smoothstep(l.ttl ?? .1,0,.095);
      const glow = pointDefenceBrightness(reaper) * (.31 + .69*age) * this.nuclear.flashScale;
      const r=(reaper?1:.5)*glow, g=(reaper?.25:.95)*glow, b=(reaper?.15:1)*glow;
      this.pdColors[i]=r;this.pdColors[i+1]=g;this.pdColors[i+2]=b;
      this.pdColors[i+3]=r*.61;this.pdColors[i+4]=g*.61;this.pdColors[i+5]=b*.61;
    }
    this.pdGeometry.setDrawRange(0,n*2);
    if (n) {
      for (const attr of [this.pdGeometry.attributes.position, this.pdGeometry.attributes.color]) {
        const buffer = attr as THREE.BufferAttribute;
        buffer.clearUpdateRanges();
        buffer.addUpdateRange(0,n*6);
        buffer.needsUpdate = true;
      }
    }
  }

  update(dt: number, eye?: THREE.Vector3): void {
    this.signatures.commit(dt);
    this.coolingTime += dt;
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
    const brightness = this.eclipse ? this.nuclear.flashScale : 1;
    let written = 0, tailBudget = 180;
    for (const batch of this.sparkBatches) batch.begin();
    for (const s of this.sparks) {
      // Newly queued sparks must survive their first presented frame,
      // even when a catch-up or accelerated tick spans the whole flash.
      let elapsed = dt;
      if (s.delay) {
        const skip = Math.min(s.delay, elapsed);
        s.delay -= skip;
        elapsed -= skip;
        s.pos.addScaledVector(s.vel, skip);
        if (s.delay > 0) { this.sparks[written++] = s; continue; }
      }
      const step = s.life === s.maxLife ? Math.min(elapsed, s.maxLife * .25) : elapsed;
      s.life -= step;
      if (s.life <= 0) continue;
      const t = 1 - s.life / s.maxLife;
      s.pos.addScaledVector(s.vel, step);
      const alpha = t < .1 ? t/.1 : (1-t)/.9;
      if (s.batch === this.cloudBatch) {
        const scale = s.startScale+(s.endScale-s.startScale)*t*(2-t);
        this.sparkBatches[s.batch].push(s.pos.x,s.pos.y,s.pos.z,scale,s.maxLife+s.startScale,
          s.g*(1-.9*t),s.b*(1-t)*(1-t),brightness*alpha*.84);
      } else if (s.splinter) {
        const span = Math.min(s.maxLife - s.life, .083 * (1 - .48*t));
        this.sparkBatches[s.batch].push(s.pos.x,s.pos.y,s.pos.z,s.startScale+(s.endScale-s.startScale)*t,
          s.r,s.g*(1-.8*t),s.b*(1-t)*(1-t),alpha*this.nuclear.flashScale,s.splinter,span,s.maxLife,false,true);
      } else {
        this.sparkBatches[s.batch].push(s.pos.x,s.pos.y,s.pos.z,s.startScale+(s.endScale-s.startScale)*t,s.r,s.g,s.b,brightness*alpha,
          s.profile === 'glow' ? undefined : s.vel, s.maxLife - s.life, s.maxLife, s.profile === 'cloud');
      }
      if (s.ejecta && tailBudget > 0) {
        // Only the hot end of a fragment emits light. Sample its wake
        // in the wreck's frame, so moving hulls do not trail backwards.
        const e = s.ejecta;
        const span = Math.min(s.maxLife - s.life,.135);
        for (let i = 1; i <= 5 && tailBudget > 0; i++, tailBudget--) {
          const k = i / 6, back = k * span;
          const fade = (1-k)*(1-t);
          this.sparkBatches[s.batch].push(s.pos.x-e.x*back,s.pos.y-e.y*back,s.pos.z-e.z*back,
            s.startScale*(.82-.53*k)*(1-.76*t),s.r,s.g*(1-k),s.b*(1-k)*(1-k),brightness*fade*.71);
        }
      }
      this.sparks[written++] = s;
    }
    this.sparks.length = written;
    // Generic fragments.
    let remaining = 0;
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
      this.fragments[remaining++] = f;
    }
    this.fragments.length = remaining;
    for (const batch of this.sparkBatches) batch.commit();
    this.drawFragments();
    this.wrecks.update(dt);
    this.barriers.update(dt, eye, this.nuclear.flashScale);
    this.nuclear.update(dt);
    this.discharges.update(dt, this.nuclear.flashScale);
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
    this.signatures.sigBoost = Math.max(1, Math.min(boost, 2.2));
    this.barriers.hdr = true;
    this.nuclear.setHdr(boost);
    this.beamCoreMatReaper.color.setRGB(1.0 * boost, 0.42 * boost, 0.3 * boost);
    this.beamCoreMatThanix.color.setRGB(0.4 * boost, 0.62 * boost, 1.0 * boost);
    this.beamCoreMatCollector.color.setRGB(1.0 * boost, 0.78 * boost, 0.24 * boost);
  }

  dispose(): void {
    this.clear();
    this.barriers.dispose();
    this.torpedoes.casings.dispose();
    const geometries = new Set<THREE.BufferGeometry>([this.beamGeometry, this.missedBeamGeometry]);
    const materials = new Set<THREE.Material>();
    this.group.traverse(object => {
      const mesh = object as THREE.Mesh;
      if (mesh.geometry) geometries.add(mesh.geometry);
      if (mesh.material) for (const m of Array.isArray(mesh.material) ? mesh.material : [mesh.material]) materials.add(m);
    });
    for (const geometry of geometries) geometry.dispose();
    for (const material of materials) material.dispose();
    for (const beam of this.beamPool) beam.impact.material.dispose();
    for (const texture of this.sparkTextures) texture.dispose();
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
    this.discharges.clear();
    for (const ring of this.nuclearRings) { this.group.remove(ring.mesh); ring.mesh.visible = false; this.ringPool.push(ring.mesh); }
    this.nuclearRings = [];
    this.setBeams([]);
    this.setPointDefence([]);
    this.tracerMesh.count = 0;
    this.coolingCount = this.coolingNext = this.coolingTime = 0;
    this.torpedoes.clear();
    this.signatures.clear();
    this.nextBurn = 0;
    this.flashLight.intensity = 0;
  }
}
