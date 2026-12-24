import * as T from 'three';
import type { OrbitQuality } from './vista';
import { sequence } from './field';

type Pt = [number,number,number];
const turn = Math.PI*2;
const slate=0x34485c, iron=0x61758c, navy=0x162839, shadow=0x0f1e32, bone=0xb8c6dc, silver=0x889cad;
const blue=0x184077, orange=0xc17533, cyan=0x75e6ff, amber=0xffb44c, white=0xcdeaff;
const at = (a:number, r:number, z:number, t=0):Pt => [r*Math.cos(a)-t*Math.sin(a),r*Math.sin(a)+t*Math.cos(a),z];

// Mipmapped hull maintenance panels. One local-space texture serves both
// mechanisms, so small vents resolve to plain alloy as the fleet pulls back.
function plating() {
  const side=256, data=new Uint8Array(side*side*4);
  const rng=sequence(84371);
  for(let row=0;row<8;row++) {
    const scroll=Math.floor(rng()*side);
    for(let col=0;col<side;) {
      const w=Math.min(side-col,18+Math.floor(rng()*46));
      const tint=147+Math.floor(104*rng());
      const vent=rng()>.67, stripe=rng()>.73;
      for(let y=0;y<32;y++) for(let x=0;x<w;x++) {
        let v=tint;
        if(x===0 || y===0) v=43;
        else if(x===1 || y===1) v=255;
        else if(vent && x>6 && x<w-6 && y>5 && y<19) v=y%3===0?111:34;
        else if(stripe && x>4 && x<w-4 && y>23 && y<27) v=81;
        else if((x===3||x===w-4)&&(y===4||y===28))v=61;
        const i=4*((row*32+y)*side+(col+scroll+x)%side);
        data[i]=data[i+1]=data[i+2]=v;data[i+3]=255;
      }
      col+=w;
    }
  }
  const map=new T.DataTexture(data,side,side);
  map.wrapS=map.wrapT=T.RepeatWrapping;
  map.generateMipmaps=true;
  map.minFilter=T.LinearMipmapLinearFilter;
  map.magFilter=T.LinearFilter;
  map.needsUpdate=true;
  return map;
}

// Build radial lofts directly in two independent buffers per mechanism.
// Wide habitable torus and fixed docking spindle rotate independently.
class Hull {
  private xyz:number[]=[];
  private rgb:number[]=[];
  private indices:number[]=[];
  private tint=new T.Color();

  private quad(p:Pt,q:Pt,s:Pt,t:Pt,colour:number,scale=1) {
    const i=this.xyz.length/3;
    this.xyz.push(...p,...q,...s,...t);
    const {r,g,b}=this.tint.setHex(colour);
    for(let j=0;j<4;j++) this.rgb.push(r*scale,g*scale,b*scale);
    this.indices.push(i,i+1,i+2,i+2,i+3,i);
  }

  // Revolve a cross-section about the docking axis. The final field of
  // each vertex colours the strip leading to the next vertex.
  lathe(profile:Pt[],steps:number,start=0,arc=turn) {
    for(let i=0;i<steps;i++) {
      const a=start+arc*i/steps,b=start+arc*(i+1)/steps;
      for(let j=0;j+1<profile.length;j++) {
        const [r,z,paint]=profile[j], [outer,end]=profile[j+1];
        this.quad(at(a,r,z),at(b,r,z),at(b,outer,end),at(a,outer,end),paint,i%6===0?.84:1);
      }
    }
    // Fan triangulate a convex end cap on each segmented shroud.
    if(arc!==turn) for(const a of [start,start+arc]){
      const i=this.xyz.length/3;
      const {r,g,b}=this.tint.setHex(navy);
      for(let j=0;j<profile.length-1;j++) {
        this.xyz.push(...at(a,profile[j][0],profile[j][1]));
        this.rgb.push(r,g,b);
        if (j>1) this.indices.push(i,i+j-1,i+j);
      }
    }
  }
  band(r:number,z:number,width:number,paint:number,steps=120) {
    this.lathe([[r,z-width*.5,paint],[r,z+width*.5,paint]],steps);
  }
  wing(a:number,r:number,z:number,w:number,h:number,R:number,Z:number,W:number,H:number,paint:number,trim=iron,t=0,T=t) {
    const end=(x:number,y:number,b:number,d:number,u:number) =>
      [at(a,x,y-d,u-b),at(a,x,y-d,u+b),at(a,x,y+d,u+b),at(a,x,y+d,u-b)];
    const root=end(r,z,w,h,t),tip=end(R,Z,W,H,T);
    for(let i=0;i<4;i++) {
      const j=(i+1)%4;
      this.quad(root[i],root[j],tip[j],tip[i],i%2?trim:paint);
    }
    this.quad(root[3],root[2],root[1],root[0],trim);
    this.quad(tip[0],tip[1],tip[2],tip[3],trim);
  }
  finish(name:string,map?:T.Texture) {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color',new T.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.indices);
    if(map){
      g.computeVertexNormals();
      const normals=g.getAttribute('normal');
      const uv=new Float32Array(normals.count*2);
      for(let i=0;i<normals.count;i++){
        const x=Math.abs(normals.getX(i)),y=Math.abs(normals.getY(i)),z=Math.abs(normals.getZ(i));
        const axis=x>y&&x>z?0:y>z?1:2;
        uv[i*2]=this.xyz[3*i+(axis+1)%3]/58;
        uv[i*2+1]=this.xyz[3*i+(axis+2)%3]/58;
      }
      g.setAttribute('uv',new T.BufferAttribute(uv,2));
    }
    g.computeBoundingSphere();
    const props={vertexColors:true,side:T.DoubleSide};
    const m = map ? new T.MeshStandardMaterial({...props,map,metalness:.32,roughness:.56,emissive:0x0f1a2c})
      : new T.MeshBasicMaterial(props);
    const mesh=new T.Mesh(g,m);
    mesh.name=name;
    return mesh;
  }
}

/** APEX interpretation of the Alliance high command. Fixed gantries and
 * a transfer collar service the rotating torus without crossing its path. */
export function makeArcturus(quality:OrbitQuality) {
  const ring=new Hull(), strips=new Hull(), dock=new Hull(), guides=new Hull();
  const random=sequence(0x8a174);
  const fine=quality==='high'||quality==='ultra';
  const segments=fine?168:96;
  ring.lathe([[137,-18,iron],[143,-25,slate],[166,-25,silver],[176,-17,navy],[176,17,silver],
    [166,25,slate],[143,25,iron],[137,18,shadow],[137,-18,shadow]],segments);
  for(const sign of [-1,1]){
    strips.band(136.9,sign*12,1.2,cyan,segments);
    strips.band(176.1,sign*11,1.6,amber,segments);
    strips.lathe([[141,sign*25.2,white],[143,sign*25.2,white]],segments);
    strips.lathe([[162,sign*25.2,cyan],[163,sign*25.2,cyan]],segments);
    ring.lathe([[113,sign*20,navy],[116,sign*22,iron],[119,sign*20,slate],[119,sign*17,navy],
      [113,sign*17,navy],[113,sign*20,navy]],segments);
    strips.band(112.85,sign*18.9,.8,amber,segments);
  }
  for(let i=0;i<24;i++){
    const a=turn*i/24;
    const trim=i%3===1?blue:i%6===0?orange:silver;
    ring.lathe([[145,-25,slate],[149,-30,slate],[166,-30,silver],[183,-16,shadow],
      [183,16,silver],[166,30,slate],[149,30,slate],[145,25,navy],[145,-25,navy]],6,a+.02,turn/24-.04);
    ring.wing(a,112,0,4,22,185,0,3.2,16,iron,navy);
    // Continuous dark window slot, lit deck numbers and interleaved
    // refractory leaves break up the smooth outer skin at close range.
    for(const sign of [-1,1]) {
      const arc=turn/24-.061;
      ring.lathe([[182,sign*4,navy],[187,sign*5,trim],[187,sign*12,iron],[182,sign*15,shadow],
        [182,sign*4,shadow]],4,a+.03,arc);
      strips.lathe([[183.3,sign*1,white],[183.3,sign*2.1,white]],5,a+.04,arc-.02);
      strips.lathe([[151,sign*30.05,cyan],[152,sign*30.05,cyan]],6,a+.036,arc-.012);
      ring.wing(a+.133,148,sign*28,3,3,184,sign*18,2.5,3,bone,slate);
      for(let j=0;j<(fine?4:2);j++) {
        const b=a+.041+j*(fine ? .046 : .089);
        const c=sign*(32+random()*1.5);
        const colour=random()<.3?iron:silver;
        ring.wing(b,154,sign*30,2.1,1,165,c,2.3,1.7,colour,slate);
        strips.wing(b,186.89,sign*8,.65,.72,187.3,sign*8,.65,.72,cyan,j===0?amber:cyan);
      }
    }
    if(i%3===0) {
      // Paired spoke trusses feed different levels of the concourse.
      for(const sign of [-1,1]) {
        ring.wing(a,31,sign*32,10,6,142,sign*12,6,8,silver,slate,0,sign*12);
        ring.wing(a,66,sign*26,7,4,116,sign*20,4,6,bone,blue,sign*4,-sign*7);
        strips.wing(a,42,sign*37,.72,.68,135,sign*21,.62,.44,cyan,cyan,sign,sign*10);
      }
      ring.wing(a,178,0,11,22,204,0,6,14,blue,silver);
      strips.wing(a,204,1,4,.7,204.6,1,4,.7,amber,amber);
    }
    const lots=fine?12:5;
    for(let j=0;j<lots;j++) {
      const b=a+(j+.5)/lots*turn/24;
      const z=(random()-.5)*12;
      const r=127-random()*10;
      ring.wing(b,137.2,z,1.25,3,r,z,1.08,2.2,slate,iron);
      strips.wing(b,r-.25,z,.8,.64,r-.4,z,.8,.64,random()<.7?white:amber,white);
      for(const sign of [-1,1]){
        const tint=random()<.47?amber:cyan;
        strips.wing(b,149.4,sign*30.24,1,.22,152.4,sign*30.24,1,.22,tint,tint);
      }
    }
  }
  // Fixed habitat transfer cylinder, blue personnel decks and two
  // independent groups of service berths for ships arriving from Sol.
  dock.lathe([[.5,-138,navy],[11,-138,silver],[18,-119,slate],[18,-74,blue],[28,-71,iron],
    [28,-59,bone],[33,-54,navy],[33,-38,iron],[42,-34,blue],[42,34,iron],[33,38,navy],
    [33,54,bone],[28,59,iron],[28,74,navy],[19,85,silver],[18,121,bone],[13,134,iron],
    [8,147,blue],[.5,147,navy]],48);
  for(const sign of [-1,1]) {
    guides.band(33.14,sign*44,2.2,cyan,48);
    guides.band(28.18,sign*68,1.2,amber,48);
    for(const z of [91,106,119]) {
      dock.lathe([[17,sign*(z-3),navy],[21,sign*(z-2),iron],[21,sign*(z+2),slate],
        [17,sign*(z+3),shadow],[17,sign*(z-3),navy]],40);
      guides.band(21.15,sign*z,1.3,z===119?amber:cyan,40);
    }
    for(let j=0;j<6;j++) {
      const a=j*turn/6+.21*sign;
      const end=j%2===0?137:89;
      dock.wing(a,20,sign*67,12,11,end,sign*83,5,6,navy,iron);
      dock.wing(a,32,sign*43,6,3,end-13,sign*82,3,3,blue,iron);
      for(let m=0;m<4;m++){
        const t=(m+.5)/4, x=32+(end-32)*t;
        dock.wing(a,x-4,sign*(68+17*t),11-5*t,10-2*t,x+4,sign*(70+17*t),11-5*t,10-2*t,
          m===3?blue:m===1?silver:iron,slate);
      }
      dock.wing(a,18,sign*108,4,17,23,sign*105,2,13,bone,blue);
      guides.wing(a,30,sign*80,.85,.33,end,sign*89,.6,.31,cyan,cyan);
      for(const side of [-1,1]) {
        dock.wing(a,end-13,sign*88,2.8,9,end+13,sign*98,2.3,8,silver,navy,side*5,side*12);
        guides.wing(a,end+13,sign*103,1.6,2,end+14,sign*103,1.6,2,amber,amber,side*12);
      }
      const mast=sign*(126+45*random());
      dock.wing(a,12,sign*125,.92,9,11,mast,.35,4,slate,iron);
      guides.wing(a,11,mast+sign*4,.78,.5,12,mast+sign*4,.76,.48,amber,amber);
    }
  }
  const group=new T.Group(), rotor=new T.Group();
  group.name='Arcturus Station';
  rotor.name='Habitation torus';
  const map=plating();
  rotor.add(ring.finish('Rotating districts',map),strips.finish('Transit lines'));
  group.add(rotor,dock.finish('Fleet command spindle',map),guides.finish('Dock approaches'));
  group.position.set(-495,-170,-1180);
  group.quaternion.setFromUnitVectors(new T.Vector3(0,0,1),new T.Vector3(.69,.68,.19).normalize());
  return {group,setTime:(seconds:number)=>{rotor.rotation.z=turn*seconds/145;}};
}
