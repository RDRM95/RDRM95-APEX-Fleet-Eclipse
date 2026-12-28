import { grounded } from '@/simulation/vancouver';
import * as T from 'three';
import type { ShipState } from '@/simulation/types';
import { sceneDefines, SCENE_COLOUR_GLSL } from './sceneColour';
import { walkerFoot } from './stride';

export interface CityBlock {
  x:number; y:number; z:number; w:number; h:number; d:number; yaw:number; style:number; seed:number;
  lot?: CityLot;
}
type Part = { item:CityBlock; mesh:T.InstancedMesh; index:number };
export class CityLot {
  readonly pieces:Part[]=[];
  height=0;
  start=-1;
  dx=0;
  dz=0;
  duration=0;
  constructor(readonly x:number,readonly z:number,readonly radius:number,readonly seed:number) {}
}

const debrisVertex=/* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 origin, motion, shape;
  uniform float clock;
  varying vec3 face;
  varying float heat;
  void main(){
    float age=clock-origin.w;
    if(age<0.||age>11.){gl_Position=vec4(0.,0.,2.,1.);return;}
    float g=.62;
    float hit=(motion.y+sqrt(max(0.,motion.y*motion.y+2.*g*origin.y)))/g;
    float after=max(0.,age-hit);
    float t=min(hit,age)+.46*(1.-exp(-after*1.4));
    float rebound=.23*(g*hit-motion.y);
    float y=age<hit ? origin.y+motion.y*age-.5*g*age*age : max(0.,after*(rebound-.5*g*after));
    float a=shape.w*t,b=motion.w*t;
    mat3 rot=mat3(cos(a),sin(a),0.,-sin(a),cos(a),0.,0.,0.,1.)*
      mat3(1.,0.,0.,0.,cos(b),sin(b),0.,-sin(b),cos(b));
    vec3 p=vec3(origin.x+motion.x*t,y,origin.z+motion.z*t);
    p+=rot*(position*shape.xyz)*(1.-smoothstep(9.,11.,age));
    face=rot*normal;
    heat=exp(-age*1.25)*max(0.,shape.w*.22);
    gl_Position=projectionMatrix*viewMatrix*vec4(p,1.);
    #include <logdepthbuf_vertex>
  }
`;
const debrisFragment=/* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  varying vec3 face;
  varying float heat;
  void main(){
    #include <logdepthbuf_fragment>
    float lit=.5+.5*dot(face,vec3(.35,.22,.91));
    gl_FragColor=blendedOut(vec3(.042,.052,.076)+lit*vec3(.27,.22,.2)+heat*vec3(.75,.23,.04),1.);
  }
`;
const dustVertex=/* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 origin, motion, shape;
  uniform float clock;
  varying vec2 local;
  varying vec4 detail;
  void main(){
    float age=clock-origin.w;
    float u=age/motion.w;
    if(u<0.||u>1.){gl_Position=vec4(0.,0.,2.,1.);return;}
    bool fire=shape.y>.5;
    vec3 drift=motion.xyz*(1.-exp(-age*.84));
    float extent=shape.x*(fire?1.:.27+1.15*sqrt(u));
    drift+=vec3(-.075,.18,.04)*age*(fire?.1:1.);
    vec4 pos=viewMatrix*vec4(origin.xyz+drift,1.);
    local=position.xy;
    pos.xy+=position.xy*extent*vec2(1.,fire?1.42:.86);
    float opacity=smoothstep(0.,.13,age)*(1.-smoothstep(.28,1.,u));
    detail=vec4(shape.z,age,opacity,shape.y);
    gl_Position=projectionMatrix*pos;
    #include <logdepthbuf_vertex>
  }
`;
const dustFragment=/* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  uniform sampler2D field;
  varying vec2 local;
  varying vec4 detail;
  void main(){
    #include <logdepthbuf_fragment>
    vec2 uv=local*.061+detail.x+vec2(.01,-.033)*detail.y;
    float n=texture2D(field,uv).r*.6+texture2D(field,uv*1.97).r*.29+texture2D(field,uv*4.13).r*.11;
    float opacity=detail.z*smoothstep(.0,.63,1.-dot(local,local)+.7*(n-.54));
    vec3 colour=mix(vec3(.14,.14,.18),vec3(.63,.55,.49),n+.19*local.y);
    if(detail.w>.5){
      float flame=smoothstep(.0,.66,n-local.y*.5-.47*abs(local.x));
      colour=mix(vec3(.17,.083,.08),vec3(1.,.39,.038),flame);
      colour+=vec3(.08,.52,.27)*flame*flame;
      opacity*=flame;
    }
    gl_FragColor=blendedOut(colour,opacity*.76);
  }
`;

/** Ring buffer. Particle positions, drag, gravity and bounce are evaluated on
 * the GPU from the simulation clock. Pausing a battle freezes the whole plume. */
class Pool {
  readonly mesh:T.Mesh<T.InstancedBufferGeometry,T.ShaderMaterial>;
  private next=0;
  private readonly values:T.InstancedBufferAttribute[];
  constructor(private readonly limit:number,dust:boolean,field:T.Texture,time:{value:number},hdr:boolean) {
    const base=dust?new T.PlaneGeometry(2,2):new T.BoxGeometry(1,1,1);
    const geo=new T.InstancedBufferGeometry();
    geo.index=base.index;
    geo.setAttribute('position',base.attributes.position);
    geo.setAttribute('normal',base.attributes.normal);
    this.values=['origin','motion','shape'].map(key=>{
      const data=new T.InstancedBufferAttribute(new Float32Array(limit*4),4).setUsage(T.DynamicDrawUsage);
      geo.setAttribute(key,data);
      return data;
    });
    geo.instanceCount=0;
    this.mesh=new T.Mesh(geo,new T.ShaderMaterial({
      uniforms:{clock:time,field:{value:field}},defines:sceneDefines(hdr),
      vertexShader:dust?dustVertex:debrisVertex,fragmentShader:dust?dustFragment:debrisFragment,
      transparent:dust,depthWrite:!dust,
    }));
    this.mesh.name=dust?'Building dust and fire':'Falling cladding';
    this.mesh.frustumCulled=false;
  }
  emit(x:number,y:number,z:number,time:number,dx:number,dy:number,dz:number,w:number,a:number,b:number,c:number,d:number) {
    const i=this.next;
    this.values[0].setXYZW(i,x,y,z,time);
    this.values[1].setXYZW(i,dx,dy,dz,w);
    this.values[2].setXYZW(i,a,b,c,d);
    this.next=(i+1)%this.limit;
    this.mesh.geometry.instanceCount=Math.max(this.mesh.geometry.instanceCount,i+1);
    for(const v of this.values)v.needsUpdate=true;
  }
  dispose(){
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/** A parcel owns every section of one building, even where the sections
 * belong to different instance batches. A strike schedules it exactly once. */
export class CityCollapse {
  private readonly grid=new Map<number,CityLot[]>();
  private readonly active=new Set<CityLot>();
  private readonly foot=new T.Vector3();
  private readonly matrix=new T.Matrix4();
  private readonly vector=new T.Vector3();
  private readonly rotation=new T.Euler();
  private readonly dust:Pool;
  private readonly debris:Pool;
  private clock=0;
  private lastSound=-Infinity;
  private total=0;
  get collapsed(){return this.total;}
  get moving(){return this.active.size;}
  onCollapse?: (point:T.Vector3,strength:number)=>void;

  constructor(group:T.Group,field:T.Texture,time:{value:number},hdr:boolean,private readonly lite:boolean){
    this.dust=new Pool(lite?72:164,true,field,time,hdr);
    this.debris=new Pool(lite?192:480,false,field,time,hdr);
    group.add(this.dust.mesh,this.debris.mesh);
  }

  register(mesh:T.InstancedMesh,index:number,item:CityBlock) {
    const lot=item.lot??new CityLot(item.x,item.z,.5*Math.max(item.w,item.d),item.seed);
    if(!lot.pieces.length){
      const key=Math.floor(lot.x/6)*1024+Math.floor(lot.z/6);
      const list=this.grid.get(key)??[];
      list.push(lot);
      this.grid.set(key,list);
    }
    lot.height=Math.max(lot.height,item.h*.5+item.y);
    lot.pieces.push({item,mesh,index});
  }

  /** Check only parcels along a proposed sightline. The rendered instance
   * matrices include all the tilted decks of a falling tower and its rubble.
   * Transform the segment onto the three local axes by dot products, without
   * raycasting meshes, reading GPU data or rebuilding the collision grid. */
  clearSight(eye:T.Vector3, look:T.Vector3):boolean {
    if (eye.y <= 0) return false;
    if (eye.y > 7 && look.y > 7) return true;
    const dx=look.x-eye.x, dy=look.y-eye.y, dz=look.z-eye.z;
    // Everything on the grid fits below this height. A gun aiming at
    // the sky can skip the part of the line above the roofs.
    const end=dy>0 ? Math.min(1,(7-eye.y)/dy) : 1;
    const x=eye.x+end*dx, z=eye.z+end*dz;
    const padding=3; // includes the offset of a fallen crown from its lot
    const left=Math.floor((Math.min(x,eye.x)-padding)/6), right=Math.floor((Math.max(x,eye.x)+padding)/6);
    const back=Math.floor((Math.min(z,eye.z)-padding)/6), front=Math.floor((Math.max(z,eye.z)+padding)/6);
    const length2=dx*dx+dz*dz;
    for (let i=Math.max(-16,left);i<=Math.min(16,right);i++) {
      for(let j=Math.max(-16,back);j<=Math.min(16,front);j++){
        const list=this.grid.get(i*1024+j);
        if (!list) continue;
        for (const lot of list) {
          const ax=lot.x-eye.x, az=lot.z-eye.z;
          const t=length2>0 ? Math.min(end,Math.max(0,(dx*ax+dz*az)/length2)) : 0;
          const r=lot.start<0 ? lot.radius+.59 : padding;
          if ((ax-dx*t)**2+(az-dz*t)**2>r*r) continue;
          piece: for (const {mesh,index} of lot.pieces) {
            const m=mesh.instanceMatrix.array, offset=index*16;
            const ox=eye.x-m[offset+12],oy=eye.y-m[offset+13],oz=eye.z-m[offset+14];
            let lo=0,hi=end;
            for(let k=offset;k<offset+12;k+=4) {
              const a=m[k],b=m[k+1],c=m[k+2],s=a*a+b*b+c*c;
              const half=.53*s+.012*Math.sqrt(s);
              const at=a*ox+b*oy+c*oz, dir=a*dx+b*dy+c*dz;
              if (Math.abs(dir)<1e-10) { if (Math.abs(at)>half) continue piece; continue; }
              const t0=(-half-at)/dir,t1=(half-at)/dir;
              lo=Math.max(lo,Math.min(t0,t1)); hi=Math.min(hi,Math.max(t0,t1));
              if (lo>hi) continue piece;
            }
            return false;
          }
        }
      }
    }
    return true;
  }

  private breakApart(lot:CityLot){
    const {x,z,dx,dz,start,height,seed}=lot;
    const scale=Math.min(1.5,.44+height*.29);
    const n=this.lite?6:13;
    for(let i=0;i<n;i++){
      const angle=seed*39+i*2.4, v=.27+(i%5)*.084;
      const size=scale*(.036+.019*(i%6));
      this.debris.emit(x,height*(.21+.62*i/n),z,start+i*.041,
        dx*.31+v*Math.cos(angle),.2+.22*Math.sin(3*angle),dz*.31+v*Math.sin(angle),Math.sin(angle)*3,
        size*1.4,size*.5,size*(1.2+.65*Math.sin(angle)),4*Math.cos(angle));
    }
    for(let i=0;i<3;i++){
      const angle=seed*7+i*2.1;
      this.dust.emit(x,.14,z,start+.24*i,Math.cos(angle)*scale,scale*.43,Math.sin(angle)*scale,4+i,
        scale*1.64,0,seed+.27*i,0);
    }
    this.dust.emit(x,.38*scale,z,start+.6,dx*.41,.12,dz*.41,16+seed*24,scale*.52,1,seed,0);
    this.dust.emit(x,height*.24,z,start+1,-1.35,2.1,dz*.75,14+seed*8,scale*1.08,0,seed+.38,0);
  }

  hit(x:number,z:number,radius:number) {
    const cx=Math.floor(x/6),cz=Math.floor(z/6);
    for(let i=cx-1;i<=cx+1;i++)for(let j=cz-1;j<=cz+1;j++){
      const list=this.grid.get(i*1024+j);
      if(!list)continue;
      for(const lot of list){
        if(lot.start>=0)continue;
        const dx=lot.x-x, dz=lot.z-z;
        const reach=radius+lot.radius;
        if(dx*dx+dz*dz>reach*reach)continue;
        const d=Math.hypot(dx,dz);
        lot.dx=d>.01?dx/d:Math.cos(lot.seed*6);
        lot.dz=d>.01?dz/d:Math.sin(lot.seed*6);
        lot.start=this.clock+.08*d;
        lot.duration=.74+.77*Math.sqrt(lot.height)+.28*lot.seed;
        this.total++;
        if(this.active.size>=(this.lite?48:96))this.pose(lot,1);
        else this.active.add(lot);
        if(lot.height>.36)this.breakApart(lot);
        if(lot.height>.65 && this.clock-this.lastSound>.3 && this.onCollapse){
          this.lastSound=this.clock;
          this.onCollapse(new T.Vector3(lot.x,lot.height*.37,lot.z),Math.min(1,lot.height*.43));
        }
      }
    }
  }

  private pose(lot:CityLot,t:number){
    // Displacement accelerates under gravity until the column compacts.
    // Upper sections shear ahead of the pancaking floors below.
    const fall=t*t, crush=fall*(2-fall);
    // Keep a jagged silhouette after the dust clears. Upper decks come
    // to rest at different angles, with the lower slabs pinned underneath.
    const lean=Math.sin(Math.PI*fall)*.41 + fall*(.06+.34*lot.seed);
    const compacted = Math.min(.22-.15*lot.seed, .56/lot.height);
    for(const {item:b,mesh,index} of lot.pieces){
      const f=b.y/lot.height;
      const scale=1-crush*(1-compacted);
      const drift=lot.height*(.32*lean+.22*fall)*f;
      this.rotation.set(lean*lot.dz*f,b.yaw+fall*(b.seed-.5)*.63,-lean*lot.dx*f);
      this.matrix.makeRotationFromEuler(this.rotation)
        .scale(this.vector.set(b.w*(1+fall*.12),b.h*scale,b.d*(1+fall*.12)))
        .setPosition(b.x+lot.dx*drift,b.y*scale,b.z+lot.dz*drift);
      mesh.setMatrixAt(index,this.matrix);
      mesh.instanceMatrix.addUpdateRange(index*16,16);
      mesh.instanceMatrix.needsUpdate=true;
      if(mesh.instanceColor!.getZ(index)<.5){
        mesh.instanceColor!.setZ(index,lot.start+1);
        mesh.instanceColor!.addUpdateRange(index*3,3);
        mesh.instanceColor!.needsUpdate=true;
      }
    }
  }

  update(time:number,ships:readonly ShipState[]){
    if(time===this.clock && this.total>0)return;
    this.clock=time;
    for(const s of ships){
      if(!grounded(s)||!s.alive||s.escaped)continue;
      const big=s.role==='reaper_capital';
      for(const side of [-1,1] as const)for(const front of [true,false]){
        const foot=walkerFoot(s,time,side,front,this.foot);
        if(foot.y<(big?.8:.15))this.hit(foot.x,foot.z,big?1.15:.35);
      }
      if(!big)this.hit(s.pos.x*10,s.pos.z*10,.37);
    }
    for(const lot of this.active){
      if(time<lot.start)continue;
      const t=Math.min(1,(time-lot.start)/lot.duration);
      this.pose(lot,t);
      if(t===1)this.active.delete(lot);
    }
  }
  dispose(){this.grid.clear();this.active.clear();this.dust.dispose();this.debris.dispose();}
}
