# Remaster fidelity check

The first NextGen build offered 16 ship designs, two timelines and three battle theatres. This remaster starts from the complete game at [RDRM95/reaperwarCodexBuild, edd9068](https://github.com/RDRM95/reaperwarCodexBuild/tree/edd906838759c17e68e02791430a5a91085547ba). The Git trees for `src`, `tests` and `e2e` matched that upstream revision at the remaster's starting commit `0fd2f9b`.

## Fleet scale and canon behaviour

Of the original 260 tracked files, 188 still match byte for byte after normalising line endings. The [checker](../scripts/parity.mjs) pins ten simulation revisions, nine Convergence changes and 53 Atlas revisions. Atlas Build 12 updates four of those simulation revisions for targeting, wing movement, collision avoidance and worker snapshots. It keeps the original time step, damage rules, timelines, roster and mission data.

Atlas also changes deployment around stationary hulls, opening movement at long custom distances, and the initial seed chosen by the UI. Changes to existing simulation and scenario files update their original pins. Six additional Atlas pins cover formation assignment, constants, shared types, the seed helper and two tests. The seed generator for the battle itself is unchanged. The [opening tests](../tests/ftl-approach.test.ts) cover simultaneous and staggered exits, guards, fighter groups, replays and worker snapshots.

[Sovereign and Project Klendagon](atlas/ENGAGEMENTS.md) add two classes and one weapon. Their one-per-battle rule covers worker deployment and reinforcements. Fighter passes, frigate motion, kinetic barrier response, mass-round dispersion and finite stream travel intentionally change the outcome of some seeds. Stream endpoints and detached tails travel through the worker snapshot. Automated tests compare contact, both worker and local observations and the declared duration of authored battles. Long engagement rates use eight consecutive seeds to sample carrier survival and firing opportunities. The historical Earth flash histogram remains separate from the live battle test.

The historical [replay comparison](../scripts/atlas-replay.mjs) was designed for changes that kept Build 11 outcomes identical. The new flight and contact model intentionally diverges from it. It serialises each frame with Build 11's snapshot format to compare positions, movement, targets, events and damage independently of the new transport layout. The [ship inventory](atlas/roster.md) records geometry differences from Convergence Build 8.

Convergence has 108 classes, 98 weapon definitions, 23 factions and 63 selectable operations plus the custom builder. The baseline table below describes the upstream game.

- [ai.ts](../src/simulation/ai.ts) retains the [Reaper role preferences](../src/simulation/reaperDoctrine.ts) from Build 5 and reuses exact range and station calculations.
- [battle.ts](../src/simulation/battle.ts), [fireControl.ts](../src/simulation/fireControl.ts), [separation.ts](../src/simulation/separation.ts), [projectileBroadphase.ts](../src/simulation/projectileBroadphase.ts) and [weaponTargetField.ts](../src/simulation/weaponTargetField.ts) reuse positions, geometry and spatial indices. New [missile contacts](../src/simulation/missileField.ts) retain launch order.
- [simWorkerCore.ts](../src/simulation/simWorkerCore.ts), [snapshot.ts](../src/simulation/snapshot.ts) and [remoteBattle.ts](../src/simulation/remoteBattle.ts) exchange reusable arrays with double precision. For deployments of at least 256 ships, [simWorker.ts](../src/simulation/simWorker.ts) uses [a fixed-step clock](../src/simulation/tickStream.ts) to progress independently of display submissions. Smaller battles request their next update before unpacking the current one.

The historical manifest is unchanged. Any other edits to these files also fail the check. New modules and new tests are outside that original manifest.

## What the original game supplies

| Catalogue | Entries in the baseline |
| --- | --- |
| Ship classes | 96, each registered with a model builder. Variants can share geometry. |
| Weapons and factions | 90 weapon definitions and 19 factions |
| Timelines | 18 built-in presets plus a custom editor |
| Scenario menu | 63 entries covering 12 core scenarios, 50 alternate-universe chapters and one custom battle builder |
| Campaign | 15 connected star systems, weekly decisions and a separate post-war reconstruction model |

The remaster retains the original 20 Hz battle rules, worker option, spatial projectile checks, manoeuvres, volleys, fighter recovery at carrier bays and ship damage. The timeline rules still distinguish Strict Lore, Prime/APEX and Reaper Hardcore. The campaign, civilisation inventories, research, saves and fleet comparison logic come from the same baseline.

## Run the check

From the source directory, run `node scripts/parity.mjs`. It uses Node's standard library and works without Git, installed packages or a network connection.

The checker reads the original paths and hashes of 260 files from [the SHA-256 manifest](../scripts/parity.sha256). It covers 93 source files across the simulation, data, timelines, scenarios, campaign, civilisation, shared utilities, codex, references, ship builders and geometry. It also covers the 130 original unit-test files, three test support files and 34 browser specs. Windows CRLF line endings are accepted. A changed or missing file produces its path and a nonzero exit status.

## Limits

The manifest allows new files and excludes interface code, audio, most rendering, packaging and test-runner settings. A passing check establishes source preservation within that scope. Run `npm test` and `npm run test:e2e` separately for behaviour. Check the rendered game on the target machine for visual quality and frame rate.

Five of the 50 alternate-universe chapters recommend the aggregate estimator. The largest lists 75,100 hulls. That number is a scenario inventory. The estimator skips ship-level motion, projectiles and rendering, so its timing cannot establish real-time 3D capacity.
