/** Fight the actual battle, including return fire, heat, movement and casualties.
 * node --import tsx/esm scripts/lore-trials.ts
 */
import { buildCustomBattle } from '../src/scenarios';
import { BattleSimulation } from '../src/simulation/battle';
const runs = [];
for (const rulesId of ['strict_lore', 'canon_me3']) {
  for (const dreadnoughts of [2, 3, 4]) {
    for (const seed of [1, 2, 3, 4, 5, 6, 7, 8]) {
      const sim = new BattleSimulation(buildCustomBattle({
        seed, rulesId, environment: 'deep_space', startingDistanceKm: 60, maxDuration: 420,
        sideA: { faction: 'alliance', name: 'Line', formation: 'line_abreast', counts: { alliance_dreadnought: dreadnoughts } },
        sideB: { faction: 'reaper', name: 'Sovereign', formation: 'strike_wedge', counts: { reaper_capital: 1 }, oculus: 0 },
      }));
      const reaper = sim.ships.find(s => s.classId === 'reaper_capital')!;
      let minimum = 1;
      while (!sim.finished && sim.time < 420) {
        sim.step();
        minimum = Math.min(minimum, reaper.barriers / reaper.maxBarriers);
      }
      runs.push({ rulesId, dreadnoughts, seed, elapsed: Number(sim.time.toFixed(2)), lowestBarrierPercent: Number((minimum * 100).toFixed(1)),
        remainingHullPercent: Number((100 * reaper.hull / reaper.maxHull).toFixed(1)), destroyed: !reaper.alive });
    }
  }
}
console.log(JSON.stringify(runs, null, 2));
