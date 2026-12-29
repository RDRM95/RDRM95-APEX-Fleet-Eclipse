import * as T from 'three';
import { HALO_ROVERS, groundRadius, type GroundPlan } from '@/simulation/groundPlan';
import type { ShipState } from '@/simulation/types';
import { GUARD_SPECS, guardKind } from '@/simulation/homeGuard';
import { CITY_SITES, grounded } from '@/simulation/vancouver';
import { walkerBeat } from './stride';
import { CityCollapse, CityLot, type CityBlock as Block } from './cityCollapse';
import { Rng } from '@/core/rng';
import { sceneDefines, SCENE_COLOUR_GLSL } from './sceneColour';

/** Vancouver at the waterline. Units are 100 m. The cut through the peninsula
 * opens onto Burrard Inlet and the North Shore beyond it. */
type Quality = 'low' | 'medium' | 'high' | 'ultra';
const sun = new T.Vector3(.35, .22, .91).normalize();
/** Cut out the two downtown blocks. A single 300 km plane crossing the
 * near clip can write ocean depth in front of the road in a street view.
 * Keep the inlet and outer water in one batch with a small overlap at the quays. */
function inletGeometry() {
  const points:number[]=[];
  const tile=(left:number,right:number,near:number,far:number)=>{
    const y=-.045;
    points.push(left,y,near, left,y,far, right,y,far, left,y,near, right,y,far, right,y,near);
  };
  tile(-1500,1500,-1500,-99.9);
  // Keep the north bank out of the 300 km ocean triangles too. From an
  // oblique landing approach the near-clipped sea used to cover its roads.
  tile(-1500,1500,103.9,1500);
  tile(-1500,-92.4,-99.9,103.9);
  tile(92.4,1500,-99.9,103.9);
  tile(-92.4,92.4,19.9,32.1);
  tile(-7.6,7.6,-46.1,19.9);
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(points,3));
  return geometry;
}
const preamble = /* glsl */ `
  #include <logdepthbuf_pars_fragment>
  ${SCENE_COLOUR_GLSL}
  uniform float clock;
  uniform vec3 solar;
  uniform sampler2D field;
  varying vec3 wp;
  // Distant ridges and ocean blend into the same sunlit haze as the sky.
  vec3 horizon(vec3 ray) {
    float s=max(0.,dot(ray,solar));
    vec3 edge=mix(vec3(.70,.71,.84),vec3(1.23,.79,.54),s*s*s);
    vec3 mist=mix(vec3(.36,.42,.55),vec3(.99,.65,.45),pow(max(0.,s),4.));
    return mix(edge,mist,smoothstep(.0,.18,-ray.y));
  }
  vec3 atmosphere(vec3 col) {
    vec3 dir=wp-cameraPosition;
    float d=length(dir);
    float glow=max(0.,dot(dir/max(.001,d),solar));
    vec3 mist=mix(vec3(.36,.42,.55),vec3(.99,.65,.45),pow(max(0.,glow),4.));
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
    vec3 day=mix(vec3(.47,.53,.69),vec3(1.,.61,.39),pow(max(0.,facing),3.));
    vec3 col=mix(day,zenith,1.-exp(-h*3.1));
    col+=vec3(.23,.18,.15)*exp(-h*7.);
    vec2 p=ray.xz/(h+.065)*vec2(.044,.114);
    p.x+=clock*.00038;
    float broad=texture2D(field,p*.32).r;
    float cloud=broad*.39+.34*texture2D(field,p).r+.17*texture2D(field,p*2.3).r+.10*texture2D(field,p*6.2).r;
    // Break up the storm front at a much finer scale than the high veil.
    float cirrus=texture2D(field,p*vec2(7.,22.)-clock*.00078).g;
    cloud+=.097*(cirrus-.5)+.084*(texture2D(field,p*11.).r-.5);
    float veil=smoothstep(.34,.68,cloud)*smoothstep(.0,.12,h);
    vec3 underside=mix(vec3(.135,.18,.30),vec3(.42,.28,.34),facing*facing);
    vec3 rim=mix(vec3(.69,.68,.78),vec3(1.,.73,.49),facing);
    col=mix(col,mix(rim,underside,smoothstep(.43,.66,cloud)),veil*.93);
    col+=vec3(1.,.60,.21)*(exp(-arc*8.)*.52+exp(-arc*36.)*.54)*(1.-.52*veil);
    float scatter=exp(-3.4*arc);
    col+=vec3(.12,.058,.022)*scatter*max(.0,1.-h*3.);
    col=mix(col,vec3(1.,.99,.84),1.-smoothstep(.024,.027,arc));
    col=mix(col,horizon(ray),1.-smoothstep(-.002,.035,ray.y));
    finish(col);
  }
`;
const ridge = /* glsl */ `
  void main(){
    #include <logdepthbuf_fragment>
    vec3 n=normalize(cross(dFdx(wp),dFdy(wp)));
    float l=dot(n,solar);
    float noise=texture2D(field,wp.xz*.025).r;
    float vein=texture2D(field,wp.xz*vec2(.066,.031)+wp.y*.024).b;
    float cap=smoothstep(10.,14.,wp.y+n.y*2.4+noise*4.);
    vec3 rock=mix(vec3(.055,.086,.155),vec3(.48,.35,.37),max(0.,l));
    rock=mix(rock,vec3(.75,.74,.81)+max(0.,l)*vec3(.35,.16,.10),cap*smoothstep(.58,1.,n.y));
    rock*=.7+.45*noise+.31*(vein-.5);
    rock=mix(rock,vec3(.18,.247,.34),.42*(1.-smoothstep(0.,6.,wp.y)));
    vec3 ray=normalize(wp-cameraPosition);
    vec3 haze=horizon(ray);
    float farRidge=smoothstep(225.,710.,length(wp.xz));
    vec3 crag=mix(vec3(.096,.12,.23),rock,.086);
    float snow=smoothstep(18.,34.,wp.y+6.*noise+3.*vein);
    crag+=.13*snow+.075*noise;
    finish(mix(atmosphere(rock),mix(crag,haze,.72+.21*farRidge),smoothstep(220.,286.,length(wp.xz))));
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
    float grazing=pow(max(0.,1.-max(0.,eye.y)),3.);
    vec3 col=mix(vec3(.042,.108,.156),vec3(.32,.40,.55),grazing);
    col+=vec3(1.,.53,.28)*(.38*pow(max(0.,sunward),14.)+.75*pow(max(0.,sunward),280.));
    float wind=texture2D(field,wp.xz*vec2(.027,.23)+clock*.0009).r;
    col+=vec3(.04,.12,.15)*(wind+surf.y-1.);
    float bank=1.-smoothstep(0.,6.,abs(abs(wp.x)-7.8));
    float streak=pow(max(0.,texture2D(field,vec2(wp.z*.078,wp.x*.006+surf.y*.02)).b),6.);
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
    float farWater=smoothstep(172.,414.,length(wp.xz));
    finish(mix(atmosphere(col),horizon(-eye),farWater));
    #ifdef REFLECT
      gl_FragColor.a=min(1.,.66+.24*eye.y+.08*wind+.32*shadow+farWater);
    #endif
  }
`;
const cityVertex = /* glsl */ `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  varying vec3 wp, face, dim, feature, local;
  uniform float clock;
  void main(){
    mat4 m=modelMatrix*instanceMatrix;
    dim=vec3(length(m[0].xyz),length(m[1].xyz),length(m[2].xyz));
    face=normalize(mat3(m)*(normal/dim));
    local=position*dim;
    feature=instanceColor;
    wp=(m*vec4(position,1.)).xyz;
    // The transit vehicles share the city's draw call and animate solely from simulation time.
    if(feature.x>=11. && feature.x<=12.){
      float dir=feature.x<11.5?1.:-1.;
      wp.x+=mod(m[3].x+dir*clock*.52+8.3,16.6)-8.3-m[3].x;
    }
    if(feature.x==14.){
      // Three tapered crowns form each conifer in the promenade batch.
      wp.xz=m[3].xz+(wp.xz-m[3].xz)*(position.y>0.?.09:1.);
    }
    if(feature.x==13.){
      float dir=sign(m[3].x);
      wp.z+=mod(m[3].z+dir*clock*.235+25.,42.)-25.-m[3].z;
      wp.y+=.017*sin(2.5*clock+m[3].z);
    }
    #ifdef MIRROR
      wp.y=-.09-wp.y;
    #endif
    gl_Position=projectionMatrix*viewMatrix*vec4(wp,1.);
    #include <logdepthbuf_vertex>
  }
`;
const facade = /* glsl */ `
  varying vec3 face, dim, feature, local;
  uniform vec4 tracks[9];
  uniform int count;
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
      float small=1.-smoothstep(.011,.058,max(px.x,px.y));
      float walk=1.-smoothstep(.007,.018+min(.15,min(px.x,px.y)),abs(road-.11));
      float along=d.x<d.y?wp.z:wp.x;
      float across=d.x<d.y?wp.x:wp.z;
      float lane=fract(across/1.65)-.5;
      float direction=sign(lane);
      float line=floor(across/1.65);
      float idx=random(vec2(line,direction));
      float flow=along*2.65+clock*direction*(.48+.38*idx)+idx*45.;
      float signal=1.-smoothstep(.049,.14,abs(fract(flow)-.5));
      float traffic=(1.-smoothstep(.007,.017,abs(abs(lane)-.032)))*signal;
      // Traffic light trails resolve into painted lanes at street height.
      float closeup=1.-smoothstep(.3,1.5,distance(cameraPosition,wp));
      col+=mix(vec3(1.,.16,.04),vec3(.81,.92,1.),step(0.,direction))*traffic*small*(1.-closeup);
      if(closeup>0.){
        float divider=1.-smoothstep(.0009,.0018+min(.03,min(px.x,px.y)),abs(road-.003));
        float shoulder=1.-smoothstep(.001,.002+min(.03,min(px.x,px.y)),abs(road-.088));
        float bolts=step(.93,fract(along*12.));
        col+=closeup*step(.233,max(d.x,d.y))*(gold*.56*divider+ice*shoulder*(.18+.59*bolts));
        col*=.84+.26*texture2D(field,wp.xz*1.4).r*closeup+.16*(1.-closeup);
      }
      float zebra=(1.-step(.105,road))*step(.14,max(d.x,d.y))*(1.-step(.204,max(d.x,d.y)));
      col+=zebra*step(.48,fract(road*54.))*.22*small;
      float pavement=texture2D(field,wp.xz*.04).r;
      col*=.76+.44*pavement;
      col+=gold*walk*(.45+.55*small)*(.12+.16*smoothstep(.3,.8,pavement));
      col*=.65+.35*(1.-smoothstep(.1,.39,road));
      float farBlock=smoothstep(29.,45.,max(abs(wp.x),abs(wp.z)));
      if (farBlock>0.){
        float green=texture2D(field,wp.xz*.018).r;
        col=mix(col,mix(vec3(.032,.055,.066),vec3(.082,.16,.152),green),farBlock);
      }
      // Soft, street-level shade cast by the walker.
      for(int k=0;k<9;k++){
        if(k>=count)break;
        vec4 unit=tracks[k];
        vec2 q=(wp.xz-unit.xy)/unit.z;
        float v=dot(q,q);
        col*=.53+.47*smoothstep(.024,.14,v);
      }
    } else if(style<5.5){
      vec3 sight=reflect(normalize(wp-cameraPosition),n);
      float warm=pow(max(0.,dot(sight,solar)),14.);
      float above=clamp(wp.y*.65,0.,1.);
      vec3 glass=mix(vec3(.066,.12,.185),vec3(.20,.38,.49),seed);
      col=glass*(.66+.39*n.x+.44*light+.32*sight.y)+vec3(.90,.48,.22)*warm;
      if(n.y>.55) {
        col=mix(vec3(.133,.173,.224),vec3(.34,.31,.35),seed);
        float closeRoof=1.-smoothstep(.015,.056,length(fwidth(local.xz)));
        vec2 roof=abs(fract(local.xz*6.)-.5);
        col+=.034*closeRoof*step(.38,max(roof.x,roof.y));
        float deck=max(abs(local.x/dim.x),abs(local.z/dim.z));
        col*=.75+.25*step(.37,deck);
        float rim=1.-smoothstep(.004,.019,abs(deck-.41));
        col+=rim*.16*ice*closeRoof;
        if(seed>.7&&dim.x>.75&&dim.z>.75){
          // Painted circle and twin bars on a subset of helipads.
          vec2 a=local.xz/min(dim.x,dim.z);
          float pad=1.-smoothstep(.008,.019,abs(length(a)-.26));
          float paint=step(abs(abs(a.x)-.083),.02)*step(abs(a.y),.132)
                     +step(abs(a.y),.017)*step(abs(a.x),.085);
          col+=gold*.62*(pad+paint)*closeRoof;
        }
      } else {
        float x=abs(n.x)>.62?local.z:local.x;
        float side=abs(n.x)>.62?dim.z:dim.x;
        vec2 uv=vec2(x,local.y)*vec2(17.+floor(seed*10.),24.);
        vec2 width=fwidth(uv);
        float pixel=max(width.x,width.y);
        float detail=1.-smoothstep(.30,1.47,pixel);
        float ribbon=1.-smoothstep(.6,1.95,pixel);
        vec2 pane=abs(fract(uv)-.5);
        float mask=(1.-smoothstep(.28,.45,pane.y))*(1.-smoothstep(.31,.48,pane.x));
        float room=random(floor(uv)+floor(seed*1436.));
        float floorLight=random(vec2(floor(uv.y),floor(seed*293.)));
        float on=step(.81,room*.78+.36*floorLight);
        vec3 lamp=mix(ice,gold,step(.47,seed));
        col*=1.-.24*detail*(1.-mask);
        // Average emissive coverage once a window spans less than one pixel.
        // Groups of occupied floors can still be read from further away.
        float row=mix(.043,.027+.10*floorLight,ribbon);
        col+=lamp*mix(row,on*mask*(.35+.36*floorLight),detail);
        float pilaster=smoothstep(.43,.485,abs(x/side));
        col*=mix(.935,.72+.28*smoothstep(.0,.26,abs(fract(uv.y*.2)-.5)),ribbon);
        col+=light*.07*ice;
        if(seed>.68){
          // Vertical brise-soleil in front of the glass, and contrasting mechanical floors.
          float fin=1.-smoothstep(.018,.067,abs(fract(x*8.)-.5));
          col=mix(col,vec3(.29,.33,.40)+.34*light,fin*detail);
          col*=mix(.98,.62+.38*step(.045,fract(local.y*1.6)),ribbon);
        }
        col=mix(col,vec3(.16,.195,.25)+light*.46,pilaster*.9);
        float edge=dim.y*.5-local.y;
        if(style>1.5 && style<2.5) col+=ice*.75*ribbon*(1.-smoothstep(.008,.028,abs(edge-.07)));
        if(style>2.5 && style<3.5) col+=ice*.78*ribbon*step(.457,abs(x/side));
        if(style>3.5 && style<4.5) col+=gold*.72*ribbon*(1.-smoothstep(.017,.035,abs(edge-.16)));
      }
      col*=.59+.41*above;
    } else if(style<6.5) col=vec3(.29,.35,.45)+.52*light;
    else if(style<7.5) col=ice;
    else if(style<8.5){
      col=gold;
      if(dim.z>100.){
        float lens=smoothstep(.02,.074,abs(fract(wp.z*3.2)-.5));
        col=mix(vec3(.085,.094,.12),gold,.69*lens);
      }
    }
    else if(style<9.5) col=vec3(.92,.085,.03)*(.48+.52*step(.67,fract(clock*.64+seed)));
    else if(style<10.5) col=vec3(.79,.81,.855)+.22*light;
    else if(style<=13.5){
      float bar=style>12.5?local.z/dim.z:local.x/dim.x;
      col=mix(vec3(.27,.31,.39),vec3(.7,.75,.83),seed);
      if(abs(local.y/dim.y)<.22&&abs(n.y)<.6)col=mix(ice,gold,seed)*(.43+.5*step(.21,fract(bar*9.)));
      if(abs(bar)>.445)col=bar<0.?vec3(1.,.06,.021):vec3(.76,.91,1.);
    }
    else if(style<14.5){
      float fir=texture2D(field,wp.xy*1.67+wp.z*.91).r;
      float tone=.66+.38*fir+.34*(local.y/dim.y);
      col=(vec3(.045,.143,.129)+.084*seed+light*vec3(.16,.11,.055))*tone;
    }
    else if(style<15.5)col=vec3(.073,.086,.123)+light*.25;
    else {
      // A level service apron set into the streets below the garrison.
      vec2 a=local.xz/dim.xz;
      vec2 u=abs(a);
      float ring=max(max(u.x,u.y),dot(u,vec2(.7071)));
      bool lane=style>16.5;
      if(!lane&&ring>.499)discard;
      vec2 tile=abs(fract(local.xz/.144)-.5);
      float edge=max(tile.x,tile.y);
      float seam=smoothstep(.46,.50,edge);
      float grain=texture2D(field,wp.xz*.185).g;
      float value=.11+.055*grain-.061*seam;
      col=vec3(.82,.98,1.29)*value;
      if(lane){
        float dash=step(.38,fract(wp.z*3.))*smoothstep(.368,.386,u.x)*(1.-smoothstep(.40,.41,u.x));
        col+=mix(vec3(.46,.51,.57),gold,step(.8,fract(wp.z*.6)))*dash;
        col+=vec3(.14,.15,.16)*smoothstep(.46,.47,u.x);
      } else {
        float ang=atan(a.y,a.x)*1.2732395;
        float mark=abs(fract(ang+.5)-.5);
        float band=1.-smoothstep(.009,.012,abs(ring-.389));
        col+=vec3(.42,.46,.51)*band*step(.14,mark);
        col+=ice*band*(1.-step(.054,mark));
        col+=.21*vec3(.32,.36,.45)*smoothstep(.428,.458,ring);
        col+=gold*.72*step(.38,mark)*(1.-smoothstep(.006,.010,abs(ring-.457)));
      }
    }
    if(feature.z>.5){
      // Cooler ash, buckled dark metal and a few persistent seams of fire.
      float age=max(0.,clock-feature.z+1.);
      vec2 rubble=wp.xz+wp.y*vec2(.68,.27);
      float ash=texture2D(field,rubble*.15).r;
      float split=texture2D(field,rubble*.21).g;
      float spark=texture2D(field,rubble*.14+vec2(.012,.031)*clock).b;
      vec3 slabs=mix(vec3(.034,.039,.052),vec3(.29,.27,.24),ash);
      col=slabs*(.24+.48*light+.23*seed+.19*n.y+.25*split);
      float cool=smoothstep(3.,36.+seed*35.,age);
      float crack=smoothstep(.66+.15*cool,.925,split+.16*spark);
      col+=vec3(1.,.22,.031)*crack*(1.3-.59*cool)*(.50+.5*spark);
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
  // Two distant, staggered ridgelines behind the rocky North Shore.
  // The aerial camera can see over the foreground mountains.
  for(let ring=0;ring<2;ring++){
    const offset=positions.length/3;
    for(let i=0;i<sectors;i++){
      const a=Math.PI*2*i/sectors, phase=a+ring*2.11;
      const radius=350+ring*240+Math.cos(a*7)*27;
      const crest=22+ring*12+5*Math.sin(11*phase)+3*Math.cos(42*phase)+rng.range(-2,2);
      for(let j=0;j<3;j++) {
        const r=radius+(j-1)*88;
        positions.push(Math.cos(a)*r,j===1?crest:-5,Math.sin(a)*r);
        if(j===2)continue;
        const l=offset+i*3+j, k=offset+((i+1)%sectors)*3+j;
        indices.push(l,k,l+1,k,k+1,l+1);
      }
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
  private readonly collapse:CityCollapse;
  private readonly size=new T.Vector3();
  private readonly installations:{x:number;z:number;r:number;height:number}[]=[];
  clearSight(eye:T.Vector3,look:T.Vector3){
    // A free deployment can occupy a street corner or a neighbouring
    // battery's usual camera. Check the eye only, as the target may be a gun.
    for(const s of this.installations){
      if(eye.y<s.height && (eye.x-s.x)**2+(eye.z-s.z)**2<s.r*s.r)return false;
    }
    return this.collapse.clearSight(eye,look);
  }
  get collapsedBuildings():number {return this.collapse.collapsed;}
  get collapsingBuildings():number {return this.collapse.moving;}
  set onCollapse(f:((point:T.Vector3,strength:number)=>void)|undefined){this.collapse.onCollapse=f;}
  private readonly materials=new Set<T.ShaderMaterial>();
  private readonly shapes=new Set<T.BufferGeometry>();
  private readonly matrix=new T.Matrix4();

  constructor(quality:Quality,hdr=false,ships:readonly ShipState[]=[],plan?:GroundPlan){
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
    const inlet=mesh(inletGeometry(),ocean);
    inlet.name='Burrard Inlet';
    inlet.renderOrder=-2;

    this.collapse=new CityCollapse(this.group,this.field,this.time,hdr,quality==='low');
    let rng=new Rng('Burrard 06');
    const blocks:Block[]=[],towers:Block[]=[], round:Block[]=[], spires:Block[]=[];
    let lot:CityLot|undefined;
    const box=(arr:Block[],x:number,y:number,z:number,w:number,h:number,d:number,style:number,yaw=0)=>{
      arr.push({x,y,z,w,h,d,style,yaw,seed:rng.next(),lot:arr===blocks?undefined:lot});
    };
    // Index only the affected parcels at deployment. The rest of the
    // skyline keeps its deterministic per-lot seed at every quality level.
    const tile=1.65;
    const vacant=new Set<number>();
    const reserve=(x:number,z:number,r:number,patrol=0)=>{
      const x1=Math.floor((x+r)/tile),z1=Math.floor((z+r+patrol)/tile);
      for(let i=Math.ceil((x-r)/tile);i<=x1;i++)for(let j=Math.ceil((z-r-patrol)/tile);j<=z1;j++){
        if((i*tile-x)**2+Math.max(0,Math.abs(j*tile-z)-patrol)**2<r*r)vacant.add(i*1024+j);
      }
    };
    const pads:{x:number;z:number;diameter:number;yaw:number;patrol?:boolean}[]=[];
    const squads:{x:number;z:number;r:number}[]=[];
    if(plan){
      for(const post of plan.units){
        // Use the original order, even on replay after a squad has moved.
        const x=post.x*10,z=post.z*10,r=groundRadius(post.kind,post.variant)*10;
        if(post.kind==='infantry'){
          // One possible occupied block between the squad and the nearest
          // road. Leave neighbouring blocks intact on both sides of a lane.
          squads.push({x,z,r});
          const i=Math.round(x/tile),j=Math.round(z/tile);
          if(Math.abs(x-i*tile)<.78 && Math.abs(z-j*tile)<.78)vacant.add(i*1024+j);
          continue;
        }
        const tower=post.kind==='tower';
        this.installations.push({x,z,r,height:tower?2.6:1.25*r});
        // The podium's half diagonal is 93 m. Reserve room for the longest
        // barrel to traverse as well as the octagonal pad, which fits inside r.
        reserve(x,z,post.kind==='tower'?2.49:.93+Math.max(r,(post.variant?HALO_ROVERS[post.variant]:GUARD_SPECS[post.kind]).lengthKm*8.5));
        if(!tower)pads.push({x,z,diameter:1.84*r,yaw:post.yaw});
      }
    }else{
      for(const {x,z} of CITY_SITES){
        this.installations.push({x:10*x,z:10*z,r:1.55,height:2.6});
        reserve(x*10,z*10,2.49);
      }
      for(const ship of ships){
        const kind=guardKind(ship);
        if(!kind)continue;
        const length=GUARD_SPECS[kind].lengthKm*10;
        const x=ship.pos.x*10,z=ship.pos.z*10,patrol=kind==='rover';
        reserve(x,z,1.95*length+.93,patrol?.6:0);
        pads.push({x,z,diameter:1.68*length,yaw:0,patrol});
      }
    }
    const radius=quality==='low'?33:quality==='medium'?41:52;
    // Two inner-city shores and the low skyline across the harbour.
    for(const side of [-1,1]){
      box(blocks,side*50, -.13,-40,85,.26,120,0);
      box(blocks,side*7.52, .021,-40,.04,.028,120,8);
    }
    box(blocks,0,-.13,68,186,.26,72,0);
    box(blocks,0,-.13,-73,15.1,.26,54,0);
    // The same lot has the same footprint at each quality level. Lower
    // presets drop the most distant neighbourhoods, never the downtown core.
    for(let iz=-radius;iz<=radius;iz++)for(let ix=-radius;ix<=radius;ix++){
      let z=iz*tile, x=ix*tile;
      const ax=Math.abs(x);
      if((ax<8 && z<32 && z>-46) || (z>19&&z<33) || Math.hypot(x,z)>radius*tile) continue;
      if(x>0&&x<13&&z>5&&z<15)continue;
      if(vacant.has(ix*1024+iz))continue;
      if(Math.hypot(ax-15,z+9)<2.04 || Math.hypot(ax-21,z-4)<2.04)continue;
      rng=new Rng(Math.imul(ix+520,13441)^Math.imul(iz+17,270013));
      // Outside downtown, the roads follow the valley rather than extending
      // a straight grid all the way to the mountain ridges.
      const outlying = z>32 || ax>31 || z< -31;
      let neighbourhood = 1;
      if (outlying) {
        const fade = Math.min(1, Math.max(0, Math.max(ax, Math.abs(z))-30)/12);
        const band = Math.sin(.175*x+.075*z)+.68*Math.cos(.265*z-.11*x)+.48*Math.cos(.34*x+.08*z);
        if (band < -.76 && rng.next()<fade*.84) continue;
        neighbourhood += fade*(.3*band + .15);
        x += fade*(.69*Math.sin(.4*z)+rng.range(-.25,.25));
        z += fade*(1.03*Math.sin(.245*x)+rng.range(-.23,.23));
        // The outer neighbourhoods wander off-grid. Keep a full half
        // diagonal of support where a parcel borders a seawall.
        if (iz*tile>=32) z=Math.max(z,32.84);
        else {
          z=Math.min(z,19.16);
          if (iz*tile<=-46) z=Math.min(z,-46.84);
          else if(Math.abs(x)<8.34) x=Math.sign(x)*8.34;
        }
      }
      const urban=Math.exp(-((ax-17)**2/270+z*z/850))+.53*Math.exp(-((x+8)**2+(z-41)**2)/170)
        +.48*Math.exp(-((x-41)**2+(z-15)**2)/245)+.36*Math.exp(-((x+38)**2+(z+29)**2)/350);
      const h=neighbourhood*(.12+rng.next()*.32+urban*(.17+Math.pow(rng.next(),1.73)*3.23));
      const close=ax<26 && z>-24 && z<20;
      if (!close && rng.chance(.09)) continue;
      const w=rng.range(.52,1.13),d=rng.range(.48,1.12),style=rng.int(1,6);
      const shape=rng.next(), list=h<1.05?towers:shape<.17?round:shape<.39?spires:towers;
      const yaw=outlying ? .25*Math.cos(x*.245)+rng.range(-.13,.13) : rng.chance(.27)?rng.range(-.24,.24):0;
      lot=new CityLot(x,z,Math.max(w,d)*.55,rng.next());
      // Separate decks collapse together at their base and tear apart above it.
      const floors=close && h>1 ? Math.ceil(h/.83):1;
      const twist=shape<.16?0:rng.range(-.19,.19);
      for(let k=0;k<floors;k++){
        const frac=k/floors, taper=1-frac*.22;
        const angle=yaw+twist*k;
        box(list,x,(k+.5)*h/floors,z,w*taper,h/floors,d*taper,style,angle);
        if(k>0 && shape>.45) box(list,x,k*h/floors,z,w*(taper+.055),.048,d*(taper+.055),6,angle);
      }
      if(h>1.05 && list===towers && shape>.67){
        box(towers,x+w*.46,h*.34,z-.13,.25,h*.68,d*.71,style);
      }
      if(close && h>.6 && h<1.28){
        // Roof fittings and ribbon-lit pedestrian awnings.
        box(towers,x+.04,h+.038,z,.2,.08,.16,6);
        box(towers,x,.095,z-d*.5,.57,.026,.14,6);
        box(towers,x,.073,z-d*.5-.05,.56,.012,.02,8);
      }
      if(h>1.16){
        box(towers,x,.112,z,1.31,.224,1.31,1);
        if(shape>.3) box(list,x,h+.1,z,w*.57,.2,d*.57,1);
        if(h>2.35){
          box(towers,x,h+.32,z,.036,.45,.036,6);
          box(towers,x,h+.555,z,.05,.035,.05,9);
        }
      }
    }
    // Four sculptural landmarks. Each crown and its load-bearing fins
    // belong to the same collision parcel, including emissive details.
    for(const side of [-1,1]){
      const x=side*15,z=-9;
      lot=new CityLot(x,z,1.22,.5+.15*side);
      box(towers,x,.23,z,2.8,.46,2.56,1);
      for(let k=0;k<3;k++){
        const h=4.56-.76*k+.33*side;
        const px=x+side*(k-1)*.69;
        for(let level=0;level<4;level++){
          const a=level*.06*side;
          box(spires,px,(level+.5)*h/4,z+k*.21,.69,h/4,1.21,3,a);
        }
        box(spires,px,h+.02,z+k*.21,.60,.043,1,7);
      }
      const tx=side*21,tz=4;
      lot=new CityLot(tx,tz,1.18,.23);
      for(let k=0;k<12;k++){
        const d=1.86-.76*Math.sin(k*.25);
        box(towers,tx,.20+k*.4,tz,d,.4,d,1,k*.127);
        box(towers,tx,.4+k*.4,tz,d+.013,.025,d+.013,k%3?6:8,k*.127);
      }
      box(round,tx,4.94,tz,1.26,.28,1.26,2);
      box(towers,tx,5.24,tz,.047,.42,.047,6);
    }
    lot=undefined;
    // Cover the traffic shader under occupied sites and along the patrol.
    const lanes=new Set<number>();
    for(const {x,z,diameter,yaw,patrol} of pads){
      if(patrol){
        if(!lanes.has(Math.sign(x)))box(blocks,x,0,.9,.87,.0012,9.1,17);
        lanes.add(Math.sign(x));
      } else box(blocks,x,0,z,diameter,.0012,diameter,16,yaw);
    }
    // Canada Place. Five white fabric peaks set into the waterfront.
    box(blocks,8.9,.06,10,3.9,.12,8,6);
    box(blocks,8.7,.29,10,3.1,.38,7.6,2);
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
        for(const edge of [-1,1]){
          const tip=side*(7.67-l);
          box(blocks,tip,.141,z+edge*.235,.032,.146,.032,6);
          box(blocks,tip,.234,z+edge*.235,.043,.047,.043,7);
        }
        box(towers,side*((lanes.has(side)?7.49:7.7)-l*.34),.17,z,l*.51,.18,.43,2);
        for(let k=0;k<3;k++)box(blocks,side*(7.6-l*(k+.4)/3),.048,z-.51,.25,.083,.13,10);
      }
    }
    // Lamps, tree-lined promenades and station roofs at pedestrian scale.
    // The narrow strip leaves access to both piers and all four pylon plazas.
    for(const side of [-1,1]){
      for(let k=0;k<62;k++){
        const z=k*.61-20;
        if(side>0 && z>5.7&&z<14.3)continue;
        if(Math.abs(z+9.2)<.54 || Math.abs(z+5)<1.55)continue;
        const px=side*7.64;
        if(k%3===0){
          box(blocks,px,.049,z,.009,.098,.009,15);
          box(blocks,px,.103,z,.021,.013,.022,8);
        }else{
          box(blocks,px,.039,z,.022,.078,.022,15);
          const t=rng.range(-.7,.7);
          for(let level=0;level<3;level++){
            const width=.083-level*.012;
            box(blocks,px,.088+level*.03,z,width,.083,width,14,t+level*.76);
          }
        }
      }
      for(let i=0;i<7;i++){
        const z=-21+6*i;
        box(blocks,side*3.25,-.008,z,.13,.082,.39,13);
      }
    }
    // Harbour Centre and its illuminated crown.
    lot=new CityLot(12,7,.8,.67);
    box(round,12,1.29,7,.82,2.58,.82,1);
    box(round,12,2.4,7,1.79,.28,1.79,4);
    box(round,12,2.58,7,1.56,.056,1.56,7);
    box(towers,12,2.97,7,.05,.87,.05,6);
    lot=undefined;
    // Pedestrian crossings along the two transit spines. A six-metre
    // signal arm, beacon and crash rail share the waterfront draw call.
    const occupied=[...this.installations,...squads];
    for(const side of [-1,1]) for(const avenue of [7.5,9.5,12.5]){
      const x=side*avenue*tile;
      for(let j=-3;j<=11;j+=3){
        const z=(j+.5)*tile;
        if (occupied.some(s=>(s.x-x)**2+(s.z-z)**2<(s.r+.37)**2)) continue;
        for(const sign of [-1,1]){
          const a=x+sign*.128, b=z+sign*.194;
          box(blocks,a,.009,b,.012,.018,.012,6);
          box(blocks,a,.036,b,.005,.068,.005,15);
          box(blocks,a-sign*.028,.067,b,.061,.005,.005,6);
          box(blocks,a-sign*.028,.064,b,.045,.002,.004,7);
          box(blocks,a-sign*.052,.061,b,.011,.019,.006,15);
          box(blocks,a-sign*.052,.065,b,.007,.004,.007,9);
          box(blocks,a,.023,b,.007,.003,.007,8);
          for(const offset of [.05,.14]){
            box(blocks,a,.006,b+sign*offset,.006,.012,.006,15);
            box(blocks,a,.013,b+sign*offset,.006,.002,.006,8);
          }
          box(blocks,a,.01,b+sign*.095,.003,.003,.09,6);
        }
      }
    }
    // The inlet crossings. Catenaries and hangers share a single geometry.
    const cableSegments:T.Vector3[]=[];
    const cable=(x:number,y:number,z:number,x2:number,y2:number)=>{
      cableSegments.push(new T.Vector3(x,y,z), new T.Vector3(x2,y2,z));
    };
    for(const z of [18.5,-27.5]){
      box(blocks,0,.53,z,17,.099,.42,6);
      for(let k=0;k<22;k++){
        const lane=k%2;
        box(blocks,-8+k*.75,.616,z+(lane?.087:-.087),k%5?.136:.36,.063,.066,11+lane);
      }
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
    for(const mat of [walls,mirrored]){
      mat.uniforms.tracks={value:this.tracks};
      mat.uniforms.count=this.count;
    }
    mirrored.defines.MIRROR='';
    mirrored.side=T.BackSide;
    const batch=(list:Block[],geometry:T.BufferGeometry,damageable:boolean)=>{
      // All near-shore reflections use the same matrices as their buildings.
      // Sort coastal blocks first so only a short instance range is redrawn.
      const inland=(b:Block)=>Math.min(Math.abs(b.z-26),Math.abs(b.x)+Math.max(0,Math.abs(b.z)-30));
      list.sort((a,b)=>inland(a)-inland(b));
      const obj=new T.InstancedMesh(geometry,walls,list.length);
      obj.name=damageable?'Downtown buildings':'Waterfront and transit';

      const color=new T.Color();
      list.forEach((item,index)=>{
        obj.setMatrixAt(index,this.transform(item));
        obj.setColorAt(index,color.setRGB(item.style,item.seed,0));
        if(damageable)this.collapse.register(obj,index,item);
      });
      this.group.add(obj);
      this.shapes.add(geometry);
      obj.instanceMatrix.setUsage(T.DynamicDrawUsage);
      if(quality!=='low'){
        const reflection=new T.InstancedMesh(geometry,mirrored,0);
        reflection.instanceMatrix=obj.instanceMatrix;
        reflection.instanceColor=obj.instanceColor;
        const last=list.findIndex(b=>inland(b)>15.7);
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
    batch(spires,new T.CylinderGeometry(.43,.53,1,6,1,false,Math.PI/6),true);
  }

  private transform(b:Block):T.Matrix4 {
    return this.matrix.makeRotationY(b.yaw).scale(this.size.set(b.w,b.h,b.d)).setPosition(b.x,b.y,b.z);
  }

  update(time:number,camera:T.PerspectiveCamera,ships:readonly ShipState[]=[]):void{
    let n=0;
    for(const ship of ships){
      if(!grounded(ship)||!ship.alive||ship.escaped)continue;
      this.tracks[n++].set(ship.pos.x*10,ship.pos.z*10,ship.lengthKm*10,walkerBeat(ship,time));
      if(n===this.tracks.length)break;
    }
    this.collapse.update(time,ships);
    this.count.value=n;
    this.time.value=time;
    this.atmosphere.position.copy(camera.position);
  }

  impact(point:T.Vector3,strength:number):void{
    if(point.y>7 || strength<=0)return;
    this.collapse.hit(point.x,point.z,.92+T.MathUtils.clamp(strength,0,1)*2.72);
  }

  dispose():void{
    this.collapse.dispose();
    for(const item of this.group.children)if(item instanceof T.InstancedMesh)item.dispose();
    this.group.removeFromParent();
    this.group.clear();
    for(const mat of this.materials)mat.dispose();
    for(const geo of this.shapes)geo.dispose();
    this.field.dispose();
  }
}
