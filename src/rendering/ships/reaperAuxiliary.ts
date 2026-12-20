import * as THREE from 'three';
import { zCylinder } from '../geometry';
import { AuxiliaryHull, collar, plate, radial, sides, type Section } from './auxiliaryHull';
import type { BuiltShip } from './types';

/**
 * Atlas ME-059 and the owner's illustrations 020 and 022: a dark, six-lobed
 * mass of mineral growths around an exposed mechanical axis. The colour of the
 * firing aperture comes from the owner's notes, separate from the green eyes.
 * All stations below are thousandths of catalogue length, +Z towards the bow.
 */
export function buildCollectorCruiser(): BuiltShip {
  const hull = new AuxiliaryHull('collector', 11);
  const reach = [500, 418, 458, 385, 482, 441];
  const shale = [0x564030, 0x765637, 0x604631, 0x433025, 0x6b4935, 0x48382b];

  // A narrow, hollow passage remains open around the lamp all the way to
  // the six uneven tips. Each shoulder has its own split and eroded edge.
  for (let i = 0; i < 6; i++) {
    const a = (i * 2 + 1) * Math.PI / 6, tip = reach[i], inset = i === 1 || i === 4;
    const stone = (g: THREE.BufferGeometry) => radial(g, 0, a);
    const h = inset ? 20 : 33;
    const rows: Section[] = [
      [-291, 0, 64, 28, 26, 21], [-218, 1, 68, 39, h + 3, 33],
      [-123, -1, 67, 41, h, 35], [12, 3, 64, 39, h, 32],
      [127, 0, 66, 34, h - 2, 32], [217, -4, 65, 35, h + 2, 30],
      [tip - 100, -2, 63, 34, 25, 23], [tip - 37, 0, 58, 23, 18, 19],
      [tip, 6, 55, 12, 7, 8],
    ];
    hull.add('hull', stone(plate(rows, 1, 0)), shale[i]);

    // Discontinuous flakes bridge neighbouring faces. Keep clearance for the
    // paired lateral lens cups, including their refitted petal rims.
    for (let j = 0; j < 4; j++) {
      const z = -267 + 138 * j + ((i * 31 + j * 13) % 57);
      const x = (j % 2 === 0 ? -1 : 1) * (12 + (i * 17) % 11);
      const end = Math.min(z + 181 + (i % 3) * 45, tip - 21);
      const ridge = h + 61;
      const tooth = 7 + (i * 5 + j * 7) % 8;
      const fragment: Section[] = [
        [z, x - 6, ridge - 7, 3, 6], [z + 35, x, ridge, 13, tooth],
        [z + 86, x + 7, ridge - 2, 16, tooth + 2],
        [end - 28, x + 3, ridge - 7, 11, 9], [end, x - 5, ridge - 12, 2, 4],
      ];
      const flake = plate(fragment, 1, 0);
      const p = flake.getAttribute('position');
      // Perturb coincident corners identically. Keep the fissures sealed while
      // breaking up the straight factory edges of the underlying mechanical shell.
      for (let k = 0; k < p.count; k++) {
        const x = p.getX(k), y = p.getY(k), z = p.getZ(k);
        const fracture = Math.sin(x * 1.1 + y * 0.3 + z * 0.4 + i);
        p.setXYZ(k, x + 3 * fracture, y + 5 * fracture, z + 11 * fracture);
      }
      flake.computeVertexNormals();
      hull.add('hullDark', stone(flake), shale[(j * 3 + i + 1) % 6]);
    }
    // The ribs can be seen through the gaps at the open end. Interrupted
    // green seams run in the recesses where stone meets machined structure.
    const gap = (g: THREE.BufferGeometry) => radial(g, 0, a + Math.PI / 6);
    hull.add('hullDark', gap(plate([[-310, 0, 53, 16, 19], [-186, 0, 69, 14, 14],
      [151, 0, 61, 13, 16], [302, 0, 48, 7, 8]], 1, 0)), 0x332e2a);
    hull.add('accent', gap(plate([[-312, 0, 73, 6, 6], [-188, 0, 83, 8, 6],
      [196, 0, 74, 5, 5], [290, 0, 54, 2, 3]], 1, 0)), 0x53534c);
    for (let j = 0; j < 5; j++) {
      const z = -186 + j * 80;
      hull.add('windows', gap(new THREE.BoxGeometry(5, 4, 12 + ((i * 13 + j * 17) % 22))
        .rotateX(0.023).translate(0, 89 - 1.85 * j, z)), j % 2 ? 0x4c8f34 : 0x69be53);
    }
  }

  hull.add('hullDark', collar([[40, -447], [57, -336], [46, -213], [47, 91],
    [32, 201], [32, 289], [22, 289]], 16), 0x242627);
  hull.add('accent', collar([[29, 264], [34, 282], [30, 297], [23, 296], [20, 282]], 18), 0x917963);
  hull.add('windows', collar([[23, 282], [21, 294], [9, 299], [1, 300]], 18), 0xff7821);
  hull.add('windows', zCylinder(6, 6, 5, 12).translate(0, 0, 297.5), 0xffdc8a);

  for (const side of sides) for (const z of [-80, 100]) {
    const cup = (g: THREE.BufferGeometry) => g.rotateY(side * Math.PI / 2).translate(side * 94, 4, z);
    hull.add('hullDark', cup(zCylinder(28, 38, 34, 12).translate(0, 0, -12).scale(1.5, 0.89, 1)), 0x2e231d);
    hull.add('accent', cup(collar([[25, 0], [21, 6], [13, 7], [10, 3]], 12)), 0x817563);
    hull.add('windows', cup(zCylinder(12, 12, 5, 12).translate(0, 0, 6)), 0x6eef49);
    for (let j = 0; j < 6; j++) {
      const leaf = new THREE.OctahedronGeometry(1).scale(11, 18, 5).translate(0, 27, 4)
        .rotateZ(j * Math.PI / 3).scale(1.45, 0.87, 1);
      hull.add('accent', cup(leaf), j % 2 ? 0x655444 : 0x827560);
    }
  }

  // The crown is supported on both sides of the drive by an annular frame.
  // Its spoke stations and four green eyes are also used by the close refit.
  hull.add('hullDark', collar([[113, -377], [125, -379], [133, -365], [128, -343],
    [117, -341], [110, -353], [113, -377]], 32), 0x434443);
  for (const z of [-375, -345]) {
    hull.add('accent', collar([[125, z - 4], [137, z - 3], [137, z + 3], [123, z + 4]], 32), 0x919397);
  }
  hull.add('accent', collar([[79, -322], [102, -317], [103, -302], [92, -294]], 24));
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const spoke = (g: THREE.BufferGeometry) => radial(g, 0, a);
    hull.add('hullDark', spoke(new THREE.BoxGeometry(14, 89, 30).translate(0, 85, -360)), 0x292928);
    for (const side of sides) {
      hull.add('accent', spoke(new THREE.BoxGeometry(5, 91, 34).translate(side * 7, 85, -360)));
      hull.add('accent', spoke(new THREE.BoxGeometry(7, 61, 9).rotateX(side * 0.71)
        .translate(side * 4, 95, -360 + side * 22)), 0x989389);
    }
    const height = i % 2 ? 43 : i % 4 ? 68 : 98;
    hull.add('accent', spoke(new THREE.CylinderGeometry(1.2, 8, height, 6)
      .translate(0, 131 + height / 2, -360)), 0x8d8e8c);
    hull.add('accent', spoke(new THREE.BoxGeometry(17, 23, 21).translate(0, 137, -360)), 0x5a5c60);
  }

  // A partly exposed drive stack, with grey rails and visible dark channels.
  hull.add('hullDark', collar([[34, -488], [59, -468], [62, -365], [76, -301]], 16), 0x353638);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, z = -489 + 7 * (i % 5);
    hull.add('accent', radial(plate([[z, 0, 57, 8, 6], [-439, 0, 64, 12, 7],
      [-378, 0, 70, 12, 8], [-291, 0, 78, 13, 6]], 1, 0), 0, a), i % 2 ? 0x666969 : 0x8e908b);
    hull.add('accent', radial(new THREE.BoxGeometry(7, 9, 72).translate(0, 70, -417), 0, a), 0x464849);
  }
  hull.add('accent', collar([[66, -407], [80, -406], [80, -396], [70, -394]], 20));
  hull.drive([0, 0, -500], 47);
  return hull.finish('Collector cruiser', 300, 0x8dffb0);
}

/**
 * Chitin over a flexible joint. The inset is laid on the two actual triangles
 * of each loft panel, so the gullies bend with the sweep of the limb. Only the
 * two outward courses get these details. The solid shape survives reduced LOD.
 */
function carapace(hull: AuxiliaryHull, rows: Section[], side: number, faces: number, tint: number) {
  const shell = plate(rows, side, faces);
  hull.add('hullDark', shell, tint);
  const positions = shell.getAttribute('position');
  const point = (ring: number, j: number) =>
    new THREE.Vector3().fromBufferAttribute(positions, ring * faces + (side > 0 ? j : faces / 2 - j));
  for (let i = 1; i < rows.length - 1; i++) for (let j = 0; j < 2; j++) {
    const a = point(i, j), b = point(i, j + 1), c = point(i + 1, j), d = point(i + 1, j + 1);
    if (Math.min(a.distanceTo(b), c.distanceTo(d)) < 6) continue;
    const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize().multiplyScalar(side);
    const onFace = (u: number, v: number, height: number) => {
      const q = side > 0 ? v : 1 - v;
      const diag = Math.max(0, u + q - 1);
      const p = (side > 0 ? a : b).clone().multiplyScalar(1 - u - q + diag)
        .addScaledVector(side > 0 ? b : a, q - diag)
        .addScaledVector(side > 0 ? c : d, u - diag)
        .addScaledVector(side > 0 ? d : c, diag);
      return p.addScaledVector(normal, height);
    };
    const strip = (colour: number, u: number, length: number, v: number, width: number, bevel: number) => {
      const points: THREE.Vector3[] = [];
      for (const t of [0, 0.12, 0.55, 0.91, 1]) {
        const inset = t === 0 || t === 1 ? width * 0.24 : 0;
        const shift = Math.min(width * 0.3, 0.05);
        points.push(onFace(u + length * t, v + inset, bevel), onFace(u + length * t + shift, v + width - inset, bevel));
      }
      const g = new THREE.BufferGeometry().setFromPoints(points), index: number[] = [];
      for (let k = 0; k < points.length - 2; k += 2) {
        index.push(k, k + 1, k + 2, k + 1, k + 3, k + 2);
      }
      g.setIndex(side > 0 ? index : index.reverse());
      g.computeVertexNormals();
      hull.add('accent', g, colour);
    };
    if (j === 0) {
      strip(0x171b24, 0.04, 0.85, 0.16, 0.55, 1.25);
      strip(i % 2 ? 0x464d5d : 0x383d49, 0.09, 0.72, 0.24, 0.37, 1.96);
      strip(0x767b83, 0.11, 0.65, 0.55, 0.065, 2.24);
      if (i % 2) {
        const p = onFace(0.17, 0.4, 2);
        hull.add('windows', new THREE.OctahedronGeometry(2.8).translate(p.x, p.y, p.z), 0x8eaefc);
      }
    } else {
      strip(0x252733, 0.06, 0.064, 0.04, 0.9, 1.15);
      strip(0x686c77, 0.14, 0.028, 0.10, 0.74, 1.32);
    }
  }
}

/** Recessed rotating joints derived from the materials in the owner's 024
 * sheet. The surrounding casting extends inwards to meet the limb root. */
function joint(hull: AuxiliaryHull, side: number, x: number, y: number, z: number, size: number) {
  const frame = (g: THREE.BufferGeometry) =>
    g.scale(size, size, size).rotateY(side * Math.PI / 2).translate(side * x, y, z);
  hull.add('hullDark', frame(zCylinder(1, 0.92, 1.35, 12).translate(0, 0, -0.66)), 0x15151b);
  hull.add('accent', frame(collar([[1, -0.13], [0.93, 0.09], [0.7, 0.11], [0.64, 0]], 12)), 0x797680);
  hull.add('accent', frame(zCylinder(0.44, 0.56, 0.17, 10).translate(0, 0, 0.06)), 0x896455);
  hull.add('windows', frame(zCylinder(0.13, 0.13, 0.11, 6).translate(0, 0, 0.12)), 0xa5c3ff);
}

/**
 * ME-056. The exterior is an adaptation. Five removable holds hang below a
 * split, rising spine. A smaller articulated head folds over the forward bay.
 */
export function buildReaperTransport(): BuiltShip {
  const hull = new AuxiliaryHull('reaper', 6);

  // A pressure trunk connects all five chambers to the forward cradle.
  hull.add('hullDark', plate([[-498, 0, 0, 49, 35], [-435, 0, 6, 57, 42],
    [-69, 0, 12, 63, 44], [99, 0, 20, 52, 46], [205, 0, 18, 61, 57],
    [345, 0, -6, 62, 38], [413, 0, -32, 44, 26]], 1, 14, 3));
  for (let i = 0; i < 5; i++) {
    const z = -392.5 + 105 * i, w = [74, 81, 87, 93, 86][i];
    hull.add('hull', plate([[z - 47, 0, 0, w - 16, 43, 42], [z - 28, 0, 0, w, 55, 51],
      [z + 27, 0, 0, w, 61, 51], [z + 47, 0, 0, w - 14, 49, 45]], 1, 12, 3.6));
    hull.add('hullDark', plate([[z - 29, 0, -47, 33, 5], [z + 29, 0, -47, 33, 5]], 1, 0));
    hull.add('windows', new THREE.BoxGeometry(49, 3, 47).translate(0, -52, z), 0x99111c);
    for (let j = -1; j <= 1; j++) {
      hull.add('accent', new THREE.BoxGeometry(49, 4, 3).translate(0, -54, z + j * 12), 0x252431);
    }
    for (const s of sides) {
      const base = w - 7;
      hull.add('hullDark', plate([[z - 53, base - 6, 32, 7, 14], [z - 38, base + 4, 17, 13, 38],
        [z - 18, base + 9, 10, 10, 28], [z + 3, base + 7, 9, 7, 11]], s, 8), 0x303039);
      hull.add('accent', plate([[z - 45, base + 10, 39, 4, 5], [z - 28, base + 15, 21, 6, 15],
        [z - 12, base + 17, -5, 3, 6]], s, 6), 0x636675);
      hull.add('windows', new THREE.BoxGeometry(4, 5, 15).translate(s * (w + 1), -2, z + 12), 0xc62b33);
    }
  }

  // Dorsal shell rises aft from the cell roofs into two narrow, swept vanes.
  hull.add('hullDark', plate([[-451, 0, 69, 24, 16], [-332, 0, 76, 53, 38],
    [-175, 0, 76, 83, 59], [3, 0, 89, 97, 56], [141, 0, 73, 82, 52],
    [243, 0, 63, 65, 30], [330, 0, 46, 27, 15]], 1, 14), 0x30333e);
  hull.add('hull', plate([[155, 0, 60, 67, 47, 38], [241, 0, 46, 93, 56, 53],
    [327, 0, 12, 86, 58, 48], [397, 0, -12, 53, 46, 39], [455, 0, -39, 25, 24, 22],
    [500, 0, -55, 3, 4]], 1, 14));
  for (const s of sides) {
    carapace(hull, [[-495, 32, 151, 4, 6], [-393, 45, 125, 19, 20],
      [-272, 52, 97, 32, 42], [-139, 48, 99, 46, 44], [-29, 49, 106, 49, 44],
      [87, 61, 100, 45, 42], [204, 45, 83, 34, 22], [291, 30, 66, 13, 14]], s, 10, 0x464953);
    hull.add('accent', plate([[-491, 32, 154, 3, 3], [-394, 42, 141, 8, 5],
      [-277, 46, 137, 11, 5], [-128, 39, 142, 21, 6], [6, 47, 149, 23, 6],
      [90, 55, 140, 16, 5], [206, 38, 104, 4, 4]], s, 8), 0x666978);
    carapace(hull, [[-123, 88, 65, 4, 6], [-37, 92, 67, 27, 33],
      [77, 90, 65, 42, 51], [159, 86, 50, 47, 49], [246, 79, 31, 35, 33],
      [315, 67, 21, 17, 24]], s, 12, 0x464953);
    hull.add('accent', plate([[-74, 99, 74, 6, 7], [29, 112, 94, 16, 9],
      [89, 115, 99, 18, 12], [163, 112, 82, 16, 10], [267, 87, 53, 8, 8]], s, 8), 0x575e70);
    // Curved elbow and forward loading arm. The contact tips turn back
    // under the beak, leaving the narrow observation slit between them.
    hull.add('hullDark', plate([[156, 83, 32, 20, 25], [210, 106, 8, 38, 43],
      [259, 122, -29, 26, 31], [313, 130, -72, 18, 19]], s), 0x292933);
    joint(hull, s, 143, 11, 203, 30);
    carapace(hull, [[261, 137, -57, 4, 6], [315, 125, -73, 28, 28],
      [370, 104, -89, 27, 31], [421, 73, -102, 18, 21], [466, 37, -96, 11, 10],
      [488, 18, -83, 3, 4]], s, 10, 0x50515b);
    joint(hull, s, 150, -73, 316, 18);
    hull.add('accent', plate([[342, 139, -87, 7, 11], [383, 117, -99, 9, 17],
      [428, 83, -107, 6, 11], [465, 44, -102, 4, 4]], s, 8), 0x333542);
    for (let j = 0; j < 3; j++) {
      hull.add('windows', new THREE.OctahedronGeometry(4).translate(s * (106 - j * 19), -69 - j * 9, 369 + j * 22), 0x89aeee);
    }
    hull.drive([s * 26, -4, -505], 19);
  }
  hull.add('hullDark', plate([[374, 0, -37, 44, 32], [423, 0, -49, 36, 21],
    [464, 0, -54, 21, 15]], 1), 0x131722);
  hull.add('windows', new THREE.SphereGeometry(1, 10, 5).scale(14, 5, 5).translate(0, -59, 465), 0xdd1725);
  return hull.finish('Reaper troop transport (adaptation)', 500, 0xff5a1f);
}

/**
 * ME-057. An adaptation with a vaulted body, paired landing limbs folded
 * around its four corners and a longitudinal aperture beneath the keel.
 */
export function buildReaperProcessor(): BuiltShip {
  const hull = new AuxiliaryHull('reaper', 9);

  // The central shell carries the six physical rib stations used by the
  // close-up panel work. Leave the floor between the two keels unobstructed.
  hull.add('hull', plate([[-464, 0, 3, 94, 74, 76], [-337, 0, 4, 159, 124, 137],
    [-128, 0, 16, 188, 138, 156], [113, 0, 9, 171, 119, 148],
    [241, 0, -3, 132, 84, 101], [345, 0, -20, 75, 48, 56]], 1, 16, 2.6));
  for (let j = 0; j < 6; j++) {
    const z = -300 + j * 100, w = [170, 182, 194, 191, 177, 154][j];
    hull.add('hullDark', plate([[z - 13, 0, 10, w, w * 0.74, 146], [z + 13, 0, 10, w, w * 0.74, 146]],
      1, 16, 2.6));
  }
  hull.add('hullDark', plate([[-339, 0, -114, 74, 44], [-94, 0, -111, 81, 48],
    [149, 0, -103, 75, 56], [233, 0, -77, 49, 39]], 1, 12, 4), 0x16151c);
  for (let j = 0; j < 12; j++) {
    const z = -272 + j * 35;
    hull.add('windows', new THREE.BoxGeometry(87, 5, 29).translate(0, -159, z), j % 3 ? 0x8d0a17 : 0xc91b25);
    hull.add('windows', new THREE.BoxGeometry(7, 3, 28).translate(0, -161, z), 0xff3e27);
  }

  // The long hood crests aft; exposed transverse ridges support its raised end.
  hull.add('hullDark', plate([[-499, 0, 241, 13, 7], [-414, 0, 197, 52, 29],
    [-326, 0, 157, 96, 57], [-208, 0, 138, 111, 65], [-64, 0, 145, 115, 57],
    [103, 0, 116, 89, 54], [259, 0, 71, 75, 37], [338, 0, 17, 38, 30]], 1, 16), 0x343844);
  hull.add('accent', plate([[-497, 0, 244, 8, 5], [-345, 0, 207, 21, 15],
    [-138, 0, 194, 42, 19], [21, 0, 171, 41, 24], [161, 0, 124, 22, 12],
    [292, 0, 82, 4, 4]], 1, 10), 0x525969);
  for (const s of sides) {
    carapace(hull, [[-428, 97, 137, 5, 9], [-348, 105, 123, 42, 48],
      [-236, 112, 112, 69, 63], [-95, 126, 101, 74, 67], [24, 113, 103, 64, 53],
      [134, 92, 93, 55, 46], [262, 78, 60, 24, 30]], s, 12, 0x404450);
    hull.add('accent', plate([[-378, 93, 160, 15, 10], [-301, 115, 167, 24, 12],
      [-132, 151, 155, 25, 10], [-8, 141, 146, 22, 12], [139, 94, 134, 14, 11]], s, 8), 0x5b6070);

    // Independent grasping blades around the small remote sensor head.
    carapace(hull, [[36, 143, 57, 13, 18], [164, 133, 46, 56, 59],
      [241, 116, 8, 58, 68], [334, 99, -31, 38, 48], [413, 70, -66, 27, 29],
      [477, 32, -86, 15, 15], [500, 15, -83, 3, 4]], s, 12, 0x454954);
    hull.add('accent', plate([[153, 142, 85, 32, 18], [221, 147, 57, 21, 24],
      [321, 121, -4, 15, 19], [402, 88, -53, 8, 12], [451, 55, -76, 4, 5]], s, 8), 0x242832);
    hull.add('hullDark', plate([[197, 86, -58, 33, 42], [282, 112, -89, 36, 50],
      [348, 91, -131, 29, 39], [410, 48, -134, 18, 21], [456, 18, -115, 3, 5]], s), 0x323440);

    // Two distinct articulations per flank. Broad shoulders lead to narrow
    // terminal hooks, folded inwards for flight.
    for (const [z, sideShift] of [[-214, 0], [124, 12]]) {
      hull.add('hullDark', plate([[z - 148, 245, -92, 7, 9], [z - 99, 248, -63, 29, 36],
        [z - 43, 221, -19, 37, 53], [z + 40, 183, 16, 49, 66],
        [z + 89, 150, 36, 25, 22]], s), 0x252734);
      carapace(hull, [[z - 125, 253, -57, 10, 12], [z - 79, 240, -21, 32, 56],
        [z - 17, 208, 36, 38, 73], [z + 42, 183, 53, 43, 51],
        [z + 107, 134, 64, 21, 16]], s, 10, 0x434652);
      joint(hull, s, 254, 22, z + 11, 39);
      carapace(hull, [[z - 128, 247, -94, 19, 22], [z - 86, 254, -124, 34, 47],
        [z - 11, 223, -164, 32, 39], [z + 46, 189, -192, 21, 28],
        [z + 116, 143 - sideShift, -216, 4, 6]], s, 10, 0x474b5a);
      joint(hull, s, 284, -87, z - 104, 24);
      hull.add('accent', plate([[z - 94, 283, -128, 8, 21], [z - 61, 277, -147, 12, 27],
        [z - 7, 250, -174, 10, 19], [z + 79, 169, -211, 4, 4]], s, 8), 0x252733);
      for (let j = 0; j < 3; j++) {
        hull.add('windows', new THREE.OctahedronGeometry(5 - j * 0.5)
          .translate(s * (287 - 7 * j), -144 - 10 * j, z - 74 + 13 * j), 0x9ebeff);
      }
    }
    // Recessed lips and twelve overlapping vanes on either edge of the maw.
    hull.add('hullDark', plate([[-343, 71, -96, 11, 12], [-283, 91, -113, 36, 57],
      [-81, 89, -119, 41, 61], [143, 88, -105, 37, 62], [211, 72, -77, 24, 42]], s), 0x343742);
    for (let j = 0; j < 12; j++) {
      const z = -272 + 35 * j;
      hull.add('accent', plate([[z - 21, 73, -151, 17, 10], [z - 7, 55, -165, 19, 9],
        [z + 18, 29, -173, 4, 3]], s, 6), j % 2 ? 0x50535d : 0x41434d);
    }
  }
  hull.add('hullDark', plate([[217, 0, -16, 62, 74], [314, 0, -38, 72, 62],
    [377, 0, -64, 55, 46], [410, 0, -76, 19, 20]], 1, 12), 0x12131a);
  hull.add('windows', new THREE.SphereGeometry(1, 12, 6).scale(29, 9, 13)
    .translate(0, -79, 401), 0xe61929);
  hull.add('hullDark', plate([[-486, 0, -2, 80, 59], [-449, 0, 1, 103, 89],
    [-343, 0, 9, 156, 130]], 1, 14), 0x2b2e39);
  hull.drive([0, 30, -500], 30);
  for (const s of sides) hull.drive([s * 45, -35, -500], 28);
  return hull.finish('Reaper processor ship (adaptation)', 500, 0xff5a1f);
}
