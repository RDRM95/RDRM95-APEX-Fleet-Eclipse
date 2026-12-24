import type { Vector3 } from 'three';

/** Seconds on the presentation clock. All ships emerge on their simulation
 * tick. The second, brighter compression travels from flagship to outriders. */
export const REFUSE_WAKE_SECONDS = 1.65;

interface Lane {
  origin: Vector3;
  axis: Vector3;
  start: number;
  phase: number;
}

/** The arrival batches already carry a variable phase per lane. For Refuse
 * entries its sign distinguishes Reaper fields, while distance perpendicular
 * to the course determines the delay. Use a little depth for columns too.
 * Calculate once at entry so a turn or a dropped frame can't swing the wake. */
export function rankExit(front: Lane, lanes: Lane[], reaper: boolean) {
  const sign = reaper ? -1 : 1;
  front.phase = sign;
  let far = 0;
  for (const lane of lanes) {
    const x = lane.origin.x - front.origin.x;
    const y = lane.origin.y - front.origin.y;
    const z = lane.origin.z - front.origin.z;
    const depth = x * front.axis.x + y * front.axis.y + z * front.axis.z;
    lane.phase = Math.sqrt(Math.max(0, x*x + y*y + z*z - .84 * depth*depth));
    far = Math.max(far, lane.phase);
    lane.start = front.start;
  }
  for (let i = 0; i < lanes.length; i++) {
    const ripple = far ? lanes[i].phase / far : 0;
    const jitter = (i * .61803398875) % 1;
    lanes[i].phase = sign * (1 + .90*ripple + .10*jitter);
  }
}

// Both paths use the regular two instanced batches. One broad, open bow
// peels off the flagship while each escort sheds a straight tail and a
// flash at the actual exit point. No camera overlays or full-frame passes.
export const REFUSE_VERTEX = /* glsl */ `
#ifdef REFUSE_EXITS
  vec4 exitEye(vec4 eye, vec3 direction, float size, float reach, float scale) {
    float x = position.x, y = position.y;
    float t = max(0., vAge - .26*vSeed);
    float alien = step(2.5, vDrive);
    vec3 across = cross(direction, eye.xyz);
    across = dot(across,across) > 1.e-8 ? normalize(across) : vec3(1.,0.,0.);
    if (position.z < .5) {
      // Collapse the far end first. Let the near end break free from
      // the stern as the ship accelerates away from its arrival point.
      float collapse = smoothstep(.08, 1.32, t);
      float along = mix(.045*collapse, 1. - .83*collapse, x);
      float width = clamp(size*(.32+.14*alien), scale*.011, scale*.092);
      eye.xyz -= direction * (reach * along);
      eye.xyz += across * y * width * (1.-.69*x);
    } else if (position.z < 1.5) {
      float radius = clamp(size*1.26, scale*.034, scale*.16);
      // A momentary diffraction spike, brightest immediately after exit.
      eye.xy += vec2((2.*x-1.)*2.65, y) * radius;
    } else {
      // Curve the two arms back into the wake. The Reapers' field
      // recoils into uneven barbs instead of a smooth feathered rim.
      float u = x*2.-1.;
      float arc = u*u;
      float flare = 1.-exp(-4.3*t);
      float span = clamp(size, scale*.026, scale*.18);
      float tear = .020*sin(8.*u+6.*t) + alien * (.027*sin(u*27.-t*7.) + .015*sin(u*61.+t*9.));
      float sweep = min(reach, span*(.55+2.5*flare)) * (.12+.72*arc+.11*u+tear+.086*y);
      eye.xyz += across * span * u * (.22+.87*flare+.24*alien);
      eye.xyz -= direction * sweep;
      eye.xyz += cross(direction,across) * span * (.24*u+.074*arc + tear + .034*y);
    }
    return eye;
  }
#endif
`;

export const REFUSE_FRAGMENT = /* glsl */ `
#ifdef REFUSE_EXITS
  vec4 exitLight() {
    float x = vShape.x, y = vShape.y, age = vAge;
    float alien = step(2.5, vDrive);
    float t = age - .26*vSeed;
    float pulse = gauss(t-.095,70.);
    float seed = vSeed*31.;
    float energy = (1.-smoothstep(.62,1.37,t)) * smoothstep(-.018,.036,age);
    vec3 white = mix(vec3(.74,.94,1.),vec3(1.,.77,.53),alien);
    vec3 rgb;
    if (vShape.z < .5) {
      // A white moving knot runs down the ionised channel. Forked
      // filaments settle at different rates above and below the core.
      float ripple = sin(16.*x+seed+5.*age);
      float erosion = smoothstep(.12,1.05,t);
      float d = y + (.025+.061*alien) * ripple + .055*erosion*sin(23.*x+seed);
      float footprint = min(.24,.43*fwidth(y));
      float spine = .079 + footprint;
      float core = gauss(d/spine,1.) * (.079/spine);
      float split = .28 + .17*x + .074*ripple + alien*.055*sin(42.*x-7.*age);
      float w = .080+footprint;
      float edges = gauss((abs(d)-split)/w,1.) * (.08/w);
      float crest = gauss(x - .89 + 4.2*t, 56.);
      float thread = .61 + .39*sin(seed+24.*x-9.*age+4.*d);
      float veil = gauss(y,5.) * (.31+.23*pulse);
      rgb = vCore*veil + white*core*(.72+.66*pulse+1.5*crest) +
            vEdge*edges*(.31+.42*crest+.12*alien) * thread;
      rgb *= (1.-x*x) * (.70+.30*pulse) * (1.-.50*erosion);
      rgb *= smoothstep(-.065*(1.-erosion), .026+.16*erosion, x);
    } else if (vShape.z < 1.5) {
      vec2 uv = vec2((x*2.-1.)*2.65,y);
      float r2 = dot(uv,uv);
      float spark = exp(-r2*175.) + .62*exp(-r2*41.);
      float w = .031+min(.18,.46*fwidth(y));
      float line = gauss(y/w, 1.) * (.031/w) * exp(-abs(uv.x)*1.56);
      float aura = exp(-r2*7.5);
      float speed = mix(6.6,3.6,alien);
      // Immediate puncture for every hull, then the staggered flash.
      rgb = white*spark*(.75*exp(-speed*age)+1.22*pulse) +
            vCore*(line*(.75+pulse)+.54*aura) * (exp(-speed*age)+.75*pulse);
    } else {
      float arm = abs(2.*x-1.);
      float w = .19 + min(.62,.36*fwidth(y));
      float feather = gauss(y/w,1.)*(.19/w)+.29*gauss(y,2.5);
      float knot = gauss(arm-1.15*t,41.);
      rgb = mix(vEdge, white, .47*knot) * feather * (.46+.53*knot) * smoothstep(.04,.43,arm) *
            (1.-smoothstep(.08,.88,t)) * (1.-arm*arm);
    }
    return additiveOut(rgb, energy * uFlash);
  }
#endif
`;
