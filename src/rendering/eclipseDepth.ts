import * as T from 'three';
import { FullScreenQuad } from 'three/examples/jsm/postprocessing/Pass.js';

// A close-up depth pass shared by the HDR combat pipeline and orthographic
// inspection camera. A pair of opposite horizon samples cancels the slope
// of a flat surface without a second normals/geometry pass. Suppress depth
// discontinuities, background pixels, distant worlds and hot emitters.
export const CONTACT_GLSL = /* glsl */ `
  uniform sampler2D hullDepth;
  uniform vec2 texel;
  uniform vec3 lens;  // log2(far+1) or 0, depth extent, pixel scale
  float viewZ(vec2 uv){
    float raw=texture2D(hullDepth,uv).x;
    return lens.x > 0.0 ? exp2(raw*lens.x)-1. : raw*lens.y;
  }
  float pocket(vec2 axis,float z,float px) {
    vec2 at=axis*texel;
    vec2 rise=(z-vec2(viewZ(vUv+at),viewZ(vUv-at)))/max(.000001,px*length(axis));
    vec2 angled=rise*inversesqrt(1.+rise*rise);
    vec2 fade=1.-smoothstep(vec2(3.),vec2(10.),abs(rise));
    return max(0.,dot(angled,fade)-.064)*min(fade.x,fade.y);
  }
  vec3 occlude(vec3 colour) {
    float raw=texture2D(hullDepth,vUv).x;
    if(raw>=.99999) return colour;
    float z=viewZ(vUv);
    float peak=max(colour.r,max(colour.g,colour.b));
    if (peak>2. || (lens.x>0. && z>3600.)) return colour;
    float px=(lens.x>0.? z:1.)*lens.z;
    float s=clamp(.00086/texel.y,.86,2.6);
    // Integer texel offsets ensure symmetric samples at every resolution.
    float cavity=pocket(round(vec2(2.,0.)*s),z,px)+pocket(round(vec2(0.,2.)*s),z,px)
      +pocket(round(vec2(3.,3.)*s),z,px)+pocket(round(vec2(-3.,3.)*s),z,px)
      +pocket(round(vec2(6.,2.)*s),z,px)+pocket(round(vec2(-2.,6.)*s),z,px)
      +pocket(round(vec2(5.,-9.)*s),z,px)+pocket(round(vec2(9.,5.)*s),z,px);
    float falloff=1.-smoothstep(.37,2.,peak);
    return colour*(1.-vec3(.64,.61,.56)*falloff*min(.87,cavity*.147));
  }
`;

export function contactUniforms(){
  return {hullDepth:{value:null as T.DepthTexture|null},texel:{value:new T.Vector2()},lens:{value:new T.Vector3()}};
}
export function updateContacts(uniforms:ReturnType<typeof contactUniforms>, target:T.WebGLRenderTarget,
                               camera:T.Camera) {
  const lens=camera as T.PerspectiveCamera | T.OrthographicCamera;
  uniforms.hullDepth.value=target.depthTexture;
  uniforms.texel.value.set(1/target.width,1/target.height);
  uniforms.lens.value.set(lens instanceof T.PerspectiveCamera ? Math.log2(1+lens.far):0,
    lens.far-lens.near, 2/(target.height*lens.projectionMatrix.elements[5]));
}

/** Query supported multisample counts for both attachments. The device-wide
 * MAX_SAMPLES can be higher than the limit for floating point targets. */
export function hdrSamples(renderer:T.WebGLRenderer, requested:number):number {
  const gl = renderer.getContext() as WebGL2RenderingContext;
  const samples=(format:number)=>Array.from<number>(gl.getInternalformatParameter(gl.RENDERBUFFER,format,gl.SAMPLES) ?? []);
  const depth=samples(gl.DEPTH_COMPONENT24);
  return Math.max(0,...samples(gl.RGBA16F).filter(n=>n<=requested && depth.includes(n)));
}

export class YardContacts {
  private target:T.WebGLRenderTarget;
  private uniforms=contactUniforms();
  private material=new T.ShaderMaterial({
    uniforms:{...this.uniforms, source:{value:null}},
    vertexShader:'varying vec2 vUv; void main(){vUv=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader:/* glsl */`
      varying vec2 vUv;
      uniform sampler2D source;
      ${CONTACT_GLSL}
      void main(){
        vec4 col=texture2D(source,vUv);
        // MSAA resolves a partially covered silhouette against transparent black.
        float alpha=clamp(col.a,0.,1.);
        col.rgb=occlude(col.rgb/max(alpha,.0001));
        gl_FragColor=vec4(col.rgb,alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        gl_FragColor.rgb*=alpha;
      }`,
    depthTest:false, depthWrite:false, blending:T.NoBlending
  });
  private quad=new FullScreenQuad(this.material);
  constructor(renderer:T.WebGLRenderer) {
    this.target=new T.WebGLRenderTarget(1,1,{type:T.HalfFloatType,depthTexture:new T.DepthTexture(1,1),samples:hdrSamples(renderer,8)});
    this.material.uniforms.source.value=this.target.texture;
  }
  draw(renderer:T.WebGLRenderer,scene:T.Scene,camera:T.OrthographicCamera,w:number,h:number) {
    this.target.setSize(w,h);
    updateContacts(this.uniforms,this.target,camera);
    renderer.setRenderTarget(this.target);
    renderer.render(scene,camera);
    renderer.setRenderTarget(null);
    this.quad.render(renderer);
  }
  dispose(){this.quad.dispose();this.material.dispose();this.target.dispose()}
}
