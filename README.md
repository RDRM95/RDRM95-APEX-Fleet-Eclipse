# APEX Fleet · Eclipse

**1.0.0 / Build 01** is an offline Three.js WebGL 2 graphics edition of the owner's Atlas project for Windows browsers. See the [play guide](docs/ECLIPSE.txt) for launch methods, controls, graphics, benchmarks and save migration.

## Play on Windows

[Download Eclipse from GitHub](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/main.zip), extract the entire ZIP and open the folder. Double-click **PLAY_ECLIPSE.cmd** to play offline with Node.js 24. This uses the included player and needs no npm setup. Keep the window open while playing.

Without Node, open **player → APEX Fleet - Eclipse.html** in Chrome or Edge. Use the same browser and launch method each time to keep your saves available.

![Earth operation](src/art/earth.webp)

## Lineage and isolation

The original snapshot comes from [feature/atlas-overhaul at bd80e28](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/bd80e28f052fd0bcf9b330e4af25bd63bc32d5a4). The older [Atlas live release](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/56f9bde8fc11c60187add89557f61e9aed0b032c) identifies Build 14 source as `192f989290a70ed81e9cd560cef2fb71be77cd8c`. Atlas subsequently published Build 16 (2f53a96). Eclipse follows the later [source revision d3b1bc2](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/d3b1bc2e229b29a218f593b4776bb434bc60014c), including local field contacts, staged hull breach, audio and snapshot changes as well as the Sovereign and Klendagon duel. It retains 110 ship classes, the 63-operation menu and builder, all modes, camera controls, audio, worker and timeline rules.

Eclipse has an independent Git history. The import excludes the original deployment workflow and player launcher. Historical Atlas launcher code is kept as text in docs/atlas/archive. The player never contacts a release channel. Its IndexedDB name is `apex-eclipse` and its fallback storage keys start with `apex-eclipse:`. Localhost uses 5196. Existing save JSON can be imported manually, including its graphics preferences.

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
node windows-build/APEX-Fleet-Eclipse-1.0.0/eclipse-local.mjs --no-open
```

The last command keeps the server running. In a second terminal use the following.

```sh
node --import tsx/esm scripts/eclipse-smoke.mjs
node --import tsx/esm scripts/eclipse-capture.mjs http://127.0.0.1:5196/ e2e-screenshots/eclipse 1280 menu reaper titan battle cockpit
```

The art command regenerates the Earth mission still from procedural APEX models, using scripts/stage-operation.ts. Run it in a working copy before committing if a new still is desired. The capture harness uses a seeded running simulation, holds a specified tick for each shot and places the test camera for matched comparisons. Run it against an independently built d3b1bc2 server for the baseline. The player uses the original live camera controls.

`npm run check:parity` checks the historical Codex manifest with one explicitly pinned storage change, then verifies 124 Atlas simulation, data, scenario, timeline, campaign, civilisation, reference, codex, audio, model and refit files against a separate SHA-256 manifest. The inherited test suite contains older seeded outcome assumptions. Keep those tests intact and compare failures with the same revision in isolation before making balance changes.

Unofficial non-commercial fan project. APEX procedural content comes from the owner's project. Third-party names belong to their respective owners. Three.js and font licences ship in the player ZIP.
