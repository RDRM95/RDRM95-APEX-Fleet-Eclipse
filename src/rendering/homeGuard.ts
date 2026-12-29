import * as T from 'three';
import { GUARD_LABEL, GUARD_SPECS, guardKind, type GuardKind } from '@/simulation/homeGuard';
import { HALO_ROVERS, type GroundPlan } from '@/simulation/groundPlan';
import type { ShipState } from '@/simulation/types';
import { guardModel, Joint } from './guardModels';
import { expeditionVehicle, type ExpeditionVehicle } from './expeditionVehicles';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';
import { KM } from './geometry';
import type { SectorTroops } from './sectorTroops';

const vertex=/* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 paint, pose;
  attribute float joint;
  uniform float pivot, clock;
  varying vec3 wp, face, local, hullNormal;
  varying vec4 enamel;
  varying vec2 health;
  mat2 spin(float a){
    float c=cos(a),s=sin(a);
    return mat2(c,s,-s,c);
  }
  void main(){
    vec3 p=position,n=normal;
    float yaw=pose.x, angle=pose.y, kick=pose.z, live=pose.w;
    local=position;
    hullNormal=normal;
    enamel=paint;
    health=vec2(live,kick);
    #ifdef SILO
      if(joint>=${Joint.Port}.0)p.x+=kick*(joint==${Joint.Port}.0?-12.:12.);
    #else
      if(joint>=${Joint.Arm}.0){
        p.y-=pivot;
        #ifdef HADES
          if(joint==${Joint.Port}.0)p.xz*=1.+kick*.15;
          p.y-=kick*2.5;
          angle-=1.570796327;
        #else
          if(joint==${Joint.Slide}.0)p.z-=kick*5.;
        #endif
        mat2 turn=spin(angle);
        p.zy=turn*p.zy;
        n.zy=turn*n.zy;
        p.y+=pivot;
      }
      if(joint>=${Joint.Head}.0){
        mat2 turn=spin(yaw);
        p.zx=turn*p.zx;
        n.zx=turn*n.zx;
      }
      #if defined(ROVER) || defined(COVENANT)
        p.y+=1.25*sin(clock*3.+instanceMatrix[3].z*2.)*live-4.*(1.-live);
      #endif
    #endif
    if(live<.99){
      p.x+=max(0.,p.y-8.)*.35*(1.-live);
      p.y*=.44+.56*live;
    }
    wp=(instanceMatrix*vec4(p,1.)).xyz;
    face=normalize(mat3(instanceMatrix)*n);
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    #include <logdepthbuf_vertex>
  }
`;
const fragment=/* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  varying vec4 enamel;
  varying vec3 wp, face, local, hullNormal;
  varying vec2 health;
  uniform float clock;
  // Stable face-space grooves on the upper and lower shells. Filtering the
  // projected lines here keeps distant patrols from glittering on the move.
  vec3 finishMetal(vec3 c,vec3 source){
    vec3 upright=abs(hullNormal);
    vec2 sheet=upright.y>max(upright.x,upright.z)?local.xz:upright.x>upright.z?local.zy:local.xy;
    vec2 uv=sheet/vec2(9.7,7.4)+vec2(.51,.13);
    vec2 px=fwidth(uv);
    float detail=1.-smoothstep(.06,.31,max(px.x,px.y));
    vec2 id=floor(uv);
    float hash=fract(sin(dot(id,vec2(27.3,17.63)))*717.6);
    vec2 q=abs(fract(uv)-.5);
    float edge=max(q.x,q.y);
    float draw=1.-smoothstep(.010,.026+px.x*.32,.5-edge);
    float lip=1.-smoothstep(.016,.036+px.x*.4,.5-edge);
    float bolt=1.-smoothstep(.018,.031+px.y*.28,length(q-vec2(.418,.39)));
    float vent=step(.83,hash)*(1.-smoothstep(.11,.14,q.x))*(1.-smoothstep(.21,.25,q.y));
    float slot=.35+.41*step(.5,fract(uv.y*11.));
    float finish=1.+.105*(hash-.45)-.43*draw-.6*bolt-slot*vent;
    c=c*mix(1.,finish,detail)+vec3(.13,.16,.18)*(lip-draw)*detail;
    if(source.r>.82&&source.g<.69&&source.b<.27){
      float stripe=smoothstep(.35,.4,fract(.37*(sheet.x+.6*sheet.y)));
      c*=1.-stripe*detail*.68;
    }
    return c;
  }
  void main(){
    #include <logdepthbuf_fragment>
    vec3 eye=normalize(cameraPosition-wp);
    vec3 n=normalize(face);
    float live=health.x, kick=health.y;
    float sky=n.y*.5+.5;
    vec3 light=normalize(vec3(.48,.65,.59));
    float diffuse=max(0.,dot(n,light));
    float rim=pow(max(0.,1.-max(.0,dot(n,eye))),3.);
    float gloss=pow(max(0.,dot(reflect(-eye,n),light)),32.);
    vec3 tint=mix(vec3(.25,.29,.39),vec3(.74,.87,.99),sky)+diffuse*vec3(.46,.335,.25);
    vec3 c=enamel.rgb*tint+vec3(.46,.59,.71)*(.16*rim+.49*gloss);
    c*=.71+.29*smoothstep(1.,23.,local.y);
    c*=.93+.065*sin(.31*local.y+.083*local.z);
    #ifdef COVENANT
      // A cool reflected horizon and a warm sky band pick out the compound
      // curvature even where the two shells share the same base pigment.
      vec3 r=reflect(-eye,n);
      float horizon=1.-smoothstep(.02,.24,abs(r.y-.13));
      float roof=1.-smoothstep(.12,.42,abs(r.y-.63));
      c*=.60+.29*diffuse;
      c+=vec3(.09,.17,.27)*horizon+vec3(.17,.105,.14)*roof;
      c+=vec3(.13,.065,.24)*rim;
      c*=.95+.055*cos(.23*local.x+.17*local.z);
      if(enamel.w>.1 && enamel.w<.4)c*=.45;
    #else
      if(enamel.w<.1)c=finishMetal(c,enamel.rgb);
      #ifdef UNSC
        if(enamel.w>.4 && enamel.w<.9)c=mix(c,enamel.rgb*tint,.66);
      #endif
    #endif
    if(enamel.w>.9){
      float beat=.95+.05*sin(clock*3.2+local.z*.065);
      #ifdef COVENANT
        beat*=.73+.24*pow(max(0.,.5+.5*cos(.18*local.z-3.*clock)),4.);
      #endif
      c=enamel.rgb*(beat+.31*kick);
      c+=.126*pow(max(0.,1.-abs(dot(n,eye))),2.);
    } else if(enamel.w>.1 && enamel.w<.4){
      #if defined(UNSC) || defined(COVENANT)
        float reflection=smoothstep(.2,.35,reflect(-eye,n).y);
        c+=vec3(.08,.19,.27)*(.17+reflection+.5*rim);
      #else
        c+=vec3(.055,.24,.36)*(.17+sky*.72+rim);
      #endif
    }
    vec3 ash=vec3(.078,.082,.106)+.16*c;
    float ember=sin(local.x*.51+local.y*.24+local.z*.78+clock*1.5);
    ash+=vec3(.45,.066,.003)*smoothstep(.66,.99,ember)*enamel.a;
    c=mix(ash,c,live);
    #ifndef LUNA
      float d=length(wp-cameraPosition);
      float sun=pow(max(0.,dot(-eye,vec3(.35,.22,.91))),4.);
      vec3 haze=mix(vec3(.36,.42,.55),vec3(.99,.65,.45),sun);
      c=mix(c,haze,1.-exp(-.0075*d));
    #endif
    gl_FragColor=blendedOut(c,1.);
    #ifdef HDR_SCENE
      if(enamel.w>.9)gl_FragColor.rgb+=enamel.rgb*enamel.rgb*live*(.58+kick);
    #endif
  }
`;

const shadowVertex=/* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec2 pos;
  varying vec2 contact;
  void main(){
    pos=position.xz;
    contact=instanceColor.rg;
    gl_Position=projectionMatrix*viewMatrix*instanceMatrix*vec4(position,1.);
    #include <logdepthbuf_vertex>
  }
`;
const shadowFragment=/* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  varying vec2 pos;
  varying vec2 contact;
  void main(){
    #include <logdepthbuf_fragment>
    float hatch=1.-smoothstep(.15,1.,dot(pos,pos));
    vec2 q=abs(pos)-vec2(.39,.38);
    float hover=contact.x*exp(-dot(q,q)*17.);
    if(contact.y>.5){
      vec2 tyre=(abs(pos)-vec2(.52,.5))*vec2(5.3,6.);
      hatch=max(1.-smoothstep(.1,1.,dot(tyre,tyre)),hatch);
    }
    gl_FragColor=blendedOut(vec3(.009,.017,.033)+vec3(.08,.39,.91)*hover,hatch*.87);
  }
`;

type Model=GuardKind|ExpeditionVehicle;
const isExpedition=(kind:Model):kind is ExpeditionVehicle=>kind==='unsc'||kind==='covenant';
const modelFor=(kind:GuardKind,s:ShipState):Model=>kind==='rover'&&s.groundVariant?s.groundVariant:kind;
const dimensions=(kind:Model)=>isExpedition(kind)?HALO_ROVERS[kind]:GUARD_SPECS[kind];

type Batch = {
  mesh:T.InstancedMesh<T.BufferGeometry,T.ShaderMaterial>;
  pose:T.InstancedBufferAttribute;
};

/** One instanced, articulated model per active class and one shared
 * contact-shadow batch. Simulation time also drives recoil during replay. */
export class HomeGuard {
  readonly group=new T.Group();
  private readonly batches=new Map<Model,Batch>();
  private readonly fired=new Map<string,number>();
  private readonly time={value:0};
  private readonly transform=new T.Matrix4();
  private readonly position=new T.Vector3();
  private readonly size=new T.Vector3();
  private readonly heading=new T.Vector3();
  private readonly tint=new T.Color();
  private readonly contact:T.InstancedMesh<T.PlaneGeometry,T.ShaderMaterial>;
  private readonly capacity=new Map<Model,number>();
  private readonly baseYaw=new Map<string,number>();
  constructor(private readonly quality:'low'|'medium'|'high'|'ultra',private readonly hdr=false,private readonly luna=false,
    ships:readonly ShipState[]=[],plan?:GroundPlan,private readonly squads?:SectorTroops){
    // The turret can have slewed since deployment, especially when scrubbing.
    // Resolve bases by formation order once and keep them stable by ID.
    const bearings:Partial<Record<Model,number[]>>={};
    if(plan)for(const p of plan.units){
      if(p.kind==='tower'||p.kind==='infantry')continue;
      const model=p.kind==='rover'&&p.variant?p.variant:p.kind;
      (bearings[model]??=[]).push(p.yaw);
    }
    for(const s of ships){
      const kind=guardKind(s);
      if(!kind)continue;
      const model=modelFor(kind,s);
      const i=this.capacity.get(model)??0;
      const yaw=bearings[model]?.[i];
      if(yaw!==undefined)this.baseYaw.set(s.id,yaw);
      this.capacity.set(model,i+1);
    }
    this.group.name='Alliance home guard';
    const max=(Object.keys(GUARD_SPECS) as GuardKind[]).reduce(
      (sum,k)=>sum+(this.capacity.get(k)??GUARD_SPECS[k].count),squads?.maxContacts??0)
      +(this.capacity.get('unsc')??0)+(this.capacity.get('covenant')??0);
    this.contact=new T.InstancedMesh(
      new T.PlaneGeometry(2,2).rotateX(-Math.PI/2),
      new T.ShaderMaterial({defines:sceneDefines(hdr),vertexShader:shadowVertex,fragmentShader:shadowFragment,
        transparent:true,depthWrite:false,polygonOffset:true,polygonOffsetFactor:-1,polygonOffsetUnits:-1}),max);
    this.contact.name='Ground contact';
    this.contact.count=0;
    this.contact.visible=false;
    this.contact.frustumCulled=false;
    this.contact.instanceMatrix.setUsage(T.DynamicDrawUsage);
    this.group.add(this.contact);
  }
  /** The hull stays at its deployment bearing while the upper assembly turns. */
  parkedYaw(id:string){ return this.baseYaw.get(id)??0; }

  private create(kind:Model){
    const spec=dimensions(kind), low=this.quality==='low';
    const g=isExpedition(kind)?expeditionVehicle(kind,low):guardModel(kind,low);
    const count=this.capacity.get(kind)??GUARD_SPECS[isExpedition(kind)?'rover':kind].count;
    const pose=new T.InstancedBufferAttribute(new Float32Array(count*4),4).setUsage(T.DynamicDrawUsage);
    g.setAttribute('pose',pose);
    const defines=sceneDefines(this.hdr);
    defines[kind.toUpperCase()]='';
    if(this.luna)defines.LUNA='';
    const mat=new T.ShaderMaterial({
      defines, vertexShader:vertex, fragmentShader:fragment,
      uniforms:{clock:this.time,pivot:{value:100*spec.pivotKm/spec.lengthKm}},
    });
    const mesh=new T.InstancedMesh(g,mat,count);
    mesh.name=isExpedition(kind)?HALO_ROVERS[kind].name:GUARD_LABEL[kind];
    mesh.frustumCulled=false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    mesh.count=0;
    this.group.add(mesh);
    const batch={mesh,pose};
    this.batches.set(kind,batch);
    return batch;
  }
  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[],alpha=1){
    this.time.value=time;
    for(const {mesh} of this.batches.values())mesh.count=0;
    let count=0;
    for(const s of ships){
      const kind=guardKind(s);
      if(!kind||s.escaped)continue;
      const model=modelFor(kind,s),spec=dimensions(model);
      const length=spec.lengthKm*KM;
      const pos=this.position.lerpVectors(s.prevPos??s.pos,s.pos,alpha).multiplyScalar(KM);
      pos.y-=spec.pivotKm*KM;
      if(pos.distanceToSquared(camera.position)>(length*265)**2)continue;
      const {mesh,pose}=this.batches.get(model)??this.create(model);
      if(mesh.count>=pose.count)continue;
      const i=mesh.count++;
      const heading=this.heading.lerpVectors(s.prevHeading??s.heading,s.heading,alpha).normalize();
      const yaw=Math.atan2(heading.x,heading.z);
      const pitch=Math.max(0,Math.atan2(heading.y,Math.hypot(heading.x,heading.z)));
      const rover=kind==='rover';
      const base=this.baseYaw.get(s.id)??(rover?Math.sign(s.pos.x)*Math.PI*T.MathUtils.smoothstep(-s.vel.z,-.007,.007):0);
      const age=time-(this.fired.get(s.id)??-Infinity);
      const kick=age<0?0:kind==='silo'||kind==='hades'
        ?1-T.MathUtils.smoothstep(age,.42,1.73)
        :Math.exp(-age*5.8)*(1-Math.exp(-age*52))*1.35;
      const live=s.alive?1:1-T.MathUtils.smoothstep(time-(s.destroyedAt??-Infinity),0,.69);
      pose.setXYZW(i,yaw-base,pitch,kick,live);
      mesh.setMatrixAt(i,this.transform.makeRotationY(base).scale(this.size.setScalar(length/100)).setPosition(pos));
      pos.y+=this.luna ? .006 : isExpedition(model)?.0013:.001;
      this.contact.setMatrixAt(count,this.transform.makeRotationY(base)
        .scale(this.size.set(model==='unsc'?.39:rover?.64:.81,1,model==='unsc'?.60:.8).multiplyScalar(length)).setPosition(pos));
      this.contact.setColorAt(count++,this.tint.setRGB(rover&&model!=='unsc'?live:0,model==='unsc'?1:0,0));
    }
    for(const {mesh,pose} of this.batches.values()){
      mesh.visible=mesh.count>0;
      if(!mesh.count)continue;
      mesh.instanceMatrix.needsUpdate=true;
      pose.needsUpdate=true;
    }
    if(this.squads)count=this.squads.appendContacts(this.contact,count);
    this.contact.count=count;
    this.contact.visible=count>0;
    if(!count)return;
    this.contact.instanceMatrix.needsUpdate=true;
    this.contact.instanceColor!.needsUpdate=true;
  }
  /** Return a fresh point so transient effects can retain it across updates. */
  fire(ship:ShipState,time:number):T.Vector3|undefined{
    const kind=guardKind(ship);
    if(!kind)return undefined;
    this.fired.set(ship.id,time);
    const origin=new T.Vector3().copy(ship.pos).multiplyScalar(KM);
    const length=dimensions(modelFor(kind,ship)).lengthKm*KM;
    if(kind==='silo')return origin.addScaledVector(T.Object3D.DEFAULT_UP,.065*length);
    const tip=kind==='rover' ? .44 : kind==='bastion' ? .57 : kind==='artillery' ? .82 : .53;
    const aim=this.heading.copy(ship.heading).normalize();
    if(kind==='bastion'){
      const side=(ship.stats.shotsFired%2?1:-1)*.09*length;
      const angle=Math.atan2(aim.x,aim.z);
      origin.x+=side*Math.cos(angle);
      origin.z-=side*Math.sin(angle);
    }
    return origin.addScaledVector(aim,length*tip);
  }
  dispose(){
    for(const {mesh} of this.batches.values()){
      mesh.geometry.dispose();mesh.material.dispose();mesh.dispose();
    }
    this.contact.geometry.dispose();
    this.contact.material.dispose();
    this.contact.dispose();
    this.fired.clear();
    this.batches.clear();
    this.group.clear();
    this.group.removeFromParent();
  }
}
