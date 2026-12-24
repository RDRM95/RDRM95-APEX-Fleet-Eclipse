import { FACTIONS, type CommsEvent } from '@/data/factions';
import type { FactionId } from '@/data/types';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent, Side } from '@/simulation/types';
import { STATIONS, UNCREWED, VOICES } from './radioVoices';

type RadioEvent = Extract<BattleEvent, { type: 'comms' }>;
export type RadioChannel = 'all' | 'friendly' | 'off';
export interface Transmission {
  t: number;
  faction: FactionId;
  allied: boolean;
  station: string;
  text: string;
}
type Pending = { line: Transmission; priority: number; received: number };
type Battle = Pick<BattleLike, 'getShip' | 'fleets'>;

// The simulation's lines are part of the original battle event stream. Match
// only exact fleet templates so scripted dialogue and named hero calls survive.
function decode(e: RadioEvent) {
  const bank = FACTIONS[e.faction].comms;
  const kinds = Object.keys(bank) as CommsEvent[];
  // A whole line first. "Capital unit lost." is that line, not a ship called "Capital unit" in "{ship} lost."
  for (const kind of kinds) if (bank[kind].includes(e.text)) return { kind, name: '' };
  for (const kind of kinds) {
    for (const phrase of bank[kind]) {
      const [lead, tail] = phrase.split('{ship}');
      if (tail !== undefined && e.text.startsWith(lead) && e.text.endsWith(tail)) {
        return { kind, name: e.text.slice(lead.length, e.text.length - tail.length) };
      }
    }
  }
}

const REAPER_SILENT: ReadonlySet<CommsEvent> = new Set(['focus_fire', 'enemy_destroyed', 'fighters_launch']);

const shipCalls = {
  barriers_down: [
    'Kinetic barriers are down. The next hit goes straight through to armour.',
    'We’ve lost the barrier field. Damage control, stand by.',
    'No barrier return. Engineering, bring the emitters back online.',
  ],
  engines: ['Drive control is out. We’re carrying our last vector.', 'Lost engine control. Watch our drift.'],
  weapons: ['Battery control is down. We need a damage team up here.', 'Weapons offline. Engineering, check the power bus.'],
  sensors: ['We’ve lost local tracking. Request a feed from the fleet.', 'Sensors are dark. Send us your plot.'],
  fighters_launched: ['Fighters clear of the hangar. Keep the approach lane open.', 'Launch complete. Flight leaders, check in with control.'],
  ship_withdrawing: ['Breaking off. We’re coming back through the line.', 'We’re pulling out. Keep clear of our turn.'],
  ftl_arrival: ['FTL complete. Confirm our position against the fleet plot.', 'Back at sublight. All stations, check for close traffic.'],
  reinforcement_arrival: ['We’ve arrived. Send us your latest tracks.', 'On station. We’re joining the fleet net.'],
};

/** One readable message at a time. Delivery runs in viewer seconds, source
 * timestamps in battle seconds. Presentation never samples the combat RNG. */
export class BattleRadio {
  readonly log: Transmission[] = [];
  private readonly pending: Pending[] = [];
  private readonly counts = new Map<string, number>();
  private readonly cooldowns = new Map<string, number>();
  private clock = 0;
  private until = 0;
  private current?: Transmission;
  channel: RadioChannel;

  constructor(private readonly side: Side, private readonly seed: number, subtitles: boolean) {
    this.channel = subtitles ? 'all' : 'off';
  }

  private phrase(key: string, lines: string[]) {
    const index = this.counts.get(key) ?? Math.abs(Math.trunc(this.seed)) % lines.length;
    this.counts.set(key, (index + 1) % lines.length);
    return lines[index];
  }

  private offer(line: Transmission, priority: number) {
    if (this.log.some(prev => prev.faction === line.faction && prev.text === line.text && line.t - prev.t < 15)) return;
    this.log.push(line);
    if (this.log.length > 48) this.log.shift();
    if (this.channel === 'off' || (this.channel === 'friendly' && !line.allied)) return;
    this.pending.push({ line, priority: priority + (line.allied ? 1 : 0), received: this.clock });
    this.pending.sort((a, b) => b.priority - a.priority || b.line.t - a.line.t);
    if (this.pending.length > 4) this.pending.pop();
  }

  receive(e: BattleEvent, sim: Battle) {
    if (e.type === 'comms') {
      const match = decode(e);
      let text = e.text, station = STATIONS[e.faction] ?? 'Command';
      // Kill counts, target calls and launch reports are a navy's chatter. A Reaper says none of it.
      if (match && e.faction === 'reaper' && REAPER_SILENT.has(match.kind)) return;
      if (match) {
        const options = VOICES[e.faction]?.[match.kind];
        if (options && (!options[0].includes('{ship}') || match.name)) {
          text = this.phrase(e.faction + match.kind, options).replace('{ship}', match.name);
        }
        if (match.kind === 'fighters_launch') station = 'Flight control';
      }
      this.offer({ t: e.t, faction: e.faction, allied: e.side === this.side, station, text },
        !match ? 8 : match.kind.includes('capital') || match.kind === 'heavy_losses' ? 5 : 2);
      return;
    }
    if (e.type !== 'barriers_down' && e.type !== 'subsystem_disabled' && e.type !== 'fighters_launched' &&
        e.type !== 'ship_withdrawing' && e.type !== 'ftl_arrival' && e.type !== 'reinforcement_arrival') return;
    // Fleet-scale volleys can produce thousands of events. Gate before lookup.
    if ((this.cooldowns.get(e.type) ?? 0) > this.clock) return;
    const isFleet = e.type === 'ftl_arrival' || e.type === 'reinforcement_arrival';
    const sender = isFleet ? sim.fleets.get(e.fleetId)?.spec : sim.getShip(e.type === 'fighters_launched' ? e.carrierId : e.shipId);
    if (!sender || sender.side !== this.side || UNCREWED.has(sender.faction)) return;
    if ('role' in sender && (!sender.alive || sender.escaped || sender.role === 'fighter')) return;
    const kind = e.type === 'subsystem_disabled' ? e.subsystem : e.type;
    this.cooldowns.set(e.type, this.clock + (isFleet ? 4 : 13));
    const text = this.phrase(kind, shipCalls[kind]);
    this.offer({ t: e.t, faction: sender.faction, allied: true, station: sender.name, text }, isFleet ? 6 : 3);
  }

  advance(dt: number, reserved = false) {
    this.clock += dt;
    if (reserved || this.channel === 'off') {
      this.pending.length = 0;
      this.current = undefined;
      return;
    }
    if (this.current && this.until > this.clock && (this.current.allied || this.channel === 'all')) return this.current;
    this.current = undefined;
    while (this.pending.length) {
      const item = this.pending.shift()!;
      if (this.clock - item.received > 6 || (!item.line.allied && this.channel === 'friendly')) continue;
      this.current = item.line;
      this.until = this.clock + Math.max(4.25, Math.min(8, 1.1 + item.line.text.length / 16));
      return this.current;
    }
  }
}
