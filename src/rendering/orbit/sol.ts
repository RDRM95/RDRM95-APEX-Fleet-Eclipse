import * as T from 'three';
import { SCENE_COLOUR_GLSL, sceneDefines } from '../sceneColour';

// Measured in equatorial radii. The same density curve cuts the Cassini
// Division through both the visible rings and their shadow on the cloud deck.
const density = /* glsl */ `
float ringDensity(float r) {
  float c = .23*smoothstep(1.24,1.45,r);
  float b = .69*smoothstep(1.51,1.55,r);
  float a = .60*smoothstep(2.014,2.035,r)*(1.-.77*exp(-1700.*abs(r-2.215)));
  return ((c+b)*(1.-smoothstep(1.934,1.95,r))+a)*(1.-smoothstep(2.26,2.28,r));
}`;
const axis = new T.Vector3(.13,1,.34).normalize();
export const solSurface = /* glsl */ `
#if defined(SOL_SYSTEM) && defined(ORBIT_GLOBE)
${density}
vec3 solSurface(vec3 n, vec3 v){
  vec3 up = normalize(vec3(.13,1.,.34));
  vec3 east = normalize(cross(up,vec3(0.,0.,1.)));
  vec3 a = vec3(dot(n,east),dot(n,up),dot(n,cross(east,up)));
  vec2 uv = chartUV(a,spin);
  vec4 f = atlas(noiseMap,uv,vec2(3.,2.),1.)-.5;
  vec4 g = atlas(noiseMap,uv,vec2(13.,7.),1.)-.5;
  float limb = pow(max(0.,1.+dot(n,v)),3.);
  float day = sqrt(max(0.,dot(n,sun)));
  vec3 base;
  if(region==17 || region==20){
    float dust = smoothstep(-.18,.21,f.x+.4*g.r+.14*f.b);
    if(region==17) {
      base = mix(vec3(.31,.151,.103),vec3(.93,.59,.38),dust);
      float chasm = abs(a.y+.18+.062*sin(uv.x*34.)+.05*g.b);
      base *= 1.-.42*exp(-80.*chasm-150.*pow(max(0.,abs(uv.x-.54)),2.));
      base = mix(base,vec3(.89,.84,.79),smoothstep(.948,.993,abs(a.y)+.05*f.y));
    } else {
      base = mix(vec3(.33,.32,.325),vec3(.74,.76,.81),dust);
      base = mix(base,vec3(.39,.214,.157),smoothstep(.69,.93,a.y+.2*f.x));
    }
    base *= 1.+.3*g.g+crater(uv*vec2(54.,27.),sun.xy)*(region==17?.4:1.6);
    return vec3(.009,.013,.022)+base*(.04+day)+air*limb*day*.35;
  }
  bool jove = region==18;
  // Latitudinal shear, then a local flow around the Great Red Spot.
  vec2 q = vec2(uv.x-.457,a.y+.365)*vec2(6.,1.6);
  float storm = jove ? exp(-18.*dot(q,q)) : 0.;
  float y = a.y + f.y*.033 + .016*g.x + storm*.42*q.x;
  float belt = y*(jove?34.:21.);
  float bands = sin(belt)+.41*sin(belt*2.67)+.19*sin(belt*8.+f.g*4.);
  float tone = clamp(.52+.33*bands+.22*f.z+.21*g.w,0.,1.);
  if(jove){
    base = mix(vec3(.49,.263,.163),vec3(.964,.888,.752),tone);
    float oval = length(q)+.026*g.y;
    base = mix(base,vec3(1.,.86,.67),1.-smoothstep(.124,.18,oval));
    base = mix(base,vec3(.84,.298,.152)+.22*g.y+.075*sin(125.*oval),1.-smoothstep(.097,.134,oval));
  } else {
    base = mix(vec3(.684,.521,.343),vec3(1.,.914,.715),tone);
    float t = -a.y/dot(up,sun);
    if(t>0.) day *= 1.-.92*ringDensity(length(n+sun*t));
  }
  base = mix(base,vec3(.422,.48,.55),.82*smoothstep(.70,1.,abs(y)));
  return base*(.057+day)+limb*air*(.14+.35*day);
}
#endif
`;

export function saturnRings(centre: T.Vector3, radius: number, sun: T.Vector3, hdr: boolean) {
  const material = new T.ShaderMaterial({
    defines: sceneDefines(hdr), transparent: true, depthWrite: false, side: T.DoubleSide,
    uniforms: { sun: {value: sun}, radius: {value: radius} },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      uniform float radius;
      varying vec3 offset;
      void main(){
        offset = mat3(modelMatrix)*position/radius;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${SCENE_COLOUR_GLSL}
      ${density}
      uniform vec3 sun;
      varying vec3 offset;
      void main(){
        #include <logdepthbuf_fragment>
        float r = length(offset);
        float opacity = ringDensity(r);
        float pixel = fwidth(r);
        float lines = sin(131.*r)*.056*(1.-smoothstep(.009,.024,pixel))
          + cos(371.*r)*.073*(1.-smoothstep(.004,.009,pixel))
          + sin(825.*r)*.114*(1.-smoothstep(.002,.005,pixel));
        float shade = smoothstep(.975,1.026,length(offset-sun*min(0.,dot(offset,sun))));
        vec3 ice = mix(vec3(.576,.505,.455),vec3(.91,.829,.713),opacity)+lines;
        gl_FragColor = blendedOut(ice*(.12+.81*shade),opacity*(.914+lines));
      }`,
  });
  const rings = new T.Mesh(new T.RingGeometry(radius*1.24,radius*2.28,192),material);
  rings.name = 'Saturn rings';
  rings.position.copy(centre);
  rings.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),axis);
  return rings;
}
