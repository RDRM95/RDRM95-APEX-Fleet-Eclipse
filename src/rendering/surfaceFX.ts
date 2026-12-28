import { grounded } from '@/simulation/vancouver';
import * as T from 'three';
import type { ShipState } from '@/simulation/types';
import { walkerBeat, walkerBeatSeconds, walkerFoot, walkerOnLand } from './stride';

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
    vec3 tint=coal+light;
    if(layer>.9) {
      // Project broken radial seams onto street level. Keep the dark
      // cavities visible after the hot edges cool, even without bloom.
      float radius=sqrt(r);
      float sector=atan(local.y,local.x)*1.27324+state.z;
      float fault=abs(fract(sector+.53*(f-.5))-.5);
      float width=.012+.053*(1.-radius);
      float edge=max(.004,min(.09,.6*fwidth(fault)));
      float seam=1.-smoothstep(width,width+edge,fault);
      float crush=1.-smoothstep(.18,.38,radius+.25*(f-.5));
      float split=max(crush,seam);
      float rim=max(0.,1.-smoothstep(.0,.031+edge,abs(fault-width)));
      tint=vec3(.024,.016,.019)+vec3(1.18,.28,.045)*state.y*rim;
      opacity=(.24+.76*split)*(1.-smoothstep(.57,1.,radius));
    } else if (layer>.25) {
      // Pale spray against the dark inlet, ochre concrete dust over streets.
      tint=mix(vec3(.49,.35,.22),vec3(.58,.78,.96),state.y)*(.64+f*.6+.25*local.y);
    }
    gl_FragColor=vec4(tint,opacity*state.x);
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
      if(layer>2.5) {
        col=layer>3.5 ? vec3(.54,.81,.98) : vec3(1.8,.48,.065);
        env=(1.-d)*(.5+.5*local.y);
      }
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

type Burst={start?:T.Vector3;end:T.Vector3;size:number;time:number;scars:number};

export class SurfaceFX {
  readonly group=new T.Group();
  private readonly tile=tile();
  private readonly dust:Sheets;
  private readonly fire:Sheets;
  private readonly bursts:Burst[]=[];
  private readonly gain:number;
  private lastTime=NaN;
  private dirty=false;
  private readonly near=new T.Vector3();
  private readonly contact=new T.Vector3();
  onScorch?: (at:T.Vector3, strength:number)=>void;
  constructor(reducedFlash:boolean,private readonly low:boolean) {
    this.gain=reducedFlash?.33:1;
    this.dust=new Sheets(this.group,this.tile,false,low?32:68);
    this.fire=new Sheets(this.group,this.tile,true,low?44:92);
  }
  strike(start:T.Vector3,end:T.Vector3,strength:number,time:number){
    if (this.bursts.length===4) this.bursts.shift();
    this.bursts.push({start:start.clone(),end:end.clone(),size:strength,time,scars:0});
    this.dirty=true;
  }
  /** The impact of an already falling body is a ground event, with no beam. */
  collapse(at:T.Vector3,strength:number,time:number){
    if (this.bursts.length===4) {
      const replace=this.bursts.findIndex(b=>!b.start || time-b.time>1.5);
      if (replace<0) return;
      this.bursts.splice(replace,1);
    }
    this.bursts.push({end:at.clone(),size:strength,time,scars:0});
    this.dirty=true;
  }
  /** Strongest nearby touchdown, once per crossing. Never replay a queue
   * of impulses after a pause or seek. Camera shake preference lives in CameraRig. */
  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[]):number {
    if(time===this.lastTime && !this.dirty) return 0;
    const from=this.lastTime;
    this.lastTime=time;
    this.dirty=false;
    for(let i=this.bursts.length-1;i>=0;i--){
      const b=this.bursts[i], t=time-b.time;
      if(t>=11||t<-.2) {this.bursts.splice(i,1);continue;}
      if(b.start) this.draw(b,Math.max(0,t));
      else this.slam(b,Math.max(0,t));
    }
    let shock=0;
    for(const s of ships) {
      if(!s.alive||s.escaped||!grounded(s)||s.vel.z===0)continue;
      const small=s.role==='reaper_destroyer';
      const d2=this.near.copy(s.pos).multiplyScalar(10).distanceToSquared(camera.position);
      if(small && d2>(this.low?24:52)**2) continue;
      const since = s.surfaceRoute ? time-s.surfaceRoute.land : -1;
      if (since>=0 && since<(small?.87:2.52)) {
        // Drive four simultaneous contact fronts from the same low-cost
        // sheet pool as walking. Reconstruct the landing point once per toe.
        if (this.gain===1 && since<time-from && time-from<.65)
          shock=Math.max(shock,(small?.07:.18)/(1+d2/(small?100:1600)));
        for (let leg=0;leg<4;leg++) {
          const at=walkerFoot(s,time-since,leg%2?-1:1,leg>=2,this.near);
          const x=at.x-s.vel.x*10*since, z=at.z-s.vel.z*10*since;
          this.footfall(x,z,small,walkerOnLand(x/10,z/10),since,0,leg*.71);
        }
      }
      const beat=walkerBeat(s,time), n=Math.floor(beat), period=walkerBeatSeconds(s);
      const age=(beat-n)*period;
      if(this.gain===1 && age<time-from && time-from<.65 && time>=age) {
        const reach=small ? 7 : 32;
        shock=Math.max(shock,(small?.038:.115)/(1+d2/(reach*reach)));
      }
      // The same diagonal pair supports the hull and disturbs the surface.
      // Older imprints stay in world space while the next pair is in swing.
      for(let step=0;step<=(small?0:2) && n-step>=0;step++) {
        const elapsed=age+step*period;
        if(elapsed>time || (since>=0 && elapsed>since)) continue;
        for(let leg=0;leg<2;leg++) {
          const side=(n-step+leg)%2? -1:1;
          const at=walkerFoot(s,time-step*period,side,leg===0,this.near);
          const x=at.x-s.vel.x*10*step*period, z=at.z-s.vel.z*10*step*period;
          const land=walkerOnLand(x/10,z/10);
          if(step>0 && !land)continue;
          this.footfall(x,z,small,land,elapsed,step,(n-step)*.33+leg*.71);
        }
      }
    }
    this.dust.flush();this.fire.flush();
    return shock;
  }

  private footfall(x:number,z:number,small:boolean,land:boolean,age:number,step:number,seed:number){
    const scale=small?.23:1;
    const y=land?.022:-.022;
    const t=age/(small?.87:2.52), fade=Math.max(0,1-t);
    const heat=this.gain*Math.exp(-4*t);
    if(land) {
      const spread=scale*(.38+1.97*(1-Math.exp(-11*t)));
      this.dust.add(1,x,y,z,spread,step===2?.42:.93,heat,seed,t);
    }
    if(t>=1) return;
    const radius=scale*(.44+6.4*t/(.62+t));
    this.fire.add(1,x,y+.01,z,radius,fade*fade*(land?.47:.9)*this.gain,land?.25:1,seed,t);
    if(!land && !this.low) this.fire.add(1,x,y+.016,z,radius*.69,fade*.55,1,seed+.2,t);
    // Ground compression drives a wide, low dust front. Water erupts above
    // the feet before falling back in bright parabolic streaks.
    const count=this.low||small ? 2:6;
    for(let i=0;i<count;i++){
      const angle=i*2.4+seed, dx=Math.sin(angle), dz=Math.cos(angle);
      const sheet=scale*(.25+1.35*t)*(land?1:.8);
      const r=radius*(land?.54:.31);
      const h=scale*(land?.14+.34*t:.18+3.2*t*fade);
      this.dust.add(.5,x+dx*r,y+h,z+dz*r,sheet,.76*fade,land?0:1,seed+i*.31,t);
      if(this.low || t>.58) continue;
      const v=land?2.8:7.5;
      const a=.41+.04*i;
      if(t>=a) continue;
      const prev=Math.max(0,t-.065);
      this.fire.add(land?3:4,x+dx*scale*prev*3,y+scale*v*prev*(a-prev),z+dz*scale*prev*3,
        scale*(land?.04:.085),.72*fade*this.gain,0,seed,t,
        x+dx*scale*t*3,y+scale*v*t*(a-t),z+dz*scale*t*3);
    }
  }
  private slam({end,size:k,time}:Burst,t:number){
    const land=walkerOnLand(end.x/10,end.z/10);
    const y=land?.04:0;
    const fade=Math.max(0,1-t/3.7);
    if(land) this.dust.add(1,end.x,y,end.z,k*(3+8*(1-Math.exp(-5*t))),
      Math.min(.9,.4*(11-t)),this.gain*Math.exp(-t),time*.56,t);
    this.fire.add(1,end.x,y+.05,end.z,k*(2+22*t/(1.8+t)),fade*fade*.74*this.gain,land?.15:1,time,t);
    if(t>.32) this.fire.add(1,end.x,y+.03,end.z,k*(1+15*(t-.32)/(1.5+t)),fade*.5*this.gain,land?.34:1,time,t);
    const count=this.low?9:20;
    for(let i=0;i<count;i++){
      const age=t-.016*(i%6);
      if(age<0) continue;
      const angle=i*2.4, dx=Math.cos(angle),dz=Math.sin(angle);
      const r=k*(4.3+i%6)*(1-Math.exp(-1.42*age));
      const rise=land?.6+age*(.31+.12*(i%5)):.42+3.6*age*Math.exp(-age*.75);
      const a=age/(land?9:5);
      const size=k*(1+3.8*Math.sqrt(a));
      this.dust.add(.5,end.x+r*dx+age*.31,y+rise*k,end.z+r*dz,size,
        .84*(1-a*a),land?0:1,angle,age);
      if(age>1.4 || this.low) continue;
      const h=age*(1.4-age)*k*(4+i%5);
      const past=Math.max(0,age-.085);
      this.fire.add(land?3:4,end.x+dx*past*k*7,y+past*(1.4-past)*k*(4+i%5),
        end.z+dz*past*k*7,k*.059,.85*fade*this.gain,0,i,age,
        end.x+dx*age*k*7,y+h,end.z+dz*age*k*7);
    }
  }
  private draw(burst:Burst,t:number){
    const {start,end,size:k,time}=burst;
    if(!start) return;
    const {x,y,z}=end;
    const gain=this.gain;
    const land=walkerOnLand(x/10,z/10);
    if(land) this.dust.add(1,x,y+.025,z,k*(.54+3.1*(1-Math.exp(-6*t))),
      Math.min(.85,(11-t)*.3),gain*Math.exp(-t),time*.83,t);
    // A capital cuts a path through several lots. Trigger each successive
    // collapse once even if the simulation advanced many ticks in this frame.
    const sweep = k>.8;
    const duration = sweep ? 1.48 : .78;
    const phase = T.MathUtils.smoothstep(t,0,duration*.87);
    const dx = sweep ? Math.sign(x)*6.7 : 0, dz = sweep ? -3.7 : 0;
    const cx = x + dx*phase, cz = z + dz*phase;
    if (sweep) {
      while (burst.scars < Math.floor(phase*4)) {
        const f = ++burst.scars/4;
        this.onScorch?.(this.contact.set(x+dx*f,0,z+dz*f),.45);
      }
      if (t<4.1) {
        this.fire.add(3,x,.14,z,.125,.86*(1-t/4.1)*gain,1,0,t,cx,.14,cz);
        for (let i=1; i<=burst.scars; i++) {
          const age=Math.max(0,t-.28*i);
          this.fire.add(0,x+dx*i/4,.18+age*.16,z+dz*i/4,1.02,gain*Math.exp(-1.4*age),1.15,i,age);
          this.dust.add(0,x+dx*i/4+age*.38,.2+age*.57,z+dz*i/4,.64+Math.sqrt(age)*.55,.66*(1-age/4.1),.1,i,age);
        }
      }
    }
    if (t<duration) {
      const glow=gain*(1-T.MathUtils.smoothstep(t,duration*.67,duration));
      this.fire.add(2,start.x,start.y,start.z,k*.58,glow,1,0,t,cx,y+.08,cz);
      this.fire.add(0,start.x,start.y,start.z,1.18*k,.81*glow,1,0,t);
      this.fire.add(0,cx,y+.26,cz,1.51*k,glow,1.5,0,t);
    }
    if(t<1.8) {
      this.fire.add(1,x,y+.14,z,k*(.7+11*t/(1+.5*t)),(1-t/1.8)**2*gain,land?.13:1,0,t);
      this.fire.add(0,x,y+k*.65,z,k*(1.82+2.2*t),.82*gain*(1-t/1.8)**2,1.5,0,t);
      const count=this.low?12:29;
      for(let i=0;i<count;i++){
        const angle=i*2.4, vx=Math.sin(angle)*(3+i%5), vz=Math.cos(angle)*(3+i%5);
        const vy=3+(i*3%8), h=vy*t-6*t*t;
        if(h<=0)continue;
        const p=Math.max(0,t-.115);
        this.fire.add(land||i%3===0?3:4,x+vx*p*k,y+(vy*p-6*p*p)*k,z+vz*p*k,k*.045,(1-t/1.8)*gain,1,i,t,
          x+vx*t*k,y+h*k,z+vz*t*k);
      }
    }
    if(t<4.1) {
      for(let i=0;i<(this.low?5:11);i++){
        const a=i*2.4, r=(1-Math.exp(-t*1.1))*(4+i%3)*k;
        this.dust.add(land?0:.5,x+Math.cos(a)*r,y+k*(land?.16+.21*t:.2+1.84*t*Math.exp(-t)),z+Math.sin(a)*r,
          k*(.5+t*.8),.74*(1-t/4.1),land?Math.exp(-2*t)*gain:1,a,t);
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
