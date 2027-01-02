# Changelog

## Eclipse 14 · UNSC NOVA Bomb · 1.12.0 preview

- Added a Fleet Builder crossover preset and an optional single-use NOVA Bomb for each player-controlled UNSC fleet. The Alliance NOVA Array and Aegis lance retain their own rules.
- Added a UNSC console, a projected field preview with live counts, manual confirmation and a battle report for both sides. The worker confirms each use against the live roster.
- Added a blue-white pulse, violet wavefront and spatial sound with reduced-flash and vacuum support. The wave uses a single instanced draw while visible.
- Kept the separate Build 13 Harbour Command mission in the source archive.

## Eclipse 13 · Harbour Command

- Added a separate live Vancouver command chart, order checkpoints, replays and a shared optional Godot view. The packaged fleet player remained at Build 12.

## Eclipse 12 · Carapace · 1.11.0 preview

- Put Prime APEX, Reaper Annihilation and Mass Effect 3 at the top of Battle rules. Grouped every other preset by use and preserved saved IDs. Removed the duplicate Fleet builder shortcut. Replaced repeated AU badges with names and design notes.
- Replenished ordinary stores in standalone Annihilation with heat and reload timing intact. Persistent theatres, campaigns, single uses and Rift imprints stay finite. Duplicated rules preserve Annihilation on reload.
- Reduced the range penalty against steady capital ships in the two leading modes. Fast evasive movement and fighter odds remain unchanged.
- Added an Alliance fighter canopy with two batches of 3D geometry. Reworked bridge instruments, standby contacts and the compact cockpit overlay.
- Reaper capital and destroyer main attacks skip fighters during autonomous play. Direct ship and fleet orders still work, as do independent defences and Oculus.
- Kept stream contacts on moving armour between damage samples, including pause, glancing contact and converging emitters. A field-only rupture stays cool.
- Moved mass-round wakes, cockpit sparks and flashes to the same impact. Visible panel normals direct the fragments. A brief white flash replaces the broad thermal flare for solid rounds.
- Confined live Reaper heating to fresh impacts. Narrower torn edges cool to solid scars even after a camera cut. Cold wounds stay dark during later hits. Core failures retain their destruction animation.
- Reduced reflected eye light around the hood. Preserved the bright aperture and cooled the original seams smoothly as hull integrity falls.
- Changed the surviving Reaper internal flash to a depth-tested contact. Empty detonation batches skip GPU uploads.
- Added estimated street routes and time to cover in Vancouver squad orders. Delayed arrivals are flagged against the objective clock.
- Added an independent, offline Godot replay of the first 20 seconds of Joint Relief, with the main walk animated from the APEX rig. No engine dependencies were added to the browser game.

## Eclipse 11 · Halo Relief · 1.10.0 preview

- Added optional UNSC and Covenant allies to Vancouver in Prime APEX. Load Joint Relief or combine eight air and orbital classes with your own formations.
- Added UNSC Marine teams, Kestrel scouts and Covenant Veil skimmers with faction markers, watch cameras and casualty reporting. Both new vehicle types hold position.
- Added aircraft and escort flybys for the relief groups. Last Flight accepts surviving allied escorts. Fighters alone cannot sustain evacuation.
- Preserved Build 10 layouts and the four-team close-up budget across both Marine types. Ground points, grouping, painting and JSON layouts include the new roles.

## Eclipse 10 · Vancouver Ground Builder · 1.9.0 preview

- Added free placement and formation painting for seven ground roles. Layouts support groups, rotation, mirroring, undo, named saves and JSON exchange.
- Added optional ground points, editable assault and support counts, a seed and timed Hold Ground or Last Flight objectives.
- Added paused squad orders, street routing, separate cover positions and direct-fire protection. Preset sector battles keep their fixed deployments.
- Matched city clearings and camera checks to each deployment. Detailed moving squads share a four-team rendering budget. The orders map pauses underlying 3D rendering.

## Eclipse 09 · Vancouver · 1.8.0 preview

- Added street, flyby, battery and lift or landing controls to Vancouver Battle Cam. Street sightlines use the city's existing collision grid when the shot starts.
- Added six optional four-person Marine positions in the West End, on the east bank or along the waterfront. Team weapons and casualties use the regular combat simulation. Close infantry and cover use at most two draw calls.
- Combined assaults include destroyer departures, low passes and landings. An airborne capital can land if it survives. Ground and air presets retain their separate roles.
- Added a positional mechanical horn in Vancouver with shoreline reflections. Vacuum mode silences it. Space and Luna retain weapon and rupture sounds.
- Kept hit marks on articulated plates and separated the entry and exit of confirmed penetrations. Narrower bursts preserve the silhouette during ordinary breakups. The broad discharge requires a fatal internal detonation.
- Added street markings, signal arms and impact-safe pedestrian camera movement. Corrected northern shoreline depth and guarded shader inputs.

## Eclipse 08 · Battle cam · 1.7.0 preview

- Fixed the cinematic camera cutting through the Oculus hull. Close shots now allow for the chosen lens, aspect ratio and small craft in tight turns.
- Added pursuit, overhead, broadside, crossfire, fleet reveal and grand sweep shots. Watch battle includes style, hold and cut controls.
- Added camera-local tracer detail, fragments, shield glints and a damped response to shots and hits. Tactical mode uses the original effects path.
- Updated cockpit instruments, target brackets, optical zoom, charge and impact feedback. Full controls reopen the command console on the bridge and in gunnery.

## Eclipse 07 · Sol defence · 1.6.0 preview

- Added a Prime APEX setup screen for Vancouver, Luna and Earth orbit, with direct access to the existing editors.
- Added five surface unit types, patrols, walker collisions, firing effects, persistent wrecks and orbiting close-up cameras.
- Added a colour-coded tactical overlay, visible defence counts, numbered installation names and separate results for each ground unit type.
- Preserved older scenario defaults and fleet benchmarks. The live update channel remains separate from this preview.

## Unreleased — Normandy, and fire discipline

- Reapers, and anyone else, no longer go after Normandy while there are other ships to fight. At most two ships fire on her at once. Order an attack on her and it is obeyed.
- While other ships are with her, her plot armour holds her at two fifths of her hull instead of letting her burn at zero. On her own she can still be lost, or jump clear.
- A target takes only the ships it needs. The rest pick another, or hold fire when enough rounds are already on the way.
- Fleets still open with a full volley. After that their heaviest guns fire by divisions of three, in turn, instead of all together on every reload. A capital ship losing its barriers draws a massed volley, at most every 25 seconds a side, and so does a target you order attacked.
- *Both Wings at Sur'Kesh* keeps the battle it was cut to.

## Unreleased — multiple approaches, and heavier guns

- Battles no longer open as two lines facing each other on one level. Each side comes in as separate task groups, one from high up, one from below, the rest on the main line, and closes along those paths. Relief fleets arrive from overhead. No ships are added or removed.
- It is the default in Fleet Builder, in both orbital defence setups and for written scenarios. **Battlespace layout** still offers the single front and the original layout. Convoys, fleets under scripted orders, the films and saved setups are unchanged.
- The Teraton gun is redrawn: a dark armoured wedge with two closed jaws for a barrel, between raked armour cheeks, in a twelve-sided fort with casemates and close-defence turrets.
- The orbital gun platform is redrawn to match, and gun and torpedo platforms are in gunmetal.

## Unreleased — Luna, the Teraton guns and the orbital grid

- New battlefield: Luna. The Moon is modelled at its true size with the fleets 42 km above it, cratered ground, a real horizon and Earth in the sky. Hulls and cameras cannot go through the ground.
- New emplacement: the Teraton gun (AU), an 8.4 km gun built into the lunar surface with its own crater wall, turning carriage, capacitor banks and reactors. It fires about every 45 seconds and reaches the whole battle. It can be chosen in Fleet Builder on Luna only.
- New setup: Fleet Builder → **Load Luna · Teraton guns**.
- The orbital grid is rebuilt: each station holds a sector with guns and torpedo platforms round it, spread over tens of kilometres, with lit data links that go out as posts are lost. Grid defences see 1.7 times as far, their guns reach 1.65 times as far and their missiles 1.45. The front line, and every battle without the grid, is unchanged.
- The Earth defence grid setup opens at 150 km, was 76, and faces more Reapers.
- Reapers no longer char and glow all over as they weaken. Burns stay where rounds landed; failing power dims the seams. A heavy hit makes the hull lean and slowly recover, and a dead Reaper breaks up slowly, in heavy pieces.

## Unreleased — no one on the bridge

- The crew are taken off every bridge: the seats stand empty. Figures drawn one way were wrong for each navy in a different way.

## Unreleased — the Reaper fleet checked against the owner's canon reference

- The Collector cruiser's particle beam now ignores kinetic barriers, bears over a wide arc and fires short shots often, as the reference has it; the hull gains its eye-shaped flank weapons. The Oculus gains its three sensor apertures and rib rings.
- Entries for the Collector cruiser, troop transport, processor ship, Oculus and Harbinger are rewritten from the reference and say what canon states and what is the simulator's.
- New: the Codex's Reaper destroyer, which kills a cruiser in seconds and can be killed by one cruiser or a carrier's fighters. Strict Lore always uses it; so do ten alternate timelines (Prime/Apex and the other humanity-side histories). The balanced canon rules, the Reaper-strengthening timelines and the crossover sandbox keep the heavier destroyer they were tuned with. A custom timeline chooses in the timeline editor. See `docs/apex/REAPER_CANON_CHECK_2026-12-18.md`.

## Unreleased — more Oculus, and the Reapers' other ships

- Oculus: a battle started from the game gives the Reapers eight from each capital ship, Harbinger and Collector cruiser, under any rules. Before, they flew only under Reaper Hardcore rules, four a capital ship. Settings → Reaper Oculus chooses by the rules, wings (8) or swarm (16); a Reaper fleet in Custom Battle can be given its own number, up to 24 a ship.
- New ship: the Collector cruiser (Mass Effect 2's): a particle beam from its bow, drawn yellow, and Oculus.
- New ships: the Reaper troop transport and the Reaper processor ship. Both are canon types whose shapes canon does not give: these hulls are the simulator's own and say so. Point defence only.
- New chapter: "REAPERS — The Harvest Convoy".
- Battles built in code, comparisons, replays and the benchmark are unchanged. See `docs/apex/REAPER_AUXILIARIES_2026-12-11.md`.

## Unreleased — the player's own orders to any ship, movement, sound

- New: take the helm of any of your ships with C (W/S throttle, A/D turn, R/F climb, X all stop, C gives it back).
- New: one ship selected and a right-click on open space sends that ship there by itself (Alt: every selected ship). X holds a ship; V sends it back to its fleet. The overlay marks each order.
- New: L, then a click, and the long rails fire down the line through that point.
- Fixed: ships are drawn deck-up. A ship heading away and climbing a little was drawn on its back, fleets rolled as they came about, and from a bridge the planet could be overhead.
- Sound rebuilt: every sound is placed left or right by where it is, has a share of a space about it and is never twice the same; guns, impacts and explosions are built of more parts; new sounds for the long rail, a barrier collapsing, a wing launching and the helm; quiet beds for a bridge's air and hum and a ship's drive. Not listened to in the build session.
- Fighters leave by and return to their carrier's bays, where they appeared ahead of its bow.
- New ships: the Republics fighter (the Destiny Ascension carries twelve) and the Patrol Fleet frigate. Every organic navy has a fighter and a frigate.
- The bridge's crew move. Drives throw plumes astern. A round in flight is a tapered bolt.
- See `docs/apex/CONTROL_SOUND_2026-12-07.md`.

## Unreleased — the long rail, four new classes, fighters made more Mass Effect's

- New AU weapon: the ARTEMIS long rail. Its round is not stopped by the hull it strikes: it goes on through the line behind, up to five hulls, each taking seven tenths of the last. It out-ranges and out-runs every other gun and is drawn as a green-white lance.
- New AU ship: the Agincourt-class rail ship (Alliance, 1,450 m), the only ship that carries the long rail: a gun with little protection.
- New AU ship: the Praetor-class assault carrier (turian, 1,300 m): 48 fighters from a hull that stands in the line.
- New AU ship: the Phantom-class stealth raider (Cerberus, 310 m): the hardest warship to hit, with six torpedo tubes.
- New ship: the Republics frigate. The asari now have one, under strict lore too.
- Two new AU chapters: "APEX — The Long Rail" and "CERBERUS — Phantom Wolfpack".
- Fighters keep their jet outlines and gain what Mass Effect's fighters have: long guns ahead of the nose, a dark belly, the navy's flash down the flank, barrel nozzles.
- Nothing canon is changed. See `docs/apex/NEW_SHIPS_2026-12-07.md`.

## Unreleased — the black squares, a proper bridge, a calmer light

- Fixed: the large grey or black squares that flickered over the picture in heavy action. One bad pixel from a barrier flare or a detonation was being spread across the screen by the bloom. The effects that made such pixels are corrected, and a guard now stops any such pixel before the bloom. Checked in software rendering; not yet seen on a graphics card. See `docs/apex/BLACK_SQUARES_2026-12-07.md`.
- The bridge (the Cockpit camera on a warship) is rebuilt as a combat information centre: a dark, framed room lit by its instruments; an upper deck with the commanding officer's console; a pit with a large holographic plot over its projector; the helm and officers' stations with their displays in the air; crew at their stations; each navy in its own colours.
- The bridge's windows are one unbroken sweep of glass with no bars. The glass across the bow carries a tactical display of its own: a strip of bearings on which every contact ahead is marked where it is seen, the main battery's boresight ringed by its reload, and ladders for the target's range and rate of closing.
- Fixed from a seat aboard: the white glare on the ship's own deck; a launched missile filling the picture as a pale ball; the ship's name written across the Camera panel; a doubled reticle.
- Hulls are lit to show their form: less fill light, so a hull has a lit side and a shaded one.
- The sky is the galaxy's band with dust lanes and a bright core, where it was streaks; the sun is a star with rays, where it was a pale disc.
- Nothing in the simulation is changed. See `docs/apex/BRIDGE_CIC_2026-12-07.md`.

## Unreleased — every hull in its template's likeness

- The AU capital ships are the Alliance dreadnought's design scaled up, each with its own fittings: the Omaha's bare HADES gun in its cradle, armour belt and casemates; the Aegis's flagship bridge and command spine; the Valkyrie's lance rails and NOVA emitter; the Titan's KRONOS Lance showing between nine yokes, with turrets and ten drives. The Black Fleet Omaha is the Omaha in Cerberus's dark plating, strakes and fins.
- The turian dreadnought and the Imperator are the turian cruiser's design scaled up, with dorsal fins, more wings and drives, and siege rails on the Imperator. Turian frigates carry the red wing flash.
- The asari cruiser and dreadnought are lens hulls carrying the Destiny Ascension's swept surfaces.
- The geth frigate is the geth cruiser's humped design at its smallest.
- The quarian cruiser has its long banded hull, forward hull, booms and arms as well as its ring.
- Larger ships are drawn in a finer grain: more, smaller ports and fittings. The undersides of the human hulls carry armour plates, lights and a bay.
- Damage shaders are prepared at the start for ships that arrive later as reinforcements.
- Nothing in the simulation is changed. See `docs/apex/ALL_MODELS_2026-12-05.md`.

## Unreleased — the human line, more hulls from the references, a one-file build

- The Alliance cruiser and dreadnought are rebuilt as the games' designs: a narrow spine with the main gun, a side hull either side tipped low outboard, gun rails running out ahead of the bow, drives at the side hulls' ends, blue flashes on the flanks. The dreadnought is an upper hull over two keel hulls with drives high and low.
- The Cerberus cruiser and dreadnought are those hulls in white, black and orange, with dark strakes and fins.
- The geth cruiser is the dreadnought's humped design at half the size, in pale plating.
- The turian cruiser has its long two-rail bow and its cluster of swept wings aft, the great pair flashed in red.
- The Destiny Ascension has four swept surfaces, a cross from ahead.
- New: `node scripts/standalone-build.mjs` writes the whole game into one HTML file that opens from disk by double-click, with no server or install.
- Nothing in the simulation is changed. See `docs/apex/REFERENCE_ATLAS_2026-12-04.md`.

## Unreleased — hulls from the reference atlas

- Rebuilt from the owner's reference pictures: the UNSC Marathon cruiser and Infinity (armour blocks, stepped bows, raised bridges), the Covenant CCS battlecruiser (head, neck, broad shield, stern block) and CAS assault carrier (hooked fore body, wings aft, thin tail), and the geth dreadnought, which is now the humped dark carapace with a gun pod slung below its bow, not the cruiser enlarged.
- Reapers reshaped: the body is broad, shallow and peaked, widest at the shoulders and drawn out to twin tail blades, with dark ribbed flank panels, folded belly arms and keel lights. Harbinger has its four lesser eyes. The destroyer is a kite-shaped shield over its legs. Limbs, emitter and behaviour are unchanged.
- Wounds are drawn out along the way the blow was going. A ship killed by guns may now be left a whole, dark, burning hulk; a drive core going is kept for about a quarter of dreadnought deaths (it was most of them).
- Nothing in the simulation is changed, and no reference picture is in the repository. See `docs/apex/REFERENCE_ATLAS_2026-12-03.md`.

## Unreleased — hull damage, destruction and plating

- A destroyed ship is torn, not taken apart. Its hull parts along ragged, glowing tears into sections of itself, which drift, tumble, burn, cook off, cool and crumble. How it dies depends on what it is and what killed it: a frigate's back is broken or it is gutted by fire; a cruiser's magazines go one after another; a carrier's hangar cooks off down one flank and it splits along its length; a dreadnought's core breaches and leaves its bow and stern adrift; a fighter bursts or spirals off its line trailing fire; a beam slices a hull along the beam's own line; a warhead inside leaves the ends and no middle; a blast shatters it. A Reaper's staged death is kept, and its body is now opened and parted with its limbs coming away whole. The pieces of ship model that used to be flung apart are gone.
- Ships near the camera show how badly they are hurt, in five levels: holes where they were hit, scorching, fire seen inside, failing lights and drive, venting.
- Heavier hits throw plating and leave their hole; sparks leave the hull, not the shot.
- Hull plating: every non-Reaper hull's armour is drawn in plates 25 m by 12 m, in the shader of materials the fleets already share. No geometry, texture or draw call is added, and models and colours are unchanged.
- Nothing in the simulation is changed. See `docs/apex/DESTRUCTION_2026-12-03.md`.

## Unreleased — long range, the opening volley, nuclear detonations

- Conventional spinal guns out-range the Reaper beam (a dreadnought's 74 km, a cruiser's 60, against 54) and a fleet opens with them together: each kind of forward spinal gun in a fleet holds until most bear, then fires within 0.7 s, each gun at its own moment. A fleet that has not yet joined the battle comes on as one formation with its screen drawn in to its gun line. Reapers are unchanged. Measured: the allied line fires first in every standard battle (it never did); canon battles are still Reaper victories, with the Reapers hurt more. See `docs/apex/OPENING_VOLLEY_2026-11-26.md`.
- Nuclear detonations have their own picture in vacuum: a flash, luminous vapour that cools in a second or two, fragments where hull was struck, the camera's exposure answering. A HADES penetrator's warhead goes off a beat after the strike, inside the hull, as light through the plating, in five tiers that differ in kind; an external warhead (the two missiles that carry one) stands off the surface that stopped it. Two draw calls for all of them. See `docs/apex/NUCLEAR_DETONATIONS_2026-11-26.md`.
- The guns built to kill capital ships are drawn heavier in flight and at the muzzle (HADES gun, Aegis, NOVA Array, KRONOS Lance).
- New AU weapon, the nuclear battery: guided missiles with external nuclear warheads on the six AU super-dreadnoughts (Omaha, Cerberus Omaha, Aegis, Valkyrie, Imperator, Titan), in place of two broadside mounts a side. A barrier that is up stops a strike and loses twice what it stopped; point defence can shoot the missiles down. No canon hull is changed.
- New sounds for nuclear detonations. Settings → Audio → Sound in space: Observer or Silent vacuum.
- Settings → Graphics → Flashes (Full or Reduced) and Camera shake (Full, Half, Off).

## Unreleased — the bridge

- The Cockpit camera on a warship stands on a modelled bridge: a commanding officer's deck and rail, a helm pit, crew stations, windows round the bow, in three sizes and seven navies' fittings. Its displays and tactical plot read the ship; its lamps answer damage and the ship's own guns. Six draw calls while in use, none otherwise. Settings → Graphics → Bridge interiors turns it off. See `docs/apex/BRIDGE_INTERIOR_2026-11-25.md`.
- The arrow keys turn the head in the Cockpit camera; it looks ahead again when they are let go.
- Fixed: the Cockpit camera's wider lens lasted a third of a second; its seat (and the Reaper view's brow) were placed by the battle's level instead of the hull's own, so they were off a hull drawn rolled; a warship's seat was inside four hull models and far above most others.
- Fixed: the cockpit's words stayed on screen after its ship was lost.
- The tactical overlay is cut to the bridge's windows while on a bridge.

## 0.14.0 — AU Worlds, persistent civilizations and fleet summaries

- Added a separate AU Worlds hub with aligned Alliance/Cerberus, First Contact victors, the Prothean warning of 1800, independent FTL, Prothean victory, past cycles and an explicitly labelled HFY branch. Existing timelines remain available; ordinary new branches leave Reaper technology unchanged and use declared tradeoffs.
- Added genuine three-week relay-independent campaign transit for eligible human fleets. Fleets in transit cannot defend, fight, receive production or change destination; ordinary relay travel remains available.
- Fixed campaign research, readiness and preservation estimates losing faction-specific AU technology. Research/readiness now scale each fleet's own baseline, and withdrawal assessment weights that technology by deployed hull value. Added faction-specific technology controls to the timeline editor.
- Added Prothean, past-cycle and player-civilization factions plus Skynet orbital extrapolations, with eight original hull models. The full builder now has sixteen factions; crossover/historical civilization rosters stay separate from ordinary galactic campaigns.
- Added a compact persistent civilization layer: seeded identity, origin, government, ethics, doctrine, industry, research, politics, actual ship construction and per-fleet technology. Deployment locks strategic changes; owner-filtered surviving ships and battle consequences apply once on results. Local save, backup and JSON import/export are supported. Pending battles restart from their initial configuration, not a mid-battle snapshot.
- Replaced generated ship numbers with faction-fitting names and fighter callsigns while preserving explicit/signature names and Reaper numbering. Names consume no combat randomness.
- Large battles now aggregate both tactical labels and HUD lists by fleet name/live count, with expandable ship lists and retained inspected-ship details. Auto uses 80/64-ship hysteresis; explicit ship/fleet options persist. Hidden HUDs avoid roster DOM work.
- Extended rendered hull review to all new AU/crossover models. The existing rendering benchmark now uses a fixed seed and optional bounded software-GPU samples; test results and same-host comparisons are recorded in `docs/QA_V014.md`.
- Fixed old global alerts remaining on screen when a newer alert cancelled their expiry. Corrected a full-battle browser test that resumed combat before inspecting a changing roster; it now uses a fixed seed and pauses inspection. CI preserves readable failure annotations, reports and screenshots.
- Saved the requested Extreme Scale engine upgrade as a deferred engineering brief. No current extreme-scale support or benchmark result is claimed.
- See `docs/AU_WORLDS_AND_CIVILIZATIONS.md` for controls and scope; the Strict Lore, crossover and overlay changes below are included in this release.

## 0.13.0 — Strict Lore, crossover fleets and independent overlays

- Added a separate Strict Lore profile with a sourced two-second Alliance main-gun base cycle, protected canonical technology/roster and exclusion of AU-only hulls and alternate-history launches. Balanced Canon and APEX retain their existing numerical calibration; unsupported specifications remain labelled estimates.
- Fixed high-damage broadside flashes appearing at the spinal muzzle. Gun flashes now follow physical mount position/facing; turreted lance beams use their actual deck emitters. Added per-mount cadence, broadside counts and beam burst/recharge explanations.
- Added the Multiverse crossover roster: UNSC, Covenant, Imperium and Chaos, with eight original hull models, twelve weapons, setting-weighted AU conversions, point values, builder presets, reinforcement/allied-fleet support and saved setup migration. Crossover factions stay out of ordinary campaigns and APEX refits do not leak into alien weapons.
- Added stable 40k broadside facing and setup clearance for oversized hulls. Homing launch banks can engage forward targets while reloads, magazines and fixed-gun arcs remain enforced.
- Added optional persistent tactical overlays with hidden/minimal HUD and in cinematic mode. O toggles annotations independently; H keeps its HUD cycle. Fixed invisible hidden-HUD pause menus and unintended unpausing when closing them.
- See `docs/LORE_CADENCE_AND_CROSSOVERS.md` for controls, provenance, scaling assumptions, validation and limitations.

## 0.12.2 — Swept battlegroups and fleet cinematics

- Large formations deploy mixed capital/escort battlegroups along staggered, swept fronts, with bounded organic spacing variation and cleaner Reaper pressure waves. Setup-time local clearance moves hulls laterally instead of building vertical towers. Small fleet layouts and the selected line/wedge/screen/column meanings remain.
- Replaced per-hull radial approach goals that squeezed wings onto the same target sphere with shared forward role advances and bounded range corrections. The same formation geometry now survives the approach; Reapers retain their no-reverse guard.
- Fast screens can intercept an explicitly retreating enemy at their own weapon standoff, preventing a formation tether from leaving them in a permanent chase behind the capital line.
- Cinematic mode alternates held combat shots with occasional wide passes over a bounded group of living fleetmates. Deployment camera distance now accounts for fleet size; camera decisions use no simulation randomness.
- Fixed a repeat-battle WebGL error at its source: stale texture-unpack state is reset before disposing the previous renderer.
- Added deployment, camera framing and repeat-launch regressions; automated and visual validation is recorded in `docs/V2_POLISH.md`.

## 0.12.1 — HADES internal nuclear payloads

- HADES rounds resolve kinetic entry followed by an internal nuclear burst only after confirmed hull penetration. The existing shot budget is split 65% kinetic / 35% warhead (AU simulation estimate), rather than adding a free damage multiplier; the internal burst bypasses exterior barriers and armour. Canon ammunition is unchanged.
- Confirmed detonations drive a white flash, bounded expanding shock rings, incandescent venting/smoke and a procedural crack followed by a delayed bass impact. Small warheads and massive salvos respect effect/audio budgets.
- The fleet control panel identifies the HADES battery and its nuclear penetrators. Existing hold/release commands concentrate successive penetrations without ignoring readiness or forcing hits.
- Added deterministic payload, shield-stop, canonical isolation and real-collision-to-WebGL regression checks.

## 0.12.0 — Fleet command and cinematic polish

- Added scoped Hold/Resume spinal fire and Release Volley commands. Organic dreadnoughts fire one ready salvo; heat, ammunition, arcs and cooldowns still apply, and escorts/PD keep defending. Reapers remain relentless.
- Added live battery readiness, reload/aim/range reasons, movement state and nominal-distance readouts. Tactical annotations use priority-based non-overlapping labels, at most eight target lines, and range envelopes for one inspected ship.
- Fixed ships converging onto the same firing station with deterministic local predictive clearance. Thrust and braking limits remain authoritative; nearby ships take clear passing lanes rather than merging or orbiting.
- Added Watch Battle mode with an uncluttered cinematic view. The director weights actual engagements, holds shots rather than cutting on every gun flash, frames stacked duels, and retains capital wreck shots instead of immediately abandoning them.
- Rebuilt Alliance dreadnought/cruiser silhouettes and Omaha's unique heavy spinal hull. Refined Reaper proportions, six-arm capitals/four-leg destroyers, blue-black plating, and Harbinger-only amber illumination. Reaper render lengths now agree with existing catalogue/physics dimensions.
- Replaced spherical barrier flashes with cached hull-shaped impact ripples and collapse pulses, including continuous beam hits. Effect materials and pooled geometry clean up on battle disposal; debris fade no longer changes every fragment's shared material.
- Added simulation, camera, geometry, overlay and browser regressions. Existing timeline, campaign and weapon-damage rules remain unchanged. See `docs/V2_POLISH.md` for validation and remaining limits.

## Unreleased — Disciplined fleet combat (2026-11-01)

- Replaced moving orbit/harassment goals with stable firing stations, class-specific primary-weapon engagement bands, and acceleration-limited, critically damped arrival. Existing hull acceleration, speed, turn limits and firing arcs remain authoritative.
- Fixed the unscaled fleet-range floor, over-compressed dreadnought ranges, rotating formation pursuit, random retargeting, and short-range screens stranded behind the capital line. Fleet and ship target locks use score hysteresis and can recover from unreachable targets.
- Reapers reject initial and issued Retreat/Withdraw orders, never escape or make damaged-ship withdrawals, and press receding targets without defensive kiting. Organic player retreat commands remain supported.
- HADES spinal batteries coordinate bounded fleet salvo windows and concentrate on reachable fleet focus targets. Unready guns never stall the fleet; focus-fire off restores independent fire. Damage and timeline modifiers are unchanged.
- Active beams respect current range/arcs; weapons no longer select targets killed earlier in the same tick.
- Large formations use compact ranks/layers with hull clearance instead of unbounded lines/wedges; existing small layouts are preserved.
- Added SSV Omaha, absent from the supplied source, as an explicitly AU spinal-cannon super-dreadnought with estimated specifications and an enlarged Alliance hull. Its unique cannon retains its identity under APEX substitutions. No default canon fleet or preset was changed.
- Added deterministic combat, motion, formation, salvo and live-firing regressions, plus a reproducible large-battle benchmark. See `docs/COMBAT_OVERHAUL.md` for evidence and limitations.

## 0.11.3 — Camera and recording (hotfix)

- Cinematic director lingers 11–18 s per shot (7 s on a capital death) and cuts away less often.
- Orbit pitch is unlimited above and below the plane; the follow camera is a free orbit around the followed ship (drag to circle it, wheel to change chase distance).
- H cycles the HUD: full → minimal (top bar) → none, the last a clean frame for recordings (cursor hidden).

## 0.11.2 — Nobody runs (hotfix)

- Removed the fleet-wide auto-retreat at 12 % strength and the automatic escape of damaged ships, which made fleets turn away mid-battle and stop fighting. A battered ship now makes a tactical withdrawal: it falls back to a weaving station behind its fleet with its guns still bearing, and re-engages once its barriers recover. Only an explicit Retreat order leaves the battlespace. Battles run to destruction or the time limit.

## 0.11.1 — United fleets and no hull caps (hotfix)

- Custom battle: any number of fleets per side, each with its own faction, formation, name and arrival time ("united fleets"); a Sword Fleet at Earth preset; no hull caps (a performance note appears above 150 hulls on a side).
- Fixed: side B reinforcements spawned Reapers whenever the roster was left over from a Reaper setup; reinforcements now have their own faction picker and a fleet never spawns hulls of another faction.
- The Citadel is selectable as a custom battlefield.

## 0.11.0 — Touch layout and Council hull detail

- Two-finger drag pans the battle camera (with pinch zoom); phone-width layout: the HUD top bar wraps, the fleet and target panels become bottom sheets behind a Panels toggle, screens and the campaign map collapse to one column.
- Turian dreadnought and cruiser: broadside turrets with barrels, GARDIAN blisters, dorsal ridge plates, flank ribs. Asari dreadnought and cruiser: flank viewport rows, accent collars, ventral sensor domes.

## 0.10.0 — War summits and 2183 world states

- Council war summits every twelve weeks while the Citadel holds: interactive campaigns pause for a decision (demand fleet commitments, pool Crucible resources, prioritise refugees) with twelve-week effects; AI-run campaigns press for fleets.
- Rachni queen world state (spared: rachni workers speed the Crucible by 8 %) and Council composition from the Destiny Ascension outcome (old Council: Council races cooperate more; human-led Council: Alliance production +10 %, others −5 % cooperation).
- Campaign setup exposes both choices; tests cover summit timing, decisions and the new world states (83 unit tests).

## 0.9.0 — Level of detail and model detail pass

- Distance-based level of detail: close ships render fully; at range windows, accents, lights and engine glow sprites are dropped; far ships (and fighters beyond 90 units) collapse into one shared point cloud. Toggle in Settings. Final Battle of Earth (206 ships): draw calls fall from about 1,500 to about 590 in the tactical view (`scripts/perf.mjs`).
- Reaper hood plating (three overlapping forward shells), an aperture iris and a larger eye glow; Alliance cruiser broadside barrels and flank panel lines; dreadnought bow panel lines and GARDIAN blisters.
- HUD clock shows the frame's draw-call count.
- Tests: LOD policy (81 unit tests).

## 0.8.0 — Saved games and touch zoom

- Saved Games screen: autosaves for the campaign and the post-war plan plus named slots with rename and delete; "Save slot…" from the campaign and post-war screens; slots are included in the Settings export/import.
- Two-finger pinch zoom in the battle view (touch), with pointer-cancel handling.
- Tests: slot save/list/rename/load/delete, overwrite, export round trip; end-to-end slot save and load (77 unit tests).

## 0.7.0 — Finite ammunition and heat-limited point defence

- Disruptor torpedo tubes carry a magazine (8 rounds per tube on frigates and cruisers, 2 per fighter). Empty batteries stop firing and raise an "ammunition depleted" event.
- Fighters that spend their torpedoes fly back to their carrier, reload during 12 seconds of hangar time and relaunch; a lost carrier leaves them fighting on with guns.
- GARDIAN lasers and Reaper anti-fighter emitters fire in heat-limited bursts (10 and 14 shots) followed by a recovery pause, on top of ship-wide heat.
- Battle HUD shows torpedoes remaining, rearming status and point-defence readiness for the selected ship.
- Tests: magazines, depletion events, fighter rearming, burst recovery, determinism (74 unit tests).

## 0.6.0 — Campaign depth

- Ground war: every system tracks ground forces that slow the population harvest (not orbital bombardment of industry), attrit under occupation at a rate scaled by Reaper competence, and recover when safe; liberation clears more Reaper presence where the ground is still held. The genophage cure sends krogan clans to Earth and Palaven (reinforced ground forces); sabotage keeps the Salarian First Fleet instead.
- Research: eight projects (Reaper armour analysis, barrier overcharge, predictive targeting VI, GARDIAN upgrade, ground defence doctrine, indoctrination screening, Crucible schematics, Thanix refit) funded by intact allied industry (Sur'Kesh counts double); completed projects apply as technology overrides to allied fleets in campaign engagements. Player-selected, auto-queued otherwise.
- Refugee pressure on the Citadel: grows with population loss, erodes Council cooperation and Crucible pace, triggers a refugee crisis.
- Political events: Council war summits, indoctrinated officials exposed, shipyard sabotage, Aria's Terminus fleet (estimate), STG intercepts degrading Reaper coordination.
- Campaign UI: refugee gauge, research panel, ground forces per system. Old saves are migrated on load.
- Tests: ground war, research technology in engagements, refugees and events, save migration (69 unit tests).

## 0.5.0 — Salarian Union

- Salarian Union hull family (original models): Union dreadnought, Union cruiser with a four-interceptor bay, STG stealth frigate (lowest signature of any organic hull), Union interceptor; three new weapons; pale green palette and lighting.
- Defence of Sur'Kesh scenario (labelled simulation estimate) with an STG early-warning option, and a Sur'Kesh orbit environment.
- Campaign: Salarian Third Fleet at the Annos Basin; the genophage world state decides whether the First Fleet joins (cure sabotaged) or the Union keeps its fleets at home (cooperation capped). Salarian production and orbital defence classes. Final Battle of Earth gains the same world-state option.
- Custom battles and the fleet database include salarian fleets; codex entry for the Union.
- Tests: hull family and provenance, Sur'Kesh under canon and Prime/Apex, salarian custom battles, genophage world state (65 unit tests).

## 0.4.0 — Post-war reconstruction and the Final Battle of Earth

- Cerberus Ascendant post-war mode (2186–2206, alternate continuity): quarterly turns, twelve budget programmes, eleven tracked metrics, progressive Reaper dismantlement gated by conventional strength and Sol defence, Council and Alliance political events, victory/defeat outcomes, autosave and Load Game. Reachable from campaign setup or after a Cerberus Ascendant campaign victory.
- Final Battle of Earth scenario: Harbinger-led assault on Sol; when a campaign save exists its surviving allied fleets and remaining Reaper strength are used as the order of battle (world state `forces`).
- Post-war balance: a fleet-first plan completes the dismantlement around 2204–2205; an unfocused plan scrapes a late result or fails; a research-heavy plan fails on Council relations.
- Tests: post-war determinism, dismantlement gating, fleet-first victory; Final Battle campaign linkage; end-to-end post-war screen.

## 0.3.0 — Galactic campaign (first build)

- Galaxy map with 15 systems and relay corridors; weekly campaign ticks.
- Reaper strategic AI (target value, competence, risk), allied reinforcement AI, fleet preservation, final push on the Citadel once the Crucible is complete.
- Harvest, occupation, liberation, production from intact industry, Reaper reinforcements, Crucible construction, indoctrination pressure, morale, cooperation constraints on non-Alliance fleets.
- Engagements expand into the battle simulation (with orbital defence groups) and can be fought in 3D or auto-resolved; results feed losses, retreats and control back into the war.
- Campaign setup with timeline and player-dependent world state; autosave; Load Game.
- Campaign tests and end-to-end tests.

## 0.2.0 — Council factions and Cerberus

- Turian Hierarchy, Asari Republics and Cerberus hull families (original procedural models), weapons and ship classes with provenance tags.
- Scenarios: Defence of Palaven (optional Alliance detachment), Fall of Thessia (Destiny Ascension player-dependent), Cerberus Intervention (hostile under canon, cooperative where the Illusive Man is unindoctrinated), Prime/Apex Palaven Defence.
- Custom battle builder accepts any of Alliance, Turian, Asari, Cerberus or Reaper fleets on either side.
- Reaper aperture glow; camera-relative fill light so hulls stay readable against the sun.
- Beam bursts now count toward hit statistics.
- Geth and Quarian hull families (dreadnought with fighter wing, cruiser, frigate, fighter; liveship, Heavy Fleet warship, Patrol cruiser, fighter).
- Rannoch Campaign with player-dependent outcomes (Reaper-upgraded geth via per-fleet technology overrides, baseline geth, or peace against the Reapers) and Battle of the Citadel (2183) with a procedural Citadel and Serpent Nebula environment.
- Codex entries for the new factions, the Destiny Ascension and the 2183 battle; 45 unit tests.

## 0.1.0 — Vertical slice: Battle of Earth

- Deterministic fixed-step battle simulation with event log and replay.
- Ship and weapon catalogue with provenance tags (canon confirmed / inferred / estimate / AU).
- Damage model: kinetic barriers by damage type, armour with penetration and ablation, hull, subsystems, heat.
- Weapons: mass accelerators (projectiles), Thanix streams, Reaper beams, GARDIAN, disruptor torpedoes with interception.
- Fleet AI with faction doctrines, six formations, player orders and target priorities.
- Three.js renderer: original procedural Alliance and Reaper models, orbital environments, effects, seven camera modes.
- Mass Effect-inspired UI: menu, briefing with world-state choices, battle HUD, results with destruction log, pause menu.
- Timeline rule engine with eight presets, editor, validated JSON import/export.
- Canon vs AU comparison mode with explanation of impactful modifiers.
- Reaper intelligence assessment, codex, fleet database, custom battle builder, settings, local save/export/import.
- Procedural Web Audio sound design.
- Vitest unit/regression suite (41 tests) and Playwright end-to-end suite; GitHub Actions CI and GitHub Pages deployment workflows.
