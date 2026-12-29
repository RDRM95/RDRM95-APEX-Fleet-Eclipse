import * as THREE from 'three';
import { eclipseEnabled } from './eclipse';
import type { ReaperStreamView } from '@/simulation/reaperStreams';
import { KM } from './geometry';
import { STREAM_FADE_RANGE, STREAM_PEAK, STREAM_PERIOD } from '@/core/streamProfile';

/** Sample the advancing front on the same timeline as the rendered hull.
 * A contact in the current 50 ms tick can still be in the future on screen.
 * Use simulation distances to time it, even with an offset model muzzle.
 * Returns true only when a real contact can be shown. */
export function placeStreamTip(pulse: ReaperStreamView, alpha: number, frontDistance: number, offset: number,
    start: THREE.Vector3, end: THREE.Vector3): boolean {
  const last = pulse.prevEnd, tip = pulse.end;
  if (!pulse.hit || pulse.continuous) {
    end.set(last.x + (tip.x - last.x) * alpha, last.y + (tip.y - last.y) * alpha,
      last.z + (tip.z - last.z) * alpha).multiplyScalar(KM);
    return pulse.hit;
  }
  // Do not interpolate across two different victims or from a previous miss.
  end.set(tip.x, tip.y, tip.z).multiplyScalar(KM);
  if (alpha >= 1) return true;
  const { x, y, z } = pulse.start;
  const dx = tip.x - x, dy = tip.y - y, dz = tip.z - z;
  const span = (Math.sqrt(dx*dx + dy*dy + dz*dz) + pulse.offset) * KM - offset;
  const flown = Math.max(0, frontDistance - offset);
  if (flown + 1e-6 >= span) return true;
  end.lerp(start, 1 - flown / span);
  return false;
}

// One instanced strip and two end caps. Only the simulation can declare a
// contact. A free leading edge gets a rounded nose, never an impact flare.
const vertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 originRadius;
attribute vec4 tipFlags;
attribute vec3 timing;
attribute vec3 travel;
varying vec3 local;
varying vec4 packet;
varying vec4 flow;
varying float fieldContact;
void main() {
  vec3 a = (viewMatrix * vec4(originRadius.xyz, 1.)).xyz;
  vec3 b = (viewMatrix * vec4(tipFlags.xyz, 1.)).xyz;
  float style = position.z;
  float radius = originRadius.w;
  local = position;
  fieldContact = travel.z;
  packet = vec4(length(b-a), tipFlags.w, radius, timing.z);
  // Interpolation gives every slice its own time of emission. The offset
  // keeps both pressure and range fade continuous as the tail leaves.
  float x = style < .5 ? position.x : step(1.5, style);
  float d = travel.x + x * packet.x;
  flow = vec4(d, timing.x, timing.x - d * timing.y, d * travel.y);

  // Project the axis once, including when a lies behind the camera. End
  // caps use the same basis as the ribbon so the spray can trail backwards.
  vec2 axis = b.xy * -a.z - a.xy * -b.z;
  float span = length(axis);
  vec2 along = span > .00001 ? axis / span : vec2(1.,0.);
  vec2 transverse = vec2(-along.y,along.x);
  vec3 eye = mix(a,b,x);
  float screen = max(.001,-eye.z) / projectionMatrix[1][1];
  float size = max(radius, screen * .0062);
  // A gathering lens occupies just the origin quad. Depth testing still
  // lets the cowl and the limbs hide it. No shaft, tip or contact exists.
  if (tipFlags.w > 3.5) {
    size = style == 1. ? min(radius, screen * .42) : 0.;
    eye.xy += position.xy * size;
  } else if (style < .5) {
    eye.xy += transverse * position.y * size * 2.25;
  } else {
    if (tipFlags.w < 0. || (style < 1.5 && tipFlags.w < 1.5)) size = 0.;
    eye.xy += (along * position.x + transverse * position.y) * min(size * 2.65, screen * .47);
  }
  gl_Position = projectionMatrix * vec4(eye,1.);
  #include <logdepthbuf_vertex>
}`;

const fragment = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float strength;
varying vec3 local;
varying vec4 packet;
varying vec4 flow;
varying float fieldContact;

// Smooth one-dimensional noise along the flow. No sampled textures or
// per-particle draw calls, even for the flecks shed by a cooling stream.
float grain(float n) {
  float p = fract(n * .1031);
  p *= p + 33.33;
  return fract(p * (p + p));
}
float noiseAt(float n) {
  float cell = floor(n);
  return mix(grain(cell),grain(cell+1.),smoothstep(0.,1.,fract(n)));
}
void main() {
  #include <logdepthbuf_fragment>
  float struck = mod(floor(packet.y+.5),2.);
  float range = 1. - smoothstep(1.,${STREAM_FADE_RANGE.toFixed(3)},flow.w) * (1.-struck);
  float age = clamp(flow.z,0.,packet.w);
  float u = age / packet.w;
  // Same pressure curve as streamPressure, evaluated at emission time,
  // not at the current clock of the emitter or of the struck vessel.
  float beat = .5 + .5 * cos((age - ${STREAM_PEAK}) * ${2 * Math.PI / STREAM_PERIOD});
  float fall = min(1.,(1. - u) * 5.);
  float pressure = (.36 + .64 * beat * beat * beat) * (1. - .52 * u) * fall;
  float seconds = flow.y;
  vec3 light;
  float opacity = 0.;
  if (packet.y < 0.) {
    // Residual heat after abrupt loss of contact. Neither end carries
    // a flash. The white centre dies first, leaving a cooling red line.
    float x = local.x, t = flow.y;
    float along = smoothstep(t*.48-.10,t*.48+.18,x) * (1.-smoothstep(.89,1.,x));
    float axis = abs(local.y);
    float heat = (1.-smoothstep(0.,1.,t))*along;
    float radius = max(.084, fwidth(local.y));
    light = vec3(.84,.026,.018)*exp2(-5.5*axis)
      + vec3(1.58,.65,.31)*(1.-smoothstep(.025,radius,axis))*(1.-smoothstep(.0,.46,t));
    light *= heat;
  } else if (packet.y > 3.5) {
    // A dark ruby well, a pin of light about a quarter into the gather,
    // then white light beneath the red mantle. No oscillating fireball.
    float q = flow.y;
    float r = length(local.xy) / (.39 + .61*q);
    float lens = smoothstep(.16,.42,q);
    float pin = r / (.033 + .142*q);
    float haze = (1.-smoothstep(.28,1.,r)) * exp2(-4.7*r);
    float iris = abs(r - (.22 + .028*cos(atan(local.y,local.x+.0001)*6.)));
    float rim = 1.-smoothstep(.002,.041,iris);
    light = vec3(1.95,.018,.051) * (haze + .13*rim*(1.-q)) * q
          + vec3(2.7,1.99,1.74) * lens * exp2(-1.6*pin*pin);
    #ifdef ECLIPSE_STREAM
      // Broken filaments collapse towards the centre during the gather.
      // Reuse the lens quad. Keep the lens controlled under reduced flash.
      float phase = atan(local.y,local.x+.0001);
      float corona = r - (.56 - .21*q + .043*sin(phase*7.+q*15.) + .02*sin(phase*17.-q*6.));
      float knots = smoothstep(.06,.89,cos(phase*4.-q*12.));
      float hair = 1.-smoothstep(.004,.018+min(.04,fwidth(r)),abs(corona));
      float scatter = (1.-smoothstep(.12,.95,r)) * q;
      light += vec3(1.18,.037,.051) * (hair*knots*lens + .19*scatter);
    #endif
  } else if (local.z < .5) {
    // The white spine stays continuous between pressure crests. Heat
    // peels back to carmine over the final ~0.16 s of local emission.
    // A rolling skin of entrained metal over quicker pressure fronts.
    // Sample in muzzle distance even after separation. A band's speed
    // in the image stays low enough for the eye to track its shape.
    float t = flow.x / max(.08,packet.z) - seconds * 8.25;
    float crest = .5+.5*cos(22.*age - 1.35*noiseAt(.17*t));
    float pixel = min(1.,fwidth(local.y)*2.25);
    float distant = smoothstep(.13,.59,max(pixel, fwidth(t)*.43));
    float eddy = noiseAt(.34*t);
    float ridge = noiseAt(1.06*t - .68*seconds + eddy);
    float grainy = mix(noiseAt(2.54*t + eddy),.54,distant);
    float opening = 1. - smoothstep(.04,.28,age);
    float white = smoothstep(.03,.205,packet.w-age);
    float energy = (.80 + .25*pressure + .19*opening) * (1.-.13*u);
    float y = local.y*2.25 - (.080*(eddy-.5)+.035*(ridge-.5)) * (1.-.81*distant);
    float width = (.142 + .053*ridge + .099*pressure) * (.85+.27*eddy);
    float extent = max(width, .78*pixel);
    float fill = width/extent;
    float r = abs(y) / extent;
    float body = (1.-smoothstep(.60,1.18,r)) * fill;
    float vein = abs(y/extent + .64*(ridge-.5)*(1.-distant));
    float spine = (1.-smoothstep(.07,.60+.26*pressure,vein)) * (.64 + .39*grainy);
    float current = 1.-smoothstep(.025,.12+.44*pixel,abs(vein-.67+.48*(eddy-.5)));
    float hot = max(spine,.27*current) * white * (.53 + .44*pressure + .17*crest);
    float joint = smoothstep(0.,.83,local.x * packet.x / max(.08,packet.z));
    float aura = exp2(-4.55*abs(y)) * (1.-smoothstep(.71,2.22,abs(y)));
    vec3 fringe = vec3(.36,.003,.009) * aura * (.7+.43*energy);
    vec3 mantle = vec3(1.47,.022,.023) + vec3(2.74,1.49,.89) * hot*hot;
    // The leading edge softens into the end cap instead of a square
    // cross section ending in empty space. A held contact keeps its core.
    float gap = (1.-local.x)*packet.x / max(.08,packet.z);
    float rounded = smoothstep(0.,.34 + 1.5*abs(y),gap);
    float axial = mix(.60,1.,joint) * mix(rounded,1.,struck);
    light = (body*mantle*energy + fringe*rounded) * axial;
    opacity = body*.87*joint*axial;
    // Two slivers of hot material peel from opposite sides. A continuous
    // offset avoids teleporting a particle across the spine on a sign flip.
    vec2 peel = abs(vec2(y,-y) - width - vec2(.142*ridge+.073*eddy,.196*(1.-eddy)+.07*grainy));
    vec2 filament = (1.-smoothstep(vec2(.003),vec2(.029+.16*pixel),peel))
                  * smoothstep(vec2(.55,.58),vec2(.88),vec2(grainy,1.-ridge));
    light += vec3(.43,.025,.009) * (filament.x + filament.y) * (1.-distant)*white*axial;
    #ifdef ECLIPSE_STREAM
      // A pale, incandescent centre at peak pressure reads through the
      // red mantle. Let the hot core die ahead of the displaced material.
      float whiteLine = (1.-smoothstep(.08,.53+.2*pixel,r))*white*energy;
      light += (vec3(.99,.73,.51)*whiteLine*fill*(.34+.66*pressure)
                + vec3(.18,.018,.021)*aura*rounded*white)*axial;
      float strand = abs(y - (.25 + .069*eddy) * sin(1.32*t + ridge));
      float drops = (1.-smoothstep(.006,.061,strand)) * smoothstep(.54,.94,grainy);
      light += vec3(1.03,.127,.018) * drops * white * axial * (1.-distant);
    #endif
  } else {
    float r = length(local.xy);
    float glow = exp2(-8.*r) * (1. - smoothstep(.46,.98,r));
    if (local.z < 1.5) {
      float flash = 1.-smoothstep(.006,.10,age);
      float ring = 1.-smoothstep(.018,.066,abs(r-.23-.61*(1.-flash)));
      light = vec3(2.2,.027,.059) * glow * (.69 + .55*pressure + flash)
            + vec3(3.4,2.38,2.01) * exp2(-105.*r*r) * (.65+.65*pressure)
            + vec3(1.,.079,.031) * ring * flash;
    } else if (struck < .5) {
      // A blunt front pushed up against the authoritative leading edge.
      float fold = noiseAt(9.*local.x - seconds*3.);
      vec2 nose = vec2((local.x + .09)*.57,local.y+.013*(fold-.5));
      float edge = length(nose);
      float mass = (1.-smoothstep(.043,.095+.013*fold,edge))*smoothstep(0.,.058,-local.x);
      light = vec3(1.85,.36,.18) * mass * (.48 + .52*pressure)
            + vec3(.21,.002,.006)*glow;
      opacity = mass*.82;
    } else if (fieldContact > .5) {
      // A held strike scatters blue-white light against the field.
      // Reserve the incandescent trailing spray for exposed plating.
      vec2 sheet = vec2(local.x*2.6,local.y);
      float focus = exp2(-95.*dot(sheet,sheet));
      float scatter = exp2(-7.*abs(sheet.x) - 6.*abs(sheet.y)) * (1.-smoothstep(.4,.95,r));
      // Two narrow lips of displaced light run across the contact patch.
      // Keep this legible when the shared field mesh is showing another hit.
      float arc = abs(sheet.x + .51*sheet.y*sheet.y);
      float lip = (1.-smoothstep(.015,.085,arc)) * (1.-smoothstep(.12,.58,abs(sheet.y)));
      light = (vec3(.08,.29,.64)*scatter + vec3(1.06,1.51,2.1)*focus
             + vec3(.25,.86,1.4)*lip) * (.37+.37*pressure);
    } else {
      // Oblique ejecta spray back along the incoming stream on contact.
      // Break the rigid star shape into short, uneven cooling droplets.
      float ray = atan(local.y, local.x + .00001) * 4.3;
      ray += .12 * sin(2.7*seconds + floor(ray)*8.);
      float seed = grain(floor(ray));
      float spray = abs(fract(ray) - .23 - .54*seed);
      float flight = fract((1.67 + seed * 1.05)*seconds + seed);
      float streak = (1.-smoothstep(.019,.076,spray)) * (1.-smoothstep(.12,.85,r))
                   * (1.-smoothstep(.016,.17,abs(flight*.84-r)))
                   * (1.-smoothstep(-.35,.27,local.x));
      light = vec3(1.27,.084,.029)*glow + vec3(2.63,1.58,.95)*exp2(-107.*r*r) + mix(vec3(2.26,1.27,.61),vec3(1.57,.19,.025),flight)*streak;
      light *= .72 + .78*pressure;
      #ifdef ECLIPSE_STREAM
        float theta = atan(local.y,local.x + .00001);
        float jet = theta * 17. + sin(theta * 12. + seconds * 1.7);
        float ejecta = smoothstep(.91,1.,cos(jet)) * (1. - smoothstep(.09,.9,r));
        light += vec3(1.35,.26,.062) * ejecta * smoothstep(.49,.96,sin(r*24.-seconds*19.+2.*theta)) * struck;
      #endif
    }
  }
  float fade = packet.y > 3.5 ? 1. : range * smoothstep(0.,.16,packet.w-age);
  gl_FragColor = vec4(light * strength * fade,opacity * fade);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class MoltenStreams {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    defines: eclipseEnabled() ? { ECLIPSE_STREAM: '' } : {},
    uniforms: { strength: { value: 1 } },
    vertexShader: vertex, fragmentShader: fragment,
    // Premultiplied emission lets the metal occlude a bright background
    // while its incandescent fringe can still add light over empty space.
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
    transparent: true, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);
  private origins!: THREE.InstancedBufferAttribute;
  private tips!: THREE.InstancedBufferAttribute;
  private timing!: THREE.InstancedBufferAttribute;
  private travel!: THREE.InstancedBufferAttribute;
  private count = 0;
  private time = 0;
  constructor() {
    const p: number[] = [], indices: number[] = [];
    for (let j = 0; j < 3; j++) {
      const k = p.length / 3, left = j === 0 ? 0 : -1;
      p.push(left,-1,j, 1,-1,j, 1,1,j, left,1,j);
      indices.push(k,k+1,k+2, k,k+2,k+3);
    }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
    this.geometry.setIndex(indices);
    this.mesh.name = 'molten-streams';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    this.resize(32);
  }
  private resize(capacity: number): void {
    const buffer = (size: number) => new THREE.InstancedBufferAttribute(new Float32Array(capacity * size),size)
      .setUsage(THREE.DynamicDrawUsage);
    this.geometry.dispose();
    this.geometry.setAttribute('originRadius', this.origins = buffer(4));
    this.geometry.setAttribute('tipFlags', this.tips = buffer(4));
    this.geometry.setAttribute('timing', this.timing = buffer(3));
    this.geometry.setAttribute('travel', this.travel = buffer(3));
  }
  begin(max: number, time: number, reduced = false): void {
    if (max > this.origins.count) this.resize(THREE.MathUtils.ceilPowerOfTwo(max));
    this.count = 0;
    this.time = time;
    this.material.uniforms.strength.value = reduced ? .47 : .94;
  }
  /** Pre-discharge light uses an otherwise degenerate stream instance.
   * Its flag is outside the four live/detached, hit/miss combinations. */
  gather(at: THREE.Vector3, hullLength: number, charge: number): void {
    if (!(charge > .02 && hullLength > 0)) return;
    this.origins.setXYZW(this.count, at.x, at.y, at.z, hullLength*.135);
    this.timing.setXYZ(this.count, Math.min(1,charge), 0, 1);
    this.travel.setXYZ(this.count, 0, 0, 0);
    this.tips.setXYZW(this.count++, at.x, at.y, at.z, 4);
  }
  /** No emitter or impact cap, no tracking and no damage. */
  cool(start: THREE.Vector3, end: THREE.Vector3, width: number, age: number): void {
    this.origins.setXYZW(this.count, start.x, start.y, start.z, width);
    this.timing.setXYZ(this.count, age, 0, 2);
    this.travel.setXYZ(this.count, 0, 0, 0);
    this.tips.setXYZW(this.count++, end.x, end.y, end.z, -1);
  }
  /** Distances (including detached offset from the original emitter) are
   * render units. The shot clock advances in simulated seconds. */
  add(start: THREE.Vector3, end: THREE.Vector3, width: number, detached: boolean, hit: boolean,
      ageSeconds = this.time % 2.8, speed = 1040, duration = 2.8, range = 0, offset = 0, held = false): void {
    if (start.distanceToSquared(end) < 1e-8) return;
    this.origins.setXYZW(this.count, start.x, start.y, start.z, width);
    this.timing.setXYZ(this.count, ageSeconds, 1 / Math.max(.001,speed), Math.max(.001,duration));
    this.travel.setXYZ(this.count, offset, range > 0 ? 1 / range : 0, Number(hit && held));
    this.tips.setXYZW(this.count++, end.x, end.y, end.z, (detached ? 0 : 2) + Number(hit));
  }
  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const attribute of [this.origins, this.tips, this.timing, this.travel]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,this.count * attribute.itemSize);
      attribute.needsUpdate = true;
    }
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
