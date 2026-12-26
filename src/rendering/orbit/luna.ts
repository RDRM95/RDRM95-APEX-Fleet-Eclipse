import * as T from 'three';
import { Rng } from '@/core/rng';
import { LUNA_ALTITUDE_KM, LUNA_RADIUS_KM } from '@/simulation/surface';
import { sceneDefines, SCENE_COLOUR_GLSL } from '../sceneColour';
import type { OrbitQuality } from './vista';

/**
 * The Moon under a battle, at its true size and distance (ten render units to
 * the kilometre, like the hulls). The globe carries the charted maria; a patch
 * of real relief lies on it where the guns stand. One shader draws both, with
 * craters at every scale down to a few hundred metres, each scale fading out
 * before it is finer than a pixel.
 */
const UNITS = 10;
export const LUNA_RADIUS = LUNA_RADIUS_KM * UNITS;
export const LUNA_CENTRE = new T.Vector3(0, -(LUNA_RADIUS_KM + LUNA_ALTITUDE_KM) * UNITS, 0);
/** The globe lies this far under the true surface, out of the way of the relief patch. */
const RECESS = 46;
const PATCH = 3200;

interface Crater { x: number; z: number; r: number; depth: number }
let craters: Crater[] | undefined;
function impacts(): Crater[] {
  if (craters) return craters;
  const rng = new Rng('luna-relief');
  craters = [];
  for (let i = 0; i < 190; i++) {
    const angle = rng.range(0, 2 * Math.PI), out = PATCH * .9 * Math.sqrt(rng.next());
    const r = 16 + 190 * rng.next() ** 4;
    const x = Math.cos(angle) * out, z = Math.sin(angle) * out;
    // The gun belt is graded ground: nothing large enough to swallow a battery.
    if (Math.abs(x) < 1020 + r && Math.abs(z) < 520 + r && r > 24) continue;
    craters.push({ x, z, r, depth: Math.min(34, r * .27) });
  }
  return craters;
}

/** Height of the modelled ground over the mean surface, in render units. */
export function lunarHeight(x: number, z: number): number {
  let h = 0;
  for (const c of impacts()) {
    const dx = x - c.x, dz = z - c.z, d2 = (dx * dx + dz * dz) / (c.r * c.r);
    if (d2 > 3.6) continue;
    const d = Math.sqrt(d2);
    // A bowl with a flat floor, a raised lip and an apron of what was thrown out.
    if (d < 1) h += c.depth * (Math.max(-.72, 1.28 * d2 - 1) );
    else h += c.depth * .28 * Math.exp(-(d - 1) * 4.2) * (1 - T.MathUtils.smoothstep(d, 1.5, 1.9));
  }
  return h;
}

function patchGeometry(quality: OrbitQuality): T.BufferGeometry {
  const rings = { low: 60, medium: 90, high: 130, ultra: 190 }[quality], sectors = rings * 2;
  const position: number[] = [], normal: number[] = [], index: number[] = [];
  const n = new T.Vector3(), e = 4;
  for (let i = 0; i <= rings; i++) {
    const r = PATCH * (.35 * i / rings + .65 * (i / rings) ** 2);
    const skirt = RECESS * T.MathUtils.smoothstep(r, PATCH * .72, PATCH * .99);
    for (let k = 0; k <= sectors; k++) {
      const a = k / sectors * 2 * Math.PI, x = Math.cos(a) * r, z = Math.sin(a) * r;
      const base = Math.sqrt(LUNA_RADIUS * LUNA_RADIUS - r * r), h = lunarHeight(x, z);
      position.push(x, base + h - skirt - (i === rings ? 12 : 0), z);
      // Relief only. The skirt is a joint, and must not be lit as a slope.
      n.set(x / base - (lunarHeight(x + e, z) - lunarHeight(x - e, z)) / (2 * e), 1,
        z / base - (lunarHeight(x, z + e) - lunarHeight(x, z - e)) / (2 * e)).normalize();
      normal.push(n.x, n.y, n.z);
    }
  }
  for (let i = 0; i < rings; i++) for (let k = 0; k < sectors; k++) {
    const a = i * (sectors + 1) + k, b = a + sectors + 1;
    index.push(a, a + 1, b, b, a + 1, b + 1);
  }
  const g = new T.BufferGeometry();
  g.setAttribute('position', new T.Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new T.Float32BufferAttribute(normal, 3));
  g.setIndex(index);
  return g;
}

export function makeLuna(quality: OrbitQuality, hdr: boolean, sun: T.Vector3, home: T.Mesh): { globe: T.Mesh; patch: T.Mesh } {
  const shared = (home.material as T.ShaderMaterial).uniforms;
  const material = new T.ShaderMaterial({
    defines: { ...sceneDefines(hdr), ...(quality === 'low' ? { LITE: '' } : {}) },
    // Chart, field and orientation belong to the vista: they arrive when it loads them.
    uniforms: { sun: { value: sun }, field: shared.noiseMap, moonMap: shared.moonMap, mapped: shared.mapped,
      lunar: shared.lunar, earth: shared.moon },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 outward, relief, incident;
      void main(){
        outward = position/${LUNA_RADIUS.toFixed(1)};
        relief = normal;
        incident = (modelMatrix*vec4(position,1.)).xyz-cameraPosition;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${SCENE_COLOUR_GLSL}
      varying vec3 outward, relief, incident;
      uniform sampler2D field, moonMap;
      uniform bool mapped;
      uniform mat3 lunar;
      uniform vec3 sun, earth;

      // One scale of impacts: slope of the ground (xy) and freshness (z).
      vec3 impacts(vec2 p, float width) {
        float seen = 1.-smoothstep(.05,.24,width);
        if (seen<=0.) return vec3(0.);
        vec3 sum = vec3(0.);
        vec4 birth = textureLod(field,(floor(p)+.5)/512.,0.);
        float phase = fract(birth.a*37.+birth.r*11.);
        float radius = .07+.30*phase*phase*phase;
        vec2 q = (fract(p)-.5+(.44-radius)*2.*(fract(phase*vec2(213.,87.))-.5)*.9)/radius;
        float d = length(q);
        float age = .25+.75*smoothstep(.25,.9,fract(phase*73.));
        float wall = smoothstep(.22,.7,d)*(1.-smoothstep(.86,1.02,d));
        float apron = smoothstep(.95,1.06,d)*(1.-smoothstep(1.06,1.7,d));
        sum.xy = q/max(d,.001)*(.62*wall-.27*apron)*age;
        sum.z = age*age*(apron*.5+.25*(1.-smoothstep(.8,1.,d)));
        return sum*seen;
      }

      void main(){
        #include <logdepthbuf_fragment>
        vec3 up = normalize(outward);
        vec3 v = normalize(incident);
        // Stereographic about the battle: craters stay round all the way to the horizon.
        vec2 km = up.xz/(1.+max(-.6,up.y))*${(2 * LUNA_RADIUS_KM).toFixed(1)};
        float px = length(fwidth(km))*.7;
        vec3 rough = texture2D(field,km*.0031).rgb-.5;
        vec3 broad = texture2D(field,km*.00043).rgb;
        vec2 warp = km+3.*rough.rg;
        const mat2 turn = mat2(.819,.574,-.574,.819);
        vec3 pits = impacts(warp/71.,px/71.);
        pits += .85*impacts(turn*warp/27.+9.3,px/27.)*vec3(1.,1.,.8);
        vec3 near = impacts(warp/9.1+31.7,px/9.1);
        near += .8*impacts(turn*warp/3.3+4.1,px/3.3);
        #ifndef LITE
        near += .7*impacts(warp/1.13+17.,px/1.13);
        near += .5*impacts(turn*warp/.41+3.,px/.41);
        #endif
        vec2 slope = pits.xy+.8*near.xy;
        // Undulating ground between the impacts.
        vec3 swell = texture2D(field,km*.017).rgb-.5;
        slope += .20*swell.rg+.16*rough.gb;
        vec3 grit = texture2D(field,km*.31).rgb-.5;
        float close = 1.-smoothstep(.3,2.4,px);
        slope += close*.16*grit.rg;
        // Turn the ground's own axes onto the sphere.
        vec3 east = normalize(vec3(up.y,-up.x,0.)), south = cross(east,up);
        vec3 n = normalize(normalize(relief)-east*slope.x-south*slope.y);
        float mu0 = max(0.,dot(n,sun)), mu = max(0.,-dot(n,v));
        // Ground beyond the terminator stays dark whatever its slope.
        mu0 *= smoothstep(-.002,.022,dot(up,sun));
        float lit = mu0*.95+.42*mu0/max(.05,mu0+mu);
        vec3 albedo = mix(vec3(.30,.31,.33),vec3(.56,.55,.535),smoothstep(.36,.66,broad.g*.6+broad.b*.4));
        if (mapped) {
          vec3 a = lunar*up;
          vec2 uv = vec2(atan(a.x,a.z)/6.2831853+.5,asin(clamp(a.y,-1.,1.))/3.1415927+.5);
          vec3 chart = textureLod(moonMap,uv,clamp(log2(px/5.3),0.,8.)).rgb;
          albedo = mix(albedo,clamp(chart*1.35-.16,.16,.8),.62);
        }
        albedo *= 1.+.34*(pits.z+.7*near.z)+.20*rough.b+close*.18*grit.b;
        float shine = .05*max(0.,dot(n,earth));
        vec3 col = vec3(.004,.006,.010)+albedo*(lit*vec3(1.05,1.02,.97)+shine*vec3(.62,.8,1.)+.012);
        gl_FragColor = blendedOut(col,1.);
      }`,
  });
  const rings = { low: 72, medium: 96, high: 144, ultra: 220 }[quality];
  const globe = new T.Mesh(new T.SphereGeometry(LUNA_RADIUS - RECESS, rings * 2, rings), material);
  globe.name = 'Luna';
  const patch = new T.Mesh(patchGeometry(quality), material);
  patch.name = 'Lunar relief';
  for (const mesh of [globe, patch]) mesh.position.copy(LUNA_CENTRE);
  return { globe, patch };
}
