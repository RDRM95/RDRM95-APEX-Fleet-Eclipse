import { isUniqueHull } from '@/simulation/uniqueHulls';
import { buildCustomBattle, countsForFaction, type CustomBattleInput } from '@/scenarios';
import type { LocationId } from '@/rendering/locations';

export type FleetSetup = CustomBattleInput & { location?: LocationId };
export type FleetPresetRules = 'strict_lore' | 'canon_me3';
export const battleSizes = [128, 1024, 2048] as const;

/** Sandbox force mixes, not historical fleet counts. The line ships have
 * no hangars. An explicit zero also wins over Settings → Oculus swarms. */
export function fleetPreset(input: FleetSetup, perSide: number, rulesId: FleetPresetRules = 'strict_lore'): FleetSetup {
  const groups = perSide / 32;
  if (!Number.isSafeInteger(perSide) || !Number.isInteger(groups) || groups < 1)
    throw Error('The balanced headcount presets use groups of 32 vessels.');
  return {
    ...input, rulesId, rosterMode: 'mass_effect',
    sideA: {
      faction: 'alliance', name: 'Alliance battle line', formation: 'line_abreast', arrivalTime: 0,
      counts: { alliance_dreadnought: groups * 4, alliance_cruiser: groups * 11, alliance_frigate: groups * 17 },
    },
    sideB: {
      faction: 'reaper', name: 'Reaper vanguard', formation: 'strike_wedge', arrivalTime: 0,
      counts: { reaper_capital: groups, reaper_destroyer: groups * 31 }, oculus: 0,
    },
    extraA: [], extraB: [], reinforcementTime: 0, reinforcementFaction: 'reaper', reinforcementCounts: {},
  };
}

/** Reproduce the four fleet totals from the APEX battle. The class mix is
 * illustrative. For the benchmark all four groups assemble at tick zero.
 * A new object on each call keeps the editor independent of subsequent runs. */
export function fourFleetPreset(): FleetSetup {
  return {
    seed: 42, rulesId: 'prime_apex', rosterMode: 'mass_effect',
    environment: 'deep_space', theatreLayout: 'three_dimensional', startingDistanceKm: 24, maxDuration: 420,
    sideA: {
      faction: 'alliance', name: 'Systems Alliance', formation: 'line_abreast',
      counts: { alliance_fighter: 3000, alliance_frigate: 2000, alliance_cruiser: 600, alliance_dreadnought: 94 },
    },
    extraA: [{
      faction: 'cerberus', name: 'Cerberus', formation: 'line_abreast',
      counts: { cerberus_fighter: 2000, cerberus_frigate: 1200, cerberus_cruiser: 300, cerberus_dreadnought: 51 },
    }],
    sideB: {
      faction: 'reaper', name: 'Reaper first wave', formation: 'strike_wedge',
      counts: { reaper_capital: 301, reaper_destroyer: 1300 },
    },
    extraB: [{
      faction: 'reaper', name: 'Reaper second wave', formation: 'strike_wedge',
      counts: { reaper_capital: 205, reaper_destroyer: 1300 },
    }],
  };
}

/** Same forces, rules and deployment as scripts/doctrine-benchmark.ts 1200 24 strict_lore 2048. */
export function armadaBenchmarkConfig() {
  return buildCustomBattle(fleetPreset({
    seed: 42, environment: 'deep_space', rulesId: 'strict_lore', theatreLayout: 'three_dimensional',
    startingDistanceKm: 24, maxDuration: 420,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: {} },
    sideB: { faction: 'reaper', name: 'B', formation: 'strike_wedge', counts: {} },
  }, 2048, 'strict_lore'));
}

// Match simulation priority when opening older or hand-built setups. A
// reservation that is not scheduled does not take a ship from a live fleet.
export function uniqueAssignments(input: FleetSetup) {
  const slots = [input.sideA, input.sideB, ...(input.extraA ?? []), ...(input.extraB ?? [])]
    .map(f => ({ counts: f.counts, label: f.name, time: f.arrivalTime ?? 0, faction: f.faction }));
  if (input.reinforcementCounts && (input.reinforcementTime ?? 0) > 0)
    slots.push({ counts: input.reinforcementCounts, label: 'Side B reinforcements', time: input.reinforcementTime!, faction: input.reinforcementFaction ?? input.sideB.faction });
  const owners = new Map<string, typeof slots[number]>();
  for (const slot of slots.sort((a, b) => a.time - b.time)) {
    for (const [id, count] of Object.entries(countsForFaction(slot.counts, slot.faction)))
      if (count && isUniqueHull(id) && !owners.has(id)) owners.set(id, slot);
  }
  return owners;
}

/** Count individual vessels, including scheduled waves only when enabled.
 * Embarked craft have not deployed, so they do not belong in either number. */
export function deploymentSummary(input: FleetSetup) {
  const owners = uniqueAssignments(input);
  const classes = new Set<string>();
  let starting = 0, later = 0;
  const add = (counts: Record<string, number>, faction: FleetSetup['sideA']['faction'], delayed: boolean) => {
    for (const [id, n] of Object.entries(countsForFaction(counts, faction))) {
      if (!n || (owners.has(id) && owners.get(id)!.counts !== counts)) continue;
      classes.add(id);
      if (delayed) later += n;
      else starting += n;
    }
  };
  for (const fleet of [input.sideA, input.sideB, ...(input.extraA ?? []), ...(input.extraB ?? [])]) {
    add(fleet.counts, fleet.faction, (fleet.arrivalTime ?? 0) > 0);
  }
  if ((input.reinforcementTime ?? 0) > 0) {
    add(input.reinforcementCounts ?? {}, input.reinforcementFaction ?? input.sideB.faction, true);
  }
  return { starting, later, total: starting + later, classes: classes.size };
}
