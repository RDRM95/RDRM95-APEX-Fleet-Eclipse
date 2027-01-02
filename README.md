# APEX Fleet · Eclipse

**Build 14 preview · UNSC NOVA Bomb** · [Harbour Command](docs/harbour.md)   [Before and after](docs/carapace.md) · [Engine plan](docs/engine-route.md) · [Godot viewer](native/vancouver/README.md) ·   [Halo field guide](docs/halo-surface.md) ·   [Ground Builder guide](docs/ground-builder.md) ·   [War films guide and stills](docs/films/README.md) ·  [Play guide](docs/ECLIPSE.txt) · [War assets](docs/war-assets.md) · [Fleet command](docs/command.md) · [Gallery and timings](docs/showcase/README.md)

## UNSC NOVA Bomb · Build 14

[Download Build 14](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-14.zip). Extract the whole archive and open **PLAY_ECLIPSE.cmd** or the standalone HTML in **player**. Choose **Fleet builder → UNSC NOVA Bomb → Launch** for 15 UNSC ships against a Reaper vanguard and two flanking groups.

- Open **NOVA Bomb** at the bottom centre of the tactical view. A selected hostile takes priority. Otherwise the display highlights a large contact. Use the arrows to cycle, the name to centre the view, or **Esc** to cancel.
- Check the allied and hostile counts. The field uses a 12 km map radius in three dimensions. The circle is a guide at the contact's depth. Units move during play, so pause with **Space** to inspect it.
- **Detonate NOVA** spends the fleet’s one use. When paused, **Resume & detonate** resumes play. Battle results show losses on both sides, including fighters.
- To add the ability to another space battle, choose a crossover roster and tick **UNSC NOVA Bomb** for each eligible player UNSC fleet. A surviving deployed UNSC warship is required. The device never fires automatically or replenishes. It has no ship slot. The field size and combat effects are APEX game rules.

| Tactical preview | First pulse |
| --- | --- |
| ![NOVA preview showing 10 hostile ships and no allied ships in the field](docs/nova-preview.jpg) | ![Wavefront over the vanguard with 10 hostile ships remaining](docs/nova-burst.jpg) |

## Harbour Command · Build 13

[Download the preview](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-13.zip), extract all files and open **PLAY_VANCOUVER.cmd** with Node.js 24 installed. Select a squad, click a street on its bank and start the battle. Hold the terminal for 90 seconds. Try to keep six squads alive.

| Joint Relief at 3.85 s | Marine squad 02 before departure |
| --- | --- |
| ![Vancouver district showing incoming contacts](docs/harbour/district.png) | ![Reserved route to cover in the West End](docs/harbour/route.png) |

**Watch replay** repeats your orders. **Take command** pauses at the current tick so you can change the outcome. For a second view of the same battle, open the [Godot scene](native/vancouver/README.md), press **L** and follow a squad with **5**.

Harbour Command uses its own launcher. In the Build 14 archive, **PLAY_ECLIPSE.cmd** opens the new fleet game and **PLAY_VANCOUVER.cmd** opens the Build 13 mission. The two use different ports and saves. [Controls, results and limitations](docs/harbour.md).

## Play on Windows

| Edition | Download | Updates |
| --- | --- | --- |
| **Eclipse 14 · UNSC NOVA Bomb** | [Download Build 14](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-14.zip) | Open PLAY_ECLIPSE.cmd and choose Fleet builder → UNSC NOVA Bomb. |
| Eclipse 13 · Harbour Command | [Download Build 13](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-13.zip) | Open PLAY_VANCOUVER.cmd for live district command. The 3D viewer is optional. |
| Eclipse 12 · Carapace | [Download Build 12](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-12.zip) | Extract all and open PLAY_ECLIPSE.cmd. New Reaper targeting, hull contacts, damage and Vancouver squad routes. |
| Eclipse 11 · Halo Relief | [Download Build 11](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-11.zip) | Extract all, open PLAY_ECLIPSE.cmd and choose Sol defence → Vancouver → Ground builder → Halo. |
| Eclipse 10 · Ground Builder | [Download Build 10](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-10.zip) | Extract all, open PLAY_ECLIPSE.cmd and choose Sol defence → Vancouver → Ground builder. |
| Eclipse 09 · Vancouver | [Download Vancouver 09](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-09.zip) | Extract all, open PLAY_ECLIPSE.cmd and choose Sol defence → Vancouver. |
| Eclipse 08 · Battle cam | [Download Battle cam](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-08.zip) | Extract all, open PLAY_ECLIPSE.cmd and press Y in battle. |
| Eclipse 07 · Sol defence | [Download Sol defence](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-07.zip) | Extract all, open PLAY_ECLIPSE.cmd and choose Sol defence. |
| Eclipse 06 Vancouver · City defence | [Download Vancouver 06](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-06.zip) | Extract all, open PLAY_ECLIPSE.cmd and select Vancouver · Surface → Launch battle. |
| Eclipse 05 Vancouver | [Download Vancouver](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-05.zip) | Extract all, then open the top-level PLAY_ECLIPSE.cmd. Select Vancouver · Surface → Launch battle. |
| Eclipse 04 Earth Corridor | [Download Earth Corridor](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-04.zip) | Extract all, then open the top-level PLAY_ECLIPSE.cmd. Choose Fleet Builder → Load Luna · Teraton guns. |
| Eclipse 04 preview | [War films ZIP](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/feature/eclipse-refuse.zip) | Runs the bundled player at `c52f5ef68708`. Your live cache stays separate. |
| Eclipse 04 preview, Luna | [Luna ZIP](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/claude/amazing-mendel-ftfu8i.zip) | Adds Luna, the Teraton guns and the new orbital grid. Its revision is at the top of `player/READ ME.txt`. |
| Eclipse 03 preview | [Showcase ZIP](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/feature/eclipse-showcase.zip) | Runs its bundled game, revision `0d181f78e34a`. The preview leaves your live update cache alone. |
| Eclipse 02 live | [Live player ZIP](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/eclipse-live.zip) | Checks the Eclipse release channel each time you launch. The original offline-only launcher needs this one-time replacement. |

For the fleet player, install Node.js 24, extract each ZIP into its own folder and double-click **PLAY_ECLIPSE.cmd**. Keep the console open. No npm installation is needed to play. Close the other launcher before switching builds. Both use **127.0.0.1:5196** and the same browser storage in the same profile. Export saves in Settings before switching. Opening the HTML directly uses separate browser storage and bypasses updates.

## Carapace · Build 12

Reaper capitals and destroyers leave fighters to their smaller escorts and point defence unless given a direct order. Watch a close-up in slow motion as a cool barrier strike gives way to hot plating. Pause the camera and rotate around the entry scar. A surviving machine keeps its dark armour.

Choose **Battle rules** to switch between Prime APEX, Reaper Annihilation and Mass Effect 3. Open a group to select a variant. Standalone Annihilation replenishes regular ammunition while preserving reload times, limited special items and campaign stock. In a battle press **9** to visit the bridge or fly with a fighter. Use the arrow keys to [look through the new Alliance canopy](docs/carapace/glance.jpg).

[Compare the same impacts](docs/carapace.md) · [Engine upgrade plan](docs/engine-route.md) · [Alliance and Earth design study](docs/alliance-designs.md)

The [Godot study](native/vancouver/README.md) is a separate 20-second replay. The browser game runs without Godot.

| The bridge in flight | Battle rules |
| --- | --- |
| ![Bridge readouts on an Alliance dreadnought](docs/carapace/alliance_dreadnought.jpg) | ![Three leading modes and grouped variants](docs/carapace/modes.jpg) |

## Vancouver · Halo Relief

![Longsword on approach over Burrard Inlet](docs/halo/longsword.jpg)

Open **Sol defence → Vancouver → Ground builder → Halo → Load joint relief → Launch**. Use **Squad orders** to move five UNSC teams to cover. Watch the Kestrels on the west bank and Veils in the east from the defence panel. Press **Y** and select **Flyby** to follow the relief wings.

Both factions join the Alliance in this optional Prime APEX scenario. You can also pick a faction in **Halo**, paint its ground units and adjust the air support for your own layout. The two new vehicle designs hold position. Ground points are optional.

[Unit designs, scale references and plans](docs/halo-surface.md) · [Joint Relief layout](docs/Joint-Relief.ground.json)

## Vancouver · Ground Builder

Open **Sol defence → Vancouver → Ground builder** or **Fleet Builder → Vancouver · Ground builder**. Place a single unit or paint a line, arc, pair of ranks or freehand trace. Set both forces and a seed. Points are optional and apply to the ground roster. Save and share your layout from **Layouts**.

Launch and open **Squad orders** in the defence panel. Select a squad or a painted group and click a street on the same bank. Teams move to separate cover positions. **Edit layout** lets you end the test and reopen the starting deployment.

[Controls, limits and objectives](docs/ground-builder.md) · [West End street view](docs/vancouver-west-end.jpg)

## Vancouver · Fortify sector

In **Sol defence → Vancouver**, choose Home Guard or APEX and pick **West End**, **East bank** or **Waterfront**. West End puts the first position in the path of the walking capital. East bank covers the destroyers. Waterfront splits the line across the terminal approaches. **Off** leaves infantry out. Each position holds a four-person fireteam with one tracked launcher, cover and a shared defensive field. The six teams fight and take casualties at squad level.

Select **Marine squad** in the defence panel to cycle through the positions. Keep a mobile escort alive for the evacuation. Fixed teams cannot escort the last flight.

Press **Y** for Battle Cam. **Street** looks up from 1.8 metres above the road. **Flyby** follows a live fighter or changes to **Escort** once the wing is lost. **Guns** cycles through gun decks and flanking views. On a combined assault, **Lift / Land** tracks a machine departing or arriving while one is available. Use **Z** to stay with the shot.

[Marine position](docs/vancouver-sector.jpg) · [Flyby](docs/vancouver-flyby.jpg) · [Gun deck](docs/vancouver-deck.jpg) · [Entry wound](docs/vancouver-entry.jpg) · [Exit wound](docs/vancouver-exit.jpg)

## Battle cam

Press **Y** in a battle. The top strip identifies the current shot and subject. **2** cuts immediately, **Z** holds the angle on the moving subject, and **/** changes how the director chooses the next shot. Press **Y** to return to command. **T** hides the strip for theatre.

| Style | What to watch for |
| --- | --- |
| Director | Close passes between wider views, arrivals and breakups |
| Close passes | Pursuit across a fighter’s wake, overhead, wingtip, broadside, reverse and keel passes |
| Fleet scale | A reveal from the lead unit into formation or a sweep across the group |
| Action | Shorter takes that favour combat and show both sides of an exchange |

Follow a unit with **3**. **9** enters its cockpit and **8** opens the main battery sight. In that sight **Z** changes optical magnification. The split ring shows recharge. The readout distinguishes a launch from a confirmed hit. Select **Full controls** for the command console. **G** enables automatic gun-camera cuts.

[Oculus tracking view](docs/battle-oculus.jpg) · [Fighter canopy](docs/battle-canopy.jpg) · [Vancouver optics](docs/battle-optics.jpg)

## Sol defence · Prime APEX

Open **Sol defence** to launch one of three standalone battles. Use **Customise** to keep the selected roster and change the seed or forces.

| Theatre | Existing defences | APEX additions |
| --- | --- | --- |
| Vancouver | 4 Aurora towers | 16 ground units among the city blocks |
| Luna | 4 Teraton guns, 3 stations and 44 platforms | 16 ground units on the lunar surface |
| Earth orbit | 4 stations and 54 platforms | Orbital fleet and a scheduled relief wing |

**Home Guard** adds six mobile hover armour units, four Bastion emplacements and two mass field artillery posts. **APEX** adds two mass effect ICBM silos and two HADES launchers. **Guns only** leaves the original batteries in place. In the Vancouver briefing, Canon ME3 permits the extrapolated Home Guard and hides the extra AU options. Strict Lore omits the fictional surface forces. The five new unit models and their ground shadows use six instanced draw calls, excluding battle effects. Vehicles patrol short routes automatically. A walker’s foot can crush them.

[Vancouver contacts](docs/sol-vancouver.jpg) · [Sol planning screen](docs/sol-plan.jpg) · [Ground unit gallery](docs/sol-guard.jpg) · [Lunar defence](docs/sol-luna.jpg) · [Teraton camera](docs/sol-teraton.jpg)

Pick a group in the defence panel to watch a unit. Press again to cycle survivors. **Overview** returns to the wider view. The list shows live counts, and its colours match the rings on the map. Allied contacts are blue dots and enemies are red triangles. Hover or select to see a name and integrity. **Dots** switches to labels for the current battle. Settings lets you choose your preferred display style for all battles. Auto uses dots in Sol defence battles up to 900 deployed units. Larger battles use the existing adaptive labels.

**NOVA continuity.** The Alliance NOVA Array is an original APEX alternate-universe system on the Valkyrie. Aegis carries a related NOVA lance. The UNSC NOVA Bomb belongs to Halo canon. Build 14 adds it as a separate, optional fleet action in crossover space battles.

## Vancouver · Last flight

[District camera](docs/vancouver-district.jpg) · [Battery camera](docs/vancouver-battery.jpg)

Keep the terminal open until the third flight clears the inlet. Flights depart at **25, 55 and 90 seconds**. A walker reaching the gate or losing your last mobile escort ends the defence. Fighters and ground units alone cannot hold the terminal. You can also win by clearing the enemy early.

For a repeatable first battle, choose **Canon Mass Effect 3**, **Combined assault**, **Harbour guard**, **Aurora network**, **No ground forces** and seed **42**. Try the same battle with the grid offline.

- **Planetary defence guns** deploys four Aurora towers, a waterfront pair, or none. Each is an independent Alliance unit with its own shields, damage and crew. Strict Lore excludes these fictional units.
- **Reaper formation** lets you isolate the ground or air assault. A walking capital pushes through downtown while destroyers take faster routes. **Alliance strength** changes the escort. Alternate timelines also offer SSV Omaha.
- **Harbour** overlooks the evacuation. **Street** puts you on the waterfront. **District** tracks a walker until you pan away. **Battery** cycles through surviving towers. **Air** gives an overview. **Panels** opens fleet orders. The strip shows departures, distance to the gate and a light for each tower.

![The waterfront as seen from the evacuation pier](docs/vancouver-street.jpg)

The skyline is an original interpretation of future Vancouver. Ships retain their catalogue dimensions. A capital is 2 km long and a destroyer is 160 m long. The city uses one physical scale for ships, streets and distance displays. The standing silhouette depends on the pose. Capitals gain extra durability and strength here, and the city applies its own movement limits.

Building sections buckle and shed debris as feet and beam sweeps hit their lots. Falling hulls settle or sink. The simulation drives the walker motion, gun losses and evacuation. Building damage and debris are local visual effects. The city uses instancing, a spatial index for contacts and a fixed debris budget.

## Luna and the orbital grid

In **Fleet Builder**, choose **Load Luna · Teraton guns** and launch. Four 8.4 km guns stand on the lunar surface under a linked grid of stations, guns and torpedo platforms. To build your own, set the location to **Luna** and add Teraton guns to an Alliance fleet. **Fixed defences → Orbital grid** works at every location and extends the sensors and range of everything in it.

## Multiple approaches

Fleets arrive as separate task groups from above, below and abeam, and you command each one. **Battlespace layout** in Fleet Builder and in a scenario's briefing switches back to a single front.

## War films

Select **War films → The Fleets Arrive → Watch chapter**. To save a clip use **Record chapter**. Keep the tab visible. In a normal battle **Shift + I** starts a recording and the same shortcut finishes it. The recorder fits large windows to 4K and can retry with a lower encoding profile. The game keeps its render settings. [Capture guide, shot list and orbital gallery](docs/films/README.md).

## Returning features from Build 03

1. In **Fleet Builder**, choose **Load Earth defence grid** under Battlefield. Try the optional **Fixed defences → Orbital grid** with your own fleets on other maps. The original front line remains available.
2. Click **War assets**. Inspect arrival times, move either readiness slider, expand a fleet or pin a side. Load **All four fleets · Temporary truce** to see how the visitors compare with the pin. The [score guide](docs/war-assets.md) explains the nine original ME3 comparisons and the APEX estimate.
3. Launch a battle. Press **Shift+T** to start Shuffle or roll a fresh sequence. Press **Shift+I** to record and **Esc** to return to your previous camera. Release the helm with **C** first if piloting.
4. Open **Panels → Ship losses by class** and cycle **Reports** through All, Major and Off. Look for confirmed credits, capital losses and fighter groups. Film shots keep the reports hidden.
5. Inspect illuminated clouds and cities at the limb, the changing heat of Reaper streams and slowly drifting debris. The extra fragments last 84–120 seconds, with the oldest displaced when the 4,096-piece pool fills.

![Comparing two forces after the Turian reserve arrives](docs/showcase/assets-room.jpg)

The [12,351-ship worker comparison](docs/showcase/README.md) kept all ships, the simulation rate and the rendering settings. A minute of simulation still took more than a minute on the test machine. Run **Settings → Benchmark → Four fleets** for timings on your own hardware.

## Changes in Build 02

- Play the APEX War, Arrival, the Sol system and Director Studio with the Atlas 113-class roster, fleet tools, fighter instrumentation and battle radio.
- Try **Settings → Benchmark → Four fleets (12,351 ships)** with the Atlas P9 simulation, formation planner and large-fleet optimisations. Both workers are bundled for offline play.
- Follow a warship and press **9** for its bridge. The new command decks have curved armour, recessed doors, luminous trim, suspended instruments and a clear view over the plot.
- Compare a field interception, a direct hit and a core rupture. New impact lighting, molten filaments, fine mass-round trails, layered hull wounds and sealed wreck faces share the same battle events.
- Press **O** to toggle tactical contacts. Follow a ship with **3**, then use **9** for the cockpit or **8** for the gun camera. A tracked target can evade. The brackets pulse on a confirmed contact.
- Eclipse keeps its own orbital lighting, shadows, supersampling, GPU timings, image capture and save storage.

## Lineage and isolation

Build 01 followed [Atlas d3b1bc2](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/d3b1bc2e229b29a218f593b4776bb434bc60014c). Build 02 uses [Atlas P9](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/027a29e710bba846bbc48c001a36bec4be0eb0f7) as the simulation baseline and shares the cinematic rendering work with Atlas P10.

Eclipse has an independent Git history. The import excludes the original deployment workflow and player launcher. Historical Atlas launcher code is kept as text in docs/atlas/archive. Only the live launcher checks the public Eclipse release channel. The game runs locally. Its IndexedDB name is `apex-eclipse` and its fallback storage keys start with `apex-eclipse:`. Localhost uses 5196. Existing save JSON can be imported manually, including its graphics preferences.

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
node windows-build/APEX-Fleet-Eclipse-1.3.0/eclipse-local.mjs --no-open
```

The last command keeps the server running. In a second terminal use the following.

```sh
node --import tsx/esm scripts/eclipse-smoke.mjs
node --import tsx/esm scripts/eclipse-capture.mjs http://127.0.0.1:5196/ e2e-screenshots/eclipse 1280 menu reaper titan battle cockpit
```

The art command regenerates the Earth mission still from procedural APEX models, using scripts/stage-operation.ts. Run it in a working copy before committing if a new still is desired. The capture harness uses a seeded running simulation, holds a specified tick for each shot and places the test camera for matched comparisons. Run it against an independently built d3b1bc2 server for the baseline. The player uses the original live camera controls.

`npm run check:parity` checks the historical parity manifest and compares 148 simulation, data, scenario, timeline, campaign, civilisation, reference, codex, director, system, audio, model and refit files with Atlas P9. Five reviewed revisions cover the Eclipse lookups and optional orbital grid. The original manifest is intact.

Unofficial non-commercial fan project. APEX procedural content comes from the owner's project. Third-party names belong to their respective owners. Three.js and font licences ship in the player ZIP.
