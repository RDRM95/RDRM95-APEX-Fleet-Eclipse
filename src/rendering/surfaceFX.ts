import * as T from 'three';
import type { ShipState } from '@/simulation/types';
import { walkerBeat, walkerBeatSeconds } from './stride';

/** Camera-facing sheets, horizontal pressure fronts and luminous streaks share a quad.
 * a = xyz / half-width, b = endpoint / layer, c = opacity / heat / seed / age. */
const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 a, b, c;
  varying vec2 local;
  varying vec4 state;
  varying float layer;
  void main(){
    state=c;
    layer=b.w;
    local=position.xy;
    vec4 origin=viewMatrix*vec4(a.xyz,1.);
    vec4 p=origin;
    if (layer<1.) {
      p.xy+=local*a.w;
    } else if(layer<2.) {
      p=viewMatrix*vec4(a.xyz+vec3(local.x,0.,local.y)*a.w,1.);
    } else {
      vec4 tip=viewMatrix*vec4(b.xyz,1.);
      vec2 tangent=tip.xy*origin.z-origin.xy*tip.z;
      p=mix(origin,tip,.5+.5*local.y);
      p.xy+=a.w*local.x*vec2(-tangent.y,tangent.x)/max(.00001,length(tangent));
    }
    gl_Position=projectionMatrix*p;
    #include <logdepthbuf_vertex>
  }
`;
const common = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  varying vec2 local;
  varying vec4 state;
  varying float layer;
  uniform sampler2D noiseTile;
  float curls(vec2 p){
    return dot(vec3(texture2D(noiseTile,p).r,texture2D(noiseTile,p*2.13).r,texture2D(noiseTile,p*4.35).r),vec3(.56,.29,.15));
  }
`;
const haze = /* glsl */ `
  void main(){
    #include <logdepthbuf_fragment>
    float r=dot(local,local);
    if(r>1.) discard;
    vec2 uv=local*.033+state.z+vec2(.009,-.016)*state.w;
    float f=curls(uv);
    float opacity=smoothstep(.03,.55,1.-r+(f-.64)*.75);
    vec3 coal=mix(vec3(.048,.038,.052),vec3(.48,.49,.53),clamp(.35*local.y+.72*f+.12,0.,1.));
    vec3 light=vec3(1.2,.29,.044)*state.y*max(0.,1.-r+f-.48);
    gl_FragColor=vec4(coal+light,opacity*state.x);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;
const bright = /* glsl */ `
  void main(){
    #include <logdepthbuf_fragment>
    vec3 col=vec3(1.,.20,.028);
    float env;
    if(layer<1.){
      float r=dot(local,local);
      float n=curls(local*.042+state.z-state.w*.018);
      env=pow(max(0.,1.-r),2.)*(.4+n);
      col=mix(vec3(1.,.026,.004),vec3(2.6,1.25,.33),smoothstep(.4,.95,env*state.y));
    }else if(layer<2.){
      float r=length(local);
      float fog=curls(local*.097+state.z);
      float d=r-.83+.045*(fog-.5);
      env=exp2(-d*d*380.)*(.26+fog);
      col=mix(vec3(1.,.38,.10),vec3(.43,.73,.91),state.y);
    }else{
      float d=abs(local.x);
      float core=1.-smoothstep(.027,.10,d);
      float edge=exp2(-d*5.)*(1.-d);
      float pulse=.87+.13*sin(local.y*22.-state.w*25.);
      col=mix(vec3(1.75,.035,.003),vec3(2.6,1.32,.82),core);
      env=(edge*pulse+.5*core);
      if(layer>2.5){ col=vec3(1.8,.48,.065); env=(1.-d)*(.5+.5*local.y); }
    }
    gl_FragColor=vec4(col,clamp(env*state.x,0.,1.));
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

function tile() {
  const data = new Uint8Array(128 * 128);
  let n = 169;
  for (let i=0; i<data.length; i++) { n=(Math.imul(1664525,n)+1013904223)>>>0; data[i]=n>>>24; }
  const t = new T.DataTexture(data,128,128,T.RedFormat);
  t.wrapS=t.wrapT=T.RepeatWrapping;
  t.magFilter=t.minFilter=T.LinearFilter;
  t.needsUpdate=true;
  return t;
}

/** One draw for rolling smoke and dust, one for all the hot effects. */
class Sheets {
  private readonly g = new T.InstancedBufferGeometry();
  private readonly a: T.InstancedBufferAttribute;
  private readonly b: T.InstancedBufferAttribute;
  private readonly c: T.InstancedBufferAttribute;
  private readonly material: T.ShaderMaterial;
  private used=0;
  constructor(group:T.Group, noiseTile:T.Texture, additive:boolean, private readonly cap:number){
    this.g.setIndex([0,1,2,0,2,3]);
    this.g.setAttribute('position',new T.Float32BufferAttribute([-1,-1,0,1,-1,0,1,1,0,-1,1,0],3));
    const stream=(name:string)=>{
      const attr=new T.InstancedBufferAttribute(new Float32Array(cap*4),4).setUsage(T.DynamicDrawUsage);
      this.g.setAttribute(name,attr);
      return attr;
    };
    this.a=stream('a'); this.b=stream('b'); this.c=stream('c');
    this.g.instanceCount=0;
    this.material=new T.ShaderMaterial({
      uniforms:{noiseTile:{value:noiseTile}},vertexShader:vertex,fragmentShader:common+(additive?bright:haze),
      transparent:true,depthWrite:false,side:T.DoubleSide,forceSinglePass:true,
      blending:additive?T.AdditiveBlending:T.NormalBlending,
    });
    const mesh=new T.Mesh(this.g,this.material);
    mesh.frustumCulled=false;
    mesh.renderOrder=additive?6:5;
    group.add(mesh);
  }
  add(layer:number,x:number,y:number,z:number,r:number,opacity:number,heat:number,seed:number,age:number,
      ex=0,ey=0,ez=0) {
    if (this.used>=this.cap || opacity<=.002) return;
    const i=this.used++;
    this.a.setXYZW(i,x,y,z,r);
    this.b.setXYZW(i,ex,ey,ez,layer);
    this.c.setXYZW(i,opacity,heat,seed,age);
  }
  flush(){
    this.g.instanceCount=this.used;
    if(this.used) this.a.needsUpdate=this.b.needsUpdate=this.c.needsUpdate=true;
    this.used=0;
  }
  dispose(){this.g.dispose(); this.material.dispose();}
}

type Burst={start:T.Vector3;end:T.Vector3;size:number;time:number};

export class SurfaceFX {
  readonly group=new T.Group();
  private readonly tile=tile();
  private readonly dust:Sheets;
  private readonly fire:Sheets;
  private readonly bursts:Burst[]=[];
  private readonly gain:number;
  private lastTime=NaN;
  private readonly near=new T.Vector3();
  constructor(reducedFlash:boolean,private readonly low:boolean) {
    this.gain=reducedFlash?.33:1;
    this.dust=new Sheets(this.group,this.tile,false,low?32:68);
    this.fire=new Sheets(this.group,this.tile,true,low?44:92);
  }
  strike(start:T.Vector3,end:T.Vector3,strength:number,time:number){
    if (this.bursts.length===4) this.bursts.shift();
    this.bursts.push({start:start.clone(),end:end.clone(),size:strength,time});
    this.lastTime=NaN;
  }
  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[]){
    if(time===this.lastTime) return;
    this.lastTime=time;
    for(let i=this.bursts.length-1;i>=0;i--){
      const b=this.bursts[i], t=time-b.time;
      if(t>=11||t<-.2) {this.bursts.splice(i,1);continue;}
      this.draw(b,Math.max(0,t));
    }
    // The two toe contacts share a beat with the audio. A pressure ripple
    // stays where the foot landed even as the body continues down the inlet.
    for(const s of ships) {
      if(s.fleetId!=='van-ground'||!s.alive||s.escaped||s.vel.z===0)continue;
      const small=s.role==='reaper_destroyer';
      if(small && (this.low || this.near.copy(s.pos).multiplyScalar(10).distanceToSquared(camera.position)>45**2))continue;
      const beat=walkerBeat(s,time), n=Math.floor(beat), u=beat-n;
      if(u>.9)continue;
      const length=s.lengthKm*10;
      for(let leg=0;leg<2;leg++) {
        const side=(n+leg)%2? -1:1;
        const x=s.pos.x*10+side*length*(small?(leg?.26:.21):(leg?.19:.148));
        const z=s.pos.z*10+length*(small?(leg?.115:-.26):(leg?.053:-.19))+s.vel.z*10*walkerBeatSeconds(s)*(.58-u);
        const fade=(1-u/.9)**2;
        this.fire.add(1,x,.08,z,length*(.028+.29*u),fade*.8,1,leg,u);
        this.dust.add(0,x,length*(.01+.06*u),z,length*(.023+.12*u),fade*.8,0,leg*.27,u);
      }
    }
    this.dust.flush();this.fire.flush();
  }
  private draw({start,end,size:k,time}:Burst,t:number){
    const {x,y,z}=end;
    const gain=this.gain;
    if(t<.78){
      const glow=gain*(1-T.MathUtils.smoothstep(t,.37,.78));
      this.fire.add(2,start.x,start.y,start.z,k*.62,glow,1,0,t,x,y+.08,z);
      this.fire.add(0,start.x,start.y,start.z,1.38*k,.89*glow,1,0,t);
    }
    if(t<1.8) {
      this.fire.add(1,x,y+.14,z,k*(.7+11*t/(1+.5*t)),(1-t/1.8)**2*gain,.13,0,t);
      this.fire.add(0,x,y+k*.65,z,k*(2.3+3*t),gain*(1-t/1.8)**2,1.5,0,t);
      const count=this.low?12:29;
      for(let i=0;i<count;i++){
        const angle=i*2.4, vx=Math.sin(angle)*(3+i%5), vz=Math.cos(angle)*(3+i%5);
        const vy=3+(i*3%8), h=vy*t-6*t*t;
        if(h<=0)continue;
        const p=Math.max(0,t-.115);
        this.fire.add(3,x+vx*p*k,y+(vy*p-6*p*p)*k,z+vz*p*k,k*.045,(1-t/1.8)*gain,1,i,t,
          x+vx*t*k,y+h*k,z+vz*t*k);
      }
    }
    if(t<4.1) {
      for(let i=0;i<(this.low?5:11);i++){
        const a=i*2.4, r=(1-Math.exp(-t*1.1))*(4+i%3)*k;
        this.dust.add(0,x+Math.cos(a)*r,y+k*(.16+.21*t),z+Math.sin(a)*r,
          k*(.5+t*.8),.74*(1-t/4.1),Math.exp(-2*t)*gain,a,t);
      }
    }
    for(let i=0;i<(this.low?5:12);i++){
      const a=i*2.4, age=t-.095*i;
      if(age<0)break;
      const f=Math.min(1,age/9.6), r=k*(1.35+.21*i)*(1-Math.exp(-age*2));
      const px=x+Math.cos(a)*r+t*.36, pz=z+Math.sin(a)*r, py=y+k*(.6+age*(.64+.21*(i%4)));
      const size=k*(1.45+Math.sqrt(age)*.94);
      this.dust.add(0,px,py,pz,size,.83*(1-f*f),gain*Math.exp(-age*1.6),a+time*.013,age);
      if(age<2) this.fire.add(0,px,py,pz,size*.9,gain*.64*(1-age*.5)**2,1.33,a,age);
    }
  }
  dispose(){this.dust.dispose();this.fire.dispose();this.tile.dispose();this.group.clear();this.bursts.length=0;}
}
