import * as THREE from 'three';
import { at, merge, plateStrip, rot, taperedBox, wedge, zCylinder } from '../geometry';
import { paletteFor } from '../materials';
import { buildFighter, type FighterSpec } from './fighterKit';
import type { BuiltShip } from './types';
import { populateNormandySR2 } from './normandySR2Geometry';

/**
 * Systems Alliance hull family. Design language: functional military
 * architecture, angular hulls, long spinal mass accelerator, flat armour
 * facets, blue drive illumination, white/grey plating with dark panel bands
 * and a blue identification stripe. All dimensions in render units (100 m).
 *
 * Original fan models; proportions follow the trilogy's Alliance silhouettes.
 */

export function engineBlock(width: number, height: number, length: number, nozzles: { x: number; y: number; r: number }[], parts: Parts): void {
  parts.hullDark.push(at(taperedBox(width, height, length, 1, 0.85), 0, 0, 0));
  for (const n of nozzles) {
    parts.hullDark.push(at(zCylinder(n.r * 1.05, n.r * 0.9, length * 0.35, 14, true), n.x, n.y, -length * 0.55));
    parts.engine.push(at(zCylinder(n.r * 0.8, n.r * 0.55, 0.12, 14), n.x, n.y, -length * 0.7));
  }
}

export interface Parts {
  hull: THREE.BufferGeometry[];
  hullDark: THREE.BufferGeometry[];
  accent: THREE.BufferGeometry[];
  engine: THREE.BufferGeometry[];
  windows: THREE.BufferGeometry[];
}

export const newParts = (): Parts => ({ hull: [], hullDark: [], accent: [], engine: [], windows: [] });

export function assemble(parts: Parts, faction: string, engineNodes: THREE.Vector3[], lengthUnits: number, muzzle?: THREE.Vector3, glowColor = 0x4fb8ff): BuiltShip {
  const p = paletteFor(faction);
  const group = new THREE.Group();
  const add = (g: THREE.BufferGeometry[], m: THREE.Material, name: string) => {
    if (g.length === 0) return;
    const mesh = new THREE.Mesh(merge(g), m);
    mesh.name = name;
    mesh.castShadow = false;
    group.add(mesh);
  };
  add(parts.hull, p.hull, 'hull');
  add(parts.hullDark, p.hullDark, 'hullDark');
  add(parts.accent, p.accent, 'accent');
  add(parts.engine, p.engine, 'engine');
  add(parts.windows, p.windows, 'windows');
  return { group, engineNodes, lengthUnits, muzzle, glowColor };
}

/**
 * A flat armour plate: an outline in the deck plane (x across, z along), mirrored about the centre line and
 * extruded downward from `yTop`. `half` runs along the starboard edge from the stern to the bow, x >= 0.
 */
function deckPlate(half: readonly (readonly [number, number])[], yTop: number, thickness: number, L: number): THREE.BufferGeometry {
  return plate([...half, ...half.filter(([x]) => x > 0).reverse().map(([x, z]) => [-x, z] as const)], yTop, thickness, L);
}

/** A flat plate from a closed outline in the deck plane (x across, z along), extruded downward from `yTop`. */
function plate(points: readonly (readonly [number, number])[], yTop: number, thickness: number, L: number): THREE.BufferGeometry {
  const shape = new THREE.Shape();
  shape.moveTo(points[0][0] * L, points[0][1] * L);
  for (let i = 1; i < points.length; i++) shape.lineTo(points[i][0] * L, points[i][1] * L);
  shape.closePath();
  const g = new THREE.ExtrudeGeometry(shape, { depth: thickness * L, bevelEnabled: false, curveSegments: 1 });
  // Shape y becomes ship z; the extrusion runs down from the top face.
  g.rotateX(Math.PI / 2);
  g.translate(0, yTop * L, 0);
  return g;
}

/** Slope a plate's upper face down toward the bow: vertices above `above` drop by up to `drop` between two stations. */
function slopeBow(g: THREE.BufferGeometry, above: number, fromZ: number, toZ: number, drop: number): THREE.BufferGeometry {
  const position = g.getAttribute('position');
  for (let i = 0; i < position.count; i++) {
    if (position.getY(i) <= above) continue;
    const t = THREE.MathUtils.clamp((position.getZ(i) - fromZ) / (toZ - fromZ), 0, 1);
    position.setY(i, position.getY(i) - drop * t);
  }
  position.needsUpdate = true;
  g.computeVertexNormals();
  return g;
}

/** A row of small lit ports along a straight stretch of hull side, each turned to lie along the row. */
function portRow(parts: Parts, from: readonly [number, number, number], to: readonly [number, number, number], count: number, L: number): void {
  const yaw = Math.atan2(to[0] - from[0], to[2] - from[2]);
  for (let i = 0; i < count; i++) {
    const t = (i + 0.5) / count;
    const g = rot(new THREE.BoxGeometry(0.0022 * L, 0.0042 * L, 0.0075 * L), 0, yaw, 0);
    parts.windows.push(at(g, (from[0] + (to[0] - from[0]) * t) * L, (from[1] + (to[1] - from[1]) * t) * L, (from[2] + (to[2] - from[2]) * t) * L));
  }
}

/**
 * Alliance carrier. A dreadnought-sized hull in the same layered armour as the line hulls, with its own outline:
 * the deck runs forward into two launch prongs either side of an open channel, dark flight strips with blue guide
 * lines run the length of each prong, long hangar mouths open in both flanks, and the bridge is an island on the
 * starboard deck edge. Original procedural geometry. It replaces a model of a dozen boxes whose hangars were lit
 * slabs a quarter of the hull long. Three drives; the hull is its stated length from prong tips to exhaust (the
 * old model was 9.82 units long for a stated 9). On 4 Dec 2026, when the cruiser and dreadnought became the
 * references' layered hulls, the carrier was given their chevron section and flank flashes; the owner's atlas has
 * no verified carrier, so its plan stays the project's own.
 */
export function buildAllianceCarrier(): BuiltShip {
  const L = 9.0;
  const parts = newParts();
  // Main deck: full beam to past amidships, then two prongs with the launch channel between them.
  // The prong tips are chiselled: the deck's upper face falls away over the last twelfth of the hull.
  parts.hull.push(slopeBow(deckPlate([[0.10, -0.455], [0.15, -0.42], [0.15, 0.10], [0.137, 0.30], [0.126, 0.42], [0.122, 0.47], [0.09, 0.5], [0.064, 0.47], [0.061, 0.42], [0.052, 0.20], [0, 0.20]], 0.018, 0.04, L),
    L * 0.01, L * 0.42, L * 0.5, L * 0.026));
  // Raised flight deck tier.
  parts.hull.push(deckPlate([[0.085, -0.40], [0.125, -0.37], [0.125, 0.10], [0.115, 0.30], [0.107, 0.40], [0.094, 0.418], [0.08, 0.40], [0.066, 0.17], [0, 0.17]], 0.03, 0.014, L));
  // Dark ventral tier and keel under the pale deck.
  parts.hullDark.push(deckPlate([[0.11, -0.465], [0.16, -0.43], [0.16, 0.06], [0.145, 0.27], [0.126, 0.43], [0.09, 0.455], [0.07, 0.43], [0.058, 0.15], [0, 0.15]], -0.022, 0.024, L));
  parts.hullDark.push(at(taperedBox(L * 0.06, L * 0.016, L * 0.62, 0.6, 1), 0, -L * 0.054, -L * 0.14));
  // Recovery deck across the head of the launch channel.
  parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.1, L * 0.004, L * 0.05), 0, -L * 0.004, L * 0.176));
  for (const side of [-1, 1]) {
    // Flight strip along each prong: a dark landing surface with two blue guide lines.
    const strip = plate([[side * 0.07, -0.26], [side * 0.112, -0.26], [side * 0.112, 0.10], [side * 0.101, 0.39], [side * 0.084, 0.39], [side * 0.07, 0.16]].map(([x, z]) => [x, z] as const), 0.0316, 0.0016, L);
    parts.hullDark.push(strip);
    for (const x of [0.082, 0.1]) parts.accent.push(at(new THREE.BoxGeometry(L * 0.0022, L * 0.0012, L * 0.34), side * L * x, L * 0.0322, -L * 0.08));
    // Hangar mouth in the flank: a long dark opening under the deck edge with a thin strip of light inside it.
    parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.004, L * 0.024, L * 0.26), side * L * 0.1505, -L * 0.004, -L * 0.1));
    parts.windows.push(at(new THREE.BoxGeometry(L * 0.0012, L * 0.003, L * 0.24), side * L * 0.1528, L * 0.004, -L * 0.1));
    // Launch channel: dark inner face of each prong, lit by a row of ports.
    parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.004, L * 0.022, L * 0.25), side * L * 0.056, -L * 0.004, L * 0.33));
    portRow(parts, [side * 0.0528, -0.002, 0.22], [side * 0.0605, -0.002, 0.41], 8, L);
    // Lit ports along the flanks, aft of the hangar and along the prong.
    portRow(parts, [side * 0.1508, -0.002, -0.40], [side * 0.1508, -0.002, -0.25], 8, L);
    portRow(parts, [side * 0.1493, -0.002, 0.11], [side * 0.1378, -0.002, 0.29], 9, L);
    portRow(parts, [side * 0.1363, -0.002, 0.31], [side * 0.1268, -0.002, 0.41], 6, L);
    // Deck-edge point-defence blisters.
    for (const z of [-0.33, 0.02, 0.36]) parts.hullDark.push(at(new THREE.SphereGeometry(L * 0.006, 8, 6), side * L * (z > 0.3 ? 0.113 : 0.134), L * (z > 0.3 ? 0.031 : 0.033), L * z));
    // Panel line in the flight deck.
    parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.0016, L * 0.0016, L * 0.1), side * L * 0.045, L * 0.0304, -L * 0.33));
  }
  for (const z of [-0.3, 0.12]) parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.13, L * 0.0016, L * 0.0016), 0, L * 0.0304, L * z));
  // Low deck house to port, balancing the island.
  parts.hull.push(at(taperedBox(L * 0.04, L * 0.012, L * 0.14, 0.7, 1), -L * 0.115, L * 0.036, -L * 0.3));
  // Drive block and three drives.
  parts.hullDark.push(at(taperedBox(L * 0.2, L * 0.06, L * 0.085, 1, 0.9), 0, -L * 0.006, -L * 0.45));
  const engineNodes: THREE.Vector3[] = [];
  for (const [x, y, r] of [[0.067, 0.02, 0.027], [-0.067, 0.02, 0.027], [0, -0.03, 0.031]] as const) {
    parts.hullDark.push(at(zCylinder(L * r * 1.25, L * r, L * 0.05, 12, true), L * x, L * y, -L * 0.47));
    parts.engine.push(at(zCylinder(L * r * 0.86, L * r * 0.75, L * 0.008, 12), L * x, L * y, -L * 0.495));
    engineNodes.push(new THREE.Vector3(L * x, L * y, -L * 0.5));
  }
  for (const side of [-1, 1]) {
    // The line's diagonal flashes of colour on the flanks, aft of the hangar and along the prong's taper.
    parts.accent.push(at(new THREE.BoxGeometry(L * 0.0016, L * 0.012, L * 0.12).rotateX(0.07), side * L * 0.1512, -L * 0.012, -L * 0.33));
    parts.accent.push(at(new THREE.BoxGeometry(L * 0.0016, L * 0.011, L * 0.15).rotateX(-0.06).rotateY(side * -0.064), side * L * 0.1442, -L * 0.012, L * 0.2));
  }
  // The hull's section is the line's shallow chevron (4 Dec 2026): outboard of the drives each half of the deck hangs
  // lower toward its edge, as the cruiser's and dreadnought's side hulls do. Plan, lengths and drives are untouched.
  const from = L * 0.075, fall = Math.tan(0.2);
  for (const layer of Object.values(parts) as THREE.BufferGeometry[][]) {
    for (const g of layer) {
      const position = g.getAttribute('position');
      for (let i = 0; i < position.count; i++) position.setY(i, position.getY(i) - fall * Math.max(0, Math.abs(position.getX(i)) - from));
      position.needsUpdate = true;
      g.computeVertexNormals();
    }
  }
  // Island on the starboard deck edge: two stepped tiers, a bridge window band facing forward and a sensor mast.
  // It stands upright on the tipped deck, lower by the deck's fall where it stands.
  const drop = fall * (L * 0.128 - from);
  parts.hull.push(at(taperedBox(L * 0.044, L * 0.03, L * 0.17, 0.75, 0.9), L * 0.128, L * 0.045 - drop, -L * 0.2));
  parts.hull.push(at(taperedBox(L * 0.032, L * 0.02, L * 0.09, 0.75, 0.95), L * 0.128, L * 0.07 - drop, -L * 0.21));
  parts.hullDark.push(at(taperedBox(L * 0.02, L * 0.01, L * 0.04, 0.8, 1), L * 0.128, L * 0.085 - drop, -L * 0.215));
  parts.windows.push(at(new THREE.BoxGeometry(L * 0.02, L * 0.004, L * 0.003), L * 0.128, L * 0.072 - drop, -L * 0.1635));
  parts.hullDark.push(at(new THREE.BoxGeometry(L * 0.003, L * 0.03, L * 0.003), L * 0.128, L * 0.105 - drop, -L * 0.235));
  parts.accent.push(at(new THREE.BoxGeometry(L * 0.03, L * 0.002, L * 0.02), L * 0.128, L * 0.0605 - drop, -L * 0.265));
  return assemble(parts, 'alliance', engineNodes, L);
}

/** Reference-informed Normandy SR-2. Unlike the ordinary Alliance frigate,
 * its long needle bow, four aft engine nacelles and swept shoulder panels are
 * structural geometry, not just paint. It remains an original procedural mesh.
 */
export function buildNormandySR2(): BuiltShip {
  const L = 2.16;
  const parts = newParts();
  const engines = populateNormandySR2(parts);
  const built = assemble(parts, 'alliance', engines, L,
    new THREE.Vector3(0, -0.012, 1.068));
  built.group.name = 'SSV Normandy SR-2 (original procedural reconstruction)';
  return built;
}

/** Ordinary Alliance frigate: independently retained at 170 m. */
/**
 * Alliance frigate. A slim dart of a fuselage with a raised spine, swept wings carrying the outboard drives at
 * their tips, a swept dorsal fin and a keel gun. Original procedural geometry; length, muzzle and the four engine
 * nodes are those of the model it replaces.
 */
export function buildAllianceFrigate(normandy = false): BuiltShip {
  if (normandy) return buildNormandySR2();
  const L = 1.7;
  const parts = newParts();
  // Fuselage: a dart, widest aft of the middle, drawn to a point at the bow, over a dark belly.
  // Its upper face slopes down over the forward third, so the bow is a low chisel, not a slab.
  parts.hull.push(slopeBow(deckPlate([[0.088, -0.47], [0.095, -0.3], [0.085, 0.08], [0.05, 0.33], [0.014, 0.485], [0, 0.5]], 0.05, 0.085, L), 0, L * 0.12, L * 0.5, L * 0.05));
  parts.hullDark.push(deckPlate([[0.06, -0.46], [0.075, -0.28], [0.065, 0.1], [0.03, 0.34], [0, 0.42]], -0.035, 0.03, L));
  // Raised spine and bridge, with the bridge strip looking forward.
  parts.hull.push(at(taperedBox(L * 0.1, L * 0.065, L * 0.41, 0.45, 0.9, { frontHeight: 0.4 }), 0, L * 0.06, -L * 0.085));
  parts.hullDark.push(at(taperedBox(L * 0.06, L * 0.022, L * 0.12, 0.7, 1), 0, L * 0.09, -L * 0.1));
  parts.windows.push(at(new THREE.BoxGeometry(L * 0.036, L * 0.008, L * 0.004), 0, L * 0.092, -L * 0.039));
  parts.accent.push(at(new THREE.BoxGeometry(L * 0.07, L * 0.004, L * 0.1), 0, L * 0.088, -L * 0.22));
  for (const s of [-1, 1]) {
    // Swept wing out to the tip drive, with a blue leading band and a dark trailing edge.
    parts.hull.push(plate([[s * 0.07, 0.14], [s * 0.44, -0.16], [s * 0.47, -0.42], [s * 0.3, -0.4], [s * 0.07, -0.3]], -0.004, 0.026, L));
    parts.accent.push(plate([[s * 0.12, 0.085], [s * 0.4, -0.142], [s * 0.4, -0.19], [s * 0.12, 0.037]], -0.002, 0.004, L));
    parts.hullDark.push(plate([[s * 0.1, -0.3], [s * 0.3, -0.385], [s * 0.3, -0.41], [s * 0.1, -0.325]], -0.008, 0.02, L));
    // Tip drive: a dark nacelle under a pale armour cap.
    parts.hullDark.push(at(zCylinder(0.07, 0.08, 0.7, 10), s * 0.78, -0.06, -0.4));
    parts.hull.push(at(taperedBox(0.13, 0.04, 0.5, 0.5, 1), s * 0.78, 0.005, -0.38));
    parts.engine.push(at(zCylinder(0.055, 0.04, 0.06, 10), s * 0.78, -0.06, -0.78));
    // Lit ports along the fuselage.
    portRow(parts, [s * 0.0935, 0.02, -0.28], [s * 0.0865, 0.02, 0.07], 9, L);
  }
  // Swept dorsal fin and the keel gun out to the muzzle.
  const fin = wedge(L * 0.02, L * 0.11, L * 0.26, 0.3);
  parts.hullDark.push(at(fin, 0, L * 0.09, -L * 0.33));
  parts.hullDark.push(at(zCylinder(0.03, 0.035, 0.62, 8), 0, -0.02, L * 0.5 - 0.33));
  // Main thrusters.
  parts.hullDark.push(at(new THREE.BoxGeometry(0.3, 0.16, 0.3), 0, 0.0, -L * 0.42));
  parts.engine.push(at(zCylinder(0.05, 0.04, 0.05, 10), 0.09, 0.0, -L * 0.5 + 0.02));
  parts.engine.push(at(zCylinder(0.05, 0.04, 0.05, 10), -0.09, 0.0, -L * 0.5 + 0.02));
  const engineNodes = [new THREE.Vector3(0.78, -0.06, -0.8), new THREE.Vector3(-0.78, -0.06, -0.8), new THREE.Vector3(0.09, 0, -L * 0.5), new THREE.Vector3(-0.09, 0, -L * 0.5)];
  return assemble(parts, 'alliance', engineNodes, L, new THREE.Vector3(0, -0.02, L * 0.5));
}

/** F-61 Trident fighter (rendered ×2 for visibility; see KNOWN_ISSUES): needle fuselage, cranked wings carrying
 * two forward gun booms, twin drives under canted fins. */
export const ALLIANCE_FIGHTER: FighterSpec = {
  faction: 'alliance', length: 0.36,
  body: { width: 0.15, height: 0.105, sides: 8 },
  wing: { span: 0.33, root: 0.38, tip: 0.12, sweep: 0.2, z: 0.08, rise: -0.015, stripe: true },
  prongs: { x: 0.3, from: -0.12, to: 0.24, radius: 0.016 },
  engines: { count: 2, x: 0.085, radius: 0.05, length: 0.22 },
  fins: { count: 2, height: 0.13, root: 0.16, tip: 0.07, sweep: 0.09, x: 0.085, z: -0.26, cant: 0.3 },
  guns: { x: 0.045, y: -0.02, from: 0.22, to: 0.6, radius: 0.011 }, belly: true, flash: true, nozzles: true,
};
export function buildAllianceFighter(): BuiltShip {
  return buildFighter(ALLIANCE_FIGHTER);
}
