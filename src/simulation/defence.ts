import { addScaled, clone, distanceSq, dot, normalize, sub, v3, type Vec3 } from '@/core/vec3';
import { SHIP_CLASSES } from '@/data/ships';
import { BATTLESPACE_SCALE } from './constants';
import { isSurfaceGun } from './surface';
import { groundUnit } from './homeGuard';
import type { FleetState, ShipState } from './types';

/** Platforms use ordinary ship roles, including carrier for orbital stations.
 * Use their base propulsion, never a temporary engine loss or an order to hold. */
export function isFixedDefence(classId: string): boolean {
  const cls = SHIP_CLASSES[classId];
  return cls?.maxSpeed.value === 0 && cls.acceleration.value === 0;
}

export const DEFENCE_GAP_KM = 2;
const CLEARANCE = 1.1;

/**
 * Resolve a whole arrival wave together. A defence fleet may be listed before
 * its escorts, or a separate allied fleet may have its own forward screen.
 * Only uncommitted ships from this wave can be placed. Never move a deployed
 * platform to follow an advancing task force.
 */
export function formDefenceLine(ships: readonly ShipState[], fleets: ReadonlyMap<string, FleetState>, first: number, orbital = false, ground = false): void {
  // A gun standing on the ground is not part of the line in orbit above it.
  if (ground) {
    const stationed = (s:ShipState) => isSurfaceGun(s.classId) || !!groundUnit(s);
    first -= ships.slice(0, first).filter(stationed).length;
    ships = ships.filter(s => !stationed(s));
  }
  // Nor is a wing with an approach of its own, off on another bearing.
  const apart = (s: ShipState) => !!fleets.get(s.fleetId)?.spec.approach;
  if (ships.some(apart)) { first -= ships.slice(0, first).filter(apart).length; ships = ships.filter(s => !apart(s)); }
  const live = (s: ShipState) => s.alive && !s.escaped;
  const fixed = ships.filter(s => live(s) && isFixedDefence(s.classId));
  if (!fixed.length) return;
  const arrivals = ships.slice(first);
  const moved = new Map<ShipState, Vec3>();
  for (const side of ['A', 'B'] as const) {
    const incoming = arrivals.filter(s => s.side === side);
    if (!incoming.length) continue;
    const posts = fixed.filter(s => s.side === side);
    const heading = fleets.get((posts[0] ?? incoming[0]).fleetId)!.spec.heading;
    const axis = normalize(v3(heading.x, 0, heading.z));
    const depth = (v: Vec3) => dot(axis, v);
    let own = -Infinity, enemy = Infinity;
    for (const { spec } of fleets.values()) {
      if (ground && groundUnit({fleetId:spec.id})) continue;
      const z = depth(spec.position) * BATTLESPACE_SCALE;
      if (spec.side === side && spec.approach) continue;
      if (spec.side === side) own = Math.max(own, z);
      else enemy = Math.min(enemy, z);
    }
    // Even at point-blank starting distances or with deep dispersed layouts,
    // keep both leading hulls on their own side of the deployment midpoint.
    const limit = enemy > own ? (own + enemy) / 2 - 0.1 : Infinity;
    let supportEdge = -Infinity, incomingEdge = -Infinity, established = Infinity, radius = 0;
    for (const post of posts) radius = Math.max(radius, post.radiusKm * CLEARANCE);
    for (let i = 0; i < ships.length; i++) {
      const s = ships[i];
      if (s.side !== side || !live(s)) continue;
      const z = depth(s.pos);
      if (isFixedDefence(s.classId)) {
        if (i < first) established = Math.min(established, z);
      } else if (i >= first) incomingEdge = Math.max(incomingEdge, z + s.radiusKm * CLEARANCE);
      // Late platforms support the fleet, not a fighter already on its attack run.
      else if (s.role !== 'fighter') supportEdge = Math.max(supportEdge, z + s.radiusKm * CLEARANCE);
    }

    // Incoming platforms join an existing line. For a new line, reserve a
    // clear lane behind it. Translate the wave as a whole when space is tight.
    const gap = radius + DEFENCE_GAP_KM;
    const front = Math.max(own, Math.max(incomingEdge, supportEdge) + gap);
    const line = Math.min(limit - radius, Number.isFinite(established) ? established : front);
    // Bow the new screen towards the attacker without crossing the midpoint.
    // Reserve room behind the arc when a short deployment already fills the gap.
    const newPosts = orbital ? incoming.filter(s => isFixedDefence(s.classId)) : [];
    const { pitch, thickness } = gridExtent(newPosts.length, radius);
    const outer = Math.min(limit - radius, line + thickness);
    const rear = Math.max(Math.min(line, supportEdge + gap), outer - thickness);
    const grid = newPosts.length > 1 ? orbitalSlots(newPosts, axis, pitch, rear, outer) : undefined;
    const offset = Math.min(0, (posts.length ? rear - gap : limit) - incomingEdge);
    const translated = new Set<FleetState>();
    for (const s of incoming) {
      const fleet = fleets.get(s.fleetId)!;
      if (offset && !translated.has(fleet)) {
        fleet.anchor = addScaled(fleet.anchor, axis, offset);
        translated.add(fleet);
      }
      if (isFixedDefence(s.classId)) {
        s.pos = grid?.get(s) ?? addScaled(s.pos, axis, line - depth(s.pos));
        s.openingSlot = undefined;
      } else if (offset) {
        s.pos = addScaled(s.pos, axis, offset);
      } else continue;
      moved.set(s, axis);
    }
  }
  if (moved.size) clearLine(ships.filter(live), fleets, moved);
}

/** Spacing and depth of a grid of `count` posts whose largest has this radius. */
export function gridExtent(count: number, radiusKm: number): { pitch: number; thickness: number } {
  const pitch = Math.max(1.55, radiusKm * 2.7);
  return { pitch, thickness: count < 2 ? 0 : Math.min(13, pitch * Math.min(6, Math.sqrt(count) * .9)) };
}

/** Rows of a lattice of `count` cells, wider than it is high. */
const latticeRows = (count: number): number => Math.max(1, Math.round(Math.sqrt(count / 1.6)));

/**
 * An orbital defence grid: sectors on a staggered lattice, each one a station
 * (or the largest platform to hand) with its guns on a ring round it and its
 * torpedo platforms on wider rings, further forward. The rings of neighbouring
 * sectors meet, so what comes between two stations is under the guns of both.
 * The whole shell curves away at its edges, as an orbit does.
 *
 * It used to be one sheet of posts a hull apart, all in front of the middle of
 * the fleet. No extra contacts, post-launch motion or RNG.
 */
export function orbitalSlots<T extends {pos:Vec3; radiusKm:number}>(posts: T[], axis: Vec3, pitch: number, rear: number, front: number) {
  const slots = new Map<T,Vec3>();
  if (!posts.length) return slots;
  const across = v3(axis.z, 0, -axis.x);
  let cx = 0, cy = 0;
  for (const s of posts) { cx += dot(across, s.pos); cy += s.pos.y; }
  cx /= posts.length; cy /= posts.length;
  posts.sort((a,b)=>b.radiusKm-a.radiusKm);
  // Stations are plainly larger than everything else. Without any, every
  // ninth platform stands in for one.
  const large = posts[0].radiusKm * .7;
  const stations = posts[posts.length-1].radiusKm < large ? posts.filter(p => p.radiusKm >= large).length : 0;
  const sectors = Math.min(posts.length, Math.max(stations, Math.ceil(posts.length / (stations ? 19 : 9))));
  const members: T[][] = Array.from({ length: sectors }, (_, i) => [posts[i]]);
  for (let i = sectors; i < posts.length; i++) members[(i - sectors) % sectors].push(posts[i]);
  // Ring k holds 6k posts. The outer one spreads what it has all the way round.
  const ring = Math.max(pitch * 1.9, 3.8);
  let rings = 0;
  for (let left = members[0].length - 1; left > 0; left -= 6 * ++rings);
  const cell = rings ? ring * 2 * rings + pitch * 2.4 : pitch * 2.6;
  const rows = latticeRows(sectors);
  // Height is given a little less room than breadth: the fleet fights along the grid.
  const rise = cell * .84;
  const centres: [number, number][] = [];
  for (let row = 0, k = 0; row < rows; row++) {
    const n = Math.ceil((sectors - k) / (rows - row));
    for (let i = 0; i < n; i++, k++)
      centres.push([(i - (n - 1) / 2 + (rows > 1 ? (row % 2 ? .25 : -.25) : 0)) * cell, (row - (rows - 1) / 2) * rise]);
  }
  const place: { post: T; x: number; y: number; forward: number }[] = [];
  members.forEach((group, k) => {
    const [x, y] = centres[k];
    place.push({ post: group[0], x, y, forward: .3 });
    let next = 1;
    for (let r = 1; next < group.length; r++) {
      const n = Math.min(6 * r, group.length - next);
      for (let i = 0; i < n; i++) {
        const a = (i / n + (r % 2 ? 0 : .5 / n) + k * .043) * 2 * Math.PI;
        // Alternate posts stand forward and back, so the ring has depth from any side.
        place.push({ post: group[next++], x: x + Math.cos(a) * ring * r, y: y + Math.sin(a) * ring * r * .84,
          forward: Math.min(1, .3 + .7 * r / rings) - (i % 2 ? .16 : 0) });
      }
    }
  });
  let reach = 1e-6;
  for (const p of place) reach = Math.max(reach, Math.hypot(p.x, p.y));
  for (const p of place) {
    const edge = (p.x * p.x + p.y * p.y) / (reach * reach);
    const depth = rear + (front - rear) * Math.max(0, p.forward) * (1 - .62 * edge);
    slots.set(p.post, addScaled(addScaled(v3(0, cy + p.y, 0), across, cx + p.x), axis, depth));
  }
  return slots;
}

/** Projecting several fleets onto one plane can put their installations in
 * the same spot. Search across that plane, preserving depth and facing. */
function clearLine(ships: ShipState[], fleets: ReadonlyMap<string, FleetState>, moved: Map<ShipState, Vec3>): void {
  const cellSize = ships.reduce((v, s) => Math.max(v, s.radiusKm), 0) * CLEARANCE * 2;
  const cells = new Map<string, ShipState[]>();
  const place = (s: ShipState) => {
    const key = [s.pos.x, s.pos.y, s.pos.z].map(v => Math.floor(v / cellSize)).join(',');
    const bucket = cells.get(key);
    if (bucket) bucket.push(s);
    else cells.set(key, [s]);
  };
  const blocked = (s: ShipState) => {
    const cx = Math.floor(s.pos.x / cellSize), cy = Math.floor(s.pos.y / cellSize), cz = Math.floor(s.pos.z / cellSize);
    for (let x = cx - 1; x <= cx + 1; x++)
      for (let y = cy - 1; y <= cy + 1; y++)
        for (let z = cz - 1; z <= cz + 1; z++) {
          const bucket = cells.get(`${x},${y},${z}`);
          if (bucket) for (const other of bucket)
            if (distanceSq(s.pos, other.pos) < ((s.radiusKm + other.radiusKm) * CLEARANCE) ** 2) return true;
        }
    return false;
  };
  for (const s of ships) if (!moved.has(s)) place(s);
  for (const [s, axis] of moved) {
    const origin = clone(s.pos);
    for (let i = 1; blocked(s); i++) {
      const theta = i * 2.399963229728653, r = Math.sqrt(i) * Math.max(0.08, 2 * s.radiusKm * CLEARANCE);
      const across = Math.cos(theta) * r;
      s.pos = v3(origin.x + axis.z * across, origin.y + Math.sin(theta) * r, origin.z - axis.x * across);
    }
    place(s);
    s.prevPos = clone(s.pos);
    const { anchor, heading } = fleets.get(s.fleetId)!;
    const d = sub(s.pos, anchor);
    const slot = v3(heading.z * d.x - heading.x * d.z, d.y, dot(heading, d));
    if (s.openingSlot) s.openingSlot = slot;
    else s.slot = slot;
  }
}
