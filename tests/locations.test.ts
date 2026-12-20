import { describe, expect, it } from 'vitest';
import { battleLocation, isLocation, LOCATIONS, locationIds } from '@/rendering/locations';
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment';
import { buildCustomBattle } from '@/scenarios';

describe('orbital location routing', () => {
  it('renders the chosen setting after cloning the configuration to a worker', () => {
    const config = buildCustomBattle({
      environment: 'deep_space', rulesId: 'canon_me3', seed: 43, startingDistanceKm: 70,
      sideA: { name: 'Survey group', faction: 'alliance', formation: 'line_abreast', counts: { alliance_cruiser: 3 } },
      sideB: { name: 'Picket', faction: 'reaper', formation: 'strike_wedge', counts: { collector_cruiser: 2 } },
    });
    expect(locationIds).toHaveLength(16);
    for (const id of locationIds) {
      const clone = structuredClone(config);
      clone.environment = LOCATIONS[id].environment;
      clone.worldState = { ...clone.worldState, orbitalLocation: id };
      const which = battleLocation(clone);
      expect(which).toBe(id);
      const env = buildEnvironment(which, false, 'low');
      expect(env.group.getObjectByName('starfield')).toBeTruthy();
      if (which === 'relay') expect(env.group.getObjectByName('charon-mass-relay')).toBeTruthy();
      if (which === 'citadel') expect(env.group.getObjectByName('citadel')).toBeTruthy();
      if (which === 'collector_base') expect(env.group.getObjectByName('collector-hive')).toBeTruthy();
      if (which === 'dark_space') expect(env.planet).toBeUndefined();
      disposeEnvironment(env);
    }
  });
  it('resolves campaign identifiers, invalid and pre-atlas saves, without changing the scenario', () => {
    for (const [campaignSystem, expected] of [
      ['exodus','eden_prime'], ['horizon','horizon'], ['krogan_dmz','tuchanka'],
      ['tasale','illium'], ['kite_nest','kharshan'], ['pax','noveria'], ['omega','deep_space'],
    ]) {
      expect(battleLocation({ scenarioId: 'campaign', environment: 'deep_space', worldState: { campaignSystem } })).toBe(expected);
    }
    expect(battleLocation({ scenarioId: 'apex_horizon_guard', environment: 'deep_space' })).toBe('horizon');
    expect(battleLocation({ scenarioId: 'custom', environment: 'relay' })).toBe('relay');
    expect(battleLocation({ scenarioId: 'custom', environment: 'relay', worldState: {orbitalLocation:'dark_space'} })).toBe('relay');
    expect(battleLocation({ scenarioId: 'custom', environment: 'deep_space', worldState: {orbitalLocation:'prototype'} })).toBe('deep_space');
    for (const bad of [null, undefined, {}, 'toString', 'constructor','__proto__']) expect(isLocation(bad)).toBe(false);
  });
});
