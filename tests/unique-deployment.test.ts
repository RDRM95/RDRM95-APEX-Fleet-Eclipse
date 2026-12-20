import { describe, expect, it } from 'vitest';
import { getShipClass } from '@/data/ships';
import { buildCustomBattle } from '@/scenarios';
import { klendagonDuel } from '@/scenarios/klendagon';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { resolveQuickBattle } from '@/simulation/quickBattle';
import { RemoteBattle } from '@/simulation/remoteBattle';
import type { ToWorker } from '@/simulation/simWorkerCore';
import { isUniqueHull, uniqueBattleConfig, uniqueDeployments } from '@/simulation/uniqueHulls';
import { isShipAllowedInRules } from '@/timelines/lore';
import { getPreset } from '@/timelines/presets';

const encounter = () => buildCustomBattle(klendagonDuel(52));

describe('Named hull deployment across the battle', () => {
  it('keeps Sovereign distinct from the standard capital class without changing the class balance', () => {
    const sovereign = getShipClass('sovereign'), capital = getShipClass('reaper_capital');
    expect(isUniqueHull(sovereign.id)).toBe(true);
    expect(isUniqueHull(capital.id)).toBe(false);
    expect(isShipAllowedInRules(sovereign, getPreset('strict_lore'))).toBe(true);
    expect(sovereign).toMatchObject({ name: 'Sovereign', lengthM: { value: 2000 }, role: capital.role,
      hull: capital.hull, barriers: capital.barriers, hardpoints: capital.hardpoints, pointValue: capital.pointValue });
    const config = encounter(), fleet = config.fleets[1];
    fleet.ships.push({ classId: 'harbinger', count: 1 }, { classId: 'reaper_capital', count: 5 });
    expect(uniqueBattleConfig(config)).toBe(config);
    const sim = new BattleSimulation(config);
    expect(sim.ships.filter(s => s.classId === 'reaper_capital')).toHaveLength(5);
    expect(sim.ships.filter(s => s.classId === 'harbinger')).toHaveLength(1);
    expect(sim.ships.filter(s => s.classId === 'sovereign').map(s => s.name)).toEqual(['Sovereign']);
  });

  it('resolves duplicate groups, teams and waves identically in simulation, mirror and estimator', () => {
    const config = encounter(), [project, sovereign] = config.fleets;
    project.ships = [{ classId: 'cerberus_klendagon', count: 55, names: ['Renamed'] }];
    sovereign.ships = [{ classId: 'sovereign', count: 0 }, { classId: 'sovereign', count: 7 },
      { classId: 'sovereign', count: 1 }];
    config.fleets = [
      { ...sovereign, id: 'reserve', arrivalTime: 0.25, ships: [...sovereign.ships, { classId: 'reaper_capital', count: 3 }] },
      project, sovereign, { ...project, id: 'other-side', side: 'B' },
      { ...sovereign, id: 'late', arrivalTime: 0.5 },
    ];
    const original = structuredClone(config);
    const sim = new BattleSimulation(config);
    expect(sim.config.fleets.map(f => f.id)).toEqual(['reserve', project.id, sovereign.id]);
    expect(sim.ships.map(s => s.name)).toEqual(['Project Klendagon', 'Sovereign']);
    const sent: ToWorker[] = [];
    const remote = new RemoteBattle(config, message => sent.push(message), SIM_DT);
    expect(sent).toEqual([{ type: 'start', config: sim.config }]);
    expect(remote.ships.map(s => s.name)).toEqual(sim.ships.map(s => s.name));
    for (let i = 0; i < 20; ++i) sim.step();
    expect(sim.ships).toHaveLength(5);
    expect(sim.ships.filter(s => s.classId === 'reaper_capital')).toHaveLength(3);
    expect(resolveQuickBattle(config).shipsAnalysed).toBe(5);
    expect(config).toEqual(original);
    expect(() => resolveQuickBattle({ ...config, rules: getPreset('strict_lore') })).toThrow(/Project Klendagon/);
  });

  it('honours the first scheduled arrival when only reinforcements request an identity', () => {
    const [project] = encounter().fleets;
    const reserve = [12, 8, 8].map((arrivalTime, i) => ({ ...project, id: 'wave-' + i, arrivalTime }));
    expect(uniqueDeployments(reserve)).toEqual([reserve[1]]);
    const ordinary = [{ ...project, ships: [{ classId: 'cerberus_cruiser', count: 8 }] }];
    expect(uniqueDeployments(ordinary)).toBe(ordinary);
  });

  it('keeps the prototype charge cycle and single-target impact independent of AU refits', () => {
    const config = encounter();
    config.rules.special.hadesRounds = true;
    config.fleets[0].techOverride = { fireRate: 2 };
    const sim = new BattleSimulation(config);
    const projector = sim.ships[0].weapons.find(w => w.def.id === 'klendagon_rift')!;
    expect(projector.cooldown).toBe(8);
    expect(projector.def).toMatchObject({ cooldown: 90, internalWarheadFraction: 0, armourBypass: 0 });
    for (let i = 0; i < 200; ++i) sim.step();
    expect(projector.ammo).toBe(2);
    expect(projector.cooldown).toBeGreaterThanOrEqual(88);
    expect(projector.cooldown).toBeLessThanOrEqual(90);
  });
});
