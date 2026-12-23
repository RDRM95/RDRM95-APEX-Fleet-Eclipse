import * as T from 'three';
import type { OutputPass } from 'three/examples/jsm/postprocessing/OutputPass.js';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

export const GRADES = { clean:'Clean', film:'Film', sensor:'Sensor', ember:'Ember' };
export type Grade = keyof typeof GRADES;
export const LENSES = { wide:50, action:40, close:33 };
export type Lens = keyof typeof LENSES;
export const lensOf = (setting?:Lens):Lens => setting && Object.hasOwn(LENSES,setting) ? setting : 'action';
export const gradeOf = (setting?:Grade):Grade => setting && Object.hasOwn(GRADES,setting) ? setting : 'clean';
export function cycle<T extends string>(items: Record<T,unknown>, key:T):T {
  const keys=Object.keys(items) as T[];
  return keys[(keys.indexOf(key)+1)%keys.length];
}

/** All calculations after output encoding, below the HUD. Pixel coordinates
 * anchor the fine pattern to the display, so it never crawls on moving hulls. */
const emulsion = /* glsl */ `
uniform float atlasGrade;
uniform float atlasMix;
vec4 emulsionAt(vec2 uv) {
  vec2 p=uv*2.-1.;
  float edge=smoothstep(.26,1.95,dot(p,p));
  float noise=fract(52.982*fract(dot(gl_FragCoord.xy,vec2(.06711056,.00583715))));
  float line=step(2.5,mod(gl_FragCoord.y,4.));
  vec3 tint=vec3(.14,.20,.24);
  float alpha=.016+.028*noise;
  if(atlasGrade>2.5){
    tint=vec3(.31,.15,.064);
    alpha=.036+.056*line+.012*noise;
  }else if(atlasGrade>1.5){
    tint=vec3(.072,.24,.34);
    alpha=.04+.064*line+.014*noise;
  }
  return vec4(tint*alpha*atlasMix,(alpha+edge*.21)*atlasMix);
}`;

export class FilmFinish {
  private grade={value:0};
  private amount={value:0};
  private quad?:FullScreenQuad;
  private material?:T.ShaderMaterial;
  private uniforms={atlasGrade:this.grade,atlasMix:this.amount};

  set(grade?:Grade,strength=.68){
    this.grade.value=grade==='film'?1:grade==='sensor'?2:grade==='ember'?3:0;
    this.amount.value=this.grade.value && Number.isFinite(strength)?Math.max(0,Math.min(1,strength)):0;
  }

  /** Reuse the existing HDR output shader. No new target, samples, or draw. */
  attach(pass:OutputPass){
    Object.assign(pass.uniforms,this.uniforms);
    const source=pass.material.fragmentShader;
    pass.material.fragmentShader=source.slice(0,source.indexOf('void main()'))+emulsion+
      source.slice(source.indexOf('void main()'),source.lastIndexOf('}'))+`
      if(atlasMix>0.0){
        vec4 coat=emulsionAt(vUv);
        vec3 c=gl_FragColor.rgb;
        float l=dot(c,vec3(.2126,.7152,.0722));
        vec3 gain=atlasGrade<1.5?mix(vec3(.90,1.01,1.11),vec3(1.12,1.035,.94),smoothstep(.08,.66,l)):
          atlasGrade<2.5?vec3(.80,1.085,1.22):vec3(1.22,.97,.79);
        vec3 graded=mix(c,c*gain,atlasMix*(1.-smoothstep(.66,1.,l)));
        gl_FragColor.rgb=graded*(1.-coat.a)+coat.rgb;
      }
    }`;
  }

  /** Direct rendering keeps hardware AA. Blend one triangle in place only
   * when requested. Never copy the 4K colour buffer just to add grain. */
  overlay(renderer:T.WebGLRenderer) {
    if(!this.amount.value)return;
    if(!this.quad){
      this.material=new T.ShaderMaterial({uniforms:this.uniforms,depthWrite:false,depthTest:false,transparent:true,
        toneMapped:false,blending:T.CustomBlending,blendSrc:T.OneFactor,blendDst:T.OneMinusSrcAlphaFactor,
        vertexShader:'varying vec2 st; void main() { st=uv; gl_Position=vec4(position.xy,0.,1.); }',
        fragmentShader:emulsion+'varying vec2 st; void main() { gl_FragColor=emulsionAt(st); }'});
      this.quad=new FullScreenQuad(this.material);
    }
    const clear=renderer.autoClear;
    renderer.autoClear=false;
    try { this.quad.render(renderer); } finally { renderer.autoClear=clear; }
  }
  dispose(){this.material?.dispose();this.quad?.dispose();}
}
