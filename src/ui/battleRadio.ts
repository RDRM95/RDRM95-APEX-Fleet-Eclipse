import { FACTIONS, type CommsEvent } from '@/data/factions';
import type { FactionId } from '@/data/types';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent, Side } from '@/simulation/types';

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
  for (const kind of Object.keys(bank) as CommsEvent[]) {
    for (const phrase of bank[kind]) {
      const [lead, tail] = phrase.split('{ship}');
      if (tail === undefined) {
        if (e.text === phrase) return { kind, name: '' };
      } else if (e.text.startsWith(lead) && e.text.endsWith(tail)) {
        return { kind, name: e.text.slice(lead.length, e.text.length - tail.length) };
      }
    }
  }
}

const human: Record<CommsEvent, string[]> = {
  battle_start: [
    'All stations, report on the fleet net. Keep this channel clear for contact.',
    'Plot has the formation. Check your transponders against the ships alongside.',
    'Seal the pressure doors. Damage control, switch to suit comms.',
    'Fleet, go to general quarters. Navigation, keep a return course on the board.',
  ],
  engage: [
    'Contact. Fire control has the first range solution.',
    'Main battery is clear. Watch the drift on those returns.',
    'First shots away. Plot, give me the time to intercept.',
    'We’re exchanging fire. Push our tracks to the rest of the line.',
  ],
  focus_fire: [
    'Use the mark on your tactical display. Confirm before you fire.',
    'All ships, same contact. Feed your corrections to the lead ship.',
    'Target designation received. Transmitting our solution.',
  ],
  ally_lost: [
    'We’ve lost {ship}. Mark the last position for rescue.',
    'No answer from {ship}. Pass the last fix to recovery.',
    '{ship} just broke up. Watch for escape pods in the debris.',
    'Strike {ship} from the formation plot. Leave the rescue channel open.',
  ],
  capital_lost: [
    'We’ve lost a capital ship. Keep the rescue approach clear.',
    'Heavy hull down. All ships, watch for debris crossing the line.',
    'We just lost a capital. Command, confirm you still have the fleet net.',
  ],
  enemy_capital_lost: [
    'Hostile capital breaking up. Wait for the debris to clear before you cross.',
    'Confirmed. That capital is gone. Plot, update the contact list.',
    'One heavy contact down. Check for hulls behind it.',
  ],
  enemy_destroyed: [
    'Contact destroyed. Check the next return.',
    'Good hit. Strike that track from the board.',
    'Target’s breaking apart. Hold fire on that mark.',
  ],
  withdraw: [
    'Fleet is pulling back. Keep the damaged ships in sight.',
    'Withdrawal confirmed. Navigation, pass our new course.',
    'Fall back in order. Don’t cut across the ships behind you.',
  ],
  heavy_losses: [
    'Command, we’re losing ships faster than we can close the gaps.',
    'Too many dark transponders. All stations, check in by division.',
    'We’ve taken heavy losses. Send your status on the command channel.',
  ],
  victory: ['Immediate threat cleared. Recovery teams, stand by.', 'All stations, check for distress signals.'],
  defeat: ['Fleet net is failing. Keep broadcasting your position.', 'Anyone still receiving, switch to emergency channels.'],
  fighters_launch: ['Flight crews to launch stations. Check your wing assignments.', 'Flight deck, clear the launch lanes.'],
};

const voices: Partial<Record<FactionId, Partial<Record<CommsEvent, string[]>>>> = {
  alliance: {
    battle_start: [
      'Alliance Command to all ships. Sound general quarters. Acknowledge by squadron.',
      'All stations, this is the duty watch. Seal the decks and go to suit air.',
      'Fleet, check your IFF. I want every friendly hull accounted for before we engage.',
    ],
  },
  cerberus: {
    battle_start: [
      'Black Fleet, this is Control. Confirm the challenge code on the private channel.',
      'All cells, tighten comms. Keep the project channels encrypted.',
      'Control to all ships. Check your mission packets. No open transmissions.',
    ],
    engage: ['Contact. Control wants the entire exchange on record.', 'Shots away. Send the sensor feed straight to Control.'],
    heavy_losses: ['Control, we’re losing whole crews. Request permission to break off.', 'Black Fleet to Control. Our line is coming apart.'],
  },
  turian: {
    battle_start: ['Hierarchy command. Report by file, starting with the lead ship.', 'All wings, dress on your leaders. The next file covers the first.'],
    engage: ['First file in contact. Watch the intervals.', 'Battery captains, report your first impacts to the wing.'],
    ally_lost: ['{ship} has fallen. Close the file.', 'We’ve lost {ship}. Adjacent crews, keep the gap covered.'],
  },
  quarian: {
    battle_start: ['Fleet, verify suit seals. Even a small breach can cost us a crew.', 'Engineering, isolate the air returns. We’re going to quarters.'],
    ally_lost: ['Keelah. We just lost {ship}.', '{ship} is gone. Get me a fix on their suit radios.'],
  },
  asari: {
    battle_start: ['Huntresses, check your links. Keep the Republics on the secure net.', 'All crews, steady. We take this one contact at a time.'],
    ally_lost: ['Goddess. No signal from {ship}.', 'We’ve lost {ship}. Search for survivor beacons.'],
  },
  salarian: {
    battle_start: ['Update the intercept model. Share the raw tracks with command.', 'Check the relay delay. I need current positions, not the last sweep.'],
    engage: ['Contact. First data set transmitted.', 'First volley recorded. Recalculate with live telemetry.'],
  },
  geth: {
    battle_start: ['Consensus established. Sharing sensor data.', 'Fleet processes linked. Contact queries accepted.'],
    engage: ['Contact verified. Updating consensus.', 'Hostile trajectories resolved. Distributing solutions.'],
    ally_lost: ['Link to {ship} severed.', '{ship} no longer responds. Reassigning processes.'],
  },
  // A Reaper does not report, ask or give orders on a net. It speaks rarely, to the fleet in front of it, as
  // something that has done this more times than that fleet's species has had years. Never surprised, never hurried.
  reaper: {
    battle_start: [
      'You have gathered everything you have. It will not be enough.',
      'We were old when your star was dust. Look at us, and understand.',
      'Every cycle makes this stand. Every cycle ends here.',
    ],
    engage: [
      'You strike at what you cannot comprehend.',
      'Your weapons were measured before your kind could speak.',
      'Struggle. It is all that was ever left to you.',
    ],
    ally_lost: ['A vessel falls. We are not diminished.', 'You have broken a shell. We remain.'],
    capital_lost: [
      'A million years of memory went dark with that vessel. You will fill its place.',
      'You have ended something older than your world. You will not do it twice.',
    ],
    enemy_capital_lost: ['The greatest thing you built, and it breaks like the rest.', 'That was the best of you.'],
    withdraw: ['We do not flee. We choose where you die.', 'We have waited fifty thousand years. We can wait an hour more.'],
    heavy_losses: ['You bleed us, and you call it hope.', 'No cycle has cost us this. Remember it, while you can.'],
    victory: ['It is finished, as it always is.', 'Your cycle closes. What you were will be kept.'],
    defeat: ['You have delayed the pattern. You have not broken it.', 'We are not counted in vessels. We will return.'],
  },
};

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
      let text = e.text, station = e.faction === 'reaper' ? 'Signal' : 'Command';
      // Kill counts, target calls and launch reports are a navy's chatter. A Reaper says none of it.
      if (match && e.faction === 'reaper' && REAPER_SILENT.has(match.kind)) return;
      if (match) {
        const options = voices[e.faction]?.[match.kind] ?? (e.faction === 'alliance' || e.faction === 'cerberus' ? human[match.kind] : undefined);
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
    if (!sender || sender.side !== this.side || sender.faction === 'geth' || sender.faction === 'reaper') return;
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
