import { getShipClass } from '@/data/ships';
import type { BattleConfig, FleetSpec, ShipState } from './types';

export const SECOND_EARTH = 'apex-second-earth';
export const SOL_LINE_LIMIT = .25;
export const SOL_FLEET_LIMIT = .30;
export const SOL_BREACH_SECONDS = 20;
export const SOL_OBJECTIVE = 'Hold Sol until time expires or destroy the invasion. After all reserves arrive, Sol falls if Alliance heavy ships and orbital defences are at 25% strength or less AND the combined mobile fleet is at 30% or less for 20 continuous seconds.';

export interface SolDefence {
  /** Fractions of total assigned combat power, including incoming reserves. */
  line: number;
  fleet: number;
  reapers: number;
  breachSeconds: number;
  alliedReserves: number;
  reaperReserves: number;
  harbingerCommitted: boolean;
}

interface Force {
  line: number;
  fleet: number;
  reapers: number;
  count: number;
}

function assigned(spec: FleetSpec): Force {
  const force = { line: 0, fleet: 0, reapers: 0, count: 0 };
  for (const { classId, count } of spec.ships) {
    const hull = getShipClass(classId);
    force.count += count;
    if (hull.role === 'fighter') continue;
    const points = hull.pointValue * count;
    if (spec.side === 'B') force.reapers += points;
    else {
      const fixed = hull.maxSpeed.value === 0;
      if (hull.faction === 'alliance' && (fixed || hull.role === 'dreadnought' || hull.role === 'carrier'))
        force.line += points;
      if (!fixed) force.fleet += points;
    }
  }
  return force;
}

/** The reserve stays on the books until actual deployment, even when
 * the battle advances an arrival. No estimate is made on the UI thread. */
export class SolObjective {
  private readonly forces = new Map<FleetSpec, Force>();
  private readonly full = { line: 0, fleet: 0, reapers: 0 };
  private breachedAt?: number;

  constructor(config: BattleConfig) {
    for (const spec of config.fleets) {
      const force = assigned(spec);
      this.forces.set(spec, force);
      this.full.line += force.line;
      this.full.fleet += force.fleet;
      this.full.reapers += force.reapers;
    }
  }

  measure(ships: readonly ShipState[], pending: readonly FleetSpec[], time: number): SolDefence {
    let line = 0, fleet = 0, reapers = 0, alliedReserves = 0, reaperReserves = 0, harbingerCommitted = false;
    for (const spec of pending) {
      const force = this.forces.get(spec)!;
      line += force.line;
      fleet += force.fleet;
      reapers += force.reapers;
      if (spec.side === 'A') alliedReserves += force.count;
      else reaperReserves += force.count;
    }
    // The weapons factor matches cooldown recovery in BattleSimulation.
    // Barriers can regenerate. Only structural and system losses count.
    for (let i = 0; i < ships.length; i++) {
      const ship = ships[i];
      if (ship.side === 'B' && ship.classId === 'harbinger') harbingerCommitted = true;
      if (ship.role === 'fighter' || !ship.alive || ship.escaped) continue;
      const power = ship.pointValue * (ship.hull / ship.maxHull) * (.4 + .6 * ship.subsystems.weapons);
      if (ship.side === 'B') reapers += power;
      else {
        const fixed = ship.maxSpeed === 0;
        if (ship.faction === 'alliance' && (fixed || ship.role === 'dreadnought' || ship.role === 'carrier'))
          line += power;
        if (!fixed) fleet += power;
      }
    }
    line = Math.min(1, line / Math.max(1, this.full.line));
    fleet = Math.min(1, fleet / Math.max(1, this.full.fleet));
    reapers = Math.min(1, reapers / Math.max(1, this.full.reapers));
    if (!alliedReserves && !reaperReserves && line <= SOL_LINE_LIMIT && fleet <= SOL_FLEET_LIMIT) this.breachedAt ??= time;
    else this.breachedAt = undefined;
    const elapsed = this.breachedAt === undefined ? 0 : time - this.breachedAt;
    const breachSeconds = elapsed + 1e-8 >= SOL_BREACH_SECONDS ? SOL_BREACH_SECONDS : elapsed;
    return { line, fleet, reapers, breachSeconds, alliedReserves, reaperReserves, harbingerCommitted };
  }
}

/** Use the existing scored contacts. The line assault shifts to the
 * surviving mobile fleet once the orbital defence has been suppressed. */
export function solTargetBias(status: SolDefence, ship: ShipState, target: ShipState): number {
  if (ship.role === 'fighter' || target.role === 'fighter') return 1;
  if (target.hull < target.maxHull * .15 && target.subsystems.weapons < .3) return .25;
  const heavy = target.role === 'dreadnought' || target.role === 'carrier';
  const fixed = target.maxSpeed === 0;
  if (status.line <= SOL_LINE_LIMIT) return fixed ? .25 : heavy ? 2.5 : 1.5;
  if (ship.role === 'reaper_capital')
    return target.faction === 'alliance' && (heavy || fixed) ? 3.4 : heavy ? 1.7 : 1;
  return fixed ? 1.9 : target.role === 'cruiser' || target.role === 'frigate' ? 1.6 : 1;
}

export function solFalls(status: SolDefence): string {
  return status.reapers <= .35
    ? 'Sol fell at a pyrrhic cost. The Reapers broke the defence with at most 35% of their military strength left.'
    : 'Sol fell. The Reapers broke the Alliance line and disabled the combined fleet.';
}
