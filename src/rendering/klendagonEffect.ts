import * as THREE from 'three';
import { audio, panOf, type SoundId } from '@/audio/engine';
import type { BattleLike } from '@/simulation/battleLike';
import type { ShipState } from '@/simulation/types';
import { KM } from './geometry';

const MAX = 168;
const CHANNELS = 12;
const RIFT = 'klendagon_rift';
const CHARGE_SECONDS = 8;
const CLASS = 'cerberus_klendagon';

interface Pulse {
  id: string;
  origin: THREE.Vector3;
  direction: THREE.Vector3;
  end?: THREE.Vector3;
  t: number;
  lastSeen: number;
  impact: boolean;
  closed: boolean;
}

/** The collector loops around the emitter exist in world space. The flare
 * faces the lens. The trail runs only to the live projectile or confirmed hit. */
const vertex = `
attribute vec4 centerSize, axisStyle, phase;
varying vec2 point;
varying vec4 shape;
void main() {
  point = position.xy;
  shape = vec4(axisStyle.w, phase.xyz);
  vec3 eye = (viewMatrix * vec4(centerSize.xyz,1.)).xyz;
  vec3 axis = mat3(viewMatrix) * axisStyle.xyz;
  float size = centerSize.w;
  float style = axisStyle.w;
  float distanceScale = max(0.,-eye.z) / projectionMatrix[1][1];
  if (style < .5) {
    eye.xy += point * max(size, distanceScale * .019) * vec2(1.72,1.);
  } else if (style < 1.5) {
    if (length(axis) < .0001) axis=vec3(0.,0.,1.);
    vec3 basis = abs(axis.y) < .94 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
    vec3 a = normalize(cross(axis,basis));
    eye += (a * point.x + cross(axis,a) * point.y) * size;
  } else if (style < 2.5 || style > 3.5) {
    // Widen perpendicular to the projected line even for oblique shots.
    vec2 normal = vec2(-axis.y, axis.x);
    normal = length(normal) > .0001 ? normalize(normal) : vec2(0.,1.);
    eye += axis * (.5 + point.x * .5);
    eye.xy += normal * point.y * max(size,max(0.,-eye.z)*.003/projectionMatrix[1][1]);
  } else {
    eye.xy += point * size;
  }
  gl_Position = projectionMatrix * vec4(eye,1.);
}`;

const fragment = `
varying vec2 point;
varying vec4 shape;
float line(float d, float width) {
  return 1. - smoothstep(width * .2, width + fwidth(d), abs(d));
}
void main() {
  float style=shape.x, phase=shape.y, clock=shape.z, power=shape.w;
  vec3 gold=vec3(1.,.39,.045), pearl=vec3(1.,.92,.72), rgb=vec3(0.);
  if (style < .5) {
    vec2 p=point*vec2(1.72,1.);
    float r=length(p);
    float spine = exp(-abs(p.y)*96.-abs(p.x)*2.7);
    float haze = exp(-r*4.8);
    float white = exp(-r*r*64.);
    rgb = gold*(haze*.84+spine*.66)+pearl*white*(.65+phase*1.25);
    rgb *= 1.-smoothstep(.7,1.,length(point));
  } else if (style < 1.5) {
    float r=length(point);
    float a=atan(point.y,point.x+.00001);
    float pulses=.5+.5*sin(a*9.+clock*2.);
    float runes=smoothstep(.32,.78,pulses);
    float rim=line(r-.82,.018);
    float rail=line(r-.74,.045)*runes;
    float notch=line(r-.895,.03)*smoothstep(.64,.94,sin(a*36.-clock));
    rgb = gold*(.65*rail+.43*notch+.13*line(r-.8,.16))+mix(gold,pearl,phase)*rim*.93;
  } else if (style < 2.5) {
    float x=.5+point.x*.5;
    float y=abs(point.y);
    float tremor=sin(66.*x-clock*4.)*.045;
    float filament=line(point.y+tremor,.056);
    float shock=line(y-.27-.075*cos(39.*x-clock),.05);
    rgb = (gold*(.64*exp(-5.*y)+.22*shock)+pearl*(1.6*filament+.47*line(y,.13))) * (.5+.5*x);
  } else if (style < 3.5) {
    float r=length(point);
    float a=atan(point.y,point.x+.00001);
    float fracture = .5 + .5*sin(17.*a+cos(23.*a)*4.);
    float sparks=pow(max(.5+.5*sin(a*67.+sin(11.*a)*8.),0.),12.)*(.12+fracture);
    r*=1.+.055*sin(a*5.+clock)+.02*fracture;
    float dust=line(r-.55,.36)*sparks*smoothstep(.05,.48,r);
    rgb=gold*(.8*dust+.18*line(r-.78,.12))+mix(gold,pearl,fracture)*.83*line(r-.8,.016);
  } else {
    // Filaments drawn into the mouth of the relic through the moving coils.
    float x=point.x*.5+.5;
    float orbit=.74*x;
    float twist=x*8.+clock*5.2;
    float flow=.45+.55*pow(max(.5+.5*cos(23.*x+clock*8.),0.),3.);
    float arcs=line(point.y-orbit*sin(twist),.018)+line(point.y+orbit*sin(twist),.018)
              +line(point.y-orbit*cos(twist),.015)+line(point.y+orbit*cos(twist),.015);
    float glow=exp(-abs(point.y)*4./(.24+x));
    rgb=gold*(arcs*.32*flow+.4*glow)*(1.-smoothstep(.45,1.,x));
  }
  gl_FragColor=vec4(rgb*power,1.);
}`;

export class KlendagonEffect {
  readonly group = new THREE.Group();
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false, depthTest: true,
    side: THREE.DoubleSide, forceSinglePass: true, toneMapped: false,
  });
  private readonly data = new THREE.InstancedInterleavedBuffer(new Float32Array(MAX * CHANNELS), CHANNELS, 1);
  private readonly pulses: Pulse[] = [];
  private readonly ships: ShipState[] = [];
  private readonly note = new Map<string, number>();
  private readonly axis = new THREE.Vector3();
  private readonly tip = new THREE.Vector3();
  private readonly at = new THREE.Vector3();
  private roster = -1;
  private count = 0;

  constructor(private readonly camera: THREE.Camera, private readonly reducedFlash = false,
              private readonly muzzle?: (ship: ShipState) => THREE.Vector3 | undefined) {
    const plane = new THREE.PlaneGeometry(2, 2);
    this.geometry.setIndex(plane.index);
    this.geometry.setAttribute('position', plane.getAttribute('position'));
    this.data.setUsage(THREE.DynamicDrawUsage);
    for (const [i, key] of ['centerSize', 'axisStyle', 'phase'].entries()) {
      this.geometry.setAttribute(key, new THREE.InterleavedBufferAttribute(this.data, 4, i * 4));
    }
    this.geometry.instanceCount = 0;
    this.group.name = 'klendagon-rift';
    const mesh = new THREE.Mesh(this.geometry, this.material);
    mesh.frustumCulled = false;
    mesh.renderOrder = 12;
    this.group.add(mesh);
    this.group.visible = false;
  }

  private sound(id: SoundId, at: THREE.Vector3, intensity = 1) {
    const delta = this.at.subVectors(at, this.camera.position);
    const r = this.camera.matrixWorld.elements;
    const distance = delta.length();
    audio.play(id, distance / KM, intensity, panOf(delta.x * r[0] + delta.y * r[1] + delta.z * r[2], distance));
  }

  fire(id: string, origin: THREE.Vector3, target: ShipState | undefined, t: number) {
    const direction = target ? new THREE.Vector3().copy(target.pos).multiplyScalar(KM).sub(origin).normalize()
      : new THREE.Vector3(0, 0, 1);
    this.pulses.push({ id, origin: origin.clone(), direction, t, lastSeen: t, closed: false, impact: false });
    if (this.pulses.length > 16) this.pulses.shift();
    this.sound('klendagon_release', origin);
  }

  impact(position: THREE.Vector3, t: number, id: string) {
    const shot = this.pulses.find(p => p.id === id && !p.impact && !p.closed);
    if (shot) {
      shot.end = position.clone();
      shot.lastSeen = t;
      shot.closed = true;
    }
    this.pulses.push({ id, origin: position.clone(), direction: shot?.direction ?? new THREE.Vector3(0, 0, 1),
      t, lastSeen: t, impact: true, closed: true });
    if (this.pulses.length > 16) this.pulses.shift();
    this.sound('klendagon_contact', position);
  }

  private emit(pos: THREE.Vector3, size: number, axis: THREE.Vector3, kind: number, phase: number, clock: number, power: number) {
    if (this.count >= MAX || power <= 0) return;
    const out = this.data.array, i = this.count++ * CHANNELS;
    out[i] = pos.x; out[i+1] = pos.y; out[i+2] = pos.z; out[i+3] = size;
    out[i+4] = axis.x; out[i+5] = axis.y; out[i+6] = axis.z; out[i+7] = kind;
    out[i+8] = phase; out[i+9] = clock; out[i+10] = power * (this.reducedFlash ? .32 : 1);
  }

  update(sim: BattleLike, alpha: number) {
    const now = sim.time;
    this.count = 0;
    if (this.roster !== sim.ships.length) {
      this.ships.length = 0;
      for (const ship of sim.ships) if (ship.classId === CLASS) this.ships.push(ship);
      this.roster = sim.ships.length;
    }
    // Use the actual local or worker cooldown, including slower charge after damage.
    for (const s of this.ships) {
      if (!s.alive || s.escaped) continue;
      const w = s.weapons.find(w => w.def.id === RIFT);
      if (!w || w.ammo === 0 || w.cooldown > CHARGE_SECONDS) { this.note.delete(s.id); continue; }
      const progress = 1 - Math.max(0, w.cooldown) / CHARGE_SECONDS;
      const ready = progress >= 1;
      const level = ready ? .33 : .18 + .82 * progress;
      this.axis.copy(s.prevHeading).lerp(s.heading, alpha).normalize();
      const origin = this.muzzle?.(s) ?? this.tip.copy(s.prevPos).lerp(s.pos, alpha).multiplyScalar(KM)
        .addScaledVector(this.axis, w.offset.z * KM);
      const beat = Math.floor(progress * (7 + progress * 5));
      if (!ready && this.note.get(s.id) !== beat) {
        this.note.set(s.id, beat);
        this.sound('klendagon_charge', origin, level);
      }
      this.emit(origin, ready ? 3 : 2 + 5 * progress, this.axis, 0, progress, now, level);
      if (ready) continue;
      this.emit(origin, 6.2 * (1 - .35 * progress), this.at.copy(this.axis).multiplyScalar(8.2),
        4, progress, now, level);
      for (let i = 0; i < 3; i++) {
        const travel = (now * .64 + i / 3) % 1;
        const p = this.at.copy(origin).addScaledVector(this.axis, .22 + 8 * (1 - travel));
        this.emit(p, (.9 + 5.8 * (1 - travel)) * (1 - .35 * progress), this.axis, 1, progress,
          (i % 2 ? -1 : 1) * now * 2.1, level * Math.sin(travel * Math.PI));
      }
    }
    for (let i = this.pulses.length - 1; i >= 0; i--) {
      const p = this.pulses[i], age = Math.max(0, now - p.t);
      if (!p.closed) {
        const shot = sim.projectiles.find(s => s.shooterId === p.id && s.weapon.id === RIFT);
        if (shot) {
          p.end ??= new THREE.Vector3();
          p.end.copy(shot.prevPos).lerp(shot.pos, alpha).multiplyScalar(KM);
          p.lastSeen = now;
        } else if (age > .1) p.closed = true;
      }
      const decay = 1 - age / (p.impact ? 1.3 : .82);
      if (p.closed && decay <= 0 && now - p.lastSeen > .48) {
        this.pulses.splice(i, 1);
        continue;
      }
      const radius = p.impact ? 26 : 18;
      if (decay > 0) {
        this.emit(p.origin, radius * (.48 + .52 * decay), p.direction, 0, 1, age, 2.15 * decay * decay);
        this.emit(p.origin, radius * Math.sqrt(1.1 - decay), p.direction, p.impact ? 3 : 1, 1, age, decay * .85);
      }
      if (p.end) {
        const delta = this.axis.subVectors(p.end, p.origin);
        if (delta.lengthSq() > .01) this.emit(p.origin, 1.45, delta, 2, 1, age, 1.12 * Math.max(0, 1 - (now - p.lastSeen) / .48) ** 2);
      }
    }
    this.geometry.instanceCount = this.count;
    this.group.visible = this.count > 0;
    if (this.count) this.data.needsUpdate = true;
  }

  dispose() {
    this.group.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
    this.pulses.length = this.ships.length = 0;
    this.note.clear();
  }
}
