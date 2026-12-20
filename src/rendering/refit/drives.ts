import * as THREE from 'three';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

const turn = 2 * Math.PI;
const graphite = 0x1b2330,
  recess = 0x080e17,
  brushed = 0x8296ae,
  steel = 0x46576b;
interface Ring {
  radius: number;
  z: number;
  sectors: number;
}

/**
 * Find a circular rim about the authored thruster axis, even on meshes where
 * every fitting has already been merged. Use an angular mask so repeated
 * vertices of a rectangle or a nearby window cannot pass as a disc.
 */
function rim(
  group: THREE.Group,
  node: THREE.Vector3,
  length: number,
  disc?: Ring,
  inside = false,
): Ring | undefined {
  const eps = 1e-6 * length;
  const min = disc ? disc.radius * 1.07 : 0.002 * length;
  const max = disc ? disc.radius * 2.35 : 0.075 * length;
  const reach = disc ? disc.radius * 1.65 : 0.03 * length;
  const rings: Ring[] = [];
  const p = new THREE.Vector3(),
    local = new THREE.Matrix4(),
    transform = new THREE.Matrix4();
  group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (
      !mesh.isMesh ||
      (disc && !inside ? mesh.name !== 'hullDark' && mesh.name !== 'hull' : mesh.name !== 'engine')
    )
      return;
    // Avoid touching matrixWorld or the geometry bounds of a cached template.
    transform.identity();
    for (let child: THREE.Object3D | null = obj; child && child !== group; child = child.parent) {
      transform.premultiply(
        child.matrixAutoUpdate ? local.compose(child.position, child.quaternion, child.scale) : child.matrix,
      );
    }
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) {
      p.fromBufferAttribute(pos, i).applyMatrix4(transform);
      if (Math.abs(p.z - (disc?.z ?? node.z)) > reach) continue;
      const x = p.x - node.x,
        y = p.y - node.y;
      const r2 = x * x + y * y;
      if (r2 < min * min || r2 > max * max) continue;
      const radius = Math.sqrt(r2);
      let ring = rings.find((q) => Math.abs(q.z - p.z) < eps && Math.abs(q.radius - radius) < eps);
      if (!ring) {
        ring = { radius, z: p.z, sectors: 0 };
        rings.push(ring);
      }
      const sector = Math.round((Math.atan2(y, x) * 8) / turn) & 7;
      ring.sectors |= 1 << sector;
    }
  });
  // The Alliance carrier's outboard pod is canted with the deck. Over half
  // of its cross section stays circular, which is sufficient to recover it.
  let result: Ring | undefined;
  for (const r of rings) {
    let coverage = 0;
    for (let bits = r.sectors; bits; bits &= bits - 1) coverage++;
    if (coverage < 5) continue;
    if (inside && disc && r.z <= disc.z + eps) continue;
    if (!result || r.z < result.z - eps || (Math.abs(r.z - result.z) < eps && r.radius > result.radius))
      result = r;
  }
  return result;
}

/** A wingtip pod is sometimes the widest point of the whole ship. Keep its
 * outer lip inside even the flats of a ten-sided casing. Read only the
 * vertices, as Box3.setFromObject would update the template's matrices. */
function envelope(ship: BuiltShip): THREE.Box3 {
  const b = new THREE.Box3(),
    p = new THREE.Vector3(),
    local = new THREE.Matrix4(),
    transform = new THREE.Matrix4();
  ship.group.traverse((obj) => {
    const mesh = obj as THREE.Mesh;
    if (!mesh.isMesh) return;
    transform.identity();
    for (let child: THREE.Object3D | null = obj; child && child !== ship.group; child = child.parent) {
      transform.premultiply(
        child.matrixAutoUpdate ? local.compose(child.position, child.quaternion, child.scale) : child.matrix,
      );
    }
    const pos = mesh.geometry.getAttribute('position');
    for (let i = 0; i < pos.count; i++) b.expandByPoint(p.fromBufferAttribute(pos, i).applyMatrix4(transform));
  });
  return b;
}

/** The two stealth hulls use horizontal slots. Follow their rectangular
 * aperture with a double inset rail and short reinforcing clips. */
function slots(ship: BuiltShip, k: RefitKit): void {
  const engine = ship.group.getObjectByName('engine') as THREE.Mesh | undefined;
  if (!engine) return;
  const p = engine.geometry.getAttribute('position');
  for (const n of ship.engineNodes) {
    let w = Infinity,
      h = Infinity,
      z = Infinity;
    for (let i = 0; i < p.count; i++) {
      const x = Math.abs(p.getX(i) - n.x);
      if (x > w + ship.lengthUnits * 1e-6) continue;
      if (x < w - ship.lengthUnits * 1e-6) {
        h = z = Infinity;
        w = x;
      }
      h = Math.min(h, Math.abs(p.getY(i) - n.y));
      z = Math.min(z, p.getZ(i));
    }
    if (!Number.isFinite(z) || !(w > h && h > 0)) continue;
    for (const sign of [-1, 1]) {
      k.box(steel, n.x, n.y + sign * h * 1.18, z + h * 0.3, w * 2 + h * 0.7, h * 0.36, h * 0.55);
      k.box(
        ship.glowColor,
        n.x,
        n.y + sign * h * 1.066,
        z + h * 0.08,
        w * 2,
        h * 0.083,
        h * 0.14,
        0,
        0,
        0,
        true,
      );
      k.box(graphite, n.x + sign * (w + h * 0.19), n.y, z + h * 0.31, h * 0.38, h * 2.24, h * 0.6);
      for (let i = -2; i <= 2; i++) {
        k.box(brushed, n.x + i * w * 0.42, n.y + sign * h * 1.24, z + h * 0.07, h * 0.18, h * 0.24, h * 0.134);
      }
    }
  }
}

type Profile = readonly [radius: number, depth: number][];
type Layer = { pos: number[]; normals: number[] };

/** Concentric, bevelled skirts over the existing bells. The source disk still
 * supplies the core light. No new outlets, flare sprites or thrust markers. */
export function driveRefit(id: string, ship: BuiltShip, k: RefitKit): void {
  const nodes = ship.engineNodes;
  if (!nodes.length || /^(reaper_|axiom_|harbinger|sovereign|collector_|covenant_)/.test(id)) return;
  if (id === 'alliance_frigate_thanix' || id === 'cerberus_phantom') return slots(ship, k);
  const curved = /^(asari_|destiny_|geth_|salarian_)/.test(id);
  const compact = /fighter|interceptor|longsword/.test(id);
  const lip = id.startsWith('quarian_')
    ? 0xc79e69
    : id.startsWith('asari_')
      ? 0xb6b7dc
      : id.startsWith('cerberus_')
        ? 0x9d8e79
        : 0xbbc8d2;
  const layers = new Map<number, Layer>();
  const resolution = Math.max(12, Math.min(compact ? 12 : 36, 2 * Math.floor(60 / nodes.length)));

  const bounds = envelope(ship);
  const drives = nodes.flatMap((n) => {
    const disc = rim(ship.group, n, ship.lengthUnits);
    if (!disc) return [];
    // A flat-backed emitter may have no circular housing. Its own forward
    // edge still provides the correct measured outer radius.
    const bell = rim(ship.group, n, ship.lengthUnits, disc) ?? rim(ship.group, n, ship.lengthUnits, disc, true);
    if (!bell) return [];
    const limit = Math.min(bounds.max.x - n.x, n.x - bounds.min.x, bounds.max.y - n.y, n.y - bounds.min.y);
    // The open collars on small craft reach 1.2 times the nacelle radius.
    // Seat the turned shoulder inside the solid octagonal end cap.
    const fit = compact ? Math.cos(Math.PI / 8) / (1.072 * 1.2) : id.startsWith('turian_') ? 0.92 : 1;
    const R = Math.min(Math.max(disc.radius * 1.05, bell.radius * fit), bell.radius, limit / 1.072);
    return R > 1.04 * disc.radius ? [{ n, disc, bell, R }] : [];
  });
  for (const { n, disc, bell, R } of drives) {
    // Work from the actual two nested circles, after the game's length fit.
    // +Z is forward. Stay just inside the aftermost end of the drive.
    const hole = disc.radius / R;
    const origin = Math.min(disc.z, bell.z) + R * 0.004;
    const depth = R * THREE.MathUtils.clamp(0.25 + Math.abs(disc.z - bell.z) / R, 0.56, 1.35);
    const width = 1 - hole;
    // In the very close-packed banks (Titan, Agincourt) trim the sector
    // behind the bisector with its neighbour instead of intersecting collars.
    const near = drives.filter(
      ({ n: other, R: r }) =>
        other !== n && Math.abs(n.z - other.z) < R && Math.hypot(n.x - other.x, n.y - other.y) < 1.08 * (R + r),
    );
    // A large primary surrounded by auxiliaries needs finer sectors in the
    // narrow gaps. The smaller bells retain the ordinary tessellation.
    const count = near.length > 2 ? Math.max(32, resolution) : resolution;
    const pitch = turn / count;
    function clear(a: number): boolean {
      for (const { n: p, R: r } of near) {
        const dx = p.x - n.x,
          dy = p.y - n.y;
        if (1.08 * (R + r) * (dx * Math.cos(a) + dy * Math.sin(a)) >= dx * dx + dy * dy) return false;
      }
      return true;
    }

    // Sweep strips using analytic normals. Separate rings keep crisp lathe
    // edges without faceting the curved walls or needing a normal texture.
    function sweep(colour: number, rows: Profile, lit = false, vanes = false): void {
      const key = lit ? colour + 0x1000000 : colour;
      let surface = layers.get(key);
      if (!surface) {
        surface = { pos: [], normals: [] };
        layers.set(key, surface);
      }
      const { pos, normals } = surface;
      const step = vanes ? 2 : 1;
      for (let j = 0; j < count; j += step) {
        const a = j * pitch,
          b = a + pitch * (vanes ? 1.24 : 1);
        if (near.length && (!clear(a) || !clear(b) || !clear((a + b) / 2))) continue;
        const ca = Math.cos(a),
          sa = Math.sin(a),
          cb = Math.cos(b),
          sb = Math.sin(b);
        for (let v = 1; v < rows.length; v++) {
          const r0 = rows[v - 1][0] * R,
            z0 = origin + rows[v - 1][1] * depth;
          const r1 = rows[v][0] * R,
            z1 = origin + rows[v][1] * depth;
          const d = Math.hypot(r1 - r0, z1 - z0);
          if (d < 1e-10) continue;
          const radial = (z1 - z0) / d,
            axial = (r0 - r1) / d;
          const ax = n.x + r0 * ca,
            ay = n.y + r0 * sa,
            bx = n.x + r0 * cb,
            by = n.y + r0 * sb;
          const cx = n.x + r1 * ca,
            cy = n.y + r1 * sa,
            dx = n.x + r1 * cb,
            dy = n.y + r1 * sb;
          pos.push(ax, ay, z0, bx, by, z0, cx, cy, z1, cx, cy, z1, bx, by, z0, dx, dy, z1);
          const nx = radial * ca,
            ny = radial * sa,
            mx = radial * cb,
            my = radial * sb;
          normals.push(
            nx,
            ny,
            axial,
            mx,
            my,
            axial,
            nx,
            ny,
            axial,
            nx,
            ny,
            axial,
            mx,
            my,
            axial,
            mx,
            my,
            axial,
          );
        }
      }
    }

    // Dark recessed throat, optical aperture, then the bright turned edge.
    const a = hole + width * 0.18,
      b = hole + width * 0.43,
      c = hole + width * 0.81;
    sweep(recess, [
      [hole * 0.98, 0.095],
      [a, 0.039],
    ]);
    sweep(
      ship.glowColor,
      [
        [a, 0.039],
        [b, 0.031],
      ],
      true,
    );
    sweep(graphite, [
      [b, 0.031],
      [c, 0.003],
    ]);
    sweep(lip, [
      [c, 0.003],
      [0.985, 0],
      [1.017, 0.076],
    ]);
    sweep(steel, [
      [1.017, 0.076],
      [1.017, 0.164],
    ]);
    sweep(recess, [
      [1.017, 0.164],
      [1.004, 0.203],
      [1.026, 0.699],
    ]);
    // Sculpted metal leaves about the barrel. Smooth twin toroids distinguish
    // the rounded Republics and Consensus drives from the human line.
    if (curved) {
      sweep(brushed, [
        [1.004, 0.215],
        [1.044, 0.31],
        [1.046, 0.38],
        [1.021, 0.479],
      ]);
      sweep(steel, [
        [1.021, 0.479],
        [1.048, 0.546],
        [1.046, 0.624],
        [1.026, 0.699],
      ]);
    } else {
      sweep(
        steel,
        [
          [1.004, 0.21],
          [1.041, 0.276],
          [1.053, 0.593],
          [1.026, 0.697],
        ],
        false,
        true,
      );
      sweep(
        brushed,
        [
          [1.045, 0.287],
          [1.049, 0.336],
        ],
        false,
        true,
      );
      sweep(
        brushed,
        [
          [b, 0.024],
          [c, 0.002],
        ],
        false,
        true,
      );
    }
    sweep(brushed, [
      [1.026, 0.699],
      [1.057, 0.746],
    ]);
    sweep(
      ship.glowColor,
      [
        [1.057, 0.746],
        [1.059, 0.879],
      ],
      true,
    );
    sweep(lip, [
      [1.059, 0.879],
      [1.071, 0.913],
      [1.071, 0.97],
    ]);
    sweep(steel, [
      [1.071, 0.97],
      [0.976, 1.04],
    ]);
  }

  for (const [key, { pos, normals }] of layers) {
    if (!pos.length) continue;
    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
    geometry.setAttribute('normal', new THREE.Float32BufferAttribute(normals, 3));
    k.part(geometry, key & 0xffffff, key > 0xffffff);
  }
}
