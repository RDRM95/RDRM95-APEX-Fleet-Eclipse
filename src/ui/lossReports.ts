import type { BattleEvent, ShipState, Side } from '@/simulation/types';
import type { ShipRole } from '@/data/types';
import { isFixedDefence } from '@/simulation/defence';

type Loss = Extract<BattleEvent, { type:'ship_destroyed' }>;
type Credit = Pick<ShipState, 'id' | 'name'>;
export type ReportFilter = 'all' | 'major' | 'off';
export type ContactSize = 'fighter' | 'line' | 'capital' | 'station';

const roles: Record<ShipRole,string> = {
  fighter:'Fighter', frigate:'Frigate', cruiser:'Cruiser', carrier:'Carrier',
  dreadnought:'Dreadnought', reaper_destroyer:'Destroyer', reaper_capital:'Reaper capital',
};

export interface LossReport {
  event: Loss;
  ownLoss: boolean;
  tier: ContactSize;
  role: string;
  source?: string;
  priority: number;
  allied: number;
  hostile: number;
}

function size(event: Loss): ContactSize {
  if (event.role === 'fighter') return 'fighter';
  if (isFixedDefence(event.classId)) return 'station';
  return event.role === 'dreadnought' || event.role === 'carrier' || event.role === 'reaper_capital'
    ? 'capital' : 'line';
}

/**
 * A single report on the glass and one pending group, even across a long
 * 8x salvo. The header belongs to the named loss only. Other casualties
 * are counted by side and never credited to that ship's killer.
 */
export class LossReports {
  private readonly seen = new Set<string>();
  private pending?: LossReport;
  private current?: LossReport;
  private elapsed = 0;
  private ttl = 0;
  constructor(readonly perspective: Side) {}

  receive(e: BattleEvent, filter: ReportFilter, watchedId?: string, seatOnly = false) {
    if (e.type !== 'ship_destroyed' || this.seen.has(e.shipId)) return;
    this.seen.add(e.shipId);
    if (filter === 'off') return;
    const tier = size(e);
    const major = tier === 'capital' || tier === 'station';
    const local = !!watchedId && (watchedId === e.killerId || watchedId === e.shipId);
    if ((seatOnly || filter === 'major') && !local && !major) return;
    const priority = (local ? 4 : 0) + (major ? 3 : tier === 'line' ? 2 : 1);
    const ownLoss = e.side === this.perspective;
    const group = this.pending;
    if (!group || priority > group.priority) {
      this.pending = {
        event:e, tier, ownLoss, priority,
        role:e.installation==='rover' ? 'Surface vehicle' : tier === 'station' ? 'Fixed defence' : roles[e.role],
        allied:group?.allied ?? 0, hostile:group?.hostile ?? 0,
      };
    }
    if (ownLoss) this.pending!.allied++;
    else this.pending!.hostile++;
  }

  /** Use readable wall time. Pause with the battle. Never emit a backlog
   * when leaving clean camera mode or a modal screen. */
  advance(dt: number, enabled: boolean, lookup: (id: string) => Credit | undefined) {
    if (!enabled) {
      this.current = this.pending = undefined;
      this.elapsed = this.ttl = 0;
      return undefined;
    }
    this.elapsed += dt;
    const incoming = this.pending;
    if (this.current && this.elapsed < this.ttl &&
        (!incoming || incoming.priority <= this.current.priority || this.elapsed < .85)) return this.current;
    this.current = incoming;
    this.pending = undefined;
    if (!incoming) return undefined;
    this.elapsed = 0;
    this.ttl = incoming.tier === 'capital' || incoming.tier === 'station' ? 3.8 :
      incoming.priority > 4 || incoming.tier === 'line' ? 2.8 : 2.15;
    const e = incoming.event;
    // The source may already be destroyed, withdrawn, or absent. Never
    // infer it from target selection, simultaneous fire or nearby explosions.
    const killer = e.killerId && e.killerId !== e.shipId ? lookup(e.killerId) : undefined;
    if (killer && killer.id === e.killerId) incoming.source = killer.name;
    return incoming;
  }
}

export function otherLosses(report: LossReport): string {
  const allied = report.allied - Number(report.ownLoss);
  const hostile = report.hostile - Number(!report.ownLoss);
  return [allied ? '+'+allied.toLocaleString()+' allied' : '',
          hostile ? '+'+hostile.toLocaleString()+' hostile' : ''].filter(Boolean).join('   ·   ');
}
