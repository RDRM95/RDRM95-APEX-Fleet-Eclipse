import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { loft } from './loft';
import type { BuiltShip } from './types';

/**
 * Project Klendagon, Cerberus AU. The two habitable ships form an exoskeleton
 * around an ancient, roughly kite-shaped machine. The ochre restraints
 * contact the relic. Their human mounting points have been built up repeatedly
 * as the expedition discovered more of the original structure.
 *
 * All drawings below use thousandths of the overall length. The central axis
 * is Z. Industrial components are milled, the old stonework has eight facets.
 */
type Batch = keyof Parts;
type Point = [number, number, number];
type Station = [z: number, x: number, y: number, halfWidth: number, halfHeight: number];
const LENGTH = 48;
const UNIT = LENGTH / 1000;

const panel = (stations: Station[], chamfer = .36): THREE.BufferGeometry =>
  loft(stations.map(([z, x, y, w, top]) => ({ z, x, y, w, top })), { section: 'chamfer', chamfer });

/** A closed faceted collar with unequal faces, bevelled shoulders and a
 * clear centre. The tapered collars have a different elevation and aspect. */
function collar(z: number, radius: number, inner: number, depth: number, angle: number) {
  const points: number[] = [], faces: number[] = [];
  const outline = [[1,0], [.56,.72], [0,1.28], [-.56,.72], [-1,0], [-.56,-.72], [0,-1.28], [.56,-.72]];
  const bevel = Math.min(depth*.22, (radius-inner)*.27);
  const profile = [[inner, -depth*.5], [radius-bevel,-depth*.5], [radius,-depth*.5+bevel],
    [radius,depth*.5-bevel], [radius-bevel,depth*.5], [inner,depth*.5]];
  for (let i=0; i<outline.length; i++) {
    const [x,y] = outline[i];
    for (let j=0; j<profile.length; j++) {
      const [r, along] = profile[j];
      points.push(x*r,y*r,along);
      const next = (i+1)%outline.length, k=(j+1)%profile.length;
      const a=i*profile.length+j, b=next*profile.length+j, c=i*profile.length+k, d=next*profile.length+k;
      faces.push(a,b,c, c,b,d);
    }
  }
  const ring = new THREE.BufferGeometry();
  ring.setAttribute('position', new THREE.Float32BufferAttribute(points,3));
  ring.setIndex(faces);
  const flat = ring.toNonIndexed();
  flat.computeVertexNormals();
  return flat.rotateZ(angle).translate(0,0,z);
}

export function buildKlendagon(): BuiltShip {
  const parts = newParts(), nodes: THREE.Vector3[] = [];
  const add = (layer: Batch, g: THREE.BufferGeometry) => parts[layer].push(g.scale(UNIT,UNIT,UNIT));
  const atPoint = (p: Point) => new THREE.Vector3(...p);
  const strut = (layer: Batch, from: Point, to: Point, width: number, height: number) => {
    const a = atPoint(from), b = atPoint(to), line = b.clone().sub(a);
    const rail = new THREE.BoxGeometry(width,height,line.length());
    rail.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0,0,1), line.normalize()));
    a.lerp(b,.5);
    add(layer, rail.translate(a.x,a.y,a.z));
  };
  const drive = (x: number, y: number, z: number, radius: number) => {
    add('hullDark', at(zCylinder(radius*1.18,radius,49,12),x,y,z+24.5));
    add('accent', at(zCylinder(radius*1.1,radius*1.09,4,12,true),x,y,z+10));
    add('engine', at(new THREE.CircleGeometry(radius*.85,12).rotateY(Math.PI),x,y,z-.2));
    nodes.push(new THREE.Vector3(x,y,z-.2).multiplyScalar(UNIT));
  };

  // Load-bearing cross-deck, command citadel and the underslung recovery bay.
  add('hullDark', panel([[-451,0,-8,46,22],[-418,0,-8,119,39],[-328,0,-6,136,43],
    [-231,0,-7,102,30],[-181,0,-8,76,21],[-133,0,-9,24,15]]));
  add('hull', panel([[-425,0,19,46,14],[-367,0,26,68,19],[-276,0,21,57,25],[-181,0,14,23,11]]));
  add('hullDark', panel([[-411,0,32,24,9],[-367,0,46,38,16],[-269,0,40,29,11],[-205,0,26,13,9]]));
  add('hull', panel([[-393,0,48,20,16],[-366,0,55,31,17],[-283,0,54,20,7],[-237,0,41,11,4]]));
  add('hullDark', panel([[-401,0,-40,49,27],[-311,0,-41,63,33],[-144,0,-37,28,14],[-92,0,-24,12,6]]));

  // The faceted fossil is visible all the way down the slot between the
  // hulls. Different-sized sections nest without tapering to a single point.
  const spine: Station[] = [[-239,0,0,52,52],[-151,0,0,42,42],[-29,0,0,32,32],[6,0,0,36,36],
    [119,0,0,22,22],[155,0,0,25,25],[331,0,0,15,15],[466,0,0,8,8]];
  add('hullDark', panel(spine,.46).rotateZ(Math.PI/4));
  // Fine inlaid tracks follow each of the four uncut faces of the fossil.
  // The repeating notches stop in different places on each track.
  for(let i=0; i<4; i++){
    for(let j=1; j<spine.length; j++){
      const [near,,,r0]=spine[j-1], [far,,,r1]=spine[j];
      const track = (layer: Batch, t: number, end: number, shift: number, w: number) => {
        const a=THREE.MathUtils.lerp(r0,r1,t), b=THREE.MathUtils.lerp(r0,r1,end);
        const za=THREE.MathUtils.lerp(near,far,t), zb=THREE.MathUtils.lerp(near,far,end);
        const p = new THREE.PlaneGeometry(w,Math.hypot(zb-za,b-a))
          .rotateX(-Math.PI/2 - Math.atan2(b-a,zb-za))
          .translate(shift,(a+b)*.5+.15,(za+zb)*.5);
        add(layer,p.rotateZ(Math.PI*(.25+.5*i)));
      };
      track('accent',.02,.98,-r1*.21,.74);
      for(let k=0; k<6; k++) {
        const t=k/6;
        track((k+j+i)%4 === 1?'windows':'accent',t+.014,t+.082,r1*.23,r1*.12);
        track('accent',t+.018,t+.028,0,r1*.32);
      }
    }
  }
  for (let i=0;i<4;i++) {
    const angle = Math.PI*.5*i;
    add('accent', panel([[-173,0,50,6,8],[-9,0,40,9,7],[102,0,28,5,5],[148,0,30,4,6],
      [332,0,18,3,3],[469,0,10,2,2]]).rotateZ(angle));
    add('windows', panel([[-151,0,57,2,2],[-9,0,47,2,2],[102,0,33,1.6,1.6],
      [148,0,36,1.6,1.6],[332,0,21,1.25,1.25],[469,0,12,1,1]]).rotateZ(angle));
  }
  for (const [z,r,depth,angle] of [[-151,93,37,.07],[-18,94,23,-.08],[146,79,21,.12],[311,50,18,-.15]]) {
    add('hullDark',collar(z,r,r*.6,depth,angle));
    add('accent',collar(z+depth*.42,r*.95,r*.79,depth*.28,angle));
    add('windows',collar(z+depth*.49,r*.69,r*.63,depth*.105,angle));
    add('accent',collar(z-depth*.455,r*.87,r*.84,depth*.13,angle));
    // Opposing graphite tenons bridge collar and relic, leaving clear light wells beside them.
    for (const sign of [-1,1]) {
      add('hullDark',panel([[z-depth,0,sign*r*.51,4,r*.2],[z,0,sign*r*.52,8,r*.32],
        [z+depth*.5,0,sign*r*.55,6,r*.25]]).rotateZ(angle));
    }
  }
  add('hullDark',at(zCylinder(14,15,33,8),0,0,460));
  add('accent',at(zCylinder(14,16,6,8,true),0,0,475));
  add('windows',at(zCylinder(8,11,5,8),0,0,476.5));

  for (const side of [-1,1]) {
    const p = (x: number, y: number, z: number): Point => [side*x,y,z];
    const armour = (layer: Batch, ribs: Station[], bevel = .36) =>
      add(layer,panel(ribs.map(([z,x,y,w,h]) => [z,side*x,y,w,h]),bevel));

    // One continuous pressure hull beneath overlapping chalk-white scutes.
    // Its outside edge sweeps forward into a pair of long, hooked tips.
    armour('hullDark',[[-468,118,-9,31,31],[-369,123,-7,43,40],[-218,116,-6,43,39],
      [-24,110,-4,33,35],[149,103,1,26,28],[246,86,5,20,20],[415,52,1,13,14],[495,30,-2,5,8]]);
    armour('hull',[[-465,119,-7,30,29],[-411,127,-6,40,40],[-326,121,-4,48,40],[-271,129,-4,32,37]],.46);
    armour('hull',[[-266,125,-4,30,38],[-236,119,-3,42,40],[-107,114,-3,40,39],[-48,111,-3,33,37]],.42);
    armour('hull',[[-42,112,-4,32,37],[29,112,-3,34,34],[121,106,0,28,31],[174,100,3,25,25]],.44);
    armour('hull',[[181,100,3,24,23],[234,92,5,22,23],[359,65,4,13,17],[394,58,3,12,12]],.51);
    armour('hull',[[400,55,2,13,13],[448,44,0,11,15],[500,28,-2,4,6]],.55);
    armour('accent',[[358,62,2,15,14],[362,61,2,15,14]]);
    armour('hullDark',[[364,60,1,14,13],[390,56,2,13,16],[435,46,2,11,11]]);
    armour('hull',[[367,59,12,10,5],[387,56,16,9,5],[437,44,10,7,3]]);
    strut('accent',p(58,20,385),p(49,15,423),4,3);
    strut('hullDark',p(73,2,372),p(64,2,409),4,7);
    for(let i=0; i<6; i++){
      const z=376+i*5;
      strut('windows',p(73.9-i*1.2,2,z),p(73.4-i*1.2,2,z+2),1,2);
    }
    // Exposed joints connect to the ancient collars. The forward fork opens
    // a true gap on each side of the artefact, visible from below as well.
    for (const [z,x,y,rx] of [[-151,117,-5,79],[-18,111,-4,80],[146,103,1,67],[311,75,5,42]]) {
      armour('hullDark',[[z-21,x,y,8,13],[z-12,(x+rx)*.5,y,(x-rx)*.56,17],
        [z+7,(x+rx)*.5,y,(x-rx)*.56,16],[z+17,rx,y,6,9]]);
      strut('accent',p(x,14,z-10),p(rx,11,z),7,6);
    }
    armour('accent',[[449,41,2,8,9],[459,30,1,20,7],[467,29,1,19,6],[473,39,2,7,7]]);
    // Gold diagonal wrap, interrupted by an intake and its comb of graphite vanes.
    for (const [z,x,y,w,h] of [[-378,125,-5,45,41],[-204,118,-3,44,41],[63,110,-2,34,35],[260,86,5,22,23]]) {
      armour('accent',[[z-8,x+1,y,w,h],[z+8,x-1,y,w,h]],.45);
      armour('hullDark',[[z+10,x-1,y,w,h],[z+14,x-1.5,y,w,h]],.45);
    }
    armour('hullDark',[[-418,126,28,17,10],[-381,125,36,20,12],[-310,119,35,18,11],[-273,126,29,9,6]]);
    for (let i=0;i<8;i++) {
      const z=-383+i*11;
      strut('hull',p(110,46,z-4),p(136,46,z+2),4,5);
    }
    // Shoulder fins wrap around the crew deck seam. The low fins on the
    // outside also give the hull a stepped profile when viewed from above.
    armour('hullDark',[[-334,148,-10,12,12],[-289,157,-9,25,21],[-214,156,-8,16,14],[-125,143,-8,10,5]]);
    armour('hull',[[-329,151,-7,14,9],[-286,161,-4,23,15],[-259,161,-5,20,17],[-214,154,-6,16,12],[-167,149,-7,11,5]]);
    armour('accent',[[-302,172,-5,7,14],[-294,175,-4,6,14]]);
    armour('hullDark',[[-293,160,5,12,8],[-282,161,10,14,7],[-246,160,9,11,6],[-221,155,3,8,4]]);
    for(let i=0;i<5;i++){
      const z=-282+i*7;
      strut('hull',p(153,16-i*.35,z+3),p(170,16-i*.35,z),3.3,3);
    }
    strut('hullDark',p(184,-3,-288),p(179,-3,-246),4,7);
    for(let i=0;i<4;i++){
      const z=-286+i*9;
      strut('windows',p(186-i,-2,z),p(185.6-i,-2,z+4),1,2);
    }
    armour('hullDark',[[63,113,-19,17,12],[101,121,-16,26,18],[123,119,-17,23,14],[197,102,-11,14,8]]);
    armour('hull',[[77,123,-17,14,9],[100,128,-17,20,13],[112,128,-16,17,12],[169,110,-13,11,6]]);
    // The three low circular saddles sit in cut-outs in each crewed section.
    for (const [z,x,y] of [[-229,118,36],[-140,118,36],[-31,114,33]]) {
      add('hullDark',at(new THREE.CylinderGeometry(11,15,7,8),...p(x,y,z)));
      add('accent',at(new THREE.CylinderGeometry(8,9,3,8),...p(x,y+4,z)));
      armour('hull',[[z-11,x,y+5,5,3],[z,x,y+7,8,4],[z+10,x,y+6,5,3]]);
    }
    // Distinctive high-swept thermal fins and a second narrow ventral keel.
    armour('hullDark',[[-433,108,14,8,19],[-404,107,44,9,43],[-359,104,51,7,30],[-239,102,29,5,14]]);
    armour('hull',[[-406,106,56,7,30],[-383,105,63,7,27],[-333,104,62,6,7],[-250,102,41,4,3]]);
    armour('accent',[[-390,106,77,8,9],[-378,105,74,8,13]]);
    armour('hull',[[-444,119,-33,16,14],[-336,105,-43,15,25],[-266,106,-37,16,20],[-84,102,-31,7,10]]);
    // The paired human systems are offset from the spine with two primary
    // plumes, secondary bells and tucked-in ventral drives.
    drive(side*119,-9,-499.8,25);
    drive(side*42,-10,-476,20);
    drive(side*34,-47,-444,14);

    // Deck-height vents and the painted sections between them. Each one
    // follows the local tangent of the outer face of its armour plate.
    for(const [z0,z1,x0,x1,y] of [[-465,-411,149,167,-5],[-411,-326,167,169,10],[-236,-107,161,154,14],
      [-107,-48,154,144,-1],[-42,29,144,146,-16],[29,121,146,134,11],[234,359,114,78,6]]){
      const yaw = side*(Math.PI/2 + Math.atan2(x1-x0,z1-z0));
      const stripe = (layer: Batch,t: number,dy: number,w: number,h: number) => {
        const x=THREE.MathUtils.lerp(x0,x1,t)+.19, z=THREE.MathUtils.lerp(z0,z1,t);
        add(layer,at(new THREE.PlaneGeometry(w,h).rotateY(yaw),...p(x,y+dy,z)));
      };
      stripe('hullDark',.5,0,(z1-z0)*.85,.65);
      for(let i=0;i<2;i++){
        const t=.16+i*.48;
        for(let j=0;j<5;j++) stripe('hullDark',t+j*.027,3,.79,3.2);
        stripe('accent',t+.052,-1.7,(z1-z0)*.14,.72);
        stripe('hullDark',t+.245,1,.55,9);
        stripe('hullDark',t+.276,1,1.2,9);
      }
    }

    // Inset pressure seams, additional bus runs and survey stripes.
    armour('hullDark',[[-241,100,31,8,6],[-205,98,35,5,8],[-129,96,33,6,7],[-70,94,29,6,6]]);
    armour('accent',[[-220,98,41,2,2],[-207,98,43,2,1],[-145,96,40,2,1]]);
    armour('hullDark',[[247,76,17,9,5],[268,69,17,10,7],[344,56,16,6,4],[388,51,10,5,4]]);
    armour('accent',[[268,69,23,5,2],[344,56,20,3,1]]);
    for (const [x,y,z,w,h] of [[156,-18,-156,15,16],[144,-13,3,14,15],[122,-9,191,10,11],
      [98,0,303,12,9],[69,2,397,9,8]]) {
      strut('hullDark',p(x-3,y-h*.42,z-w),p(x-6,y+h*.42,z+w),6,3);
      strut('accent',p(x-3,y-h*.42,z-w+5),p(x-6,y+h*.42,z+w+5),6,2);
    }
    // Raised amber annuli on the dorsal and ventral shoulders.
    for (const top of [-1,1]){
      armour('hullDark',[[-446,52,-9+top*12,12,8],[-419,61,-9+top*26,17,13],[-342,66,-9+top*34,17,13],[-238,56,-9+top*25,12,9]]);
      armour('hull',[[-436,53,-9+top*22,6,6],[-416,59,-9+top*32,13,10],[-342,66,-9+top*37,15,11],[-258,56,-9+top*29,9,9]]);
      armour('accent',[[-397,61,-9+top*34,16,11],[-387,62,-9+top*35,16,11]]);
      strut('hullDark',p(65,-9+top*48,-360),p(61,-9+top*45,-318),9,5);
    }

    // Outer service galleries and recessed approach lights.
    for (const [z0,z1,x0,x1,y] of [[-361,-325,170,170,-6],[-227,-107,162,155,2],[-35,26,146,147,-1],
      [33,115,146,135,-1],[201,232,121,115,4]]) {
      strut('hullDark',p(x0,y,z0),p(x1,y,z1),5.5,12);
      // Rows of pinprick lights at the scale of offices below the larger
      // illuminated bays. Their backing is on the same pressure gallery.
      const inset = (t: number, dy: number, width: number, height: number, layer: Batch) => {
        const x=x0+t*(x1-x0)+2.95, z=z0+t*(z1-z0);
        const yaw = side*(Math.PI/2+Math.atan2(x1-x0,z1-z0));
        add(layer,at(new THREE.PlaneGeometry(width,height).rotateY(yaw),...p(x,y+dy,z)));
      };
      const panes=Math.floor((z1-z0)/1.8);
      for(let k=0; k<panes; k++) {
        if(k%11<2 || k%7===1) continue;
        inset((k+.5)/panes,3.75,.59,.47,k%6===1?'accent':'windows');
        if(k%4!==0) inset((k+.5)/panes,-3.8,1.1,.38,'hull');
      }
      for (let i=0;i<10;i++) {
        const t=(i+.5)/10;
        if (i===3 || i===8) continue;
        inset(t,0,(z1-z0)*.06,2.4,'windows');
      }
    }
    // Bridge glazing picks out the narrow, armoured observation deck.
    armour('hullDark',[[-390,21,59,4,6],[-369,31,60,7,8],[-283,20,54,5,5],[-266,15,44,4,4]]);
    strut('accent',p(13,72,-367),p(7,61,-285),4,3);
    for(let i=0;i<9;i++){
      const t=i/9;
      strut('windows',p(37.7-t*12.4,60-t*6,-360+t*80),p(37.2-t*12.4,60-t*6,-355+t*80),2,2);
    }
    for(const [z,x,y] of [[-87,111,35],[100,105,31],[208,92,28]]){
      strut('hullDark',p(x,y,z-28),p(x-4,y,z+18),4,3);
      for(let i=0;i<4;i++) strut('windows',p(x-i,y+1.7,z-26+i*9),p(x-i-.3,y+1.7,z-22+i*9),2,1);
    }
  }
  const ship = assemble(parts,'cerberus',nodes,LENGTH, new THREE.Vector3(0,0,23),0xff9926);
  ship.group.name = 'Project Klendagon · Cerberus / Destroy AU';
  ship.glowScales = [1,.8,.56,1,.8,.56];
  const paints: Record<string,[number,number,number]> = {
    hull: [0xe3dfcf,.28,.57], hullDark: [0x22232b,.65,.43], accent: [0xe68c21,.34,.55],
  };
  for (const obj of ship.group.children) {
    const mesh = obj as THREE.Mesh<THREE.BufferGeometry,THREE.MeshStandardMaterial>;
    const mat = mesh.material = mesh.material.clone();
    const finish = paints[mesh.name];
    if (finish) { mat.color.setHex(finish[0]); mat.metalness = finish[1]; mat.roughness = finish[2]; }
    if (mesh.name === 'windows') { mat.emissive.setHex(0xff951a); mat.emissiveIntensity = 2.55; }
    if (mesh.name === 'engine') { mat.emissive.setHex(0xff7420); mat.emissiveIntensity = 3.7; }
  }
  return ship;
}
