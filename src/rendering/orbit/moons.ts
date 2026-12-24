import * as T from 'three';
import { sceneDefines, SCENE_COLOUR_GLSL } from '../sceneColour';
import type { OrbitQuality } from './vista';

/** A finite horizon, with craters on the lit surface and a smaller contribution
 * from the parent world. Share the environment's existing field texture. */
function regolith(sun:T.Vector3, bounce:T.Vector3, field:T.Texture, hdr:boolean, phobos=false) {
  const defines = sceneDefines(hdr);
  if (phobos) defines.PHOBOS = '';
  return new T.ShaderMaterial({
    defines,
    uniforms: { sun:{value:sun}, bounce:{value:bounce}, field:{value:field} },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 outward, incident, reliefNormal;
      void main(){
        outward = normalize(position);
        reliefNormal = mat3(modelMatrix)*normal;
        incident = (modelMatrix*vec4(position,1.)).xyz-cameraPosition;
        gl_Position = projectionMatrix*modelViewMatrix*vec4(position,1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      ${SCENE_COLOUR_GLSL}
      varying vec3 outward, incident, reliefNormal;
      uniform sampler2D field;
      uniform vec3 sun, bounce;

      // Each cell is independently displaced. Expose ejecta, floor and
      // the sunward angle of the rim. Suppress subpixel rims at distance.
      float basin(vec2 p, vec2 key) {
        float px = min(.17,length(fwidth(p)));
        vec3 birth = textureLod(field,(floor(p)+.5)/512.,0.).abr;
        float phase = birth.r;
        float radius = .044+.235*phase*phase;
        vec2 q = (fract(p)-.5+.32*(fract(phase*vec2(213.,87.))-.5))/radius;
        float d = length(q);
        float slope = dot(q,key);
        float rim = 1.-smoothstep(.025,.18+px,abs(d-1.));
        float floorShade = 1.-smoothstep(.66,1.,d);
        float ejecta = 1.-smoothstep(1.,1.54,d);
        float age = .26+.74*smoothstep(.18,.81,fract(phase*73.));
        return age*(rim*(.21+.22*slope)-floorShade*(.14+.52*slope)+.045*ejecta);
      }

      void main() {
        #include <logdepthbuf_fragment>
        vec3 n=normalize(reliefNormal);
        vec3 v=normalize(incident);
        vec3 s=normalize(outward);
        #ifdef PHOBOS
        vec3 stickney=normalize(vec3(.85,.24,-.39));
        vec3 east=normalize(cross(stickney,vec3(0.,1.,0.)));
        vec3 north=normalize(cross(east,stickney));
        #else
        vec3 east=normalize(vec3(.79,.03,.46));
        vec3 north=normalize(cross(east,vec3(-.22,1.,.12)));
        #endif
        vec3 depth=cross(north,east);
        vec2 p=vec2(dot(s,east),dot(s,north));
        vec2 key=vec2(dot(sun,east),dot(sun,north));
        vec2 t=p+dot(s,depth)*vec2(.11,-.23);
        vec3 broad=texture2D(field,t*.89).rgb;
        vec3 rocks=texture2D(field,t*5.7+.07*broad.rg).rgb;
        vec3 detail=texture2D(field,t*26.8+.033*rocks.gb).rgb;
        mat2 rot=mat2(.8,.6,-.6,.8);
        vec2 warped=p+.006*(rocks.rg-.5)+.009*(broad.gb-.5);
        float direct=max(0.,dot(n,sun));
        float grazing=max(0.,dot(n,-v));
        float lit=sqrt(max(0.,.25*direct+.75*direct/max(.01,direct+grazing)));
        float light=.027+.134*max(0.,dot(n,bounce)) + lit;
        float h=.25+.37*broad.g+.27*broad.b+.21*rocks.r+.20*detail.b;
        float cut=basin(rot*warped*7.1,rot*key)+.83*basin(warped*20.8,key);
        cut+=.62*basin(rot*warped*73.,rot*key);
        vec3 colour;
        #ifdef PHOBOS
          // The Stickney grooves follow the length of the moon.
          float striae=abs(fract((s.y+.19*s.z+.091*broad.g+.018*rocks.z)*14.)-.5);
          float grooves=(1.-smoothstep(.015,.076,striae))*smoothstep(.43,.74,broad.x);
          float d=distance(s,stickney)+.033*(rocks.x-.5);
          h-=grooves*.21+.16*(1.-smoothstep(.21,.49,d));
          h+=.12*exp(-55.*abs(d-.41)) + .27*(detail.b-.5) + .23*(broad.r-.5);
          colour=mix(vec3(.41,.34,.303),vec3(.745,.714,.671),broad.r);
        #else
          // Old dark basalt fields and younger fractures crossing them.
          float rift=abs(broad.r-.48+.089*sin(t.x*16.)+.045*(rocks.b-.5));
          float scars=exp(-85.*rift);
          h+=.9*basin(warped*2.23,key)-.23*scars;
          colour=mix(vec3(.206,.235,.285),vec3(.611,.671,.736),smoothstep(.21,.76,.56*broad.b+.28*rocks.g+.16*detail.z));
        #endif
        vec3 col=vec3(.008,.013,.024)+colour*light*max(.064,h*(1.+cut));
        col+=vec3(.122,.046,.015)*(1.-lit)*max(0.,dot(n,bounce));
        gl_FragColor=blendedOut(col,1.);
      }`,
  });
}

export function makeMenae(quality:OrbitQuality,hdr:boolean,sun:T.Vector3,home:T.Mesh) {
  const position=new T.Vector3(3500,-14900,-3200);
  const bounce=home.position.clone().sub(position).normalize();
  const field=(home.material as T.ShaderMaterial).uniforms.noiseMap.value;
  const rings=quality==='ultra'?128:quality==='low'?48:72;
  const moon=new T.Mesh(new T.SphereGeometry(12200,rings*2,rings),regolith(sun,bounce,field,hdr));
  moon.position.copy(position);
  moon.name='Menae';
  return moon;
}

export function makePhobos(quality:OrbitQuality,hdr:boolean,sun:T.Vector3,home:T.Mesh) {
  const position=new T.Vector3(-1490,-375,-2860);
  const bounce=home.position.clone().sub(position).normalize();
  const field=(home.material as T.ShaderMaterial).uniforms.noiseMap.value;
  const rings=quality==='ultra'?60:quality==='low'?24:40;
  const g=new T.SphereGeometry(1,rings*2,rings);
  const attr=g.getAttribute('position');
  // Sculpt the silhouette and the large impact basin in the geometry.
  // Heights depend only on direction, including the seam and pole vertices.
  const n=new T.Vector3(), stickney=new T.Vector3(.85,.24,-.39).normalize();
  for(let i=0;i<attr.count;i++) {
    n.fromBufferAttribute(attr,i);
    const d=n.distanceTo(stickney);
    const shape=1+.047*Math.sin(n.x*6+n.z*4)*Math.cos(n.y*7)
      +.018*Math.cos(n.y*19+n.x*12)*Math.sin(n.z*14)
      +.008*Math.cos(n.z*37+n.x*28)*Math.sin(n.y*32)
      -.213*(1-T.MathUtils.smoothstep(d,.13,.46))
      +.037*Math.exp(-Math.pow((d-.45)*22,2));
    attr.setXYZ(i,n.x*66*shape,n.y*50*shape,n.z*42*shape);
  }
  g.computeVertexNormals();
  const moon=new T.Mesh(g,regolith(sun,bounce,field,hdr,true));
  moon.position.copy(position);
  moon.name='Phobos';
  return moon;
}
