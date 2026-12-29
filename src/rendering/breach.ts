import * as THREE from 'three';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { KM } from './geometry';
import { detonationTier, PENETRATION_DELAY } from './nuclear';

type Strike = Extract<BattleEvent, { type: 'projectile_impact' }>;
type Internal = Extract<BattleEvent, { type: 'hades_detonation' }>;
type Vessel = Pick<ShipState, 'pos' | 'vel' | 'lengthKm'>;
const LIMIT = 40;
const HELD = 0, TORN = 1, PLATING = 2, VENT = 3, EXIT = 4, SHEAR = 5;
const DURATION = [.35, .63, .67, .86, .57, .44];

/**
 * The spark pool owns the impact flash and debris. NuclearDetonations owns
 * the light inside the ship. This draw adds just the surface response:
 * a refracted arc, a field peeling apart, or hot material venting through
 * the entry wound. Two broken lips lift away from each other on rupture.
 *
 * The same indexed strip pattern is instanced at every contact. Each strip
 * follows a 3D path. Only its width faces the camera. No billboard disks,
 * transparent solids, full-screen passes, per-round lights or textures.
 */
const vertex = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 contact, normalAge, style, across;
varying vec4 vTrace;
varying vec3 vTint;

void main() {
  // Station on ribbon, side of ribbon, strand number.
  float u = position.x, side = position.y, strand = position.z;
  float age = normalAge.w, radius = contact.w;
  vec3 n = normalAge.xyz;
  vec3 a = across.xyz, b = cross(n,a);
  float kind = style.x, roll = style.y, energy = style.z;
  float pairId = floor(.5 * strand);
  float hand = mod(strand,2.) * 2. - 1.;
  float theta = roll + pairId * 2.39996;
  vec3 tangent = a * cos(theta) + b * sin(theta);
  vec3 crosswise = cross(n,tangent);
  float seed = fract(.317*strand + .213*roll);
  float time = clamp(age * (1. + .42*seed), 0., 1.);
  float open = 1. - pow(max(0., 1. - time), 3.);
  float reach = smoothstep(-.03,.29,time);
  float jag = position.x * 13. + strand * 33. + roll;
  float noise = sin(jag) * cos(2.7*jag) * sin(3.14159*u);
  float width = .055, intensity = 1.;
  vec3 direction, p;
  float cooling = time;
  if (kind < .5) {
    // An intact barrier sheds thin, interrupted arcs of cold light. They
    // sweep across the tangent rather than projecting out of the hull.
    float arc = hand * (u - .5) * (1.85 - seed);
    float t = theta + arc + .4 * hand * time;
    vec3 radial = cos(t)*a + sin(t)*b;
    direction = cross(n,radial);
    p = radial * (.06 + (.49 + .44*seed)*open) + n*(.04+.07*sin(u*3.14159));
    width = .039 + .05 * seed;
    intensity = .81;
    vTint = mix(vec3(.014,.43,1.64),vec3(.17,.055,1.3),seed);
    if (style.w > .5) vTint = mix(vTint, vec3(.51,.035,1.85), .63);
  } else if (kind < 1.5) {
    // Long white-violet cuts. Each pair traces opposite edges of the
    // same irregular tear. The smaller branches lift and separate first.
    float spread = hand*(.025 + (.12+.31*seed)*open) * sin(u*2.74);
    float along = (2.*u-1.) * (.14+.86*reach);
    float span = pairId < 1. ? 1.1 : .77-.047*pairId;
    direction = tangent;
    p = tangent*along*span + crosswise*(spread+.093*noise) +
        n*(.044 + open*(.08+.27*seed) - .067*along*along);
    width = pairId < 1. ? .139 : .054;
    intensity = pairId < 1. ? 1.05 : .77;
    vTint = mix(vec3(.38,.08,1.55),vec3(.035,.77,1.48),seed);
  } else if (kind > 4.5) {
    // A disruptor shears across the contact. The two broken arcs
    // counter-rotate, lift clear of the plating and fold back together.
    float arc = roll + pairId*.898 + hand*(time*2.3 + .35) + u*1.46;
    vec3 radial = a*cos(arc) + b*sin(arc);
    direction = cross(n,radial);
    float rise = sin(3.14159*time);
    float ring = (.25 + .77*rise) * (.89 + .12*hand + .045*noise);
    p = radial*ring + n*(.075 + (.16 + .21*seed)*rise + .04*noise);
    width = .058 + .059*seed;
    intensity = 1.21;
    vTint = hand < 0. ? vec3(.03,.76,2.25) : vec3(.53,.065,2.35);
  } else if (kind > 3.5) {
    // A compact, delayed plume of ejecta travels along the shot line.
    // Dense, fast strands lead a cooler, splayed fan of torn material.
    float distanceOut = (time * (1.33 + 1.21 * seed) + u * (.32 + seed*.61)) * reach;
    float spread = .065 + .087 * pairId;
    direction = n + tangent * hand * spread;
    p = direction * distanceOut + crosswise * (.035 * noise + .07 * time) * distanceOut;
    width = pairId < 1. ? .119 : .034 + .03 * seed;
    intensity = 1. - .065*pairId;
    cooling = min(1., time + .38*u + .03*pairId);
    vTint = mix(vec3(2.3,.63,.095),vec3(1.25,.043,.002),smoothstep(.1,.76,cooling));
  } else {
    // Slender filaments emerge in a fan; the throat is white, edges red.
    // The delayed HADES exhaust has two longer, curling axial streams.
    bool plume = kind > 2.5;
    bool primary = plume && pairId < 2.;
    float ejection = primary ? 1.38 : .14 + .49*seed;
    float sweep = primary ? .31 : .42 + .56*fract(.47*strand+.32);
    float s = (u + time*time*.64) * (.12 + .88*reach);
    float curl = (primary ? .135 : .07) * sin(5.*s+seed*8.+time*5.);
    direction = n*ejection+tangent*hand*sweep;
    if (plume) {
      // A coherent ribbon of hot vapour rushing clear, then a trailing
      // spray in a wider cone. The centre is hidden by intact plating.
      float trail = primary ? s : (.32*u + .81*open) * (.6 + seed);
      p = n*(.03 + ejection*trail) +
          (tangent*hand*sweep*trail + crosswise*curl) * pow(max(0., trail),1.32);
      width = primary ? .212 : .045+.028*seed;
      intensity = primary ? .86 : 1.06;
    } else {
      p = direction*s + crosswise*(curl+.045*noise)*s + n*(.03+.07*noise*s);
      width = .048 + .075*seed;
      intensity = .84;
    }
    cooling += .38*u;
    vec3 fresh = primary ? vec3(.53,.15,1.45) : vec3(1.73,.44,.015);
    vTint = mix(fresh,vec3(1.53,.024,.002),smoothstep(.14,.93,cooling));
  }
  vec4 mv = modelViewMatrix * vec4(contact.xyz + radius*p,1.);
  vec3 d = mat3(modelViewMatrix)*direction;
  vec2 ortho = vec2(-d.y,d.x);
  ortho = dot(ortho,ortho) > .00001 ? normalize(ortho) : vec2(1.,0.);
  float taper = .13 + .87*sin(3.14159*u);
  float band = radius*width*taper*(1.-.8*time);
  mv.xy += side * ortho * band;
  vTrace = vec4(side,u,intensity*energy*(1.-smoothstep(.18,1.,time)),cooling);
  gl_Position = projectionMatrix*mv;
  #include <logdepthbuf_vertex>
}`;

const fragment = /* glsl */ `
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec4 vTrace;
varying vec3 vTint;
uniform float flashScale;
void main(){
  #include <logdepthbuf_fragment>
  float u = vTrace.y;
  float edge = max(0.,1.-abs(vTrace.x));
  float tip = smoothstep(0.,.14,u) * (1.-smoothstep(.73,1.,u));
  float core = pow(max(0., edge),8.) * (1.-smoothstep(.11,1.,vTrace.w));
  vec3 colour = mix(vTint,vec3(2.4,2.25,1.9),core*core);
  float alpha = (.82*edge*edge + .18*core) * vTrace.z * tip * flashScale;
  gl_FragColor = vec4(colour,alpha);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function ribbonGeometry() {
  const geometry = new THREE.InstancedBufferGeometry();
  const point: number[] = [], face: number[] = [];
  for (let strand = 0; strand < 14; strand++) {
    for (let j = 0; j <= 12; j++) {
      const i = point.length / 3;
      point.push(j/12,-1,strand,j/12,1,strand);
      if (j !== 12) face.push(i,i+1,i+2,i+2,i+1,i+3);
    }
  }
  geometry.setIndex(face);
  geometry.setAttribute('position',new THREE.Float32BufferAttribute(point,3));
  geometry.instanceCount = 0;
  return geometry;
}

class Scar {
  readonly point = new THREE.Vector3();
  readonly normal = new THREE.Vector3();
  readonly drift = new THREE.Vector3();
  readonly local = new THREE.Vector3();
  readonly normalLocal = new THREE.Vector3();
  readonly across = new THREE.Vector3();
  readonly acrossLocal = new THREE.Vector3();
  hades = false;
  frame?: THREE.Object3D;
  radius = 0;
  life = 0;
  age = 0;
  kind = 0;
  spin = 0;
  energy = 0;
  priority = 0;
}

/** Render units. A heavier strike grows chiefly in span and duration, with
 * brightness deliberately limited. Tiny escorts cannot support vast tears. */
export function breachSize(damage: number, length: number): number {
  return Math.min(.4 + .56*length, .46 + 1.04*Math.pow(Math.max(0,damage)/1000, .39));
}

export class BreachEffects {
  private geometry = ribbonGeometry();
  private material = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, forceSinglePass: true, uniforms: { flashScale: { value: 1 } },
  });
  readonly mesh = new THREE.Mesh(this.geometry,this.material);
  private slots = Array.from({ length: LIMIT }, () => new Scar());
  private inverse = new THREE.Quaternion();
  private centre = new THREE.Vector3();
  private sequence = 0;
  private camera?: THREE.Camera;

  private attribute(name: string) {
    const data = new THREE.InstancedBufferAttribute(new Float32Array(4*LIMIT),4);
    this.geometry.setAttribute(name,data.setUsage(THREE.DynamicDrawUsage));
    return data;
  }
  private contact = this.attribute('contact');
  private normalAge = this.attribute('normalAge');
  private style = this.attribute('style');
  private across = this.attribute('across');

  constructor() {
    this.mesh.name = 'Barrier tears and hull vents';
    this.mesh.visible = this.mesh.frustumCulled = false;
    this.mesh.renderOrder = 48;
  }

  private start(kind: number, point: THREE.Vector3, from: THREE.Vector3 | undefined, ship: Vessel,
    frame: THREE.Object3D | undefined, yieldPoints: number, delay: number, hades = false, centre?: THREE.Vector3, face?: THREE.Vector3) {
    const span = breachSize(yieldPoints, ship.lengthKm*KM);
    const radius = kind === SHEAR ? Math.min(.19 + .16*ship.lengthKm*KM, .82*span)
      : span * (kind === HELD ? .81 : kind === TORN ? 1.25 : kind === VENT ? 1.36 : 1);
    // Keep near-camera events when a distant broadside fills the pool.
    const size = this.camera ? radius / Math.max(.1,this.camera.position.distanceTo(point)) : .1;
    if (size < .0013) return;
    const priority = Math.min(.7,size) * (kind === VENT || kind === EXIT || kind === TORN ? 2 : 1);
    let slot: Scar | undefined, min = priority;
    for (const s of this.slots) {
      if (!s.life) { slot = s; break; }
      const score = s.priority * (1 - Math.max(0,s.age)/s.life);
      if (score < min) { slot = s; min = score; }
    }
    if (!slot) return;
    const s = slot;
    s.kind = kind;
    s.hades = hades;
    s.life = DURATION[kind] + .16 * Math.min(1,span/6);
    s.age = -delay;
    s.radius = radius;
    s.priority = priority;
    s.spin = (++this.sequence * 2.399963) % (2*Math.PI);
    s.energy = Math.min(1,.52 + .33*Math.sqrt(span*.5));
    s.point.copy(point);
    s.drift.set(ship.vel.x,ship.vel.y,ship.vel.z).multiplyScalar(KM);
    this.centre.set(ship.pos.x,ship.pos.y,ship.pos.z).multiplyScalar(KM);
    if (face) s.normal.copy(face);
    else if (kind === EXIT && from) s.normal.subVectors(point,from);
    else s.normal.subVectors(point,centre ?? this.centre);
    if (s.normal.lengthSq() < 1e-8 && from) s.normal.subVectors(from,point);
    if (s.normal.lengthSq() < 1e-8) s.normal.set(0,0,1);
    s.normal.normalize();
    if (Math.abs(s.normal.y) < .96) s.across.set(0,1,0);
    else s.across.set(1,0,0);
    s.across.cross(s.normal).normalize();
    s.frame = frame;
    if (frame) {
      // Game hulls and temporary field frames are scene children. Position
      // and attitude in render units avoid reapplying the model's scale.
      this.inverse.copy(frame.quaternion).invert();
      s.local.subVectors(point,frame.position).applyQuaternion(this.inverse);
      s.normalLocal.copy(s.normal).applyQuaternion(this.inverse);
      s.acrossLocal.copy(s.across).applyQuaternion(this.inverse);
    }
  }

  /** Only a confirmed disruptor hit produces field shear. Interceptions
   * and crossover missiles still use the ordinary spark pool. */
  disruptor(point: THREE.Vector3, from: THREE.Vector3 | undefined, ship: Vessel, damage: number, frame?: THREE.Object3D) {
    if (damage > 0) this.start(SHEAR,point,from,ship,frame,damage,0);
  }

  impact(e: Strike, point: THREE.Vector3, field: THREE.Vector3 | undefined, from: THREE.Vector3 | undefined,
    ship: Vessel, frame?: THREE.Object3D, face?: THREE.Vector3) {
    if (e.damageType !== 'kinetic' || e.glancing || e.damage < 900 || e.weaponId === 'klendagon_rift') return;
    if (e.barrierDamage > 0) {
      const kind = e.barriersCollapsed || e.hullDamage > 0 ? TORN : HELD;
      this.start(kind,field ?? point,from,ship,frame,e.damage,0,(e.payloadDamage ?? 0) > 0);
    }
    // The matching internal event owns a HADES wound. Never infer a delayed
    // detonation from an ammunition name or a hit to the field alone.
    if (e.hullDamage > 0 && e.internalDamage === undefined) {
      this.start(PLATING,point,from,ship,frame,e.damage,e.barrierDamage > 0 ? .052 : 0,false,undefined,face);
    }
  }

  /** Only called for a verified path through two surfaces. The far vent
   * uses the same bounded instance pool as other close impact effects. */
  exit(entry: THREE.Vector3, exit: THREE.Vector3, ship: Vessel, damage: number, frame?: THREE.Object3D) {
    if (damage <= 0 || exit.distanceToSquared(entry) < 1e-8) return;
    this.start(EXIT,exit,entry,ship,frame,damage,.075);
  }

  internal(e: Internal, entry: THREE.Vector3, centre: THREE.Vector3, ship: Vessel, frame?: THREE.Object3D) {
    if (!(e.payloadDamage > 0) || e.internalDamage < 0 || e.weaponId === 'klendagon_rift') return;
    const delay = PENETRATION_DELAY[detonationTier(e.payloadDamage)];
    this.start(VENT,entry,undefined,ship,frame,e.payloadDamage,delay,true,centre);
  }

  update(dt: number, camera: THREE.Camera, reducedFlash = false) {
    this.camera = camera;
    let used = 0;
    for (const s of this.slots) {
      if (!s.life) continue;
      s.age += dt;
      if (s.age >= s.life) { s.frame = undefined; s.life = 0; continue; }
      if (s.frame?.visible) {
        s.point.copy(s.local).applyQuaternion(s.frame.quaternion).add(s.frame.position);
        s.normal.copy(s.normalLocal).applyQuaternion(s.frame.quaternion);
        s.across.copy(s.acrossLocal).applyQuaternion(s.frame.quaternion);
      } else {
        s.frame = undefined;
        s.point.addScaledVector(s.drift,dt);
      }
      if (s.age < 0) continue;
      const p = s.point, n = s.normal;
      this.contact.setXYZW(used,p.x,p.y,p.z,s.radius);
      this.normalAge.setXYZW(used,n.x,n.y,n.z,s.age/s.life);
      this.style.setXYZW(used,s.kind,s.spin,s.energy,s.hades ? 1 : 0);
      this.across.setXYZW(used,s.across.x,s.across.y,s.across.z,0);
      used++;
    }
    this.material.uniforms.flashScale.value = reducedFlash ? .29 : 1;
    this.mesh.visible = used > 0;
    this.geometry.instanceCount = used;
    if (used) this.contact.needsUpdate = this.normalAge.needsUpdate = this.style.needsUpdate = this.across.needsUpdate = true;
  }

  clear() {
    for (const s of this.slots) { s.life = 0; s.frame = undefined; }
    this.mesh.visible = false;
    this.geometry.instanceCount = this.sequence = 0;
    this.camera = undefined;
  }

  dispose() {
    this.clear();
    this.material.dispose();
    this.geometry.dispose();
  }
}
