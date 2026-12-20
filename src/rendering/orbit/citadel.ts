import * as T from 'three';
import { sequence } from './field';

type Point = [number, number, number];
const turn = Math.PI * 2;
const bone = 0xd5dfe7, ceramic = 0x9aaebe, slate = 0x465770, glass = 0x243750;
const basalt = 0x131f32, titanium = 0x748297, brass = 0xb58f62, aqua = 0x6ed7ff;

// Each face gets independent normals at the creases. Keep all five cities
// in three draws, including the emissive tramways and point windows.
class District {
  private positions: number[] = [];
  private colours: number[] = [];
  private indices: number[] = [];
  private palette = new Map<number, T.Color>();
  point(p: Point, colour: number, intensity = 1) {
    this.positions.push(p[0], p[1], p[2]);
    let c = this.palette.get(colour);
    if (!c) {
      c = new T.Color(colour);
      this.palette.set(colour, c);
    }
    this.colours.push(c.r*intensity, c.g*intensity, c.b*intensity);
  }
  face(a: Point, b: Point, c: Point, d: Point, colour: number, intensity = 1) {
    const i = this.positions.length / 3;
    this.point(a, colour, intensity);
    this.point(b, colour, intensity);
    this.point(c, colour, intensity);
    this.point(d, colour, intensity);
    this.indices.push(i, i+1, i+2, i, i+2, i+3);
  }
  geometry() {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colours, 3));
    if (this.indices.length) {
      g.setIndex(this.indices);
      g.computeVertexNormals();
    }
    g.computeBoundingSphere();
    return g;
  }
}

export function makeCitadel(): T.Group {
  const group = new T.Group();
  group.name = 'citadel';
  const metal = new District(), light = new District(), windows = new District();
  const random = sequence(0x6ade1);
  const around = (a: number, radius: number, z: number, side = 0): Point =>
    [radius*Math.cos(a) - side*Math.sin(a), radius*Math.sin(a) + side*Math.cos(a), z];

  // Radial profile of the Presidium, including the illuminated lake, split
  // outer rims and the stepped concourse below the Council chamber.
  function belt(r: number, z: number, endR: number, endZ: number, colour: number, pieces = 90, lamps = false) {
    for (let i=0; i<pieces; ++i) {
      const a = turn*i/pieces, b = turn*(i+1)/pieces;
      (lamps ? light : metal).face(around(a,r,z), around(b,r,z), around(b,endR,endZ),
        around(a,endR,endZ), colour, lamps ? 1.45 : i%6 === 0 ? .78 : 1);
    }
  }
  const section = (profile: number[][], pieces: number) => {
    for (let i=1; i<profile.length; ++i) {
      const [r,z,c,glow] = profile[i-1];
      belt(r,z,profile[i][0],profile[i][1],c,pieces,!!glow);
    }
  };
  section([
    [29,-7,slate], [35,-12,bone], [40,-11,titanium], [43,-7,glass],
    [43,-5,aqua,1], [43,-4,basalt], [43,0,ceramic], [41,4,bone],
    [37,6,glass], [35,6,0x3495ac,1], [31,6,ceramic], [29,5,glass],
    [29,2,aqua,1], [29,1,slate], [29,-7],
  ], 90);
  section([
    [.1,-19,titanium], [8,-12,glass], [12,-9,ceramic], [15,-6,slate],
    [15,0,aqua,1], [15,1,bone], [11,5,basalt], [9,6,titanium],
    [6,13,glass], [5.7,20,aqua,1], [5.7,21,ceramic], [4,32,slate],
    [6,36,brass], [6,37,glass], [5,39,aqua,1], [4.8,40,bone],
    [2.4,44,ceramic], [1.1,56,aqua,1], [.08,60],
  ], 20);

  // A ruled, tapered extrusion between cross sections. Partly inset ends
  // let the braces and towers key into their parent structures.
  function link(a: Point[], b: Point[], colour: number, roof: number) {
    for (let i=0; i<4; ++i) {
      const n = (i+1)%4;
      metal.face(a[i],a[n],b[n],b[i],colour,i%2 ? .76 : 1);
    }
    metal.face(b[0],b[1],b[2],b[3],roof);
  }
  for (let i=0; i<10; ++i) {
    const a = i*turn/10;
    const bridge = (r: number, w: number, z: number) =>
      [around(a,r,z,-w),around(a,r,z,w),around(a,r,z-3,w),around(a,r,z-3,-w)];
    link(bridge(11,4.7,1),bridge(30,1.8,3),ceramic,slate);
    light.face(around(a,12,1.3,-.39),around(a,12,1.3,.39),around(a,30,3.3,.39),around(a,30,3.3,-.39),aqua);
    // Split glass fins spring from the central tower.
    const fin = (r: number, z: number, w: number) =>
      [around(a,r,z,-w),around(a,r+2,z,-w),around(a,r+2,z,w),around(a,r,z,w)];
    link(fin(8,3,2), fin(3.4,i%2 ? 24 : 33,.28), i%2 ? slate : bone, brass);
    if (i%2) link(fin(28,3,1.8),fin(26,19,.2),bone,titanium);
  }
  for (let i=0; i<160; ++i) {
    const a = i*turn/160, h = 6.1 + random()*2.9;
    const level = (z: number, w: number) =>
      [around(a,36,z,-w),around(a,38,z,-w),around(a,38,z,w),around(a,36,z,w)];
    link(level(5,.6),level(h,.48),i%4 ? slate : ceramic,ceramic);
    windows.point(around(a,35.9,h-.28),aqua);
    windows.point(around(a,43.12,-2),i%3 ? aqua : 0xffbd68);
  }

  // The hinge lies on a 3.6 km radius. Each ward opens in its own radial
  // plane. The arc from hinge to bow is approximately 44 km long.
  const accents = [0x7befff,0xffbb6e,0x8daaff,0xff8968,0x77ffe9];
  const plan = [[0,13],[16,16],[42,25],[88,26],[143,23],[176,27],[255,25],
    [302,22],[339,25],[368,20],[391,13],[402,6],[408,.6]];
  function breadth(z: number) {
    let j=1;
    while (j<plan.length-1 && z>plan[j][0]) ++j;
    const [a,w] = plan[j-1], [b,v] = plan[j];
    return w+(v-w)*(z-a)/(b-a);
  }
  for (let arm=0; arm<5; ++arm) {
    const angle = arm*turn/5, colour = accents[arm];
    // u spans the deck from -1 to +1. Height grows toward the common
    // station axis, so residents stand on the inside of the spread petals.
    const p = (u: number, z: number, height: number): Point =>
      around(angle,36+.405*z+5*Math.sin(z*.0154)-height,z, u*breadth(z));
    const strip = (batch: District, a: number, b: number, u: number, v: number,
      h: number, k: number, paint: number, gain = 1) =>
      batch.face(p(u,a,h),p(v,a,k),p(v,b,k),p(u,b,h),paint,gain);

    const stations = plan.map(s=>s[0]);
    for (let i=10; i<408; i+=10) if (!stations.includes(i)) stations.push(i);
    stations.sort((a,b)=>a-b);
    for (let n=1; n<stations.length; ++n) {
      const a=stations[n-1], b=stations[n];
      const cut = n%6===1, deck = n%4===0 ? slate : glass;
      strip(metal,a,b,-.91,.91,2,2,deck);
      strip(metal,a,b,-.18,.18,-12,-12,titanium);
      for (const s of [-1,1]) {
        // A deep central keel, stepped armour and a recessed running light
        // continue all the way around the outboard face.
        strip(metal,a,b,s*.18,s*.31,-12,-8,slate);
        strip(metal,a,b,s*.31,s*.85,-8,-5,cut ? titanium : ceramic);
        strip(metal,a,b,s*.85,s,-5,-2,cut ? slate : bone);
        strip(metal,a,b,s,s,-2,2,basalt);
        strip(light,a,b,s*1.002,s*1.002,-.47,.14,cut ? colour : aqua,1.42);
        strip(metal,a,b,s,s*.92,2,4.25,bone);
        strip(metal,a,b,s*.92,s*.82,4.25,4.25,cut ? brass : ceramic);
        strip(metal,a,b,s*.82,s*.82,4.25,2,slate);
        strip(light,a,b,s*.875,s*.9,4.3,4.3,colour,1.4);
        strip(metal,a,b,s*.058,s*.111,2.1,2.1,titanium);
        strip(light,a,b,s*.067,s*.092,2.17,2.17,aqua,1.5);
        if (!cut) strip(light,a,b,s*.185,s*.2,-12,-11.55,colour,.88);
      }
    }
    for (const z of [0,408]) {
      metal.face(p(-1,z,2),p(1,z,2),p(.85,z,-5),p(-.85,z,-5),ceramic);
      metal.face(p(-.85,z,-5),p(.85,z,-5),p(.18,z,-12),p(-.18,z,-12),slate);
    }
    // Collar blocks, cantilevered side piers and their marker lamps.
    for (const s of [-1,1]) {
      for (let i=0; i<15; ++i) {
        const z = 12+i*25.5;
        const pier = (u: number, span: number, h: number) => [
          p(u,z-span,h),p(u,z+span,h),p(u,z+span,-3),p(u,z-span,-3)];
        link(pier(s*.83,6.8,4),pier(s*(i%4 ? 1.062 : 1.18),i%4 ? 2 : 4,2),titanium,i%4 ? ceramic : brass);
        windows.point(p(s*1.03,z,3.4),colour,1.65);
        strip(light,z-1,z+1,s*.12,s*.81,2.2,2.2,colour,.54);
      }
    }
    // Grid lots follow the changing width. A central boulevard separates
    // the tall districts. Five different development phases vary the skyline.
    for (let row=0; row<74; ++row) {
      const z = 17 + row*5.05;
      const centre = Math.max(0,Math.sin(row*.39 + arm*1.61));
      for (const s of [-1,1]) for (let lot=0; lot<4; ++lot) {
        if (random()<.13) continue;
        const u = s*(.207+.17*lot);
        const width = .044+random()*.036, depth = .9+random()*1.32;
        const landmark = lot===1 && (row+arm*5)%13===3;
        const h = landmark ? 24+random()*11 : 3.1+(1+centre)*random()**2*(lot===3 ? 3.1 : 7.8);
        const level = (y: number, f: number) => [
          p(u-width*f,z-depth*f,y),p(u+width*f,z-depth*f,y),
          p(u+width*f,z+depth*f,y),p(u-width*f,z+depth*f,y)];
        const roof = .52+.46*random();
        link(level(1.8,1),level(h,roof),landmark ? ceramic : [glass,slate,titanium,ceramic][Math.floor(random()*4)],slate);
        if (landmark) {
          link(level(h,.66),level(h+7,.1),bone,brass);
          windows.point(p(u,z,h+7.15),0xff724a,2);
        }
        const lamp = random()>.32 ? 0xabcfff : random()>.5 ? colour : 0xffce87;
        for (let y=h-.3; y>2.2; y-=1.8) {
          const f = roof+(1-roof)*(h-y)/(h-1.8);
          windows.point(p(u,z-depth*f-.05,y),lamp,.31+random()*.7);
          windows.point(p(u,z+depth*f+.05,y),lamp,.31+random()*.7);
        }
        if (random()<.52) windows.point(p(u,z,h+.08),lamp,.36+random()*.7);
      }
    }
  }

  const city = new T.Mesh(metal.geometry(), new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, metalness:.43, roughness:.49,
  }));
  const trams = new T.Mesh(light.geometry(), new T.MeshBasicMaterial({ vertexColors:true, side:T.DoubleSide }));
  const lights = new T.Points(windows.geometry(), new T.PointsMaterial({
    vertexColors:true, size:1.06, sizeAttenuation:false,
  }));
  city.name = 'Presidium and wards';
  trams.name = 'Transit lighting';
  lights.name = 'City lights';
  group.add(city,trams,lights);
  return group;
}
