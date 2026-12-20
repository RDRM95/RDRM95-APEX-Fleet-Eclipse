# Ship comparisons and verification

These comparisons and measurements cover the earlier remaster. See the [Orbital Atlas update](../orbital/README.md) and [new silhouette audit](../orbital/fleet-audit.md) for the latest work on all 96 classes.

Each pair uses the same class, camera angle, lens, scale and lighting. The upper image shows the source hull in the new renderer. The lower image enables the extra geometry and drive optics. Open **Shipyard → Expand** to flip between them while inspecting the model.

## Alliance

![Kilimanjaro](alliance_dreadnought.jpg)

![Systems Alliance Omaha](alliance_omaha.jpg)

[Alliance cruiser](alliance_cruiser.jpg) · [Alliance carrier](alliance_carrier.jpg) · [SR-2](alliance_frigate_thanix.jpg)

## Cerberus

![Black Fleet Omaha](cerberus_omaha.jpg)

[Cerberus cruiser](cerberus_cruiser.jpg) · [Cerberus dreadnought](cerberus_dreadnought.jpg)

## Turian Hierarchy, Asari Republics and Reapers

![Turian Hierarchy cruiser](turian_cruiser.jpg)

![Asari Republics cruiser](asari_cruiser.jpg)

![Reaper capital](reaper_capital.jpg)

## In the game

| Operations | Fleet |
|---|---|
| [![Operations](operations.jpg)](menu-3840.jpg) | [![Shipyard](shipyard.jpg)](shipyard.jpg) |
| [![Briefing](briefing.jpg)](briefing.jpg) | [![Fleet builder](builder.jpg)](builder.jpg) |
| [![Palaven](palaven.jpg)](palaven.jpg) | [![Thessia](thessia.jpg)](thessia.jpg) |
| [![Campaign](campaign.jpg)](campaign.jpg) | [![Expanded Reaper view](reaper.jpg)](reaper.jpg) |
| [![Fleet command](tactical.jpg)](tactical.jpg) | [![Bridge](bridge-clean.jpg)](bridge-clean.jpg) |
| [![Bridge with command displays](bridge.jpg)](bridge.jpg) | [![Follow camera](orbit.jpg)](orbit.jpg) |

## What changed

- The source hull library stays unchanged. 21 classes have individually specified detail layouts. The remaining 75 derive service covers and lighting strips from continuous sections of their existing surfaces. A separate fit pass uses the existing exhaust positions and shapes. Some classes share a design.
- The detail layer adds 591,563 triangles across all 96 catalogue entries combined. Each class has one shared set of buffers. At most two extra meshes appear per detailed vessel. The camera limits the number of nearby high-detail vessels. Distant groups use the existing instanced fleet and point rendering. Low quality omits the close-range additions in battle.
- The extra geometry lives in the visual scene. The authored hull dimensions, attachment markers, battle rules and faction balance stay in the original data and simulation code. A bounds test covers all classes. It does not evaluate visual identity from every angle.
- The Local GPU profile selects Ultra and a simulation worker on first launch. Device selection and frame rate depend on the browser, GPU, display and workload.

## Test record

Linux, Node.js 24.22.3, Chromium 156 with software WebGL for the visual checks.

- The production TypeScript and Vite build passed. The [parity manifest](../REMASTER_PARITY.md) matched 260 original files.
- In the original 1,048-test unit run, 1,047 passed and the shader safety check flagged three unguarded powers. We guarded their inputs and reran that suite successfully. The final focused run passed 64 tests in 11 files, including drive plumes, bridge geometry, shaders, instancing, audio and all 96 refits. These runs overlap.
- Seven existing Playwright tests passed during integration. They exercised startup, the database, custom launch, the AU editor and civilisation routes, campaign progression, post-war progression and save restoration. Other historical browser specs remain to be run.
- All 96 models produced nonempty renders in the catalogue pass. The production menu check exercised all three featured backdrops, search, briefing, campaign, adding a fleet, ship selection, changing lights, model comparison, enlargement and return. Menu captures include 950 × 550, 1280 × 720, 1440 × 810 and [3840 × 2160](menu-3840.jpg).
- The local play URL selected the Local GPU profile, Ultra and the simulation worker. Strict Lore disabled the alternate missions and selecting the Sol Defence chapter on a compatible timeline opened its Prime/APEX briefing.
- The production Battle of Earth check ran with a separate simulation worker and Medium graphics on software WebGL. It advanced the simulation, paused, rendered the tactical, cockpit and unobstructed bridge views, then confirmed that both extra meshes were visible on the followed ship. No browser exceptions or shader errors were reported. It did not play the entire campaign or every mission.

## Measured simulation cost

A single headless run of the original deterministic scale benchmark on a shared two-vCPU Linux host, Intel Xeon Platinum 8573C. The Alliance and Reaper formations start 60 km apart in deep space under Prime/APEX. Each row covers the first ten simulated seconds and 200 steps at a 50 ms tick interval, seed 42.

| Vessels | Mean step | 95th percentile | Worst step |
|---:|---:|---:|---:|
| 92 | 2.982 ms | 6.467 ms | 106.66 ms |
| 552 | 8.702 ms | 16.795 ms | 75.12 ms |
| 1,104 | 17.867 ms | 42.375 ms | 136.01 ms |
| 2,208 | 33.259 ms | 59.724 ms | 135.61 ms |

The 2,208-vessel case occasionally exceeded its 50 ms tick budget. Later combat can be more expensive. This benchmark excludes rendering and audio. Sustained 4K battle performance and Windows hardware compatibility still need measurement on a real GPU.

```console
node --import tsx/esm scripts/scale-benchmark.ts 10 1,6,12,24
```

[Raw measurements](scale.jsonl) · [Run locally](../../README.md)
