import * as T from 'three';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

/**
 * Orthographic sections of the actual hull. A pixel is 1/320 of a ship,
 * irrespective of scene scale. A candidate footprint has to clear *every*
 * sample, including its mirrored counterpart. Reject trim, windows, weapons,
 * breaks in the silhouette and steps between otherwise adjacent surfaces.
 * This is a construction tool run once per class, never a render pass.
 */
const N = 320;
export type Face = 'top' | 'side' | 'bottom';

class Field {
  readonly depth: Float32Array;
  readonly surface: Uint8Array;
  readonly height: number;

  constructor(halfWidth: number) {
    this.height = Math.ceil(halfWidth) + 2;
    this.depth = new Float32Array(this.height * N).fill(-Infinity);
    this.surface = new Uint8Array(this.depth.length);
  }

  raster(
    x0: number,
    y0: number,
    z0: number,
    x1: number,
    y1: number,
    z1: number,
    x2: number,
    y2: number,
    z2: number,
    material: number,
  ) {
    const left = Math.max(0, Math.ceil(Math.min(x0, x1, x2)));
    const right = Math.min(N - 1, Math.floor(Math.max(x0, x1, x2)));
    const top = Math.max(0, Math.ceil(Math.min(y0, y1, y2)));
    const bottom = Math.min(this.height - 1, Math.floor(Math.max(y0, y1, y2)));
    if (right < left || bottom < top) return;
    const ax = x1 - x0,
      bx = x2 - x0,
      ay = y1 - y0,
      by = y2 - y0;
    const d = ax * by - bx * ay;
    if (Math.abs(d) < 1e-8) return;
    for (let y = top; y <= bottom; y++) {
      for (let x = left; x <= right; x++) {
        const s = ((x - x0) * by - (y - y0) * bx) / d;
        const t = ((y - y0) * ax - (x - x0) * ay) / d;
        if (s < -1e-5 || t < -1e-5 || s + t > 1.00001) continue;
        const i = y * N + x;
        const z = z0 + (z1 - z0) * s + (z2 - z0) * t;
        if (z > this.depth[i]) {
          this.depth[i] = z;
          this.surface[i] = material;
        }
      }
    }
  }

  // Require a single continuous casing. The finite differences protect
  // the recess of an adjacent bay even when both faces have the same paint.
  clear(x: number, y: number, l: number, w: number): boolean {
    const { depth: d, surface: m } = this;
    const base = m[y * N + x];
    if (!base || x < 1 || x + l >= N - 1 || y < 1 || y + w >= this.height - 1) return false;
    for (let j = y; j <= y + w; j++) {
      for (let i = j * N + x; i <= j * N + x + l; i++) {
        if (m[i] !== base) return false;
        if (i > j * N + x && Math.abs(d[i] - d[i - 1]) > 0.88) return false;
        if (j > y && Math.abs(d[i] - d[i - N]) > 1.32) return false;
        if (i > j * N + x + 1 && Math.abs(d[i] - 2 * d[i - 1] + d[i - 2]) > 0.33) return false;
        if (j > y + 1 && Math.abs(d[i] - 2 * d[i - N] + d[i - 2 * N]) > 0.56) return false;
      }
    }
    return true;
  }

  block(x: number, y: number, l: number, w: number) {
    for (let j = Math.max(0, y - 1); j <= y + w + 1; j++)
      this.surface.fill(0, j * N + x - 1, j * N + x + l + 2);
  }

  sample(x: number, y: number) {
    const i = Math.floor(x),
      j = Math.floor(y),
      k = j * N + i,
      u = x - i,
      v = y - j,
      d = this.depth;
    return (1 - v) * ((1 - u) * d[k] + u * d[k + 1]) + v * ((1 - u) * d[k + N] + u * d[k + N + 1]);
  }
}

export interface Patch {
  length: number;
  width: number;
  pitch: number;
  face: Face;
  dark: boolean;
  /** Position in the chart. u is aft-to-fore, v is inboard-to-outboard, h is in chart pixels. */
  vertex(u: number, v: number, h: number): T.Vector3;
}

export class Contours {
  private readonly inverse: T.Matrix4;
  private readonly centre: T.Vector3;
  private readonly scale: number;
  private readonly sideCentre: number;
  private readonly charts: Record<Face, Field[]>;

  constructor(ship: BuiltShip) {
    const bounds = new T.Box3().setFromObject(ship.group, true);
    const span = bounds.getSize(new T.Vector3());
    this.inverse = ship.group.matrixWorld.clone().invert();
    this.scale = N / span.z;
    this.centre = bounds.getCenter(new T.Vector3());
    this.centre.z = bounds.min.z;
    const x = span.x * this.scale * 0.5,
      y = span.y * this.scale;
    this.sideCentre = y * 0.5;
    this.charts = {
      top: [new Field(x), new Field(x)],
      side: [new Field(y), new Field(y)],
      bottom: [new Field(x), new Field(x)],
    };
    const pts = [new T.Vector3(), new T.Vector3(), new T.Vector3()];
    const [a, b, c] = pts;
    ship.group.traverseVisible((obj) => {
      const mesh = obj as T.Mesh;
      if (!mesh.isMesh) return;
      const mat = mesh.name === 'hull' ? 1 : mesh.name === 'hullDark' ? 2 : 0;
      const pos = mesh.geometry.getAttribute('position'),
        idx = mesh.geometry.index;
      for (let i = 0; i < (idx?.count ?? pos.count); i += 3) {
        for (let j = 0; j < 3; j++)
          pts[j]
            .fromBufferAttribute(pos, idx ? idx.getX(i + j) : i + j)
            .applyMatrix4(mesh.matrixWorld)
            .sub(this.centre)
            .multiplyScalar(this.scale);
        for (let n = 0; n < 2; n++) {
          const side = n * 2 - 1;
          this.charts.top[n].raster(a.z, side * a.x, a.y, b.z, side * b.x, b.y, c.z, side * c.x, c.y, mat);
          this.charts.bottom[n].raster(
            a.z,
            side * a.x,
            -a.y,
            b.z,
            side * b.x,
            -b.y,
            c.z,
            side * c.x,
            -c.y,
            mat,
          );
          this.charts.side[n].raster(
            a.z,
            a.y + y / 2,
            side * a.x,
            b.z,
            b.y + y / 2,
            side * b.x,
            c.z,
            c.y + y / 2,
            side * c.x,
            mat,
          );
        }
      }
    });
  }

  /** Find a pair of clear beds near a design station. Search along the
   * section first, then fore/aft. Try a smaller insert for slender wings. */
  fit(face: Face, station: number, lane: number, length: number, width: number, fighter: boolean): Patch[] {
    const fields = this.charts[face];
    const rows = fields[0].height;
    const targetX = Math.round(station * N);
    const targetY = Math.round(lane * rows);
    const clearance = fighter && face === 'top' ? Math.max(3, Math.floor(rows * 0.22)) : 1;
    for (const scale of [1, 0.72, 0.48]) {
      const l = Math.max(6, Math.round(length * scale));
      const w = Math.max(3, Math.round(width * scale));
      for (let n = 0; n <= 14; n++) {
        const x = targetX - Math.floor(l / 2) + (n % 2 ? 1 : -1) * Math.ceil(n / 2) * 4;
        if (x < 9 || x + l > N - 9) continue;
        for (let t = 0; t <= rows; t++) {
          const y = targetY - Math.floor(w / 2) + (t % 2 ? 1 : -1) * Math.ceil(t / 2);
          if (y < clearance || y + w >= rows - 1) continue;
          if (!fields[0].clear(x, y, l, w) || !fields[1].clear(x, y, l, w)) continue;
          const dark = fields[0].surface[y * N + x] === 2;
          return fields.map((f, n) => {
            f.block(x, y, l, w);
            const sign = n * 2 - 1;
            // A flat fuselage only needs two triangles. On a curved shell,
            // shorten the chords to stay on the casting.
            const p = f.depth,
              base = y * N + x;
            const dz = (p[base + l] - p[base]) / l,
              dv = (p[base + w * N] - p[base]) / w;
            let residual = 0;
            for (let j = 0; j <= w; j++)
              for (let i = 0; i <= l; i++)
                residual = Math.max(residual, Math.abs(p[base + j * N + i] - p[base] - dz * i - dv * j));
            return {
              length: l,
              width: w,
              face,
              dark,
              pitch: residual < 0.06 ? 100 : residual < 0.35 ? 6 : 2.75,
              vertex: (u, v, h) => {
                const z = x + 0.14 + u * (l - 0.28),
                  axis = y + 0.14 + v * (w - 0.28);
                const r = f.sample(z, axis) + h;
                const p =
                  face === 'side'
                    ? new T.Vector3(sign * r, axis - this.sideCentre, z)
                    : new T.Vector3(sign * axis, face === 'top' ? r : -r, z);
                return p
                  .multiplyScalar(1 / this.scale)
                  .add(this.centre)
                  .applyMatrix4(this.inverse);
              },
            };
          });
        }
      }
    }
    return [];
  }
}

/** Build the chart as continuous triangulated strips with correct winding
 * on mirrored cheeks. Batch by alloy rather than producing a mesh per stud. */
export class Inlay {
  private readonly batches = new Map<number, number[]>();
  triangles = 0;

  band(
    p: Patch,
    colour: number,
    h: number,
    a: number,
    b: number,
    lo: number,
    hi: number,
    lit = false,
    skew = 0,
    taper = 0,
    bevel = false,
  ) {
    const key = colour + (lit ? 0x1000000 : 0);
    let out = this.batches.get(key);
    if (!out) this.batches.set(key, (out = []));
    const steps = Math.max(taper ? 4 : 1, Math.ceil(((b - a) * p.length) / p.pitch)) + (bevel ? 2 : 0);
    const cross = Math.ceil(((hi - lo) * p.width) / p.pitch) + (bevel ? 2 : 0);
    const along = (i: number, n: number, span: number) => {
      if (!bevel || !i || i === n) return i / n;
      const edge = Math.min(0.2, 0.48 / span);
      return edge + ((1 - 2 * edge) * (i - 1)) / (n - 2);
    };
    const point = (i: number, j: number) => {
      const t = along(i, steps, (b - a) * p.length),
        s = along(j, cross, (hi - lo) * p.width);
      const v = 0.5 + (s - 0.5) * (1 - taper * Math.abs(2 * t - 1));
      const rise = bevel && (!i || !j || i === steps || j === cross) ? -0.12 : h;
      return p.vertex(a + (b - a) * t + skew * (v - 0.5), lo + (hi - lo) * v, rise);
    };
    const normal = p.vertex(0.5, 0.5, 1).sub(p.vertex(0.5, 0.5, 0));
    const e = new T.Vector3(),
      f = new T.Vector3();
    let row = Array.from({ length: cross + 1 }, (_, j) => point(0, j));
    for (let i = 1; i <= steps; i++) {
      const next = Array.from({ length: cross + 1 }, (_, j) => point(i, j));
      for (let j = 0; j < cross; j++) {
        const a = row[j],
          b = next[j],
          c = row[j + 1],
          d = next[j + 1];
        if (e.subVectors(b, a).cross(f.subVectors(c, a)).dot(normal) > 0)
          out.push(...a, ...b, ...c, ...c, ...b, ...d);
        else out.push(...a, ...c, ...b, ...c, ...d, ...b);
        this.triangles += 2;
      }
      row = next;
    }
  }

  write(k: RefitKit) {
    for (const [key, coords] of this.batches) {
      const g = new T.BufferGeometry();
      g.setAttribute('position', new T.Float32BufferAttribute(coords, 3));
      k.part(g, key & 0xffffff, key > 0xffffff);
    }
  }
}
