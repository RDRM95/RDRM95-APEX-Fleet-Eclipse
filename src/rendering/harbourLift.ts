import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { LIFTS, PIER } from '@/simulation/vancouver';
import { KM } from './geometry';

const pier = (PIER - .5) * KM; // Terminal is 500 m behind the harbour gate.
const pad = (i: number) => -2.06 - 1.26 * i;
const deck = .145;
const ice = 0x75ebff, amber = 0xffb252, hull = 0xdfe8eb, trim = 0xfc713c, glass = 0x173149;
const smooth = T.MathUtils.smoothstep;

/** Colour and bake the individual fittings once. The dock uses two permanent
 * batches and all three ferries instance the same hull, lights and thrusters. */
class Parts {
  private pieces: T.BufferGeometry[] = [];
  add(geometry: T.BufferGeometry, tint: number) {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    const c = new T.Color(tint);
    const colour = new T.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3);
    for (let i = 0; i < colour.count; i++) colour.setXYZ(i, c.r, c.g, c.b);
    g.setAttribute('color', colour);
    g.deleteAttribute('uv');
    this.pieces.push(g);
  }
  block(tint: number, x: number, y: number, z: number, w: number, h: number, d: number, yaw = 0) {
    this.add(new T.BoxGeometry(w,h,d).rotateY(yaw).translate(x,y,z), tint);
  }
  build() { return mergeGeometries(this.pieces, false); }
}

function terminal() {
  const metal = new Parts(), lamps = new Parts();
  // Floating apron, causeway and an elevated glazed boarding hall along the shore.
  metal.block(0x253749,-3.32,.012,pier,4,.22,1.84);
  metal.block(0x536779,-3.32,deck-.022,pier,4.08,.044,1.88);
  metal.block(0x455365,-6.86,.034,pier,3.3,.18,.66);
  metal.block(glass,-5.75,.36,pier,.73,.46,.59);
  metal.block(hull,-5.75,.6,pier,.83,.06,.7);
  for (let i=0;i<5;i++) lamps.block(i===4 ? amber : 0xffedd0,-5.75,.2+.077*i,pier-.301,.67,.022,.012);
  for (const side of [-1,1]) {
    const z = pier + side * .89;
    lamps.block(ice,-3.32,deck+.01,z,4,.014,.023);
    for (let i=0;i<12;i++) {
      const x = -1.52 - .33*i;
      metal.block(0x29394a,x,.075,z,.1,.28,.15);
      lamps.block(i%3 ? ice : amber,x,.214,z,.075,.025,.06);
    }
    // Navigation beacons at the channel end and a long amber line to the seawall.
    metal.block(glass,-1.38,.37,z,.045,.48,.045);
    lamps.block(amber,-1.38,.62,z,.062,.058,.062);
    lamps.block(amber,-6.9,.14,pier+side*.304,3.2,.025,.016);
  }
  LIFTS.forEach((_,i)=>{
    const x = pad(i);
    metal.add(new T.CylinderGeometry(.565,.575,.028,12).translate(x,deck+.014,pier),0x223449);
    // Broken circles and ordinal striping distinguish each passenger apron.
    for (let j=0;j<4;j++) lamps.add(new T.RingGeometry(.49,.519,9,1,j*Math.PI/2+.1,Math.PI/2-.2)
      .rotateX(-Math.PI/2).translate(x,deck+.031,pier),ice);
    for(let j=0;j<=i;j++) lamps.block(amber,x+(j-i*.5)*.105,deck+.015,pier-.68,.056,.009,.15);
  });
  return [metal.build(),lamps.build()];
}

function shuttle() {
  const body = new Parts(), lights = new Parts(), jet = new Parts();
  // A broad passenger cabin with a forward observation deck and twin lift nacelles.
  body.add(new T.CylinderGeometry(.128,.208,.66,8).rotateX(Math.PI/2).translate(0,.02,.015),hull);
  body.add(new T.CylinderGeometry(.055,.128,.15,8).rotateX(Math.PI/2).translate(0,.02,.42),glass);
  body.block(0x263444,0,-.079,.005,.26,.116,.69);
  body.block(trim,0,.166,-.125,.105,.061,.33);
  body.block(0x54677c,0,-.025,-.133,.66,.065,.19);
  lights.block(ice,0,.045,.46,.14,.027,.023);
  lights.block(amber,0,.034,-.319,.185,.03,.021);
  for (const side of [-1,1]) {
    const x=side*.268;
    body.block(0xb0c4d7,side*.186,.019,-.007,.065,.139,.576);
    body.block(glass,side*.216,.036,-.007,.02,.08,.494);
    for(let j=0;j<6;j++) lights.block(0xffdeb1,side*.229,.048,.19-j*.078,.009,.032,.05);
    body.add(new T.CylinderGeometry(.057,.084,.47,8).rotateX(Math.PI/2).translate(x,-.038,-.112),hull);
    body.block(trim,x,.022,-.136,.078,.035,.164);
    body.block(0x2b485e,x,.092,-.29,.036,.18,.093);
    lights.block(side<0 ? 0xff4239 : ice,x,.19,-.29,.039,.02,.061);
    lights.add(new T.CylinderGeometry(.056,.056,.02,8).rotateX(Math.PI/2).translate(x,-.038,-.35),ice);
    for (const z of [-.225,.043]) {
      body.block(glass,x,-.138,z,.125,.079,.122);
      lights.block(ice,x,-.178,z,.102,.015,.103);
      jet.add(new T.ConeGeometry(.064,.49,8).rotateX(Math.PI).translate(x,-.245,z),ice);
    }
  }
  return [body.build(),lights.build(),jet.build()];
}

/** Presentation only. The simulation owns the departure clock. Deriving the
 * full pose from time keeps the boats on their pads through pause and replay. */
export class HarbourLift {
  readonly group = new T.Group();
  private readonly metal = new T.MeshStandardMaterial({vertexColors:true,roughness:.62,metalness:.18});
  private readonly lamps = new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(1.85,1.85,1.85)});
  private readonly flare = new T.MeshBasicMaterial({vertexColors:true,color:new T.Color(3,3,3),blending:T.AdditiveBlending,transparent:true,depthWrite:false});
  private readonly hulls: T.InstancedMesh;
  private readonly windows: T.InstancedMesh;
  private readonly plumes: T.InstancedMesh;
  private readonly pose = new T.Object3D();
  private readonly plume = new T.Matrix4();

  constructor() {
    this.group.name = 'Vancouver · ferry terminal';
    const [deck, markers] = terminal(), [hull, lights, jets] = shuttle();
    this.group.add(new T.Mesh(deck,this.metal),new T.Mesh(markers,this.lamps));
    this.hulls = new T.InstancedMesh(hull,this.metal,LIFTS.length);
    this.windows = new T.InstancedMesh(lights,this.lamps,LIFTS.length);
    this.plumes = new T.InstancedMesh(jets,this.flare,LIFTS.length);
    for(const mesh of [this.hulls,this.windows,this.plumes]) {
      mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    this.update(0);
  }

  update(time: number) {
    let count = 0, plumes = 0;
    for (let i=0;i<LIFTS.length;i++) {
      const t = time-LIFTS[i]+9;
      if (t>=20) continue;
      const lift = Math.max(0,t);
      const travel = Math.max(0,t-2.6);
      const turn = smooth(t,2.5,10);
      // Lift first, bank toward the channel, then clear the skyline above the city.
      this.pose.position.set(pad(i)+travel*travel*(.074+.008*i),
        deck+.215+.099*lift*lift, pier+.119*travel*travel);
      this.pose.rotation.set(-.54*smooth(t,2.8,8.8),.68*turn,-.29*Math.sin(turn*Math.PI),'YXZ');
      this.pose.updateMatrix();
      this.hulls.setMatrixAt(count,this.pose.matrix);
      this.windows.setMatrixAt(count++,this.pose.matrix);
      const power = smooth(t,-1.3,.45)*(1-smooth(t,4,9));
      if (power>0) {
        const stretch = (.92+.08*Math.sin(time*31))*power;
        this.plume.makeScale(1,stretch,1).setPosition(0,-.18,0).premultiply(this.pose.matrix);
        this.plumes.setMatrixAt(plumes++,this.plume);
      }
    }
    this.hulls.count = this.windows.count = count;
    this.plumes.count = plumes;
    this.hulls.instanceMatrix.needsUpdate = this.windows.instanceMatrix.needsUpdate = this.plumes.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const mesh of this.group.children as T.Mesh[]) {
      if (mesh instanceof T.InstancedMesh) mesh.dispose();
      mesh.geometry.dispose();
    }
    this.metal.dispose(); this.lamps.dispose(); this.flare.dispose();
    this.group.removeFromParent();
    this.group.clear();
  }
}
