import { addScaled, clone, distanceSq, dot, normalize, sub, v3, type Vec3 } from '@/core/vec3';
import { SHIP_CLASSES } from '@/data/ships';
import { BATTLESPACE_SCALE } from './constants';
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
export function formDefenceLine(ships: readonly ShipState[], fleets: ReadonlyMap<string, FleetState>, first: number, orbital = false): void {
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
      const z = depth(spec.position) * BATTLESPACE_SCALE;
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
    const pitch = Math.max(1.55, radius * 2.7);
    const thickness = newPosts.length < 2 ? 0 :
      Math.min(6, pitch * Math.min(2.8, Math.sqrt(newPosts.length) * .42));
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

/**
 * Concentric, inclined defence arcs in the local orbital frame. Spread the
 * largest hulls between decks first, then fill the intervals with smaller
 * installations. The modest camber is a tactical formation, not a scaled
 * model of a planet. No extra cosmetic contacts, post-launch motion or RNG.
 */
export function orbitalSlots<T extends {pos:Vec3; radiusKm:number}>(posts: T[], axis: Vec3, pitch: number, rear: number, front: number) {
  const slots = new Map<T,Vec3>();
  const across = v3(axis.z, 0, -axis.x);
  let x = 0, y = 0;
  for (const s of posts) { x += dot(across, s.pos); y += s.pos.y; }
  x /= posts.length; y /= posts.length;
  posts.sort((a,b)=>b.radiusKm-a.radiusKm);
  const decks = Math.min(posts.length, Math.max(1, Math.round(Math.sqrt(posts.length / 3.6))));
  const cols = Math.ceil(posts.length / decks);
  const half = Math.max(.5, (cols - 1) * .5);
  const roll = axis.z >= 0 ? .18 : -.18;
  const c = Math.cos(roll), sn = Math.sin(roll);
  for (let i = 0; i < posts.length; i++) {
    const row = i % decks, col = Math.floor(i / decks);
    const n = Math.ceil((posts.length - row) / decks);
    const band = (row % 2 === 0 ? -1 : 1) * Math.ceil(row / 2) + (decks % 2 ? 0 : -.5);
    const slot = (col % 2 === 0 ? -1 : 1) * Math.ceil(col / 2) + (n % 2 ? 0 : -.5);
    const u = slot / half;
    const lateral = (slot + (row % 2 ? .22 : -.22)) * pitch;
    const altitude = pitch * (band * 1.34 - .19 * half * u * u + .08 * Math.sin(col * 2.4 + row));
    const depth = rear + (front - rear) * (.68 * (1 - u * u) + .32 * (1 - (row % 3) / 2));
    const p = addScaled(v3(0, y + lateral*sn + altitude*c, 0), across, x + lateral*c - altitude*sn);
    slots.set(posts[i], addScaled(p, axis, depth));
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
