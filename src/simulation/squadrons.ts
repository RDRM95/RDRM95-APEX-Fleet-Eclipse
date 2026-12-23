import type { FactionId } from '@/data/types';
import type { ShipState } from './types';

export const WING_SIZE = 4;
export const WING_SPACING = .16;

/** Station offsets in spacings to starboard, up and aft of the leader.
 * The second pair can follow above, below or wide of the first pair. */
export const STATIONS = {
  'Finger four': [[1, 0, .8], [-1, 0, .8], [2, .16, 1.6]],
  'High cover': [[1, .1, .8], [-.9, .96, 1.45], [.92, 1.22, 1.85]],
  'Split pairs': [[.85, -.3, .8], [-1.55, .48, 1.1], [1.55, .72, 1.8]],
  'Low wedge': [[1.12, -.4, .6], [-1.12, -.4, .6], [.36, -.85, 1.4]],
  'Echelon': [[1, .15, .7], [2, .3, 1.4], [3, .45, 2.1]],
  'Inverted V': [[.7, 1, .75], [-.7, 1, .75], [0, 1.8, 1.5]],
  'Picket': [[1, 0, .8], [-1, 0, .8], [2, 0, 1.6]],
  'Lattice': [[.52, 0, .4], [-.52, 0, .4], [0, .52, .4]],
} as const;

type Shape = keyof typeof STATIONS;
export interface Squadron {
  /** First pilot's ID stays with the wing even when that pilot is lost. */
  readonly id: string;
  readonly number: number;
  readonly seat: number;
  readonly callsign: string;
  readonly shape: Shape;
  /** The chain of command ends at this pilot. Later launches cannot
   * supersede it. This stays valid in snapshots without roster deltas. */
  readonly chain: readonly string[];
}

interface Doctrine {
  call: string;
  patterns: Shape[];
  /** Width and height of the approach fan, in combat ranges. */
  span: number;
  rise: number;
  /** Seconds added to the clear leg before banking back. */
  clear: number;
}

const standard: Doctrine = { call: 'Talon', patterns: ['Finger four', 'High cover', 'Split pairs'], span: .5, rise: .32, clear: 0 };
const doctrine: Partial<Record<FactionId, Doctrine>> = {
  alliance: standard,
  turian: { call: 'Spur', patterns: ['Echelon', 'Finger four'], span: .43, rise: .16, clear: -.2 },
  salarian: { call: 'Kite', patterns: ['Split pairs', 'High cover'], span: .67, rise: .36, clear: .32 },
  asari: { call: 'Veil', patterns: ['Inverted V', 'High cover'], span: .29, rise: .64, clear: .15 },
  cerberus: { call: 'Fang', patterns: ['Low wedge', 'Split pairs'], span: .62, rise: .2, clear: -.18 },
  quarian: { call: 'Watch', patterns: ['High cover', 'Finger four'], span: .36, rise: .38, clear: .24 },
  unsc: { call: 'Anvil', patterns: ['Split pairs', 'Echelon'], span: .4, rise: .21, clear: .45 },
  geth: { call: 'Node', patterns: ['Lattice'], span: 0, rise: 0, clear: 0 },
  reaper: { call: 'Eye', patterns: ['Picket'], span: 0, rise: 0, clear: 0 },
};

export function flightDoctrine(faction: FactionId): Doctrine {
  return doctrine[faction] ?? standard;
}

/** Deployment order can interleave different carriers' launches, even
 * launches of the same class in the same tick. Group by actual deck. */
export class SquadronRoster {
  private readonly open = new Map<string, Squadron>();
  private readonly serial = new Map<FactionId, number>();

  forget(ships: ReadonlySet<string>): void {
    for (const [key, wing] of this.open) if (wing.chain.some(id => ships.has(id))) this.open.delete(key);
  }

  enlist(ship: ShipState): Squadron {
    // Autonomous Oculus coordinate across the entire Reaper line.
    // Only crewed flights and Geth belong to a specific flight deck.
    const group = ship.classId === 'reaper_oculus' ? ship.fleetId : ship.carrierId ?? ship.fleetId;
    const key = group + '/' + ship.classId;
    const prior = this.open.get(key);
    let wing: Squadron;
    if (prior) {
      wing = { ...prior, seat: prior.seat + 1, chain: [...prior.chain, ship.id] };
    } else {
      const number = (this.serial.get(ship.faction) ?? 0) + 1;
      this.serial.set(ship.faction, number);
      const { call, patterns } = flightDoctrine(ship.faction);
      wing = { id: ship.id, number, seat: 1, chain: [ship.id],
        callsign: call + ' ' + String(number).padStart(2, '0'), shape: patterns[(number - 1) % patterns.length] };
    }
    if (wing.seat === WING_SIZE) this.open.delete(key);
    else this.open.set(key, wing);
    return wing;
  }
}
