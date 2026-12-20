# Fleet scale and Reaper behaviour

[Play the remaster on Windows](../PLAYER.md) · [Shipyard audit](../orbital/fleet-audit.md) · [Simulation changes](../REMASTER_PARITY.md)

**96** counts catalogue entries. **4,096** counts individual vessels in the largest one-click setup. The builder still accepts larger hand-edited counts. Your CPU, GPU and memory determine a practical limit.

![Live command panel with all 2,048 Alliance ships selected and 2,048 Reapers deployed](command.jpg)

## Try it

1. Open **Fleet builder**. The **Next preset** selector defaults to **Strict Lore**. Choose **Canon ME3 · Balanced** there to keep the original standard calibration.
2. Pick a size. This replaces both fleets and removes extra forces and scheduled arrivals. Your battlefield, starting distance, seed and time limit carry over. The count updates as you edit.
3. Choose **Launch**. Select a fleet by its name. **Show ships** opens a list with a range selector for large fleets. **Flagship** follows the highest-value surviving vessel of either fleet while retaining the current selection. **1** takes you back to the tactical map.
4. The speed buttons set the requested rate. In battles with 256 or more active craft, the number beside **Simulation** measures game seconds per elapsed second, sampled every two seconds. Check this during heavy fighting. A sustained value below 1.00× at normal speed means the battle is running slower than real time.

![Fleet builder with Strict Lore and the largest preset](builder.jpg)

| Per side | Alliance dreadnoughts / cruisers / frigates | Reaper capitals / destroyers |
| ---: | ---: | ---: |
| 128 | 16 / 44 / 68 | 4 / 124 |
| 1,024 | 128 / 352 / 544 | 32 / 992 |
| 2,048 | 256 / 704 / 1,088 | 64 / 1,984 |

These are editable sandbox mixes, with no claim of historical counts or equal combat strength. The starting fleets deliberately launch no hangar craft. Add carriers or assign Oculus wings to change that. The in-battle totals count all active craft, including deployed fighters. The ship list and group orders address non-fighter hulls.

## What the Reapers do

In both Strict Lore and Canon ME3, capitals prefer dreadnoughts and defence platforms within their opportunities to engage. Destroyers favour cruisers and frigates, especially those threatening a capital or harvest ship. Oculi favour fighters. Under normal attack orders, transports and processors keep their slots behind the line and leave offensive targeting to the escort. A separate convoy stops advancing when its escorts are gone. Try **Harvest Convoy** to see those roles together.

The [reference](../apex/research/REAPER_CANON_REFERENCE_2026-12-18.md) gives roles and relative strength. The targeting weights, convoy gap, sizes of some auxiliary craft and launch complements are simulation choices. Existing priority overrides and specific player orders take precedence. Alternate timelines retain their own rules.

### Does the capital survive?

We ran eight seeds per cell at a starting distance of 60 km, with one active Sovereign-class capital under normal AI control. Both sides manoeuvred and fought. No extra wings or reinforcements entered the trials. The table shows how often the barrier collapsed at least once and how often the capital was destroyed.

| Alliance dreadnoughts | Strict Lore breaches | Strict Lore kills | Balanced breaches | Balanced kills |
| ---: | ---: | ---: | ---: | ---: |
| 2 | 0/8 | 0/8 | 0/8 | 0/8 |
| 3 | 8/8 | 1/8 | 0/8 | 0/8 |
| 4 | 8/8 | 8/8 | 8/8 | 0/8 |

Strict Lore matched the reference's progression most closely. The standard timeline keeps its slower dreadnought cadence and tougher destroyers. We kept the existing barrier statistics in both. A stationary unarmed target can eventually be overwhelmed by a smaller force. Results vary with range, positioning, casualties and seed.

[All 48 results](trials.json) · [Trial script](../../scripts/lore-trials.ts) · [Strict Lore regression](../../tests/sovereign-engagement.test.ts)

## Graphics and control

![Flagship view while the allied fleet stays selected](flagship.jpg)

The tactical display uses drive lights for subpixel ships. Small hulls share simplified geometry and GPU transform data for each class. Bulk selection preserves the whole command group while limiting close-up models. Focused vessels keep their detailed view. The [2,208-hull geometry test](../../tests/fleet-scale.test.ts) compares the same five-class lineup at two mesh levels. The distant path submitted 2,450,640 triangles in five hull draws, down from 9,235,584 triangles in the older reduced meshes. This is a geometry comparison only.

| Sovereign-class | Destroyer | Harbinger |
| --- | --- | --- |
| [![Sovereign aperture before and after](reaper_capital.jpg)](reaper_capital.jpg) | [![Destroyer aperture before and after](reaper_destroyer.jpg)](reaper_destroyer.jpg) | [![Gold optics before and after](harbinger.jpg)](harbinger.jpg) |

The [Collector cruiser](collector_cruiser.jpg) has layered green optics. Reaper apertures clear the original hull surfaces and the lower iris fan moves with the combat pose. The refit retains the source silhouettes, including Harbinger's six limbs. All 96 classes passed the bounds and engine-location checks. [See the three projections per class](../orbital/fleet-audit.md).

## Build 6

[Armada performance and how to test your PC](pace/README.md) covers the worker, the on-screen benchmark and simulation parity. The earlier CPU measurements below are retained for comparison.

## Build 5 CPU measurements

The simulation advances by 50 ms per tick. These are wall-clock timings for its first 200 ticks, including initial combat. The shared Linux host exposed two CPUs on a Xeon Platinum 8573C and ran Node 24.22.3. Each row uses seed 42 and the open three-dimensional deep-space layout. We timed the simulation alone, excluding construction, snapshot transfers, WebGL, UI and audio. One run per setup establishes a short sample. Later engagements and other hardware can give different results.

| Strict Lore per side | Distance | Mean tick | 95th percentile | Ticks over 50 ms | Firing events |
| ---: | ---: | ---: | ---: | ---: | ---: |
| 128 | 76 km | 3.56 ms | 6.87 ms | 0/200 | 19 |
| 1,024 | 76 km | 19.12 ms | 28.94 ms | 6/200 | 31 |
| 2,048 | 76 km | 38.33 ms | 51.17 ms | 13/200 | 22 |
| 128 | 24 km | 4.43 ms | 7.24 ms | 0/200 | 822 |
| 1,024 | 24 km | 21.97 ms | 28.09 ms | 2/200 | 1,161 |
| 2,048 | 24 km | 41.13 ms | 49.18 ms | 9/200 | 894 |

[Strict 76 km](strict-76.json) · [Strict 24 km](strict-24.json) · [Balanced 76 km](canon-76.json) · [Balanced 24 km](canon-24.json)

Separately, we compared the original clearance calculation at `554f083` against just the change in `9aa3dcf`. The Prime/APEX test used 2,592 Alliance and 1,824 Reaper ships at 60 km, seed 42. Runs alternated order each tick. After 20 warm-up ticks, the next 70 averaged 99.42 and 74.28 ms of thread CPU time respectively, a 25.3% reduction. Ship states and events were identical at tick 90. This heavier setup exceeded the real-time budget in both versions.

The [packaged browser test](../../e2e/armada.spec.ts) checks distinct ships, selection, roster paging, actual WebGL rendering and round-trip flagship inspection. Local Chromium used software WebGL at 1440 × 810, Medium, bloom off. A dedicated physical GPU and 4K frame rate remain unmeasured.

### Reproduce from source

After `npm ci`, run the following from the remaster checkout.

```console
node --import tsx/esm scripts/doctrine-benchmark.ts 200 76 strict_lore
node --import tsx/esm scripts/doctrine-benchmark.ts 200 24 strict_lore
node --import tsx/esm scripts/doctrine-benchmark.ts 200 76 canon_me3
node --import tsx/esm scripts/doctrine-benchmark.ts 200 24 canon_me3
node --import tsx/esm scripts/lore-trials.ts
npm test -- tests/fleet-scale.test.ts tests/fleet-size.test.ts tests/canon-harvest.test.ts tests/sovereign-engagement.test.ts
npx playwright install chromium
npx playwright test e2e/armada.spec.ts --workers=1
```
