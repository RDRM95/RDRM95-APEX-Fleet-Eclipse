import * as T from 'three';
import { Joint } from './guardModels';
import { HALO_ROVERS } from '@/simulation/groundPlan';

/**
 * Original Vancouver field designs. Dimensions use the same 100-unit,
 * +Z-forward local frame as the Home Guard, with Y=0 at street level.
 * Detail, glazing, markings and lamps all share one indexed draw per type.
 */
export type ExpeditionVehicle = keyof typeof HALO_ROVERS;
type Point=[number,number,number];
type Section=[x:number,y:number,z:number,width:number,height:number,bank?:number];
const sides=[-1,1];
const tau=2*Math.PI;
const enum Finish { Paint=0, Glass=48, Satin=132, Lamp=255 }
const ox=0x10181d, steel=0x43525b, metal=0x829099;
const pine=0x434c39, drab=0x748153, moss=0x939e70, ivory=0xe1e5d4;
const orange=0xffa53c, cream=0xffe5b2, red=0xff4222;
const midnight=0x181631, royal=0x443681, iris=0x775499, lake=0x303e79;
const lilac=0xc2a0ff, ion=0x56d9ff, azure=0x417aff;

class Skin {
  private readonly vertices:number[]=[];
  private readonly colours:number[]=[];
  private readonly joints:number[]=[];
  private readonly faces:number[]=[];
  private readonly frame=new T.Matrix4();
  private readonly turn=new T.Quaternion();
  private readonly v=new T.Vector3();
  private readonly offset=new T.Vector3();
  private readonly scale=new T.Vector3();
  private readonly cube=new T.BoxGeometry(1,1,1);
  private readonly hub=new Map<number,T.CylinderGeometry>();
  part=Joint.Base;
  constructor(readonly lite:boolean){}
  private put(x:number,y:number,z:number,c:number,f:Finish){
    this.vertices.push(x,y,z);
    this.colours.push((c>>16)&255,(c>>8)&255,c&255,f);
    this.joints.push(this.part);
  }
  private stamp(shape:T.BufferGeometry,c:number,f:Finish){
    const start=this.joints.length;
    this.frame.compose(this.offset,this.turn,this.scale);
    const xyz=shape.getAttribute('position');
    for(let i=0;i<xyz.count;i++){
      const v=this.v.fromBufferAttribute(xyz,i).applyMatrix4(this.frame);
      this.put(v.x,v.y,v.z,c,f);
    }
    const indices=shape.index!.array;
    for(const i of indices)this.faces.push(start+i);
  }
  box(x:number,y:number,z:number,w:number,h:number,d:number,c:number,
      pitch=0,yaw=0,roll=0,f=Finish.Paint){
    this.offset.set(x,y,z);this.scale.set(w,h,d);
    this.turn.setFromEuler(new T.Euler(pitch,yaw,roll,'YXZ'));
    this.stamp(this.cube,c,f);
  }
  link(a:Point,b:Point,r:number,c:number,n=6,f=Finish.Satin){
    const v=this.v.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    this.scale.set(r,v.length(),r);
    this.turn.setFromUnitVectors(T.Object3D.DEFAULT_UP,v.normalize());
    this.offset.set((a[0]+b[0])/2,(a[1]+b[1])/2,(a[2]+b[2])/2);
    const sides=this.lite?Math.min(n,8):n;
    let shape=this.hub.get(sides);
    if(!shape)this.hub.set(sides,shape=new T.CylinderGeometry(1,1,1,sides));
    this.stamp(shape,c,f);
  }
  /** A swept section can be a rounded spine, a lens or a fine strip of
   * light. The Covenant uses changing bank angles to curl the tips inward. */
  shell(sections:Section[],c:number,n=12,f=Finish.Satin,exponent=1){
    const count=this.lite?Math.max(5,Math.ceil(n*.6)):n;
    const start=this.joints.length;
    const curve=(x:number)=>Math.sign(x)*Math.pow(Math.abs(x),exponent);
    for(let j=0;j<sections.length;j++){
      const [x,y,z,w,h,bank=0]=sections[j],co=Math.cos(bank),sn=Math.sin(bank);
      for(let i=0;i<count;i++){
        const t=tau*i/count;
        const a=curve(Math.cos(t))*w/2,b=curve(Math.sin(t))*h/2;
        this.put(x+a*co-b*sn,y+b*co+a*sn,z,c,f);
        const u=start+j*count+i,v=start+j*count+(i+1)%count;
        if(j>0)this.faces.push(u-count,v-count,u,u,v-count,v);
      }
    }
    const end=start+(sections.length-1)*count;
    for(let i=1;i<count-1;i++)this.faces.push(start,start+i+1,start+i,end,end+i,end+i+1);
  }
  /** The outer edge has an inset channel bordered by two shoulders.
   * Sweep the full section as a single surface so the running lights,
   * dark underside and coloured plates meet without coplanar flicker. */
  arch(rings:Section[],side:number){
    const cross:[number,number,number,Finish?][]=[
      [1.02,.15,royal],[1.03,.29,royal],[1,.34,midnight],
      [.99,.36,ion,Finish.Lamp],[.98,.49,ion,Finish.Lamp],
      [1.01,.53,midnight],[1.01,.57,royal],[.97,.73,iris],
      [.8,.95,iris],[.53,1.12,iris],[.18,1.18,iris],[.09,1.17,iris],
      [.06,1.11,lake],[.03,1.1,midnight],[-.02,1.14,royal],
      [-.3,1.06,royal],[-.68,.82,lake],[-.86,.5,lake],
      [-.87,.32,midnight],[-.85,.28,lilac,Finish.Lamp],[-.85,.14,lilac,Finish.Lamp],
      [-.92,.11,midnight],[-.99,-.11,royal],[-.91,-.62,midnight],
      [-.65,-1.04,midnight],[-.33,-1.29,lake],[.12,-1.38,lake],
      [.67,-1.13,midnight],[.93,-.74,midnight],[1.04,-.27,midnight],
    ];
    if(side<0)cross.reverse();
    const start=this.joints.length,n=cross.length;
    for(let j=0;j<rings.length;j++){
      const [x,y,z,w,h,roll=0]=rings[j],co=Math.cos(roll),sn=Math.sin(roll);
      for(let i=0;i<n;i++){
        const [u,v,colour,coat=Finish.Satin]=cross[i];
        const a=u*w*.5*side,b=v*h*.5;
        this.put(x+a*co-b*sn,y+b*co+a*sn,z,colour,coat);
        const p=start+j*n+i,q=start+j*n+(i+1)%n;
        if(j>0)this.faces.push(p-n,q-n,p,p,q-n,q);
      }
    }
    const end=start+(rings.length-1)*n;
    for(let i=1;i<n-1;i++)this.faces.push(start,start+i+1,start+i,end,end+i,end+i+1);
  }
  build(){
    this.cube.dispose();
    for(const cylinder of this.hub.values())cylinder.dispose();
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.vertices,3));
    g.setAttribute('paint',new T.Uint8BufferAttribute(this.colours,4,true));
    g.setAttribute('joint',new T.Uint8BufferAttribute(this.joints,1));
    g.setIndex(this.faces);g.computeVertexNormals();
    return g;
  }
}

function wheel(k:Skin,s:number,z:number){
  // Recessed hubs, a separate sidewall and tread blocks reaching ground.
  const x=s*20.25, y=10.7;
  const layer=(a:number,b:number,r:number,c:number,n=20)=>
    k.link([x+s*a,y,z],[x+s*b,y,z],r,c,n);
  layer(-4.5,4.5,k.lite?10.7:10,0x181c21);
  layer(4.35,5,8.7,0x27292c);
  layer(4.95,5.4,6.3,metal,14);
  layer(5.3,5.7,5.6,pine,14);
  layer(5.6,6,3,steel,10);
  if(k.lite)return;
  layer(5.94,6.28,2.1,moss,10);
  for(let i=0;i<18;i++){
    const t=i*tau/18,co=Math.cos(t),sn=Math.sin(t);
    k.box(x,y+10*co,z+10*sn,9.4,1.35,2.86,i%2?0x242a2d:0x2c3031,t,(i%2?-.13:.13)*s,0,Finish.Satin);
    if(i%3===0){
      k.box(x+s*5.76,y+4.2*co,z+4.2*sn,.32,1.8,1.86,ox,t,0,0,Finish.Satin);
      k.box(x+s*6.1,y+3.35*co,z+3.35*sn,.53,.68,.68,ivory,t,0,0,Finish.Satin);
    }
  }
}

function kestrel(k:Skin,p:number){
  // A short-wheelbase scout with a raised observation cell between the
  // axles. The lower armoured tub stays narrower than the tyre track.
  k.box(0,10,0,23,7,83,ox);
  k.box(0,14,0,29,7,89,pine);
  k.box(0,16,-6,31,5,69,drab);
  k.box(0,18,32,27,7,28,moss,.19);
  k.box(0,19.55,30,12,6,26,drab,.19);
  k.box(0,18,-31,26,6,27,pine,-.06);
  k.box(0,12,46,28,5,6,steel);
  k.box(0,15.5,46.8,15,4,2,ox);
  k.box(0,10.7,49,16,3,2,pine,-.18);
  k.box(0,12,-46,31,5,5,steel);
  k.box(0,16,-44,23,6,4,drab);
  k.box(0,14,-48,8,3,3,ox);
  for(let i=0;i<4;i++){
    k.box(0,14.15+i*.91,48,13,.26,.55,metal);
    k.box(0,21.18,-38+i*3,16,1,1.65,steel,-.11);
  }
  // Sloped tinted canopy and armour pillars, bounded by an external cage.
  k.shell([[0,21,-18,25,8],[0,25,-11,27,14],[0,25,11,27,14],[0,21,24,21,3]],
    0x0d242c,12,Finish.Glass,.38);
  k.box(0,26.7,16.7,20.5,.9,15.7,0x132936,.748,0,0,Finish.Glass);
  k.box(0,32,0,25.2,2.3,25,drab);
  k.box(0,32.8,0,22,1.8,22,moss);
  for(const s of sides){
    for(const axle of sides){
      const z=30*axle;
      k.link([s*8,8,z],[s*20,10,z],2.1,steel);
      k.link([s*11,19,z-3],[s*19,10,z+2],1,moss);
      wheel(k,s,z);
      k.box(s*18.4,22.9,z,12,2.4,16,drab,.036*axle,0,-s*.09);
      for(const end of sides)
        k.box(s*18.1,20.1,z+end*11.3,11.5,2.25,9.1,pine,end*.65,0,-s*.08);
      k.box(s*18.4,24,z-2*axle,11.8,.5,2,ivory,.036*axle,0,-s*.09);
    }
    k.box(s*13,15.8,42.4,7.6,7,8,pine,.18,s*.25);
    k.box(s*9,10,47,6,7,3,steel,-.22);
    k.link([s*9.5,15,47],[s*17.2,15,46],1.05,ox);
    k.box(s*12.1,17,45.2,7,4.4,4,ox,.16,s*.18);
    k.box(s*11.3,17,47.45,4.6,1.6,.64,cream,0,s*.18,0,Finish.Lamp);
    k.box(s*14.58,16.8,46.91,1.3,2.15,.65,orange,0,s*.18,0,Finish.Lamp);
    k.box(s*14.7,14,-40.7,8,9,6,pine,-.19,-s*.24);
    k.box(s*15.2,17,-44,8,5,3,ox);
    k.box(s*15,17.15,-45.8,6,1.7,.5,red,0,0,0,Finish.Lamp);
    k.box(s*14,17,0,7.8,11.5,27,drab,0,0,-s*.15);
    k.box(s*14.6,22.8,3,4.5,1.2,21,ox,0,0,-s*.1);
    k.box(s*17.87,19.15,0,1,4,24,moss,0,0,-s*.15);
    k.box(s*17.9,14,0,1,2.2,23,pine);
    k.link([s*12,20,23],[s*11.3,32.3,11],1.12,steel);
    k.link([s*11.3,32.3,11],[s*11.3,32.3,-12],1.15,steel);
    k.link([s*11.3,32.3,-12],[s*14,16,-25],1.28,steel);
    k.link([s*13,32.3,-1],[s*16,21,-2],1.3,pine);
    k.box(s*13,23,-14,3,8,6,pine,-.4);
    k.box(s*13.1,30,-9,2,3,8,moss);
    k.box(s*10.9,32.1,12.2,2.2,1.72,2.3,orange,.18,0,0,Finish.Lamp);
    k.link([s*17,10,-13],[s*17,10,13],.9,steel);
    k.box(s*10.7,22.9,-33,6,5.8,16,drab);
    k.box(s*11.1,24,-33,4.8,4.3,13,moss);
    if(!k.lite){
      for(const u of sides){
        k.box(s*11,24,-33+u*4,5.4,5.2,1.5,ox);
        k.box(s*18.65,19,8+u*1.8,.6,4,1.8,ivory,.33,0,-s*.15);
        k.link([s*13,11,10*u],[s*18,10,10*u],.75,steel);
      }
      for(let i=0;i<4;i++){
        k.box(s*7.7,21.8-i*.48,24+i*2.5,4.1,.74,1.53,ox,.19);
        k.box(s*18.5,18,-10+i*1.5,.71,3.2,.81,pine,.24,0,-s*.15);
      }
      k.link([s*11,24,18],[s*17.4,26.6,14.7],.42,steel);
      k.box(s*17.5,27.2,14.8,3.4,2.6,1.55,pine,0,-s*.35);
      k.box(s*17.5,27.2,14,2.7,2.05,.25,metal,0,-s*.35);
      k.link([s*5,12,48.75],[s*5,8.25,48],.68,orange);
      k.link([s*6,12,-48],[s*6,8,-48],.68,orange);
      // Vehicle number 27, built into the door instead of a decal atlas.
      const stencil=(z:number,y:number,w:number,h:number)=>
        k.box(s*(18.52+.15*y),19.2+y,1.35-s*z,.17,h,w,ivory,0,0,-s*.15,Finish.Satin);
      for(const y of [-1.54,0,1.54])stencil(-1.65,y,2.36,.63);
      stencil(-.8,.77,.65,1.58);stencil(-2.5,-.77,.65,1.58);
      stencil(1.41,1.54,2.32,.63);stencil(2.23,0,.65,3.4);
    }
  }
  k.link([0,21,24.3],[0,32.9,11.5],.83,steel);
  k.box(0,32.7,12.2,23,.81,3.2,pine,.06);
  k.link([-12,32,11],[12,32,11],1.25,pine);
  k.link([-12,32,-12],[12,32,-12],1.25,pine);
  k.link([-12.8,24,-30],[-13.4,42,-34],.24,ox);
  k.link([12.8,24,-30],[13.4,36,-34],.24,ox);
  k.link([0,p-5,0],[0,p-1,0],9.8,steel,12);
  k.part=Joint.Head;
  k.link([0,p-1,0],[0,p+2,0],9,pine,12);
  k.box(0,p+1,-5,16,6.5,12,drab,.12);
  k.box(0,p+4,-4,10,2,9,moss,.12);
  k.box(0,p+1,-11.06,10,3.56,.7,ox,.12);
  for(const s of sides)k.box(s*2.6,p+1.15,-11.6,3,.7,.38,orange,.12,0,0,Finish.Lamp);
  for(const s of sides){
    k.link([s*6,p,0],[s*9.3,p,0],3.6,metal,8);
    k.link([s*8.8,p,0],[s*9.5,p,0],2.1,pine,8);
  }
  k.part=Joint.Slide;
  k.box(0,p,6,9,4,14,steel);
  k.box(0,p,15,6.6,4.6,12,drab);
  k.box(0,p,27,3.1,2.8,26,steel);
  k.box(0,p,40,4.5,3.8,8,ox);
  k.box(0,p,44,2,1.46,.32,orange,0,0,0,Finish.Lamp);
  k.box(3.4,p+2.1,11,3,3.1,4,ox);
  k.box(3.4,p+2.1,13.1,2.4,1.8,.3,cream,0,0,0,Finish.Lamp);
}

// A subdivision pass smooths the outer wing without softening the edges
// of the overlapping shells. End sections stay fixed at the design length.
function faired(sections:Section[]){
  const out:Section[]=[sections[0]];
  for(let i=1;i<sections.length;i++){
    const a=sections[i-1],b=sections[i];
    for(const f of [.25,.75])out.push(a.map((v,j)=>(v??0)*(1-f)+(b[j]??0)*f) as Section);
  }
  out.push(sections[sections.length-1]);
  return out;
}

function veil(k:Skin,p:number){
  // A low lenticular hull suspends two curls of ceramic around a visible
  // gap. Arcs overlap the central body only at their rear roots.
  k.shell([[0,15,-50,3,1],[0,14,-46,15,5],[0,14,-36,27,11],[0,13,-20,40,14],
    [0,13,0,37,12],[0,15,13,30,12],[0,16,26,16,7],[0,16,32,2,1]],midnight,16);
  k.shell([[0,12,-34,8,3],[0,7,-24,21,5],[0,6,-4,23,4],[0,8,9,18,3],[0,15,23,2,1]],azure,12,Finish.Lamp);
  k.shell([[0,15,-45,5,1],[0,16,-40,17,6],[0,17,-28,30,10],[0,18,-12,38,12],
    [0,17,1,37,14],[0,17,17,27,13],[0,17,28,14,8],[0,17,34,2,1]],royal,16);
  k.shell([[0,18,-34,2,1],[0,21,-25,15,6],[0,23,-12,24,11],[0,24,0,29,10],
    [0,21,16,22,12],[0,19,22,14,6],[0,18,27,1,1]],0x1d3059,16,Finish.Glass);
  k.shell([[0,17,-49,1,1],[0,21,-43,7,3],[0,25,-28,13,5],[0,28,-13,15,4],
    [0,29,-6,9,3],[0,29,0,1,1]],iris,12);
  for(const s of sides){
    // Each section gives centre, width, thickness and roll. The change
    // in cant lets the wing retain its silhouette at street level.
    const profile:Section[]=[
      [s*7,20,-43,2,2,s*.5],[s*12,21,-36,10,5,s*.4],[s*17,20,-28,16,9,s*.31],
      [s*23,17,-19,19,12,s*.04],[s*30,14,-7,17,12,-s*.38],[s*33,13,5,13,10,-s*.59],
      [s*32,13,18,11,9,-s*.74],[s*28,13,33,13,10,-s*.76],[s*23,14,43,13,10,-s*.65],
      [s*20,16,48,9,7,-s*.52],[s*19,16.6,49.6,5.1,4.8,-s*.44],[s*18,17,50,.28,.17,-s*.38],
    ];
    k.arch(k.lite?profile:faired(profile),s);
    // Pale inner sweep, indigo outer mass, three bright windows within.
    k.shell([[s*5,21,-31,1,1],[s*15,24,-19,7,4,-s*.4],[s*18,22,-9,7,6,-s*.7],
      [s*17,19,3,6,8,-s*.8],[s*15,17,16,5,7,-s*.92],[s*12,16,26,4,4,-s*.6],
      [s*9,17,29,1,1]],lake,10);
    k.shell([[s*10,20,-26,1,1],[s*15,21,-15,3,3],[s*16,20,0,3,2],
      [s*13,19,19,3,2],[s*9,18,27,1,1]],lilac,8,Finish.Lamp);
    k.shell([[s*12,20,-37,3,3],[s*21,16,-26,6,6],
      [s*25,12,-17,5,5],[s*26,10,-9,1,1]],azure,10,Finish.Lamp);
    k.shell([[s*6,15,-47,7,6],[s*7,16,-44,11,9],[s*10,15,-37,12,9],
      [s*11,12,-31,3,2]],midnight,10);
    for(const h of [14,16])k.shell([[s*6,h,-47.7,5,.78],[s*6,h,-46,6,1.15],[s*6,h,-44,1,1]],lilac,8,Finish.Lamp);

    if(!k.lite){
      for(let i=0;i<3;i++){
        const x=s*(11.7-.91*i),y=22.5-i*.71,z=12+i*3;
        k.shell([[x,y,z,.4,.4],[x,y,z+.7,1.8,1.3],[x,y-.4,z+2,.5,.4]],ion,7,Finish.Lamp);
      }
    }
  }
  // The centre crest turns separately from the wings. The luminous
  // channel rises with the aim and retracts briefly on the firing beat.
  k.part=Joint.Head;
  k.shell([[0,p-3,-13,2,2],[0,p-2,-9,14,7],[0,p-2,0,19,8],[0,p-2,8,13,7],[0,p-2,11,2,2]],midnight,12);
  for(const s of sides)k.shell([[s*3,p,-11,1,1],[s*7,p,-4,6,6],[s*7,p,4,6,5],
    [s*4,p,10,1,1]],iris,10);
  k.part=Joint.Slide;
  k.shell([[0,p,-11,2,2],[0,p+2,-4,11,9],[0,p+1,6,9,7],[0,p,23,5,4],
    [0,p,37,4,4],[0,p,43,1,1]],royal,12);
  k.shell([[0,p+4,-5,1,1],[0,p+5.4,0,2,2],[0,p+3.78,12,1.82,1.53],
    [0,p+1.88,26,1,1]],lilac,7,Finish.Lamp);
  k.shell([[0,p,21,1,1],[0,p,34,3.6,3.6],[0,p,41,4,4],[0,p,44,1,1]],ion,10,Finish.Lamp);
  for(const s of sides)k.shell([[s*3,p,1,1,1],[s*5,p,11,5,4],[s*4,p+1,24,4,3],
    [s*2.7,p+1,38,2.5,2],[s*2,p,43,1,1]],iris,8);
}

export function expeditionVehicle(type:ExpeditionVehicle,lite:boolean){
  const model=new Skin(lite);
  const spec=HALO_ROVERS[type];
  (type==='unsc'?kestrel:veil)(model,100*spec.pivotKm/spec.lengthKm);
  return model.build();
}
