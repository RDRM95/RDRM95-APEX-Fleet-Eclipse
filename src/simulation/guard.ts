import { harvestAuxiliary } from './reaperDoctrine';
import { isFixedDefence } from './defence';
import type { FleetState, ShipState, Side } from './types';

export function closing(fleet: FleetState): boolean {
  const order = fleet.orders.order;
  return order === 'attack' || order === 'attack_target' || order === 'advance' || order === 'intercept';
}

/** Screen an opening fortification until contact. Never make two sides wait for
 * each other, or recall a fleet already fighting when a station arrives. */
export function guardLine(ships: readonly ShipState[], fleets: ReadonlyMap<string, FleetState>, deploy: boolean, harvest: boolean): boolean {
  let line: Side | undefined;
  let inboundA = false, inboundB = false, contact = false;
  for (const ship of ships) {
    if (!ship.alive || ship.escaped || ship.role === 'fighter') continue;
    if (isFixedDefence(ship.classId)) {
      if (line && line !== ship.side) { line = undefined; break; }
      line = ship.side;
      if (ship.stats.shotsFired || ship.lastHitAt >= 0) contact = true;
    } else if (!ship.withdrawing && closing(fleets.get(ship.fleetId)!)) {
      // An unescorted harvest convoy holds station under its default order.
      if (harvest && harvestAuxiliary(ship) && fleets.get(ship.fleetId)!.orders.order === 'attack') continue;
      if (ship.side === 'A') inboundA = true;
      else inboundB = true;
    }
  }
  if (!line || contact || !(line === 'A' ? inboundB : inboundA)) line = undefined;
  if (line) for (const fleet of fleets.values()) {
    if (fleet.underFire || fleet.opened) { line = undefined; break; }
  }
  let any = false;
  for (const fleet of fleets.values()) {
    if (line === fleet.spec.side && fleet.orders.order === 'attack' &&
        (fleet.guarding || (deploy && fleet.guarding === undefined)) &&
        fleet.spec.ships.some(s => s.count > 0 && !isFixedDefence(s.classId))) {
      fleet.guarding = true;
      any = true;
    } else if (fleet.guarding) fleet.guarding = false;
  }
  return any;
}
