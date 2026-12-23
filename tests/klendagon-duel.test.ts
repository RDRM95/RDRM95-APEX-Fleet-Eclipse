import { describe, expect, it } from 'vitest';
import { buildCustomBattle, buildScenario } from '@/scenarios';
import { klendagonDuel } from '@/scenarios/klendagon';
import { deploymentSummary } from '@/ui/screens/fleetSize';

describe('Named hulls in the fleet builder', () => {
  it('stages a Prime APEX duel and keeps the selected seed', () => {
    const config = buildCustomBattle(klendagonDuel(52));
    expect(config.seed).toBe(52);
    expect(config.engagementRange).toBe('standard');
    expect(config.rules.id).toBe('prime_apex');
    expect(config.fleets.flatMap(f => f.ships)).toEqual([
      { classId: 'cerberus_klendagon', count: 1, names: ['Project Klendagon'] },
      { classId: 'sovereign', count: 1, names: ['Sovereign'] },
    ]);
    expect(config.fleets[1].oculus).toBe(0);
    expect(config.fleets[1].position.z - config.fleets[0].position.z).toBe(94);
  });

  it('keeps every named vessel in saved fleets and waves', () => {
    const input = klendagonDuel(51);
    input.sideA.arrivalTime = 9;
    input.extraA = [{ ...input.sideA, name: 'First', arrivalTime: 0, counts: { cerberus_klendagon: 2 } }];
    input.reinforcementTime = 15;
    input.reinforcementCounts = { sovereign: 5 };
    expect(deploymentSummary(input)).toEqual({ starting: 3, total: 9, later: 6, classes: 2 });
    const { fleets } = buildCustomBattle(input);
    expect(fleets.map(f => f.name)).toEqual(['Project Klendagon', 'Sovereign', 'First', 'Sovereign reinforcements']);
    expect(fleets.flatMap(f => f.ships).map(group => group.count)).toEqual([1, 1, 2, 5]);
  });

  it('uses the named Reaper in the Citadel mission', () => {
    const battle = buildScenario('battle_of_the_citadel', 'strict_lore', 3);
    expect(battle.fleets.filter(f => f.faction === 'reaper').flatMap(f => f.ships)).toEqual([
      { classId: 'sovereign', count: 1, names: ['Sovereign'] },
    ]);
  });
});
