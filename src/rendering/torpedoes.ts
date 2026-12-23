import type { SignatureBatch } from './signatures';
import * as THREE from 'three';
import { KM } from './geometry';
import type { Missile } from '@/simulation/types';

/** Radius of the drive's soft spill is .12 × this scale. A launch beside
 * the cockpit must not wash out the glass, even in a cut to a new seat. */
export function missileScale(distance: number): number {
  return Math.min(2.2, Math.max(.02, distance * .006 / .12));
}

const CLOSE = 32, CHANNELS = 1536, SAMPLES = 8, PERSIST = .27;
const Z = new THREE.Vector3(0, 0, 1);
type Round = Pick<Missile, 'pos' | 'vel'> & Partial<Pick<Missile, 'prevPos' | 'weapon' | 'id' | 'alive' | 'ttl'>>;

/** One shell with inset collars and four split, swept field shoes. Alloy,
 * enamel, copper and lit ceramic are all in the same opaque vertex stream.
 * Each station is [z, radial offset, half width, half depth, colour]. */
function casing(): THREE.BufferGeometry {
  const pos: number[] = [], colours: number[] = [];
  const graphite = 0x1b283b, steel = 0x6d8195, silver = 0xc7d3dc, blue = 0x1d456d;
  const brass = 0xea8035, black = 0x07101d, strip = 0x37baff;
  type Ring = [number, number, number, number, number];
  function skin(n: number, angle: number, stations: Ring[]) {
    const c = Math.cos(angle), s = Math.sin(angle);
    function vertex(k: number, j: number) {
      const [z, offset, w, h] = stations[k];
      const a = (j + .5) * Math.PI * 2 / n, x = Math.cos(a) * w, y = Math.sin(a) * h + offset;
      pos.push(c * x - s * y, s * x + c * y, z);
    }
    for (let k = 1; k < stations.length; k++) {
      const paint = stations[k][4], colour = new THREE.Color(paint);
      for (let j = 0; j < n; j++) {
        vertex(k-1,j); vertex(k-1,j+1); vertex(k,j);
        vertex(k,j); vertex(k-1,j+1); vertex(k,j+1);
        for (let v = 0; v < 6; v++) colours.push(colour.r, colour.g, colour.b, paint === strip ? 1 : 0);
      }
    }
  }
  const tube: Ring[] = [
    [-.48,0,0,0,black],[-.48,0,.044,.044,strip],[-.5,0,.061,.061,steel],
    [-.468,0,.082,.082,graphite],[-.447,0,.082,.082,steel],[-.412,0,.073,.073,black],
    [-.386,0,.073,.073,strip],[-.367,0,.083,.083,graphite],[-.265,0,.085,.085,blue],
    [-.245,0,.075,.075,steel],[-.219,0,.075,.075,graphite],[-.205,0,.084,.084,brass],
    [.045,0,.084,.084,silver],[.066,0,.084,.084,blue],[.082,0,.084,.084,silver],
    [.1,0,.069,.069,graphite],[.151,0,.069,.069,strip],[.171,0,.088,.088,steel],
    [.245,0,.088,.088,blue],[.263,0,.084,.084,brass],[.423,0,.058,.058,silver],
    [.472,0,.041,.041,graphite],[.488,0,.036,.036,brass],[.498,0,.021,.021,black],[.5,0,0,0,strip],
  ];
  skin(8, 0, tube);
  for (let n = 0; n < 4; n++) {
    const angle = Math.PI * .5 * n;
    skin(4, angle, [
      [-.49,.172,.001,.001,black],[-.425,.148,.025,.03,steel],
      [-.398,.14,.03,.032,brass],[-.25,.093,.045,.04,blue],[-.19,.085,.045,.033,silver],
      [-.155,.078,.043,.027,graphite],[.211,.078,.038,.022,steel],[.356,.063,.008,.013,blue],
      [.386,.055,0,0,graphite],
    ]);
    skin(4, angle, [
      [-.153,.096,0,0,steel],[-.115,.096,.016,.007,blue],
      [.145,.094,.014,.006,strip],[.176,.09,0,0,graphite],
    ]);
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  g.setAttribute('coat', new THREE.Float32BufferAttribute(colours, 4));
  g.computeVertexNormals();
  return g;
}

function closeMesh(livery: THREE.InstancedBufferAttribute) {
  const mat = new THREE.ShaderMaterial({
    vertexShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec4 coat;
      attribute vec2 livery;
      varying vec3 vLight, vLocal;
      vec3 unitOrZero(vec3 v){
        return v * inversesqrt(max(1.e-12, dot(v,v)));
      }
      void main(){
        mat4 frame = modelViewMatrix * instanceMatrix;
        vec4 p = frame * vec4(position, 1.);
        vec3 n = unitOrZero(mat3(frame) * normal);
        vec3 eye = unitOrZero(-p.xyz), key = normalize(vec3(-.38,.74,.5));
        float edge = 1. - clamp(dot(n,eye),0.,1.);
        float rim = edge * edge * edge;
        vec3 spec = vec3(1.,.8,.6) * pow(max(0.,dot(n,unitOrZero(eye+key))),22.);
        vec3 fill = vec3(.14,.235,.38) + vec3(1.14,.91,.73)*max(0.,dot(n,key));
        // Recognition bands on the casing stay legible as the bright wake
        // goes behind the shell. The Javelin carries a colder, pale drive.
        vec3 strip = livery.x < .5 ? vec3(2.45,.47,.07)
          : livery.x < 1.5 ? vec3(.04,.86,2.7) : vec3(.55,1.38,1.9);
        vec3 enamel = livery.x > 1.5 ? vec3(.46,.61,.73) : vec3(1.);
        vLight = coat.xyz * fill * enamel + .47*spec + vec3(.056,.16,.38)*rim
          + coat.w * strip * livery.y;
        vLocal = position;
        gl_Position = projectionMatrix * p;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */`
      #include <common>
      #include <logdepthbuf_pars_fragment>
      varying vec3 vLight, vLocal;
      void main(){
        #include <logdepthbuf_fragment>
        // Recesses on the central barrel, resolved only within a few
        // metres. Filter to the pixel footprint so stripes never sparkle.
        float z = vLocal.z;
        float pitch = z * 36.;
        float aa = fwidth(pitch);
        float groove = 1. - smoothstep(.0,.08+aa,abs(fract(pitch)-.5));
        float ribs = step(abs(z+.084),.112) * (1.-smoothstep(.12,.86,aa));
        float inset = smoothstep(.15,.19,z) * (1.-smoothstep(.245,.27,z));
        float copper = smoothstep(.042,.044,abs(vLocal.x)) * (1.-smoothstep(.055,.057,abs(vLocal.x)));
        vec3 paint = vLight*(1.-.58*groove*ribs);
        paint += vec3(.56,.115,.031)*copper*inset;
        gl_FragColor = vec4(paint,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const mesh = new THREE.InstancedMesh(casing(), mat, CLOSE);
  mesh.geometry.setAttribute('livery',livery);
  mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
  mesh.name = 'Torpedo • segmented casing';
  mesh.frustumCulled = false;
  mesh.count = 0;
  return mesh;
}

const vertexShader = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 head, course, wake, state;
  varying vec4 vTrack;
  varying vec3 vState;
  varying vec2 vFacing;
  void main() {
    vec3 axis = mat3(modelViewMatrix) * course.xyz;
    vec3 centre = (modelViewMatrix * vec4(head.xyz,1.)).xyz;
    vec3 aft = centre - .5 * head.w * axis;
    vec3 tail = (modelViewMatrix * vec4(wake.xyz,1.)).xyz;
    float phase = state.x, pressure = state.y, shell = state.z;
    float x = position.x, t = position.y, layer = position.z;
    float weight = layer < .5 ? 1. - wake.w : 1. - step(.00001,wake.w);
    vFacing = vec2(0.);
    vec3 p;
    if(layer < .5) {
      // Quadratic through the previous world-space track, tangent at
      // the nozzle. Trim the hot end after contact, leave the old wake.
      // Extinguished exhaust has no hard front plane. Feather the
      // leading stations as the last bright knot is consumed.
      weight *= mix(1.,smoothstep(.0,.25,t),smoothstep(.0,.07,wake.w));
      t = mix(wake.w,1.,t);
      vec3 bend = aft - axis * (.5 * length(tail - aft));
      vFacing.x = min(24., length(tail-aft) / max(.0001,head.w));
      vec3 tangent = mix(aft - bend,bend - tail,t);
      p = mix(mix(aft,bend,t),mix(bend,tail,t),t);
      vec3 span = cross(tangent, -p);
      float radial = length(span) / max(.00001,length(tangent)*length(p));
      span *= inversesqrt(max(.000000001, dot(span,span)));
      float radius = max(course.w * 1.65, head.w * .29);
      p += span * x * min(radius, .031*length(p));
      weight *= smoothstep(.012,.14,radial) * smoothstep(.0,.35,-p.z);
    } else if(layer < 1.5){
      // Twin field filaments peel away at the bow, curling aft.
      vec3 span = cross(axis,-centre);
      span *= inversesqrt(max(.000000001, dot(span,span)));
      p = centre + axis * head.w * (.62 - 1.68*t);
      p += span * x * max(head.w*.32,course.w*1.16);
    } else {
      // The broadside ribbons vanish exactly along the axis. Let the same
      // quad catch the four field shoes then, front and rear separately.
      float facing = dot(axis, -centre) / max(.00001, length(centre));
      float axial = smoothstep(.77, .995, abs(facing));
      float bow = smoothstep(.74, .99, facing);
      vFacing = vec2(axial, bow);
      p = centre + axis * head.w * mix(-.512, .48, bow);
      p.xy += position.xy * max(head.w * (.14+.115*axial), course.w);
      if (axial > .0 && shell > .5) {
        // Project a casing fin, including camera roll and the reversal
        // between nose-on and stern views. Same shortest rotation from
        // +Z as the opaque batch's setFromUnitVectors.
        vec2 shoe = vec2(cos(state.w), sin(state.w));
        float slope = dot(course.xy,shoe);
        vec3 fin = course.z < -.999999 ? vec3(-shoe.x,shoe.y,0.)
          : vec3(shoe - course.xy * (slope / max(.000001,1.+course.z)), -slope);
        vec2 arm = (mat3(modelViewMatrix) * fin).xy;
        arm *= inversesqrt(max(.000001,dot(arm,arm)));
        vec2 uv = mat2(arm.x, -arm.y, arm.y, arm.x) * position.xy;
        x = uv.x; t = uv.y;
      }
    }
    vTrack = vec4(x,t,layer,weight);
    vState = vec3(phase,pressure,shell);
    gl_Position = projectionMatrix * vec4(p,1.);
    #include <logdepthbuf_vertex>
  }`;

const fragmentShader = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec4 vTrack;
  varying vec3 vState;
  varying vec2 vFacing;
  void main() {
    #include <logdepthbuf_fragment>
    float x = vTrack.x, t = vTrack.y, phase = vState.x, pulse = vState.y;
    float isDisruptor = min(1.,vState.z);
    vec3 ice = mix(vec3(1.8,.46,.085),vec3(.034,.55,2.3),isDisruptor);
    vec3 halo = mix(vec3(.63,.095,.018),vec3(.31,.036,1.25),isDisruptor);
    if (vState.z > 1.5) {
      // Cold gas from the rack hangs inside the Javelin's ion wake.
      ice = vec3(.58,1.02,1.67);
      halo = vec3(.45,.58,.76);
    }
    float aa = min(.55, fwidth(x) * .43);
    float flux;
    vec3 light;
    if (vTrack.z < .5) {
      float trail = 1.-t;
      float twist = sin(19.*t - phase*.54);
      float dist = abs(x - .065*twist*t);
      // A short coherent twin plume folds into a single, colder strand.
      // Its structure scales with the rendered casing, independent of
      // replay speed or the number of snapshots held in the trail.
      float along = vFacing.x * t;
      float split = .32*isDisruptor*exp2(-along*1.4);
      float resolved = 1.-smoothstep(.03,.14,fwidth(along));
      float wave = .5 + .5*cos(along*9.-phase*.6)*resolved*exp2(-along*.30);
      float w = (.105+.052*wave)*trail*trail + .018 + aa;
      float hot = exp2(-dist*dist/(w*w));
      float filaments = dist - mix(.085, .25+.10*twist+split, smoothstep(.0,.31,along))*trail;
      float strand = exp2(-filaments*filaments/(.004+aa*aa));
      light = mix(ice,halo,smoothstep(.008,.53,t));
      light += vec3(.36,.49,.56)*hot*exp2(-along*2.);
      flux = trail*trail * (hot*(.61+.46*wave) + .21*exp2(-dist*dist*6.)
        + (.48+.26*wave)*strand*isDisruptor);
    } else if (vTrack.z < 1.5) {
      float bend = sin(3.14159*sqrt(max(0.,t)));
      float ridge = abs(x) - bend*(.58 + .038*sin(10.*t-phase*.5));
      float caustic = exp2(-ridge*ridge/(.002+aa*aa));
      float thread = ridge - .13*sin(6.*t-phase*.32);
      float secondary = exp2(-thread*thread/(.00068+aa*aa));
      light = mix(ice,halo,t);
      flux = isDisruptor * (caustic * .88 + secondary * .37 + exp2(-ridge*ridge*24.)*.19)
        * smoothstep(.0,.14,t) * (1.-t);
    } else {
      float r = length(vTrack.xy);
      float ring = r-mix(.33,.205,vFacing.x);
      float petals = 2.*x*t/max(.001,r*r);
      petals = 1.-petals*petals;
      float shoulder = r-(.64+.082*petals);
      float ripple = exp2(-shoulder*shoulder/(.004+aa*aa));
      flux = (.33*exp2(-ring*ring/(.009+aa*aa))+.16*exp2(-r*r*12.))
             * (1.-vFacing.y)
           + isDisruptor*vFacing.x*ripple*(.11+.47*petals);
      light = mix(ice,halo,smoothstep(.46,.9,r)*.57);
    }
    float edge = 1. - smoothstep(.78,1.,vTrack.z > 1.5 ? length(vTrack.xy) : abs(x));
    gl_FragColor = vec4(light, flux * vTrack.w * pulse * edge);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function stream(n: number) {
  return new THREE.InstancedBufferAttribute(new Float32Array(n*4), 4).setUsage(THREE.DynamicDrawUsage);
}

function upload(buffer: THREE.BufferAttribute, count: number) {
  if (!count) return;
  buffer.clearUpdateRanges();
  buffer.addUpdateRange(0, count * buffer.itemSize);
  buffer.needsUpdate = true;
}

function trailMesh(buffers: Record<string,THREE.InstancedBufferAttribute>) {
  const geo = new THREE.InstancedBufferGeometry();
  const p: number[] = [], idx: number[] = [];
  for (let layer = 0; layer < 3; layer++) {
    const steps = layer === 0 ? 8 : 1;
    for (let i = 0; i <= steps; i++) {
      const n = p.length / 3, y = layer === 2 ? 2*i-1 : i/steps;
      p.push(-1,y,layer,1,y,layer);
      if (i) idx.push(n-2,n-1,n,n,n-1,n+1);
    }
  }
  geo.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
  geo.setIndex(idx);
  for (const [name,data] of Object.entries(buffers)) geo.setAttribute(name,data);
  geo.instanceCount = 0;
  const mat = new THREE.ShaderMaterial({ vertexShader, fragmentShader,
    side: THREE.DoubleSide, forceSinglePass: true, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false });
  const mesh = new THREE.Mesh(geo,mat);
  mesh.name = 'Torpedo • field & ion wake';
  mesh.frustumCulled = mesh.visible = false;
  return mesh;
}

/** One slot per visible round. Samples are copied, never held by reference
 * to a recycled worker snapshot. No particles or scene nodes per launch. */
class Track {
  stamp = -Infinity;
  frame = -1;
  next = 0;
  used = 0;
  readonly history = new Float32Array(SAMPLES*3);
  readonly centre = new THREE.Vector3();
  readonly axis = new THREE.Vector3();
  readonly tail = new THREE.Vector3();
  size = 0;
  spill = 0;
  field = 0;
  distance = 0;
  roll = 0;

  sample(prev: Round['pos'], time: number, dt: number) {
    // A worker or accelerated replay can deliver several ticks at once.
    // Fill gaps on the chord of the two observed samples. The visible
    // history must span the same .27 seconds at every playback speed.
    const steps = this.used ? Math.max(1,Math.round((time-this.stamp)/dt)) : 1;
    const past = (this.next + SAMPLES - 1) % SAMPLES * 3;
    const history = this.history;
    const x = history[past], y = history[past+1], z = history[past+2];
    for (let i=Math.min(SAMPLES,steps)-1; i>=0; i--) {
      const k = this.next*3, u = 1-i/steps;
      history[k] = x + (KM*prev.x-x)*u;
      history[k+1] = y + (KM*prev.y-y)*u;
      history[k+2] = z + (KM*prev.z-z)*u;
      this.next = (this.next+1)%SAMPLES;
      this.used = Math.min(SAMPLES,this.used+1);
    }
    this.stamp = time;
  }
}

export class Torpedoes {
  private readonly livery = new THREE.InstancedBufferAttribute(new Float32Array(CLOSE*2),2).setUsage(THREE.DynamicDrawUsage);
  readonly casings = closeMesh(this.livery);
  private readonly buffers = { head: stream(CHANNELS), course: stream(CHANNELS), wake: stream(CHANNELS), state: stream(CHANNELS) };
  readonly trails = trailMesh(this.buffers);
  private readonly slots = new Map<number,Track>();
  private readonly free: Track[] = [];
  private readonly dummy = new THREE.Object3D();
  private readonly nearest: Track[] = [];
  private serial = 0;
  private clock = -Infinity;
  // Camera acquisition must also see the signed tracks that the external batch drew.
  private readonly signed = new Set<number>();
  hasTrack(id:number) { return this.slots.has(id) || this.signed.has(id); }
  update(items: readonly Round[], alpha: number, dt: number, eye: THREE.Vector3 | undefined,
         time: number, reduced = false, signatures?: SignatureBatch) {
    if (time < this.clock) this.clear();
    this.clock = time;
    this.serial++;
    if (this.signed.size) this.signed.clear();
    const now = time - (1-alpha)*dt;
    let close = 0, farthest = 0;
    for (let i=0; i<items.length; i++) {
      const m = items[i];
      if (m.alive === false) continue;
      const signature = m.weapon?.signature;
      if (signature && signatures && signature !== 'javelin') {
        if (signatures.missile(signature, m, alpha, dt, eye, items.length)) this.signed.add(m.id ?? i);
        continue;
      }
      const id = m.id ?? i;
      let slot = this.slots.get(id);
      if (!slot) {
        if (this.slots.size >= CHANNELS) continue;
        slot = this.free.pop() ?? new Track();
        slot.used = slot.next = 0;
        slot.stamp = -Infinity;
        this.slots.set(id,slot);
      }
      const {centre,axis,tail,history} = slot;
      const prev = m.prevPos ?? m.pos;
      // Never extrapolate through an impact between simulation ticks.
      centre.set(prev.x + alpha*(m.pos.x-prev.x),prev.y + alpha*(m.pos.y-prev.y),prev.z + alpha*(m.pos.z-prev.z)).multiplyScalar(KM);
      axis.set(m.vel.x,m.vel.y,m.vel.z);
      if (axis.lengthSq() < 1e-10) axis.copy(Z);
      else axis.normalize();
      const distance = eye ? eye.distanceTo(centre) : 60;
      const length = m.weapon?.id === 'fighter_torpedo' ? .078 : .115;
      slot.size = Math.min(distance*.58,Math.max(length,Math.min(.82,distance*.023)));
      slot.spill = Math.min(distance*.02,.12*missileScale(distance));
      slot.field = signature === 'javelin' ? 2 : m.weapon?.kind === 'disruptor_torpedo' ? 1 : 0;
      // Roll is cosmetic, derived from interpolated battle time, never wall time.
      slot.roll = (id%71)*2.4 + now*(slot.field===1 ? 1.28 : .48);
      if (time > slot.stamp) slot.sample(prev,time,dt);
      slot.frame = this.serial;
      const steps = Math.min(slot.used,PERSIST/dt+1-alpha);
      const j = (SAMPLES+slot.next-Math.ceil(steps))%SAMPLES;
      tail.fromArray(history,j*3);
      const mix = Math.ceil(steps)-steps;
      if (mix>0) {
        const k = (j+1)%SAMPLES*3;
        tail.x += mix*(history[k]-tail.x);
        tail.y += mix*(history[k+1]-tail.y);
        tail.z += mix*(history[k+2]-tail.z);
      }
      tail.addScaledVector(axis,-.5*slot.size);
      // A late entry from the followed fighter should displace a
      // distant casing even when the first launchers filled the budget.
      if (distance<65 && distance>.005) {
        slot.distance = distance;
        if (close<CLOSE) {
          this.nearest[close] = slot;
          if (this.nearest[farthest].distance < distance) farthest = close;
          close++;
        } else if (distance < this.nearest[farthest].distance) {
          this.nearest[farthest] = slot;
          farthest = 0;
          for (let j=1; j<CLOSE; j++) {
            if (this.nearest[farthest].distance < this.nearest[j].distance) farthest = j;
          }
        }
      }
    }
    const d = this.dummy;
    for (let i=0; i<close; i++) {
      const slot = this.nearest[i];
      d.position.copy(slot.centre);
      d.quaternion.setFromUnitVectors(Z,slot.axis);
      d.rotateZ(slot.roll);
      d.scale.setScalar(slot.size);
      d.updateMatrix();
      this.casings.setMatrixAt(i,d.matrix);
      this.livery.setXY(i,slot.field,reduced ? .36 : 1);
    }
    let n = 0;
    for (const [id,s] of this.slots) {
      const fade = s.frame === this.serial ? 0 : Math.max(0,(now-s.stamp)/PERSIST);
      if (fade>=1) { this.slots.delete(id); this.free.push(s); continue; }
      const {centre,axis,tail} = s;
      this.buffers.head.setXYZW(n,centre.x,centre.y,centre.z,s.size);
      this.buffers.course.setXYZW(n,axis.x,axis.y,axis.z,s.spill);
      this.buffers.wake.setXYZW(n,tail.x,tail.y,tail.z,fade);
      const phase = now*17 + id%71;
      this.buffers.state.setXYZW(n,phase,reduced ? .49 : .94+.09*Math.sin(phase),s.field,s.roll);
      n++;
    }
    this.casings.visible = close>0;
    this.casings.count = close;
    upload(this.casings.instanceMatrix,close);
    upload(this.livery,close);
    this.trails.visible = n>0;
    this.trails.geometry.instanceCount = n;
    upload(this.buffers.head,n); upload(this.buffers.course,n); upload(this.buffers.wake,n); upload(this.buffers.state,n);
  }

  clear() {
    for (const track of this.slots.values()) this.free.push(track);
    this.slots.clear();
    this.signed.clear();
    this.casings.visible = this.trails.visible = false;
    this.casings.count = this.trails.geometry.instanceCount = 0;
    this.clock = -Infinity;
  }
}
