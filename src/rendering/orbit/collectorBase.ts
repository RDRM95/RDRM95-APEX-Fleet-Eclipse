import * as T from 'three';
import { Rng } from '@/core/rng';
import { makeField } from './field';
import type { OrbitQuality } from './vista';

/**
 * Fixed, off-axis scenery for the galactic core. Local +Z is the exposed
 * face of the hive. The colony, torn hulls and ejecta are all world geometry,
 * so a flyby reveals independent silhouettes behind the first row of rocks.
 * The observer can approach them. No landmarks enter the simulation roster.
 */
type V = T.Vector3;
type Point = [number, number, number];
const v = (x = 0, y = 0, z = 0) => new T.Vector3(x,y,z);
const tau = Math.PI * 2;
const basalt = 0x292630, iron = 0x48404a, coal = 0x18141c, bronze = 0x86543a, brass = 0xac7951;
const flame = 0xff992d, gold = 0xffd065;

/** Build four buffers directly, keeping the amount of scene traversal fixed. */
class Batch {
  readonly positions: number[] = [];
  readonly colours: number[] = [];
  private readonly rgb = new T.Color();
  tri(a: V, b: V, c: V, color: number, gain = 1): void {
    this.positions.push(a.x,a.y,a.z,b.x,b.y,b.z,c.x,c.y,c.z);
    const {r,g,b:blue} = this.rgb.setHex(color).multiplyScalar(gain);
    for (let i=0; i<3; i++) this.colours.push(r,g,blue);
  }
  quad(a: V, b: V, c: V, d: V, color: number, gain = 1) {
    this.tri(a,b,c,color,gain);
    this.tri(c,d,a,color,gain);
  }
  mesh(name: string, material: T.Material) {
    const geometry = new T.BufferGeometry();
    geometry.setAttribute('position',new T.Float32BufferAttribute(this.positions,3));
    geometry.setAttribute('color',new T.Float32BufferAttribute(this.colours,3));
    geometry.computeVertexNormals();
    geometry.computeBoundingSphere();
    const mesh = new T.Mesh(geometry,material);
    mesh.name = name;
    return mesh;
  }
}

const up = v(0,1,0);
const right = v(1,0,0);
function frame(axis: V) {
  const x = v().crossVectors(Math.abs(axis.y) > 0.88 ? right : up,axis).normalize();
  return [x,v().crossVectors(axis,x).normalize()] as const;
}

/** A closed, polygonal beam between arbitrary sockets, including its ends. */
function link(batch: Batch, a: V, b: V, ra: number, rb: number, colour: number, sides = 5, power = 1) {
  const axis = b.clone().sub(a).normalize();
  const [x,y] = frame(axis);
  let p = a.clone().addScaledVector(x,ra), q = b.clone().addScaledVector(x,rb);
  for (let i=1; i<=sides; i++) {
    const t = tau*i/sides;
    const r = x.clone().multiplyScalar(Math.cos(t)).addScaledVector(y,Math.sin(t));
    const s = a.clone().addScaledVector(r,ra), u = b.clone().addScaledVector(r,rb);
    batch.quad(p,s,u,q,colour,power);
    batch.tri(a,s,p,colour,power);
    batch.tri(b,q,u,colour,power);
    p=s; q=u;
  }
}

/** Continuously tapered horns, with longer, lapped bands near their roots. */
function spine(batch: Batch, path: Point[], radius: number, sections: number, sides: number, colour: number) {
  const curve = new T.CatmullRomCurve3(path.map(p=>v(...p)));
  const frames = curve.computeFrenetFrames(sections,false);
  let previous: V[] = [];
  for (let i=0; i<=sections; i++) {
    const u=i/sections, centre=curve.getPointAt(u), ring: V[]=[];
    const width=radius*(0.012+Math.pow(1-u,0.79))*(i%3===1 ? 1.105 : 1);
    for (let j=0; j<sides; j++) {
      const a=tau*j/sides;
      ring.push(centre.clone().addScaledVector(frames.normals[i],Math.sin(a)*width)
        .addScaledVector(frames.binormals[i],Math.cos(a)*width*0.68));
    }
    for (let j=0; j<sides; j++) {
      const n=(j+1)%sides;
      if (i===0) batch.tri(centre,ring[j],ring[n],colour);
      else batch.quad(previous[j],ring[j],ring[n],previous[n],i%3===2 ? iron : colour, j%4===1 ? 1.31 : 0.92);
      if (i===sections) batch.tri(centre,ring[n],ring[j],colour);
    }
    previous=ring;
  }
}

/** Radial breaks and a tilted fault plane. The displacement depends only
 * on the unit direction so triangles sharing a point cannot crack apart. */
class Crust {
  private readonly seeds = new Map<number,T.BufferAttribute | T.InterleavedBufferAttribute>();
  constructor(private readonly rock: Batch) {}
  deposit(centre: V, radius: V, detail: number, seed: number, tint=basalt) {
    let pos=this.seeds.get(detail);
    if (!pos) {
      const base=new T.IcosahedronGeometry(1,detail);
      pos=base.getAttribute('position');
      this.seeds.set(detail,pos);
      base.dispose();
    }
    const p=v(), q=v(), r=v();
    const point=(o: V,i: number) => {
      o.fromBufferAttribute(pos,i);
      const {x,y,z}=o;
      const fracture=Math.sin(x*5.3+y*3+seed)*Math.cos(9*z-2*y+seed)*0.139;
      const facets=Math.sin(x*17.51-y*5.3-z*11.2+seed*12.62)*0.062;
      const shelf=Math.floor((y+0.21*x)*5)*0.016;
      const depth=1+fracture+facets+shelf+Math.sin(y*2.7-z*2.2+seed)*0.102;
      o.set(x+0.132*y, y, z+0.109*x).multiplyScalar(depth).multiply(radius).add(centre);
    };
    for (let i=0; i<pos.count; i+=3) {
      point(p,i); point(q,i+1); point(r,i+2);
      this.rock.tri(p,q,r,tint,0.84+0.29*Math.sin(seed*1.7+i*483.3));
    }
  }
}

type Halo = { at: V; size: number; power: number };
/** Depth-tested optical spill in a single draw, including without bloom. */
function spill(lights: Halo[]) {
  const positions: number[]=[], corners: number[]=[], brightness: number[]=[];
  for (const {at,size,power} of lights) {
    for (const [x,y] of [[-1,-1],[1,-1],[1,1],[1,1],[-1,1],[-1,-1]]) {
      positions.push(at.x,at.y,at.z);
      corners.push(x,y);
      brightness.push(size,power);
    }
  }
  const geometry=new T.BufferGeometry();
  geometry.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  geometry.setAttribute('corner',new T.Float32BufferAttribute(corners,2));
  geometry.setAttribute('intensity',new T.Float32BufferAttribute(brightness,2));
  const material=new T.ShaderMaterial({
    depthWrite:false, transparent:true, blending:T.AdditiveBlending,
    vertexShader: `
      attribute vec2 corner;
      attribute vec2 intensity;
      varying vec2 uv0;
      varying float power;
      void main(){
        vec4 view = modelViewMatrix * vec4(position,1.);
        view.xy += corner*intensity.x;
        gl_Position=projectionMatrix*view;
        uv0=corner;
        power=intensity.y;
      }`,
    fragmentShader: `
      varying vec2 uv0;
      varying float power;
      void main(){
        float r=dot(uv0,uv0);
        float a=(exp(-5.4*r)+0.6*exp(-49.*r))*(1.-smoothstep(.6,1.,r));
        gl_FragColor=vec4(1.,.338,.048,power*a);
      }`,
  });
  const mesh=new T.Mesh(geometry,material);
  mesh.name='collector-lamp-spill';
  return mesh;
}

interface Yard {
  rock: Crust;
  metal: Batch;
  lit: Batch;
  lights: Halo[];
  level: number;
}

/** Recessed hexagonal chambers nest on a convex ellipsoid. Each has a
 * bevelled rim, dark inner reveal and a luminous floor. Multiple vent sizes
 * and gaps make the individual cells readable from across the fleet. */
function hatchery(yard: Yard, position: Point, normal: Point, radius: number, rings: number, seed: number) {
  const {metal,lit,lights,level}=yard;
  const centre=v(...position), n=v(...normal).normalize(), [x,y]=frame(n);
  const rng=new Rng(seed);
  const here=(u:number,w:number,depth:number)=>centre.clone().addScaledVector(x,u*radius)
    .addScaledVector(y,w*radius*1.12).addScaledVector(n,depth*radius);
  const step=1/(Math.sqrt(3)*(rings+0.48));
  for (let row=-rings; row<=rings; row++) for (let col=-rings; col<=rings; col++) {
    const u=step*Math.sqrt(3)*(col+row/2), w=step*1.5*row;
    const d=u*u+w*w;
    if (d>0.95) continue;
    const h=0.27*(1-d)+rng.range(-0.18,0.12)*step;
    const power=rng.next()**1.5*(2.5-d*1.65)+0.09;
    const bright=rng.chance(0.69-0.26*d) || d<0.13;
    const base=here(u,w,h-step*0.39);
    const ring=(width:number,z:number)=>Array.from({length:6},(_,j)=>{
      const a=(j+0.5)*tau/6;
      return here(u+Math.cos(a)*step*width,w+Math.sin(a)*step*width,h+step*z);
    });
    const outer=ring(1,-0.09), rim=ring(0.82,0), inner=ring(0.69,-0.39);
    for (let j=0; j<6; j++) {
      const m=(j+1)%6;
      metal.quad(outer[j],outer[m],rim[m],rim[j],j<3 ? bronze : iron);
      metal.quad(rim[j],rim[m],inner[m],inner[j],coal);
      if (bright) lit.tri(base,inner[j],inner[m],d<0.13?gold:flame,power);
      else metal.tri(base,inner[j],inner[m],0x30242a);
    }
    if (bright && power>1.25) lights.push({at:here(u,w,h+step*0.2),size:radius*step*1.85,power:0.22});
  }
  // Uneven armoured casing behind the chamber floors.
  link(metal,here(0,0,-0.74),here(0,0,-0.13),radius*0.67,radius*1.11,0x30242a,14);
  const count=level===0 ? 18 : 32;
  for (let i=0; i<count; i++) {
    const a=i*tau/count,b=a+tau/count*0.95;
    const edge=(t:number,r:number,h:number)=>here(Math.cos(t)*r,Math.sin(t)*r,h);
    const top=edge(a,1.035,0.092), end=edge(b,1.035,0.092);
    metal.quad(edge(a,0.945,-0.045),edge(b,0.945,-0.045),end,top,bronze);
    metal.quad(top,end,edge(b,1.15,-0.12),edge(a,1.15,-0.12),i%4===0 ? brass : basalt);
    metal.quad(edge(a,1.15,-0.12),edge(b,1.15,-0.12),edge(b,1.04,-0.47),edge(a,1.04,-0.47),iron);
    if (i%5===2 || i%5===3)
      lit.quad(edge(a,1.05,0.082),edge(b,1.05,0.082),edge(b,1.08,0.027),edge(a,1.08,0.027),flame,1.7);
    if (i%4===1) link(metal,edge(a,1.13,-0.31),edge(a,1.06,0.112),radius*0.051,radius*0.038,iron);
  }
  lights.push({ at:here(0,0,0.41), size:radius*1.28, power:0.17 });
}

/** Split-arm cranes, layered housings, and pin-lights on the docking trusses. */
function dock(yard: Yard, origin: Point, end: Point, width: number) {
  const {metal,lit,level}=yard;
  const a=v(...origin), b=v(...end), axis=b.clone().sub(a).normalize(), [x,y]=frame(axis);
  const point=(t:number,r:number,h:number)=>a.clone().lerp(b,t).addScaledVector(x,r*width).addScaledVector(y,h*width);
  for (const side of [-1,1]) {
    link(metal,point(0,side,0),point(1,side*0.63,0.2),width*0.38,width*0.16,iron);
    link(metal,point(0,side,-0.3),point(0.81,side,-0.21),width*0.18,width*0.08,bronze);
    const steps=level===0 ? 6 : 11;
    for (let j=0; j<steps; j++) {
      const t=j/steps;
      const p=point(t,side*(1-t*0.37),0);
      link(metal,p,point(t,0,-0.15),width*0.18,width*0.11,j%3?iron:brass,4);
      link(lit,point(t,side*(1.31-t*0.36),0.17),point(t+0.023,side*(1.31-t*0.36),0.17),
        width*0.091,width*0.079,flame,3,2.2);
    }
  }
  link(metal,a,a.clone().lerp(b,0.42),width*1.19,width*0.71,basalt,8);
}

/** Derelicts with torn-off prows, cracked nacelles and snapped dorsal spars. */
function graveyard({metal,rock,lit,level}: Yard) {
  const rng=new Rng('Omega / passage');
  const population=[96,164,262,414][level];
  for(let i=0;i<population;i++) {
    const x=rng.range(-1900,2510);
    const z=rng.range(-660,476);
    const y=rng.gaussian(-135+x*0.15,226);
    const centre=v(x,y,z);
    if (Math.hypot(x,y)<420 || (x>220 && x<870 && z>40 && Math.abs(y)<190)) continue;
    const size=4+rng.next()**4*48;
    rock.deposit(centre,v(size*1.25,size*rng.range(0.47,1.02),size*0.8),size>29 ? Math.min(2,level) : 0, i);
  }
  const debris=new Rng('Omega / wrecks');
  for(let i=0;i<[13,22,32,47][level];i++) {
    const x=debris.range(-1020,1380);
    const centre=v(x,debris.gaussian(-210+0.16*x,178),debris.range(-200,492));
    if(Math.hypot(centre.x,centre.y)<315) continue;
    const axis=v(debris.range(-1,1),debris.range(-1,1),debris.range(-1,1)).normalize();
    const [across,deck]=frame(axis);
    const size=debris.range(11,52);
    const p=(t:number,u:number,h:number)=>centre.clone().addScaledVector(axis,t*size)
      .addScaledVector(across,u*size).addScaledVector(deck,h*size);
    link(metal,p(-0.43,0,0),p(0.24,0,0),0.11*size,0.06*size,0x727781,5);
    link(metal,p(0.31,0,-0.13),p(0.59,0,-0.27),0.054*size,0.012*size,iron,4);
    for(const side of [-1,1]) {
      link(metal,p(-0.18,0,0),p(-0.32,side*0.19,-0.045),0.085*size,0.035*size,basalt,4);
      link(metal,p(-0.42,side*0.19,-0.045),p(0.13,side*0.19,-0.045),0.044*size,0.016*size,0x767067,4);
    }
    link(lit,p(0.16,0,0),p(0.2,0,0),size*0.074,size*0.068,flame,4,0.8);
  }
}

/** The hive grows around a broken asteroid. Each outer spur follows a
 * separate ridge. The exposed lower works hang well below the rock. */
function colony(yard: Yard) {
  const {rock,metal,lit,lights,level}=yard;
  const lod=[3,5,7,9][level], steps=[8,12,17,21][level];
  rock.deposit(v(-37,29,-58),v(199,246,161),lod,0.72,0x4c3840);
  rock.deposit(v(-149,140,-45),v(114,151,142),lod-1,7.23,0x433643);
  rock.deposit(v(-56,225,-57),v(83,115,92),lod-1,5.79,0x402d2c);
  rock.deposit(v(95,-49,-28),v(143,148,133),lod-1,5.19,0x453436);
  rock.deposit(v(124,77,-41),v(99,119,109),lod-1,4.74,0x443538);
  rock.deposit(v(-47,-182,-48),v(109,120,98),lod-1,3.52,0x49393a);
  rock.deposit(v(-171,-95,40),v(88,123,92),lod-1,2.482,0x533b34);
  rock.deposit(v(-300,-155,-113),v(91,73,94),lod-1,9.813,0x584643);
  rock.deposit(v(255,144,-51),v(78,92,81),lod-1,8.77,0x4a3d39);
  // Ridges sweeping past the principal vault instead of a radial array.
  const hooks: [Point[],number,number][] = [
    [[[-194,-12,42],[-247,118,56],[-209,277,14],[-140,346,6],[-66,398,-41]],45,0x553a35],
    [[[-166,-98,128],[-167,94,131],[-122,216,138],[-76,278,121],[-65,337,113]],38,0x6a4636],
    [[[-94,110,116],[-49,194,130],[-39,263,89],[-76,341,72]],24,iron],
    [[[-26,205,16],[52,283,12],[63,338,-17],[119,368,-80]],34,0x754132],
    [[[45,104,120],[105,186,135],[101,248,97],[128,282,61]],18,bronze],
    [[[127,-89,62],[160,-22,114],[163,93,119],[127,176,102],[113,247,86]],42,0x50393a],
    [[[138,-41,-107],[255,-117,-112],[301,-37,-115],[301,48,-42],[287,115,-31]],27,bronze],
    [[[194,44,-45],[242,74,-11],[284,140,18],[337,221,23],[413,242,-4]],27,0x604330],
    [[[-93,-126,67],[-136,-228,51],[-118,-299,26],[-72,-394,19]],28,0x6d473a],
    [[[-112,-95,76],[-217,-114,83],[-299,-72,47],[-312,22,-6],[-289,80,-7]],32,0x513831],
    [[[62,-83,43],[113,-183,30],[144,-235,17],[141,-321,-20]],33,0x654030],
    [[[40,-88,56],[66,-208,111],[41,-292,96],[-23,-379,78]],21,0x734633],
    [[[-134,56,-94],[-308,47,-129],[-384,-39,-120],[-349,-153,-117]],26,0x734f36],
  ];
  for (const [path,width,colour] of hooks) spine(metal,path,width,steps,8,colour);

  // Silicate ridges around a chamber give way to a clutch of shorter,
  // almost parallel blades. Their breaks show lit hydraulic conduits.
  const rng=new Rng('colony / crown');
  for (let i=0; i<[22,31,47,62][level]; i++) {
    const a=rng.range(0,tau), x=Math.cos(a), y=Math.sin(a);
    const start=v(-34+x*160,18+y*188,rng.range(-100,48));
    const size=rng.range(50,152);
    const mid=start.clone().add(v(x*size*0.52,y*size*0.37,rng.range(-25,14)));
    const tip=mid.clone().add(v(x*size*0.23-y*24,y*size*0.43+x*23,-size*0.3));
    const w=rng.range(4,14);
    link(metal,start,mid,w*1.3,w,iron,6);
    link(metal,mid,tip,w,0.29,rng.chance(0.4) ? bronze : basalt,6);
    if (i%4===1) link(lit,mid,mid.clone().lerp(tip,0.11),w*1.06,w*1.01,flame,6);
  }

  hatchery(yard,[4,21,126],[0.14,0.16,1],105,[4,5,6,7][level],37);
  hatchery(yard,[-176,-76,168],[-0.51,-0.23,1],57,[2,3,4,4][level],50);
  hatchery(yard,[-153,137,151],[-0.56,0.19,0.92],49,[2,3,3,4][level],38);
  hatchery(yard,[120,-62,115],[0.67,-0.1,1],64,[2,3,4,4][level],23);
  hatchery(yard,[254,141,48],[0.25,0.49,0.81],41,level>=2?3:2,81);
  hatchery(yard,[-68,-174,64],[-0.08,-0.25,1],51,level>=2?3:2,88);
  hatchery(yard,[-294,-151,-22],[-0.28,0.16,1],38,2,4);
  hatchery(yard,[38,96,-182],[0.24,0.06,-1],88,level>=2?5:3,93);
  hatchery(yard,[14,-128,-163],[-0.19,-0.6,-1],62,level>=2?4:2,77);
  dock(yard,[-107,-106,21],[-295,-159,-60],23);
  dock(yard,[135,85,-19],[256,144,-38],18);
  dock(yard,[129,-115,19],[366,-60,105],17);
  dock(yard,[-140,74,33],[-393,124,130],19);
  dock(yard,[-169,135,-38],[-353,253,-167],14);
  dock(yard,[33,-138,29],[64,-363,34],15);

  const stacks=new Rng('colony / shafts');
  for (let i=0; i<[18,29,44,56][level]; i++) {
    const x=stacks.range(-112,100), y=stacks.range(-390,-226), z=stacks.range(-91,78);
    const r=stacks.range(3.5,13), top=v(x,-131,z), foot=v(x-22,y,z+23);
    link(metal,top,foot,r*1.65,r*0.58,i%4 ? basalt : bronze,6);
    link(metal,foot,foot.clone().add(v(1,-r*4,0)),r*0.42,r*0.17,iron,5);
    const tip=foot.clone().add(v(0,-r*0.67,0));
    link(lit,foot,tip,r*0.67,r*0.62,i%3 ? flame : gold,6,1.4);
    lights.push({at:tip,size:r*3.2,power:0.21});
  }
  // Long bowed umbilicals link the crags to the processing stacks.
  for (const [from,to] of [[[241,117,-12],[321,-70,88]],[[-255,-159,-27],[-351,112,98]],
    [[-300,-141,-36],[-65,-244,3]],[[268,-87,78],[67,-281,55]]] as [Point,Point][]) {
    for (let i=0; i<(level===0?2:5); i++) {
      const a=v(...from),b=v(...to),m=a.clone().lerp(b,0.46).add(v(0,-54-7*i,4*i));
      const path=new T.QuadraticBezierCurve3(a,m,b);
      const count=level>0 ? 9 : 5;
      for(let j=0; j<count; j++) {
        const first=path.getPoint(j/count),second=path.getPoint((j+1)/count);
        link(metal,first,second,i===0 ? 2.72 : 1.19,i===0 ? 2.72 : 1.19,i%2?bronze:iron,4);
        if (i===0 && j%3===0) link(lit,first,first.clone().lerp(second,0.12),2.96,2.96,flame,4,2.2);
      }
    }
  }
}

/** Lighting of adjacent crust by a furnace mouth, evaluated in local space.
 * No extra scene lights affect the battle or the vessel shaders. */
function shellMaterial(metal: boolean, field: T.DataTexture) {
  const material=new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide,
    roughness:metal ? 0.47 : 0.93, metalness:metal ? 0.57 : 0.06,
  });
  // Expose the shared mipmapped tile to the environment's resource disposer.
  Object.assign(material,{chamberField:field});
  material.onBeforeCompile=shader=>{
    shader.uniforms.chamberField = {value:field};
    shader.vertexShader='varying vec3 chamberSpace;\n'+shader.vertexShader.replace(
      '#include <begin_vertex>','#include <begin_vertex>\n chamberSpace=position;');
    shader.fragmentShader='varying vec3 chamberSpace;\nuniform sampler2D chamberField;\n'+shader.fragmentShader.replace(
      '#include <color_fragment>',`
      #include <color_fragment>
      vec2 slab=chamberSpace.xy+chamberSpace.z*vec2(.43,-.53);
      vec3 strata=texture2D(chamberField,slab*.0092).rgb;
      vec3 fleck=texture2D(chamberField,vec2(chamberSpace.x*.73+chamberSpace.z,
        chamberSpace.y*.95+chamberSpace.z*.64)*.033).rgb;
      // Local-space layers of resin, mineral inclusions and cooling fractures.
      float ore = dot(strata,vec3(.48,.21,.31)) + .57 * (fleck.g-.5);
      float cleft = abs(strata.g-.42+.12*(fleck.r-.5));
      float seam = (1. - smoothstep(.006,.045,cleft))*smoothstep(.44,.72,strata.r);
      if (metalness > .25) {
        vec2 layers=vec2(slab.x*.032,(slab.y+.18*slab.x)*.193+strata.r*.16);
        float lip=abs(fract(layers.y)-.5);
        float band=(1.-smoothstep(.016,.08+fwidth(layers.y),lip))
          *(1.-smoothstep(.17,.42,fwidth(layers.y)));
        diffuseColor.rgb *= (.51+ore*.94)*(1.-.64*band);
        diffuseColor.rgb += vec3(.12,.063,.018)*smoothstep(.59,.83,ore);
        totalEmissiveRadiance += vec3(1.15,.39,.08)*band*smoothstep(.57,.84,fleck.g);
      } else {
        diffuseColor.rgb *= (.21+ore*1.6)*(1.-.75*seam);
        totalEmissiveRadiance += vec3(.78,.16,.015)*seam*smoothstep(.53,.84,ore);
      }
    `).replace(
      '#include <emissivemap_fragment>',`
      #include <emissivemap_fragment>
      vec3 d = chamberSpace - vec3(4.,21.,162.);
      vec3 e = chamberSpace - vec3(-183.,-82.,185.);
      vec3 f = chamberSpace - vec3(145.,-65.,141.);
      float heat=exp(-dot(d,d)*.000071)+.62*exp(-dot(e,e)*.000156)+.67*exp(-dot(f,f)*.00017);
      totalEmissiveRadiance += diffuseColor.rgb * vec3(3.25,1.43,.34)*heat;
    `);
  };
  material.customProgramCacheKey=()=> 'collector-furnaces-1';
  return material;
}

export function makeCollectorBase(quality: OrbitQuality): T.Group {
  const level = {low:0,medium:1,high:2,ultra:3}[quality];
  const crust = new Batch(), metal = new Batch(), lit = new Batch();
  const yard: Yard = {rock:new Crust(crust),metal,lit,lights:[],level};
  colony(yard);
  graveyard(yard);
  const root = new T.Group();
  root.name='collector-base';
  root.position.set(1270,-475,690);
  root.lookAt(-230,130,-480);
  const field = makeField();
  root.add(crust.mesh('collector-basalt',shellMaterial(false,field)));
  root.add(metal.mesh('collector-hive',shellMaterial(true,field)));
  root.add(lit.mesh('collector-cells',new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide})));
  root.add(spill(yard.lights));
  return root;
}
