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

type Section = readonly (readonly [number, number])[];

/** A swept, pressed rib in its own XY plane. Each station shares the same
 * cross section, measured in metres along the path normal and out toward the
 * observer. The bevels share normals along the bend, but break at each fold.
 * The two buried ends and the face against the bulkhead need no triangles. */
function pressing(path: Section, profile: Section): THREE.BufferGeometry {
  const positions: number[] = [], uv: number[] = [], index: number[] = [];
  const left = path.map((_, i) => {
    const [ax, ay] = path[Math.max(0, i - 1)], [bx, by] = path[Math.min(path.length - 1, i + 1)];
    const n = Math.hypot(bx - ax, by - ay);
    return [(ay - by) / n, (bx - ax) / n];
  });
  for (let j = 1; j < profile.length; j++) {
    let distance = 0;
    for (let i = 0; i < path.length; i++) {
      const [x, y] = path[i], [nx, ny] = left[i];
      if (i) distance += Math.hypot(x - path[i - 1][0], y - path[i - 1][1]);
      const k = positions.length / 3;
      for (let h = j - 1; h <= j; h++) {
        const [width, depth] = profile[h];
        positions.push(x + nx * width, y + ny * width, depth);
        uv.push(distance / TILE, width / TILE + 0.25);
      }
      if (i) index.push(k - 2, k, k - 1, k - 1, k, k + 1);
    }
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  g.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  g.setIndex(index);
  g.computeVertexNormals();
  return g;
}

/** Extruded strip in a recess. An inlay needs only its top surface. */
const inlay = (path: Section, offset: number, depth: number, width: number) =>
  pressing(path, [[offset - width / 2, depth], [offset + width / 2, depth]]);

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
  // A pressure door set inside three concentric seals. Its light follows
  // the ship's alarm state. Every hatch and jamb faces into the room.
  const aft = placeAt(0, dais, A, Math.PI);
  const { style, modules } = spec.frame;
  const round = style === 'crescent' || style === 'lens';
  const trim = scale(wall, 2.15);
  const throat: Section = [
    [-0.66, -0.07], [-0.88, 0.27], [-0.92, 0.46], [-0.92, 1.86],
    [-0.88, 2.06], [-0.68, 2.31], [-0.51, 2.37], [0.51, 2.37],
    [0.68, 2.31], [0.88, 2.06], [0.92, 1.86], [0.92, 0.46], [0.88, 0.27], [0.66, -0.07],
  ];
  structure.add(casting(1.94, 2.45, 0.07, 0.31), aft(0, 1.2, 0.025), metal);
  structure.add(pressing(throat, [[-0.118, 0.04], [-0.105, 0.212], [0.106, 0.212], [0.185, 0.1], [0.185, 0]]), aft(0, 0, 0), dark);
  structure.add(inlay(throat, 0.043, 0.214, 0.116), aft(0, 0, 0), trim);
  lights.add(inlay(throat, -0.064, 0.216, 0.017), aft(0, 0, 0), lamp);
  holograms.add(screen('spill', 1.85, 0.332), aft(0, 2.364, 0.223));
  const seal: Section = [[0, 0], [0, 0.52], [0.14, 0.66], [0.14, 0.85], [-0.14, 1.13],
    [-0.14, 1.53], [0, 1.67], [0, 2.35]];
  structure.add(inlay(seal, 0, 0.07, 0.013), aft(0, 0, 0), seam);
  structure.add(new THREE.CircleGeometry(0.342, 28), aft(0, 1.22, 0.081), dark);
  structure.add(new THREE.RingGeometry(0.273, 0.319, 28), aft(0, 1.22, 0.083), stripe);
  holograms.add(screen('lock', 0.51, 0.51), aft(0, 1.22, 0.086));
  structure.add(new THREE.PlaneGeometry(0.66, 0.19), aft(0, 1.873, 0.078), frame);
  holograms.add(screen('deck', 0.542, 0.271), aft(0, 1.87, 0.082));
  holograms.add(screen('plate', 1.68, 0.28), aft(0, 2.83, 0.14));
  structure.add(casting(1.94, 0.35, 0.1, 0.09), aft(0, 2.83, 0.054), frame);
  for (const side of [-1, 1]) {
    const run = W - 1.18;
    holograms.add(screen('spill', 1.92, 0.238), aft(side * 0.853, 1.158, 0.221, { rz: Math.PI / 2 }));

    const buttress: Section = [[side * 1.55, -0.06], [side * 1.55, 0.15], [side * 1.33, 0.55],
      [side * 1.28, 0.81], [side * 1.28, 1.89], [side * 1.37, 2.24],
      [side * 1.54, 2.61], [side * 1.90, 2.99], [side * 2.02, 3.19], [side * 2.22, top - dais]];
    structure.add(pressing(buttress, [[-0.19, 0], [-0.105, 0.304], [0.105, 0.304], [0.19, 0]]), aft(0, 0, 0), metal);
    structure.add(inlay(buttress, 0, 0.308, 0.094), aft(0, 0, 0), frame);
    trims.add(inlay(buttress.slice(2, 8), 0, 0.312, 0.021), aft(0, 0, 0), plotInk);
    structure.add(casting(run, 1.5, 0.105, 0.24), aft(side * (W - run / 2), 1.24, 0.052), dark);
    structure.add(casting(run - 0.12, 0.84, 0.07, 0.14), aft(side * (W - run / 2), 1.33, 0.113), metal);
    for (const y of [0.6, 2.19]) trims.add(new THREE.PlaneGeometry(run - 0.5, 0.019), aft(side * (1.59 + (run - 0.5) / 2), y, 0.11), scale(plotInk, 0.6));
    for (let i = 0; i < 5; i++) {
      structure.add(new THREE.PlaneGeometry(0.051, 0.72), aft(side * (1.91 + 0.108 * i), 1.33, 0.153, { rz: side * 0.24 }), i === 2 ? stripe : dark);
    }
    structure.add(new THREE.PlaneGeometry(0.83, 0.18), aft(side * 0.54, 1.22, 0.071), stripe);
    structure.add(new THREE.PlaneGeometry(1.15, 0.4), aft(side * 0.575, 0.004, 0.202, { rx: -Math.PI / 2 }), frame);
  }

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
  holograms.add(screen('spill', N * 1.58, 0.278), { y: brow + 0.014, z: -F + 0.339 });
  holograms.add(screen('plate', plateW, plateW / 6), { y: headY - 0.01, z: -F + 0.25 });
  instruments.plate = V(0, headY - 0.01, -F + 0.25);

  // Each navy builds its forward gantry and the small console guards from the
  // same fittings. All pieces are baked into the existing room batches.
  const gantry = (at: Place, span: number, sign: number): void => {
    const width = span - 0.09, step = width / modules;
    const edge = style === 'crescent' || style === 'lens' ? 0.123 : 0.052;
    structure.add(casting(span, 0.307, 0.108, edge), at(0, 0, 0.028), dark);
    structure.add(casting(width, 0.212, 0.03, edge * 0.65), at(0, 0, 0.086), seam);
    if (style === 'crescent') {
      // Swept, interleaved light guides curving out from the centreline.
      for (let i = 0; i < modules; i++) {
        const curve = new THREE.CatmullRomCurve3(Array.from({ length: 5 }, (_, n) => {
          const a = n * Math.PI / 4;
          return V(sign * (n - 2) * (width - 0.16) / 4, -0.073 * Math.cos(a) + 0.025 * Math.sin(a) * (i - 1), 0.134 + 0.03 * i);
        }));
        trims.add(new THREE.TubeGeometry(curve, 10, 0.016, 4), at(0, 0, 0), i ? haptic : lamp);
      }
      return;
    }
    if (style === 'duct') {
      for (let j = 0; j < modules; j++) {
        const y = (j - (modules - 1) / 2) * 0.068;
        structure.add(new THREE.CylinderGeometry(0.032, 0.032, width - 0.10, 8, 1, true), at(0, y, 0.142, { rz: Math.PI / 2 }), j % 2 ? metal : stripe);
        trims.add(new THREE.PlaneGeometry(width - 0.17, 0.009), at(0, y + 0.01, 0.174), j ? scale(plotInk, 0.6) : haptic);
      }
      for (const side of [-1, 1]) for (const offset of [0.06, 0.21]) {
        structure.add(casting(0.064, 0.238, 0.09, 0.024), at(side * (width / 2 - offset), 0, 0.145), metal);
      }
      return;
    }
    for (let i = 0; i < modules; i++) {
      const x = sign * step * (i + 0.5 - modules / 2);
      if (style === 'spar') {
        structure.add(casting(step * 0.93, 0.164, 0.04, 0.03), at(x, 0, 0.106), metal);
        structure.add(box(step * 0.82, 0.088, 0.026), at(x, 0.008, 0.131), seam);
        for (let n = -1; n <= 1; n++) {
          trims.add(new THREE.PlaneGeometry(step * 0.17, 0.03), at(x + n * step * 0.237, 0.012, 0.146), n ? plotInk : lamp);
        }
      } else if (style === 'blade' || style === 'split') {
        const blade = style === 'blade', angle = sign * (blade ? -0.67 : (i % 2 ? -0.22 : 0.22));
        structure.add(casting(step * (blade ? 0.45 : 0.82), 0.26, 0.086, 0.042),
          at(x, 0.002, 0.135, { rz: angle }), blade ? stripe : metal);
        trims.add(box(blade ? 0.027 : step * 0.43, blade ? 0.234 : 0.041, 0.012),
          at(x, 0, 0.18, { rz: angle }), blade ? plotInk : haptic);
      } else if (style === 'lens') {
        const radius = Math.min(step * 0.4, i % 2 ? 0.119 : 0.084);
        structure.add(new THREE.RingGeometry(radius * 0.74, radius, 12), at(x, 0, 0.13), metal);
        trims.add(new THREE.RingGeometry(radius * 0.54, radius * 0.63, 12), at(x, 0, 0.14), plotInk);
        lights.add(new THREE.CircleGeometry(radius * 0.33, 10), at(x, 0, 0.15), lamp);
      } else if (style === 'lattice') {
        const rz = Math.atan2(step, 0.215) * (i % 2 ? -1 : 1);
        structure.add(box(0.045, Math.hypot(step, 0.215), 0.032), at(x, 0, 0.125, { rz }), metal);
        trims.add(box(0.017, Math.hypot(step, 0.215) * 0.8, 0.012), at(x, 0, 0.147, { rz }), haptic);
      } else {
        structure.add(casting(step * 0.72, 0.234, 0.09, 0.073), at(x, 0, 0.128), stripe);
        trims.add(box(0.079, 0.102, 0.012), at(x, -0.009, 0.179, { rz: Math.PI / 4 }), haptic);
      }
    }
  };

  for (const sign of [-1, 1]) {
    const length = N - plateW / 2 - 0.12;
    const at = placeAt(sign * (plateW / 2 + 0.035 + length / 2), headY, -F + 0.245, 0);
    gantry(at, length, sign);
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
    structure.add(new THREE.PlaneGeometry(bowRun * 0.78, 0.082), fascia(0, 0.022, 0.081), seam);
    lights.add(new THREE.PlaneGeometry(bowRun * 0.63, 0.028), fascia(0, 0.022, 0.095), lamp);
    for (const j of [-1, 1]) {
      trims.add(new THREE.PlaneGeometry(0.115, 0.025), fascia(j * bowRun * 0.358, 0.022, 0.094), haptic);
    }
    // The canopy is carried by two continuous swept collars. Keep the
    // inside lip clear of the projected forward glass on every deck size.
    const lean = style === 'blade' ? 0.088 : style === 'split' ? 0.064 : round ? 0.022 : 0.042;
    const slope = (W - N) / (F - S);
    // The glass rakes sharply back on a frigate. Put the collar on this
    // side of that plane without bringing its inner edge into the bow view.
    const setback = Math.min(0.795 * F, (N + F * slope - 0.336) / (0.898 + lean + slope));
    const arch: Section = [
      [0.708, (top + 0.16) / setback], [0.74, 0.565], [0.785, 0.5], [0.816, 0.46],
      [0.844 + lean * 0.32, 0.403], [0.877 + lean * 0.54, 0.326], [0.890 + lean * 0.74, 0.231],
      [0.898 + lean, 0.049], [0.892 + lean, -0.119], [0.88 + lean * 0.89, -0.176],
      [0.85 + lean * 0.62, -0.231], [0.822 + lean * 0.28, -0.268], [0.771, -0.325],
      [0.748, -0.393], [0.752, (deck - 0.11) / setback],
    ].map(([u, v]) => [s * u * setback, v * setback]);
    const anchor = { z: -setback };
    const fairing: Section = [[-0.249, -0.14], [-0.20, 0.046], [-0.113, 0.103], [0.113, 0.103], [0.20, 0.046], [0.249, -0.14]];
    structure.add(pressing(arch, fairing), anchor, metal);
    structure.add(inlay(arch, 0, 0.106, 0.188), anchor, frame);
    structure.add(inlay(arch, 0, 0.109, 0.087), anchor, stripe);
    // Continuous dark gasket, broken light guides and a recessed bank of
    // louvres. The trim is self-lit even when a hit trips the ceiling lights.
    const cove: Section = [[-0.116, 0.103], [-0.093, 0.139], [-0.057, 0.139], [-0.042, 0.103]];
    structure.add(pressing(arch, s > 0 ? cove : cove.map(([x, z]) => [-x, z] as const).reverse()), anchor, trim);
    for (const [a, b] of [[1, 7], [8, 13]]) {
      trims.add(inlay(arch.slice(a, b), -s * 0.074, 0.142, 0.014), anchor, a === 1 ? plotInk : haptic);
      lights.add(inlay(arch.slice(a, b), s * 0.069, 0.11, 0.009), anchor, lamp);
    }
    for (const i of [3, 7, 10]) {
      const [px, py] = arch[i];
      const [ax, ay] = arch[i - 1], [bx, by] = arch[i + 1];
      const at = { x: px, y: py, z: anchor.z + 0.148, rz: Math.atan2(ax - bx, by - ay) };
      structure.add(casting(0.242, i === 7 ? 0.42 : 0.14, 0.096, 0.045), at, i === 7 ? dark : metal);
      if (i === 7) holograms.add(screen('spill', 0.475, 0.216), { ...at, z: at.z + 0.057, rz: Math.PI / 2 });
      if (i === 7) for (let j = -3; j <= 3; j++) {
        trims.add(new THREE.PlaneGeometry(0.088, 0.012), { ...at, y: py + j * 0.044, z: at.z + 0.052 }, j === 3 ? haptic : scale(plotInk, 0.22));
      }
    }
    // The post at the shoulder, where the glass ends and the wall begins.
    structure.add(box(0.26, top + 0.06 - deck, 0.3), { x: s * W, y: (top + 0.06 + deck) / 2, z: -S }, frame);
    glass.add(new THREE.PlaneGeometry(bowRun, pane), { x, y: paneY, z, ry });
    panes.push([V(s * N, sill, -F), V(s * W, sill, -S), V(s * W, brow, -S), V(s * N, brow, -F)]);
    // Suspended flank projectors sit just inside a 4:3 field of view. Their
    // support hardware rises to the overhead on the *outside* of the readout
    // and leaves the horizon and the corners of the forward glass clear.
    const offset = setback - 0.48;
    const pad = 0.13 * offset;
    const hanger = placeAt(s * offset * 0.764, offset * 0.414, -offset, -s * 0.636);
    const pod = (u: number, v: number, n: number, turn: Pose = {}): Pose => hanger(s * u * pad, v * pad, n * pad, turn);
    // A smoked backplate shields the amber text from the canopy lamps
    // and reflected starlight. Offset in the screen's tilted frame.
    const tilt = 0.316;
    structure.add(casting(1.09 * pad, 1.09 * pad, 0.06 * pad, 0.051 * pad),
      pod(0, 0.046 * Math.sin(tilt), -0.046 * Math.cos(tilt), { rx: tilt }), seam);
    holograms.add(screen(s < 0 ? 'power' : 'comms', pad, pad), pod(0, 0, 0, { rx: tilt }));
    // Coordinates on this end of the bridge follow the mounting rails, not
    // the tilted touch surface. The plate springs from the upper edge.
    const mounting = (u: number, v: number, n: number): P3 => {
      const p = pod(u, v, n);
      return [p.x!, p.y!, p.z!];
    };
    const strut = (a: P3, b: P3, w: number, h: number, colour: Rgb, part = structure): void =>
      part.add(beam(mounting(...a), mounting(...b), w * pad, h * pad), {}, colour);
    const curve = (points: P3[], radius: number, colour: Rgb, part = structure): void => {
      const path = new THREE.CatmullRomCurve3(points.map((p) => V(...mounting(...p))));
      part.add(new THREE.TubeGeometry(path, 10, radius * pad, 4), {}, colour);
    };
    const cap = (u: number, v: number, w: number, h: number, colour: Rgb, n = 0.14): void => {
      structure.add(casting(w * pad, h * pad, pad * 0.17, Math.min(0.06, h * 0.28) * pad), pod(u, v, n), colour);
    };
    // A common saddle carries the projector in front of the rib. Keep the
    // supports behind the glass and over its top edge for a clear readout.
    const socket = mounting(0.25, 0.65, 0.02);
    structure.add(beam(socket, [arch[2][0], arch[2][1], anchor.z + 0.046], pad * 0.35, pad * 0.17), {}, metal);
    // Eight mounting systems: exposed cabling, cantilevered blades,
    // optical gimbals, plated gantries and continuous curved fairings.
    if (style === 'crescent' || style === 'duct') {
      const pipes = style === 'duct';
      const path: P3[] = pipes
        ? [[0.61, -0.18, 0], [0.69, 0.42, 0.1], [0.44, 0.74, 0.14], [-0.13, 0.91, 0.15], [-0.19, 1.7, 0.04]]
        : [[0.67, -0.36, -0.08], [0.743, 0.41, 0.11], [0.442, 0.813, 0.15], [-0.52, 1.23, 0.2], [-0.83, 1.7, 0.1]];
      curve(path, pipes ? 0.072 : 0.118, metal);
      curve(path.map(([u, v, n]) => [u + (pipes ? 0.023 : 0), v, n + (pipes ? 0.063 : 0.111)]), 0.02, plotInk, trims);
      if (pipes) {
        curve(path.map(([u, v, n]) => [u + 0.127, v + 0.055, n]), 0.049, stripe);
        for (const j of [0.01, 0.35]) cap(0.712, j, 0.317, 0.086, metal);
      }
      strut([-0.41, 0.562, 0.165], [0.652, 0.562, 0.165], 0.115, 0.072, dark);
    } else if (style === 'blade' || style === 'vault') {
      const blades = style === 'blade';
      for (let i = 0; i < 3; i++) {
        const x = i * 0.39 - 0.38, offset = blades ? 0.44 : 0.09;
        const y = 0.635 + (blades ? 0.11 * (2 - i) : 0.21 * (i % 2));
        strut([x + offset, 1.71, 0.02], [x, y, 0.136], 0.201, 0.182, i === 1 ? stripe : metal);
        strut([x + offset * 0.75, 1.53, 0.158], [x, y + 0.049, 0.247], 0.028, 0.032, i === 1 ? haptic : plotInk, trims);
      }
      cap(0.07, 0.617, 1.15, 0.215, dark);
      strut([0.585, 0.594, 0.13], [0.81, -0.31, -0.094], 0.133, 0.123, stripe);
    } else if (style === 'lens') {
      strut([0, 1.77, 0], [0, 0.74, 0.12], 0.35, 0.25, dark);
      cap(0, 0.595, 1.04, 0.15, dark);
      structure.add(new THREE.CylinderGeometry(0.338 * pad, 0.387 * pad, 0.28 * pad, 14), pod(0, 0.916, 0.13, { rx: Math.PI / 2 }), metal);
      for (let i = 0; i < 3; i++) {
        const r = (0.101 + i * 0.089) * pad;
        trims.add(new THREE.RingGeometry(r, r + 0.027 * pad, 18), pod(0, 0.916, 0.272), i === 1 ? lamp : plotInk);
      }
    } else {
      const split = style === 'split', triangular = style === 'lattice';
      const half = split ? 0.4 : 0.33, spread = triangular ? -0.414 : split ? 0.36 : 0;
      for (const side of [-1, 1]) {
        const topX = side * (half + spread), x = side * half;
        strut([topX, 1.71, 0.036], [x, 0.623, 0.15], split ? 0.25 : 0.15, 0.166, split ? wall : dark);
        strut([topX, 1.67, 0.124], [x, 0.684, 0.232], 0.034, 0.039, split ? haptic : plotInk, trims);
      }
      cap(0, 0.645, 1.18, 0.258, split ? metal : frame);
      cap(0, 0.681, 0.984, 0.129, stripe, 0.146);
      for (let i = 0; i < modules; i++) {
        trims.add(new THREE.PlaneGeometry(0.6 * pad / modules, 0.038 * pad),
          pod((i - (modules - 1) / 2) * 0.787 / modules, 0.68, 0.24), split ? haptic : lamp);
      }
    }
  }

  // The watch stations share a swept vault with the overhead. Bay spacing
  // follows the usable deck width so a frame cannot run through a display.
  const bays = spec.stations, z0 = Math.max(-S, front + 0.2), bay = (A - z0) / bays;
  const archReach = round ? 0.85 : style === 'blade' ? 0.34 : 0.57;
  for (const side of [-1, 1]) {
    const path: Section = [
      [side * (W - 0.27), dais - 0.14], [side * (W - 0.27), dais + 0.27],
      [side * (W - 0.146), dais + 0.65], [side * (W - 0.146), knee - 0.506],
      [side * (W - 0.207), knee - 0.284], [side * (W - 0.335), knee - 0.044],
      [side * (Wc - 0.098), top - 0.404], [side * (Wc - 0.246), top - 0.261],
      [side * (Wc - 0.442), top - 0.149], [side * (Wc - 0.658 - archReach), top - 0.066],
      [side * 0.195, top - 0.066],
    ];
    const section: Section = [[-0.118, -0.137], [-0.118, 0.07], [-0.072, 0.127], [0.072, 0.127], [0.118, 0.07], [0.118, -0.137]];
    const profile = pressing(path, section);
    // A second face closes the back of the rib when looking aft. Use the
    // same tangent at every station so both sides meet without a sliver.
    const back = inlay(path, 0, 0.137, 0.236).rotateY(Math.PI);
    for (let i = 0; i <= bays; i++) {
      const z = i === 0 ? -S + 0.117 : z0 + i * bay - (i === bays ? 0.14 : 0);
      structure.add(profile.clone(), { z }, i === 0 ? dark : metal);
      structure.add(back.clone(), { z }, dark);
      // Carry the light across the narrow face visible from the command deck.
      const inside = side * 0.12;
      trims.add(pressing(path.slice(2, 9), [[inside, side * 0.012], [inside, -side * 0.039]]), { z }, scale(plotInk, 0.45));
      trims.add(inlay(path.slice(2, 9), side * 0.018, 0.129, 0.014), { z }, scale(plotInk, 0.87));
      lights.add(inlay(path.slice(4, 10), side * 0.018, 0.139, 0.022).rotateY(Math.PI), { z }, lamp);
    }
    profile.dispose();
    back.dispose();
    // Inset monitoring bays flow up into a backlit ceiling recess.
    const surf = placeAt(side * W, 0, 0, -side * Math.PI / 2);
    for (let j = 0; j < bays; j++) {
      const z = z0 + (j + 0.5) * bay;
      const center = side * z;
      const span = bay - 0.245;
      structure.add(casting(span, 0.868, 0.114, 0.153), surf(center, knee - 0.71, 0.076), dark);
      structure.add(new THREE.PlaneGeometry(span * 0.83, 0.2), surf(center, knee - 0.86, 0.14), stripe);
      holograms.add(screen('spill', span * 1.04, 0.324), surf(center, knee - 0.568, 0.154));
      holograms.add(screen('deck', 0.47, 0.235), surf(center, knee - 0.86, 0.15));
      for (let m = -1; m <= 1; m++) {
        const x = center + m * span * 0.264;
        structure.add(new THREE.PlaneGeometry(span * 0.192, 0.124), surf(x, knee - 0.574, 0.141), seam);
        lights.add(new THREE.PlaneGeometry(span * 0.145, 0.035), surf(x, knee - 0.568, 0.146), lamp);
      }
    }
    structure.add(new THREE.CylinderGeometry(0.054, 0.054, A + S - 0.3, 8, 1, true),
      { x: side * (W - 0.146), y: knee - 0.168, z: (A - S) / 2, rx: Math.PI / 2 }, stripe);
    const ceilingRun = A + F - 1.2, trackX = side * Math.min(0.62 * k, N * 0.4);
    lights.add(new THREE.PlaneGeometry(0.097, ceilingRun), { x: trackX, y: top + 0.038, z: (A - F) / 2 + 0.2, rx: Math.PI / 2 }, lamp);
    trims.add(new THREE.PlaneGeometry(0.031, A - front - 0.4), { x: side * (W - 0.72), y: dais + 0.012, z: (A + front) / 2, rx: -Math.PI / 2 }, scale(lamp, 0.42));
  }
  structure.add(box(0.5 * k, 0.12, A + F - 0.9), { y: top + 0.01, z: (A - F) / 2 + 0.25 }, frame);

  // --- A chair, facing −z in its own frame. Its seat is empty: the owner had the crew taken off every bridge
  // (18 Dec 2026), because figures drawn one way were wrong for each navy in a different way.
  const chair = (at: Place): void => {
    structure.add(box(0.5, 0.1, 0.48), at(0, 0.47, 0), fit);
    structure.add(box(0.48, 0.62, 0.09), at(0, 0.82, 0.27), fit);
    structure.add(casting(0.454, 0.54, 0.045, 0.068), at(0, 0.835, 0.33), dark);
    structure.add(new THREE.PlaneGeometry(0.32, 0.147), at(0, 0.862, 0.356), seam);
    for (let i = 0; i < 4; i++) structure.add(new THREE.PlaneGeometry(0.264, 0.012), at(0, 0.81 + i * 0.03, 0.365), metal);
    structure.add(new THREE.PlaneGeometry(0.4, 0.03), at(0, 1.0, 0.358), stripe);
    trims.add(new THREE.PlaneGeometry(0.145, 0.009), at(0, 1.0, 0.366), plotInk);
    for (const s of [-1, 1]) {
      structure.add(box(0.06, 0.215, 0.062), at(s * 0.253, 0.6, 0.072), dark);
      structure.add(box(0.066, 0.056, 0.331), at(s * 0.253, 0.73, 0.02), fit);
    }
    structure.add(new THREE.CylinderGeometry(0.07, 0.15, 0.42, 8, 1, true), at(0, 0.21, 0), frame);
  };

  // --- The tactical plot: a projector standing in the pit before the commanding officer, the plot in the air
  // over it, a band of figures running round the plot's edge, and the light the projector throws up under it.
  const R = spec.plotRadius, plotZ = front - 0.45 - R, plotY = plotZ * 0.389, lens = deck + 0.62, lean = 0.215, tilt = -Math.PI / 2 + lean;
  structure.add(new THREE.CylinderGeometry(R * 0.72, R * 0.84, 0.5, 24, 1, true), { y: deck + 0.25, z: plotZ }, fit);
  structure.add(new THREE.CylinderGeometry(R * 0.92, R * 0.92, 0.1, 24), { y: deck + 0.55, z: plotZ }, frame);
  structure.add(new THREE.CylinderGeometry(R * 0.56, R * 0.66, 0.05, 24), { y: lens - 0.01, z: plotZ }, scale(fit, 0.5));
  trims.add(new THREE.RingGeometry(R * 0.88 - 0.02, R * 0.88 + 0.02, 40), { y: deck + 0.605, z: plotZ, rx: -Math.PI / 2 }, plotInk);
  trims.add(new THREE.RingGeometry(R * 0.5 - 0.014, R * 0.5 + 0.014, 32), { y: lens + 0.02, z: plotZ, rx: -Math.PI / 2 }, scale(plotInk, 0.8));
  trims.add(new THREE.RingGeometry(R + 0.308, R + 0.332, 40), { y: deck + 0.012, z: plotZ, rx: -Math.PI / 2 }, scale(lamp, 0.35));
  for (let i = 0; i < 8; i++) {
    const a = (i + 0.5) * Math.PI / 4;
    trims.add(new THREE.PlaneGeometry(0.05, 0.16), { x: Math.sin(a) * R * 0.74, y: deck + 0.612, z: plotZ + Math.cos(a) * R * 0.74, ry: a, rx: -Math.PI / 2 }, scale(haptic, 0.8));
  }
  holograms.add(onAtlas(new THREE.CylinderGeometry(R * 0.96, R * 0.46, plotY - lens - 0.04, 32, 1, true), 'beam'), { y: (plotY + lens) / 2, z: plotZ });
  holograms.add(screen('plot', R * 2, R * 2), { y: plotY, z: plotZ, rx: tilt });
  for (const half of [0, 1]) holograms.add(onAtlas(new THREE.CylinderGeometry(R * 1.05, R * 1.05, 0.15 * k, 24, 1, true, half * Math.PI, Math.PI), 'band'), { y: plotY - 0.02, z: plotZ, rx: lean });
  trims.add(new THREE.RingGeometry(R - 0.006, R + 0.006, 48), { y: plotY, z: plotZ, rx: tilt }, scale(plotInk, 0.7));
  instruments.plot = V(0, plotY, plotZ);
  // Paired collimators and segmented emitter tracks surround the volumetric plot.
  for (const sign of [-1,1]) {
    const x = sign*R*1.035;
    structure.add(casting(R*.082, R*.225, R*.09, .018), {x, y:plotY-.03,z:plotZ},dark);
    trims.add(box(R*.034,R*.162,R*.014),{x,y:plotY-.03,z:plotZ+R*.049},haptic);
    for(let i=0;i<3;i++) {
      const a = Math.PI*(sign>0 ? .03 : 1.03)+i*.28;
      trims.add(new THREE.RingGeometry(R*1.023,R*1.053,6,1,a,.21),
        { y:plotY+.015,z:plotZ,rx:tilt },i===2?haptic:plotInk);
    }
  }

  // --- The helm under the windows: a shelf along the sill, a console and a seat for each of the helm, and their
  // displays in the air between them and the glass.
  // Break the shelf at the projector rather than shining a horizontal
  // strip through the tactical contacts in the middle of the table.
  const shelfWidth = N - R - 0.45;
  for (const side of [-1, 1]) {
    const x = side * (N - shelfWidth / 2 - 0.05);
    structure.add(box(shelfWidth, 0.5, 0.1), { x, y: sill - 0.3, z: -F + 0.86, rx: 0.5 }, dark);
    structure.add(box(shelfWidth, 0.09, 0.8), { x, y: sill - 0.05, z: -F + 0.4 }, fit);
    trims.add(box(shelfWidth * 0.92, 0.015, 0.02), { x, y: sill, z: -F + 0.79 }, scale(haptic, 0.52));
  }
  structure.add(box(2 * (N - shelfWidth), sill - deck, 0.035), { y: (sill + deck) / 2, z: -F + 0.017 }, seam);
  const helmX = Math.max(0.315 * F, R + 0.55), seats = spec.helms === 2 ? [-helmX, helmX] : [0];
  seats.forEach((x, i) => {
    const name: ScreenName = i === 0 ? 'helm' : 'guns', w = name === 'helm' ? 0.192 * F : 0.122 * F, h = name === 'helm' ? 0.096 * F : 0.122 * F;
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
    structure.add(new THREE.PlaneGeometry(1.05, 0.03), at(0, 0.8, -0.398), stripe);
    holograms.add(screen('keys', 0.7, 0.3), at(0, 1.05, -0.58, { rx: -1.15 }));
    trims.add(box(0.9, 0.02, 0.03), at(0, 1.0, -0.8), haptic);
    holograms.add(screen(name, 0.95, 0.62), at(0, 1.5, -0.78, { rx: -0.08 }));
    instruments[name] ??= V(wx + nx * 0.3, deck + 1.5, wz + nz * 0.3);
    if (j === 0) (s < 0 ? lamps.port : lamps.starboard).set(wx + nx * 0.9, deck + 1.5, wz + nz * 0.9);
  }

  // --- Crew stations down both walls of the upper deck: a desk, a tall display on the wall, a seat.
  for (const s of [-1, 1]) for (let i = 0; i < bays; i++) {
    const z = z0 + (i + 0.5) * bay, name = stationScreens[(i + (s > 0 ? 2 : 0)) % stationScreens.length];
    const at = placeAt(s * (W - 1.02), dais, z, -s * Math.PI / 2);
    const depth = Math.min(1.3, bay * 0.72);
    structure.add(box(depth, 0.78, 0.5), at(0, 0.39, -0.75), fit);
    structure.add(box(depth + 0.06, 0.05, 0.58), at(0, 0.82, -0.72, { rx: -0.2 }), dark);
    structure.add(new THREE.PlaneGeometry(depth, 0.03), at(0, 0.66, -0.49), stripe);
    structure.add(casting(depth + 0.056, 0.98, 0.08, 0.068), at(0, 1.5, -0.843), frame);
    holograms.add(screen(name, depth * 0.92, Math.min(0.85, depth * 0.92)), at(0, 1.5, -0.79));
    holograms.add(screen('keys', depth * 0.7, 0.3), at(0, 0.9, -0.72, { rx: -1.2 }));
    instruments[name] ??= V(s * (W - 0.23), dais + 1.5, z);
    if (spec.seated) chair(at);
  }

  // --- The commanding officer's place: a console ahead, a rail and a pane of glass either side of it with a
  // display at either hand, then the steps down into the pit, then a solid rail to the wall.
  const C = 0.7 * k, railZ = front + 0.015, railY = dais + 0.84;
  // Set the monitors by their angular size from the eye. A bigger deck shouldn't
  // move a panel out of view. Both screens must fit inside even a 4:3 frame.
  const distance = -railZ - 0.21, panelX = 0.641 * distance, size = 0.258 * distance;
  const D = Math.max(1.6 * k, panelX + 0.38);
  structure.add(casting(2 * C - 0.14, 0.65, 0.338, 0.134), { y: dais + 0.29, z: front + 0.2 }, fit);
  structure.add(casting(2 * C + 0.08, 0.51, 0.113, 0.08), { y: dais + 0.593, z: front + 0.2, rx: -1.35 }, dark);
  const lip: Section = [[-C - 0.012, 0.43], [-C + 0.11, 0.516], [-C + 0.38, 0.516], [-C + 0.44, 0.45],
    [C - 0.44, 0.45], [C - 0.38, 0.516], [C - 0.11, 0.516], [C + 0.012, 0.43]];
  structure.add(pressing(lip, [[-0.065, 0.291], [-0.048, 0.469], [0.036, 0.469], [0.079, 0.401]]),
    { y: dais, z: front }, metal);
  trims.add(inlay(lip, -0.014, 0.474, 0.012), { y: dais, z: front }, plotInk);
  structure.add(box(2 * C - 0.1, 0.04, 0.02), { y: dais + 0.46, z: front + 0.375 }, stripe);
  for (const s of [-1, 1]) {
    holograms.add(screen('keys', 0.5 * k, 0.26), { x: s * 0.33 * k, y: dais + 0.7, z: front + 0.22, rx: -1.3 });
    structure.add(box(D - C, 0.06, 0.08), { x: s * (D + C) / 2, y: railY, z: railZ }, frame);
    trims.add(box(D - C - 0.1, 0.012, 0.012), { x: s * (D + C) / 2, y: railY - 0.045, z: railZ + 0.045 }, scale(lamp, 0.3));
    for (const x of [C + 0.03, D]) structure.add(box(0.06, railY - dais, 0.07), { x: s * x, y: (dais + railY) / 2, z: railZ }, frame);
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
      structure.add(casting(rest, 0.98, 0.12, Math.min(0.132, rest / 3)), { x: s * (W - rest / 2), y: dais + 0.49, z: railZ }, fit);
      trims.add(box(rest - 0.1, 0.012, 0.012), { x: s * (W - rest / 2), y: railY - 0.045, z: railZ + 0.065 }, scale(lamp, 0.3));
    }
  }
  const hand: [ScreenName, number][] = [['status', -1], ['target', 1]];
  for (const [name, s] of hand) {
    const x = s * panelX, y = -0.415 * distance, z = -distance;
    // Place the layers in the panel's own tilted frame. A world-space offset
    // would let its screen and the bezel intersect when viewed from the side.
    const rx = -0.354, ry = -s * 0.545, at = placeAt(x, y, z, ry);
    const layer = (u: number, v: number, normal: number): Pose =>
      at(u, v * Math.cos(rx) - normal * Math.sin(rx), v * Math.sin(rx) + normal * Math.cos(rx), { rx });
    // The rail sits entirely behind the bevel. A short articulating mount
    // terminates in the *back* of the display, away from its active face.
    const socket = layer(0, 0, -0.07);
    structure.add(beam([s * (panelX + 0.11), railY, railZ], [socket.x!, socket.y!, socket.z!], 0.088, 0.075), {}, dark);
    structure.add(casting(size + 0.123, size + 0.091, 0.1, 0.056), layer(0, 0, -0.038), metal);
    structure.add(casting(size + 0.074, size + 0.041, 0.03, 0.02), layer(0, 0, 0.018), seam);
    screens.add(screen(name, size, size), layer(0, 0, 0.035));
    holograms.add(screen('spill', size * 1.26, 0.082), layer(0, size * 0.486, 0.039));
    for (const side of [-1, 1]) {
      const u = side * (size / 2 + 0.019);
      for (let j = -5; j <= 5; j++) {
        trims.add(new THREE.PlaneGeometry(0.01, 0.02), layer(u, j * 0.035, 0.035), j === 5 ? haptic : scale(plotInk, j < 0 ? 0.25 : 0.78));
      }
      structure.add(box(0.072, 0.038, 0.046), layer(side * size * 0.3, -(size / 2 + 0.029), 0.006), fit);
    }
    // Outer edge of each console is a service access. Keep every fitting
    // outside the display's active square, even at the compact helm.
    const access = (u: number, v: number, n: number): Pose => layer(s * u * size, v * size, n * size);
    const lug = (u: number, v: number, n: number): P3 => {
      const p = access(u, v, n);
      return [p.x!, p.y!, p.z!];
    };
    const rib = (a: P3, b: P3, width: number, colour: Rgb, part = structure): void =>
      part.add(beam(lug(...a), lug(...b), size * width, size * width * 0.76), {}, colour);
    if (style === 'crescent' || style === 'duct') {
      const smooth = style === 'crescent';
      const points: P3[] = smooth ? [[0.53, 0.52, -0.02], [0.692, 0.22, 0], [0.716, -0.13, 0], [0.52, -0.5, -0.02]]
        : [[0.55, 0.37, 0], [0.716, 0.315, 0], [0.727, -0.31, 0], [0.55, -0.364, 0]];
      const rail = new THREE.CatmullRomCurve3(points.map((p) => V(...lug(...p))));
      structure.add(new THREE.TubeGeometry(rail, 12, size * 0.068, 6), {}, metal);
      const groove = new THREE.CatmullRomCurve3(points.map(([u, v, n]) => V(...lug(u, v, n + 0.061))));
      trims.add(new THREE.TubeGeometry(groove, 10, size * 0.012, 4), {}, smooth ? plotInk : haptic);
      if (!smooth) for (const v of [-0.19, 0.19]) {
        structure.add(casting(size * 0.24, 0.037, 0.09, 0.014), access(0.693, v, 0), stripe);
      }
    } else if (style === 'blade' || style === 'vault') {
      for (const j of [-1, 0, 1]) {
        const v = j * 0.27;
        rib([0.59, v - 0.08, -0.06], [0.805, v + 0.081, -0.08], 0.148, j ? metal : stripe);
        rib([0.65, v - 0.043, 0.021], [0.782, v + 0.064, 0.008], 0.016, j ? plotInk : haptic, trims);
      }
    } else if (style === 'lens') {
      // An instrument pod with nested annular emitters.
      const radius = 0.177 * size;
      structure.add(casting(size * 0.38, size * 0.375, 0.08, radius * 0.65), access(0.696, -0.198, -0.037), dark);
      for (const r of [0.42, 0.79]) {
        trims.add(new THREE.RingGeometry(r * radius, (r + 0.08) * radius, 20), access(0.696, -0.198, 0.069), plotInk);
      }
    } else if (style === 'lattice') {
      for (let i = 0; i < 4; i++) {
        const u = i % 2 ? 0.755 : 0.593, v = -0.46 + i * 0.23;
        rib([u, v, 0], [1.348 - u, v + 0.23, 0], 0.067, wall);
        rib([u, v, 0.031], [1.348 - u, v + 0.23, 0.031], 0.018, haptic, trims);
      }
    } else {
      const split = style === 'split';
      const banks = split ? 2 : 1;
      for (let i = 0; i < banks; i++) {
        const v = split ? i * 0.463 - 0.231 : -0.012;
        structure.add(casting(0.185 * size, 0.838 * size / banks, 0.079, 0.036), access(0.663, v, -0.03), split ? metal : dark);
        trims.add(new THREE.PlaneGeometry(size * 0.019, 0.53 * size / banks), access(0.645, v, 0.072), split ? haptic : plotInk);
        for (const offset of [-0.087, 0, 0.087]) {
          trims.add(new THREE.PlaneGeometry(0.012, 0.014), access(0.687, v + offset, 0.074), offset ? scale(haptic, 0.27) : lamp);
        }
      }
    }
    instruments[name] = V(x, y, z);
  }

  // Recessed keypad deck and rotary selectors on the captain's console.
  structure.add(casting(0.155 * k, 0.312, 0.066, 0.03), { y: dais + 0.677, z: front + 0.22, rx: -1.3 }, fit);
  for (const sign of [-1, 1]) {
    for (let i = 0; i < 3; i++) {
      const x = sign * k * 0.633, y = dais + 0.691 - i * 0.019, z = front + 0.145 + i * 0.086;
      structure.add(new THREE.CylinderGeometry(0.031, 0.036, 0.046, 8), { x, y, z, rx: 0.22 }, metal);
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
