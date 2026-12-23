import type { CarriedShip, ShipState } from './types';

/** Export only state that has meaning on both sides of a jump. Local
 * orders, firing solutions, rearming timers and mounted beams stay here. */
export function embark(ship: ShipState, recovered: number): CarriedShip {
  return {
    classId: ship.classId, name: ship.name, isNormandy: !!ship.isNormandy,
    hull: ship.hull / ship.maxHull, armour: ship.armour / Math.max(1, ship.maxArmour),
    barriers: ship.maxBarriers ? ship.barriers / ship.maxBarriers : 0,
    ammo: ship.weapons.map(w => w.ammo), cooldowns: ship.weapons.map(w => w.cooldown),
    stats: { ...ship.stats }, subsystems: { ...ship.subsystems },
    hangar: ship.hangar ? ship.hangar.remaining + recovered : undefined,
  };
}

export function disembark(ship: ShipState, carried: CarriedShip): void {
  const share = (f: number) => Math.max(0, Math.min(1, f));
  ship.hull = ship.maxHull * share(carried.hull);
  ship.armour = ship.maxArmour * share(carried.armour ?? 1);
  ship.barriers = ship.maxBarriers * share(carried.barriers);
  if (carried.stats) ship.stats = { ...carried.stats };
  if (carried.subsystems) ship.subsystems = { ...carried.subsystems };
  if (ship.hangar && carried.hangar !== undefined) ship.hangar.remaining = carried.hangar;
  ship.weapons.forEach((w, i) => {
    if (w.ammo !== undefined && carried.ammo[i] !== undefined) w.ammo = carried.ammo[i];
    const cd = carried.cooldowns?.[i];
    if (cd !== undefined) w.cooldown = Math.max(0, cd - (carried.travelSeconds ?? 0));
  });
}
