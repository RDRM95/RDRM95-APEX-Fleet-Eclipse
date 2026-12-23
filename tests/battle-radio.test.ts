import { describe, expect, it } from 'vitest';
import { FACTIONS } from '@/data/factions';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { BattleRadio } from '@/ui/battleRadio';

const battle = () => new BattleSimulation(buildCustomBattle({
  seed: 41, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 90,
  sideA: { faction: 'alliance', name: 'Fifth', formation: 'line_abreast', counts: { alliance_dreadnought: 3 } },
  sideB: { faction: 'reaper', name: 'Vanguard', formation: 'strike_wedge', counts: { reaper_destroyer: 4 } },
}));
const empty = { fleets: new Map(), getShip: () => undefined };
const message = (t: number, text: string) => ({ type: 'comms', side: 'A', faction: 'alliance', t, text } as const);

describe('battle radio', () => {
  it('queues traffic instead of flashing every line, prioritises friendly command and drops stale reports', () => {
    const radio = new BattleRadio('A', 41, true);
    const sim = battle();
    for (const e of sim.events) radio.receive(e, sim);
    const first = radio.advance(0);
    expect(first?.faction).toBe('alliance');
    expect(radio.advance(0)).toBe(first);
    expect(radio.advance(3)).toBe(first);
    expect(radio.advance(6)).toBeUndefined();
    expect(radio.log.map(l => l.faction)).toContain('reaper');
  });

  it('keeps real ship names and scripted lines through independently varied chatter', () => {
    const radio = new BattleRadio('A', 41, true);
    const template = FACTIONS.alliance.comms.ally_lost[0];
    const loss = template.replace('{ship}', 'SSV Cascadia');
    for (let i = 0; i < 4; i++) radio.receive(message(18 * i, loss), empty);
    expect(new Set(radio.log.map(r => r.text)).size).toBe(4);
    expect(radio.log.every(r => r.text.includes('SSV Cascadia'))).toBe(true);
    const special = 'Normandy reporting. Last ship in the formation.';
    radio.receive(message(75, special), empty);
    expect(radio.advance(0)?.text).toBe(special);
  });

  it('limits mass barrier chatter and leaves battle state and RNG untouched', () => {
    const sim = battle(), control = battle(), radio = new BattleRadio('A', sim.config.seed, true);
    const id = sim.ships[0].id;
    for (let i = 0; i < 12000; i++) radio.receive({ type: 'barriers_down', shipId: id, t: 1 }, sim);
    expect(radio.log).toHaveLength(1);
    expect(radio.log[0].station).toBe(sim.ships[0].name);
    expect(radio.log[0].text).toMatch(/barrier/i);
    sim.onEvent = e => radio.receive(e, sim);
    for (let i = 0; i < 180; i++) {
      sim.step();
      control.step();
      radio.advance(.1);
    }
    expect(sim.events).toEqual(control.events);
  });

  it('reserves special story captions, silences enemy calls, and retains the last 48 messages even with captions off', () => {
    const radio = new BattleRadio('A', 41, false);
    for (let i = 0; i < 60; i++) radio.receive(message(i, 'Channel ' + i), empty);
    expect(radio.advance(0)).toBeUndefined();
    expect(radio.log).toHaveLength(48);
    expect(radio.log[0].t).toBe(12);
    radio.channel = 'friendly';
    radio.receive({ type: 'comms', side: 'B', faction: 'reaper', t: 60, text: 'Hostile' }, empty);
    expect(radio.advance(1)).toBeUndefined();
    radio.receive(message(62, 'Friendly'), empty);
    expect(radio.advance(1)?.text).toBe('Friendly');
    expect(radio.advance(1, true)).toBeUndefined();
    expect(radio.advance(1)).toBeUndefined();
  });
});
