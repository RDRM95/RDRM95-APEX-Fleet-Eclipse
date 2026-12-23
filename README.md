# APEX Fleet · Eclipse

**1.1.0 / Build 02** is a locally rendered Three.js WebGL 2 graphics edition of the owner's Atlas project for Windows browsers. See the [play guide](docs/ECLIPSE.txt) for launch methods, controls, graphics, benchmarks and save migration.

[**See the new bridge, impact sequence and core failures**](docs/cinematic/README.md)

## Play on Windows

[**Download the Eclipse live ZIP**](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/eclipse-live.zip), extract it to its own folder and double-click **PLAY_ECLIPSE.cmd** with Node.js 24 installed. Keep the console open while playing. No npm setup is needed.

**Upgrading from an earlier ZIP?** The original launcher has no updater. Install this one once. It checks GitHub on every launch and downloads only a newer standalone game file. It verifies the file size, SHA-256, build number and source before switching. Your original bundle stays intact and connection failures fall back to a verified copy. The launcher itself stays local. See [update and recovery details](docs/ECLIPSE.txt).

Eclipse opens on **127.0.0.1:5196**. Use the same browser and profile to keep your saves. Export saves in Settings before changing launch methods. Double-clicking **APEX Fleet - Eclipse.html** runs the bundled copy offline using separate browser storage.

The first live player shows **Eclipse / Build 02** under the logo and revision `506068f1d2f9` in benchmark reports. Atlas has its own launcher and save storage.

![SSV Kilimanjaro tracking a Reaper](docs/cinematic/track.jpg)

## Changes in Build 02

- Play the APEX War, Arrival, the Sol system and Director Studio with the Atlas 113-class roster, fleet tools, fighter instrumentation and battle radio.
- Try **Settings → Benchmark → Four fleets (12,351 ships)** with the Atlas P9 simulation, formation planner and large-fleet optimisations. Both workers are bundled for offline play.
- Follow a warship and press **9** for its bridge. The new command decks have curved armour, recessed doors, luminous trim, suspended instruments and a clear view over the plot.
- Compare a field interception, a direct hit and a core rupture. New impact lighting, molten filaments, fine mass-round trails, layered hull wounds and sealed wreck faces share the same battle events.
- Press **O** to toggle tactical contacts. Follow a ship with **3**, then use **9** for the cockpit or **8** for the gun camera. A tracked target can evade. The brackets pulse on a confirmed contact.
- Eclipse keeps its own orbital lighting, shadows, supersampling, GPU timings, image capture and save storage.

## Lineage and isolation

Build 01 followed [Atlas d3b1bc2](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/d3b1bc2e229b29a218f593b4776bb434bc60014c). Build 02 uses [Atlas P9](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/027a29e710bba846bbc48c001a36bec4be0eb0f7) as the simulation baseline and shares the cinematic rendering work with Atlas P10.

Eclipse has an independent Git history. The import excludes the original deployment workflow and player launcher. Historical Atlas launcher code is kept as text in docs/atlas/archive. The launcher checks only the public Eclipse release channel. The game runs locally. Its IndexedDB name is `apex-eclipse` and its fallback storage keys start with `apex-eclipse:`. Localhost uses 5196. Existing save JSON can be imported manually, including its graphics preferences.

## Build from a clean checkout

Use Node 24, npm and Python 3.10+ for the ZIP. The lockfile is part of the source.

```sh
npm ci
npm run check:parity
npm run build
npm run eclipse
python scripts/eclipse-package.py
```

The regular Vite build produces `dist/`. The one-file build with an embedded worker and bundled local assets is in `dist-standalone/`. Packaging creates the offline player folder and ZIP in `windows-build/` with checksums, attribution and an optional loopback launcher. No client dependencies need downloading while playing. In a Git checkout the package script requires a clean source revision. The checked-in `player/` folder contains the packaged build. For a release, replace it with the contents of the tested player folder from `windows-build/`. For a development server use `npm run play`.

## Changes in build 01

- Ultra activates Eclipse. A close solar shadow map up to 4096² follows a prominent visible hull. Nearby ships can shade one another. A planet's disk and phase govern bounce and occultation. The HDR path reads resolved logarithmic depth for contact shading before the cockpit is composed. The Shipyard uses an orthographic variant.
- The original templates, dimensions and articulation are intact. Close materials add multi-scale bevels, vents, maintenance panels, heat variation and surface grain. Close shadows and detailing use the existing individual models. Distant fleets retain their instancing and level-of-detail rules.
- The orbital shaders add layered weather with displaced shadows, reflected sunlight, twilight, a denser star field and procedural settlement clusters. The [Earth and Moon textures and credits](docs/orbital/globes.md) come from Atlas. City patterns are illustrative. No private archive was packaged.
- Barriers, hot streams, drive plumes, debris and shock arcs use the simulation's existing events. Two nearby contacts can cast light. Full-flash HDR uses a directional glow spread. Reduced flash and low to high quality options are retained.
- The fresh profile starts at 100% display density, Ultra and worker simulation. Optional 125% and 150% supersampling only increase the 3D buffer, subject to texture and pixel limits. F8 downloads a clean frame outside timed tests. Benchmarks record per-frame timing, seed, renderer, settings, simulation pace and asynchronous GPU query coverage. Unavailable or software GPU readings are omitted.

## Reproduction and testing

Use a local Chromium executable by setting `CHROMIUM_EXECUTABLE_PATH`. The automated capture scripts select software WebGL on this cloud host. Set `HARDWARE=1` in the environment for a normal browser launch and check the actual renderer before trusting GPU data.

```sh
node scripts/operations-art.mjs 3840 earth
npm test -- --testTimeout=300000 --maxWorkers=2
node_modules/.bin/vitest run tests/eclipse-*.test.ts
node windows-build/APEX-Fleet-Eclipse-1.1.0/eclipse-local.mjs --no-open
```

The last command keeps the server running. In a second terminal use the following.

```sh
node --import tsx/esm scripts/eclipse-smoke.mjs
node --import tsx/esm scripts/eclipse-capture.mjs http://127.0.0.1:5196/ e2e-screenshots/eclipse 1280 menu reaper titan battle cockpit
```

The art command regenerates the Earth mission still from procedural APEX models, using scripts/stage-operation.ts. Run it in a working copy before committing if a new still is desired. The capture harness uses a seeded running simulation, holds a specified tick for each shot and places the test camera for matched comparisons. Run it against an independently built d3b1bc2 server for the baseline. The player uses the original live camera controls.

`npm run check:parity` checks the historical parity manifest and compares 148 simulation, data, scenario, timeline, campaign, civilisation, reference, codex, director, system, audio, model and refit files with Atlas P9.

Unofficial non-commercial fan project. APEX procedural content comes from the owner's project. Third-party names belong to their respective owners. Three.js and font licences ship in the player ZIP.
