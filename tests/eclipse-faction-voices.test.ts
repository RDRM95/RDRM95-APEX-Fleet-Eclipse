import { describe, expect, it } from 'vitest';
import { FACTIONS, type CommsEvent } from '@/data/factions';
import type { FactionId } from '@/data/types';
import { CALL_VOICES, callFor, type Call } from '@/simulation/commandCalls';
import { BattleRadio } from '@/ui/battleRadio';
import { STATIONS, VOICES } from '@/ui/radioVoices';
import { SHIP_CALLS, type ShipCall } from '@/ui/shipCalls';

const empty = { fleets: new Map(), getShip: () => undefined };
const factions = Object.keys(FACTIONS) as FactionId[];
const kinds = Object.keys(FACTIONS.alliance.comms) as CommsEvent[];
const REAPER_SILENT: CommsEvent[] = ['focus_fire', 'enemy_destroyed', 'fighters_launch'];
const spoken = (faction: FactionId): CommsEvent[] => faction === 'reaper' ? kinds.filter(k => !REAPER_SILENT.includes(k)) : kinds;
const lines = (faction: FactionId, kind: CommsEvent): string[] => (VOICES[faction] as Partial<Record<CommsEvent, string[]>>)[kind] ?? [];

describe('Faction voices on the battle radio', () => {
  it('gives every faction at least two lines of its own for every kind of call', () => {
    expect(Object.keys(VOICES).sort()).toEqual([...factions].sort());
    expect(Object.keys(STATIONS).sort()).toEqual([...factions].sort());
    const owner = new Map<string, FactionId>();
    for (const faction of factions) for (const kind of spoken(faction)) {
      const set = lines(faction, kind);
      expect(set.length, `${faction} ${kind}`).toBeGreaterThanOrEqual(2);
      expect(new Set(set).size, `${faction} ${kind}`).toBe(set.length);
      for (const text of set) {
        // No faction borrows another's line, and none says the same thing for two kinds of call.
        expect(owner.get(text), text).toBeUndefined();
        owner.set(text, faction);
        expect(text.length, text).toBeLessThanOrEqual(90);
        expect(text.trim(), text).toBe(text);
      }
    }
    for (const quiet of REAPER_SILENT) expect(lines('reaper', quiet)).toEqual([]);
  });
  it('names no enemy and no place, so a line is right in any battle', () => {
    for (const faction of factions) for (const kind of spoken(faction)) for (const text of lines(faction, kind))
      expect(text, `${faction} ${kind}`).not.toMatch(/\breapers?\b|\bearth\b|palaven|thessia|rannoch|citadel|\bsol\b|old machine/i);
  });
  it('carries a ship’s name exactly where the simulation gives one', () => {
    for (const faction of factions) for (const kind of spoken(faction)) {
      const named = kind === 'ally_lost' && FACTIONS[faction].comms.ally_lost.every(text => text.includes('{ship}'));
      for (const text of lines(faction, kind)) expect(text.includes('{ship}'), `${faction} ${kind}: ${text}`).toBe(named);
    }
  });
  it('replaces every line the simulation sends with the speaker’s own, under the speaker’s own station', () => {
    for (const faction of factions) for (const kind of spoken(faction)) {
      const radio = new BattleRadio('A', 3, true);
      let t = 0;
      for (let i = 0; i < 3; i++) for (const phrase of FACTIONS[faction].comms[kind])
        radio.receive({ type: 'comms', side: 'A', faction, t: t += 20, text: phrase.replace('{ship}', 'Halcyon') }, empty);
      expect(radio.log.length, `${faction} ${kind}`).toBeGreaterThan(0);
      for (const heard of radio.log) {
        const from = lines(faction, kind).map(text => text.replace('{ship}', 'Halcyon'));
        expect(from, `${faction} ${kind}: ${heard.text}`).toContain(heard.text);
        expect(heard.station).toBe(kind === 'fighters_launch' ? 'Flight control' : STATIONS[faction]);
        if (kind === 'ally_lost' && FACTIONS[faction].comms.ally_lost[0].includes('{ship}')) expect(heard.text).toContain('Halcyon');
      }
      // It does not say the same thing every time.
      if (FACTIONS[faction].comms[kind].length * 3 >= 2) expect(new Set(radio.log.map(l => l.text)).size, `${faction} ${kind}`).toBeGreaterThan(1);
    }
  });
  it('gives every faction but the Reapers its own ship calls, in its own words for its own equipment', () => {
    const calls: ShipCall[] = ['barriers_down', 'engines', 'weapons', 'sensors', 'fighters_launched', 'ship_withdrawing', 'ftl_arrival', 'reinforcement_arrival'];
    expect(Object.keys(SHIP_CALLS).sort()).toEqual(factions.filter(f => f !== 'reaper').sort());
    const fleet = new Set(factions.flatMap(f => spoken(f).flatMap(kind => lines(f, kind))));
    const owner = new Map<string, string>();
    for (const [faction, table] of Object.entries(SHIP_CALLS)) {
      expect(Object.keys(table).sort(), faction).toEqual([...calls].sort());
      for (const call of calls) {
        expect(table[call].length, `${faction} ${call}`).toBeGreaterThanOrEqual(2);
        for (const text of table[call]) {
          expect(owner.get(text), text).toBeUndefined();
          owner.set(text, faction);
          expect(fleet.has(text), text).toBe(false);
          expect(text.length, text).toBeLessThanOrEqual(90);
          expect(text).not.toMatch(/\breapers?\b|\bearth\b|palaven|thessia|rannoch|citadel|\bsol\b/i);
        }
      }
    }
    // Each calls its defences what its own ships carry.
    const word = (faction: FactionId) => SHIP_CALLS[faction]!.barriers_down.join(' ');
    for (const faction of ['alliance', 'turian', 'asari', 'salarian', 'quarian', 'geth', 'cerberus'] as const) expect(word(faction), faction).toMatch(/barrier/i);
    for (const faction of ['unsc', 'covenant', 'sangheili', 'starfleet', 'galactic_empire', 'imperium'] as const) expect(word(faction), faction).toMatch(/shield/i);
    expect(word('imperium')).toMatch(/void shields/i);
    expect(SHIP_CALLS.unsc!.ftl_arrival.join(' ')).toMatch(/slipspace/i);
    expect(SHIP_CALLS.starfleet!.ftl_arrival.join(' ')).toMatch(/warp/i);
    expect(SHIP_CALLS.galactic_empire!.ftl_arrival.join(' ')).toMatch(/hyperspace/i);
  });
  it('speaks a damaged ship’s call in its own faction’s voice, and keeps a Reaper silent', () => {
    const ship = (faction: FactionId, side: 'A' | 'B' = 'A') => ({ id: 's', name: 'Halcyon', faction, side, alive: true, escaped: false, role: 'cruiser' });
    for (const faction of factions) {
      const hull = ship(faction);
      const sim = { fleets: new Map([['f', { spec: { id: 'f', name: 'Second Wing', faction, side: 'A' } }]]), getShip: () => hull } as never;
      const radio = new BattleRadio('A', 5, true);
      radio.receive({ type: 'barriers_down', shipId: 's', t: 1 }, sim);
      radio.advance(20);
      radio.receive({ type: 'subsystem_disabled', shipId: 's', subsystem: 'engines', level: 0, t: 21 }, sim);
      radio.advance(20);
      radio.receive({ type: 'reinforcement_arrival', fleetId: 'f', t: 41 } as never, sim);
      if (faction === 'reaper') { expect(radio.log).toEqual([]); continue; }
      const table = SHIP_CALLS[faction]!;
      expect(radio.log.map(l => l.station), faction).toEqual(['Halcyon', 'Halcyon', 'Second Wing']);
      expect(table.barriers_down, faction).toContain(radio.log[0].text);
      expect(table.engines, faction).toContain(radio.log[1].text);
      expect(table.reinforcement_arrival, faction).toContain(radio.log[2].text);
    }
    // An enemy ship's damage is not on your net.
    const enemy = ship('turian', 'B'), radio = new BattleRadio('A', 5, true);
    radio.receive({ type: 'barriers_down', shipId: 's', t: 1 }, { fleets: new Map(), getShip: () => enemy } as never);
    expect(radio.log).toEqual([]);
  });
  it('words the commander call-outs per faction, with a bearing only where a crew would give one', () => {
    const calls: Call[] = ['flank', 'turn_in', 'commit', 'regroup', 'reinforce', 'arrival', 'handover', 'stand', 'sortie'];
    expect(CALL_VOICES.length).toBeGreaterThanOrEqual(19);
    const seen = new Set<string>();
    for (const faction of ['alliance', ...CALL_VOICES]) for (const call of calls) {
      const text = callFor(faction, call, 'port');
      expect(text).not.toContain('{side}');
      expect(seen.has(text), text).toBe(false);
      seen.add(text);
      expect(text.length).toBeLessThanOrEqual(90);
      if (faction === 'reaper') expect(text).not.toMatch(/\bport\b|starboard/);
      else if (call === 'flank' || call === 'arrival') expect(text, `${faction} ${call}`).toContain('port');
    }
    // A faction with no voice of its own for these speaks as a navy does.
    expect(callFor('player_civ', 'flank', 'starboard')).toBe(callFor('alliance', 'flank', 'starboard'));
  });
});
