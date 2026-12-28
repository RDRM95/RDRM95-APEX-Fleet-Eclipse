import * as T from 'three';
import { GUARD_SPECS, type GuardKind } from '@/simulation/homeGuard';

/** The five silhouettes share a palette and an articulation rig. Authoring
 * coordinates are hundredths of the unit's nominal length. Local +Z is forward.
 * The moving pieces ride in the same instanced draw as the fixed armour. */
const chalk=0xe0edfa, pearl=0x9eafc2, hull=0x4d6176, dark=0x1a2533, black=0x080f19;
const cobalt=0x1753ac, ochre=0xe99a33, glass=0x153957;
const ice=0x6beaff, blue=0x238aff, stop=0xff5423, gold=0xffca64;
const sides=[-1,1];
const halfPi=Math.PI/2;

/** The base follows the hull, the head turns, and the emitters elevate.
 * Door and petal travel are encoded separately for the two vertical units. */
export const enum Joint { Base, Head, Arm, Slide, Port, Starboard }
class Kit {
  joint=Joint.Base;
  azimuth=0;
  private readonly positions:number[]=[];
  private readonly tones:number[]=[];
  private readonly parts:number[]=[];
  private readonly point=new T.Vector3();
  private readonly angles=new T.Euler();
  private readonly spin=new T.Matrix4();
  private readonly frame=new T.Matrix4();
  constructor(readonly lite:boolean) {}

  private apply(x:number,y:number,z:number,pitch:number,yaw:number,roll:number){
    this.frame.makeRotationFromEuler(this.angles.set(pitch,yaw,roll,'YXZ')).setPosition(x,y,z);
    if(this.azimuth)this.frame.premultiply(this.spin.makeRotationY(this.azimuth));
  }
  private vertex(x:number,y:number,z:number,tint:number){
    const p=this.point.set(x,y,z).applyMatrix4(this.frame);
    this.positions.push(p.x,p.y,p.z);
    this.tones.push((tint>>16)&255,(tint>>8)&255,tint&255,
      tint===ice||tint===blue||tint===gold||tint===stop?255:tint===glass?46:0);
    this.parts.push(this.joint);
  }
  /** Octagonal cross-sections, clipped corners, a smaller end cap and
   * optional fore/aft taper. Slender light strips stay simple rectangles. */
  plate(x:number,y:number,z:number,w:number,h:number,d:number,tint:number,
        bevel=0, pitch=0, yaw=0, roll=0, taper=1){
    this.apply(x,y,z,pitch,yaw,roll);
    const b=Math.min(bevel,h*.41,w*.41,d*.34);
    const a=w/2,e=h/2;
    const shape=b?[[a-b,e],[-a+b,e],[-a,e-b],[-a,-e+b],[-a+b,-e],[a-b,-e],[a,-e+b],[a,e-b]]:
      [[a,e],[-a,e],[-a,-e],[a,-e]];
    const count=shape.length;
    const cap=b&&!this.lite?b*.59:0;
    const corner=(i:number,end:number,lip=false)=>{
      const [px,py]=shape[i%count];
      const scale=end>0?taper:1;
      this.vertex(px*scale*(lip?1-cap/a:1),py*scale*(lip?1-cap/e:1),end*(d/2-(lip?0:cap)),tint);
    };
    for(let i=0;i<count;i++){
      corner(i,-1);corner(i+1,-1);corner(i,1);
      corner(i+1,-1);corner(i+1,1);corner(i,1);
      if(cap)for(const end of sides) {
        const j=end>0?i:i+1,k=end>0?i+1:i;
        corner(j,end);corner(k,end);corner(j,end,true);
        corner(k,end);corner(k,end,true);corner(j,end,true);
      }
    }
    for(let i=1;i<count-1;i++){
      corner(0,1,true);corner(i,1,true);corner(i+1,1,true);
      corner(0,-1,true);corner(i+1,-1,true);corner(i,-1,true);
    }
  }
  hub(x:number,y:number,z:number,rt:number,rb:number,h:number,tint:number,
      tilt=0,roll=0,segments=12){
    this.apply(x,y,z,tilt,0,roll);
    const n=this.lite?Math.min(segments,8):segments;
    const arc=(i:number,end:number)=>{
      const a=(i+.5)*Math.PI*2/n,r=end>0?rt:rb;
      this.vertex(Math.sin(a)*r,end*h*.5,Math.cos(a)*r,tint);
    };
    for(let i=0;i<n;i++){
      arc(i,-1);arc(i+1,-1);arc(i,1);
      arc(i+1,-1);arc(i+1,1);arc(i,1);
      if(i>0&&i<n-1){
        arc(0,1);arc(i,1);arc(i+1,1);
        arc(0,-1);arc(i+1,-1);arc(i,-1);
      }
    }
  }
  around(n:number,start:number,fn:(i:number)=>void){
    const save=this.azimuth;
    for(let i=0;i<n;i++){
      this.azimuth=start+i*2*Math.PI/n;
      fn(i);
    }
    this.azimuth=save;
  }
  build():T.BufferGeometry {
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    g.setAttribute('paint',new T.Uint8BufferAttribute(this.tones,4,true));
    g.setAttribute('joint',new T.Uint8BufferAttribute(this.parts,1));
    g.computeVertexNormals();
    return g;
  }
}

function hover(k:Kit,p:number){
  // Lift nacelles, an armoured band around the cockpit and split chin lamps.
  k.plate(0,13,-2,43,13,74,dark,5,0,0,0,.74);
  k.plate(0,17,1,39,9,80,pearl,3.5,.044,0,0,.74);
  k.plate(0,21,19,29,7,29,glass,2.8,.12,0,0,.72);
  k.plate(0,24,16,25,4,24,chalk,1.5,.105,0,0,.80);
  k.plate(0,26.2,15,5,.55,22,cobalt,0,.105);
  k.plate(0,21,-27,18,5,21,hull,1.8);
  k.plate(0,23.5,-27,15,1,18,black);
  for(let i=0;i<6;i++)k.plate(0,24.2,-34+i*2.7,13,.95,1.18,pearl,0,.23);
  k.plate(0,16,-39,31,12,6,dark,2);
  k.plate(0,16,-42,10,11,1.5,cobalt);
  k.plate(0,19,-43,6,1,.8,gold);
  k.plate(0,14,40,19,5,3,black,1);
  k.plate(0,14,41.6,9,1,1,ice);
  for(const s of sides){
    k.plate(s*21,11,-1,11,8,71,hull,3);
    for(const a of sides){
      const z=a*26;
      k.hub(s*26,6.5,z,10,7,3,dark,0,0,8);
      k.hub(s*26,5,z,7,6,1.2,blue,0,0,8);
      k.plate(s*26,11,z,17,9,40,black,3,0,0,-s*.065,.93);
      k.plate(s*26,15,z,18,9,46,chalk,3.4,.026,0,-s*.13,.81);
      k.plate(s*26,20,z-2,5,.9,37,cobalt,0,.03,0,-s*.13,.84);
      k.plate(s*34.55,12,z-5,1.3,6,24,dark,0,0,0,-s*.08);
      k.plate(s*35.3,12,z-5,.4,1.2,19,blue);
      if(!k.lite)for(let j=0;j<4;j++)k.plate(s*30,19.31,z-15+2.6*j,4,.85,1.1,hull,0,.02,0,-s*.13);
    }
    k.plate(s*26,13.5,49,11,5,1.8,dark,1);
    k.plate(s*26,14.5,50,9,1.9,.7,ice);
    k.plate(s*26,15,-49,12,1.6,1,stop);
    k.plate(s*18,21,-30,3,10,14,cobalt,1,.24);
    k.plate(s*18,25.4,-30,3.2,2.5,9,chalk,.5,.24);
    k.plate(s*11,16,-42,9,6,2,blue,.85);
    k.plate(s*11,16,-43.3,7,2,.6,ice);
    k.plate(s*12,22.7,-28,4,1,14,cobalt,0,.045);
    if(!k.lite)for(let j=0;j<2;j++)k.plate(s*26,20.41,34-j*2.7,5.1,.42,1.3,chalk,0,0,.27*s,-.13*s);
    k.plate(s*13,22,1,3,3,5,ochre);
  }
  k.hub(0,p-3,0,13,15,5,dark);
  k.joint=Joint.Head;
  k.hub(0,p,0,12,14,4,hull);
  k.plate(0,p+4,-10,24,10,20,chalk,4,0,0,0,.86);
  k.plate(0,p+9,-10,5,1,18,cobalt);
  k.plate(-8,p+12,-16,1,12,1,dark);
  k.plate(-8,p+18,-16,1.2,1.7,1.2,stop);
  for(const s of sides){
    k.hub(s*12,p+2,0,5,5,4,dark,0,halfPi,8);
    k.hub(s*14,p+2,0,3,3,1,cobalt,0,halfPi,8);
    k.hub(s*15,p+2,0,1.6,1.6,.65,ice,0,halfPi,8);
    k.plate(s*2.4,p+3,-20.4,5.8,1.05,1,cobalt,0,0,0,-s*.73);
  }
  k.joint=Joint.Slide;
  k.plate(0,p,10,13,8,27,black,3);
  for(const s of sides){
    k.plate(s*3.65,p,25,5,5,32,pearl,1.6);
    k.plate(s*2.95,p+2.51,25,1,.51,27,blue);
  }
  k.plate(0,p,40,13,6,6,cobalt,2);
  k.plate(0,p,43.2,10,4,1,black,1);
  k.plate(0,p,43.8,6,1.5,.5,ice);
}

function pedestal(k:Kit,p:number,fork:boolean){
  if(fork){
    k.around(4,Math.PI/4,()=>{
      k.plate(0,3,43,19,7,17,dark,2.5);
      k.plate(0,11,33,11,10,33,hull,3,.42);
      k.plate(0,15,32,12,6,33,chalk,2,.42,0,0,.79);
      k.plate(0,16.6,34,4,1,31,cobalt,0,.42);
      k.plate(0,8,45,14,3,9,pearl,1);
      k.plate(0,6,51,9,2,1,ochre);
      k.plate(0,3,51.6,9,1,.5,blue);
    });
  } else {
    k.hub(0,3,0,43,50,7,hull,0,0,12);
    k.hub(0,9,0,34,41,7,dark);
    k.around(6,0,(i)=>{
      k.plate(0,11,36,19,21,10,i%3?pearl:chalk,3,-.49,0,0,.94);
      k.plate(0,11,41,12,14,1.8,dark,0,-.49);
      k.plate(0,14,40.4,10,2,1.2,blue,0,-.49);
      if(!k.lite)for(let j=0;j<3;j++)k.plate(0,6.2+j*1.6,44-j*.84,9,.7,1.1,hull,0,-.49);
    });
  }
  k.hub(0,10,0,fork?22:30,fork?26:38,17,dark);
  k.hub(0,p-13,0,19,27,8,pearl);
  k.hub(0,p-10,0,20,20,7,black);
  k.hub(0,p-10,0,21,21,2,blue);
  k.joint=Joint.Head;
  k.hub(0,p-7,0,23,21,4,cobalt);
  for(const s of sides){
    k.plate(19*s,p-.6,-.5,9,24,25,chalk,3.6,-.11);
    k.hub(23*s,p,0,9,9,3,hull,0,halfPi);
    k.hub(25*s,p,0,7,7,2,dark,0,halfPi);
    k.hub(26*s,p,0,5,5,1,blue,0,halfPi);
    k.hub(27*s,p,0,3.6,3.6,2,black,0,halfPi);
    k.plate(19*s,p+10,-3,7,3,14,ochre,.8);
  }
}

function bastion(k:Kit,p:number){
  pedestal(k,p,false);
  // Two short, independent field throats and a central sight.
  k.joint=Joint.Arm;
  k.plate(0,p,-5,31,20,29,dark,6);
  k.plate(0,p+9,-10,29,8,19,chalk,3);
  k.plate(0,p+13,-10,11,2,16,cobalt);
  k.plate(0,p+11,2,10,6,10,glass,2);
  k.plate(0,p+11,7,6,2,.9,ice);
  k.joint=Joint.Slide;
  for(const s of sides){
    const x=s*9;
    k.plate(x,p,13,14,14,39,pearl,4.5,0,0,0,.83);
    k.plate(x,p+6,15,7,3,28,cobalt,1);
    k.plate(x,p+7.6,14,1.7,.85,20,blue);
    k.hub(x,p,37,4.8,6,31,dark,halfPi,0,8);
    for(let i=0;i<3;i++)k.hub(x,p,33+4*i,6.5,6.5,2,i===1?ice:hull,halfPi,0,8);
    k.plate(x,p,49,13,13,12,chalk,4,0,0,0,.85);
    k.hub(x,p,54,5,6,5,cobalt,halfPi,0,8);
    k.hub(x,p,56,4,4,2,dark,halfPi,0,8);
    k.hub(x,p,57,2.5,2.5,.6,ice,halfPi,0,8);
    k.plate(22*s,p+7,-18,9,8,19,hull,2);
    if(!k.lite)for(let i=0;i<4;i++)k.plate(s*22,p+11,-25+3*i,8,1.2,1.4,pearl);
  }
}

function artillery(k:Kit,p:number){
  pedestal(k,p,true);
  k.joint=Joint.Arm;
  k.plate(0,p,-6,29,25,38,hull,8);
  k.plate(0,p+4,-14,30,20,28,chalk,6,0,0,0,.88);
  k.plate(0,p+14,-15,12,1,25,cobalt);
  k.hub(0,p,-26,13,10,10,black,halfPi);
  k.hub(0,p,-31,7,7,2,blue,halfPi);
  for(const s of sides){
    k.plate(11*s,p+6,-22,4,11,16,cobalt,1.5);
    k.plate(8*s,p,16,8,15,28,dark,2);
    k.plate(8*s,p,17,9,16,14,pearl,3);
  }
  k.joint=Joint.Slide;
  // Open field spine with reinforced collars and luminous inner edges.
  for(const s of sides){
    k.plate(7.2*s,p,45,7,12,66,chalk,2.5,0,0,0,.69);
    k.plate(7.2*s,p+5.3,46,3,1.7,56,cobalt,0,.025);
    k.plate(4.1*s,p,45,2.2,6,61,blue);
    k.plate(3*s,p,45,.7,1,59,ice);
    k.plate(7.2*s,p,74,8,11,15,hull,2,0,0,0,.82);
    k.plate(4.5*s,p,79,3,5,7,ice,.7);
    if(!k.lite)for(let j=0;j<8;j++)k.plate((10.6-j*.066)*s,p,26+4.2*j,1,7,1.3,dark);
  }
  for(let i=0;i<3;i++){
    const z=29+16*i;
    k.plate(0,p,z,24,15,4,dark,5);
    k.plate(0,p,z+.25,25,16,1.5,i===2?ochre:cobalt,5);
    k.plate(0,p+8,z,6,1,1.7,ice);
  }
}

function silo(k:Kit,p:number){
  k.hub(0,1.5,0,46,50,4,hull,0,0,12);
  k.hub(0,5,0,35,39,7,dark);
  k.hub(0,8,0,24,26,3,cobalt,0,0,16);
  k.hub(0,9,0,21,21,3,blue,0,0,16);
  k.hub(0,9,0,18,19,3.1,black,0,0,16);
  k.hub(0,10.5,0,14,15,1.5,ice,0,0,16);
  k.around(8,Math.PI/8,(i)=>{
    k.plate(0,7,37,20,8,15,i%2?chalk:pearl,3,.13,0,0,1.14);
    k.plate(0,11.3,37,13,1,11,dark,0,.13);
    k.plate(0,12,40,11,1,1.4,ochre,0,.13);
    k.plate(0,11.9,36,12,1.1,1.1,blue,0,.13);
    k.plate(0,5,45,10,1,1,ice);
    if(i%2){
      k.plate(10,12,32,4,17,8,cobalt,1);
      k.plate(10,20,32,4,1.4,6,gold);
    }
  });
  k.plate(0,12,-37,26,16,13,dark,3);
  k.plate(0,20,-37,29,5,15,chalk,2);
  k.plate(0,17,-30,19,2,.8,ice);
  k.plate(-9,24,-37,1,16,1,hull);
  k.plate(-9,32,-37,1.5,1.5,1.5,stop);
  for(const s of sides){
    k.joint=s>0?Joint.Starboard:Joint.Port;
    k.plate(9.6*s,p+3,0,16.6,5,33,pearl,2);
    k.plate(9.6*s,p+5.4,0,14.6,2,29,chalk,.8);
    k.plate(15.3*s,p+6.1,0,2.5,1,28,cobalt);
    k.plate(2.1*s,p+5.3,0,1,1.1,26,blue);
    for(let j=0;j<3;j++)k.plate(8.4*s,p+6.6,j*6-6,8,.55,2,j===1?ochre:dark,0,-s*.45);
  }
}

function hades(k:Kit,p:number){
  // Three-bladed launch tower. The tall cooling vanes unfold on release.
  k.hub(0,3,0,43,50,7,hull);
  k.hub(0,10,0,29,40,9,dark);
  k.hub(0,14,0,28,29,3,blue);
  k.hub(0,16,0,29,30,4,pearl);
  k.hub(0,27,0,18,24,23,black);
  k.around(6,Math.PI/6,(i)=>{
    k.plate(0,11,36,16,17,12,i%2?pearl:chalk,3,-.36);
    k.plate(0,12,42,12,9,1.5,cobalt,0,-.36);
    k.plate(0,13,43,7,2,.8,ice,0,-.36);
    k.plate(0,23,24,9,20,7,hull,3,-.36);
    if(!k.lite)for(let j=0;j<3;j++)k.plate(0,21+3*j,29-j,6,1,1,ochre);
  });
  k.joint=Joint.Head;
  for(const s of sides){
    k.hub(15*s,p,0,11,11,8,hull,0,halfPi);
    k.hub(19*s,p,0,7,7,1.2,black,0,halfPi);
    k.hub(20*s,p,0,4,4,1.4,blue,0,halfPi);
  }
  k.plate(0,p+2,-16,20,12,9,dark,3);
  k.plate(0,p+3,-20,14,6,3,cobalt,1);
  k.plate(0,p+3,-22,9,1.4,.9,ice);
  k.joint=Joint.Arm;
  k.hub(0,43,0,12,16,39,cobalt);
  k.hub(0,61,0,10,13,14,black);
  k.hub(0,66,0,11,11,4,blue);
  k.hub(0,71,0,8,13,8,dark);
  k.hub(0,75,0,6,6,2,ice);
  k.joint=Joint.Port;
  k.around(3,0,()=>{
    k.plate(0,p+20,19,15,57,10,dark,3);
    k.plate(0,p+25,23,14,55,9,chalk,3,.065);
    k.plate(0,p+30,26.7,8,43,2,cobalt,.6,.065);
    k.plate(0,p+31,27.9,2,36,1,blue,0,.065);
    k.plate(0,p+53,20,13,8,9,pearl,2,.16);
    k.plate(0,p+55,24,8,2,2,stop,0,.16);
    k.plate(0,p+47,20,14.7,3,11,ochre,1,.08);
    for(const s of sides){
      k.plate(s*7,p+24,20,1.3,42,6,hull,.5);
      k.plate(s*7.8,p+30,19,.7,29,1.6,ice);
      if(!k.lite)for(let j=0;j<5;j++)k.plate(s*7.8,p+6+2*j,21,1,1,5,black);
    }
  });
}

export function guardModel(kind:GuardKind,lite:boolean){
  const k=new Kit(lite);
  const {pivotKm,lengthKm}=GUARD_SPECS[kind];
  ({rover:hover,bastion,artillery,silo,hades})[kind](k,100*pivotKm/lengthKm);
  return k.build();
}
