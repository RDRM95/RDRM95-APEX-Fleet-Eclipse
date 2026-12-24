import * as THREE from 'three';
import { isFixedDefence } from '@/simulation/defence';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { cinematicWing } from './director';
import { KM } from './geometry';
import { rankExit, REFUSE_VERTEX, REFUSE_FRAGMENT, REFUSE_WAKE_SECONDS } from './refuseArrival';
import { departureTrails } from './systemDeparture';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';

export const ARRIVAL_SECONDS = 3.8;
/** A local drive leaves a short streak. Only the Convergence rift stays open. */
export const DRIVE_WAKE_SECONDS = .86;
const MAX_WAVES = 12;
const CAPACITY = { low: 40, medium: 84, high: 168, ultra: 256 };
type Arrival = Extract<BattleEvent, { type: 'reinforcement_arrival' | 'ftl_arrival' | 'normandy_jump' | 'ftl_leave' }>;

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
// Variations in drive emission leave the same cold blue-white coalition
// signature. The red field is reserved for Reaper crossings.
const EXIT_COLOURS: Record<string, [number, number]> = {
  alliance: [0x439bff, 0x78eaff],
  cerberus: [0x4186ff, 0xa5bfff],
  turian: [0x697dff, 0x77cbff],
  asari: [0x597bff, 0xca9aff],
  quarian: [0x28bcff, 0x67ffec],
  geth: [0x56baff, 0x8affdd],
  reaper: [0xff2c20, 0xff6046],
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
  drive: boolean;
  duration: number;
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
  // The penultimate transit tick can be several ship lengths behind the exit.
  const origin = new THREE.Vector3().copy(travel ? ship.pos : ship.prevPos).multiplyScalar(KM);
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
  varying float vAge, vSeed, vDrive;
  ${REFUSE_VERTEX}
  void main() {
    vCore = aCore.rgb; vEdge = aEdge.rgb;
    vAge = uClock - aOrigin.w; vSeed = aCore.w;
    vShape = position;
    // Sign selects a local drive while keeping the same two GPU buffers.
    vDrive = aAxis.w < 0. ? 1. : 0.;
    vec3 axis = aAxis.xyz;
    float size = abs(aAxis.w);
    float t = position.x;
    vec4 eye = modelViewMatrix * vec4(aOrigin.xyz, 1.);
    // A faint, narrow line must survive at map zoom. Cap the projected width near the camera.
    float scale = max(.001, -eye.z / projectionMatrix[1][1]);
    #ifdef REFUSE_EXITS
      if (vDrive > .5 && aEdge.w > 0.) {
        vDrive = vSeed < 0. ? 3. : 2.;
        vSeed = abs(vSeed)-1.;
        eye = exitEye(eye, mat3(modelViewMatrix)*axis, size, aEdge.w, scale);
        gl_Position = projectionMatrix * eye;
        #include <logdepthbuf_vertex>
        return;
      }
    #endif
    vAge *= mix(1., 3.8, vDrive);
    float age = max(0., vAge);
    if (position.z < .5) {
      vec3 direction = mat3(modelViewMatrix) * axis;
      vec3 across = cross(direction, eye.xyz);
      across = dot(across,across) > 1.e-8 ? normalize(across) : vec3(1.,0.,0.);
      float retreat = smoothstep(.35, 2.9, age);
      float along = mix(.16 * retreat, 1., t);
      // At the end of a local jump the distant end collapses inwards.
      if (vDrive > .5 && aEdge.w > 0.) along = t * (1. - .82*smoothstep(.04,2.82,age));
      float width = clamp(size*.44, scale*.021, scale*.11);
      // A negative reach is an outgoing wake. Grow it along the bow
      // while the luminous knot runs from the ship to infinity.
      if (aEdge.w < 0.) along *= smoothstep(-.03, .38, age);
      eye.xyz -= direction * (aEdge.w * along);
      eye.xyz += across * position.y * width * (1. - .80*t);
    } else if (position.z < 1.5) {
      float spread = (.72 + .42 * smoothstep(.0, .45, age)) * clamp(size*.94, scale*.037, scale*.125);
      eye.xy += vec2((t*2.-1.) * 1.8, position.y * .67) * spread;
    } else if (vDrive > .5) {
      // The leader sheds one curling filament along its actual course.
      // No fleet-sized aperture or circular gate on a shipboard drive.
      vec3 right = normalize(cross(abs(axis.y)<.95 ? vec3(0,1,0) : vec3(1,0,0), axis));
      vec3 up = cross(axis, right);
      float a = 5.7*t - 2.1*age;
      vec3 radial = right*cos(a) + up*sin(a);
      float extent = min(abs(aEdge.w), size * 4.5);
      float radius = size * (.13 + .11*t + .032*age + .07*position.y);
      vec3 offset = radial*radius - axis*extent*t*sign(aEdge.w);
      eye.xyz += mat3(modelViewMatrix) * offset;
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
  varying float vAge, vSeed, vDrive;
  float gauss(float d, float k) { return exp(-k*d*d); }
  ${REFUSE_FRAGMENT}
  void main() {
    #include <logdepthbuf_fragment>
    #ifdef REFUSE_EXITS
      if (vDrive > 1.5) {
        gl_FragColor = exitLight();
        return;
      }
    #endif
    if (vAge < -.05) discard;
    float x = vShape.x, y = vShape.y, age = vAge;
    vec3 rgb;
    float rise = smoothstep(-.14, .115, vAge);
    if (vShape.z < .5) {
      // A luminous core outruns a pair of chromatic caustics, leaving a long contracting afterimage.
      float d = y + .033*sin(17.*x + vSeed - 3.*age);
      float crest = gauss(vSeed < 0. ? x - age*2.1 : x + age*1.4 - 1.06, 52.);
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
      float corona = gauss(radius - .13 - .47*age, 170.) * (1.-vDrive);
      rgb = (mix(vCore, vec3(1.), .74)*pin*2. + vCore*(.39*gauss(radius, 5.) + burst)
             + vEdge * .24*corona) * (1.-smoothstep(.14, 1.72, age));
      rgb += vDrive * vec3(.48,.73,1.) * (gauss(radius,14.) + .32*burst) * exp(-age*3.);
    } else if (vDrive > .5) {
      float ribbon = gauss(y, 9.) + .34*gauss(y, 1.6);
      float crest = gauss(x - .95 + age*.77, 27.);
      rgb = mix(vEdge, vec3(.65,.85,1.), .25+.5*crest) * ribbon *
            (.39+.35*crest) * (1.-x) * (1.-smoothstep(.38,2.35,age));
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
  private afterBattle = 0;

  constructor(quality: keyof typeof CAPACITY, hdr: boolean, private readonly refuse = false) {
    this.capacity = CAPACITY[quality];
    this.material = new THREE.ShaderMaterial({
      vertexShader: VERTEX, fragmentShader: FRAGMENT, defines: { ...sceneDefines(hdr), ...(refuse ? { REFUSE_EXITS: '' } : {}) },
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

  arrive(event: Arrival, ships: readonly ShipState[], now: number, direct = true, convergence = false) {
    if (event.type === 'ftl_leave') {
      const id = 'departure:' + event.fleetId;
      if (now - event.t >= DRIVE_WAKE_SECONDS || this.waves.some(w => w.id === id)) return;
      const trails = departureTrails(event, this.capacity);
      if (!trails.length) return;
      const front = trails.reduce((a, b) => b.size > a.size ? b : a);
      if (this.waves.length >= MAX_WAVES) this.waves.shift();
      this.waves.push({ id, drive: true, duration: DRIVE_WAKE_SECONDS, front, trails, colours: COLOURS[event.faction] ?? COLOURS.alliance });
      this.dirty = true;
      return;
    }
    if (event.type === 'normandy_jump') {
      const id = 'departure:' + event.shipId;
      if (now - event.t >= DRIVE_WAKE_SECONDS || this.waves.some(w => w.id === id)) return;
      const axis = new THREE.Vector3().copy(event.direction).normalize();
      if (!axis.lengthSq()) return;
      const size = Math.max(.6, event.lengthKm * KM);
      const front: Mark = {
        axis, origin: new THREE.Vector3().copy(event.origin).multiplyScalar(KM),
        size, start: event.t, phase: -1, reach: -size * 32,
      };
      if (this.waves.length >= MAX_WAVES) this.waves.shift();
      this.waves.push({ id, drive: true, duration: DRIVE_WAKE_SECONDS, front, trails: [front], colours: COLOURS.alliance });
      this.dirty = true;
      return;
    }
    const jump = event.type === 'ftl_arrival' ? event : undefined;
    const id = jump ? `transit:${jump.t}:${jump.fleetId}` : `reserve:${event.fleetId}`;
    const drive = !!jump || !convergence;
    const cinematic = drive && this.refuse;
    const duration = cinematic ? REFUSE_WAKE_SECONDS : drive ? DRIVE_WAKE_SECONDS : ARRIVAL_SECONDS;
    if (now - event.t >= duration || this.waves.some(w => w.id === id)) return;
    // A reserve is a new fleet. A tactical jump can leave ships behind, carry a launched wing
    // and exit in a different direction from the hulls' current facing.
    const roster = jump && new Set(jump.shipIds);
    const travel = jump && new THREE.Vector3().copy(jump.delta);
    const crossing = travel ? travel.length() * KM : Infinity;
    travel?.normalize();
    if (travel && !travel.lengthSq()) return;
    const arrivals = ships.filter(s => s.fleetId === event.fleetId && s.side === event.side &&
      s.alive && !s.escaped && !isFixedDefence(s.classId) && (roster ? roster.has(s.id) : !s.carrierId));
    if (!arrivals.length) return;
    // The Normandy heads the Sword and Mars courier shots, even though the
    // cruisers in her escort have a higher point value. Only the hero SR-2
    // can claim this entrance. The standard camera keeps its old leader.
    const hero = cinematic ? arrivals.find(s => s.isNormandy) : undefined;
    const leader = hero ?? arrivals.reduce((a, b) => b.pointValue > a.pointValue ||
      (b.pointValue === a.pointValue && b.lengthKm > a.lengthKm) ? b : a);
    const front = mark(leader, event.t, 0, travel);
    if (drive) {
      front.reach = Math.min(front.size * 4.5, crossing);
    } else {
      // A shared front belongs to the scripted multiverse arrival only.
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
    }
    const count = Math.min(this.capacity, arrivals.length);
    const trails: Mark[] = [];
    for (let i = 0; i < count; i++) {
      // Keep the flagship and sample regularly across the remaining formation, including its flanks.
      const ship = i === 0 ? leader : arrivals[Math.floor((i-1) * (arrivals.length-1) / (count-1))];
      const chosen = i && ship === leader ? arrivals[arrivals.length - 1] : ship;
      const phase = (i * .61803398875) % 1;
      const lane = mark(chosen, event.t + phase * (drive ? .045 : .58), phase * Math.PI * 2, travel);
      lane.reach = drive ? Math.min(crossing, lane.size * (10 + 6 * phase)) :
        Math.max(lane.size * 4, Math.min(front.size * 1.6, lane.size * 15)) * (.84 + phase*.36);
      trails.push(lane);
    }
    if (this.waves.length >= MAX_WAVES) this.waves.shift();
    if (cinematic) rankExit(front, trails, leader.faction === 'reaper');
    const colours = cinematic ? EXIT_COLOURS[leader.faction] ?? EXIT_COLOURS.alliance :
      jump ? COLOURS.alliance : COLOURS[leader.faction] ?? COLOURS.alliance;
    this.waves.push({ id, drive, duration, front, trails, colours });
    this.dirty = true;
    if (!direct) return;
    const wing = cinematicWing(arrivals, leader.id);
    const members = wing.length ? wing : arrivals.slice(0, 12).map(s => s.id);
    return { fromId: leader.id, members };
  }

  update(clock: number, flashScale: number, endFrameSeconds = 0): void {
    if (!this.waves.length) return;
    // A last-ship jump ends the simulation on this tick. Let the wake
    // disperse behind the debrief while the battle clock is stopped.
    this.afterBattle += endFrameSeconds;
    clock += this.afterBattle;
    this.material.uniforms.uClock.value = clock;
    this.material.uniforms.uFlash.value = flashScale;
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const wave = this.waves[i];
      if (clock - wave.front.start >= wave.duration) {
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
      write(this.fronts, wave.front, core, edge, wave.drive);
      for (let i = 0; i < Math.min(wave.trails.length, perWave); i++) {
        write(this.trails, wave.trails[Math.floor(i * Math.max(1, wave.trails.length / perWave))], core, edge, wave.drive);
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

function write(g: THREE.InstancedBufferGeometry, mark: Mark, core: THREE.Color, edge: THREE.Color, drive: boolean): void {
  const i = g.instanceCount++;
  const p = mark.origin, d = mark.axis;
  g.getAttribute('aOrigin').setXYZW(i, p.x, p.y, p.z, mark.start);
  g.getAttribute('aAxis').setXYZW(i, d.x, d.y, d.z, drive ? -mark.size : mark.size);
  g.getAttribute('aCore').setXYZW(i, core.r, core.g, core.b, mark.phase);
  g.getAttribute('aEdge').setXYZW(i, edge.r, edge.g, edge.b, mark.reach);
}
