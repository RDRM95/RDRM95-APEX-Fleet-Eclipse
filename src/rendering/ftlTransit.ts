import * as THREE from 'three';
import { SIM_DT } from '@/simulation/battle';
import type { BattleLike } from '@/simulation/battleLike';
import type { ShipState } from '@/simulation/types';
import type { CameraRig } from './cameras';
import { KM } from './geometry';
import { attitudeOffset, hullAttitude, turnBank } from './attitude';
import { getShipTemplate } from './ships';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';

// The ME1/ME2 field plates (MEIMG-005/018) show a clear vista through
// different lengths of blue-white light, with a much softer violet fringe.
// Draw thin strips in space, leaving the planet, other ships and canopy live.
const LIMITS = { low: 32, medium: 64, high: 112, ultra: 160 };

function strips(steps: number, layers: number) {
  const g = new THREE.InstancedBufferGeometry();
  const positions: number[] = [], indices: number[] = [];
  for (let j = 0; j < layers; j++) {
    for (let i = 0; i <= steps; i++) {
      const k = positions.length / 3;
      positions.push(i / steps, -1, j, i / steps, 1, j);
      if (i < steps) indices.push(k, k + 1, k + 2, k + 2, k + 1, k + 3);
    }
  }
  g.setIndex(indices);
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  return g;
}

const EXTERIOR_VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aHull, aAxis, aEntry;
  varying vec3 vUV;
  varying float vTime;
  void main(){
    float u = position.x;
    // Negative widths denote real engine anchors, already at the stern.
    bool nozzle = aHull.w < 0.;
    float size = abs(aHull.w);
    vTime = aEntry.w;
    vUV = position;
    vec4 eye = modelViewMatrix * vec4(position.z < .5 ? aHull.xyz : aEntry.xyz, 1.);
    float scale = max(.001, -eye.z / projectionMatrix[1][1]);
    if (position.z < .5) {
      vec3 axis = mat3(modelViewMatrix) * aAxis.xyz;
      vec3 across = cross(axis, eye.xyz);
      across *= inversesqrt(max(dot(across, across), .000001));
      float width = clamp(size * .57, scale * .009, scale * .093);
      eye.xyz -= axis * ((nozzle ? 0. : .44 * size) + u * aAxis.w);
      eye.xyz += across * width * position.y * (1. - .75*u);
    } else {
      // A fixed departure glint, left at the actual point of entry.
      float radius = nozzle ? 0. : clamp(size * 1.12, scale*.028, scale*.14);
      eye.xy += vec2((u*2.-1.) * 2.1, position.y) * radius;
    }
    gl_Position = projectionMatrix * eye;
    #include <logdepthbuf_vertex>
  }
`;

const EXTERIOR_FRAGMENT = /* glsl */ `
  ${SCENE_COLOUR_GLSL}
  #include <logdepthbuf_pars_fragment>
  varying vec3 vUV;
  varying float vTime;
  uniform float uFlash;
  void main() {
    #include <logdepthbuf_fragment>
    vec3 blue = vec3(.16,.54,1.), ice = vec3(.70,.96,1.);
    float u = vUV.x, v = vUV.y;
    float enter = 1.-smoothstep(.03, .23, vTime);
    vec3 light;
    if (vUV.z < .5) {
      float fade = (1.-u)*(1.-u);
      float split = abs(v) - .28 - .18*u;
      float wake = .60 + enter*.39 + smoothstep(.78, .99, vTime)*.49;
      light = (ice * exp2(-v*v*120.) + blue * (.48*exp2(-v*v*6.) + .42*exp2(-split*split*280.))) * fade * wake;
    } else {
      float x = (u*2.-1.) * 2.1;
      float r = length(vec2(x,v));
      float lip = r - .07 - .54*smoothstep(.0, .24, vTime);
      light = ice * (exp2(-r*r*58.) + exp2(-v*v*325. - abs(x)*2.5));
      light += blue * (.28*exp2(-lip*lip*82.) + .44*exp2(-r*r*7.));
      light *= enter;
    }
    gl_FragColor = additiveOut(light, uFlash);
  }
`;

const CORRIDOR_VERTEX = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 aLane;
  uniform vec3 uAxis;
  uniform float uTime, uRadius;
  varying vec2 vUV;
  varying vec2 vEnergy;
  void main() {
    vec3 up = abs(uAxis.y) < .93 ? vec3(0,1,0) : vec3(1,0,0);
    vec3 right = normalize(cross(up, uAxis));
    up = cross(uAxis, right);
    float u = position.x;
    // Light sweeps past the observer. The long end recedes to the vanishing
    // point in front of the ship. Fade before wrapping at the far end.
    // Match the fleet's smoothstep displacement. The window starts to
    // streak as the drive bites, then settles again before the exit.
    float progress = smoothstep(0.,1.,uTime);
    float t = fract(aLane.y + progress * (.82 + .92*aLane.z));
    float motion = 4.*uTime*(1.-uTime);
    float along = 13. - 24.*t + u * (2.5 + 6.*aLane.w) * (.26 + .82*motion);
    float a = aLane.x + .012*along + .021*sin(along*.54 + aLane.x*2.);
    vec3 radial = cos(a)*right + sin(a)*up;
    vec3 tangent = sin(a)*right - cos(a)*up;
    float broad = step(.91, aLane.w);
    float width = mix(.009 + aLane.w*.022, .26, broad);
    vec3 path = radial * (.76 + aLane.z*.74) + tangent * position.y * width + uAxis * along;
    vec3 relative = mat3(viewMatrix) * (path * uRadius);
    vUV = position.xy;
    vEnergy = vec2(smoothstep(.0,.14,t) * (1.-smoothstep(.84,1.,t)) * (.49+.51*aLane.z), broad);
    gl_Position = projectionMatrix * vec4(relative,1.);
    #include <logdepthbuf_vertex>
  }
`;

const CORRIDOR_FRAGMENT = /* glsl */ `
  ${SCENE_COLOUR_GLSL}
  #include <logdepthbuf_pars_fragment>
  varying vec2 vUV;
  varying vec2 vEnergy;
  uniform float uTime, uFlash;
  void main() {
    #include <logdepthbuf_fragment>
    float u = vUV.x, d = vUV.y*vUV.y;
    float fade = smoothstep(0.,.08,u) * (1.-smoothstep(.14,1.,u));
    float field = smoothstep(.0,.14,uTime) * (1.-smoothstep(.86,1.,uTime));
    vec3 edge = mix(vec3(.12,.52,1.), vec3(.37,.19,1.), u);
    // Keep fine lines continuous as they recede. The width compensation
    // preserves energy rather than blowing out the vanishing point.
    float footprint = min(.55, .33 * fwidth(vUV.y));
    float width = .13 + footprint;
    vec3 light = edge * exp2(-d*5.) * .37;
    light += vec3(.54,.89,1.) * exp2(-d/(width*width)) * (.13/width) * (1.-u) * (1.-vEnergy.y);
    gl_FragColor = additiveOut(light, uFlash * field * fade * vEnergy.x * mix(1.,.32,vEnergy.y));
  }
`;

function batch(geometry: THREE.InstancedBufferGeometry, vertexShader: string, fragmentShader: string, hdr: boolean) {
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, defines: sceneDefines(hdr),
    uniforms: { uAxis: { value: new THREE.Vector3() }, uTime: { value: 0 }, uRadius: { value: 1 }, uFlash: { value: 1 } },
    transparent: true, depthTest: true, depthWrite: false, blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.frustumCulled = false;
  mesh.visible = false;
  return mesh;
}

interface Track { ship: ShipState; entry: THREE.Vector3 }
interface Passage {
  start: number;
  until: number;
  axis: THREE.Vector3;
  tracks: Track[];
}

const interpolated = (v: THREE.Vector3, s: ShipState, alpha: number) =>
  v.copy(s.prevPos).lerp(s.pos, alpha).multiplyScalar(KM);

/** One bounded batch for every moving fleet together, plus a corridor only
 * for a camera aboard a moving vessel. Hulls stay in the normal renderer. */
export class FtlTransit {
  readonly group = new THREE.Group();
  private readonly flights = new Map<string, Passage>();
  private readonly wakes: ReturnType<typeof batch>;
  private readonly corridor: ReturnType<typeof batch>;
  private readonly capacity: number;
  private readonly point = new THREE.Vector3();
  private readonly offset = new THREE.Vector3();
  private readonly previous = new THREE.Vector3();
  private readonly orientation = new THREE.Quaternion();
  private carried?: ShipState;

  constructor(quality: keyof typeof LIMITS, hdr: boolean) {
    this.capacity = LIMITS[quality];
    const wakes = strips(1, 2);
    for (const key of ['aHull', 'aAxis', 'aEntry']) {
      wakes.setAttribute(key, new THREE.InstancedBufferAttribute(new Float32Array(this.capacity * 4), 4)
        .setUsage(THREE.DynamicDrawUsage));
    }
    wakes.instanceCount = 0;
    this.wakes = batch(wakes, EXTERIOR_VERTEX, EXTERIOR_FRAGMENT, hdr);
    this.wakes.name = 'FTL departures';
    const lanes = strips(6, 1);
    lanes.instanceCount = this.capacity * 2;
    const data = new THREE.InstancedBufferAttribute(new Float32Array(lanes.instanceCount * 4), 4);
    for (let i = 0; i < lanes.instanceCount; i++) {
      data.setXYZW(i, (i * .61803399 % 1) * Math.PI * 2, (i * .41421356) % 1, (i * .75487767) % 1, (i * .56984029) % 1);
    }
    lanes.setAttribute('aLane', data);
    this.corridor = batch(lanes, CORRIDOR_VERTEX, CORRIDOR_FRAGMENT, hdr);
    this.corridor.name = 'FTL drive field';
    this.group.add(this.wakes, this.corridor);
    this.group.name = 'ftl-transit';
    this.group.visible = false;
  }

  /** If the camera already rode through space, an arrival must not translate it a second time. */
  traversed(fleetId: string): boolean { return this.flights.has(fleetId); }

  private start(sim: BattleLike, rig: CameraRig, id: string, start: number, until: number, delta: THREE.Vector3) {
    const members = sim.ships.filter(s => s.fleetId === id && s.alive && !s.escaped);
    if (!members.length) return;
    // The worker may first present us with a hull already halfway across.
    // Reverse ApproachControl.cross's displacement at the latest tick, not
    // at the interpolated display time. Its rigid translation preserves slots.
    const axis = delta.clone().normalize();
    const travelled = delta.multiplyScalar(KM * THREE.MathUtils.smoothstep(sim.time, start, until));
    const origin = (s: ShipState, out: THREE.Vector3) => out.copy(s.pos).multiplyScalar(KM).sub(travelled);
    const count = Math.min(this.capacity, members.length);
    const tracks: Track[] = [];
    for (let i = 0; i < count; i++) {
      const ship = members[Math.floor(i * members.length / count)];
      tracks.push({ ship, entry: origin(ship, new THREE.Vector3()) });
    }
    this.flights.set(id, { start, until, axis, tracks });

    // Carry an occupied map frame with its departing fleet, but never pull
    // it away from a stationary ship or override a deliberate free view.
    const fleet = sim.fleets.get(id)!;
    if (this.carried || (rig.mode !== 'tactical' && rig.mode !== 'command') ||
        !fleet.spec.playerControlled || fleet.spec.side !== sim.config.perspectiveSide) return;
    const lens = new THREE.Frustum().setFromProjectionMatrix(
      new THREE.Matrix4().multiplyMatrices(rig.camera.projectionMatrix, rig.camera.matrixWorldInverse));
    for (const s of sim.ships) {
      if (s.alive && !s.escaped && sim.fleets.get(s.fleetId)?.ftl?.phase !== 'transit' &&
          lens.containsPoint(this.point.copy(s.prevPos).multiplyScalar(KM))) return;
    }
    // An occupied frame may contain only a ship omitted by the wake LOD.
    // Check all members here once, then carry only that one reference.
    const visible = members.find(s => lens.containsPoint(origin(s, this.point)));
    if (visible) {
      this.carried = visible;
      this.previous.copy(this.point);
    }
  }

  /** Resolve only the camera ship down to its individual exhaust ports.
   * These reuse the exterior batch. Distant hulls retain a single wake. */
  private drives(ride: ShipState, axis: THREE.Vector3, alpha: number, time: number, t: number): number {
    if (ride.faction === 'reaper') return 0;
    const hull = getShipTemplate(ride.classId);
    const g = this.wakes.geometry;
    const count = Math.min(6, hull.engineNodes.length, this.capacity - g.instanceCount);
    if (count === 0) return 0;
    const h = this.offset.copy(ride.prevHeading).lerp(ride.heading, alpha).normalize();
    const q = hullAttitude(h, this.orientation);
    const trim = attitudeOffset(ride, time, turnBank(ride, h.x, h.z, time, alpha));
    if (trim) q.multiply(trim);
    const p = interpolated(this.point, ride, alpha);
    for (let i = 0; i < count; i++) {
      const node = this.offset.copy(hull.engineNodes[i]).applyQuaternion(q).add(p);
      const k = g.instanceCount++;
      const size = hull.lengthUnits * .14 * (hull.glowScales?.[i] ?? 1);
      g.getAttribute('aHull').setXYZW(k, node.x, node.y, node.z, -size);
      g.getAttribute('aEntry').setXYZW(k, node.x, node.y, node.z, t);
      g.getAttribute('aAxis').setXYZW(k, axis.x, axis.y, axis.z, hull.lengthUnits * 12 * THREE.MathUtils.smoothstep(t, 0, .12));
    }
    return count;
  }

  update(sim: BattleLike, rig: CameraRig, alpha: number, trackedId: string | undefined, flash: number): void {
    const clock = sim.time - (1 - alpha) * SIM_DT;
    for (const [id, fleet] of sim.fleets) {
      const state = fleet.ftl;
      if (state?.phase !== 'transit' || !state.delta || state.started === undefined || !state.until ||
          this.flights.has(id) || state.until <= state.started) continue;
      const delta = new THREE.Vector3().copy(state.delta);
      if (delta.lengthSq()) this.start(sim, rig, id, state.started, state.until, delta);
    }
    if (this.carried) {
      if (rig.mode === 'tactical' || rig.mode === 'command') {
        interpolated(this.point, this.carried, alpha);
        rig.translateFrame(this.offset.subVectors(this.point, this.previous));
        this.previous.copy(this.point);
      }
      if ((rig.mode !== 'tactical' && rig.mode !== 'command') ||
          sim.fleets.get(this.carried.fleetId)?.ftl?.phase !== 'transit') this.carried = undefined;
    }
    for (const [id, flight] of this.flights) {
      if (clock >= flight.until || sim.fleets.get(id)?.ftl?.phase !== 'transit') this.flights.delete(id);
    }
    this.group.visible = this.flights.size > 0;
    this.corridor.visible = false;
    const g = this.wakes.geometry;
    g.instanceCount = 0;
    if (!this.group.visible) return;
    const ride = trackedId && rig.mode !== 'tactical' && rig.mode !== 'command' &&
      rig.mode !== 'cinematic' && rig.mode !== 'projectile' && rig.mode !== 'free' ? sim.getShip(trackedId) : undefined;
    const quota = Math.max(1, Math.floor(this.capacity / this.flights.size));
    for (const [id, flight] of this.flights) {
      const { axis, tracks, start, until } = flight;
      const t = Math.max(0, (clock - start) / (until - start));
      let drives = 0;
      if (ride?.fleetId === id && ride.alive && !ride.escaped) {
        const u = this.corridor.material.uniforms;
        u.uAxis.value.copy(axis);
        u.uRadius.value = Math.max(2, ride.lengthKm * KM * (rig.mode === 'cockpit' ? 1.6 : 4.5));
        u.uTime.value = t;
        u.uFlash.value = flash;
        this.corridor.visible = true;
        if (rig.mode === 'follow' || rig.mode === 'chase') drives = this.drives(ride, axis, alpha, sim.time, t);
      }
      const count = Math.min(quota, tracks.length);
      for (let i = 0; i < count && g.instanceCount < this.capacity; i++) {
        const { ship, entry } = tracks[Math.floor(i * tracks.length / count)];
        if (!ship.alive || ship.escaped) continue;
        const p = interpolated(this.point, ship, alpha);
        const size = Math.max(.48, ship.lengthKm * KM);
        const reach = ship === ride && drives ? 0 :
          Math.min(this.offset.subVectors(p, entry).length(), Math.max(20, size * 18));
        const k = g.instanceCount++;
        g.getAttribute('aHull').setXYZW(k, p.x, p.y, p.z, size);
        g.getAttribute('aEntry').setXYZW(k, entry.x, entry.y, entry.z, t);
        g.getAttribute('aAxis').setXYZW(k, axis.x, axis.y, axis.z, reach);
      }
    }
    this.wakes.visible = g.instanceCount > 0;
    this.wakes.material.uniforms.uFlash.value = flash;
    for (const key of ['aHull', 'aEntry', 'aAxis']) {
      const a = g.getAttribute(key) as THREE.InstancedBufferAttribute;
      a.clearUpdateRanges();
      a.addUpdateRange(0, 4 * g.instanceCount);
      a.needsUpdate = true;
    }
  }

  dispose() {
    this.group.removeFromParent();
    for (const mesh of [this.wakes, this.corridor]) {
      mesh.geometry.dispose();
      mesh.material.dispose();
    }
    this.flights.clear();
    this.carried = undefined;
  }
}
