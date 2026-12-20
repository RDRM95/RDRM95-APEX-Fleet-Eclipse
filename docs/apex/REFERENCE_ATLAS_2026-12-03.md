# The reference atlas: hulls rebuilt and damage revised — 3 Dec 2026

**The owner's requests, in their words:** (with the archive `APEX_Ship_Reference_Atlas_v2` attached) "this is the pack, update game when possible, but quality and your tasking choice"; then "same upgrade and refinement to reapers too! continue".

**What the pack is, and what was done with it.** A private reference atlas: catalogues of Mass Effect and Halo ships, a manifest of several hundred pictures with their source pages, and guidance notes. Its own terms were followed:

- **No picture from the pack is in this repository**, and none will be: inclusion in the pack grants no licence to redistribute. Every picture under `docs/apex/qa/reference-atlas-20261203/` is the game's own render. The pack was read in a scratch directory outside the checkout.
- No geometry or texture was taken from anything. Every hull here is built by hand from stations and primitives, to the proportions the pictures show.
- Pack figures did not replace the simulator's. **Nothing in the simulation was changed**: lengths, weapons, damage, survivability, saves, controls and the authored AU choices are as they were. Halo rules stay inside the crossover rules. No indoctrination mechanic was added.
- Each model below names the pictures it was built from by the pack's own image IDs, says what kind of source each is, which views exist, and which surfaces are reconstruction.
- Order of trust, as the pack asks: game or verified render first, licensed replica as a supplementary likeness, fan reconstruction last.

**The choice of work** was the owner's to delegate and was made on one question: where is the game furthest from what the pictures show? Twelve hulls were rendered from four sides and set beside their references. Five were rebuilt, the Reapers were reshaped at the owner's later word, and the pack's guidance on damage was applied to the destruction work of earlier the same day.

## Hulls rebuilt

All built with a new helper, `src/rendering/ships/loft.ts`: a hull lofted through stations (half-width, height above and depth below a centre line that may rise, fall or step aside), with round sections shaded smooth for carapaces or chamfered sections shaded flat for armour blocks. Boxes and bodies of revolution could not draw a humped back, a neck, or a slab with its edges cut off. Tests: `tests/loft.test.ts` (closed surface, faces outward, both section kinds).

Triangles are for the whole model. "Before" is the last commit.

| Hull | Before → now | Sheets (before above, now below: side, above, ahead, astern) |
| --- | --- | --- |
| UNSC Marathon cruiser | 884 → 1,440 | `unsc_marathon-before-after.jpg`, `-quarter-below.jpg` |
| UNSC Infinity | 1,112 → 1,984 | `unsc_infinity-before-after.jpg`, `-quarter-below.jpg` |
| Covenant CCS battlecruiser | 5,808 → 5,400 | `covenant_ccs-before-after.jpg`, `-quarter-below.jpg` |
| Covenant CAS assault carrier | 7,248 → 6,208 | `covenant_cas-before-after.jpg`, `-quarter-below.jpg` |
| Geth dreadnought | 2,312 → 4,964 | `geth_dreadnought-before-after.jpg`, `-quarter-below.jpg` |

### UNSC Marathon-class cruiser (`src/rendering/ships/halo.ts`)

- **References:** HALOIMG-146, -147, -148 (source page: halopedia.org, Marathon-class heavy cruiser). A game render seen from above the port bow; a side elevation drawing; a render from the starboard quarter.
- **Views that exist:** side, two three-quarter views. **None of:** plan, underside, dead astern.
- **Was:** a stepped wedge, the same shape as the Infinity. **Is:** a tall narrow keel carrying four chamfered armour blocks, each larger than the one ahead, parted by necks where dark structure shows; armour slabs standing off the flanks; twin gun bores in the bow block; a bridge on the stern block; a fin under the stern; four drives, primaries over secondaries.
- **Reconstruction:** the plan widths (inferred from the two three-quarter views), the underside, the arrangement of the four drives.

### UNSC Infinity (`halo.ts`)

- **References:** HALOIMG-096, -097, -098 (halopedia.org, Infinity-class supercarrier). A side elevation; a sheet of six views of the game model; a close cinematic frame of the flank.
- **Views that exist:** side, both quarters, ahead and astern at small size. **None of:** a clean plan or underside.
- **Was:** the same stepped wedge. **Is:** a long shallow blade with a chisel prow, a flat back carrying a superstructure in three steps from amidships aft, a keel that deepens toward the stern with two fins under it, bay doors down both flanks, and a stern that is all drive: one great primary, two secondaries, six auxiliaries.
- **Reconstruction:** plan widths, underside, the count and placing of the lesser drives (the stern is seen only small).

### Covenant CCS-class battlecruiser (`halo.ts`)

- **References:** HALOIMG-177, -178, -179 (halopedia.org, Ket-pattern battlecruiser). Three renders, all from above and off the bow or quarter.
- **Views that exist:** three-quarter from above only. **None of:** true side, underside, stern.
- **Was:** a lens with ribs and curved horns, the same shape as the carrier. **Is:** a bulbous head on a narrow neck, two fins hanging under the head, a thin broad shield widest just abaft amidships, a raised teardrop shell on the shield's back standing in a dark trench, ribs running from the trench to the rim, a squarer stern block with its own dome.
- **Reconstruction:** the whole underside (a dark bay and the projector under the shield), the side profile's depths, the stern face and its three drives.

### Covenant CAS-class assault carrier (`halo.ts`)

- **References:** HALOIMG-186 (halopedia.org, CAS-class assault carrier), HALOIMG-202, -203 (Kerel-pattern assault carrier). A sheet with a side elevation and a plan; a render from off the bow; a side silhouette.
- **Views that exist:** side, plan, one three-quarter. **None of:** underside, stern.
- **Was:** the same ribbed lens. **Is:** a long bar-shaped fore body ending in a rounded bow, a lower jaw hooked beneath it with a hollow between, a dark dorsal trench with lights down the middle of the back, swept wings with pods abaft amidships, a thin drooping tail.
- **Reconstruction:** underside, the stern and its three drives, the depth of the hollow behind the jaw.

### Geth dreadnought (`src/rendering/ships/geth.ts`, palette `geth_dreadnought` in `materials.ts`)

- **References:** MEIMG-045 to -052 (masterreplicas.com, the licensed die-cast replica: side, upper quarter and other angles), MEIMG-306 (the game's exterior, from the Priority: Geth Dreadnought mission page).
- **Standing of the source:** the replica is a licensed collectible, so a supplementary likeness; it agrees with the game frame in everything the frame shows, and the frame alone does not show the whole ship.
- **Was:** a ringed tube with a head and mandibles, the cruiser enlarged. The references show a different ship. **Is:** a dark humped carapace of three overlapping shells, highest forward of amidships and falling to a flat tail; three round wells in the tail's back; a gun pod slung on a neck below and ahead of the bow, the bore ending at the muzzle; two pairs of small claws under the belly; lights in the troughs between shells. Darker and less blue than the other geth hulls, as pictured.
- **Unchanged:** length (11 units), five meshes of the same names. The muzzle moved to the gun pod's bore and the three drives under the tail, so effects leave from where the model shows them.
- **Reconstruction:** the underside aft of the claws, the three drives (no picture shows the stern face), the number of lights.
- The geth cruiser, frigate and fighter are not the ship in these pictures and were left as they are. `docs/apex/GETH_QUARIAN_CAPITALS_2026-11-12.md` describes the dreadnought this one replaces.

## Reapers reshaped (`src/rendering/ships/reaper.ts`)

- **References:** MEIMG-001, -010, -026 (the three games' codex pictures of Sovereign), MEIMG-027 (codex, Reaper variants, the destroyer among them), MEIMG-043, -044 (licensed die-cast replica, seen from below and from above), MEIMG-070 to -077 (BioWare's licensed replica), and the pack's legacy Reaper folder, items 024 to 040: destroyer concept art (024), Harbinger (035, 036), a side view of Sovereign's game model (040), a fan orthographic sheet of four variants (028, lowest trust, used only where it agrees with the others).
- **Views that exist:** above, below, side, three-quarter, for the capital ship. The destroyer: concept art from the side and quarter, and distant frames. Harbinger: frames from ahead and below.
- **What the pictures show that the game did not:** the body is broad and shallow with a peaked back, widest at the shoulders and drawn out aft to a long needle; the tail is two blades side by side with a dark gap; the flanks carry dark ribbed panels between pale plates; small folded arms and a line of lights lie along the belly.
- **Is:** capital ship, Harbinger and Ascendant: the mantle reshaped to that plan and profile (a concave flare from a needle tail to the shoulders, the abdomen narrower and deeper), twin tail blades over a dark housing, dark ribbed flank panels, three pairs of folded belly arms, nine keel lights. Harbinger: four lesser eyes above the emitter. Destroyer: a kite-shaped shield over its four legs.
- **Unchanged, deliberately:** the limbs, their roots and their rig, the emitter, the muzzle and engine anchors, mesh names, materials. What the simulation, the beam, the limb stances and the death sequence read off the model is as it was.
- **Triangles:** capital 19,248 → 19,212; destroyer 14,640 → 14,336; Harbinger 20,096 → 20,640; Ascendant 19,448 → 19,404. (The test's budgets count the body without the limb rig: capital 13,788, destroyer 10,720; Harbinger's was raised from 15,000 to 15,500 for its four eyes.)
- **A decision reversed:** on 15 Nov the body was made a third taller because it read as too small for its legs (`REAPER_BODY_2026-11-15.md`). The references show a body that is broad, not tall. The breadth is kept and the height taken back down; `tests/reaper-carapace.test.ts` now asserts the references' proportions.
- **Reconstruction:** the count and placing of the belly arms (the replica shows a cluster, not a count that can be read), the keel lights, the destroyer's shield in plan (no plan view exists), Harbinger's lesser eyes' exact spacing.
- **Sheets:** `reaper_capital-before-after.jpg`, `-quarter-below.jpg`; `reaper_destroyer-`, `harbinger-`, `reaper_ascendant-before.jpg` and `-after.jpg` (after: side, above / ahead, astern / quarter, below).

## Compared and left alone

> A second survey on 4 Dec took most of these up: see `REFERENCE_ATLAS_2026-12-04.md`.

Alliance dreadnought, Alliance fighter, turian cruiser, geth cruiser and the Oculus were rendered and compared in the same survey and were not rebuilt in this pass: the five above were further from their pictures. The other factions' hulls were not surveyed. The pack's catalogue lists many ships the game does not have; none was added.

## In a battle

The pack asks for a view in battle before a ship is called complete. `scripts/battle-shot.mjs` fights a custom battle and takes pictures on the way, nothing staged:

- `in-battle-unsc-covenant.jpg`: five Marathons and the Infinity against five CCS and a CAS, crossover rules, at 6 s and 14 s, following a CCS and then a Marathon.
- `in-battle-geth-reaper.jpg`: two geth dreadnoughts with cruisers and frigates against Reaper capital ships, Harbinger and destroyers, at 6 s and 16 s.

## Damage, by the pack's guidance

The guidance (`VISUAL_AND_MODELLING_GUIDANCE.md` in the pack): "Damage needs direction and history: entry scars, peeled panels, hot exposed structure … Reserve major reactor failure for selected deaths so the battlefield retains scale and rhythm."

1. **Wounds have a direction.** A wound was a round hole. It is now drawn out along the way the blow was travelling: a furrow up to 1.8 times the wound's width for a round and 2.6 for a beam, ragged and hot-edged as before. A nuclear strike stays round. (`uWoundWay` in `hullDamage.ts`; `woundAt` in `battleView.ts`.) Picture: `furrows.jpg`.
2. **A drive core going is kept for few deaths.** It was the death of 70 % of dreadnoughts and 30 % of carriers killed by guns, so a fleet action was a row of nuclear flashes. Measured over 4,000 seeded deaths by guns for each type:

   | Hull | Was | Is |
   | --- | --- | --- |
   | Frigate | back broken 62 %, gutted 38 % | back broken 54.0 %, gutted 32.3 %, **hulk 13.7 %** |
   | Cruiser | magazines 62 %, back broken 38 % | magazines 48.4 %, back broken 28.1 %, **hulk 23.6 %** |
   | Carrier | hangar cook-off 70 %, core breach 30 % | cook-off 50.8 %, **hulk 31.4 %**, core breach 17.9 % |
   | Dreadnought | core breach 70 %, magazines 30 % | **hulk 39.8 %**, magazines 32.6 %, core breach 27.6 % |

3. **A new death, the hulk** (`destruction.ts`, twelve styles now): the hull is killed and not blown apart. A few bursts along the line of the blow that killed it, each leaving its wound; the lights go; it stays whole, dark and burning, drifts and turns slowly for longer than any other wreck, then crumbles. Pictures: `hulk-cruiser.jpg`, `hulk-carrier.jpg`.

Deaths by beam, by a warhead inside and in a blast are as they were. `docs/apex/DESTRUCTION_2026-12-03.md` has the rest of the system.

## Measured and verified

All rendering here is software (SwiftShader) in a cloud container. **Nothing was seen on a graphics card**; these pictures are not proof of how it looks or runs on one.

- `npx tsc --noEmit -p .` clean. Unit suite: 835 passed in 112 files (817 in 111 before): `tests/loft.test.ts` new; `tests/crossover-models.test.ts` asserts each Halo hull's plan and profile; `tests/capital-hulls.test.ts` the geth dreadnought's; `tests/reaper-carapace.test.ts` the Reapers'; `tests/destruction.test.ts` the furrow, the hulk and the shares.
- Browser suite: 60 passed, `e2e/destruction.spec.ts` among them.
- Frame benchmark (`scripts/frame-benchmark.mjs`, High, bloom off, an Alliance line against Reaper capital ships and destroyers; two runs): at 2,129 ships the view update took 2.01 and 2.31 ms, the render call 1.11 and 1.34 ms, in 215 draw calls. The build before this work, measured earlier the same day on the same machine: 1.82 to 2.31 ms, 0.99 to 1.31 ms, 215 draw calls. No difference can be told. (At 66 ships: 0.67 ms, 2.9 ms, 367 draw calls; no earlier figure was taken at that size.) The Halo and geth hulls are not in that battle; their cost is their triangle counts above, and the two Covenant hulls are lighter than they were.
- Neutral-lit sheets from six sides for every hull changed (`scripts/hull-views.mjs`), and the two battles above.

## Limits

- Underside and stern of all four Halo hulls and of the geth dreadnought are reconstruction, as listed. If the owner has pictures of them, they are the first thing worth correcting.
- The Covenant hulls are unplated (the plating shader's rectangular courses do not suit a nacreous shell); their surface is smooth with ribs and lights only. The references show fine engraved panel lines that are not drawn.
- The Marathon and the Infinity are armour blocks with lit bands; the references' dense surface greebling is not modelled.
- A hulk does not block fire or sight: wrecks are still not obstacles in the simulation.
- No dreadnought in the QA battle happened to die as a hulk (the style is fixed by the ship's seed), so that staging was rendered for a carrier and a cruiser only.
