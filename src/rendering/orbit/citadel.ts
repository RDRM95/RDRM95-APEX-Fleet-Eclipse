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

export function makeCitadel(opening = Math.atan(.385)): T.Group {
  const group = new T.Group();
  group.name = 'citadel';
  const metal = new District(), light = new District(), windows = new District();
  const random = sequence(0x6ade1);
  const around = (a: number, radius: number, z: number, side = 0): Point =>
    [radius*Math.cos(a) - side*Math.sin(a), radius*Math.sin(a) + side*Math.cos(a), z];

  // The Presidium is an inhabited, open ring. Keep the long view through
  // the centre clear except for the single radial Council Tower.
  const gold = 0xffbf74, pearl = 0xffe5b1;
  function rim(r: number, z: number, R: number, Z: number, shade: number, lit=false,
    start=0, span=turn, segments=100) {
    for (let i=0; i<segments; i++) {
      const a=start+span*i/segments, b=start+span*(i+1)/segments;
      (lit?light:metal).face(around(a,r,z),around(b,r,z),around(b,R,Z),around(a,R,Z),
        shade,lit ? 1.16 : i%5===0 ? .85 : 1);
    }
  }
  const profile = [
    [32,-4,basalt],[34,-6,slate],[38,-6,titanium],[40,-4,glass],[40,1,slate],
    [39,3,ceramic],[37,4,basalt],[34,4,ceramic],[32,3,slate],[32,-4],
  ];
  for (let i=1; i<profile.length; ++i) {
    const [r,z,c]=profile[i-1], [R,Z]=profile[i];
    rim(r,z,R,Z,c);
  }
  rim(31.94,-2.6,31.94,.45,0x46809f,true);
  rim(31.94,1.8,31.94,2.14,pearl,true);
  rim(35.6,4.1,35.97,4.1,gold,true);

  // Two bands of embassy terraces flank a continuous waterside strip.
  // Recessed seams break up the outer rim in the Presidium close-up.
  for (let i=0; i<60; ++i) {
    const a=i*turn/60;
    rim(32.36,3.27,33.93,4.13,i%3 ? titanium : ceramic,false,a+.003,.097,2);
    rim(33.09,3.77,33.34,3.91,i%4 ? gold : aqua,true,a+.01,.078,2);
    rim(31.85,.65,31.85,1.58,i%4 ? ceramic : brass,false,a+.005,.094,2);
    rim(37.1,4.09,38.79,3.24,i%2 ? slate : ceramic,false,a+.002,.094,2);
    for (let j=0; j<6; ++j) {
      const bearing = a + .01 + j*.015;
      windows.point(around(bearing,31.8,1.22),j%3 ? pearl : gold,1.4);
      windows.point(around(bearing,38.24,3.69),i%5 ? pearl : aqua,.76);
    }
  }

  // A ruled, tapered extrusion between cross sections. Partly inset ends
  // let the braces and towers key into their parent structures.
  function link(a: Point[], b: Point[], colour: number, roof: number) {
    for (let i=0; i<4; ++i) {
      const n = (i+1)%4;
      metal.face(a[i],a[n],b[n],b[i],colour,i%2 ? .76 : 1);
    }
    metal.face(b[0],b[1],b[2],b[3],roof);
  }
  const beam = (a:number, r:number, w:number, z:number, h:number, x=0) =>
    [around(a,r,z-h,x-w),around(a,r,z-h,x+w),around(a,r,z+h,x+w),around(a,r,z+h,x-w)];

  // Cantilevered gallery follows the rim, breaking at each of five
  // hinges. The bevels turn into buttresses under the inhabited decks.
  const phase = .21;
  for(let i=0;i<5;i++){
    const a = phase + i*turn/5;
    for(const [r,z,R,Z,shade] of [[42,-1,44,-1,slate],[44,-1,44,1.2,glass],
      [44,1.2,42,1.2,titanium],[42,1.2,42,-1,basalt]]) {
      rim(r,z,R,Z,shade,false,a+.14,turn/5-.28,19);
    }
    for(let j=0;j<9;j++){
      const angle = a+.14+(turn/5-.28)*j/9;
      rim(42.3,1.27,42.69,1.27,j%3===0 ? aqua : gold,true,angle,.08,2);
      link(beam(angle,39,.7,.24,1.06),beam(angle,42.65,.27,.1,.69),slate,titanium);
    }
    link(beam(a,37.4,3,-.82,3.4),beam(a,53,6.6,4.1,2.2),slate,basalt);
    for (const s of [-1,1]) {
      link(beam(a,36,1.3,1.1,3.3,3.9*s),beam(a,51,2.1,5,2.8,5.9*s),ceramic,slate);
      light.face(around(a,38,4.6,s*3.6),around(a,38,4.6,s*4.2),
        around(a,51,8,s*6.2),around(a,51,8,s*5.6),pearl);
    }
  }
  const spire = phase+2*turn/5;
  link(beam(spire,33,2.5,-.5,3),beam(spire,9,.79,.4,.94),glass,ceramic);
  link(beam(spire,9.1,.75,.4,.92),beam(spire,1,.37,.5,.4),bone,brass);
  for (const s of [-1,1]) {
    link(beam(spire,34,1.8,-.7,3,4.5*s),beam(spire,21,.7,.14,1,1.4*s),titanium,slate);
    link(beam(spire,23,.6,1.5,.9,1.1*s),beam(spire,8,.12,1.53,.1,.84*s),ceramic,brass);
    light.face(around(spire,31,2.6,1.19*s),around(spire,31,2.6,1.53*s),
      around(spire,10,1.51,.57*s),around(spire,10,1.51,.32*s),pearl);
  }
  // Elliptical chamber at the tip of the tower, in the same metal batch.
  const crown = (lon:number,lat:number) => around(spire, 2.42*Math.sin(lat),
    .5+2.18*Math.cos(lon)*Math.cos(lat),2.18*Math.sin(lon)*Math.cos(lat));
  for(let i=0;i<16;i++){
    const a=turn*i/16, b=turn*(i+1)/16;
    for(let j=-4;j<4;j++){
      const t=j*.39, u=t+.39;
      metal.face(crown(a,t),crown(a,u),crown(b,u),crown(b,t), j===-1 ? brass : ceramic);
    }
    light.face(crown(a,-.12),crown(a,.06),crown(b,.06),crown(b,-.12),pearl);
  }
  for (const s of [-1,1]) {
    for(let i=0; i<16; i+=4) {
      const cap=(j:number)=>crown((i+j)*turn/16,s*1.56);
      metal.face(cap(0),cap(1),cap(2),cap(3),ceramic);
      metal.face(cap(0),cap(3),cap(4),around(spire,2.42*s,.5),ceramic);
    }
  }
  for(let i=0; i<120; i++){
    const a=i*turn/120, h=3.99+random()*1.7;
    const block=(z:number,w:number)=>
      [around(a,36,z,-w),around(a,37.7,z,-w),around(a,37.7,z,w),around(a,36,z,w)];
    link(block(3.45,.68),block(h,.49),i%3 ? slate:titanium,ceramic);
    windows.point(around(a,35.96,h-.1),i%5 ? gold : aqua);
    windows.point(around(a,40.1,-1.5),i%4 ? pearl : gold);
  }

  // The hinge sits outside the ring. Each ward opens in its own radial
  // plane. The arc from hinge to bow is approximately 44 km long.
  // Preserve deck lengths and the original silhouette while rotating each
  // district around its hinge. All five wards remain batched together.
  const pitch = opening - Math.atan(.385), c = Math.cos(pitch), s = Math.sin(pitch);
  const accents = [0xffc892,0xf8bc7d,0xc5deff,0xffae75,0xffdfb8];
  const plan = [[4,7],[14,8],[24,20],[32,24],[69,24],[76,22],[148,22],[163,24],[273,23],
    [282,22],[326,22],[357,21],[383,15],[393,14],[406,4],[408,2]];
  function breadth(z: number) {
    let j=1;
    while (j<plan.length-1 && z>plan[j][0]) ++j;
    const [a,w] = plan[j-1], [b,v] = plan[j];
    return w+(v-w)*(z-a)/(b-a);
  }
  for (let arm=0; arm<5; ++arm) {
    const angle = phase+arm*turn/5, colour = accents[arm];
    // u spans the deck from -1 to +1. Height grows toward the common
    // station axis, so residents stand on the inside of the spread petals.
    const p = (u: number, z: number, height: number): Point => {
      const y = .385*z+2.3*Math.sin(z*.0154)-height;
      return around(angle,42+c*y+s*z,c*z-s*y, u*breadth(z));
    };
    const strip = (batch: District, a: number, b: number, u: number, v: number,
      h: number, k: number, paint: number, gain = 1) =>
      batch.face(p(u,a,h),p(v,a,k),p(v,b,k),p(u,b,h),paint,gain);

    const stations = plan.map(s=>s[0]);
    for (let i=11; i<408; i+=13) if (!stations.includes(i)) stations.push(i);
    stations.sort((a,b)=>a-b);
    for (let n=1; n<stations.length; ++n) {
      const a=stations[n-1], b=stations[n];
      const cut = n%6===1 || b<24 || a>393;
      const cityBlock = a>=24 && b<=383;
      const deck = cityBlock ? (n%4===0 ? 0x775555 : 0x78494a) : glass;
      strip(metal,a,b,-.91,.91,2,2,deck);
      strip(metal,a,b,-.18,.18,-12,-12,cut ? slate : titanium);
      strip(metal,a,b,-.086,.086,-12.06,-12.06,glass);
      if (cityBlock) strip(light,a,b,-.038,.038,2.11,2.11,gold,.65);
      for (const s of [-1,1]) {
        // A deep central keel, stepped armour and a recessed running light
        // continue all the way around the outboard face.
        strip(metal,a,b,s*.18,s*.31,-12,-8,slate);
        strip(metal,a,b,s*.31,s*.79,-8,-6.4,cut ? glass : titanium);
        strip(metal,a,b,s*.79,s*.85,-6.4,-5,slate);
        if (!cut) {
          strip(light,a,b,s*.095,s*.116,-12.17,-12.17,gold,.67);
          strip(metal,a+.3,b-.3,s*.37,s*.66,-7.97,-7.02,ceramic);
        }
        strip(metal,a,b,s*.85,s,-5,-2,cut ? slate : bone);
        strip(metal,a,b,s,s,-2,2,basalt);
        strip(light,a,b,s*1.002,s*1.002,-.33,.16,cut ? aqua : colour,1.26);
        strip(metal,a,b,s,s*.92,2,4.25,bone);
        strip(metal,a,b,s*.92,s*.82,4.25,4.25,cut ? brass : ceramic);
        strip(metal,a,b,s*.82,s*.82,4.25,2,slate);
        strip(light,a,b,s*.875,s*.9,4.3,4.3,colour,1.4);
        strip(metal,a,b,s*.058,s*.111,2.1,2.1,titanium);
        strip(light,a,b,s*.067,s*.092,2.17,2.17,colour,1.3);
        if (cityBlock) {
          // Harbour districts glow between the towers and radial tram lines.
          strip(light,a,b,s*.21,s*.68,2.04,2.04,colour,cut ? .27 : .19);
          strip(light,a,b,s*.7,s*.73,2.08,2.08,pearl,.89);
          strip(light,a,b,s*.44,s*.46,2.08,2.08,aqua,.58);
          strip(light,a+.07,a+.69,s*.08,s*.82,2.17,2.17,pearl,1.32);
        }
      }
    }
    for (const z of [4,408]) {
      metal.face(p(-1,z,2),p(1,z,2),p(.85,z,-5),p(-.85,z,-5),ceramic);
      metal.face(p(-.85,z,-5),p(.85,z,-5),p(.18,z,-12),p(-.18,z,-12),slate);
    }
    // Collar blocks, cantilevered side piers and their marker lamps.
    for (const s of [-1,1]) {
      for (let i=0; i<15; ++i) {
        const z = 33+i*24.4;
        const pier = (u: number, span: number, h: number) => [
          p(u,z-span,h),p(u,z+span,h),p(u,z+span,-3),p(u,z-span,-3)];
        link(pier(s*.83,6.8,4),pier(s*(i%4 ? 1.062 : 1.18),i%4 ? 2 : 4,2),titanium,i%4 ? ceramic : brass);
        windows.point(p(s*1.03,z,3.4),colour,1.65);
        strip(light,z-1,z+1,s*.12,s*.81,2.2,2.2,colour,.54);
      }
    }
    // Grid lots follow the changing width. A central boulevard separates
    // the tall districts. Five different development phases vary the skyline.
    for (let row=0; row<58; ++row) {
      const z = 28 + row*6.08;
      const centre = Math.max(0,Math.sin(row*.39 + arm*1.61));
      for (const s of [-1,1]) for (let lot=0; lot<4; ++lot) {
        if (random()<.13) continue;
        const u = s*(.207+.17*lot);
        const width = .048+random()*.028, depth = 1.1+random()*1.64;
        const landmark = lot===1 && (row+arm*5)%13===3;
        const h = landmark ? 13+random()*8 : 3.1+(1+centre)*random()**2*(lot===3 ? 2.2 : 5.7);
        const level = (y: number, f: number) => [
          p(u-width*f,z-depth*f,y),p(u+width*f,z-depth*f,y),
          p(u+width*f,z+depth*f,y),p(u-width*f,z+depth*f,y)];
        const roof = .66+.32*random();
        link(level(1.8,1),level(h,roof),landmark ? ceramic : [glass,slate,titanium,ceramic][Math.floor(random()*4)],slate);
        if (landmark) {
          link(level(h,.66),level(h+4,.48),glass,brass);
          link(level(h+4,.3),level(h+7,.075),titanium,brass);
          windows.point(p(u,z,h+7.15),0xff724a,2);
        }
        const lamp = random()>.77 ? 0xa5cdfa : random()>.5 ? colour : pearl;
        for (let y=h-.3; y>2.2; y-=1.38) {
          const f = roof+(1-roof)*(h-y)/(h-1.8);
          windows.point(p(u,z-depth*f-.05,y),lamp,.22+random()*.5);
          windows.point(p(u,z+depth*f+.05,y),lamp,.22+random()*.5);
        }
        if (random()<.52) windows.point(p(u,z,h+.08),lamp,.36+random()*.7);
      }
    }
  }

  const city = new T.Mesh(metal.geometry(), new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, metalness:.36, roughness:.49, emissive:0x0e1724,
  }));
  const trams = new T.Mesh(light.geometry(), new T.MeshBasicMaterial({ vertexColors:true, side:T.DoubleSide }));
  const lights = new T.Points(windows.geometry(), new T.PointsMaterial({
    vertexColors:true, size:1, sizeAttenuation:false, transparent:true, opacity:.73, depthWrite:false,
  }));
  city.name = 'Presidium and wards';
  trams.name = 'Transit lighting';
  lights.name = 'City lights';
  group.add(city,trams,lights);
  return group;
}
