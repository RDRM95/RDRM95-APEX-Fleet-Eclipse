import type { BattleConfig, FleetSpec, ShipSpec } from './types';

/** The identity belongs to the battle, even if its first hull has already
 * been destroyed before a reserve arrives. Ordinary capital hulls scale freely. */
const identities = new Map([
  ['sovereign', 'Sovereign'],
  ['cerberus_klendagon', 'Project Klendagon'],
]);

export const isUniqueHull = (id: string): boolean => identities.has(id);

/** Allocate once before deployment. Earliest scheduled arrival wins, ties
 * follow the order in the roster. Preserve the original order of all groups,
 * plus the caller's config (saves, replays and worker startup share it). */
export function uniqueDeployments(fleets: FleetSpec[]): FleetSpec[] {
  if (!fleets.some(f => f.ships.some(g => isUniqueHull(g.classId)))) return fleets;
  const owners = new Map<string, { time: number; fleet: number; group: number }>();
  fleets.forEach((fleet, i) => {
    const time = Math.max(0, fleet.arrivalTime ?? 0);
    fleet.ships.forEach((ship, j) => {
      if (!isUniqueHull(ship.classId) || !Number.isFinite(ship.count) || ship.count < 1) return;
      const first = owners.get(ship.classId);
      if (!first || time < first.time) owners.set(ship.classId, { time, fleet: i, group: j });
    });
  });
  const result: FleetSpec[] = [];
  fleets.forEach((fleet, i) => {
    const ships: ShipSpec[] = [];
    let changed = false;
    fleet.ships.forEach((ship, j) => {
      const name = identities.get(ship.classId);
      if (!name) { ships.push(ship); return; }
      const owner = owners.get(ship.classId);
      if (owner?.fleet !== i || owner.group !== j) { changed = true; return; }
      if (ship.count === 1 && ship.names?.length === 1 && ship.names[0] === name) {
        ships.push(ship);
      } else {
        ships.push({ ...ship, count: 1, names: [name] });
        changed = true;
      }
    });
    if (!changed) result.push(fleet);
    else if (ships.length) result.push({ ...fleet, ships });
  });
  return result.length === fleets.length && result.every((f, i) => f === fleets[i]) ? fleets : result;
}

export function uniqueBattleConfig(config: BattleConfig): BattleConfig {
  const fleets = uniqueDeployments(config.fleets);
  return fleets === config.fleets ? config : { ...config, fleets };
}
