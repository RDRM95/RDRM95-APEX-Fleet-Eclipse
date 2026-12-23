import * as THREE from 'three';
import { at, zCylinder } from '../geometry';
import { assemble, newParts, type Parts } from './alliance';
import { buildFighter, cornerSolid, finPanel, mirrorX, spindle, wingPanel, type FighterSpec } from './fighterKit';
import { turret } from './humanLine';
import { loft, type LoftStation } from './loft';
import type { BuiltShip } from './types';

/**
 * Turian Hierarchy hull family. The cruiser is the hull of the owner's reference; the dreadnought and the
 * Imperator are that design scaled up. The frigate and fighter are the project's own blades in the same
 * markings: steel-grey plating, red wing flashes, cyan lights. Original procedural models.
 */

const GLOW = 0x9fe0ff;

/**
 * What a turian hull of the line carries beyond the cruiser's own. The dreadnought and the Imperator are the
 * cruiser's design scaled up, as the owner asked, each with its own fittings.
 */
interface TurianFit {
  /** The smallest things' size against the cruiser's: a larger hull is drawn in a finer grain. */
  grain?: number;
  /** The hull beam's breadth and depth against the cruiser's. */
  girth?: number;
  /** Pairs of lesser wings above the great pair. */
  lesser?: 1 | 2;
  /** A dorsal fin on the centre line, and how deep the keel fin hangs (shares of the length). */
  dorsal?: number;
  ventral?: number;
  /** The bow rails drawn as siege rails: heavier, with lit collars at their tips. */
  siege?: boolean;
  /** Casemates a side along the hull beam. */
  casemates?: number;
  /** Twin-barrelled turrets on the hull's back, at these stations. */
  turrets?: readonly number[];
  /** Drives beyond the cruiser's two tubes: a third below that counts, and a middle pair. */
  drives?: 3 | 5;
  /** A flight deck either side of the hull beam, with this many lit bays along its outboard face. */
  bays?: number;
  name?: string;
}

/**
 * The turian line. The cruiser was rebuilt on 4 Dec 2026 from the owner's reference atlas, which holds one picture
 * of it (a licensed replica seen from above the port bow; `docs/apex/REFERENCE_ATLAS_2026-12-04.md`). A long narrow
 * beam of a hull whose forward half is two rails, one above the other, the lower the longer and hooked at its tip,
 * with the gun between them; dark bands along its flanks; and at the after end a cluster of blades: two great wings
 * swept back and hanging low, flashed in red; a lesser pair above them, raised; two canted fins; and the drives in
 * tubes between. The underside, the stern and the widths in plan are reconstruction: the picture shows none of them.
 */
function turianLine(L: number, fit: TurianFit = {}): BuiltShip {
  const parts = newParts();
  const g = fit.grain ?? 1, k = fit.girth ?? 1, siege = fit.siege ? 1.5 : 1;
  const add = (layer: keyof Parts, ...gs: THREE.BufferGeometry[]): void => { for (const geometry of gs) parts[layer].push(geometry.scale(L, L, L)); };
  const slab = (stations: LoftStation[], chamfer = 0.3): THREE.BufferGeometry => loft(stations, { section: 'chamfer', chamfer });
  const both = (layer: keyof Parts, geometry: THREE.BufferGeometry): void => add(layer, mirrorX(geometry), geometry);
  // A swept box section with independent offsets and thickness at each end.
  // Used for the hooked cheeks and the overlapping mantles on the rear hull.
  type Section = [z: number, x: number, y: number, halfWidth: number, halfDepth: number];
  function vane([a, x, y, w, h]: Section, [b, X, Y, W, H]: Section) {
    return cornerSolid([
      [x - w, y - h, a], [X - W, Y - H, b], [x - w, y + h, a], [X - W, Y + H, b],
      [x + w, y - h, a], [X + W, Y - H, b], [x + w, y + h, a], [X + W, Y + H, b],
    ]);
  }
  // Carry the flat sides all the way to the last window and the end of the
  // inset flank band. Previously both overhung the taper on the forward end.
  add('hull', slab([
    { z: -0.4, w: 0.026 * k, top: 0.024 * k, bottom: 0.026 * k }, { z: -0.3, w: 0.036 * k, top: 0.034 * k, bottom: 0.034 * k }, { z: 0.1, w: 0.036 * k, top: 0.03 * k, bottom: 0.032 * k },
    { z: 0.19, w: 0.024 * k, top: 0.02 * k, bottom: 0.026 * k, y: -0.002 },
  ]));
  const back = 0.034 * k;
  add('hull', slab([{ z: -0.14, w: 0.016 * k, top: 0.008, bottom: 0.004, y: back }, { z: -0.1, w: 0.022 * k, top: 0.02, bottom: 0.004, y: back }, { z: 0.06, w: 0.022 * k, top: 0.018, bottom: 0.004, y: back }, { z: 0.11, w: 0.014 * k, top: 0.004, bottom: 0.004, y: back - 0.002 }]));
  add('windows', at(new THREE.BoxGeometry(0.03 * k, 0.004 * g, 0.003).rotateX(-0.3), 0, back + 0.01, 0.088));
  // The two rails of the bow, the lower the longer, and the gun between them.
  add('hull', slab([{ z: 0.12, w: 0.02 * k, top: 0.012 * siege, bottom: 0.01, y: 0.014 * k }, { z: 0.36, w: 0.012 * siege, top: 0.008 * siege, bottom: 0.007, y: 0.012 * k }, { z: 0.415, w: 0.004 * siege, top: 0.003 * siege, bottom: 0.004, y: 0.01 * k }]));
  add('hull', slab([{ z: 0.1, w: 0.022 * k, top: 0.012, bottom: 0.016 * siege, y: -0.016 * k }, { z: 0.44, w: 0.012 * siege, top: 0.008, bottom: 0.01 * siege, y: -0.018 * k }, { z: 0.485, w: 0.008 * siege, top: 0.006, bottom: 0.014, y: -0.02 * k }, { z: 0.5, w: 0.003, top: 0.003, bottom: 0.008, y: -0.024 * k }]));
  add('hullDark', at(zCylinder(0.006 * siege, 0.008 * siege, 0.3, 8), 0, -0.002, 0.32));
  // The lower rail ends in a fork of recurved beaks with a dark, open
  // channel between them, as seen on the port side of MEIMG-079.
  const hook = Math.min(1.27, k * Math.sqrt(siege));
  const elbow: Section = [.456, .013 * hook, -.015 * k, .006 * hook, .012 * k];
  both('hull', vane([.328, .014 * hook, -.013 * k, .003 * hook, .006], elbow));
  both('hull', vane(elbow, [.497, .015 * hook, -.023 * k, .0045 * hook, .009 * k]));
  both('hullDark', vane([.403, .017 * hook, -.014 * k, .0015 * hook, .0025], [.469, .0184 * hook, -.008 * k, .0015 * hook, .0025]));
  if (fit.siege) {
    add('accent', at(zCylinder(0.0075 * siege, 0.0075 * siege, 0.006, 8), 0, -0.002, 0.468));
    for (const [y, z] of [[0.012 * k, 0.4], [-0.018 * k, 0.47]] as const) add('accent', slab([{ z: z - 0.004, w: 0.0105 * siege, top: 0.0075 * siege, bottom: 0.0085 * siege, y }, { z: z + 0.004, w: 0.0095 * siege, top: 0.007 * siege, bottom: 0.008 * siege, y }], 0.3));
  }
  const muzzle = new THREE.Vector3(0, -0.002 * L, 0.47 * L);
  const flank = 0.0362 * k;
  for (const side of [-1, 1]) {
    // Dark bands along the beam and the upper rail, and a row of ports between.
    add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.009, 0.4), side * flank, 0.012 * k, -0.1));
    add('hullDark', at(new THREE.BoxGeometry(0.0016, 0.005, 0.2).rotateY(side * -0.034 * k), side * (0.0166 * k * (fit.siege ? 1.2 : 1)), 0.014 * k, 0.25));
    // Flush panes on the planar flanks. The old six-sided lamps consumed
    // upwards of 1,400 triangles and the forward ones hung off the hull.
    const ports = Math.round(12 / g);
    const panes: number[] = [];
    for (const y of g < 1 ? [-.006 * k, -.019 * k] : [-.006 * k]) {
      const x = side * (.036 * k + .00025), h = .0021 * g;
      for (let i = 0; i < ports; i++) {
        const z = -.28 + i * .37 / (ports - 1), d = side * .00375 * g;
        panes.push(x,y-h,z-d, x,y+h,z-d, x,y+h,z+d, x,y-h,z-d, x,y+h,z+d, x,y-h,z+d);
      }
    }
    const glazing = new THREE.BufferGeometry();
    glazing.setAttribute('position', new THREE.Float32BufferAttribute(panes, 3));
    add('windows', glazing);
    // Casemates along the beam's shoulder: a housing and a stub barrel pointing outboard.
    for (let i = 0; i < (fit.casemates ?? 0); i++) {
      const z = -0.28 + 0.32 * i / Math.max(1, (fit.casemates ?? 1) - 1);
      add('hullDark', at(new THREE.BoxGeometry(0.01 * Math.sqrt(g), 0.008 * Math.sqrt(g), 0.02 * Math.sqrt(g)), side * (flank - 0.002), 0.026 * k, z));
      add('hullDark', at(new THREE.CylinderGeometry(0.0012, 0.0012, 0.012, 6).rotateZ(Math.PI / 2), side * (flank + 0.006), 0.027 * k, z));
    }
  }
  // Flight decks: a long flat pod either side of the beam, a dark landing strip on its back, lit bays along its
  // outboard face and a lit mouth at its forward end.
  if (fit.bays) for (const side of [-1, 1]) {
    const x = side * (flank + 0.03), y = -0.004 * k;
    add('hull', slab([{ z: -0.3, w: 0.024, top: 0.008, bottom: 0.011, x, y }, { z: -0.24, w: 0.03, top: 0.011, bottom: 0.014, x, y }, { z: 0.1, w: 0.03, top: 0.011, bottom: 0.014, x, y }, { z: 0.17, w: 0.02, top: 0.007, bottom: 0.009, x, y }], 0.25));
    add('hullDark', at(new THREE.BoxGeometry(0.03, 0.0016, 0.3), x, y + 0.0115, -0.07));
    add('accent', at(new THREE.BoxGeometry(0.003, 0.0018, 0.3), x, y + 0.0118, -0.07));
    add('windows', at(new THREE.BoxGeometry(0.03, 0.012, 0.002), x, y - 0.002, 0.1705));
    for (let i = 0; i < fit.bays; i++) add('windows', at(new THREE.BoxGeometry(0.002, 0.009, 0.034 * Math.min(1, 4 / fit.bays)), x + side * 0.0305, y - 0.002, -0.22 + 0.3 * i / Math.max(1, fit.bays - 1)));
  }
  // The great wings: swept back from amidships, hanging low, each with its red flash; and their dark roots.
  const root = 0.032 * k;
  both('hull', at(wingPanel(0.2, 0.3, 0.07, 0.3, 0.014, -0.075), root, -0.008, 0.0));
  // The replica's red flash is a narrow stripe with a triangular root.
  // Both faces follow the main wing's sweep and anhedral. Leave the pale
  // trailing edge and the black stepped inset exposed beyond the flash.
  type WingCut = [span: number, leading: number, trailing: number];
  const feather = (a: WingCut, b: WingCut, height: number) => {
    // Local z becomes span and local x points aft after rotation.
    const station = ([u, lead, trail]: WingCut): Section =>
      [root + .072 + .12 * u, .148 + .18 * u + (lead + trail) / 2, -.035 - .045 * u,
        (trail - lead) / 2, height * (1 - .55 * u)];
    return vane(station(a), station(b)).rotateY(Math.PI / 2);
  };
  const shoulder: WingCut = [.33, 0, .044];
  both('accent', feather([0, 0, .15], shoulder, .00875));
  both('accent', feather(shoulder, [1, .005, .029], .00875));
  both('hullDark', feather([.33, .042, .054], [.57, .036, .045], .0081));
  both('hullDark', feather([.57, .036, .082], [.986, .028, .036], .0081));
  both('hull', feather([.615, .05, .074], [.927, .038, .043], .0086));
  both('hullDark', at(wingPanel(0.05, 0.3, 0.26, 0.075, 0.018, -0.019), root - 0.002, -0.008, 0.012));
  // The replica in ME-025 shows stepped plates over the side channel and
  // a flight of folded feathers above the red field. Keep the channel
  // exposed along the bow and the ends of the two drive tubes uncovered.
  both(
    'hull',
    slab([
      { z: 0.375, x: 0.012 * k, w: 0.004, top: 0.007, y: -0.014 * k },
      { z: 0.155, x: 0.022 * k, w: 0.007, top: 0.012, y: -0.013 * k },
      { z: 0.079, x: 0.034 * k, w: 0.005, top: 0.009, y: -0.01 * k },
      { z: 0.045, x: 0.034 * k, w: 0.003, top: 0.004, y: -0.008 * k },
    ]),
  );
  // The hinge faces and the inner tips of the folded wings. Carry the
  // layered armour back over the drive shoulders as a pair of spurs.
  both('hull', vane([-.245, .083 * k, .028 * k, .02, .007], [-.027, .029 * k, .017 * k, .014, .013]));
  both('hullDark', vane([-.224, .082 * k, .027 * k + .007, .006, .002], [-.079, .046 * k, .0196 * k + .0115, .003, .002]));
  both('hull', vane([-.47, .056 * k, .041 * k, .004, .005], [-.243, .035 * k, .034 * k, .016 * k, .011]));
  both('hullDark', vane([-.444, .054 * k, .0402 * k + .0055, .003, .002], [-.273, .038 * k, .035 * k + .01, .004, .002]));
  both('hull', at(wingPanel(0.096, 0.165, 0.053, 0.126, 0.013, 0.019), root + 0.021, 0.015 * k, -0.174));
  both('hullDark', at(wingPanel(.083, .041, .013, .109, .014, .0164), root + .021, .016 * k, -.222));
  both('hull', at(wingPanel(0.085, 0.128, 0.02, 0.14, 0.017, 0.003), root - 0.001, 0.006 * k, -0.267));
  // Faceted top shrouds over each nacelle taper away just ahead of its lip.
  both('hull', at(wingPanel(0.034 * k, 0.162, 0.101, 0.049, 0.019, -0.003), 0.025 * k, 0.034 * k, -0.286));
  // The lesser wings above them, raised, and the canted fins.
  both('hull', at(wingPanel(0.13, 0.2, 0.05, 0.2, 0.01, 0.04), root - 0.002, 0.022 * k, -0.12));
  both('hullDark', at(wingPanel(.061, .035, .01, .094, .01, .0188), root + .06, .022 * k + .019, -.253));
  if (fit.lesser === 2) {
    both('hull', at(wingPanel(0.1, 0.15, 0.04, 0.15, 0.009, 0.055), root - 0.006, 0.03 * k, -0.24));
    // The badge is cut into the raised fin. Stop it short of the receding
    // trailing edge even at the very narrow end of the blade.
    both('hullDark', at(wingPanel(.073, .082, .033, .1095, .011, .04015), root + .014, .03 * k + .011, -.281));
    both('accent', at(wingPanel(.045, .044, .014, .0675, .0115, .02475), root + .039, .03 * k + .02475, -.325));
  }
  both('hull', at(finPanel(0.085, 0.17, 0.05, 0.13, 0.008, 0.55), 0.018 * k, 0.03 * k, -0.2));
  if (fit.bays) {
    // A broad, stepped wing root and twin outboard bay roofs frame the
    // recessed flight strips without crossing the launch trajectory.
    both('hull', at(wingPanel(0.064, 0.316, 0.11, 0.16, 0.026, 0.006), flank, -0.031, 0.089));
    both('hull', at(wingPanel(0.034, 0.271, 0.122, 0.105, 0.017, 0.013), flank + 0.057, 0.002, 0.038));
    // The inboard coaming terminates at the deck edge, leaving both
    // approach lanes clear. Each slanted rib lines up with a lit bay.
    for (let i = 0; i < fit.bays; i++) {
      const z = -.22 + .3 * i / Math.max(1, fit.bays - 1);
      both('hull', at(wingPanel(.02, .031, .016, .012, .008, -.014), flank - .005, .02, z + .016));
      both('windows', at(wingPanel(.005, .011, .008, .002, .002, 0), flank + .018, .0066, z));
    }
  } else if (fit.lesser === 2) {
    // The heavy hull has a pair of armoured shoulders and a lower raked
    // wing layer. On Imperator each shoulder continues into a long fin.
    both(
      'hull',
      slab([
        { z: 0.188, x: 0.02 * k, w: 0.008, top: 0.011, y: -0.01 },
        { z: 0.093, x: 0.038 * k, w: 0.018, top: 0.019, y: -0.007 },
        { z: -0.017, x: 0.058 * k, w: 0.028, top: 0.025, y: -0.006 },
        { z: -0.163, x: 0.065 * k, w: 0.021, top: 0.021, y: -0.008 },
        { z: -0.248, x: 0.049 * k, w: 0.016, top: 0.016, y: -0.009 },
      ]),
    );
    both('hullDark', at(wingPanel(0.075, 0.12, 0.067, 0.069, 0.013, -0.01), flank, -0.006, 0.026));
    both('hull', at(wingPanel(0.147, 0.23, 0.034, 0.232, 0.011, -0.026), root, -0.023, -0.115));
    if (fit.siege) {
      both('hull', at(finPanel(0.086, 0.24, 0.037, 0.189, 0.012, 0.61), 0.072, 0.005, -0.04));
      both('accent', at(finPanel(0.032, 0.085, 0.012, 0.071, 0.013, 0.61), 0.1, 0.043, -0.167));
    }
  }
  // A keel fin; on the heavier ships a dorsal fin on the centre line, lit along its top.
  const keel = fit.ventral ?? 0.05;
  add('hullDark', at(finPanel(keel, 0.2 + keel, 0.06 + keel * 0.3, 0.1 + keel * 0.6, 0.008, 0, true), 0, -0.03 * k, -0.08));
  if (fit.dorsal) {
    // Interrupted armour along the keel. The exposed edge echoes the swept
    // markings above, with a shorter return below the small carrier fin.
    const rake = .1 + keel * .6;
    add('hull', at(finPanel(.65 * keel, .133, .035, .65 * rake, .0105, 0, true),
      0, -.03 * k - .14 * keel, -.103 - .14 * rake));
    add('hullDark', at(finPanel(.47 * keel, .038, .01, .47 * rake, .0115, 0, true),
      0, -.03 * k - .19 * keel, -.125 - .19 * rake));
    add('hullDark', at(finPanel(fit.dorsal, 0.2 + fit.dorsal, 0.05 + fit.dorsal * 0.3, 0.08 + fit.dorsal * 0.8, 0.009), 0, back + 0.004, -0.06));
    // Split the dark silhouette with a pale inner plate and inset stripe.
    const height = fit.dorsal,
      sweep = 0.08 + height * 0.8;
    const edge = -0.06 - sweep * 0.12 - 0.016;
    add(
      'hull',
      at(
        finPanel(height * 0.73, 0.122 + height * 0.47, 0.042 + height * 0.15, sweep * 0.73, 0.013),
        0,
        back + 0.004 + height * 0.12,
        edge,
      ),
    );
    add(
      'accent',
      at(finPanel(height * 0.7, 0.018, 0.008, sweep * 0.7, 0.014), 0, back + 0.004 + height * 0.14, edge - 0.013),
    );
    if (fit.siege) {
      // The Imperator's high command sail has a nested armoured socket and
      // three stepped radiator leaves with the ribs left visible between.
      const foot = back + .004;
      add('hull', at(finPanel(height * .78, .085, .022, sweep * .39, .0105), 0, foot, -.312));
      for (let i = 0; i < 3; ++i) {
        const y = .13 + .21 * i;
        add('hullDark', at(finPanel(height * .169, .102 - .016 * i, .078 - .016 * i, .017, .013),
          0, foot + height * y, -.142 - y * sweep));
        add('hull', at(finPanel(height * .119, .091 - .016 * i, .073 - .016 * i, .012, .014),
          0, foot + height * (y + .02), -.154 - y * sweep));
      }
    }
    add('windows', at(new THREE.BoxGeometry(0.004, 0.003, 0.04 + fit.dorsal * 0.25), 0, back + 0.004 + fit.dorsal, -0.06 - (0.08 + fit.dorsal * 0.8) - (0.05 + fit.dorsal * 0.3) / 2));
  }
  for (const z of fit.turrets ?? []) {
    // Seat the rings in the actual slopes of the command roof and upper
    // beak. Using the slope's highest endpoint left a gap underneath.
    const roof = z > .11
      ? .014 * k + .012 * siege - (.002 * k + .004 * siege) * ((z - .12) / .24)
      : back + .02 - .002 * ((z + .1) / .16);
    turret({ add }, 0, roof - .0006, z, .012);
  }
  // The drives: two tubes above the after hull with pale tips, a third below, and the exhausts in them.
  const nodes: THREE.Vector3[] = [];
  const tube = (x: number, y: number, r: number, from: number, node: boolean): void => {
    add('hullDark', at(zCylinder(r, r * 1.18, from + 0.49, 10), x, y, (from - 0.49) / 2));
    add('hull', at(zCylinder(r * 1.23, r * 1.17, 0.02, 10), x, y, -0.46));
    add('engine', at(zCylinder(r * 0.88, r * 0.76, 0.006, 10), x, y, -0.492));
    if (node) nodes.push(new THREE.Vector3(x * L, y * L, -0.495 * L));
  };
  for (const side of [1, -1]) tube(side * 0.046 * k, 0.016 * k, 0.017 * k, -0.29, true);
  if (fit.drives === 5) {
    // Structural yoke for the two outboard drives. The swept outer shroud
    // grows out of a rib underneath the carrier's full-width landing deck.
    both('hullDark', vane([-.393, .061 * k, -.012 * k, .018 * k, .01 * k], [-.218, .035 * k, -.008 * k, .017 * k, .014 * k]));
    both('hull', vane([-.434, .07 * k, -.001 * k, .006 * k, .004 * k], [-.25, .065 * k, .002 * k, .017 * k, .011 * k]));
    both('hull', vane([-.416, .068 * k, -.022 * k, .006 * k, .004 * k], [-.223, .03 * k, -.018 * k, .016 * k, .011 * k]));
    for (const side of [1, -1]) tube(side * .07 * k, -.012 * k, .012 * k, -.34, true);
  }
  if (fit.drives) tube(0, -0.024 * k, 0.016 * k, -0.34, true);
  else {
    add('hullDark', at(zCylinder(0.014, 0.017, 0.12, 10), 0, -0.022, -0.4));
    add('engine', at(zCylinder(0.012, 0.01, 0.006, 10), 0, -0.022, -0.462));
  }
  const built = assemble(parts, 'turian_cruiser', nodes, L, muzzle, GLOW);
  if (fit.name) built.group.name = fit.name;
  return built;
}

/**
 * Praetor-class assault carrier, 1,300 m (AU): the turian line's hull made broad, with a flight deck either side
 * of its beam (a landing strip on each, five lit bays along each, a lit mouth forward), casemates and turrets as a
 * ship of the line carries, and five drives. In canon only humanity builds carriers; this is the Hierarchy's.
 */
export const buildTurianPraetor = (): BuiltShip => turianLine(13, {
  grain: 0.55, girth: 1.5, lesser: 1, dorsal: 0.045, ventral: 0.06, casemates: 5, turrets: [0.03, -0.05], drives: 5, bays: 5,
  name: 'Praetor-class assault carrier - Turian Hierarchy / APEX',
});

/** Turian cruiser, about 560 m: the hull of the owner's reference. */
export const buildTurianCruiser = (): BuiltShip => turianLine(5.6);

/**
 * Turian dreadnought, about 950 m: the cruiser's design scaled up and thickened. A second pair of lesser wings, a
 * dorsal fin on the centre line, a deeper keel fin, four casemates a side and three drives.
 */
export const buildTurianDreadnought = (): BuiltShip => turianLine(9.5, { grain: 0.6, girth: 1.18, lesser: 2, dorsal: 0.07, ventral: 0.075, casemates: 4, drives: 3 });

/**
 * Imperator-class siege hyper-dreadnought (AU), 4,400 m: the same design at eight times the cruiser's length. Its
 * two bow rails are siege rails, heavier and collared in light; a dorsal fin seven hundred metres high and a keel
 * fin to match; two turrets ahead of the fin; ten casemates a side; five drives.
 */
export const buildTurianImperator = (): BuiltShip => turianLine(44, {
  grain: 0.4, girth: 1.12, lesser: 2, dorsal: 0.16, ventral: 0.12, siege: true, casemates: 10, turrets: [0.03, 0.17], drives: 5,
  name: 'Imperator-class siege hyper-dreadnought - Turian Hierarchy / APEX',
});

/**
 * Turian frigate: a 160 m blade. A tall, narrow faceted hull drawn to a split pincer bow around the spinal gun;
 * broad wings swept hard back and angled down; a tall fin above and a shorter one below; two drives. Original
 * procedural geometry in the turian language of this file. It replaces a model of a handful of boxes whose wings
 * were two flat plates. Length, muzzle and engine nodes are those of the model it replaces.
 */
export function buildTurianFrigate(): BuiltShip {
  const L = 1.6;
  const parts = newParts();
  // Hull: six-sided, a quarter taller than wide, fullest abaft the middle.
  parts.hull.push(spindle([{ z: -0.74, r: 0 }, { z: -0.74, r: 0.09 }, { z: -0.5, r: 0.13 }, { z: -0.1, r: 0.13 }, { z: 0.3, r: 0.085 }, { z: 0.56, r: 0.05 }, { z: 0.62, r: 0 }], 6, 1.25));
  // Pincer bow: two blades either side of the gun, out to the muzzle.
  const blade = cornerSolid([
    [0.036, -0.07, 0.28], [0.05, -0.014, 0.8], [0.036, 0.07, 0.28], [0.05, 0.014, 0.8],
    [0.078, -0.07, 0.28], [0.064, -0.014, 0.8], [0.078, 0.07, 0.28], [0.064, 0.014, 0.8],
  ]);
  parts.hull.push(blade, mirrorX(blade));
  parts.hullDark.push(at(zCylinder(0.014, 0.02, 0.42, 6), 0, 0, 0.56));
  // Wings: swept hard back from the shoulder and angled down, with a stripe a third of the way out.
  const wing = at(wingPanel(0.62, 0.62, 0.12, 0.5, 0.036, -0.17), 0.09, -0.02, 0.14);
  parts.hull.push(wing, mirrorX(wing));
  const stripe = at(wingPanel(0.07, 0.4, 0.34, 0.056, 0.042, -0.019), 0.3, -0.077, -0.03);
  parts.accent.push(stripe, mirrorX(stripe));
  // Two articulated-looking outer sections and a lamp embedded in the
  // swept tip follow the anhedral of the original frigate wing. The red
  // flash stays exposed between the wing root and the outboard spar.
  const panels: [THREE.BufferGeometry[], number, number, number, number, number][] = [
    [parts.hullDark, 0.49, 0.31, 0.04, 0.104, 0.032],
    [parts.hull, 0.51, 0.265, 0.069, 0.069, 0.037],
    [parts.hullDark, 0.713, 0.22, 0.025, 0.087, 0.028],
    [parts.accent, 0.73, 0.18, 0.048, 0.049, 0.033],
    [parts.windows, 0.877, 0.079, 0.068, 0.032, 0.036],
  ];
  for (const [surface, u, span, offset, chord, thickness] of panels) {
    const inset = at(wingPanel(0.62 * span, chord, chord * 0.52, 0.5 * span, thickness, -0.17 * span),
      0.09 + u * 0.62, -0.02 - 0.17 * u, 0.14 - 0.5 * u - offset);
    surface.push(inset, mirrorX(inset));
  }
  // Dark wing roots, where the drives sit.
  for (const side of [-1, 1]) {
    parts.hullDark.push(at(zCylinder(0.05, 0.062, 0.34, 8), side * 0.09, -0.02, -0.63));
    parts.engine.push(at(zCylinder(0.042, 0.034, 0.012, 8), side * 0.09, -0.02, -0.795));
    // A short row of lit ports along the hull above the wing.
    for (let i = 0; i < 5; i++) parts.windows.push(at(new THREE.BoxGeometry(0.006, 0.012, 0.024), side * 0.116, 0.07, -0.36 + i * 0.09));
  }
  // Fins: a tall swept blade above, a shorter one below.
  parts.hullDark.push(at(finPanel(0.3, 0.52, 0.12, 0.36, 0.032), 0, 0.14, -0.04));
  parts.hullDark.push(at(finPanel(0.16, 0.32, 0.08, 0.2, 0.03, 0, true), 0, -0.14, -0.2));
  // Spine stripe and bridge windows.
  parts.accent.push(at(new THREE.BoxGeometry(0.022, 0.008, 0.3), 0, 0.136, 0.18));
  parts.windows.push(at(new THREE.BoxGeometry(0.05, 0.01, 0.012), 0, 0.1, 0.36));
  // In the line's markings: the wing stripe is the red flash of the cruiser the owner's reference shows.
  return assemble(parts, 'turian_cruiser', [new THREE.Vector3(0.09, -0.02, -L * 0.5), new THREE.Vector3(-0.09, -0.02, -L * 0.5)], L, new THREE.Vector3(0, 0, L * 0.5), GLOW);
}

/** Turian interceptor: a blade. Drooping, sharply swept wings and a tall fin above and below one drive. */
export const TURIAN_FIGHTER: FighterSpec = {
  faction: 'turian', length: 0.34, glowColor: GLOW,
  body: { width: 0.12, height: 0.1, sides: 6 },
  wing: { span: 0.36, root: 0.3, tip: 0.05, sweep: 0.3, z: 0, rise: -0.1 },
  engines: { count: 1, x: 0, radius: 0.055, length: 0.2 },
  fins: { count: 1, height: 0.16, root: 0.2, tip: 0.05, sweep: 0.14, x: 0, z: -0.18, ventral: true },
  guns: { x: 0.04, y: -0.018, from: 0.24, to: 0.56, radius: 0.01 }, belly: true, flash: true, nozzles: true,
};
export function buildTurianFighter(): BuiltShip {
  return buildFighter(TURIAN_FIGHTER);
}
