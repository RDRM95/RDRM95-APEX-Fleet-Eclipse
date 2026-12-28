import type { ShipState } from '@/simulation/types';

export const walkerBeatSeconds = (ship: Pick<ShipState, 'role'>) =>
  ship.role === 'reaper_destroyer' ? 1.2 : 2.6;

/** Continuous half-strides in simulation time. Each integer is a support group touching down. */
export function walkerBeat(ship: Pick<ShipState, 'id' | 'role'>, time: number): number {
  let offset = 0;
  for (let i = 0; i < ship.id.length; i++) offset = (offset * 31 + ship.id.charCodeAt(i)) & 255;
  return time / walkerBeatSeconds(ship) + offset / 128;
}
