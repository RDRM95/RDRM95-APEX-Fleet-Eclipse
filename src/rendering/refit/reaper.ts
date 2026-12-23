import * as T from 'three';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

// The armour follows the existing hood and mantle. Each class has a different
// arrangement of facets, even when two of them share a mantle profile.
const graphite = [0x363b44, 0x444a55, 0x4c525c, 0x3f444c, 0x424853];
const shadow = 0x11151a,
  bevel = 0x646c76,
  oxide = 0x282e35;
const pale = 0x6691ad;
// Obsidian armour, with just enough separation to resolve adjacent plates
// under a single key light. The Axiom and auxiliary palettes stay independent.
const obsidian = [0x1d2028, 0x262b35, 0x323743, 0x232830, 0x2b2e38];

type Vertex = [number, number, number]; // along, across, relief
type Pigment = (colour: number, lit: boolean) => number[];

/**
 * A quad in the original loft is two triangles that need not be coplanar.
 * Split the new bevels at the very same diagonal. A bilinear approximation
 * would cut holes in the overlaid metal, especially on the round brow.
 */
class Facet {
  private readonly along: T.Vector3;
  private readonly across: T.Vector3;
  private readonly twist: T.Vector3;
  private readonly lift: T.Vector3;
  private readonly mirror: boolean;

  constructor(
    private readonly a: T.Vector3,
    b: T.Vector3,
    c: T.Vector3,
    d: T.Vector3,
    private readonly paint: Pigment,
    thickness: number,
    private readonly loftRange?: [number, number],
  ) {
    this.along = b.clone().sub(a);
    this.across = c.clone().sub(a);
    this.twist = d.clone().sub(c).sub(this.along);
    this.lift = d.clone().sub(a).cross(c.clone().sub(b)).setLength(thickness);
    this.mirror = a.x + b.x + c.x + d.x < 0;
  }

  patch(colour: number, outline: Vertex[], lit = false): void {
    const out = this.paint(colour, lit);
    let points: Vertex[] = this.mirror
      ? outline.map(([u, v, h]): Vertex => [u, 1 - v, h]).reverse()
      : outline;
    // The auxiliary loft runs around a ring first, along the hull second.
    // Work in the parent face so the bevels honour even a distant diagonal.
    if (this.loftRange) {
      const [a, b] = this.loftRange;
      points = points.map(([u, v, h]): Vertex => [v, a + (b - a) * u, h]).reverse();
    }
    const near: Vertex[] = [],
      far: Vertex[] = [];
    let previous = points[points.length - 1];
    let prevD = previous[0] + previous[1] - 1;
    for (const p of points) {
      const distance = p[0] + p[1] - 1;
      if (distance * prevD < 0) {
        const t = prevD / (prevD - distance);
        const u = previous[0] + (p[0] - previous[0]) * t;
        const cut: Vertex = [u, 1 - u, previous[2] + (p[2] - previous[2]) * t];
        near.push(cut);
        far.push(cut);
      }
      if (distance <= 0) near.push(p);
      if (distance >= 0) far.push(p);
      previous = p;
      prevD = distance;
    }
    for (const polygon of [near, far]) {
      if (polygon.length < 3) continue;
      const verts = polygon.map(([u, v, h]) =>
        this.a
          .clone()
          .addScaledVector(this.along, u)
          .addScaledVector(this.across, v)
          .addScaledVector(this.twist, Math.max(0, u + v - 1))
          .addScaledVector(this.lift, h),
      );
      for (let i = 1; i < verts.length - 1; i++) {
        for (const p of [verts[0], verts[i], verts[i + 1]]) out.push(p.x, p.y, p.z);
      }
    }
  }

  strip(colour: number, start: number, end: number, v: number, width: number, height: number, lit = false) {
    const cut = Math.min(width * 0.4, (end - start) * 0.18);
    this.patch(
      colour,
      [
        [start, v, height],
        [end, v, height],
        [end - cut, v + width, height],
        [start + cut, v + width, height],
      ],
      lit,
    );
  }

  /** Clipped ends and a shallow rolled lip. The broad faces remain graphite. */
  scale(colour: number, root: number, tip: number, width: number, skew: number) {
    const edge: Vertex[] = [
      [root, width, 0.08],
      [tip - 0.09, width, 0.08],
      [tip, 0.33, 0.08],
      [tip - skew, 1 - width, 0.08],
      [root + 0.1, 1 - width, 0.08],
      [root, 0.74, 0.08],
    ];
    const cap = edge.map(([u, v]): Vertex => [u * 0.91 + (root + tip) * 0.045, v * 0.88 + 0.06, 0.76]);
    for (let i = 0; i < edge.length; i++) {
      const j = (i + 1) % edge.length;
      this.patch(i === 0 || i === 1 ? bevel : i === 2 ? oxide : shadow, [edge[i], edge[j], cap[j], cap[i]]);
    }
    this.patch(colour, cap);
  }
}

// The brow segments get long, narrow rebates. Repeating their offsets across
// a shell makes the interrupted lines follow its leading edge as it wraps down.
function hood(face: Facet, row: number, lane: number, tint: number, light: number) {
  const root = row === 0 ? 0.07 : row === 4 ? 0.27 : 0.22;
  const tip = 0.9 - 0.018 * (lane % 3);
  face.scale(tint, root, tip, 0.047, 0.13);
  const field = lane % 3;
  if (field === 1) {
    // Centred recess with overlapping leaves and a narrow raised spine.
    face.patch(shadow, [
      [root + 0.09, 0.22, 0.91],
      [tip - 0.16, 0.22, 0.91],
      [tip - 0.1, 0.41, 0.91],
      [tip - 0.22, 0.77, 0.91],
      [root + 0.17, 0.77, 0.91],
    ]);
    const pitch = (tip - root - 0.34) / 5;
    for (let j = 0; j < 5; j++) {
      const u = root + 0.145 + j * pitch;
      face.patch(j % 2 ? 0x404952 : 0x343940, [
        [u, 0.26, 1.05],
        [u + pitch * 0.66, 0.26, 1.32],
        [u + pitch * 0.66 + 0.034, 0.68, 1.32],
        [u + 0.034, 0.68, 1.05],
      ]);
    }
    face.strip(bevel, root + 0.09, tip - 0.125, 0.164, 0.033, 1.02);
  } else {
    face.strip(oxide, root + 0.085, tip - 0.12, 0.23, 0.105, 0.93);
    face.strip(bevel, root + 0.12, tip - 0.17, 0.296, 0.027, 1.1);
    if (field === 0) {
      face.strip(shadow, root + 0.18, tip - 0.19, 0.65, 0.075, 0.94);
      face.strip(0x798491, root + 0.12, tip - 0.2, 0.55, 0.034, 0.94);
    }
    if (row >= 3 && field === 2) {
      // Short interrupted optics at the head. Harbinger retains amber.
      face.strip(light, root + 0.13, tip - 0.23, 0.236, 0.077, 1.15, true);
    } else if (row < 3 && field === 0) {
      face.strip(pale, tip - 0.29, tip - 0.125, 0.24, 0.047, 1.14, true);
    }
  }
  // Twin ridges following the original forward seam.
  face.patch(oxide, [
    [0.895, 0.94, 0.45],
    [0.918, 0.07, 0.45],
    [0.948, 0.07, 0.45],
    [0.925, 0.94, 0.45],
  ]);
  face.patch(bevel, [
    [0.907, 0.93, 0.62],
    [0.93, 0.11, 0.62],
    [0.938, 0.11, 0.62],
    [0.915, 0.93, 0.62],
  ]);
}

/** Aperture trim, centred on the original iris. The four shutter axes are clear. */
function iris(eye: T.Vector3, radius: number, light: number, paint: Pigment): void {
  for (let q = 0; q < 4; q++) {
    const arc = (
      a: number,
      b: number,
      r0: number,
      r1: number,
      z0: number,
      z1: number,
      colour: number,
      lit = false,
    ) => {
      const out = paint(colour, lit);
      const count = Math.ceil(13 * (b - a));
      const point = (angle: number, r: number, z: number) => {
        const t = (q * Math.PI) / 2 + angle;
        out.push(eye.x + Math.cos(t) * r * radius, eye.y + Math.sin(t) * r * radius, eye.z + z * radius);
      };
      for (let i = 0; i < count; i++) {
        const p = a + ((b - a) * i) / count,
          s = a + ((b - a) * (i + 1)) / count;
        point(p, r0, z0);
        point(p, r1, z1);
        point(s, r1, z1);
        point(p, r0, z0);
        point(s, r1, z1);
        point(s, r0, z0);
      }
    };
    // The cap glows hottest at the centre. Recess the perimeter under
    // overlapping blades so there is no continuous luminous outer hoop.
    const gold = light === 0xffa336;
    const quadrant = Math.PI / 2;
    arc(0, quadrant, 0, .026, .185, .182, gold ? 0xfff5ca : 0xffc180, true);
    arc(0, quadrant, .026, .057, .182, .175, gold ? 0xffdb72 : 0xff5229, true);
    arc(0, quadrant, .057, .108, .175, .158, light, true);
    arc(0, quadrant, .108, .129, .158, .15, gold ? 0xac550d : 0x99111b, true);
    arc(0, quadrant, .129, .151, .15, .163, 0x0b0b11);
    arc(0, quadrant, .151, .158, .163, .166, 0x655042);
    arc(0, quadrant, .158, .262, .166, .143, shadow);
    for (let i = 0; i < 3; i++) {
      const p = .207 + .393 * i, e = p + .358;
      arc(p, e, .166, .197, .166, .187, i === 1 ? 0x494753 : 0x222837);
      arc(p, e, .197, .249, .187, .177, i === 1 ? 0x22222c : 0x111523);
      arc(p, e, .249, .276, .177, .134, 0x353543);
      arc(p+.037, p+.069, .175, .236, .185, .191, 0x73543b);
      arc(p+.084, p+.308, .208, .216, .19, .19, i === 1 ? light : 0x585e65, i === 1);
    }
  }
}

// Four small gold eyes carried out to the surface of Harbinger’s swept
// brow. The inboard pair sits deeper in the original head than the outer
// pair. Each socket tapers aft into its own original bearing.
function harbingerEyes(eye: T.Vector3, radius: number, paint: Pigment) {
  for (const side of [-1, 1]) {
    for (const outer of [false, true]) {
      const x = outer ? 0.62 : 0.34;
      const front = outer ? 0.19 : 0.475;
      const centre = eye.clone().addScaledVector(new T.Vector3(x * side, 0.34 - x * 0.1, front), radius);
      const layer = (r: number, depth: number, r2: number, depth2: number, colour: number, lit = false) => {
        const out = paint(colour, lit);
        const point = (i: number, width: number, z: number) => {
          const theta = (i * Math.PI) / 6;
          const dx = Math.cos(theta) * width;
          const dy = Math.sin(theta) * width * 0.72;
          out.push(
            centre.x + dx * radius,
            centre.y + dy * radius,
            centre.z + (z - side * dx * (outer ? 0.65 : 0.35) + dy * 0.42) * radius,
          );
        };
        for (let j = 0; j < 12; j++) {
          point(j, r, depth);
          point(j, r2, depth2);
          point(j + 1, r2, depth2);
          if (r !== 0) {
            point(j, r, depth);
            point(j + 1, r2, depth2);
            point(j + 1, r, depth);
          }
        }
      };
      layer(0, 0.034, 0.041, 0.021, 0xffdf8a, true);
      layer(0.041, 0.021, 0.075, 0.008, 0xf3941c, true);
      layer(0.075, 0.008, 0.092, 0.019, shadow);
      layer(0.092, 0.019, 0.106, 0.023, 0x956948);
      layer(0.106, 0.023, 0.114, -0.011, 0x41434c);
      layer(0.114, -0.011, 0.102, outer ? -0.16 : -0.28, 0x202128);
    }
  }
}

/** Axiom hulls keep their own blue-grey metal and cool light. */
function axiomColour(hex: number, lit: boolean, id: string, ship: BuiltShip): number {
  if (lit) return hex === pale ? 0x53a7ad : ship.glowColor;
  const warden = id === 'axiom_warden';
  const base = new T.Color(warden ? 0x70828f : 0x8d9fa8);
  const highlight = new T.Color(warden ? 0xa9d1d5 : 0xc5d0d5);
  const level = (hex >> 8) & 255;
  return level < 55
    ? base.multiplyScalar(Math.max(0.16, level / 55)).getHex()
    : base.lerp(highlight, Math.min(1, (level - 55) / 32)).getHex();
}

export function reaperRefit(id: string, ship: BuiltShip, k: RefitKit): boolean {
  if (id === 'reaper_oculus') return oculus(ship, k);
  const auxiliary = ['collector_cruiser', 'reaper_processor', 'reaper_transport'].includes(id);
  const axiom = id === 'axiom_warden' || id === 'axiom_ancient';
  if (
    !auxiliary &&
    !axiom &&
    !['reaper_capital', 'reaper_destroyer', 'reaper_ascendant', 'harbinger', 'sovereign'].includes(id)
  )
    return false;
  const buffers = new Map<number, number[]>();
  const paint: Pigment = (hex, lit) => {
    const key = lit ? hex + 0x1000000 : hex;
    let a = buffers.get(key);
    if (!a) {
      a = [];
      buffers.set(key, a);
    }
    return a;
  };
  const transform = new T.Matrix4();
  const ready = auxiliary ? auxiliaryRefit(id, ship, k, paint) : mantle(id, ship, paint, transform);
  if (!ready) return false;
  for (const [key, points] of buffers) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(points, 3));
    g.applyMatrix4(transform);
    const hex = key & 0xffffff,
      lit = key >= 0x1000000;
    k.part(g, axiom ? axiomColour(hex, lit, id, ship) : hex, lit);
  }
  return true;
}

/** Recessed facial laminate. u goes from the sagittal split to the hinge
 * and v goes down the face. Coordinates are in emitter radii, so the same
 * construction clears the lower shutter and the gold lenses on Harbinger. */
function mask(id: string, eye: T.Vector3, r: number, paint: Pigment, colours: number[]) {
  const high = id === 'harbinger';
  const narrow = id === 'reaper_destroyer' || id === 'axiom_warden';
  const au = id === 'reaper_ascendant';
  const gleam = high ? 0xf5b140 : au ? 0xf24b49 : narrow ? 0x98ddff : 0x61afe5;
  const sovereign = id === 'reaper_capital' || id === 'sovereign';
  const rows = high ? 3 : au ? 5 : narrow ? 2 : 4;
  for (const side of [-1, 1]) {
    const project = (u: number, v: number, relief: number) => {
      const x = (0.021 + (sovereign ? 0.49 : 0.60) * u) * (1 - v * (narrow ? 0.31 : 0.14));
      const y = 0.105 - v * (high ? 0.561 : 0.706) + (high ? 0.046 : sovereign ? 0.31 : 0.125) * u;
      const top = 0.274 * (eye.z / 0.2);
      const z = (sovereign ? 0.162 - 0.086 * u : 0.101) - u * u * (narrow ? 0.18 : 0.26) - 0.151 * v * v - (narrow ? 0.061 : 0.012) * v;
      return new T.Vector3(side * r * x, y * r, top + (z + relief) * r);
    };
    // Both halves face forward, including the edge-on bevel returns.
    const patch = (colour: number, vertices: Vertex[], lit = false) => {
      const out = paint(colour, lit);
      const poly = vertices.map(([x, y, h]) => project(x, y, h));
      if (side > 0) poly.reverse();
      for (let i = 1; i < poly.length - 1; i++) {
        for (const p of [poly[0], poly[i], poly[i + 1]]) out.push(p.x, p.y, p.z);
      }
    };
    for (let i = 0; i < rows; i++) {
      const a = i / rows, b = (i + 0.97) / rows, inset = (b - a) * 0.085;
      const heel = (i % 2 ? 0.055 : 0.018);
      const shape: Vertex[] = [
        [heel, a, -0.043], [0.73, a, -0.043], [1, a + 2 * inset, -0.043],
        [0.91, b - inset, -0.043], [0.22, b, -0.043], [heel, b - 2 * inset, -0.043],
      ];
      const face = shape.map(([u, v]): Vertex => [u * 0.948 + 0.024, v * 0.86 + 0.07 * (a + b), 0.014]);
      for (let j = 0; j < shape.length; j++) {
        const k = (j + 1) % shape.length;
        patch(j < 2 ? bevel : j === 3 ? shadow : oxide, [shape[j], shape[k], face[k], face[j]]);
      }
      patch(colours[(i * 3 + 1) % colours.length], face);
      const slot = (u: number, end: number, f: number, h: number, colour: number, lit = false) => {
        const v = a + f / rows;
        patch(colour, [[u, v, 0.025], [end, v - inset, 0.026], [end - 0.035, v - inset + h, 0.026],
          [u + 0.032, v + h, 0.025]], lit);
      };
      if (sovereign) {
        // A central, overlapping brow with paired blue optical slits.
        slot(0.11, 0.87, 0.11, inset * 0.54, 0x101b2a);
        if (i === 1 || i === 3) {
          slot(0.085, 0.53, 0.56, inset * 1.36, 0x267cba, true);
          slot(0.09, 0.355, 0.57, inset * 0.65, 0xb0ecff, true);
        }
        continue;
      }
      slot(0.125, 0.83, 0.41, inset * 2.65, 0x0a101a);
      slot(0.165, 0.52, 0.64, inset * 0.49, 0x72889c);
      if (high && i === 1) {
        slot(0.122, 0.361, 0.36, inset * 2.74, 0xff8d12, true);
        slot(0.15, 0.316, 0.4, inset * 1.67, 0xffeeac, true);
      } else if (narrow || au || i === 2) {
        for (let k = 0; k < (narrow ? 3 : 2); k++) {
          slot(0.217 + 0.165 * k, 0.323 + 0.165 * k, 0.47 - 0.02 * k, inset * 1.32, gleam, true);
        }
      }
    }
  }
}

/** The hood ends above the sensors. Fit paired, swept cheek plates to
 * the last two stations of the underlying body. Sample the actual quad
 * corners so the cheek relief follows the narrower Destroyer as well. */
function cheeks(model: T.Object3D, r: number, paint: Pigment, colours: number[], id: string): void {
  const body = model.getObjectByName('hull') as T.Mesh;
  const pos = body.geometry.getAttribute('position'), index = body.geometry.index;
  const vertex = (i: number) => new T.Vector3().fromBufferAttribute(pos, index ? index.getX(i) : i);
  const gold = id === 'harbinger';
  for (const row of [26,27]) for (let lane = 5; lane <= (gold ? 6 : 8); lane++) {
    for (const j of [lane, 19 - lane]) {
      // Original 28-station, 20-sector loft. Both the indexed core
      // and its merged version keep the grid triangles in this order.
      const k = (row * 20 + j) * 6;
      const a = vertex(k), b = vertex(k+1), c = vertex(k+2), d = vertex(k+4);
      const face = new Facet(a,b,c,d,paint,.023 * r);
      const end = row === 27 ? .67 - (lane-5) * .067 : .98;
      face.scale(colours[(lane+row)%colours.length], .024, end, .052, .154);
      face.strip(0x0c111d,.085,end-.125,.27,.15,.84);
      face.strip(0x454958,.09,end-.164,.295,.034,.87);
      if (row === 27 && lane === 6) {
        face.strip(gold ? 0xc78523 : 0x367eae,.105,end-.17,.71,.05,.92,true);
      } else if (row === 26) {
        for (const u of [.56,.64,.72]) face.strip(oxide,u,u+.044,.54,.171,.86);
      }
    }
  }
}

function mantle(id: string, ship: BuiltShip, paint: Pigment, transform: T.Matrix4): boolean {
  const model = ship.group.getObjectByName('reaper-model-root');
  const shell = model?.getObjectByName('carapace') as T.Mesh | undefined;
  const eye = model?.getObjectByName('eye');
  if (!model || !shell?.isMesh || !eye) return false;
  const raw = shell.geometry.getAttribute('position');
  // These landmarks come from the rig. Class-specific radii, fitted lengths
  // and AU scale therefore need no separate table of approximate transforms.
  const L = eye.position.z / 0.2;
  const R = -eye.position.y / 0.85;
  transform.compose(model.position, model.quaternion, model.scale);
  const colour = id === 'harbinger' ? 0xffa336 : id === 'reaper_ascendant' ? 0xaa3032 : 0xf51321;
  const armour = id.startsWith('axiom_') ? graphite :
    id === 'sovereign' ? [0x1b2433, 0x253040, 0x323343, 0x191e2c, 0x272d37] :
    id === 'harbinger' ? [0x1c202d, 0x252938, 0x3c3c45, 0x202231, 0x272e3a] :
    id === 'reaper_ascendant' ? [0x281d26, 0x312a33, 0x3d3541, 0x211f2c, 0x32222b] :
    id === 'reaper_destroyer' ? [0x272e38, 0x373d46, 0x424e5b, 0x252833, 0x414755] : obsidian;
  const uv = shell.geometry.getAttribute('uv');
  const hoodEnds = [0.05, 0.125, 0.19, 0.236, 0.269];
  const hoodStarts = [-0.06, 0.03, 0.105, 0.17, 0.226];
  const vec = (index: number) => new T.Vector3().fromBufferAttribute(raw, index);
  for (let i = 0; i + 5 < raw.count; i += 6) {
    // Swept shields have their own mapped, continuous grooves. Even a
    // straight cross-section with matching Z must not receive hood panels.
    if (uv && uv.getX(i) < 0) continue;
    // shell() emits (a,b,c), (b,d,c) on the outer skin. Its inner skin,
    // turned rims and the folded ventral arms have different winding.
    const a = vec(i),
      b = vec(i + 1),
      c = vec(i + 2),
      d = vec(i + 4);
    if (a.z >= b.z || c.z !== a.z || d.z !== b.z || !b.equals(vec(i + 3)) || !c.equals(vec(i + 5))) continue;
    const z = a.z / L,
      end = b.z / L;
    const row = hoodStarts.findIndex(
      (start, j) => Math.abs(z - start) < 0.00001 && Math.abs(end - hoodEnds[j]) < 0.00001,
    );
    const y = (a.y + b.y + c.y + d.y) * 0.25;
    if (y < (row >= 0 ? -0.28 * R : 0) || end < -0.32) continue;
    const x = Math.abs(a.x + b.x + c.x + d.x) * 0.25;
    const lane = Math.round(Math.atan2(x, y) * 5);
    const tint = armour[(Math.round((z + 1) * 41) + lane) % armour.length];
    const thickness = Math.min(
      0.016 * R,
      a.distanceTo(c) * 0.115,
      b.distanceTo(d) * 0.115,
      (b.z - a.z) * 0.115,
    );
    if (thickness < 0.0001 * R) continue;
    const face = new Facet(a, b, c, d, paint, thickness);
    if (row >= 0) {
      hood(face, row, lane, tint, colour);
    } else if (end - z < 0.017) {
      // Follow the ribs across the dark recessed banks behind the shoulders.
      face.strip(oxide, 0.1, 0.9, 0.08, 0.84, 0.43);
      face.strip(0x717883, 0.23, 0.53, 0.11, 0.78, 0.88);
    } else if (Math.abs(end - z - 0.66 / 16) < 0.00001) {
      // Interlocking flanks of the high, narrow dorsal keel.
      face.scale(0x37404a, 0.035, 0.963, 0.06, 0.14);
      face.strip(shadow, 0.12, 0.8, 0.5, 0.145, 0.95);
      face.strip(0x657280, 0.38, 0.81, 0.53, 0.04, 1.16);
    } else {
      face.scale(tint, 0.072, 0.862, 0.064, 0.095);
      face.strip(oxide, 0.23, 0.715, 0.24, 0.15, 0.96);
      face.strip(bevel, 0.26, 0.61, 0.28, 0.037, 1.12);
      face.strip(0x495461, 0.205, 0.67, 0.61, 0.074, 0.95);
    }
  }
  if (!id.startsWith('axiom_')) cheeks(model, R, paint, armour, id);
  mask(id, eye.position, R, paint, armour);
  iris(eye.position, R, colour, paint);
  if (id === 'harbinger') harbingerEyes(eye.position, R, paint);
  return true;
}

/** The Oculus donor is fitted to length after assembly. Recover its actual
 * scale at the optical axis. Keep the three apertures and main lens clear. */
function oculus(ship: BuiltShip, k: RefitKit) {
  if (!ship.muzzle) return false;
  const unit = ship.muzzle.z / 0.081;
  for (let i = 0; i < 3; i++) {
    const a = Math.PI / 2 + (i * 2 * Math.PI) / 3;
    const trim = new T.TorusGeometry(0.031, 0.00155, 4, 6, 1.59);
    trim.rotateZ(a - 0.795).translate(0, 0, 0.0704);
    k.part(trim.scale(unit, unit, unit), 0x818995);
    // A minute warm reflection in each sensor lens.
    k.part(
      new T.OctahedronGeometry(0.00125)
        .translate(0.044 * Math.cos(a) - 0.0008, 0.044 * Math.sin(a) + 0.0007, 0.0523)
        .scale(unit, unit, unit),
      0xe45338,
      true,
    );
  }
  for (let i = 0; i < 8; i++) {
    const a = (i * Math.PI) / 4;
    k.box(
      oxide,
      Math.cos(a) * 0.0696 * unit,
      Math.sin(a) * 0.0696 * unit,
      0.026 * unit,
      0.0014 * unit,
      0.006 * unit,
      0.034 * unit,
      0,
      0,
      a,
    );
    k.box(
      i % 2 ? bevel : 0x8d2732,
      Math.cos(a) * 0.07045 * unit,
      Math.sin(a) * 0.07045 * unit,
      0.031 * unit,
      0.0007 * unit,
      0.002 * unit,
      0.014 * unit,
      0,
      0,
      a,
      i % 2 === 0,
    );
  }
  return true;
}

/** The six uneven mineral slabs have tapering veins and fractured surfaces.
 * Preserve the irregular brown stone and the original green seams. */
function splitRock(face: Facet, seed: number) {
  const stone = [0x413024, 0x544032, 0x69513e, 0x493829, 0x382a21];
  const chip = (seed % 7) * 0.025;
  face.patch(0x302219, [
    [0.035, 0.19, 0.09],
    [0.67, 0.04, 0.13],
    [0.965, 0.17, 0.07],
    [0.756, 0.69, 0.18],
    [0.24, 0.95, 0.16],
    [0.052, 0.64, 0.12],
  ]);
  face.patch(stone[seed % 5], [
    [0.035, 0.19, 0.12],
    [0.67, 0.04, 0.22],
    [0.965, 0.17, 0.08],
    [0.48 + chip, 0.4, 0.86],
    [0.18, 0.39, 0.42],
  ]);
  face.patch(stone[(seed + 3) % 5], [
    [0.18, 0.39, 0.42],
    [0.48 + chip, 0.4, 0.86],
    [0.965, 0.17, 0.08],
    [0.7, 0.68, 0.42],
    [0.27, 0.78, 0.38],
  ]);
  face.patch(stone[(seed + 1) % 5], [
    [0.08, 0.47, 0.28],
    [0.205, 0.54, 0.45],
    [0.26, 0.78, 0.47],
    [0.21, 0.935, 0.15],
    [0.06, 0.69, 0.17],
  ]);
  face.patch(0x765a42, [
    [0.285, 0.8, 0.39],
    [0.7, 0.68, 0.42],
    [0.9, 0.51, 0.17],
    [0.65, 0.86, 0.19],
    [0.36, 0.903, 0.11],
  ]);
  if (seed % 6 === 0)
    face.patch(
      0x649337,
      [
        [0.12, 0.4, 0.42],
        [0.195, 0.47, 0.44],
        [0.218, 0.67, 0.39],
      ],
      true,
    );
}

/** The five cargo cells retain their rib gaps and glowing ventral doors. */
function cell(face: Facet, index: number, lane: number) {
  face.scale(graphite[(index + lane) % graphite.length], 0.068, 0.94, 0.06, 0.09);
  face.strip(shadow, 0.18, 0.74, 0.58, 0.167, 0.92);
  face.strip(0x798391, 0.21, 0.5, 0.612, 0.046, 1.1);
  for (let i = 0; i < 3; i++) {
    const z = 0.24 + i * 0.14;
    face.patch(oxide, [
      [z, 0.22, 0.93],
      [z + 0.083, 0.22, 1.19],
      [z + 0.121, 0.49, 1.19],
      [z + 0.042, 0.49, 0.93],
    ]);
  }
}

/** Folded segmented panels between the processor's circumferential ribs. */
function processorPlate(face: Facet, lane: number, band: number) {
  face.scale(graphite[(band + lane) % 5], 0.035, 0.96, 0.041, 0.17);
  face.strip(oxide, 0.14, 0.74, 0.22, 0.135, 0.93);
  face.strip(bevel, 0.19, 0.65, 0.23, 0.031, 1.08);
  face.patch(shadow, [
    [0.12, 0.45, 0.95],
    [0.76, 0.45, 0.95],
    [0.655, 0.76, 0.95],
    [0.24, 0.76, 0.95],
  ]);
  if ((lane + band) % 3) {
    face.strip(0x4e5663, 0.21, 0.68, 0.49, 0.074, 1.12);
    face.strip(0x394049, 0.26, 0.63, 0.63, 0.067, 1.12);
  } else {
    for (let i = 0; i < 5; i++) {
      const z = 0.24 + i * 0.078;
      face.patch(0x59606b, [
        [z, 0.48, 1.02],
        [z + 0.045, 0.48, 1.34],
        [z + 0.085, 0.716, 1.34],
        [z + 0.04, 0.716, 1.02],
      ]);
    }
    if (lane < 4) face.strip(0xa52230, 0.24, 0.4, 0.27, 0.062, 1.26, true);
  }
}

function auxiliaryRefit(id: string, ship: BuiltShip, k: RefitKit, paint: Pigment): boolean {
  const hull = ship.group.getObjectByName('hull') as T.Mesh | undefined;
  if (!hull?.isMesh || !ship.muzzle) return false;
  const collector = id === 'collector_cruiser',
    transport = id === 'reaper_transport';
  const L = ship.muzzle.z / (collector ? 0.3 : 0.5);
  const raw = hull.geometry.getAttribute('position');
  const vec = (i: number) => new T.Vector3().fromBufferAttribute(raw, i);
  for (let i = 0; i + 5 < raw.count; i += 6) {
    const a = vec(i),
      b = vec(i + 1),
      c = vec(i + 2),
      d = vec(i + 4);
    if (a.z !== b.z || c.z !== d.z || a.z >= c.z || !b.equals(vec(i + 3)) || !c.equals(vec(i + 5))) continue;
    const z = a.z / L,
      end = c.z / L,
      x = (a.x + b.x + c.x + d.x) / (4 * L),
      y = (a.y + b.y + c.y + d.y) / (4 * L);
    const lane = Math.round((Math.atan2(Math.abs(x), y) * 8) / Math.PI);
    const thickness = Math.min(
      a.distanceTo(b) * 0.09,
      c.distanceTo(d) * 0.09,
      L * (collector ? 0.0038 : 0.00195),
    );
    const region = (lo = z, hi = end) =>
      new Facet(a, b, c, d, paint, thickness, [(lo - z) / (end - z), (hi - z) / (end - z)]);
    if (collector) {
      // Only the outward faces of each slab, keeping the hollow bow open.
      const normal = b.clone().sub(a).cross(c.clone().sub(a)).normalize();
      if (normal.x * x + normal.y * y < 0.015 || end > 0.49) continue;
      const n = Math.max(1, Math.round((end - z) / 0.086));
      for (let j = 0; j < n; j++) {
        splitRock(region(z + ((end - z) * j) / n, z + ((end - z) * (j + 1)) / n), i / 6 + j * 7);
      }
    } else if (transport) {
      if (z > 0.15) {
        if (y > 0 && lane < 4) hood(region(), z > 0.37 ? 4 : 2, lane, graphite[lane], 0xa62932);
      } else if (end - z > 0.04) {
        if (lane < 7) cell(region(), Math.round((z + 0.42) / 0.105), lane);
      } else {
        region().strip(oxide, 0.24, 0.49, 0.07, 0.86, 0.52);
        region().strip(bevel, 0.34, 0.43, 0.09, 0.82, 0.72);
      }
    } else if (y > 0 || Math.abs(x) > 0.067) {
      // The large centre loft spans five bays. Subdivide at the actual
      // edges of each rib, without stretching a single plate across them.
      let from = z,
        band = 0;
      for (const rib of [-0.3, -0.2, -0.1, 0, 0.1, 0.2]) {
        if (rib < z || rib > end) continue;
        if (rib - 0.012 > from) processorPlate(region(from, rib - 0.012), lane, band++);
        from = rib + 0.012;
      }
      if (end > from) processorPlate(region(from, end), lane, band);
    }
  }
  if (collector) {
    // Crown brackets on the original eight spokes and collars on the four
    // green lenses. A dark strip down each spoke leaves the hub visible.
    for (let i = 0; i < 8; i++) {
      const a = (i * Math.PI) / 4;
      const bracket = (
        radius: number,
        width: number,
        length: number,
        depth: number,
        colour: number,
        lit = false,
      ) => {
        k.box(
          colour,
          -Math.sin(a) * radius * L,
          Math.cos(a) * radius * L,
          -0.36 * L,
          width * L,
          length * L,
          depth * L,
          0,
          0,
          a,
          lit,
        );
      };
      bracket(0.125, 0.018, 0.034, 0.025, 0x40434a);
      bracket(0.125, 0.012, 0.019, 0.028, 0x7a7c79);
      bracket(0.125, 0.004, 0.01, 0.029, 0x6a9b4c, true);
      bracket(0.085, 0.003, 0.043, 0.013, 0x262729);
    }
    for (const side of [-1, 1])
      for (const z of [0.1, -0.08]) {
        // Six overlapping leaves around a biconvex green lens. Build in
        // the lens frame before turning the whole cup onto the flank.
        const lens = (part: T.BufferGeometry, x: number, colour: number, lit = false) =>
          k.part(
            part
              .rotateY((side * Math.PI) / 2)
              .scale(L, L, L)
              .translate(side * x * L, 0.004 * L, z * L),
            colour,
            lit,
          );
        lens(new T.TorusGeometry(0.013, 0.0017, 4, 12), 0.103, 0x757e76);
        lens(new T.SphereGeometry(0.0108, 12, 6).scale(1, 1, 0.48), 0.104, 0x54dd56, true);
        lens(new T.SphereGeometry(0.0048, 8, 4).scale(1, 1, 0.45), 0.108, 0xb8ff9c, true);
        for (let i = 0; i < 6; i++) {
          const turn = (i * Math.PI) / 3;
          lens(
            new T.OctahedronGeometry(1).scale(0.0066, 0.009, 0.0026).translate(0, 0.022, 0).rotateZ(turn),
            0.103,
            i % 2 ? 0x827464 : 0x675948,
          );
          lens(
            new T.OctahedronGeometry(1).scale(0.0012, 0.0037, 0.00075).translate(0, 0.021, 0).rotateZ(turn),
            0.1054,
            0x5b993c,
            true,
          );
        }
      }
  } else {
    // Fitted around the original ventral red apertures, within the existing
    // draft. Keep the centreline entirely clear of the door leaves.
    const n = transport ? 5 : 12;
    for (let i = 0; i < n; i++) {
      const z = transport ? -0.3925 + 0.105 * i : -0.272 + 0.035 * i;
      for (const side of [-1, 1]) {
        const x = side * (transport ? 0.03 : 0.054);
        const y = transport ? -0.052 : -0.156;
        k.box(
          oxide,
          x * L,
          y * L,
          z * L,
          (transport ? 0.009 : 0.017) * L,
          0.005 * L,
          (transport ? 0.053 : 0.026) * L,
        );
        k.box(bevel, x * L, (y - 0.0025) * L, z * L, 0.003 * L, 0.0008 * L, (transport ? 0.036 : 0.018) * L);
      }
    }
  }
  return true;
}
