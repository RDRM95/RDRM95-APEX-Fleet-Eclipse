import { dot, normalize, v3, type Vec3 } from '@/core/vec3';
import type { BattleConfig, FleetState, ShipState } from './types';

/**
 * Battles fought in low orbit, over ground that is really there. Everything
 * else in the game puts its world in the backdrop, hundreds of kilometres
 * under the fleets. Over Luna the ground is close enough to stand guns on:
 * hulls cannot fly through it, and a battery on it reaches the fleets above.
 *
 * Distances here are simulation kilometres (the same ones hulls are measured
 * in), so the Moon is its true size and the view draws it where this says.
 */
export interface BattleSurface { corridor?: boolean; centre: Vec3; radiusKm: number }

export const LUNA_RADIUS_KM = 1737;
/** Height of the battle plane above the regolith. */
export const LUNA_ALTITUDE_KM = 42;
const LUNA: BattleSurface = { centre: v3(0, -(LUNA_RADIUS_KM + LUNA_ALTITUDE_KM), 0), radiusKm: LUNA_RADIUS_KM };

/** The same condition battleLocation applies to a custom engagement. */
export function battleSurface(config: Pick<BattleConfig, 'environment' | 'scenarioId' | 'worldState'>): BattleSurface | undefined {
  return config.environment === 'deep_space' && config.worldState?.orbitalLocation === 'luna_orbit' &&
    (config.scenarioId === 'custom' || config.scenarioId.startsWith('apex-')) ? { ...LUNA, corridor: config.worldState.luna_layout !== 'compact' } : undefined;
}

const SURFACE_CLASSES = new Set(['alliance_teraton_gun']);
/** A gun built into the ground. It needs a surface to stand on. */
export const isSurfaceGun = (classId: string): boolean => SURFACE_CLASSES.has(classId);

/** Height of the trunnions, where the barrel elevates, above the ground. */
export const TRUNNION_KM = 2.1;
/** The lowest a barrel is laid: about eight degrees above the local horizon. */
const LOWEST_LAY = 0.14;
/** Least height a hull keeps over the ground, besides its own radius. */
export const TERRAIN_CLEARANCE_KM = 2.5;

export function onGround(surface: BattleSurface, x: number, z: number, height: number): Vec3 {
  const r = surface.radiusKm + height;
  const dx = x - surface.centre.x, dz = z - surface.centre.z;
  return v3(x, surface.centre.y + Math.sqrt(Math.max(0, r * r - dx * dx - dz * dz)), z);
}

/**
 * Sites for a battery: an arc of separate craters on its own side of the
 * battle, the middle ones furthest forward. Far enough apart that one Reaper
 * cannot threaten two, close enough that all of them bear on the middle.
 */
export function surfaceSites(count: number, axis: Vec3, surface: BattleSurface): Vec3[] {
  const across = v3(axis.z, 0, -axis.x);
  const sites: Vec3[] = [];
  const perArc = 6;
  for (let i = 0; i < count; i++) {
    if (surface.corridor) {
      // Alternate across the terminator. Adding a wave never re-centres earlier pairs.
      const pair = Math.floor(i / 2), lane = pair % 4, row = Math.floor(pair / 4);
      const side = (i % 2 ? 1 : -1) * (42 + 43 * lane + 10 * (row % 2));
      const depth = -14 - 14 * lane - 34 * row;
      sites.push(onGround(surface, across.x * side + axis.x * depth, across.z * side + axis.z * depth, TRUNNION_KM));
      continue;
    }
    const arc = Math.floor(i / perArc), n = Math.min(perArc, count - arc * perArc), k = i % perArc;
    const slot = (k % 2 ? 1 : -1) * Math.ceil((k + (n % 2 ? 0 : 1)) / 2) + (n % 2 ? 0 : k % 2 ? -.5 : .5);
    const side = slot * 17 + (arc % 2 ? 8.5 : 0);
    const depth = -9 - 2.1 * slot * slot - arc * 15 + (Math.abs(slot) % 2 ? -3 : 0);
    sites.push(onGround(surface, across.x * side + axis.x * depth, across.z * side + axis.z * depth, TRUNNION_KM));
  }
  return sites;
}

/** Stand newly deployed guns on the ground. Existing sites stay occupied, including wrecks. */
export function seatSurfaceGuns(ships: readonly ShipState[], fleets: ReadonlyMap<string, FleetState>, first: number, surface: BattleSurface): void {
  for (const side of ['A', 'B'] as const) {
    const guns = ships.filter(s => s.side === side && isSurfaceGun(s.classId));
    if (!guns.some(s => ships.indexOf(s) >= first)) continue;
    const { heading } = fleets.get(guns[0].fleetId)!.spec;
    const axis = normalize(v3(heading.x, 0, heading.z));
    // Adding one gun changes the parity of an arc, shifting its proposed
    // slots by half a spacing. Reserve earlier sites before seating a wave.
    const occupied = guns.filter(s => ships.indexOf(s) < first).map(s => s.pos);
    const sites = surfaceSites(guns.length, axis, surface);
    let spare: Vec3[] | undefined;
    const clear = (site: Vec3) => occupied.every(p => Math.hypot(site.x - p.x, site.z - p.z) >= 14);
    guns.forEach((s, i) => {
      if (ships.indexOf(s) < first) return;
      let site = sites[i];
      if (!clear(site)) {
        spare ??= surfaceSites(6 * (Math.ceil(guns.length / 6) + 1), axis, surface);
        site = sites.find(clear) ?? spare.find(clear) ?? site;
      }
      occupied.push(site);
      s.pos = site;
      s.prevPos = { ...s.pos };
      s.openingSlot = undefined;
      // Laid high, toward the enemy, before there is anything to track.
      s.heading = normalize(v3(axis.x * .62, .78, axis.z * .62));
      s.prevHeading = { ...s.heading };
      const fleet = fleets.get(s.fleetId)!;
      const d = v3(s.pos.x - fleet.anchor.x, s.pos.y - fleet.anchor.y, s.pos.z - fleet.anchor.z);
      s.slot = v3(fleet.heading.z * d.x - fleet.heading.x * d.z, d.y, dot(fleet.heading, d));
    });
  }
}

/** Keep a barrel out of the ground it stands on. */
export function layAboveHorizon(target: Vec3): Vec3 {
  if (target.y >= LOWEST_LAY) return target;
  const flat = Math.hypot(target.x, target.z);
  if (flat < 1e-6) return v3(0, 1, 0);
  const k = Math.sqrt(1 - LOWEST_LAY * LOWEST_LAY) / flat;
  return v3(target.x * k, LOWEST_LAY, target.z * k);
}

/** The nearest point to `p` that a hull of this radius can occupy, or `p` itself. */
export function clearOfGround(p: Vec3, radiusKm: number, surface: BattleSurface): Vec3 {
  const { centre } = surface;
  const floor = surface.radiusKm + TERRAIN_CLEARANCE_KM + radiusKm;
  // Nearly every hull is far above it: reject on height alone.
  if (p.y - centre.y >= floor) return p;
  const x = p.x - centre.x, y = p.y - centre.y, z = p.z - centre.z;
  const r = Math.sqrt(x * x + y * y + z * z);
  if (r >= floor || r < 1e-6) return p;
  const k = floor / r;
  return v3(centre.x + x * k, centre.y + y * k, centre.z + z * k);
}

/** Take away the part of a velocity that points into the ground. */
export function slideOverGround(vel: Vec3, p: Vec3, surface: BattleSurface): Vec3 {
  const up = normalize(v3(p.x - surface.centre.x, p.y - surface.centre.y, p.z - surface.centre.z));
  const down = dot(vel, up);
  return down < 0 ? v3(vel.x - up.x * down, vel.y - up.y * down, vel.z - up.z * down) : vel;
}
