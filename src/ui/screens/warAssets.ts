import { SHIP_CLASSES } from '@/data/ships';
import { FACTIONS } from '@/data/factions';
import { countsForFaction, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';

// Original ME3 campaign asset cards before story modifiers. See docs/war-assets.md.
// Only the Ascension anchors the conversion. Campaign credit for a named fleet
// or a hero ship does not establish a price for every vessel of that class.
export const references = [
  { name: 'Destiny Ascension', tms: 70 },
  { name: 'Alliance First Fleet', tms: 90 },
  { name: 'Asari Second Fleet', tms: 90 },
  { name: 'Turian Seventh Fleet', tms: 90 },
  { name: 'Salarian First Fleet', tms: 150 },
  { name: 'Quarian Heavy Fleet', tms: 200 },
  { name: 'Geth Fleet', tms: 300 },
  { name: 'Alliance Frigate Normandy SR-2', tms: 50 },
  { name: 'Alliance Cruiser Shanghai', tms: 40 },
] as const;

export type AssetSide = 'A' | 'B';
export const strength = (points: number) => points * references[0].tms / SHIP_CLASSES.destiny_ascension.pointValue;
export function readiness(rating: number) {
  return Number.isFinite(rating) ? Math.max(50, Math.min(100, Math.round(rating))) : 50;
}

export function fleetAssets(setup: CustomBattleInput, side: AssetSide) {
  const fleets = side === 'A' ? [setup.sideA, ...setup.extraA ?? []] : [setup.sideB, ...setup.extraB ?? []];
  const reserve = setup.reinforcementFaction ?? setup.sideB.faction;
  if (side === 'B' && (setup.reinforcementTime ?? 0) > 0) fleets.push({
    faction: reserve, name: FACTIONS[reserve].shortName + ' reinforcements', formation: setup.sideB.formation,
    counts: setup.reinforcementCounts ?? {}, arrivalTime: setup.reinforcementTime,
  });
  // Class totals only. Carrier wings are included in the parent hull rating.
  // A launch, docking or rearm must never create another asset.
  return fleets.map((fleet: CustomFleetInput) => {
    const classes = Object.entries(countsForFaction(fleet.counts, fleet.faction)).map(([id, count]) => {
      const hull = SHIP_CLASSES[id];
      return { id, name: hull.name, count, points: hull.pointValue * count };
    }).sort((a,b) => b.points - a.points);
    const points = classes.reduce((n,c) => n + c.points, 0);
    return { name: fleet.name || FACTIONS[fleet.faction].name, faction: fleet.faction,
      time: Math.max(0, fleet.arrivalTime || 0), classes, points, tms: strength(points),
      count: classes.reduce((n,c) => n + c.count, 0) };
  }).filter(f => f.count > 0).sort((a,b) => a.time - b.time);
}

// Retain fractional strength until display. Otherwise small fighter wings vanish
// or earn different scores when split into multiple squadrons.
export function assessment(assets: ReturnType<typeof fleetAssets>, rating: number, until = Infinity) {
  const fleets = assets.filter(f => f.time <= until);
  const tms = strength(fleets.reduce((n,f) => n + f.points, 0));
  const ready = readiness(rating);
  return { fleets, count: fleets.reduce((n,f) => n + f.count, 0), tms, ready, ems: tms * ready / 100 };
}
