import * as THREE from 'three';
import type { WeaponSignature } from '@/data/types';
import type { Vec3 } from '@/core/vec3';
import { SparkBatch } from './effectBatches';
import { KM } from './geometry';
import { railStreak } from './projectileTrails';
import { PROJECTOR_CORE, SIGNATURE_LOOKS, macRound, plasmaBoltSize, plasmaTorpedoSize,
  missileAge, projectorProfile, pulseLit, type SignatureLook } from './visualWeight';

/** What a round or a missile in flight is drawn from: the simulation's own projectile or missile serves. */
export interface FlightDraw {
  shooterId?: string;
  id?: number;
  prevPos?: Vec3;
  pos: { x: number; y: number; z: number };
  vel: { x: number; y: number; z: number };
  big?: boolean;
  ttl?: number;
  alive?: boolean;
  weapon?: { damage: number; blast?: unknown; pierce?: unknown; projectileSpeed?: number; range?: number; signature?: WeaponSignature };
}

/** Signature sprites drawn in a frame at most, bars at most, shots from a weapon that strikes at once kept at a time, and lengths of trail kept. */
export const SIGNATURE_SPRITES = 6144, SIGNATURE_BARS = 2304, SIGNATURE_PULSES = 192, SIGNATURE_PUFFS = 1536;
const PUFF_STRIDE = 14;
/** A MAC's capacitors as they fill: white with yellow in it (linear). */
const SIGNATURE_CHARGE: readonly [number, number, number] = [1, 0.9, 0.55];

/** A number from 0 to 1 that is the same for the same `n` and has nothing to do with its neighbours'. */
function scatter(n: number): number {
  const x = Math.sin(n * 12.9898 + 78.233) * 43758.5453;
  return x - Math.floor(x);
}

/** A colour as the sprite and bar batches take it: linear red, green and blue. */
type Linear = readonly [number, number, number];
function linear(hex: number): Linear {
  const c = new THREE.Color().setHex(hex);
  return [c.r, c.g, c.b];
}
interface LinearLook { colour: Linear; core: Linear; trail: Linear }
const linearLook = (look: SignatureLook): LinearLook => ({ colour: linear(look.colour), core: linear(look.core), trail: linear(look.trail) });

const attr = () => new THREE.InstancedBufferAttribute(new Float32Array(SIGNATURE_BARS * 4), 4).setUsage(THREE.DynamicDrawUsage);

/** A billboard ribbon costs two triangles. One draw includes all projectors,
 * tracer rods, wakes, electrical spurs and pulses, even in a mixed fleet.
 * Misses cool over the last part of the ray, with no contact bloom. */
function makeRibbons(buffers: Record<string, THREE.InstancedBufferAttribute>) {
  const geometry = new THREE.InstancedBufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute([-1,0,0, 1,0,0, -1,1,0, 1,1,0], 3));
  geometry.setIndex([0,1,2, 2,1,3]);
  for (const [key, value] of Object.entries(buffers)) geometry.setAttribute(key, value);
  geometry.instanceCount = 0;
  const material = new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide, forceSinglePass: true,
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 tail, axis, tint;
      varying vec4 vTint;
      varying vec4 vUv;
      void main() {
        vec3 base = (modelViewMatrix * vec4(tail.xyz,1.)).xyz;
        vec3 line = mat3(modelViewMatrix) * axis.xyz;
        vec3 span = cross(line,-base);
        span *= inversesqrt(max(.00000001,dot(span,span)));
        vec3 p = base + line * position.y;
        p += span * (position.x * min(.7 * tail.w,.045 * length(p)));
        vTint = tint;
        vUv = vec4(position.xy,axis.w,min(.38, tail.w/max(.001,length(line))));
        gl_Position = projectionMatrix * vec4(p,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec4 vTint;
      varying vec4 vUv;
      void main() {
        #include <logdepthbuf_fragment>
        float edge = 1. - smoothstep(.23,1.,abs(vUv.x));
        float runout = 1.;
        if (vUv.z > .5) {
          float feather = max(.0001,vUv.w);
          runout *= smoothstep(0., feather, vUv.y);
          runout *= 1. - smoothstep(vUv.z > 1.5 ? .54 : 1.-feather*.35, 1., vUv.y);
        }
        if (vUv.z < -.5) runout *= vUv.y*vUv.y;
        gl_FragColor = vec4(vTint.rgb, vTint.a * edge * runout);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = 'Signatures • flight and discharge';
  mesh.frustumCulled = mesh.visible = false;
  mesh.renderOrder = 5;
  return mesh;
}

export class SignatureBatch {
  private readonly buffers = { tail: attr(), axis: attr(), tint: attr() };
  readonly ribbons = makeRibbons(this.buffers);
  readonly lights: SparkBatch;
  private readonly looks = Object.fromEntries(Object.entries(SIGNATURE_LOOKS).map(([id, look]) =>
    [id, linearLook(look)])) as Record<WeaponSignature, LinearLook>;
  private readonly macs = new Map<number, ReturnType<typeof macRound>>();
  private barCount = 0;
  private pulseCount = 0;
  private sigClock = 0;
  private trailUntil = 0;
  private readonly tint: [number, number, number] = [0, 0, 0];
  sigBoost = 1;
  reduced = false;
  /** Lengths of trail: where each ends and began, when it was laid, how long it lasts, its width, colour, kind and missile. */
  private readonly puffs = new Float32Array(SIGNATURE_PUFFS * PUFF_STRIDE);
  private puffNext = 0;
  /** For each missile that leaves a trail: the last step of its flight a length was laid at, and where in the ring that length is. */
  private readonly puffStep = new Map<number, number>();
  private readonly puffLast = new Map<number, number>();
  private readonly sigDir = new THREE.Vector3();
  private readonly sigSide = new THREE.Vector3();

  constructor(group: THREE.Group, texture: THREE.Texture) {
    this.lights = new SparkBatch(texture, true, SIGNATURE_SPRITES);
    this.lights.mesh.name = 'Signatures • plasma and light';
    this.lights.mesh.visible = false;
    group.add(this.ribbons, this.lights.mesh);
  }

  clear() {
    this.puffs.fill(0);
    this.puffLast.clear();
    this.puffStep.clear();
    this.puffNext = this.sigClock = this.trailUntil = this.pulseCount = this.barCount = 0;
    this.lights.begin();
    this.commit(0);
  }

  commit(dt: number) {
    if (this.trailUntil > this.sigClock && this.barCount < SIGNATURE_BARS) this.trails();
    this.sigClock += Math.max(0, dt);
    this.ribbons.visible = this.barCount > 0;
    this.ribbons.geometry.instanceCount = this.barCount;
    if (this.barCount) for (const attr of Object.values(this.buffers)) {
      attr.clearUpdateRanges();
      attr.addUpdateRange(0, this.barCount * 4);
      attr.needsUpdate = true;
    }
    this.lights.commit();
    this.lights.mesh.visible = this.lights.count > 0;
    this.lights.begin();
    this.pulseCount = this.barCount = 0;
  }

  private profile(calibre: number) {
    let shape = this.macs.get(calibre);
    if (!shape) {
      shape = macRound(calibre);
      if (this.macs.size >= 128) this.macs.clear();
      this.macs.set(calibre, shape);
    }
    return shape;
  }

  private glow(x: number, y: number, z: number, size: number, colour: Linear, opacity: number, gain = 1): void {
    this.lights.push(x, y, z, size, colour[0] * gain, colour[1] * gain, colour[2] * gain, opacity * (this.reduced ? .48 : 1));
  }

  private bar(x: number, y: number, z: number, dx: number, dy: number, dz: number, width: number, length: number, colour: Linear, gain: number, profile = 0): void {
    if (this.barCount >= SIGNATURE_BARS || length < 1e-6) return;
    const n = this.barCount++;
    dx *= length; dy *= length; dz *= length;
    this.buffers.tail.setXYZW(n, x - dx / 2, y - dy / 2, z - dz / 2, width);
    this.buffers.axis.setXYZW(n, dx, dy, dz, profile);
    this.buffers.tint.setXYZW(n, colour[0], colour[1], colour[2], gain * (this.reduced ? .62 : 1));
  }

  round(signature: 'mac' | 'plasma_cannon' | 'pulse_laser', it: FlightDraw, calibre: number, alpha: number, dt: number,
        px: number, py: number, pz: number, dir: THREE.Vector3, speed: number): void {
    if (this.lights.count >= SIGNATURE_SPRITES && this.barCount >= SIGNATURE_BARS) return;
    const look = this.looks[signature], boost = this.sigBoost;
    if (signature === 'mac') {
      const m = this.profile(calibre);
      // Keep the tail behind the interpolated nose. On its launch frame even
      // the sheath is clipped to the distance travelled since the muzzle.
      const ttl = it.ttl === undefined ? undefined : it.ttl + (it.prevPos ? (1 - alpha) * dt : 0);
      const flown = railStreak(m.wake.length, speed, ttl, it.weapon ?? {});
      const core = Math.min(flown, m.core.length), sheath = Math.min(flown, m.sheath.length);
      const { x, y, z } = dir;
      this.bar(px-x*core/2, py-y*core/2, pz-z*core/2, x,y,z, m.core.width, core, look.core, boost, 1);
      this.bar(px-x*sheath/2, py-y*sheath/2, pz-z*sheath/2, x,y,z, m.sheath.width, sheath, look.colour, .64, 1);
      this.bar(px-x*flown/2, py-y*flown/2, pz-z*flown/2, x,y,z, m.wake.width, flown, look.trail, .15, -1);
      this.glow(px, py, pz, m.glow, look.colour, .74);
      this.glow(px, py, pz, m.glow * .35, look.core, .9, boost);
      return;
    }
    if (signature === 'plasma_cannon') {
      this.plasmaBolt(px, py, pz, dir, plasmaBoltSize(calibre) * (1 + 0.1 * Math.sin(this.sigClock * 17 + (it.id ?? 0))), look);
      return;
    }
    const length = Math.max(0.6, Math.min(2.4, speed * 0.012));
    this.bar(px - dir.x * length / 2, py - dir.y * length / 2, pz - dir.z * length / 2, dir.x, dir.y, dir.z, 0.09, length, look.colour, 0.6 * boost);
    this.glow(px, py, pz, 0.6, look.colour, 0.9);
  }

  /** A bolt of plasma `size` across: a haze, a body, a pale heart, and a tail of smaller lights behind it. `dir` is its heading. */
  private plasmaBolt(x: number, y: number, z: number, dir: THREE.Vector3, size: number, look: LinearLook): void {
    this.glow(x, y, z, size * 2.6, look.trail, 0.45);
    this.glow(x, y, z, size * 1.4, look.colour, 0.95);
    this.glow(x, y, z, size * 0.6, look.core, 1, this.sigBoost);
    for (let k = 1; k <= 3; k++) {
      const back = size * (0.35 + 0.42 * k);
      this.glow(x - dir.x * back, y - dir.y * back, z - dir.z * back, size * (1.25 - 0.28 * k), look.colour, 0.8 - 0.2 * k);
    }
  }

  /**
   * A missile of another navy's, or one of this simulator's own making. Returns false for one that is drawn as any
   * other missile is.
   * - `archer`: a small bright motor and a thin pale trail that stays where it was laid, and so curves as the
   *   missile homes. A heavier missile under the same signature (a nuclear one) has a bigger motor.
   * - `plasma_torpedo`: a teardrop of red and magenta plasma round a white-hot heart that swells as it flies and
   *   pulses, and leaves a glow along its path that fades.
   * - `overload`: a blue-white core with arcs crawling over it, never the same twice.
   * - `plasma_cannon` (a bolt the simulation guides): as the unguided bolt.
   * `eye` is the camera: close to it a missile is drawn smaller, as every missile is, and does not fill the picture.
   */

  missile(signature: WeaponSignature, it: FlightDraw, alpha: number, dt: number, eye: THREE.Vector3 | undefined, trailing: number): boolean {
    if (signature === 'javelin') return false;
    if (this.lights.count >= SIGNATURE_SPRITES) return false;
    const prev = it.prevPos ?? it.pos;
    const x = (prev.x + (it.pos.x - prev.x) * alpha) * KM;
    const y = (prev.y + (it.pos.y - prev.y) * alpha) * KM;
    const z = (prev.z + (it.pos.z - prev.z) * alpha) * KM;
    const ttl = it.ttl === undefined ? undefined : it.ttl + (it.prevPos ? (1 - alpha) * dt : 0);
    const dir = this.sigDir.set(it.vel.x, it.vel.y, it.vel.z);
    if (dir.lengthSq() < 1e-12) dir.set(0, 0, 1); else dir.normalize();
    const look = this.looks[signature], id = it.id ?? 0, clock = this.sigClock, boost = this.sigBoost;
    const distance = eye ? Math.hypot(x - eye.x, y - eye.y, z - eye.z) : Infinity;
    if (signature === 'archer') {
      const heavy = 1 + 0.8 * Math.min(1, (it.weapon?.damage ?? 0) / 3000);
      const near = Math.min(1, distance * 0.012 / (0.9 * heavy));
      this.glow(x, y, z, 0.9 * heavy * near, look.colour, 0.9);
      this.glow(x, y, z, 0.36 * heavy * near, look.core, 1, boost);
      this.layTrail(id, ttl, 0.8, trailing, x, y, z, 0.1 * heavy * near, look.trail, 0.22);
      return true;
    }
    if (signature === 'plasma_torpedo') {
      const full = plasmaTorpedoSize(it.weapon?.damage ?? 0, missileAge(ttl, it.weapon), clock, id);
      const size = full * Math.min(1, distance * 0.03 / full);
      this.glow(x, y, z, size * 3.2, look.trail, 0.5);
      this.glow(x, y, z, size * 1.7, look.colour, 1);
      this.glow(x, y, z, size * 0.7, look.core, 1, boost);
      // The teardrop: four lights behind it, each smaller than the last.
      for (let k = 1; k <= 4; k++) {
        const back = size * (0.3 + 0.5 * k);
        this.glow(x - dir.x * back, y - dir.y * back, z - dir.z * back, size * (1.45 - 0.27 * k), k < 3 ? look.colour : look.trail, 0.85 - 0.15 * k);
      }
      // The glow it leaves is as wide all along as the torpedo is at its full size: it does not pulse.
      const band = (0.5 + 0.3 * Math.min(1, (it.weapon?.damage ?? 0) / 1500)) * Math.min(1, size / full);
      this.layTrail(id, ttl, 1.8, trailing, x - dir.x * size * 1.3, y - dir.y * size * 1.3, z - dir.z * size * 1.3, band, look.trail, 0.36, true);
      return true;
    }
    if (signature === 'plasma_cannon') {
      const size = plasmaBoltSize(it.weapon?.damage ?? 0);
      this.plasmaBolt(x, y, z, dir, size * Math.min(1, distance * 0.03 / size), look);
      return true;
    }
    // Overload: the arcs are redrawn twenty-four times a second, each time somewhere else.
    const near = Math.min(1, distance * 0.02 / 0.8), beat = Math.floor(clock * 24), flicker = 0.7 + 0.3 * scatter(beat + id * 7.3);
    this.glow(x, y, z, 1.7 * near, look.colour, 0.55 * flicker);
    this.glow(x, y, z, 0.6 * near, look.core, 1, boost);
    for (let k = 0; k < 3; k++) {
      const seed = beat * 3.1 + id * 17 + k * 101;
      const a = this.sigSide.set(scatter(seed) - 0.5, scatter(seed + 1) - 0.5, scatter(seed + 2) - 0.5);
      if (a.lengthSq() < 1e-6) a.set(0, 1, 0); else a.normalize();
      const reach = (0.45 + 0.7 * scatter(seed + 3)) * near;
      this.bar(x + a.x * reach * 0.5, y + a.y * reach * 0.5, z + a.z * reach * 0.5, a.x, a.y, a.z, 0.05 * near, reach, k === 0 ? look.core : look.trail, 0.5);
      this.glow(x + a.x * reach, y + a.y * reach, z + a.z * reach, 0.22 * near, look.colour, 0.8);
    }
    return true;
  }

  /**
   * Lay the next length of a missile's trail, if its flight has come to the next step: from where the last length
   * ended to where the missile is now, so that the lengths join and the trail bends as the missile turned. The
   * steps are of the missile's own time (what is left of its life), so a battle that is paused lays nothing; and
   * they are longer the more missiles are laying trails, so that the ring is never asked for more than it holds.
   * `soft`: a band of glow (a plasma torpedo's), where a missile's is a thin hard line.
   */
  private layTrail(id: number, ttl: number | undefined, life: number, trailing: number, x: number, y: number, z: number, size: number, colour: Linear, opacity: number, soft = false): void {
    if (ttl === undefined) return;
    const every = Math.max(0.05, trailing * life / (SIGNATURE_PUFFS * 0.75));
    const step = Math.floor(ttl / every);
    if (this.puffStep.get(id) === step) return;
    if (this.puffStep.size > 4096) { this.puffStep.clear(); this.puffLast.clear(); }
    this.puffStep.set(id, step);
    this.trailUntil = Math.max(this.trailUntil, this.sigClock + life);
    const p = this.puffs, last = this.puffLast.get(id), o = this.puffNext * PUFF_STRIDE;
    // The length before this one, if the ring still holds it and it is this missile's.
    const from = last !== undefined && p[last + 13] === id && p[last + 7] > 0 ? last : -1;
    this.puffLast.set(id, o);
    this.puffNext = (this.puffNext + 1) % SIGNATURE_PUFFS;
    p[o] = x; p[o + 1] = y; p[o + 2] = z;
    p[o + 3] = from < 0 ? x : p[from]; p[o + 4] = from < 0 ? y : p[from + 1]; p[o + 5] = from < 0 ? z : p[from + 2];
    p[o + 6] = this.sigClock; p[o + 7] = life; p[o + 8] = size;
    p[o + 9] = colour[0] * opacity; p[o + 10] = colour[1] * opacity; p[o + 11] = colour[2] * opacity;
    p[o + 12] = soft ? 1 : 0; p[o + 13] = id;
  }

  /** Resolved at once in the simulation. Read the real flash endpoints, including a
   * missile that no longer exists. Never emit a second point-defence trace. */
  pulse(from: Vec3, to: Vec3, scale: number, ttl: number, plasma: boolean) {
    if (this.pulseCount >= SIGNATURE_PULSES) return;
    this.pulseCount++;
    const dir = this.sigDir.set(to.x-from.x,to.y-from.y,to.z-from.z);
    const span = dir.length() * scale;
    if (span < 1e-6) return;
    dir.normalize();
    const t = Math.min(1, Math.max(.12, 1 - ttl / .14));
    const x = from.x * scale, y = from.y * scale, z = from.z * scale;
    const a = x + dir.x*span*t, b = y + dir.y*span*t, c = z + dir.z*span*t;
    if (plasma) { this.plasmaBolt(a,b,c,dir,.55,this.looks.plasma_cannon); return; }
    const look = this.looks.pulse_laser;
    this.bar(a,b,c,dir.x,dir.y,dir.z,.09,Math.min(5,span*.16),look.colour,.75*this.sigBoost);
    this.bar(x+dir.x*span*.5,y+dir.y*span*.5,z+dir.z*span*.5,dir.x,dir.y,dir.z,.038,span,look.colour,.2*(1-t));
    this.glow(x,y,z,1.1*(1-t),look.colour,.9);
  }

  private trails() {
    const clock = this.sigClock, dir = this.sigDir;
    const puffs = this.puffs;
    for (let o = 0; o < puffs.length; o += PUFF_STRIDE) {
      const life = puffs[o + 7];
      if (!(life > 0)) continue;
      const t = (clock - puffs[o + 6]) / life;
      if (t < 0 || t >= 1) { if (t >= 1) puffs[o + 7] = 0; continue; }
      // It thins as it fades: a trail goes out from its far end.
      const fade = (1 - t) * (1 - t), size = puffs[o + 8] * (1 - 0.4 * t);
      dir.set(puffs[o] - puffs[o + 3], puffs[o + 1] - puffs[o + 4], puffs[o + 2] - puffs[o + 5]);
      const span = dir.length();
      if (span < 1e-6) continue;
      // A band of glow is two lines, a faint wide one about a brighter narrow one; a missile's trail is one line.
      const soft = puffs[o + 12] === 1;
      for (let layer = 0; layer < (soft ? 2 : 1) && this.barCount < SIGNATURE_BARS; layer++) {
        const width = soft ? size * (layer ? 0.9 : 0.32) : size, gain = fade * (soft && layer ? 0.3 : 1);

        const rgb = this.tint;
        rgb[0] = puffs[o+9]; rgb[1] = puffs[o+10]; rgb[2] = puffs[o+11];
        this.bar(puffs[o] - dir.x/2, puffs[o+1] - dir.y/2, puffs[o+2] - dir.z/2,
          dir.x/span, dir.y/span, dir.z/span, width, span, rgb, gain);
      }
    }
  }

  beam(s: THREE.Vector3, e: THREE.Vector3, intensity: number, miss: boolean, age: number, left: number, pulse: boolean, serial: number) {
    if (this.barCount >= SIGNATURE_BARS) return;
    if (pulse && !this.reduced && !pulseLit(this.sigClock,serial)) return;
    const look = pulse ? this.looks.pulse_laser : this.looks.energy_projector;
    const width = pulse ? .22 : projectorProfile(age,left,this.sigClock);
    const r = PROJECTOR_CORE * intensity * width;
    const dir = this.sigDir.copy(e).sub(s);
    const length = dir.length();
    if (length < 1e-5 || r <= 1e-5) return;
    dir.normalize();
    const x=(s.x+e.x)/2, y=(s.y+e.y)/2, z=(s.z+e.z)/2;
    const gathered = age < .14 ? 1 : Math.max(.45,1-(age-.14)*3);
    const size = PROJECTOR_CORE * intensity * gathered;
    this.glow(s.x,s.y,s.z,size*26,look.colour,.55);
    this.glow(s.x,s.y,s.z,size*10,look.core,1,this.sigBoost);
    this.bar(x,y,z,dir.x,dir.y,dir.z,2*r,length,look.core,this.sigBoost,miss ? 2 : 1);
    this.bar(x,y,z,dir.x,dir.y,dir.z,6*r,length,look.colour,.56,miss ? 2 : 1);
    if (!pulse) this.bar(x,y,z,dir.x,dir.y,dir.z,12*r,length,look.trail,.19,miss ? 2 : 1);
    if (miss) return;
    const flare = r * (1 + .2 * Math.sin(this.sigClock * 47));
    this.glow(e.x,e.y,e.z,flare*30,look.colour,.6);
    this.glow(e.x,e.y,e.z,flare*12,look.core,1,this.sigBoost);
  }

  /**
   * A weapon charging before it fires, drawn each frame it charges (`share` 0 to 1: `chargeShare`).
   * - `mac`: light at the bow, white-yellow, small and hard, growing and flickering as the capacitors fill.
   * - `energy_projector`: a violet glow gathering at the emitter, and motes of light drawn in to it.
   * `serial` tells one weapon from the next, so that no two flicker together.
   */
  chargeGlow(position: THREE.Vector3, share: number, signature: WeaponSignature, damage: number, serial: number): void {
    if (!(share > 0)) return;
    if (this.lights.count >= SIGNATURE_SPRITES) return;
    const look = this.looks[signature], boost = this.sigBoost, clock = this.sigClock, { x, y, z } = position;
    if (signature === 'mac') {
      const size = (0.5 + 1.5 * share) * this.profile(damage).core.width / 0.4 * (0.85 + 0.15 * scatter(Math.floor(clock * 30) + serial * 13));
      this.glow(x, y, z, size * 2.6, look.colour, 0.4 * share);
      this.glow(x, y, z, size, SIGNATURE_CHARGE, 0.9 * share, boost);
      return;
    }
    const size = PROJECTOR_CORE * 18 * (0.75 + 0.6 * Math.min(1, damage / 3600)) * (0.25 + 0.75 * share);
    this.glow(x, y, z, size * 1.9, look.colour, 0.6 * share);
    this.glow(x, y, z, size * 0.6, look.core, share, boost);
    // Six motes, each on its own line, falling in to the emitter and beginning again.
    for (let k = 0; k < 6; k++) {
      const seed = serial * 31 + k * 7.7, fall = (clock * (0.9 + 0.5 * scatter(seed)) + scatter(seed + 1)) % 1;
      const a = this.sigSide.set(scatter(seed + 2) - 0.5, scatter(seed + 3) - 0.5, scatter(seed + 4) - 0.5);
      if (a.lengthSq() < 1e-6) a.set(0, -1, 0); else a.normalize();
      const out = size * 2.2 * (1 - fall);
      this.glow(x + a.x * out, y + a.y * out, z + a.z * out, size * 0.22, look.colour, share * fall);
    }
  }
}
