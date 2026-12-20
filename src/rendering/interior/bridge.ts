import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { BridgeSpec } from './bridgeSpec';
import { screenUv, type ScreenName } from './instruments';

/**
 * A warship's bridge, built from its spec (bridgeSpec.ts): original procedural geometry, in metres, in the seat's
 * own frame (the eye at the origin, x to starboard, y up, the bow at −z).
 *
 * It is a combat information centre (bridgeSpec.ts says what stands where): an upper deck with the commanding
 * officer's console, a pit ahead with the tactical plot over its projector, the helm under a framed canopy, and
 * empty watch stations.
 *
 * The whole room is seven meshes whatever its size: its structure (walls, decks,
 * frames, consoles and chairs, tinted by vertex colour so that they share one material), its strip
 * lights, its lit trims, its screens, its holograms, its glass, and the tactical display on the glass across the
 * bow. It is drawn in a pass of its own over the battle (interiorView.ts), so its cost is seven
 * draw calls while the eye is on a bridge and nothing at any other time.
 */
export interface BridgeMaterials {
  structure: THREE.Material;
  /** The room's strip lights: their colour is the material's, so that the room can go to action stations. */
  lights: THREE.Material;
  trims: THREE.Material;
  screens: THREE.Material;
  holograms: THREE.Material;
  glass: THREE.Material;
  /** The tactical display on the glass across the bow: a picture of its own (instruments.ts). */
  display: THREE.Material;
}

export interface BuiltBridge {
  group: THREE.Group;
  spec: BridgeSpec;
  /** Where the room's lamps hang: over the upper deck, at the helm, over the plot, at the windows, and at the stations of either bow. */
  lamps: { room: THREE.Vector3; helm: THREE.Vector3; plot: THREE.Vector3; windows: THREE.Vector3; port: THREE.Vector3; starboard: THREE.Vector3 };
  /**
   * The glass across the bow as the tactical display sees it: half its width and its height as tangents from the
   * eye (so that a mark can be put where a thing is seen), and how far up it the eye's own level is, 0 to 1.
   */
  display: { tanHalfWidth: number; tanUp: number; tanDown: number };
  /** The windows, each by its four corners: what is seen through them is the battle. */
  panes: THREE.Vector3[][];
  /** Where each instrument is, for a test or a caption: the centre of its screen. */
  instruments: Partial<Record<ScreenName, THREE.Vector3>>;
}

/** One tile of the panel texture covers this many metres. */
const TILE = 2.4;
type Rgb = readonly [number, number, number];
type P3 = readonly [number, number, number];

/** A box whose texture coordinates run in metres, so that a long wall is not one stretched panel. */
function box(w: number, h: number, d: number): THREE.BufferGeometry {
  const g = new THREE.BoxGeometry(w, h, d);
  const uv = g.getAttribute('uv') as THREE.BufferAttribute;
  // Faces in order: +x, −x (depth by height), +y, −y (width by depth), +z, −z (width by height); four corners each.
  const across = [d, d, w, w, w, w], up = [h, h, d, d, h, h];
  for (let i = 0; i < uv.count; i++) { const f = Math.floor(i / 4); uv.setXY(i, uv.getX(i) * across[f] / TILE, uv.getY(i) * up[f] / TILE); }
  return g;
}

/** A bar of section `w` by `h` from one point to another: a canted rib, a rail. `w` lies level where it can. */
function beam(a: P3, b: P3, w: number, h: number): THREE.BufferGeometry {
  const from = new THREE.Vector3(...a), to = new THREE.Vector3(...b), along = to.clone().sub(from), length = along.length();
  along.normalize();
  const side = new THREE.Vector3(0, 1, 0).cross(along);
  if (side.lengthSq() < 1e-8) side.set(1, 0, 0);
  side.normalize();
  const g = box(w, h, length);
  g.applyMatrix4(new THREE.Matrix4().makeBasis(side, along.clone().cross(side), along).setPosition(from.add(to).multiplyScalar(0.5)));
  return g;
}

/**
 * A flat panel by its corners in order round it, facing the point `toward`. Its texture coordinates run in
 * metres (a wall) or once across it (a pane of glass).
 */
function panel(corners: readonly P3[], toward: P3, metres = true): THREE.BufferGeometry {
  const pts = corners.map((c) => new THREE.Vector3(...c)), n = pts.length;
  const u = pts[1].clone().sub(pts[0]).normalize();
  const normal = u.clone().cross(pts[n - 1].clone().sub(pts[0])).normalize();
  const flip = normal.dot(new THREE.Vector3(...toward).sub(pts[0])) < 0;
  if (flip) normal.negate();
  const v = normal.clone().cross(u);
  const position = new Float32Array(n * 3), normals = new Float32Array(n * 3), uv = new Float32Array(n * 2), index: number[] = [];
  const once = [[0, 0], [1, 0], [1, 1], [0, 1]];
  pts.forEach((p, i) => {
    position.set([p.x, p.y, p.z], i * 3);
    normals.set([normal.x, normal.y, normal.z], i * 3);
    const d = p.clone().sub(pts[0]);
    uv.set(metres || n !== 4 ? [d.dot(u) / TILE, d.dot(v) / TILE] : once[i], i * 2);
  });
  for (let i = 1; i < n - 1; i++) index.push(0, flip ? i + 1 : i, flip ? i : i + 1);
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(position, 3));
  g.setAttribute('normal', new THREE.BufferAttribute(normals, 3));
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  g.setIndex(index);
  return g;
}

/** A clipped-corner casting with a sloping chamfer around the face. The back
 * seats against the wall or console. Flat normals keep each facet distinct. */
function casting(w: number, h: number, d: number, corner: number): THREE.BufferGeometry {
  const ring = (inset: number, z: number): P3[] => {
    const a = w / 2 - inset, b = h / 2 - inset, c = corner - inset * 0.45;
    return [[-a + c,-b,z], [a - c,-b,z], [a,-b + c,z], [a,b - c,z],
      [a - c,b,z], [-a + c,b,z], [-a,b - c,z], [-a,-b + c,z]];
  };
  const bevel = Math.min(d * 0.38, corner * 0.5);
  const base = ring(0, -d / 2), ridge = ring(0, d / 2 - bevel), face = ring(bevel, d / 2);
  const panels = [panel(face, [0, 0, d])];
  for (let i = 0; i < 8; i++) {
    const j = (i + 1) % 8;
    const outside: P3 = [base[i][0] + base[j][0], base[i][1] + base[j][1], d];
    panels.push(panel([base[i], base[j], ridge[j], ridge[i]], outside));
    panels.push(panel([ridge[i], ridge[j], face[j], face[i]], outside));
  }
  const geometry = mergeGeometries(panels, false);
  for (const p of panels) p.dispose();
  return geometry;
}

/** Show one picture of the instruments' canvas on a shape, whatever its own texture coordinates were (0 to 1). */
function onAtlas<G extends THREE.BufferGeometry>(g: G, name: ScreenName): G {
  const [u0, v0, u1, v1] = screenUv(name), uv = g.getAttribute('uv') as THREE.BufferAttribute;
  for (let i = 0; i < uv.count; i++) uv.setXY(i, u0 + (u1 - u0) * uv.getX(i), v0 + (v1 - v0) * uv.getY(i));
  return g;
}

/** A flat screen showing one picture of the instruments' canvas. */
const screen = (name: ScreenName, w: number, h: number): THREE.BufferGeometry => onAtlas(new THREE.PlaneGeometry(w, h), name);

interface Pose { x?: number; y?: number; z?: number; rx?: number; ry?: number; rz?: number }

class Parts {
  private readonly list: THREE.BufferGeometry[] = [];
  private readonly m = new THREE.Matrix4();
  private readonly q = new THREE.Quaternion();
  private readonly e = new THREE.Euler();
  /** Add a part at a pose (turned about y first, then x, then z), painted one colour. */
  add(g: THREE.BufferGeometry, pose: Pose = {}, colour: Rgb = [1, 1, 1]): void {
    this.q.setFromEuler(this.e.set(pose.rx ?? 0, pose.ry ?? 0, pose.rz ?? 0, 'YXZ'));
    g.applyMatrix4(this.m.compose(new THREE.Vector3(pose.x ?? 0, pose.y ?? 0, pose.z ?? 0), this.q, new THREE.Vector3(1, 1, 1)));
    const n = g.getAttribute('position').count, c = new Float32Array(n * 3);
    for (let i = 0; i < n; i++) { c[i * 3] = colour[0]; c[i * 3 + 1] = colour[1]; c[i * 3 + 2] = colour[2]; }
    g.setAttribute('color', new THREE.BufferAttribute(c, 3));
    this.list.push(g);
  }
  mesh(material: THREE.Material, name: string): THREE.Mesh | undefined {
    if (!this.list.length) return undefined;
    const merged = mergeGeometries(this.list, false);
    for (const g of this.list) g.dispose();
    const mesh = new THREE.Mesh(merged, material);
    mesh.name = name;
    // The eye is inside the room: its bounds are no use for culling.
    mesh.frustumCulled = false;
    return mesh;
  }
}

const scale = (c: Rgb, k: number): Rgb => [c[0] * k, c[1] * k, c[2] * k];
const rgb = (hex: number, k = 1): Rgb => { const c = new THREE.Color(hex); return [c.r * k, c.g * k, c.b * k]; };

/** A place and a facing in the room: positions given in its own frame (x to its right, z behind it; it faces −z). */
type Place = (dx: number, dy: number, dz: number, turn?: Pose) => Pose;
const placeAt = (x: number, y: number, z: number, ry: number): Place => {
  const c = Math.cos(ry), s = Math.sin(ry);
  return (dx, dy, dz, turn = {}) => ({ x: x + dx * c + dz * s, y: y + dy, z: z - dx * s + dz * c, ry: ry + (turn.ry ?? 0), rx: turn.rx, rz: turn.rz });
};

export function buildBridge(spec: BridgeSpec, materials: BridgeMaterials): BuiltBridge {
  const structure = new Parts(), lights = new Parts(), trims = new Parts(), screens = new Parts(), holograms = new Parts(), glass = new Parts(), display = new Parts();
  const { halfWidth: W, noseHalfWidth: N, nose: F, shoulder: S, aft: A, dais, deck, ceiling: top, sill, brow, knee, cant, palette } = spec;
  const k = W / 4; // the room's size against the standard bridge
  const front = -spec.front; // where the upper deck ends and the pit begins
  // The ceiling is narrower than the room aft of the windows: the walls lean in above their knee.
  const Wc = W - cant;
  const wall = palette.wall, dark = scale(wall, 0.42), frame = scale(wall, 0.26), floor = palette.deck, fit = palette.fitting, stripe = scale(palette.stripe, 0.55);
  const lamp = rgb(palette.light, 1.5), haptic = rgb(palette.haptic, 1.35), plotInk = rgb(palette.plot, 1.25);
  const seam = rgb(0x050c15), metal = scale(wall, 1.28);
  const instruments: BuiltBridge['instruments'] = {};
  const inside: P3 = [0, 0, -1];
  const pit = dais - deck;

  // --- The pit's floor under everything; the upper deck from the wall behind to its lit lip.
  structure.add(box(2 * W + 0.4, 0.2, A + F + 0.4), { y: deck - 0.1, z: (A - F) / 2 }, floor);
  structure.add(box(2 * W, pit, A - front), { y: (dais + deck) / 2, z: (A + front) / 2 }, scale(floor, 1.3));
  trims.add(box(2 * W - 0.3, 0.03, 0.03), { y: dais - 0.04, z: front - 0.014 }, scale(lamp, 0.6));

  // --- Walls: upright to their knee, then leaning in to the ceiling; the wall behind; the ceiling, which is the
  // room's width over the pit (the glass stands upright to it) and narrower aft.
  for (const s of [-1, 1]) {
    structure.add(box(0.2, knee - deck, A + S), { x: s * (W + 0.1), y: (knee + deck) / 2, z: (A - S) / 2 }, wall);
    structure.add(panel([[s * W, knee, -S], [s * W, knee, A], [s * Wc, top, A], [s * Wc, top, -S]], inside), {}, wall);
    structure.add(panel([[s * W, knee, -S], [s * W, top + 0.06, -S], [s * Wc, top + 0.06, -S]], [0, 0, -F]), {}, dark);
  }
  structure.add(box(2 * W + 0.4, top - deck + 0.3, 0.2), { y: (top + deck) / 2 + 0.15, z: A + 0.1 }, wall);
  structure.add(panel([[-N, top + 0.06, -F], [N, top + 0.06, -F], [W, top + 0.06, -S], [-W, top + 0.06, -S]], inside), {}, dark);
  structure.add(panel([[-Wc, top + 0.06, -S], [Wc, top + 0.06, -S], [Wc, top + 0.06, A], [-Wc, top + 0.06, A]], inside), {}, dark);
  // The door aft, its lock in the air before it.
  structure.add(box(1.4, 2.3, 0.08), { y: dais + 1.15, z: A - 0.03 }, fit);
  structure.add(box(1.7, 0.16, 0.14), { y: dais + 2.38, z: A - 0.06 }, frame);
  lights.add(box(1.4, 0.04, 0.04), { y: dais + 2.28, z: A - 0.1 }, lamp);
  holograms.add(screen('lock', 0.5, 0.5), { y: dais + 1.2, z: A - 0.1, ry: Math.PI });

  // --- The windows: one sweep of glass round the bow, from the sill to a deep beam under the ceiling, with no
  // bar across it. Where the glass across the bow meets the glass of either bow there is glass and no post.
  const pane = brow - sill, paneY = (brow + sill) / 2, head = top + 0.06 - brow, headY = (top + 0.06 + brow) / 2;
  const V = (x: number, y: number, z: number): THREE.Vector3 => new THREE.Vector3(x, y, z);
  structure.add(box(2 * N, sill - deck, 0.25), { y: (sill + deck) / 2, z: -F - 0.125 }, wall);
  structure.add(box(2 * N + 0.3, head, 0.36), { y: headY, z: -F + 0.06 }, frame);
  lights.add(box(2 * N * 0.6, 0.03, 0.06), { y: brow + 0.015, z: -F + 0.3 }, lamp);
  glass.add(new THREE.PlaneGeometry(2 * N, pane), { y: paneY, z: -F });
  const panes: THREE.Vector3[][] = [[V(-N, sill, -F), V(N, sill, -F), V(N, brow, -F), V(-N, brow, -F)]];
  // The tactical display, on the inner face of the glass across the bow.
  const inset = 0.06;
  display.add(new THREE.PlaneGeometry(2 * (N - inset), pane - 2 * inset), { y: paneY, z: -F + 0.03 });
  const shown = { tanHalfWidth: (N - inset) / (F - 0.03), tanUp: (brow - inset) / (F - 0.03), tanDown: -(sill + inset) / (F - 0.03) };
  // The ship's name on the beam over the windows.
  const plateW = Math.min(2.2 * k, N * 0.9);
  holograms.add(screen('plate', plateW, plateW / 6), { y: headY - 0.01, z: -F + 0.25 });
  instruments.plate = V(0, headY - 0.01, -F + 0.25);

  // Twin ventilation banks frame the registration plate. All hardware stays
  // above the header's lower edge, including on the compact bridge.
  for (const sign of [-1, 1]) {
    const length = N - plateW / 2 - 0.12;
    const at = placeAt(sign * (plateW / 2 + 0.035 + length / 2), headY, -F + 0.245, 0);
    structure.add(casting(length, 0.268, 0.102, 0.058), at(0, 0, 0.028), dark);
    structure.add(casting(length - 0.105, 0.164, 0.03, 0.033), at(0, 0.004, 0.085), seam);
    for (let i = 0; i < 12; i++) {
      const x = (i - 5.5) * (length - 0.24) / 12;
      structure.add(box(0.034, 0.107, 0.027), at(x, 0.018, 0.112, { rz: -sign * 0.34 }), metal);
    }
    trims.add(box(length - 0.26, 0.011, 0.012), at(0, -0.061, 0.107), scale(plotInk, 0.78));
    for (const j of [-1, 0, 1]) trims.add(new THREE.PlaneGeometry(0.044, 0.014), at(j * 0.058, -0.108, 0.083), haptic);
    // Stepped longitudinal ceiling with recessed lighting and inlaid conduits.
    const rail = sign * Math.min(0.62 * k, N * 0.4);
    for (const side of [-1, 1]) {
      structure.add(box(0.053, 0.117, A + F - 1.2), { x: rail + 0.095 * side, y: top, z: (A - F) / 2 + 0.2 }, frame);
    }
    for (let i = 0; i < 5; i++) {
      const x = sign * (N * 0.69), y = top + 0.025, z = -F + 0.79 + i * 0.55;
      structure.add(casting(N * 0.56, 0.5, 0.05, 0.059), { x, y, z, rx: Math.PI / 2 }, i % 2 ? dark : frame);
      trims.add(new THREE.PlaneGeometry(N * 0.32, 0.015), { x, y: y - 0.03, z: z + 0.17, rx: Math.PI / 2 }, scale(lamp, 0.48));
    }
  }

  const bowRun = Math.hypot(W - N, F - S);
  for (const s of [-1, 1]) {
    const x = s * (N + W) / 2, z = -(F + S) / 2, ry = Math.atan2(-(F - S), s * (W - N));
    const nx = -s * (F - S) / bowRun, nz = (W - N) / bowRun; // into the room from this bow's wall
    structure.add(box(bowRun + 0.2, sill - deck, 0.25), { x, y: (sill + deck) / 2, z, ry }, wall);
    structure.add(box(bowRun, 0.1, 0.3), { x, y: sill, z, ry }, fit);
    structure.add(box(bowRun + 0.3, head, 0.36), { x: x + nx * 0.06, y: headY, z: z + nz * 0.06, ry }, frame);
    lights.add(box(bowRun * 0.5, 0.03, 0.06), { x: x + nx * 0.3, y: brow + 0.015, z: z + nz * 0.3, ry }, lamp);
    // Fascia stepped back from the continuous canopy, with a recessed emitter.
    const fascia = placeAt(x + nx * 0.24, headY, z + nz * 0.24, Math.atan2(nx, nz));
    structure.add(casting(bowRun - 0.22, 0.25, 0.115, 0.06), fascia(0, 0.019, 0.018), dark);
    structure.add(box(bowRun * 0.78, 0.082, 0.026), fascia(0, 0.022, 0.078), seam);
    lights.add(box(bowRun * 0.63, 0.028, 0.027), fascia(0, 0.022, 0.095), lamp);
    for (const j of [-1, 1]) {
      trims.add(new THREE.PlaneGeometry(0.115, 0.025), fascia(j * bowRun * 0.358, 0.022, 0.094), haptic);
    }
    // The post at the shoulder, where the glass ends and the wall begins.
    structure.add(box(0.26, top + 0.06 - deck, 0.3), { x: s * W, y: (top + 0.06 + deck) / 2, z: -S }, frame);
    glass.add(new THREE.PlaneGeometry(bowRun, pane), { x, y: paneY, z, ry });
    panes.push([V(s * N, sill, -F), V(s * W, sill, -S), V(s * W, brow, -S), V(s * N, brow, -F)]);
    // A readout hung under the beam, over this bow's window.
    holograms.add(screen(s < 0 ? 'power' : 'comms', 0.62 * k, 0.62 * k), { x: x + nx * 0.5, y: brow - 0.42 * k, z: z + nz * 0.5, ry: Math.atan2(nx, nz), rx: 0.1 });
  }

  // --- Frames aft of the shoulders: a post up each wall, a haunch along its lean, a beam across the ceiling with
  // a strip light under it. A light runs the length of the room where the walls begin to lean, and two along the ceiling.
  const bays = spec.stations, bay = (A + S) / bays;
  for (let i = 1; i <= bays; i++) {
    const z = -S + i * bay - (i === bays ? 0.13 : 0);
    for (const s of [-1, 1]) {
      structure.add(box(0.2, knee - deck, 0.26), { x: s * (W - 0.1), y: (knee + deck) / 2, z }, frame);
      structure.add(beam([s * (W - 0.08), knee, z], [s * (Wc - 0.02), top - 0.04, z], 0.26, 0.18), {}, frame);
      // An arched frame carries its beam on a second, lower haunch.
      if (spec.arched) structure.add(beam([s * (W - 0.1), knee - 0.9, z], [s * (Wc - 0.5), top - 0.1, z], 0.2, 0.12), {}, frame);
    }
    structure.add(box(2 * Wc, 0.2, 0.26), { y: top - 0.06, z }, frame);
    lights.add(box(2 * Wc * 0.5, 0.03, 0.09), { y: top - 0.175, z }, lamp);
  }
  // A beam across where the room narrows, over the shoulders.
  structure.add(box(2 * W, 0.24, 0.3), { y: top - 0.06, z: -S }, frame);
  lights.add(box(2 * W * 0.4, 0.03, 0.09), { y: top - 0.195, z: -S }, lamp);
  for (const s of [-1, 1]) {
    lights.add(box(0.05, 0.05, A + S - 0.5), { x: s * (W - 0.05), y: knee - 0.02, z: (A - S) / 2 }, lamp);
    lights.add(box(0.08, 0.03, A + F - 1.2), { x: s * Math.min(0.62 * k, N * 0.4), y: top + 0.04, z: (A - F) / 2 + 0.2 }, lamp);
    // Conduit under the lean of the wall, and a lit kick along the upper deck's edge.
    structure.add(new THREE.CylinderGeometry(0.05, 0.05, A + S - 0.3, 8), { x: s * (W - 0.14), y: knee - 0.2, z: (A - S) / 2, rx: Math.PI / 2 }, dark);
    trims.add(box(0.03, 0.02, A - front - 0.4), { x: s * (W - 0.72), y: dais + 0.012, z: (A + front) / 2 }, scale(lamp, 0.4));
  }
  structure.add(box(0.5 * k, 0.12, A + F - 0.9), { y: top + 0.01, z: (A - F) / 2 + 0.25 }, frame);

  // --- A chair, facing −z in its own frame. Its seat is empty: the owner had the crew taken off every bridge
  // (18 Dec 2026), because figures drawn one way were wrong for each navy in a different way.
  const chair = (at: Place): void => {
    structure.add(box(0.5, 0.1, 0.48), at(0, 0.47, 0), fit);
    structure.add(box(0.48, 0.62, 0.09), at(0, 0.82, 0.27), fit);
    structure.add(casting(0.454, 0.54, 0.045, 0.068), at(0, 0.835, 0.33), dark);
    structure.add(box(0.32, 0.147, 0.016), at(0, 0.862, 0.353), seam);
    for (let i = 0; i < 4; i++) structure.add(new THREE.PlaneGeometry(0.264, 0.012), at(0, 0.81 + i * 0.03, 0.365), metal);
    structure.add(box(0.4, 0.03, 0.02), at(0, 1.0, 0.354), stripe);
    trims.add(new THREE.PlaneGeometry(0.145, 0.009), at(0, 1.0, 0.366), plotInk);
    for (const s of [-1, 1]) {
      structure.add(box(0.06, 0.215, 0.062), at(s * 0.253, 0.6, 0.072), dark);
      structure.add(box(0.066, 0.056, 0.331), at(s * 0.253, 0.73, 0.02), fit);
    }
    structure.add(new THREE.CylinderGeometry(0.07, 0.15, 0.42, 8), at(0, 0.21, 0), frame);
  };

  // --- The tactical plot: a projector standing in the pit before the commanding officer, the plot in the air
  // over it, a band of figures running round the plot's edge, and the light the projector throws up under it.
  const R = spec.plotRadius, plotZ = front - 0.45 - R, plotY = sill + 0.3, lens = deck + 0.62, lean = 0.32, tilt = -Math.PI / 2 + lean;
  structure.add(new THREE.CylinderGeometry(R * 0.72, R * 0.84, 0.5, 24), { y: deck + 0.25, z: plotZ }, fit);
  structure.add(new THREE.CylinderGeometry(R * 0.92, R * 0.92, 0.1, 24), { y: deck + 0.55, z: plotZ }, frame);
  structure.add(new THREE.CylinderGeometry(R * 0.56, R * 0.66, 0.05, 24), { y: lens - 0.01, z: plotZ }, scale(fit, 0.5));
  trims.add(new THREE.TorusGeometry(R * 0.88, 0.02, 6, 40), { y: deck + 0.605, z: plotZ, rx: Math.PI / 2 }, plotInk);
  trims.add(new THREE.TorusGeometry(R * 0.5, 0.014, 6, 32), { y: lens + 0.02, z: plotZ, rx: Math.PI / 2 }, scale(plotInk, 0.8));
  trims.add(new THREE.TorusGeometry(R + 0.32, 0.012, 4, 40), { y: deck + 0.012, z: plotZ, rx: Math.PI / 2 }, scale(lamp, 0.35));
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4;
    trims.add(box(0.05, 0.02, 0.16), { x: Math.sin(a) * R * 0.74, y: deck + 0.602, z: plotZ + Math.cos(a) * R * 0.74, ry: a }, scale(haptic, 0.8));
  }
  holograms.add(onAtlas(new THREE.CylinderGeometry(R * 0.96, R * 0.46, plotY - lens - 0.04, 32, 1, true), 'beam'), { y: (plotY + lens) / 2, z: plotZ });
  holograms.add(screen('plot', R * 2, R * 2), { y: plotY, z: plotZ, rx: tilt });
  for (const half of [0, 1]) holograms.add(onAtlas(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.15 * k, 24, 1, true, half * Math.PI, Math.PI), 'band'), { y: plotY - 0.02, z: plotZ, rx: lean });
  trims.add(new THREE.TorusGeometry(R * 1.0, 0.006, 4, 48), { y: plotY, z: plotZ, rx: tilt }, scale(plotInk, 0.7));
  instruments.plot = V(0, plotY, plotZ);

  // --- The helm under the windows: a shelf along the sill, a console and a seat for each of the helm, and their
  // displays in the air between them and the glass.
  structure.add(box(2 * N - 0.1, 0.09, 0.8), { y: sill - 0.05, z: -F + 0.4 }, fit);
  structure.add(box(2 * N - 0.3, 0.5, 0.1), { y: sill - 0.3, z: -F + 0.86, rx: 0.5 }, dark);
  trims.add(box(2 * N - 0.4, 0.015, 0.02), { y: sill, z: -F + 0.79 }, haptic);
  const helmX = Math.max(1.5 * k, R + 0.55), seats = spec.helms === 2 ? [-helmX, helmX] : [0];
  seats.forEach((x, i) => {
    const name: ScreenName = i === 0 ? 'helm' : 'guns', w = name === 'helm' ? 1.2 : 0.66, h = name === 'helm' ? 0.6 : 0.66;
    structure.add(box(1.15, 0.72, 0.5), { x, y: deck + 0.36, z: -F + 1.1 }, fit);
    structure.add(box(1.2, 0.05, 0.56), { x, y: deck + 0.76, z: -F + 1.1, rx: -0.22 }, dark);
    holograms.add(screen('keys', 0.8, 0.3), { x, y: deck + 0.84, z: -F + 1.1, rx: -1.2 });
    trims.add(box(w, 0.02, 0.04), { x, y: sill + 0.005, z: -F + 0.5 }, haptic);
    holograms.add(screen(name, w, h), { x, y: sill + 0.1 + h / 2, z: -F + 0.5, rx: -0.1 });
    instruments[name] = V(x, sill + 0.1 + h / 2, -F + 0.5);
    const at = placeAt(x, deck, -F + 1.72, 0);
    if (spec.seated) chair(at);
  });
  // Lit ways across the pit's floor from the steps to the helm.
  for (const s of [-1, 1]) trims.add(box(0.03, 0.015, -front - 0.3 - (-F + 2.2)), { x: s * (R + 0.42), y: deck + 0.012, z: (front - 0.3 + (-F + 2.2)) / 2 }, scale(haptic, 0.5));

  // --- Officers' stations along either bow, in the pit: a console against the wall under the windows, its
  // display in the air over it, and an officer standing at it.
  const stationScreens: ScreenName[] = ['sensors', 'power', 'comms'];
  const lamps = { port: V(-W * 0.7, sill, -(F + S) / 2), starboard: V(W * 0.7, sill, -(F + S) / 2) };
  for (const s of [-1, 1]) for (let j = 0; j < spec.bowStations; j++) {
    const t = spec.bowStations === 1 ? 0.36 : 0.2 + 0.42 * j;
    const nx = -s * (F - S) / bowRun, nz = (W - N) / bowRun; // into the room from this bow's wall
    const wx = s * (N + (W - N) * t), wz = -F + (F - S) * t;
    const at = placeAt(wx + nx * 1.05, deck, wz + nz * 1.05, Math.atan2(nx, nz));
    const name = stationScreens[(j + (s > 0 ? 1 : 0)) % stationScreens.length];
    structure.add(box(1.05, 0.92, 0.42), at(0, 0.46, -0.62), fit);
    structure.add(box(1.1, 0.05, 0.5), at(0, 0.96, -0.6, { rx: -0.25 }), dark);
    structure.add(box(1.05, 0.03, 0.02), at(0, 0.8, -0.4), stripe);
    holograms.add(screen('keys', 0.7, 0.3), at(0, 1.05, -0.58, { rx: -1.15 }));
    trims.add(box(0.9, 0.02, 0.03), at(0, 1.0, -0.8), haptic);
    holograms.add(screen(name, 0.95, 0.62), at(0, 1.5, -0.78, { rx: -0.08 }));
    instruments[name] ??= V(wx + nx * 0.3, deck + 1.5, wz + nz * 0.3);
    if (j === 0) (s < 0 ? lamps.port : lamps.starboard).set(wx + nx * 0.9, deck + 1.5, wz + nz * 0.9);
  }

  // --- Crew stations down both walls of the upper deck: a desk, a tall display on the wall, a seat.
  for (const s of [-1, 1]) for (let i = 0; i < bays; i++) {
    const z0 = Math.max(-S, front + 0.2), run = (A - z0) / bays, z = z0 + (i + 0.5) * run, name = stationScreens[(i + (s > 0 ? 2 : 0)) % stationScreens.length];
    const at = placeAt(s * (W - 1.02), dais, z, -s * Math.PI / 2);
    const depth = Math.min(1.3, run * 0.72);
    structure.add(box(depth, 0.78, 0.5), at(0, 0.39, -0.75), fit);
    structure.add(box(depth + 0.06, 0.05, 0.58), at(0, 0.82, -0.72, { rx: -0.2 }), dark);
    structure.add(box(depth, 0.03, 0.02), at(0, 0.66, -0.495), stripe);
    structure.add(box(depth + 0.1, 0.95, 0.05), at(0, 1.5, -0.99), frame);
    holograms.add(screen(name, depth * 0.92, Math.min(0.85, depth * 0.92)), at(0, 1.5, -0.93));
    holograms.add(screen('keys', depth * 0.7, 0.3), at(0, 0.9, -0.72, { rx: -1.2 }));
    instruments[name] ??= V(s * (W - 0.09), dais + 1.5, z);
    if (spec.seated) chair(at);
  }

  // --- The commanding officer's place: a console ahead, a rail and a pane of glass either side of it with a
  // display at either hand, then the steps down into the pit, then a solid rail to the wall.
  const D = 1.6 * k, C = 0.7 * k, railZ = front + 0.12, railY = dais + 0.98;
  structure.add(box(2 * C - 0.1, 0.58, 0.34), { y: dais + 0.29, z: front + 0.2 }, fit);
  structure.add(box(2 * C, 0.05, 0.46), { y: dais + 0.62, z: front + 0.2, rx: 0.22 }, dark);
  structure.add(box(2 * C - 0.1, 0.04, 0.02), { y: dais + 0.46, z: front + 0.375 }, stripe);
  for (const s of [-1, 1]) {
    holograms.add(screen('keys', 0.5 * k, 0.26), { x: s * 0.33 * k, y: dais + 0.7, z: front + 0.22, rx: -1.3 });
    structure.add(box(D - C, 0.06, 0.08), { x: s * (D + C) / 2, y: railY, z: railZ }, frame);
    trims.add(box(D - C - 0.1, 0.012, 0.012), { x: s * (D + C) / 2, y: railY - 0.045, z: railZ + 0.045 }, scale(lamp, 0.3));
    for (const x of [C + 0.03, D]) structure.add(box(0.06, 0.98, 0.07), { x: s * x, y: dais + 0.49, z: railZ }, frame);
    for (const y of [0.34, 0.66]) structure.add(box(D - C - 0.06, 0.03, 0.03), { x: s * (D + C) / 2, y: dais + y, z: railZ }, frame);
    // The steps.
    const stepW = Math.min(1.0, W - D - 0.5);
    for (const i of [1, 2]) {
      const z = front - 0.3 * (3 - i) + 0.15;
      structure.add(box(stepW, (pit * i) / 3, 0.3), { x: s * (D + stepW / 2), y: deck + (pit * i) / 6, z }, scale(floor, 1.3));
      trims.add(box(stepW, 0.02, 0.025), { x: s * (D + stepW / 2), y: deck + (pit * i) / 3 + 0.008, z: z - 0.14 }, scale(lamp, 0.5));
    }
    const rest = W - D - stepW;
    if (rest > 0.2) {
      structure.add(box(rest, 0.98, 0.12), { x: s * (W - rest / 2), y: dais + 0.49, z: railZ }, fit);
      trims.add(box(rest - 0.1, 0.012, 0.012), { x: s * (W - rest / 2), y: railY - 0.045, z: railZ + 0.065 }, scale(lamp, 0.3));
    }
  }
  const hand: [ScreenName, number][] = [['status', -1], ['target', 1]];
  for (const [name, s] of hand) {
    const x = s * 1.3 * k, y = railY + 0.036, z = railZ + 0.03, size = 0.385 + 0.1 * k;
    // Place the layers in the panel's own tilted frame. A world-space offset
    // would let its screen and the bezel intersect when viewed from the side.
    const rx = -0.4, ry = -s * 0.57, at = placeAt(x, y, z, ry);
    const layer = (u: number, v: number, normal: number): Pose =>
      at(u, v * Math.cos(rx) - normal * Math.sin(rx), v * Math.sin(rx) + normal * Math.cos(rx), { rx });
    structure.add(casting(size + 0.123, size + 0.091, 0.1, 0.056), layer(0, 0, -0.038), metal);
    structure.add(casting(size + 0.074, size + 0.041, 0.03, 0.02), layer(0, 0, 0.018), seam);
    screens.add(screen(name, size, size), layer(0, 0, 0.035));
    for (const side of [-1, 1]) {
      const u = side * (size / 2 + 0.019);
      for (let j = -5; j <= 5; j++) {
        trims.add(new THREE.PlaneGeometry(0.01, 0.02), layer(u, j * 0.035, 0.035), j === 5 ? haptic : scale(plotInk, j < 0 ? 0.25 : 0.78));
      }
      structure.add(box(0.072, 0.038, 0.046), layer(side * size * 0.3, -(size / 2 + 0.029), 0.006), fit);
    }
    instruments[name] = V(x, y, z);
  }

  // Recessed keypad deck and rotary selectors on the captain's console.
  structure.add(casting(0.155 * k, 0.312, 0.066, 0.03), { y: dais + 0.677, z: front + 0.22, rx: -1.3 }, fit);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = sign * k * 0.633, y = dais + 0.691 - i * 0.019, z = front + 0.145 + i * 0.086;
      structure.add(new THREE.CylinderGeometry(0.031, 0.036, 0.046, 9), { x, y, z, rx: 0.22 }, metal);
      trims.add(new THREE.CircleGeometry(0.016, 9), { x, y: y + 0.024, z: z + 0.006, rx: -1.35 }, i === 0 ? haptic : plotInk);
    }
    structure.add(box(0.045, 0.055, 0.362), { x: sign * (C - 0.015), y: dais + 0.672, z: front + 0.21, rx: 0.22 }, metal);
    trims.add(box(0.015, 0.006, 0.252), { x: sign * (C - 0.015), y: dais + 0.704, z: front + 0.21, rx: 0.22 }, plotInk);
  }

  const group = new THREE.Group();
  group.name = `bridge:${spec.tier}:${spec.faction}`;
  const add = (mesh: THREE.Mesh | undefined, order: number): void => { if (mesh) { mesh.renderOrder = order; group.add(mesh); } };
  add(structure.mesh(materials.structure, 'structure'), 0);
  add(lights.mesh(materials.lights, 'lights'), 1);
  add(trims.mesh(materials.trims, 'trims'), 1);
  add(screens.mesh(materials.screens, 'screens'), 2);
  add(glass.mesh(materials.glass, 'glass'), 3);
  add(display.mesh(materials.display, 'display'), 4);
  add(holograms.mesh(materials.holograms, 'holograms'), 5);
  return {
    group, spec, instruments, panes, display: shown,
    lamps: { room: V(0, top - 0.5, -0.2), helm: V(0, sill + 0.4, -F + 1.2), plot: V(0, plotY + 0.45, plotZ), windows: V(0, 0.3, -F + 0.6), ...lamps },
  };
}
