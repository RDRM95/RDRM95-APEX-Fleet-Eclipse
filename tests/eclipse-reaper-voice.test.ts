import { describe, expect, it } from 'vitest';
import { FACTIONS, type CommsEvent } from '@/data/factions';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { BattleRadio } from '@/ui/battleRadio';

const empty = { fleets: new Map(), getShip: () => undefined };
const NAVY = /\b(port|starboard|stand by|guns to bear|keep the pressure|contacts?|signatures|command)\b/i;
const MACHINE = /designated|terminat|parameters|\bunit\b|detected|re-evaluation|unanticipated|unexpected/i;

describe('The Reaper voice', () => {
  it('speaks in its own register for every kind of call, and says nothing where a navy would chatter', () => {
    const bank = FACTIONS.reaper.comms;
    const heard = new Map<CommsEvent, string[]>();
    let t = 0;
    for (const kind of Object.keys(bank) as CommsEvent[]) {
      const radio = new BattleRadio('A', 7, true);
      for (let i = 0; i < 6; i++) for (const text of bank[kind]) radio.receive({ type: 'comms', side: 'B', faction: 'reaper', t: t += 20, text }, empty);
      heard.set(kind, radio.log.map(line => line.text));
    }
    for (const quiet of ['focus_fire', 'enemy_destroyed', 'fighters_launch'] as const) expect(heard.get(quiet), quiet).toEqual([]);
    for (const [kind, lines] of heard) {
      if (!lines.length) continue;
      for (const text of lines) {
        expect(bank[kind], text).not.toContain(text);
        expect(text, kind).not.toMatch(MACHINE);
        expect(text, kind).not.toMatch(NAVY);
        expect(text).not.toMatch(/voices reach/i);
      }
      // More than one way of saying it.
      expect(new Set(lines).size, kind).toBeGreaterThan(1);
    }
    expect([...heard.values()].filter(lines => lines.length)).toHaveLength(Object.keys(bank).length - 3);
  });
  it('answers an enemy manoeuvre as a Reaper, and fights without manoeuvre or retreat', () => {
    const fleet = (faction: 'alliance' | 'reaper', counts: Record<string, number>) => ({ name: faction, faction, formation: 'line_abreast' as const, counts, arrivalTime: 0, oculus: 0 });
    const config = buildCustomBattle({ seed: 52, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 90, theatreLayout: 'three_dimensional', ftlApproach: 'off',
      sideA: fleet('alliance', { alliance_dreadnought: 3, alliance_cruiser: 8 }), extraA: [fleet('alliance', { alliance_frigate: 14 }), fleet('alliance', { alliance_cruiser: 8, alliance_frigate: 6 })],
      sideB: fleet('reaper', { reaper_destroyer: 3 }), extraB: [fleet('reaper', { reaper_destroyer: 2 }), fleet('reaper', { reaper_destroyer: 2 })] });
    const sim = new BattleSimulation(config);
    while (!sim.finished && sim.time < 70) sim.step();
    const reapers = sim.commanders.find(c => c.side === 'B')!;
    expect(reapers.temperament).toBe('relentless');
    expect(reapers.log.filter(m => m.kind === 'flank' || m.kind === 'regroup' || m.kind === 'return')).toEqual([]);
    // The Alliance commander manoeuvres, and the Reapers remark on it without a bearing or an order.
    expect(sim.commanders.find(c => c.side === 'A')!.log.length).toBeGreaterThan(0);
    const bank = new Set(Object.values(FACTIONS.reaper.comms).flat());
    const said = sim.events.filter(e => e.type === 'comms' && e.faction === 'reaper' && !bank.has(e.text)).map(e => (e as { text: string }).text);
    expect(said.length).toBeGreaterThan(0);
    for (const text of said) expect(text).not.toMatch(NAVY);
  }, 240000);
});
