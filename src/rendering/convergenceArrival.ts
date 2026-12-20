import * as THREE from 'three';
import { isFixedDefence } from '@/simulation/defence';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { cinematicWing } from './director';
import { KM } from './geometry';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';

export const ARRIVAL_SECONDS = 3.8;
const MAX_WAVES = 12;
const CAPACITY = { low: 40, medium: 84, high: 168, ultra: 256 };
type Arrival = Extract<BattleEvent, { type: 'reinforcement_arrival' | 'ftl_arrival' }>;

// Display-referred ice and diffraction colours. The Mass Effect coalition shares the blue transit signature.
const COLOURS: Record<string, [number, number]> = {
  alliance: [0x48afff, 0x64ffff],
  unsc: [0x48ffbb, 0x8bcaff],
  imperium: [0xff933b, 0xff3e5c],
  galactic_empire: [0x818aff, 0x64faff],
  super_earth: [0xffdf51, 0x5d9bff],
  starfleet: [0x72efff, 0xff79c6],
  sangheili: [0xc473ff, 0xff5fb9],
  reaper: [0xff3658, 0xff8b3b],
};
interface Mark {
  origin: THREE.Vector3;
  axis: THREE.Vector3;
  size: number;
  start: number;
  phase: number;
  reach: number;
}
interface Wave {
  id: string;
  front: Mark;
  trails: Mark[];
  colours: [number, number];
}

// Frame the surviving flagship with the nearest allies of other fleets.
// Select once at the cut so a fast escort can't yank the lens between ships.
export function coalitionWing(ships: readonly ShipState[]) {
  const active = ships.filter(s => s.side === 'A' && s.alive && !s.escaped && s.role !== 'fighter');
  if (!active.length) return;
  const lead = active.find(s => s.classId === 'alliance_titan')
    ?? active.reduce((a, b) => b.lengthKm > a.lengthKm ? b : a);
  const near = new Map<string, { id: string; distance: number }>();
  const origin = new THREE.Vector3().copy(lead.pos);
  for (const ship of active) {
    if (ship.fleetId === lead.fleetId) continue;
    const distance = origin.distanceToSquared(ship.pos);
    if (distance < (near.get(ship.fleetId)?.distance ?? Infinity)) near.set(ship.fleetId, { id: ship.id, distance });
  }
  const companions = [...near.values()].sort((a, b) => a.distance - b.distance).slice(0, 5);
  return { fromId: lead.id, members: [lead.id, ...companions.map(s => s.id)] };
}

/** Snapshot the wake, not a reference to the ship. A ship turning after emergence leaves the wake behind. */
function mark(ship: ShipState, t: number, phase: number, travel?: THREE.Vector3): Mark {
  const origin = new THREE.Vector3().copy(ship.prevPos).multiplyScalar(KM);
  const axis = travel ?? new THREE.Vector3().copy(ship.prevHeading).normalize();
  if (!axis.lengthSq()) axis.z = 1;
  const size = Math.max(0.6, ship.lengthKm * KM);
  origin.addScaledVector(axis, -size * 0.54);
  return { origin, axis, size, start: t, phase, reach: 0 };
}

// One fixed strip per prismatic front. Its narrow extent keeps the inside of a projected portal transparent
// without shading a full-screen disc. The other batch has two quads per ship, one swept wake and one flare.
function geometry(front: boolean, capacity: number, segments: number): THREE.InstancedBufferGeometry {
  const g = new THREE.InstancedBufferGeometry();
  const vertices: number[] = [], indices: number[] = [];
  function strip(mode: number, n: number) {
    const start = vertices.length / 3;
    for (let i = 0; i <= n; i++) {
      vertices.push(i / n, -1, mode, i / n, 1, mode);
      const j = start + i * 2;
      if (i < n) indices.push(j, j + 1, j + 2, j + 2, j + 1, j + 3);
    }
  }
  if (front) strip(2, segments);
  else { strip(0, 1); strip(1, 1); }
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  for (const name of ['aOrigin', 'aAxis', 'aCore', 'aEdge']) {
    g.setAttribute(name, new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4), 4).setUsage(THREE.DynamicDrawUsage));
  }
  g.instanceCount = 0;
  return g;
}

const VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  uniform float uClock;
  attribute vec4 aOrigin, aAxis, aCore, aEdge;
  varying vec3 vCore, vEdge, vShape;
  varying float vAge, vSeed;
  void main() {
    vCore = aCore.rgb; vEdge = aEdge.rgb;
    vAge = uClock - aOrigin.w; vSeed = aCore.w;
    vShape = position;
    float age = max(0., vAge);
    vec3 axis = aAxis.xyz;
    float size = aAxis.w;
    float t = position.x;
    vec4 eye = modelViewMatrix * vec4(aOrigin.xyz, 1.);
    // A faint, narrow line must survive at map zoom. Cap the projected width near the camera.
    float scale = max(.001, -eye.z / projectionMatrix[1][1]);
    if (position.z < .5) {
      vec3 direction = mat3(modelViewMatrix) * axis;
      vec3 across = cross(direction, eye.xyz);
      across = dot(across,across) > 1.e-8 ? normalize(across) : vec3(1.,0.,0.);
      float retreat = smoothstep(.35, 2.9, age);
      float along = mix(.16 * retreat, 1., t);
      float width = clamp(size*.44, scale*.021, scale*.11);
      eye.xyz -= direction * (aEdge.w * along);
      eye.xyz += across * position.y * width * (1. - .80*t);
    } else if (position.z < 1.5) {
      float spread = (.72 + .42 * smoothstep(.0, .45, age)) * clamp(size*.94, scale*.037, scale*.125);
      eye.xy += vec2((t*2.-1.) * 1.8, position.y * .67) * spread;
    } else {
      // A corrugated, freely oriented sheet in world space, expanding and receding along the jump axis.
      vec3 up = abs(axis.y) < .95 ? vec3(0.,1.,0.) : vec3(1.,0.,0.);
      vec3 right = normalize(cross(up, axis));
      up = cross(axis, right);
      float a = t * 6.2831853;
      float ripple = sin(3.*a + age*2.1)*.042 + sin(9.*a - age*2.)*.012;
      float r = size * (.38 + .88 * (1. - exp(-1.23*age)) + ripple + position.y*.16);
      vec3 radial = cos(a)*right + sin(a)*up;
      eye = modelViewMatrix * vec4(aOrigin.xyz + radial * r -
        axis * size * (.13 + age*.16 + .08*sin(2.*a+age) + .012*position.y), 1.);
    }
    gl_Position = projectionMatrix * eye;
    #include <logdepthbuf_vertex>
  }
`;

const FRAGMENT = /* glsl */ `
  ${SCENE_COLOUR_GLSL}
  #include <logdepthbuf_pars_fragment>
  uniform float uFlash;
  varying vec3 vCore, vEdge, vShape;
  varying float vAge, vSeed;
  float gauss(float d, float k) { return exp(-k*d*d); }
  void main() {
    #include <logdepthbuf_fragment>
    if (vAge < -.05) discard;
    float x = vShape.x, y = vShape.y, age = vAge;
    vec3 rgb;
    float rise = smoothstep(-.14, .115, vAge);
    if (vShape.z < .5) {
      // A luminous core outruns a pair of chromatic caustics, leaving a long contracting afterimage.
      float d = y + .033*sin(17.*x + vSeed - 3.*age);
      float crest = gauss(x + age*1.4 - 1.06, 52.);
      float filament = gauss(d, 125.);
      float side = gauss(abs(d) - .25 - .10*x, 210.);
      vec3 edge = mix(vEdge, vCore, smoothstep(-.23, .23, d));
      rgb = (vCore * (.23*gauss(y, 5.) + .38*gauss(d, 76.))
             + mix(vCore, vec3(1.), .5)*filament + edge * side * .51)
          * (1.-x*x) * (.92 + crest*1.5) * (1.-smoothstep(.52, 2.82, age));
    } else if (vShape.z < 1.5) {
      vec2 uv = vec2((x*2.-1.)*2.65, y);
      float radius = length(uv);
      float pin = exp(-radius * 10.);
      float burst = gauss(y, 380.) * exp(-abs(uv.x)*1.25);
      float corona = gauss(radius - .13 - .47*age, 170.);
      rgb = (mix(vCore, vec3(1.), .74)*pin*2. + vCore*(.39*gauss(radius, 5.) + burst)
             + vEdge * .24*corona) * (1.-smoothstep(.14, 1.72, age));
    } else {
      float a = x * 6.2831853;
      float drift = 3.*a + age*1.6;
      float noise = sin(7.*a - age*3. + sin(drift)) * sin(19.*a + age);
      float ridge = y + .095*noise;
      float rays = .5 + .5*sin(49.*a + 2.*noise + age*4.);
      float arc = .46 + .31*sin(drift) + .23*sin(8.*a - 2.*age + sin(drift));
      float intensity = (.22 + .96*arc) * (1. - smoothstep(1.04, 3.8, age));
      rgb = (vCore * (gauss(ridge, 140.) + (.26 + rays*.12) * gauss(y, 6.))
          + vEdge * (.58*gauss(ridge-.21, 310.) + (.15+.28*rays)*gauss(ridge+.46, 105.))
          + vec3(.40)*gauss(ridge, 480.)) * intensity;
    }
    gl_FragColor = additiveOut(rgb, rise * uFlash);
  }
`;

/** No independent timers, simulation writes or emitter objects per hull. Only arrival/expiry uploads new data. */
export class ConvergenceArrival {
  readonly group = new THREE.Group();
  private readonly waves: Wave[] = [];
  private readonly trails: THREE.InstancedBufferGeometry;
  private readonly fronts: THREE.InstancedBufferGeometry;
  private readonly material: THREE.ShaderMaterial;
  private readonly capacity: number;
  private dirty = false;

  constructor(quality: keyof typeof CAPACITY, hdr: boolean) {
    this.capacity = CAPACITY[quality];
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: sceneDefines(hdr),
      uniforms: { uClock: { value: 0 }, uFlash: { value: 1 } },
      transparent: true, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
      depthTest: true, depthWrite: false, forceSinglePass: true,
    });
    this.fronts = geometry(true, MAX_WAVES, quality === 'low' ? 56 : 144);
    this.trails = geometry(false, this.capacity, 1);
    this.group.name = 'convergence-arrivals';
    this.group.visible = false;
    for (const g of [this.fronts, this.trails]) {
      const mesh = new THREE.Mesh(g, this.material);
      mesh.frustumCulled = false; // The vertex shader positions the strips in world space.
      this.group.add(mesh);
    }
  }

  arrive(event: Arrival, ships: readonly ShipState[], now: number, direct = true) {
    const jump = event.type === 'ftl_arrival' ? event : undefined;
    const id = jump ? `transit:${jump.t}:${jump.fleetId}` : `reserve:${event.fleetId}`;
    if (now - event.t >= ARRIVAL_SECONDS || this.waves.some(w => w.id === id)) return;
    // A reserve is a new fleet. A tactical jump can leave ships behind, carry a launched wing
    // and exit in a different direction from the hulls' current facing.
    const roster = jump && new Set(jump.shipIds);
    const travel = jump && new THREE.Vector3().copy(jump.delta).normalize();
    if (travel && !travel.lengthSq()) return;
    const arrivals = ships.filter(s => s.fleetId === event.fleetId && s.side === event.side &&
      s.alive && !s.escaped && !isFixedDefence(s.classId) && (roster ? roster.has(s.id) : !s.carrierId));
    if (!arrivals.length) return;
    const leader = arrivals.reduce((a, b) => b.pointValue > a.pointValue ||
      (b.pointValue === a.pointValue && b.lengthKm > a.lengthKm) ? b : a);
    const front = mark(leader, event.t, 0, travel);
    const centre = new THREE.Vector3();
    for (const s of arrivals) centre.add(s.prevPos);
    centre.multiplyScalar(KM / arrivals.length);
    let radius = front.size * 1.2;
    const offset = new THREE.Vector3();
    for (const s of arrivals) {
      offset.copy(s.prevPos).multiplyScalar(KM).sub(centre);
      offset.addScaledVector(front.axis, -offset.dot(front.axis));
      radius = Math.max(radius, offset.length() + s.lengthKm * KM * .6);
    }
    front.origin.copy(centre).addScaledVector(front.axis, -front.size*.7);
    front.size = radius;
    const count = Math.min(this.capacity, arrivals.length);
    const trails: Mark[] = [];
    for (let i = 0; i < count; i++) {
      // Keep the flagship and sample regularly across the remaining formation, including its flanks.
      const ship = i === 0 ? leader : arrivals[Math.floor((i-1) * (arrivals.length-1) / (count-1))];
      const chosen = i && ship === leader ? arrivals[arrivals.length - 1] : ship;
      const phase = (i * .61803398875) % 1;
      const lane = mark(chosen, event.t + phase*.58, phase * Math.PI * 2, travel);
      lane.reach = Math.max(lane.size * 4, Math.min(radius * 1.6, lane.size * 15)) * (.84 + phase*.36);
      trails.push(lane);
    }
    if (this.waves.length >= MAX_WAVES) this.waves.shift();
    this.waves.push({ id, front, trails, colours: COLOURS[leader.faction] ?? COLOURS.alliance });
    this.dirty = true;
    if (!direct) return;
    const wing = cinematicWing(arrivals, leader.id);
    const members = wing.length ? wing : arrivals.slice(0, 12).map(s => s.id);
    return { fromId: leader.id, members };
  }

  update(clock: number, flashScale: number): void {
    if (!this.waves.length) return;
    this.material.uniforms.uClock.value = clock;
    this.material.uniforms.uFlash.value = flashScale;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      if (clock - this.waves[i].front.start >= ARRIVAL_SECONDS) {
        this.waves.splice(i, 1);
        this.dirty = true;
      }
    }
    if (!this.dirty) return;
    this.group.visible = this.waves.length > 0;
    this.fronts.instanceCount = this.trails.instanceCount = 0;
    const perWave = Math.floor(this.capacity / Math.max(1, this.waves.length));
    for (const wave of this.waves) {
      const core = new THREE.Color(wave.colours[0]).convertLinearToSRGB();
      const edge = new THREE.Color(wave.colours[1]).convertLinearToSRGB();
      write(this.fronts, wave.front, core, edge);
      for (let i = 0; i < Math.min(wave.trails.length, perWave); i++) {
        write(this.trails, wave.trails[Math.floor(i * Math.max(1, wave.trails.length / perWave))], core, edge);
      }
    }
    for (const g of [this.fronts, this.trails]) for (const key of ['aOrigin', 'aAxis', 'aCore', 'aEdge'])
      g.getAttribute(key).needsUpdate = true;
    this.dirty = false;
  }

  dispose(): void {
    this.group.removeFromParent();
    this.fronts.dispose();
    this.trails.dispose();
    this.material.dispose();
    this.waves.length = 0;
  }
}

function write(g: THREE.InstancedBufferGeometry, mark: Mark, core: THREE.Color, edge: THREE.Color): void {
  const i = g.instanceCount++;
  const p = mark.origin, d = mark.axis;
  g.getAttribute('aOrigin').setXYZW(i, p.x, p.y, p.z, mark.start);
  g.getAttribute('aAxis').setXYZW(i, d.x, d.y, d.z, mark.size);
  g.getAttribute('aCore').setXYZW(i, core.r, core.g, core.b, mark.phase);
  g.getAttribute('aEdge').setXYZW(i, edge.r, edge.g, edge.b, mark.reach);
}
