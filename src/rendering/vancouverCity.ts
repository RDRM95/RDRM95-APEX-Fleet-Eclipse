import * as T from 'three';
import type { ShipState } from '@/simulation/types';
import { walkerBeat } from './stride';
import { Rng } from '@/core/rng';
import { sceneDefines, SCENE_COLOUR_GLSL } from './sceneColour';

/** Vancouver at the waterline. Units are 100 m. The cut through the peninsula
 * opens onto Burrard Inlet and the North Shore beyond it. */
type Quality = 'low' | 'medium' | 'high' | 'ultra';
type Block = { x:number; y:number; z:number; w:number; h:number; d:number; yaw:number; style:number; seed:number };
type Batch = { blocks: Block[]; mesh: T.InstancedMesh; district: Map<number, number[]> };
const sun = new T.Vector3(.35, .22, .91).normalize();
const preamble = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  uniform float clock;
  uniform vec3 solar;
  uniform sampler2D field;
  varying vec3 wp;
  vec3 atmosphere(vec3 col) {
    vec3 dir=wp-cameraPosition;
    float d=length(dir);
    float glow=max(0.,dot(dir/max(.001,d),solar));
    vec3 mist=mix(vec3(.36,.42,.55),vec3(.99,.65,.45),pow(glow,4.));
    return mix(col,mist,1.-exp(-.0075*d));
  }
  void finish(vec3 col){
    gl_FragColor=blendedOut(max(vec3(0.),col),1.);
  }
`;
const vertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 wp;
  void main(){
    wp=(modelMatrix*vec4(position,1.)).xyz;
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    #include <logdepthbuf_vertex>
  }
`;

// Clouds are a few filtered lookups against a single repeatable noise tile.
// The sun, ridge rim and path on the inlet all use the same bearing.
const sky = /* glsl */ `
  void main(){
    #include <logdepthbuf_fragment>
    vec3 ray=normalize(wp-cameraPosition);
    float h=max(ray.y,0.);
    float facing=max(0.,dot(ray,solar));
    float arc=length(ray-solar);
    vec3 zenith=vec3(.055,.115,.226);
    vec3 day=mix(vec3(.47,.53,.69),vec3(1.,.61,.39),pow(facing,3.));
    vec3 col=mix(day,zenith,1.-exp(-h*3.1));
    col+=vec3(.23,.18,.15)*exp(-h*7.);
    vec2 p=ray.xz/(h+.065)*vec2(.044,.114);
    p.x+=clock*.00038;
    float broad=texture2D(field,p*.32).r;
    float cloud=broad*.39+.34*texture2D(field,p).r+.17*texture2D(field,p*2.3).r+.10*texture2D(field,p*6.2).r;
    float veil=smoothstep(.39,.68,cloud)*smoothstep(.0,.12,h);
    vec3 underside=mix(vec3(.135,.18,.30),vec3(.42,.28,.34),facing*facing);
    vec3 rim=mix(vec3(.69,.68,.78),vec3(1.,.73,.49),facing);
    col=mix(col,mix(rim,underside,smoothstep(.43,.66,cloud)),veil*.93);
    col+=vec3(1.,.60,.21)*(exp(-arc*8.)*.52+exp(-arc*36.)*.54)*(1.-.52*veil);
    col=mix(col,vec3(1.,.99,.84),1.-smoothstep(.024,.027,arc));
    finish(col);
  }
`;
const ridge = /* glsl */ `
  void main(){
    #include <logdepthbuf_fragment>
    vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
    float l=dot(n,solar);
    float noise=texture2D(field,wp.xz*.025).r;
    float cap=smoothstep(10.,14.,wp.y+n.y*2.4+noise*4.);
    vec3 rock=mix(vec3(.055,.086,.155),vec3(.48,.35,.37),max(0.,l));
    rock=mix(rock,vec3(.75,.74,.81)+max(0.,l)*vec3(.35,.16,.10),cap*smoothstep(.58,1.,n.y));
    finish(atmosphere(rock*(.7+.44*noise)));
  }
`;
const water = /* glsl */ `
  uniform vec4 tracks[9]; // xz / length / half-strides
  uniform int count;
  // Intersect the mirrored viewing ray with a vertical section through the
  // walker. These few contours are only visible through moving wave crests.
  float capitalShade(vec2 path, vec2 offset, float slope, float noise) {
    float back=dot(path,offset);
    float h=back*slope;
    if(h<-.025 || h>1.15) return 0.;
    float x=abs(path.x*offset.y-path.y*offset.x+.08*noise);
    float body=1.-smoothstep(.13,.20,x+abs(h-.64)*.47);
    float outer=.235-.44*(h-.18)*(h-.18);
    float legs=(1.-smoothstep(.018,.055,abs(x-outer)))*(1.-smoothstep(.41,.60,h));
    float spine=(1.-smoothstep(.012,.046,x))*smoothstep(.08,.29,h);
    return max(max(legs,spine),body)*(1.-smoothstep(.83,1.06,h));
  }
  void main(){
    #include <logdepthbuf_fragment>
    vec3 eye=normalize(cameraPosition-wp);
    vec2 a=wp.xz*vec2(.097,.44);
    vec3 surf=texture2D(field,a+vec2(clock*.007,-clock*.018)).rgb;
    vec3 wave=texture2D(field,a*.21-vec2(clock*.006,-clock*.008)).rgb;
    vec3 n=normalize(vec3(.12*(surf.x+wave.x-1.),1.,.18*(surf.z+wave.z-1.)));
    vec3 refl=reflect(-eye,n);
    float sunward=max(0.,dot(refl,solar));
    float grazing=pow(1.-max(0.,eye.y),3.);
    vec3 col=mix(vec3(.042,.108,.156),vec3(.32,.40,.55),grazing);
    col+=vec3(1.,.53,.28)*(.38*pow(sunward,14.)+.75*pow(sunward,280.));
    float wind=texture2D(field,wp.xz*vec2(.027,.23)+clock*.0009).r;
    col+=vec3(.04,.12,.15)*(wind+surf.y-1.);
    float bank=1.-smoothstep(0.,6.,abs(abs(wp.x)-7.8));
    float streak=pow(texture2D(field,vec2(wp.z*.078,wp.x*.006+surf.y*.02)).b,6.);
    col+=bank*streak*vec3(1.,.68,.31)*.85;
    float shadow=0., foam=0.;
    float pixel=min(.24,length(fwidth(wp.xz)));
    for(int i=0;i<9;i++){
      if(i>=count)break;
      vec4 t=tracks[i];
      vec2 offset=(wp.xz-t.xy)/t.z;
      if(t.z>10.){
        float horizontal=max(.0001,length(eye.xz));
        float s=capitalShade(eye.xz/horizontal,offset,eye.y/horizontal,surf.g+wave.g-1.);
        shadow=max(shadow,s*(.32+.25*wind));
      }
      if(dot(offset,offset)>.53) continue;
      float d=length(offset*vec2(1.,1.2));
      shadow=max(shadow,.66*(1.-smoothstep(.085,.39,d)));
      float side=mod(floor(t.w),2.)*2.-1.;
      float age=fract(t.w);
      float r=length(offset-vec2(.205*side,-.055));
      float q=r+.026*(surf.x+wave.r-1.)-.23*age;
      float band=1.-smoothstep(.006,.024+pixel/t.z,abs(q-.04));
      foam=max(foam,band*(1.-age)*(.08+.34*surf.g));
    }
    col=mix(col,vec3(.015,.026,.046),shadow);
    col+=vec3(.57,.78,.91)*foam;
    finish(atmosphere(col));
    #ifdef REFLECT
      gl_FragColor.a=min(1.,.66+.24*eye.y+.08*wind+.32*shadow);
    #endif
  }
`;
const cityVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 wp, face, dim, feature, local;
  void main(){
    mat4 m=modelMatrix*instanceMatrix;
    dim=vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
    face=normalize(mat3(m)*(normal/dim));
    local=position*dim;
    feature=instanceColor;
    wp=(m*vec4(position,1.)).xyz;
    #ifdef MIRROR
      wp.y=-.09-wp.y;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    #include <logdepthbuf_vertex>
  }
`;
const facade = /* glsl */ `
  varying vec3 face, dim, feature, local;
  float random(vec2 cell){
    vec3 p=fract(vec3(cell.xyx)*vec3(.1031,.103,.0973));
    p+=dot(p,p.yzx+33.33);
    return fract((p.x+p.y)*p.z);
  }
  void main(){
    #include <logdepthbuf_fragment>
    vec3 n=normalize(face);
    float style=feature.x, seed=feature.y;
    float light=max(0.,dot(n,solar));
    vec3 col=vec3(.098,.13,.20)+vec3(.56,.31,.17)*light;
    vec3 ice=vec3(.39,.90,1.);
    vec3 gold=vec3(1.,.655,.29);
    if(style<.5){
      // Pavement, tracks and perimeter lights. Road widths stay fixed in world space.
      vec2 p=wp.xz/1.65;
      vec2 d=abs(fract(p)-.5)*1.65;
      float road=min(d.x,d.y);
      col=mix(vec3(.04,.055,.089),vec3(.12,.145,.175),smoothstep(.12,.14,road));
      vec2 px=fwidth(wp.xz);
      float walk=1.-smoothstep(.007,.018+min(.15,min(px.x,px.y)),abs(road-.11));
      float along=d.x<d.y?wp.z:wp.x;
      float signal=smoothstep(.76,.99,fract(along*3.+clock*.7));
      col+=gold*walk*(.28+.35*signal);
    } else if(style<5.5){
      vec3 sight=reflect(normalize(wp-cameraPosition),n);
      float warm=pow(max(0.,dot(sight,solar)),14.);
      float above=clamp(wp.y*.65,0.,1.);
      vec3 glass=mix(vec3(.066,.12,.185),vec3(.20,.38,.49),seed);
      col=glass*(.66+.39*n.x+.44*light+.32*sight.y)+vec3(.90,.48,.22)*warm;
      if(n.y>.55) {
        col=mix(vec3(.133,.173,.224),vec3(.34,.31,.35),seed);
        vec2 roof=abs(fract(local.xz*6.)-.5);
        col+=.034*step(.38,max(roof.x,roof.y));
      } else {
        float x=abs(n.x)>.62?local.z:local.x;
        float side=abs(n.x)>.62?dim.z:dim.x;
        vec2 uv=vec2(x,local.y)*vec2(22.,26.);
        vec2 width=fwidth(uv);
        float detail=1.-smoothstep(.7,2.8,max(width.x,width.y));
        vec2 pane=abs(fract(uv)-.5);
        float mask=(1.-smoothstep(.28,.45,pane.y))*(1.-smoothstep(.31,.48,pane.x));
        float room=random(floor(uv)+floor(seed*1436.));
        float floorLight=random(vec2(floor(uv.y),floor(seed*293.)));
        float on=step(.81,room*.78+.36*floorLight);
        vec3 lamp=mix(ice,gold,step(.47,seed));
        col*=1.-.24*detail*(1.-mask);
        col+=lamp*mix(.045,on*mask*(.38+.42*floorLight),detail);
        float pilaster=smoothstep(.43,.485,abs(x/side));
        col=mix(col,vec3(.16,.195,.25)+light*.46,pilaster*.9);
        float edge=dim.y*.5-local.y;
        if(style>1.5 && style<2.5) col+=ice*.75*(1.-smoothstep(.008,.028,abs(edge-.07)));
        if(style>2.5 && style<3.5) col+=ice*.78*step(.457,abs(x/side));
        if(style>3.5 && style<4.5) col+=gold*.72*(1.-smoothstep(.017,.035,abs(edge-.16)));
      }
      col*=.59+.41*above;
    } else if(style<6.5) col=vec3(.29,.35,.45)+.52*light;
    else if(style<7.5) col=ice;
    else if(style<8.5) col=gold;
    else if(style<9.5) col=vec3(.92,.085,.03)*(.48+.52*step(.67,fract(clock*.64+seed)));
    else col=vec3(.79,.81,.855)+.22*light;
    if(feature.z>.5){
      vec2 debris=wp.xz+vec2(0.,.009*clock);
      float heat=texture2D(field,.24*debris).g;
      col=mix(vec3(.08,.08,.09),vec3(1.,.38,.06),smoothstep(.47,.95,heat));
    }
    #ifdef MIRROR
      vec3 ray=wp-cameraPosition;
      vec2 surface=cameraPosition.xz+ray.xz*((-.045-cameraPosition.y)/min(-.00001,ray.y));
      float wave=texture2D(field,surface*vec2(.14,.58)+vec2(.03,.011)*clock).g;
      col=mix(vec3(.025,.067,.114),col, .18+.82*wave);
    #endif
    finish(atmosphere(col));
  }
`;

function cloudField(): T.DataTexture {
  const size=256, bytes=new Uint8Array(size*size*4), rng=new Rng('English Bay');
  for (let c=0;c<3;c++) {
    const grid=c===0?24:96, map=Float32Array.from({length:grid*grid},()=>rng.next());
    const at=(x:number,y:number)=>map[x%grid+y%grid*grid];
    const smooth=(t:number)=>t*t*(3-2*t);
    for(let i=0;i<size*size;i++){
      const x=(i%size)*grid/size, y=Math.floor(i/size)*grid/size;
      const l=Math.floor(x), b=Math.floor(y), dx=smooth(x-l), dy=smooth(y-b);
      bytes[i*4+c]=255*((at(l,b)*(1-dx)+at(l+1,b)*dx)*(1-dy)+(at(l,b+1)*(1-dx)+at(l+1,b+1)*dx)*dy);
      bytes[i*4+3]=255;
    }
  }
  const field=new T.DataTexture(bytes,size,size);
  field.wrapS=field.wrapT=T.RepeatWrapping;
  field.magFilter=T.LinearFilter; field.minFilter=T.LinearMipMapLinearFilter;
  field.generateMipmaps=true; field.needsUpdate=true;
  return field;
}

function mountains(quality:Quality):T.BufferGeometry {
  const rng=new Rng('North Shore'), sectors=quality==='low'?180:360, rows=quality==='low'?12:24;
  const positions:number[]=[], indices:number[]=[];
  for(let j=0;j<=rows;j++){
    for(let i=0;i<sectors;i++){
      const a=Math.PI*2*i/sectors;
      const r=82+j*160/rows+4*Math.sin(5*a);
      const crest=13+3*Math.cos(a*11)+2.8*Math.cos(a*22)+Math.sin(a*61)+2*Math.sin(a*8);
      const h=Math.max(0,crest- Math.abs(r-167-17*Math.sin(10*a))*.22);
      const relief=h*(.90+.13*Math.sin(34*a+r*.05))+rng.range(-1.2,1.2);
      positions.push(Math.cos(a)*r,j===0||j===rows?-4:relief,Math.sin(a)*r);
      if(j===rows)continue;
      const l=j*sectors+i, k=j*sectors+(i+1)%sectors;
      indices.push(l,k,l+sectors,k,k+sectors,l+sectors);
    }
  }
  const geo=new T.BufferGeometry();
  geo.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geo.setIndex(indices);
  return geo;
}

/** City detail is fixed by district at load. No per-building animation loops.
 * The tower mesh is editable only when a ground contact changes its footprint. */
export class VancouverCity {
  readonly group=new T.Group();
  private readonly field=cloudField();
  private readonly time={value:0};
  private readonly tracks=Array.from({length:9},()=>new T.Vector4());
  private readonly count={value:0};
  private readonly atmosphere:T.Mesh;
  private readonly batches:Batch[]=[];
  private readonly materials=new Set<T.ShaderMaterial>();
  private readonly shapes=new Set<T.BufferGeometry>();
  private readonly matrix=new T.Matrix4();

  constructor(quality:Quality,hdr=false){
    this.group.name='Vancouver • Burrard Inlet';
    const material=(frag:string,vert=vertex)=>{
      const mat=new T.ShaderMaterial({
        uniforms:{clock:this.time,solar:{value:sun},field:{value:this.field}},
        defines:sceneDefines(hdr),vertexShader:vert,fragmentShader:preamble+frag
      });
      this.materials.add(mat);
      return mat;
    };
    const mesh=(geo:T.BufferGeometry,mat:T.ShaderMaterial)=>{
      this.shapes.add(geo);
      const obj=new T.Mesh(geo,mat);
      this.group.add(obj);
      return obj;
    };
    const dome=material(sky);
    dome.side=T.BackSide; dome.depthWrite=false;
    this.atmosphere=mesh(new T.SphereGeometry(3000,24,16),dome);
    this.atmosphere.renderOrder=-100;
    this.atmosphere.frustumCulled=false;
    const terrain=material(ridge);
    terrain.side=T.DoubleSide;
    mesh(mountains(quality),terrain).renderOrder=-6;
    const ocean=material(water);
    ocean.uniforms.tracks={value:this.tracks};
    ocean.uniforms.count=this.count;
    if(quality!=='low'){
      ocean.defines.REFLECT='';
      ocean.blending=T.CustomBlending;
      ocean.blendSrc=T.SrcAlphaFactor;
      ocean.blendDst=T.OneMinusSrcAlphaFactor;
      ocean.blendSrcAlpha=T.OneFactor;
      ocean.blendDstAlpha=T.OneMinusSrcAlphaFactor;
    }
    mesh(new T.PlaneGeometry(3000,3000).rotateX(-Math.PI/2).translate(0,-.045,0),ocean).renderOrder=-2;

    const rng=new Rng('Vancouver skyline');
    const blocks:Block[]=[],towers:Block[]=[], round:Block[]=[];
    const box=(arr:Block[],x:number,y:number,z:number,w:number,h:number,d:number,style:number,yaw=0)=>{
      arr.push({x,y,z,w,h,d,style,yaw,seed:rng.next()});
    };
    const tile=1.65;
    const radius=quality==='low'?33:quality==='medium'?41:52;
    // Two inner-city shores and the low skyline across the harbour.
    for(const side of [-1,1]){
      box(blocks,side*50, -.13,-40,85,.26,120,0);
      box(blocks,side*7.52, .021,-40,.04,.028,120,8);
    }
    box(blocks,0,-.13,68,186,.26,72,0);
    box(blocks,0,-.13,-73,15.1,.26,54,0);
    for(let iz=-radius;iz<=radius;iz++)for(let ix=-radius;ix<=radius;ix++){
      const z=iz*tile, x=ix*tile, ax=Math.abs(x);
      if((ax<8 && z<32 && z>-46) || (z>19&&z<33) || Math.hypot(x,z)>radius*tile) continue;
      if((ax<13 && z>4 && z<17) || (ax<15&&z<-2&&z>-12)) {
        if((x>0 && z>0) || (z<0 && Math.abs(ax-12)<2.6&&Math.abs(z-(-6+Math.sign(x)*2))<2.5)) continue;
        const park=rng.range(.12,.35);
        box(towers,x,park*.5,z,1.12,park,1.14,1);
        continue;
      }
      const urban=Math.exp(-((ax-17)**2/270+z*z/850))+.53*Math.exp(-((x+8)**2+(z-41)**2)/170)
        +.48*Math.exp(-((x-41)**2+(z-15)**2)/245)+.36*Math.exp(-((x+38)**2+(z+29)**2)/350);
      const h=.1+rng.next()*.35+urban*(.24+Math.pow(rng.next(),1.9)*2.65);
      if (rng.chance(.06)) continue;
      const w=rng.range(.43,1.22),d=rng.range(.45,1.18),style=rng.int(1,6);
      const list=rng.chance(.095)&&h>1.3?round:towers;
      box(list,x,h/2,z,w,h,d,style);
      if(h>.97 && list===towers && rng.chance(.52)){
        box(towers,x+w*.46,h*.34,z-.25,.31,h*.68,d*.71,style);
      }
      if(h>1.16){
        box(towers,x,.112,z,1.32,.224,1.32,1);
        if(rng.chance(.68)) box(list,x,h+.1,z,w*.69,.2,d*.69,1);
        if(h>2.35){
          box(towers,x,h+.32,z,.036,.45,.036,6);
          box(towers,x,h+.555,z,.05,.035,.05,9);
        }
      }
    }
    // Canada Place. Five white fabric peaks set into the waterfront.
    box(blocks,8.9,.06,10,3.9,.12,8,6);
    box(towers,8.7,.29,10,3.1,.38,7.6,2);
    const sails:number[]=[];
    for(let i=0;i<5;i++){
      // The white fabric roof is suspended between off-centre peaks.
      const z=6.88+i*1.54;
      const peak=[8.19,1.45+.06*i,z+.08];
      const foot=[[7.08,.45,z-.77],[10.33,.45,z-.77],[10.33,.45,z+.77],[7.08,.45,z+.77]];
      for(let j=0;j<4;j++){
        const a=foot[j],b=foot[(j+1)%4];
        const mid=[(a[0]+b[0])*.5,.54,(a[2]+b[2])*.5];
        sails.push(...a,...peak,...mid,...mid,...peak,...b);
      }
      box(blocks,peak[0],peak[1]-.05,z+.08,.027,.39,.027,6);
    }
    const fabric=material(`
      void main(){
        #include <logdepthbuf_fragment>
        vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
        float l=abs(dot(n,solar));
        finish(atmosphere(mix(vec3(.48,.63,.73),vec3(1.,.88,.73),l)+.12*n.y));
      }
    `);
    fabric.side=T.DoubleSide;
    const sail=new T.BufferGeometry();
    sail.setAttribute('position',new T.Float32BufferAttribute(sails,3));
    mesh(sail,fabric);
    // Slipways, passenger piers and ferry shelters.
    for(const side of [-1,1]){
      for(const z of [-19,-15,-11,-7,0,4,8,12]){
        if(side===1&&z>=4) continue;
        const l=rng.range(.92,2.8);
        box(blocks,side*(7.6-l*.5),.03,z,l,.08,.67,6);
        box(blocks,side*(7.6-l*.5),.092,z+.27,l,.021,.022,8);
        box(towers,side*(7.7-l*.34),.17,z,l*.51,.18,.43,2);
        for(let k=0;k<3;k++)box(blocks,side*(7.6-l*(k+.4)/3),.048,z-.51,.25,.083,.13,10);
      }
    }
    // Harbour Centre and a pair of taller, stepped arcology spires.
    box(round,12,1.29,7,.82,2.58,.82,1);
    box(round,12,2.4,7,1.79,.28,1.79,4);
    box(round,12,2.58,7,1.56,.056,1.56,7);
    box(towers,12,2.97,7,.05,.87,.05,6);
    for(const side of [-1,1]){
      const x=side*11,z=-6+side*2;
      box(towers,x,.29,z,3,.58,3,2);
      for(let k=0;k<3;k++){
        const y=4.3-.72*k+.4*side;
        box(towers,x+side*.64*k,y/2,z+k*.28,.60,y,1.18,3);
        box(towers,x+side*.64*k,y+.02,z+k*.28,.62,.05,1.2,7);
      }
    }
    // The inlet crossings. Catenaries and hangers share a single geometry.
    const cableSegments:T.Vector3[]=[];
    const cable=(x:number,y:number,z:number,x2:number,y2:number)=>{
      cableSegments.push(new T.Vector3(x,y,z), new T.Vector3(x2,y2,z));
    };
    for(const z of [18.5,-27.5]){
      box(blocks,0,.53,z,17,.099,.42,6);
      for(const side of [-1,1]){
        box(blocks,0,.59,z+side*.20,17,.021,.019,8);
        const height=(x:number)=>.86+1.4*(x/5.7)**2;
        for(let i=-24;i<24;i++){
          const x=i*5.7/24, x2=(i+1)*5.7/24;
          cable(x,height(x),z+side*.2,x2,height(x2));
          if(i%2===0)cable(x,height(x),z+side*.2,x,.6);
        }
        for(const x of [-5.7,5.7]){
          cable(x,2.26,z+side*.2,x*1.45,.59);
          box(blocks,x,2.09,z,.11,.09,.58,6);
          box(blocks,x,1.24,z,.11,.09,.58,6);
          box(blocks,x,1.17,z+side*.20,.118,2.34,.118,6);
          box(blocks,x,2.38,z+side*.20,.07,.08,.07,9);
        }
      }
    }
    const wireGeo=new T.BufferGeometry().setFromPoints(cableSegments);
    const wireMat=material(`
      void main(){
        #include <logdepthbuf_fragment>
        finish(atmosphere(vec3(.48,.40,.38)));
      }
    `);
    this.shapes.add(wireGeo);
    this.group.add(new T.LineSegments(wireGeo,wireMat));
    const walls=material(facade,cityVertex);
    const mirrored=material(facade,cityVertex);
    mirrored.defines.MIRROR='';
    mirrored.side=T.BackSide;
    const batch=(list:Block[],geometry:T.BufferGeometry,damageable:boolean)=>{
      // All near-shore reflections use the same matrices as their buildings.
      // Sort coastal blocks first so only a short instance range is redrawn.
      const inland=(b:Block)=>Math.min(Math.abs(b.x),Math.abs(b.z-26));
      list.sort((a,b)=>inland(a)-inland(b));
      const obj=new T.InstancedMesh(geometry,walls,list.length);
      const district=new Map<number,number[]>();
      const color=new T.Color();
      list.forEach((item,index)=>{
        obj.setMatrixAt(index,this.transform(item));
        obj.setColorAt(index,color.setRGB(item.style,item.seed,0));
        if(damageable){
          const key=Math.floor(item.x/6)*1024+Math.floor(item.z/6);
          const group=district.get(key)??[];
          group.push(index);
          district.set(key,group);
        }
      });
      this.group.add(obj);
      this.shapes.add(geometry);
      if(damageable)this.batches.push({mesh:obj,blocks:list,district});
      if(quality!=='low'){
        const reflection=new T.InstancedMesh(geometry,mirrored,0);
        reflection.instanceMatrix=obj.instanceMatrix;
        reflection.instanceColor=obj.instanceColor;
        const last=list.findIndex(b=>inland(b)>17);
        reflection.count=last<0?list.length:last;
        reflection.renderOrder=-4;
        reflection.frustumCulled=false;
        this.group.add(reflection);
      }
    };
    const cube=new T.BoxGeometry(1,1,1);
    batch(blocks,cube,false);
    batch(towers,cube,true);
    batch(round,new T.CylinderGeometry(.5,.5,1,12),true);
  }

  private transform(b:Block):T.Matrix4 {
    return this.matrix.makeRotationY(b.yaw).scale(new T.Vector3(b.w,b.h,b.d)).setPosition(b.x,b.y,b.z);
  }

  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[]=[]):void{
    let n=0;
    for(const ship of ships){
      if(ship.fleetId!=='van-ground'||!ship.alive||ship.escaped)continue;
      this.tracks[n++].set(ship.pos.x*10,ship.pos.z*10,ship.lengthKm*10,walkerBeat(ship,time));
      if(n===this.tracks.length)break;
    }
    this.count.value=n;
    this.time.value=time;
    this.atmosphere.position.copy(camera.position);
  }

  impact(point:T.Vector3,strength:number):void{
    if(point.y>7 || strength<=0)return;
    const radius=1+T.MathUtils.clamp(strength,0,1)*3.4;
    const cx=Math.floor(point.x/6), cz=Math.floor(point.z/6);
    for(const {blocks,mesh,district} of this.batches){
      let changed=false;
      for(let x=cx-1;x<=cx+1;x++)for(let z=cz-1;z<=cz+1;z++)for(const i of district.get(x*1024+z)??[]){
        const b=blocks[i];
        const r2=(b.x-point.x)**2+(b.z-point.z)**2;
        // Collapse the entire column including its crown, lamps and mast. A
        // height-only test would leave the rooftop suspended in the air.
        if(r2>radius*radius || mesh.instanceColor!.getZ(i)>.5) continue;
        const scale=.08+.07*Math.abs(Math.sin(b.x*19+b.z*31))+.17*r2/(radius*radius);
        b.y*=scale; b.h*=scale;
        mesh.setMatrixAt(i,this.transform(b));
        mesh.instanceColor!.setZ(i,1);
        changed=true;
      }
      if(changed) {
        mesh.instanceMatrix.needsUpdate=true;
        mesh.instanceColor!.needsUpdate=true;
      }
    }
  }

  dispose():void{
    for(const item of this.group.children)if(item instanceof T.InstancedMesh)item.dispose();
    this.group.removeFromParent();
    this.group.clear();
    for(const mat of this.materials)mat.dispose();
    for(const geo of this.shapes)geo.dispose();
    this.field.dispose();
  }
}
