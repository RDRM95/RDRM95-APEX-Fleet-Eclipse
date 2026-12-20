import * as THREE from 'three';
import { taperedBox, zCylinder } from '../geometry';
import { AuxiliaryHull, collar, plate, radial } from './auxiliaryHull';
import type { BuiltShip } from './types';

/**
 * Atlas ME-054: the flying configuration. The inner instrument is a single
 * sphere, wrapped in removable armour, two stiffening hoops and three vanes.
 * Keep the simulator's 16 m scale and optical stations from refit/reaper.
 */
export function buildReaperOculus(): BuiltShip {
  // Original drawing runs from -89.5 at the stern to 81.33 at the lens.
  const hull = new AuxiliaryHull('reaper', 0.16, 170.83, false);
  hull.add('hullDark', collar([[12, -84], [37, -73], [58, -51], [65, 14], [57, 35], [44, 48], [28, 56]], 16), 0x181a22);

  // A segmented shell. Each petal overlaps the dark inner sphere, with a
  // machined gutter carrying the axial fittings on the outside of each rib.
  for (let i = 0; i < 8; i++) {
    const a = i * Math.PI / 4;
    const rib = (g: THREE.BufferGeometry) => radial(g, 0, a);
    hull.add('hull', rib(plate([[-79, 0, 28, 11, 5], [-62, 0, 48, 19, 11],
      [-32, 0, 61, 25, 15], [0, 0, 64, 26, 13], [28, 0, 61, 24, 10],
      [48, 0, 55, 16, 5]], 1, 8, 3.6)), i % 2 ? 0x454b5a : 0x343943);
    hull.add('hullDark', rib(taperedBox(11, 4, 39, 0.68, 1, { shearY: -0.36 }).translate(0, 67.5, 26)));
    hull.add('accent', rib(taperedBox(25, 7, 33, 0.85, 0.56, { shearY: 0.55 }).translate(0, 67, -46)), 0x5e6471);
  }
  for (const [z, r, tilt] of [[-26, 77, 0.10], [2, 78, -0.14]]) {
    hull.add('hullDark', collar([[r - 8, z - 3], [r + 2, z - 2], [r + 2, z + 2], [r - 7, z + 4]], 24)
      .rotateX(tilt), 0x232835);
    hull.add('accent', collar([[r + 2.3, z - 1], [r + 2.3, z + 1]], 24).rotateX(tilt), 0x818794);
  }

  // The three long straight armour rails pass between the three lens cups.
  for (let i = 0; i < 3; i++) {
    const a = i * Math.PI * 2 / 3;
    const vane = (part: THREE.BufferGeometry) => radial(part, 0, a + Math.PI);
    hull.add('hull', vane(plate([[-66, 0, 62, 3, 4], [-44, 0, 72, 7, 9],
      [30, 0, 74, 9, 9], [62, 0, 66, 4, 7]], 1, 0)), 0x55596a);
    hull.add('hullDark', vane(plate([[-47, 0, 79, 2, 2], [26, 0, 82, 4, 2],
      [57, 0, 74, 1, 1]], 1, 6)));
    hull.add('windows', vane(new THREE.BoxGeometry(2, 1.1, 12).translate(0, 83.5, 18)), 0x839bff);

    // Optical centres match the three specular points in the close refit.
    const cup = (part: THREE.BufferGeometry) => radial(part, 44, a);
    hull.add('hullDark', cup(zCylinder(10.4, 12.5, 16, 10, true).translate(0, 0, 42)));
    hull.add('accent', cup(collar([[10.4, 48], [9.5, 53], [6, 54], [5.4, 50]], 10)), 0x9399a3);
    hull.add('windows', cup(collar([[5.3, 50], [4.4, 52], [1, 52.35]], 8)), 0xdb1b27);
    hull.add('windows', cup(new THREE.CircleGeometry(1.08, 8).translate(0, 0, 52.35)), 0xff5740);
  }

  // Rolled titanium baffle, lock ring and concentric iris. Keep a dark
  // annulus inside the lit aperture so it resolves even in the halo pass.
  hull.add('hull', collar([[34, 41], [34, 59], [31.5, 69.6], [26, 70], [24, 65]], 24), 0x666b75);
  for (let i = 0; i < 12; i++) {
    const arc = collar([[25.4, 71.8], [24.7, 73.4], [22.2, 74.5]], 2, 0.34);
    hull.add('accent', arc.rotateZ(i * Math.PI / 6), i % 3 ? 0x59606c : 0x976450);
  }
  hull.add('hullDark', collar([[25, 64], [25, 72], [22, 74], [19, 71]], 24));
  hull.add('windows', collar([[22, 68], [20, 74], [14.5, 77], [13.4, 76]], 24), 0xbe0719);
  hull.add('hullDark', collar([[14, 73], [13, 77], [9, 78], [8, 76]], 20), 0x3f0d13);
  hull.add('windows', collar([[8.6, 76], [8, 79], [4, 80.5], [0.1, 81.33]], 16), 0xff2d1f);
  hull.add('windows', new THREE.CircleGeometry(1.5, 8).translate(0, 0, 81.33), 0xffbb83);
  hull.drive([0, 0, -85], 16);
  hull.add('hullDark', new THREE.CircleGeometry(7, 10).rotateX(Math.PI).translate(0, 0, -85.1), 0x23232c);
  hull.add('windows', new THREE.CircleGeometry(3.6, 10).rotateX(Math.PI).translate(0, 0, -85.25), 0xe52a21);
  hull.add('hullDark', collar([[20, -77], [23, -89.5], [26, -88], [35, -72]], 16));
  return hull.finish('Oculus — Reaper cybernetic interceptor', 81, 0xff3038);
}
