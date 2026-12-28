import * as T from 'three';
import type { GroundPlan } from '@/simulation/groundPlan';
import type { ShipState } from '@/simulation/types';
import { KM, M } from './geometry';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';

// A position is one simulation unit. These offsets are metres along the
// barricade, distance behind its face, and the drop from a standing pose.
const team = [[-4.68,-.37,.39],[-1.54,.08,0],[1.15,-.08,.34],[4.36,-.31,.085]] as const;
const gunner=1;
// Lateral and fore/aft offsets in the open formation, in metres.
const wedgeX=(x:number)=>.55*x;
const wedgeZ=(x:number)=>1.27-.57*Math.abs(x)+.33*Math.sign(x);
const shoulder=1.46, muzzle=1.196;
const graphite=0x131b27, suit=0x252c39, alloy=0x5d6979, slate=0x374356;
const pearl=0x99a9bd, blue=0x244985, cyan=0x5bdcfb, amber=0xffad56;
type Point=[number,number,number];
const enum Bone { Static, Hips, Body, Head, Rifle }

/** Sweep elliptical sections along the anatomical axis of each piece.
 * Positions and joint weights are baked once, including both kneeling
 * postures. A whole team is one instance with no individual scene nodes. */
class Pattern {
  private points:number[]=[];
  private colours:number[]=[];
  private joints:number[]=[];
  private legs:number[]=[];
  private anchors:number[]=[];
  private limb=0;
  private axis=new T.Vector4();
  private faces:number[]=[];
  private edge:number[]=[];
  private direction=new T.Vector3();
  private q=new T.Quaternion();
  private point=new T.Vector3();
  bone=Bone.Static;
  member=0;

  private vertex(x:number,y:number,z:number,colour:number){
    this.points.push(x,y,z);
    this.colours.push((colour>>16)&255,(colour>>8)&255,colour&255,
      colour===cyan||colour===amber ? 255 : 0);
    const [a,b,c]=team[this.member];
    this.joints.push(this.bone,a,b,c);
    this.legs.push(this.limb);
    this.anchors.push(this.axis.x,this.axis.y,this.axis.z,this.axis.w);
  }

  // Signed side, pivot and rest vector in the sagittal plane. Keep plate,
  // undersuit and knee guard on the same bone throughout the stride.
  private segment(limb:number,a:Point,b:Point){
    this.limb=limb;
    this.axis.set(a[2],a[1],b[2]-a[2],b[1]-a[1]);
  }

  // An indexed sweep keeps adjacent sections smooth and adjoining armour
  // shells crisp. Narrowed cuffs expose the undersuit at the elbows.
  shell(a:Point,b:Point,width:number,depth:number,colour:number,shape:number[],sides=8) {
    const span=this.direction.set(b[0]-a[0],b[1]-a[1],b[2]-a[2]);
    this.q.setFromUnitVectors(T.Object3D.DEFAULT_UP,span.normalize());
    const first=this.points.length/3, rows=shape.length/2;
    for(let row=0;row<rows;row++){
      const t=shape[2*row],r=shape[2*row+1];
      for(let i=0;i<sides;i++){
        const angle=(i+.5)*Math.PI*2/sides;
        const v=this.point.set(Math.cos(angle)*width*r,0,Math.sin(angle)*depth*r).applyQuaternion(this.q);
        this.vertex(a[0]+(b[0]-a[0])*t+v.x,a[1]+(b[1]-a[1])*t+v.y,a[2]+(b[2]-a[2])*t+v.z,colour);
        if(!row) continue;
        const f=first+row*sides+i, g=first+row*sides+(i+1)%sides;
        this.faces.push(f-sides,f,g,g,g-sides,f-sides);
      }
    }
    const last=first+(rows-1)*sides;
    for(let i=1;i<sides-1;i++)this.faces.push(first,first+i,first+i+1,last,last+i+1,last+i);
  }
  oval(x:number,y:number,z:number,w:number,h:number,d:number,colour:number){
    this.shell([x,y-h,z],[x,y+h,z],w,d,colour,[0,.28,.17,.8,.53,1,.84,.76,1,.25],10);
  }
  panel(x:number,y:number,z:number,w:number,h:number,d:number,colour:number,pitch=0,roll=0){
    const first=this.points.length/3;
    this.edge.push(first);
    this.q.setFromEuler(new T.Euler(pitch,0,roll));
    for(let i=0;i<8;i++){
      const p=this.point.set((i&1?.5:-.5)*w,(i&2?.5:-.5)*h,(i&4?.5:-.5)*d).applyQuaternion(this.q);
      this.vertex(x+p.x,y+p.y,z+p.z,colour);
    }
    for(const [a,b,c,d] of [[0,2,3,1],[4,5,7,6],[2,6,7,3],[0,1,5,4],[1,3,7,5],[0,4,6,2]])
      this.faces.push(first+a,first+b,first+c,first+c,first+d,first+a);
  }

  marine(i:number,distant=false){
    this.member=i;
    const drop=team[i][2], low=drop>.2, heavy=i===gunner;
    const hand=heavy?pearl:blue;
    this.bone=Bone.Hips;
    for(const s of [-1,1]){
      const planted=s===1 || !low;
      const x=.18*s;
      const foot=planted ? (s>0 ? low?.32:.24 : -.31) : -.57;
      const hip:Point=[s*.106,.923-drop,-.04];
      const knee:Point=[x,planted?.51-drop*.24:.112,planted?foot+.105:-.089];
      const ankle:Point=[s*.22,.113,foot];
      this.segment(s,hip,knee);
      if(distant)this.shell(knee,hip,.12,.13,slate,[0,.75,1,1],5);
      else {
        this.shell(knee,hip,.111,.122,suit,[0,.57,.31,.81,.72,1,1,.86]);
        this.shell(knee,hip,.119,.128,slate,[.18,.8,.28,.98,.73,1,.78,.9]);
        this.shell(knee,hip,.124,.136,graphite,[.21,.91,.26,.97]);
        this.shell(knee,hip,.124,.136,graphite,[.65,.98,.72,.98]);
      }
      this.segment(s*2,knee,ankle);
      if(distant)this.shell(ankle,knee,.097,.11,slate,[0,.78,1,1],5);
      else {
        this.shell(ankle,knee,.092,.10,alloy,[0,.62,.16,.73,.63,1,.93,.85,1,.61]);
        this.oval(x,knee[1],knee[2]+.063,.097,.112,.085,graphite);
        this.oval(x,knee[1]+.014,knee[2]+.104,.086,.093,.055,slate);
        this.shell(ankle,knee,.095,.105,blue,[.62,1,.71,1]);
        this.shell(ankle,knee,.096,.104,graphite,[.23,.86,.36,.98]);
        this.shell(ankle,knee,.091,.107,suit,[.77,.96,.86,.94]);
      }
      this.segment(s*3,ankle,ankle);
      if(distant)this.panel(ankle[0],.077,foot+.04,.19,.14,.32,graphite);
      else this.shell([ankle[0],0,foot+.062],[ankle[0],.157,foot],.095,.175,graphite,[0,.96,.27,1,.72,.88,1,.64]);
      this.limb=0;
      if(distant)continue;
      this.panel(x,.82-drop,-.019,.086,.17,.148,graphite,0,-s*.21);
      this.panel(x,.856-drop,-.022,.094,.029,.159,slate,0,-s*.21);
      this.panel(x,.79-drop,.033,.095,.04,.038,alloy,0,-s*.21);
    }
    if(distant){
      this.bone=Bone.Body;
      this.shell([0,.83,-.05],[0,1.54,.029],.32,.21,slate,[0,.7,.84,1,1,.85],6);
      this.panel(0,1.31,-.21,.29,.45,.18,graphite);
      this.panel(0,1.37,-.31,.06,.25,.015,cyan);
      this.bone=Bone.Head;
      this.shell([-.04,1.54,.09],[-.04,1.84,.062],.15,.18,alloy,[0,.9,.6,1,1,.7],6);
      this.panel(-.04,1.69,.23,.21,.065,.04,amber);
      this.bone=Bone.Rifle;
      this.panel(0,1.365,.17,.72,.28,.37,hand);
      this.panel(-.178,1.46,.71,.145,.14,.96,alloy);
      return;
    }
    this.oval(0,.935-drop,-.036,.221,.139,.152,graphite);
    this.bone=Bone.Body;
    this.shell([0,.91,-.05],[0,1.54,.029],.247,.157,suit,[0,.73,.4,.78,.82,1,1,.76],12);
    this.shell([0,1.18,-.02],[0,1.56,.019],.268,.178,slate,[0,.69,.29,.86,.68,1,.89,.92,1,.58],12);
    for(const s of [-1,1]){
      this.oval(s*.109,1.382,.128,.141,.126,.065,alloy);
      this.panel(s*.115,1.409,.189,.183,.042,.012,hand,0,s*.18);
      this.panel(s*.127,1.024,.102,.124,.127,.125,graphite,.07,-s*.12);
      this.panel(s*.127,1.053,.168,.126,.019,.014,alloy);
      // Split cooling pack with spine light, flanked by two spare cells.
      this.shell([s*.087,1.09,-.155],[s*.087,1.50,-.123],.092,.099,graphite,[0,.61,.13,.94,.8,1,1,.77]);
      this.panel(s*.108,1.355,-.231,.073,.244,.039,slate,.076);
      this.panel(s*.108,1.40,-.254,.052,.045,.014,hand);
      this.panel(s*.177,1.109,-.181,.052,.224,.064,alloy,.15);
      for(let j=0;j<3;j++)this.panel(s*.108,1.27+.031*j,-.256,.058,.012,.009,graphite);
      this.shell([s*.176,1.229,-.17],[s*.176,1.431,-.138],.049,.048,suit,[0,.7,.14,1,.86,1,1,.75]);
      this.panel(s*.137,1.21,.119,.044,.336,.025,graphite,.21,s*.15);
      this.panel(s*.16,1.337,.19,.035,.082,.015,suit,.21,s*.15);
    }
    this.panel(0,1.353,-.253,.033,.262,.013,cyan,.076);
    this.panel(0,1.015,-.169,.32,.092,.066,suit);
    for(let j=0;j<4;j++)this.oval(0,1.038+j*.063,.117,.119,.048,.037,j%2?slate:suit);
    this.panel(0,.98,.136,.103,.076,.041,alloy);
    this.panel(0,.98,.161,.074,.045,.013,suit);
    this.panel(0,1.429,.169,.108,.119,.039,graphite,-.2);
    this.panel(0,1.462,.184,.056,.015,.025,cyan);
    this.shell([0,1.479,.018],[0,1.541,.028],.16,.158,suit,[0,1,1,1]);
    this.shell([0,1.475,0],[0,1.626,.052],.124,.132,graphite,[0,1,.51,.84,1,.76]);

    // Stepped brow, a recessed gold faceplate and isolated cheek guards.
    this.bone=Bone.Head;
    this.oval(-.04,1.68,.095,.133,.154,.147,graphite);
    this.shell([-.04,1.63,.09],[-.04,1.845,.062],.147,.167,slate,[0,.84,.47,1,.71,.9,.9,.69,1,.38],12);
    this.oval(-.04,1.685,.193,.129,.079,.08,graphite);
    this.oval(-.04,1.697,.21,.122,.039,.067,0xb96022);
    this.panel(-.04,1.688,.269,.082,.027,.021,0xc98237);
    this.panel(-.041,1.702,.279,.053,.004,.005,amber);
    this.oval(-.04,1.761,.15,.143,.037,.125,alloy);
    this.oval(-.04,1.599,.18,.092,.063,.079,suit);
    for(const s of [-1,1]){
      this.oval(-.04+s*.123,1.674,.095,.038,.087,.076,alloy);
      this.panel(-.04+s*.092,1.624,.206,.039,.094,.061,slate,.43,-s*.33);
      this.oval(-.04+s*.147,1.676,.095,.021,.053,.049,suit);
      this.panel(-.04+s*.164,1.678,.094,.009,.048,.011,alloy);
      this.panel(-.04+s*.044,1.582,.245,.043,.047,.048,alloy,-.15);
      this.panel(-.04+s*.05,1.582,.269,.027,.026,.007,graphite,-.15);
      this.panel(-.04+s*.085,1.745,.215,.071,.024,.072,suit,-.15,s*.052);
      this.panel(-.04+s*.051,1.789,.038,.023,.062,.152,slate,.23);
      this.panel(-.04+s*.051,1.804,.15,.023,.027,.099,graphite,.35);
    }
    this.panel(-.04,1.725,-.084,.088,.016,.02,cyan);
    this.panel(-.04,1.623,.257,.064,.063,.041,graphite,.09);
    for(let j=0;j<3;j++)this.panel(-.04,1.607+j*.015,.28,.052,.004,.009,alloy);
    this.panel(-.04,1.766,-.069,.111,.053,.023,graphite,.3);
    this.panel(-.07,1.764,-.081,.031,.026,.018,slate,.3);

    this.bone=Bone.Rifle;
    for(const s of [-1,1]){
      const socket:Point=[s*.237,1.435,.025];
      const elbow:Point=s<0 ? [-.333,1.198,.194] : [.21,1.238,.267];
      const wrist:Point=s<0 ? [-.168,1.365,.356] : [-.129,1.398,.52];
      this.shell(elbow,socket,.088,.096,suit,[0,.72,.5,1,1,.88]);
      this.shell(elbow,wrist,.077,.087,slate,[0,.82,.22,1,.83,.88,1,.66]);
      this.shell(elbow,wrist,.081,.097,graphite,[.15,1,.23,1]);
      this.shell(elbow,wrist,.079,.089,alloy,[.43,1,.51,1]);
      this.shell(elbow,wrist,.079,.089,suit,[.69,1,.77,1]);
      this.shell(elbow,socket,.089,.097,alloy,[.27,.97,.40,.98]);
      this.oval(...elbow,.082,.087,.085,graphite);
      this.oval(elbow[0]+s*.043,elbow[1]-.028,elbow[2],.062,.065,.084,slate);
      this.oval(...wrist,.066,.069,.088,graphite);
      this.oval(...socket,.136,.132,.152,alloy);
      this.oval(s*.273,1.453,.016,.121,.116,.129,slate);
      this.panel(s*.364,1.44,.019,.057,.146,.189,graphite,.13,-s*.26);
      this.panel(s*.385,1.458,.019,.044,.132,.179,hand,.13,-s*.26);
      this.panel(s*.403,1.44,.013,.023,.063,.178,suit,.13,-s*.26);
      this.panel(s*.405,1.477,.029,.014,.019,.092,pearl,.13,-s*.26);
      this.panel(s*.401,1.445,.022,.021,.046,.036,pearl,.13,-s*.26);
      this.panel(s*.353,1.534,.023,.062,.039,.14,hand,.13,-s*.72);
    }
    this.shell([-.178,1.454,.087],[-.178,1.466,.818],.078,.094,graphite,[0,.78,.39,.76,.51,1,.91,.97,1,.77]);
    this.panel(-.178,1.459,.654,.147,.141,.434,alloy);
    this.panel(-.178,1.445,.614,.153,.071,.296,suit);
    this.panel(-.178,1.461,.621,.158,.019,.159,cyan);
    this.panel(-.178,1.387,.445,.086,.192,.098,graphite,-.22);
    this.shell([-.178,1.565,.329],[-.178,1.565,.547],.043,.043,suit,[0,.92,.19,1,.78,.86,1,1]);
    this.shell([-.178,1.46,.701],[-.178,1.46,muzzle-.06],heavy?.078:.039,heavy?.078:.039,graphite,[0,1,.76,1,1,.78]);
    this.shell([-.178,1.46,.994],[-.178,1.46,muzzle],heavy?.088:.048,heavy?.088:.048,hand,[0,1,.21,1,.29,.81,1,.81]);
    this.shell([-.178,1.46,muzzle-.02],[-.178,1.46,muzzle+.01],heavy?.052:.033,heavy?.052:.033,graphite,[0,1,1,1]);
    for(const s of [-1,1]){
      this.panel(-.178+s*.067,1.479,.934,.052,.089,.328,slate,-.04);
      this.panel(-.178+s*.084,1.496,.89,.031,.042,.17,hand,.02);
      for(let j=0;j<5;j++)this.panel(-.178+s*.094,1.494,.849+j*.026,.018,.05,.011,suit,-.3);
    }
    this.panel(-.178,1.532,.775,.093,.026,.308,graphite);
    this.panel(-.178,1.437,.523,.139,.089,.17,slate);
    this.panel(-.178,1.397,.686,.113,.062,.207,suit);
    this.panel(-.178,1.534,.447,.038,.043,.085,graphite);
    this.shell([-.178,1.468,1.055],[-.178,1.468,1.142],heavy?.079:.047,heavy?.079:.047,suit,[0,1,1,1]);
    this.shell([-.178,1.46,1.176],[-.178,1.46,muzzle],heavy?.075:.051,heavy?.075:.051,alloy,[0,1,1,1]);

  }

  cover(){
    for(const [x,z] of team){
      const b=z+.83;
      this.panel(x,.013,z,2.415,.027,2.19,graphite);
      this.panel(x,.027,z-.312,2.133,.012,1.14,suit);
      this.panel(x,.016,z-1.082,2.423,.035,.041,slate);
      // Chamfered gun shields facing up the avenue and armoured feet.
      this.panel(x,.35,b,2.33,.698,.286,slate,.19);
      this.panel(x,.45,b-.155,1.83,.427,.133,graphite,.19);
      this.panel(x,.462,b-.228,1.71,.302,.025,suit,.19);
      this.panel(x,.694,b+.036,2.14,.065,.336,alloy);
      this.panel(x,.683,b-.14,1.55,.024,.014,cyan);
      for(const s of [-1,1]){
        this.panel(x+s*1.09,.39,b,.23,.826,.362,alloy,.19);
        this.panel(x+s*1.09,.081,b-.075,.36,.159,.689,graphite);
        this.panel(x+s*1.09,.63,b+.042,.24,.115,.375,blue,.19);
        this.panel(x+s*1.09,.79,b+.077,.166,.052,.367,amber);
        this.panel(x+s*.814,.39,b-.253,.05,.347,.048,slate,.18,.21*s);
        this.panel(x+s*.79,.416,b+.103,.096,.42,.064,suit,.19,.46*s);
        this.panel(x+s*.571,.395,b+.103,.291,.193,.072,blue,.19);
        this.panel(x+s*.571,.395,b+.148,.153,.043,.021,pearl,.19);
        this.panel(x+s*.975,.331,b-.247,.097,.54,.247,slate,.41);
        this.panel(x+s*1.143,.037,z,.049,.015,1.788,alloy);
        this.panel(x+s*1.143,.05,z-.93,.049,.015,.083,amber);
        for(let j=0;j<4;j++) this.panel(x+s*(.56+.052*j),.442,b-.249,.027,.134,.021,graphite,.17,-.19*s);
      }
    }
    for(const x of [-6.24,5.99]){
      this.panel(x,.187,0,.482,.358,.576,suit);
      this.panel(x,.811,0,.124,1.15,.124,alloy);
      this.panel(x,1.406,0,.205,.244,.215,graphite);
      this.panel(x,1.417,0,.219,.078,.228,cyan);
    }
  }

  build(){
    const g=new T.BufferGeometry();
    g.setAttribute('position',new T.Float32BufferAttribute(this.points,3));
    g.setAttribute('coat',new T.Uint8BufferAttribute(this.colours,4,true));
    g.setAttribute('joint',new T.Float32BufferAttribute(this.joints,4));
    g.setAttribute('limb',new T.Int8BufferAttribute(this.legs,1));
    g.setAttribute('anchor',new T.Float32BufferAttribute(this.anchors,4));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    // Keep panel faces planar, while the armour sweeps retain smooth normals.
    const flat=new Uint8Array(this.points.length/3);
    for(const first of this.edge)flat.fill(1,first,first+8);
    g.setAttribute('panel',new T.BufferAttribute(flat,1));
    return g;
  }
}

const vertex=/* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 joint,coat,command,anchor;
  attribute vec3 motion;
  attribute float panel,limb;
  varying vec4 paint;
  varying vec3 world,face;
  varying float hard;
  varying vec3 local;
  uniform float clock;
  mat2 spin(float a){
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
  void main(){
    vec3 p=position,n=normal;
    hard=panel;
    local=position;
    float part=joint.x,age=command.z;
    paint=coat;
    if(part>.5){
      float wave=sin(clock*2.68+joint.y*2.);
      bool lead=abs(joint.y+1.54)<.01;
      float kick=lead?exp(-age*13.)*(1.-exp(-age*154.)):0.;
      float run=motion.x,cover=motion.y;
      float phase=motion.z+joint.y*1.62;
      float swing=sin(phase);
      float drop=mix(.06,.055+.068*swing*swing,run);
      // Recover from either kneeling pose into a staggered running wedge.
      // The heavy launcher levels with the target for an actual discharge.
      float moving=run*(lead?smoothstep(.04,.28,age):1.);
      float yaw=mix(command.x+(lead?0.:.016*wave),.09*swing,moving);
      float pitch=mix(command.y+(lead?0.:.019*wave),-.3+.06*swing,moving);
      if(abs(limb)>.5 && cover<1.){
        float side=sign(limb);
        float lift=max(0.,side*swing+.36);
        vec2 hip=vec2(-.04,.923-drop);
        vec2 ankle=vec2(mix(.22*side,-.04-.465*side*cos(phase),run),.113+.217*run*lift*lift);
        if(abs(limb)>2.5){
          mat2 foot=spin(-.46*run*lift);
          p.zy=mix(p.zy,ankle+foot*(p.zy-anchor.xy),1.-cover);
          n.zy=mix(n.zy,foot*n.zy,1.-cover);
        } else {
          // Solve the knee from a planted foot and a moving pelvis. At the
          // front and back of the swing the two links approach full extension.
          vec2 d=ankle-hip;
          float d2=max(.0001,dot(d,d));
          vec2 knee=.5*(hip+ankle)+vec2(-d.y,d.x)*sqrt(max(.002,.1936-.25*d2)/d2);
          vec2 origin=abs(limb)<1.5?hip:knee;
          vec2 target=abs(limb)<1.5?knee:ankle;
          vec2 axis=target-origin,base=anchor.zw;
          mat2 bend=mat2(axis,vec2(-axis.y,axis.x))*mat2(base.x,-base.y,base.y,base.x)/dot(base,base);
          p.zy=mix(p.zy,origin+bend*(p.zy-anchor.xy),1.-cover);
          n.zy=mix(n.zy,bend*n.zy,1.-cover);
        }
        p.x-=side*.081*(1.-cover)*run;
      } else if(part<1.5)p.y+=(joint.w-drop)*(1.-cover);
      if(part>1.5){
        float body=.26*pitch+.008*wave-.137*moving;
        if(part>3.5){
          p.zy-=vec2(.046,1.46);
          p.z-=.058*kick;
          mat2 aim=spin(pitch-body+.066*kick);
          p.zy=aim*p.zy+vec2(.046,1.46);
          n.zy=aim*n.zy;
        } else if(part>2.5){
          mat2 head=spin(.55*pitch);
          p.zy=head*(p.zy-vec2(.034,1.56))+vec2(.034,1.56);
          n.zy=head*n.zy;
        }
        mat2 spine=spin(body);
        p.zy=spine*(p.zy-vec2(0.,.965))+vec2(0.,.965-mix(drop,joint.w,cover));
        n.zy=spine*n.zy;
      }
      mat2 turn=spin(yaw);
      vec2 wedge=vec2(1.27-.57*abs(joint.y)+.33*sign(joint.y),joint.y*.55);
      p.zx=turn*p.zx+mix(joint.zy,wedge,run);
      n.zx=turn*n.zx;
    }
    else {
      p.y*=smoothstep(0.,1.,motion.y);
      if(command.w<.5){
        p.y*=.55;
        paint=vec4(.08,.101,.134,0.);
      }
    }
    world=(instanceMatrix*vec4(p,1.)).xyz;
    face=mat3(instanceMatrix)*n;
    gl_Position=projectionMatrix*viewMatrix*vec4(world,1.);
    #include <logdepthbuf_vertex>
  }
`;

const fragment=/* glsl */`
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  varying vec4 paint;
  varying vec3 world,face;
  varying float hard;
  varying vec3 local;
  void main(){
    #include <logdepthbuf_fragment>
    vec3 n=normalize(face),v=normalize(cameraPosition-world);
    vec3 plane=cross(dFdx(world),dFdy(world));
    if(hard>.5)n=normalize(plane);
    vec3 sun=normalize(vec3(.53,.56,.67));
    float key=max(0.,dot(n,sun)),sky=.5+.5*n.y;
    float rim=pow(max(0.,1.-clamp(dot(n,v),0.,1.)),3.);
    float spec=pow(max(dot(n,normalize(v+sun)),0.),26.);
    vec3 lit=paint.rgb*(mix(vec3(.32,.34,.44),vec3(.77,.91,1.),sky)+key*vec3(.7,.47,.265));
    lit+=vec3(.49,.63,.91)*(.22*rim+.28*spec);
    float coarse=fract(sin(dot(floor(local*213.),vec3(31.5,176.8,13.7)))*418.4);
    lit*=1.+(.5-coarse)*.27*(1.-smoothstep(.003,.019,length(fwidth(local))));
    lit+=.081*pow(max(0.,1.-clamp(dot(n,v),0.,1.)),6.)*vec3(1.,.67,.45);
    lit*=.68+.32*smoothstep(0.,.006,world.y);
    lit=mix(lit,paint.rgb,paint.a);
    gl_FragColor=blendedOut(lit,1.);
  }
`;

interface Post {
  id:string;
  index:number;
  centre:T.Vector3;
  fired:number;
  range:number;
  bearing:number;
  run:number;
  cover:number;
  phase:number;
  time:number;
  detailed:boolean;
}
const closeLimit=4;
const liveRange=1.86, coverRange=8.2;

class Batch {
  readonly mesh:T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  private readonly command:T.InstancedBufferAttribute;
  private readonly motion:T.InstancedBufferAttribute;
  constructor(pattern:Pattern,count:number,material:T.ShaderMaterial,name:string){
    this.mesh=new T.InstancedMesh(pattern.build(),material,count);
    this.mesh.name=name;
    this.mesh.count=0;
    this.mesh.visible=false;
    this.mesh.frustumCulled=false;
    this.mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.command=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
    this.motion=new T.InstancedBufferAttribute(new Float32Array(count*3),3).setUsage(T.DynamicDrawUsage);
    this.mesh.geometry.setAttribute('command',this.command);
    this.mesh.geometry.setAttribute('motion',this.motion);
  }
  add(matrix:T.Matrix4,post:Post,yaw:number,pitch:number,age:number,live:boolean){
    const i=this.mesh.count++;
    this.mesh.setMatrixAt(i,matrix);
    this.command.setXYZW(i,yaw,pitch,age,live?1:0);
    this.motion.setXYZ(i,post.run,post.cover,post.phase);
  }
  flush(){
    const mesh=this.mesh;
    mesh.visible=mesh.count>0;
    if(mesh.visible){
      mesh.instanceMatrix.needsUpdate=true;
      this.command.needsUpdate=true;
      this.motion.needsUpdate=true;
    }
    return mesh.visible;
  }
  dispose(){
    this.mesh.geometry.dispose();
    this.mesh.dispose();
  }
}

// Return the signed turn along the shorter arc, including across north.
const turn=(angle:number)=>Math.atan2(Math.sin(angle),Math.cos(angle));

/** The viewport culls posts before any targeting work. Four nearby teams
 * share the detailed mesh. In custom formations a third draw keeps the
 * rest of the column visible between camera cuts, even without shields. */
export class SectorTroops {
  readonly group=new T.Group();
  private readonly sites:Post[]=[];
  private readonly near:Post[]=[];
  private readonly visible:Post[]=[];
  private readonly matrix=new T.Matrix4();
  private readonly frustum=new T.Frustum();
  private readonly bounds=new T.Sphere(new T.Vector3(),.075);
  private readonly material:T.ShaderMaterial;
  private readonly clock={value:0};
  private readonly shelters:Batch;
  private readonly teams:Batch;
  private readonly column?:Batch;
  private readonly size=new T.Vector3(M,M,M);
  private readonly footShadow=new T.Vector3(.54,1,.79);
  private readonly ink=new T.Color(0);

  constructor(ships:readonly ShipState[],hdr=false,plan?:GroundPlan){
    const positions=plan?.units.filter(p=>p.kind==='infantry');
    this.group.name='Vancouver defensive positions';
    ships.forEach((ship,index)=>{
      if(ship.fleetId!=='van-infantry') return;
      const centre=new T.Vector3(ship.pos.x*KM,0,ship.pos.z*KM);
      const bearing=positions?.[this.sites.length]?.yaw??(ship.squadStatus?Math.atan2(ship.heading.x,ship.heading.z):0);
      this.sites.push({id:ship.id,index,centre,fired:-Infinity,range:0,bearing,run:0,cover:1,phase:index*1.37,time:-1,detailed:false});
    });
    this.material=new T.ShaderMaterial({vertexShader:vertex,fragmentShader:fragment,
      defines:sceneDefines(hdr),uniforms:{clock:this.clock}});
    const walls=new Pattern(),squad=new Pattern();
    if(this.sites.length){
      walls.cover();
      for(let i=0;i<team.length;i++)squad.marine(i);
    }
    this.shelters=new Batch(walls,this.sites.length,this.material,'Portable shields');
    this.teams=new Batch(squad,Math.min(closeLimit,this.sites.length),this.material,'Fireteams');
    this.group.add(this.shelters.mesh,this.teams.mesh);
    if(this.sites.length && (plan || this.sites.some(p=>ships[p.index].squadStatus))){
      const low=new Pattern();
      for(let i=0;i<team.length;i++)low.marine(i,true);
      this.column=new Batch(low,this.sites.length,this.material,'Marching column');
      this.group.add(this.column.mesh);
    }
    this.group.visible=false;
  }

  bearing(id:string){
    return this.sites.find(p=>p.id===id)?.bearing??0;
  }

  private track(post:Post,ship:ShipState,time:number,alpha:number){
    const before=ship.prevPos??ship.pos;
    const x=T.MathUtils.lerp(before.x,ship.pos.x,alpha)*KM;
    const z=T.MathUtils.lerp(before.z,ship.pos.z,alpha)*KM;
    if(ship.squadStatus){
      const snap=post.time<0 || time<post.time || time-post.time>1;
      const dt=snap?1:time-post.time;
      const moving=(ship.squadStatus==='moving'||ship.squadStatus==='seeking') &&
        (Math.abs(ship.vel.x)+Math.abs(ship.vel.z)>1e-7);
      const deploying=ship.squadStatus==='seeking' && !moving;
      // March to distance travelled, not the display clock. Disabled engines,
      // pause, interpolation and a change of simulation rate all keep step.
      if(moving){
        const metres=Math.hypot(x-post.centre.x,z-post.centre.z)/M;
        post.phase=(post.phase+metres*(2*Math.PI/3.05))%(2*Math.PI);
      }
      if(moving||deploying){
        const h=moving?ship.vel:ship.heading;
        const angle=turn(Math.atan2(h.x,h.z)-post.bearing);
        post.bearing+=T.MathUtils.clamp(angle,-6.4*dt,6.4*dt);
      }
      post.run=T.MathUtils.clamp(post.run+dt*(moving?3:-2.6),0,1);
      post.cover=ship.squadStatus==='cover'?1:T.MathUtils.clamp(post.cover+dt*(deploying?2:-6),0,1);
    }
    post.centre.set(x,0,z);
    post.time=time;
  }

  private transform(post:Post){
    return this.matrix.makeRotationY(post.bearing).scale(this.size).setPosition(post.centre);
  }

  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[],alpha=1,watched?:string){
    if(!this.sites.length)return;
    this.clock.value=time;
    this.shelters.mesh.count=this.teams.mesh.count=this.near.length=this.visible.length=0;
    if(this.column)this.column.mesh.count=0;
    let ready=false;
    for(const post of this.sites){
      // Worker updates replace state objects. Refresh by index, and only
      // search the roster if its order changed since the last observation.
      if(ships[post.index]?.id!==post.id)post.index=ships.findIndex(s=>s.id===post.id);
      const ship=ships[post.index];
      if(!ship||ship.escaped)continue;
      this.track(post,ship,time,alpha);
      post.range=post.centre.distanceToSquared(camera.position);
      if(post.range>coverRange**2)continue;
      if(!ready) {
        camera.updateMatrixWorld();
        this.frustum.setFromProjectionMatrix(this.matrix.multiplyMatrices(camera.projectionMatrix,camera.matrixWorldInverse));
        ready=true;
      }
      this.bounds.center.copy(post.centre);
      if(!this.frustum.intersectsSphere(this.bounds))continue;
      if(post.cover>0)this.shelters.add(this.transform(post),post,0,0,0,ship.alive);
      if(!ship.alive)continue;
      post.detailed=false;
      this.visible.push(post);
      if(post.range>liveRange**2)continue;
      // Keep the selected team detailed when several columns converge.
      let i=post.id===watched ? 0 : this.near.length;
      while(i>0 && this.near[i-1].id!==watched && post.range<this.near[i-1].range)i--;
      if(i<closeLimit){
        for(let j=Math.min(this.near.length,closeLimit-1);j>i;j--)this.near[j]=this.near[j-1];
        this.near[i]=post;
      }
    }
    for(const post of this.near)post.detailed=true;
    for(const post of this.visible){
      const batch=post.detailed?this.teams:this.column;
      if(!batch)continue;
      const h=ships[post.index].heading;
      const yaw=turn(Math.atan2(h.x,h.z)-post.bearing);
      const pitch=T.MathUtils.clamp(Math.atan2(h.y,Math.hypot(h.x,h.z)),0,1.5);
      const age=time-post.fired;
      batch.add(this.transform(post),post,yaw,pitch,age<0||age>1?1:age,true);
    }
    const walls=this.shelters.flush(),people=this.teams.flush(),column=this.column?.flush();
    this.group.visible=walls||people||!!column;
  }

  get maxContacts(){
    return this.column?Math.min(this.sites.length,closeLimit)*team.length:0;
  }

  /** Share the existing armour shadow batch. Shields have an opaque deck,
   * so only bare pavement under the closest moving teams needs contact. */
  appendContacts(mesh:T.InstancedMesh,count:number){
    if(!this.column)return count;
    for(const post of this.near){
      if(post.cover===1)continue;
      for(const [x,z] of team){
        const side=T.MathUtils.lerp(x,wedgeX(x),post.run);
        const front=T.MathUtils.lerp(z,wedgeZ(x),post.run);
        const m=this.transform(post);
        const e=m.elements;
        e[12]+=e[0]*side+e[8]*front;
        e[13]+=.00012;
        e[14]+=e[2]*side+e[10]*front;
        m.scale(this.footShadow);
        mesh.setMatrixAt(count,m);
        mesh.setColorAt(count++,this.ink);
      }
    }
    return count;
  }

  fire(ship:ShipState,time:number):T.Vector3|undefined {
    const post=this.sites.find(p=>p.id===ship.id);
    if(!post)return undefined;
    post.fired=time;
    const h=ship.heading;
    const yaw=Math.atan2(h.x,h.z),pitch=T.MathUtils.clamp(Math.atan2(h.y,Math.hypot(h.x,h.z)),0,1.5);
    const body=.26*pitch;
    const reach=.046*Math.cos(body)-(shoulder-.965)*Math.sin(body)+(muzzle-.046)*Math.cos(pitch);
    const height=.965+.046*Math.sin(body)+(shoulder-.965)*Math.cos(body)+(muzzle-.046)*Math.sin(pitch);
    // Match the gunner's shoulder offset in the shield line and the wedge
    // to the shader. Fire events may arrive before the next display update.
    const [x,z]=team[gunner],run=post.run;
    const side=T.MathUtils.lerp(x,wedgeX(x),run),front=T.MathUtils.lerp(z,wedgeZ(x),run);
    const sin=Math.sin(post.bearing),cos=Math.cos(post.bearing);
    const drop=T.MathUtils.lerp(.06,.055+.068*Math.sin(post.phase+x*1.62)**2,run)*(1-post.cover);
    return new T.Vector3(
      ship.pos.x*KM+M*(side*cos+front*sin-.178*Math.cos(yaw)+reach*Math.sin(yaw)),
      M*(height-drop),
      ship.pos.z*KM+M*(front*cos-side*sin+.178*Math.sin(yaw)+reach*Math.cos(yaw)));
  }

  dispose(){
    this.shelters.dispose();
    this.teams.dispose();
    this.column?.dispose();
    this.material.dispose();
    this.group.clear();
    this.near.length=this.visible.length=this.sites.length=0;
  }
}
