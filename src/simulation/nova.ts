import { distanceSq, type Vec3 } from '@/core/vec3';
import type { BattleLike } from './battleLike';
import { BATTLESPACE_SCALE } from './constants';
import type { ShipState } from './types';

/** A fixed gameplay field in Fleet Builder map units. No weapon mounts or magazines. */
export const NOVA_RADIUS = 12 * BATTLESPACE_SCALE;

export type NovaStatus = 'unavailable' | 'ready' | 'spent';
type Roster = Pick<BattleLike, 'fleets'>;
type Session = Pick<BattleLike, 'config' | 'finished' | 'fleets' | 'ships'>;

function present(sim: Roster, ship: ShipState): boolean {
  if (!ship.alive || ship.escaped) return false;
  const fleet = sim.fleets.get(ship.fleetId);
  return !!fleet?.arrived && fleet.ftl?.phase !== 'transit';
}

/** The fleet owns the one-use command. Attribute its score to a living warship. */
export function novaCarrier(sim: Session, fleetId: string): ShipState | undefined {
  const fleet = sim.fleets.get(fleetId);
  if (!fleet?.arrived || fleet.novaSpent || fleet.ftl?.phase === 'transit' || sim.finished) return;
  const { config } = sim, { spec } = fleet;
  if (config.scenarioId !== 'custom' || config.openEnded || config.groundPlan || config.worldState?.surface_site ||
      config.rules.strictLore || config.rules.category === 'canon' || spec.side !== config.perspectiveSide ||
      !spec.playerControlled || spec.faction !== 'unsc' || spec.novaBomb !== true) return;
  return sim.ships.find(s => s.fleetId === fleetId && s.faction === 'unsc' && s.role !== 'fighter' && s.alive && !s.escaped);
}

export function novaStatus(sim: Session, fleetId: string): NovaStatus {
  if (sim.fleets.get(fleetId)?.novaSpent) return 'spent';
  return novaCarrier(sim, fleetId) ? 'ready' : 'unavailable';
}

/** Shared by the HUD and authoritative simulation so a stale selection cannot consume the charge. */
export function isNovaTarget(sim: Roster, fleetId: string, ship: ShipState | undefined): ship is ShipState {
  const fleet = sim.fleets.get(fleetId);
  return !!fleet && !!ship && ship.side !== fleet.spec.side && present(sim, ship);
}

export function novaAffected(sim: Roster, ship: ShipState, centre: Vec3): boolean {
  return present(sim, ship) && distanceSq(ship.pos, centre) <= NOVA_RADIUS * NOVA_RADIUS;
}
