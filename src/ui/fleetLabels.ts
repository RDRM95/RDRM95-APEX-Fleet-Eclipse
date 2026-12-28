import { set, v3, type Vec3 } from '@/core/vec3';

export type OverlayDetail = 'auto' | 'dots' | 'ships' | 'fleets';
export type ResolvedOverlayDetail = Exclude<OverlayDetail, 'auto' | 'dots'>;

export interface FleetLabelShip {
  fleetId: string;
  alive: boolean;
  escaped: boolean;
  pos: Vec3;
  prevPos?: Vec3;
}

export interface FleetLabelSummary {
  fleetId: string;
  count: number;
  position: Vec3;
}

/** Match BattleView.placeVisual and subjectFor in simulation coordinates.
 * The end of the tick can be many screen pixels ahead of the followed hull.
 * A caller-owned scratch vector keeps this independent of per-ship meshes. */
export function labelAnchor(ship: FleetLabelShip, alpha: number, out: Vec3): Vec3 {
  const { pos, prevPos } = ship;
  if (!prevPos || alpha === 1) return set(out, pos.x, pos.y, pos.z);
  return set(out,
    prevPos.x + (pos.x - prevPos.x) * alpha,
    prevPos.y + (pos.y - prevPos.y) * alpha,
    prevPos.z + (pos.z - prevPos.z) * alpha,
  );
}

/** One linear world-space pass. No camera projection or per-ship labels are
 * needed to describe a deployed fleet; absent reinforcements have no ships. */
export function summariseFleetLabels<T extends FleetLabelShip>(ships: readonly T[], alpha = 1,
  visit?: (ship: T, point: Vec3) => void): FleetLabelSummary[] {
  const point = v3();
  const fleets = new Map<string, FleetLabelSummary>();
  for (const ship of ships) {
    if (!ship.alive || ship.escaped) continue;
    let fleet = fleets.get(ship.fleetId);
    if (!fleet) {
      fleet = { fleetId: ship.fleetId, count: 0, position: { x: 0, y: 0, z: 0 } };
      fleets.set(ship.fleetId, fleet);
    }
    fleet.count++;
    labelAnchor(ship, alpha, point);
    visit?.(ship, point);
    fleet.position.x += point.x; fleet.position.y += point.y; fleet.position.z += point.z;
  }
  for (const fleet of fleets.values()) {
    fleet.position.x /= fleet.count; fleet.position.y /= fleet.count; fleet.position.z /= fleet.count;
  }
  return [...fleets.values()];
}

/** A casualty or arrival near the boundary must not flicker all annotations. */
export function resolveOverlayDetail(requested: OverlayDetail, previous: ResolvedOverlayDetail, liveShips: number): ResolvedOverlayDetail {
  if (requested !== 'auto' && requested !== 'dots') return requested;
  return liveShips >= 80 || previous === 'fleets' && liveShips >= 64 ? 'fleets' : 'ships';
}

export const OVERLAY_DETAIL_LABELS: Record<OverlayDetail, string> = {
  auto: 'Auto · adapt to zoom and fleet density',
  dots: 'Colour-coded dots · names on hover',
  ships: 'Individual unit labels',
  fleets: 'Fleet names and unit counts',
};
