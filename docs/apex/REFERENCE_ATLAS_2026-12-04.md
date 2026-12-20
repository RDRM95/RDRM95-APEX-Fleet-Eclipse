# The reference atlas, second pass: the human line, the geth cruiser, the turian cruiser — 4 Dec 2026

**The owner's request, in their words:** "update , new build i can play, continue all tasks".

This carries on from `REFERENCE_ATLAS_2026-12-03.md`, under the same rules: no picture from the owner's atlas is in this repository (every picture under `docs/apex/qa/reference-atlas-20261204/` is the game's own render); no geometry or texture was taken from anything; nothing in the simulation was changed; each model names its pictures and says what is reconstruction.

## A build the owner can play

The live site and the Windows launcher both build from `codex/apex-combat-overhaul`, which has had nothing since 16 Nov: the bridge, the combat brief, the nuclear work, destruction and both atlas passes are on `claude/beautiful-volta-kq8793` only. Publishing this branch to the live site by running the deploy workflow on it was attempted and **refused by the session's permission rules**, so it was not done and not worked round. What was done instead:

- `scripts/standalone-build.mjs` writes the whole game into one HTML file (about 1.8 MB) that opens from disk by double-click: no server, no install, no network, the machine's own graphics card. `scripts/standalone-check.mjs` opens it over `file://` in headless Chromium and starts a battle on the simulation worker and on the main thread; both advance, with no network request and no page error. The file was sent to the owner in the session.
- The owner then asked for the merge: pull request #106 (`f14e087`), deployed to the live site the same evening. The launcher takes it on its next start.

## The second survey

Twenty-one more hulls were rendered from six sides and set beside what the atlas holds for them (its legacy folders as well as its manifest). Found furthest from their pictures, and rebuilt:

| Hull | Triangles, before → now | Sheets (before above, now below: side, above, ahead, astern) |
| --- | --- | --- |
| Alliance cruiser | 1,176 → 2,276 | `alliance_cruiser-before-after.jpg`, `-quarter-below.jpg` |
| Alliance dreadnought | 1,660 → 2,896 | `alliance_dreadnought-before-after.jpg`, `-quarter-below.jpg` |
| Cerberus cruiser | 472 → 2,468 | `cerberus_cruiser-before-after.jpg`, `-quarter-below.jpg` |
| Cerberus dreadnought | 756 → 3,136 | `cerberus_dreadnought-before-after.jpg`, `-quarter-below.jpg` |
| Geth cruiser | 944 → 2,996 | `geth_cruiser-before-after.jpg`, `-quarter-below.jpg` |
| Turian cruiser | 760 → 1,096 | `turian_cruiser-before-after.jpg`, `-quarter-below.jpg` |
| Destiny Ascension | 2,492 → 3,484 | `destiny_ascension-before-after.jpg`, `-quarter-below.jpg` |

In battles being fought, nothing staged (`scripts/battle-shot.mjs`): `in-battle-alliance-cerberus.jpg`, `in-battle-turian-geth.jpg`.

## The human line (`src/rendering/ships/humanLine.ts`)

The references show one way of building a warship at every size: a narrow spine carrying the main gun, whose rails run out ahead of the bow as long needles; a side hull either side of it, tipped so that its outboard edge hangs low (from ahead the ship is a shallow chevron); the side hulls slabs of pale armour with their edges cut off, parted from the spine by a dark seam; the drives in dark blocks at their after ends; colour carried in long diagonal flashes.

### Alliance cruiser

- **References:** the legacy Alliance folder's item 006 (a sheet of the games' cruiser model: side, top, bottom, front, aft and a three-quarter view; the layout and the class name "York" are a fan's, the model is the games'); MEIMG-007 (codex, Space Combat: these cruisers at the Citadel); the legacy fleet cinematic stills 042 to 056 (the same hulls at a distance).
- **Views that exist:** all six sides.
- **Was:** a flat forked deck (10 Nov). **Is:** a dart. A pointed bow; side hulls widening aft to the drives at their ends; a fore block with a raked face, a low deck and a tail block with fins on the spine; two gun rails ahead of the bow; glazed galleries down the side hulls' backs.
- **Reconstruction:** little in outline. The underside is drawn as plain dark structure where the sheet shows detail; the inner pair of drive housings carries no exhaust.

### Alliance dreadnought

- **References:** the legacy Alliance folder's item 001 (twelve views of the games' dreadnought model, the Kilimanjaro), which is MEIMG-078 at higher resolution (a community render: the atlas asks that its mesh's provenance be checked, and it was not); MEIMG-003 (codex, Military Ship Classifications); the legacy Cerberus folder's item 011 (a fan's sheet of the Everest class), used only for proportion (888 m long, 145 m high).
- **Views that exist:** side, above, below, ahead, astern, four quarters, at small size.
- **Was:** a broad flat arrowhead with a citadel aft (10 Nov). **Is:** an upper hull, a long pale slab with a raked bow face, under a thin deck that overhangs it and runs on aft as a blade; below and either side, two keel hulls, each a deep wedge that rises to the bow and ends in a gun rail; black structure between with the main gun in it; drives in stepped blocks at the stern, two high and two low.
- **Reconstruction:** the widths in plan (the sheet's plan views are a few dozen pixels across), the number of gun houses, the drive count (the sheet shows stepped blocks; four drives is the count the class already had).

### A decision reversed

On 10 Nov the dreadnought and cruiser were given flat decks (an arrowhead and a fork) from the fleet cinematic's close shots of one ship (`ALLIANCE_HULLS_QA_2026-11-10.md`). The atlas binds these two classes to the games' models, and the cinematic's own distant ships are those models. The atlas's order of trust puts the games first, so the classes now follow them.

### Alliance carrier (`alliance.ts`)

The atlas has no verified carrier hull (its one sheet of carriers is a fan's concepts), so the carrier's plan stays the project's own of 11 Nov: two launch prongs either side of an open channel, flight strips, hangar mouths, an island. Left flat beside the new cruiser and dreadnought it was the odd one out, so it was given what marks the line: the shallow chevron section (outboard of the drives each half of the deck hangs lower toward its edge, the island standing upright on it) and the diagonal flashes on the flanks. Plan, length, drives and triangle budget are as they were. Sheet: `alliance_carrier-before-after.jpg`.

### Cerberus cruiser and dreadnought

- **References:** the legacy Cerberus folder's item 013 (a render of the games' Cerberus cruiser model from above the port bow) and 012; items 009, 010 and 011 for the dreadnought (fan work: a Cerberus conversion of the Alliance dreadnought).
- **What they show:** the Alliance hulls in white, black and orange, with dark strakes along the side hulls, fins at their after corners, and on the dreadnought a black deck and a black blade raked forward over the bow.
- **Were:** a wedge with twin booms, and a long box with rails. **Are:** the line cruiser and dreadnought built with those fittings, in the Cerberus palette.
- **Standing of the source:** the cruiser is the games' model. The Cerberus dreadnought has no model in the games (the atlas's catalogue says so); it is this project's AU ship, drawn as the fan sheets draw it.
- `compact_siege` and `compact_gunship` are restyled copies of the Alliance pair and take the new shapes.

## Geth cruiser (`src/rendering/ships/geth.ts`)

- **References:** the legacy Geth folder's items 014 (a render of the model from above the bow), 015 (a plan view) and 016 (a replica).
- **What they show:** the same ship as the dreadnought. In the games the dreadnought is this hull enlarged.
- **Was:** a ribbed tube with a hooded head between mandibles. **Is:** the carapace hull of 3 Dec at 520 m, drawn in fewer faces, with one pair of claws, in the pale plating of the other geth hulls. The two classes are told apart by size and by colour.
- **Reconstruction:** as for the dreadnought: underside aft of the claws, the drives.
- The frigate and fighter keep the hooded head: the atlas has no picture of either.

## Turian cruiser (`src/rendering/ships/turian.ts`)

- **References:** MEIMG-079 (the licensed replica, from above the port bow); the legacy Turians folder's item 041 is the same photograph. One picture.
- **Standing of the source:** a licensed collectible, so a supplementary likeness, and the only one.
- **Was:** a tapered box with a pincer bow, a diamond wing and a dorsal fin. **Is:** a long narrow beam whose forward half is two rails, one above the other, the lower the longer and hooked at its tip, the gun between them; dark bands along the flanks; aft, two great wings swept back and hanging low, flashed in red; a lesser raised pair above them; two canted fins; the drives in tubes.
- **Colour:** the fleet's own steel grey is kept, so the cruiser batches with the other turian hulls. Only the wing flash is new (`PALETTES.turian_cruiser`), in the replica's red. The replica's cream paint was not taken.
- **Reconstruction:** the underside, the stern, every width in plan, the third drive. The dreadnought and frigate were not changed: the atlas has no picture of either.

## Destiny Ascension (`src/rendering/ships/asari.ts`)

- **References:** the legacy Asari folder's item 008 (a fan's sheet: top, side, front, bottom) and 007. Lowest trust; the model was already built from this sheet's plan view.
- **Added:** the sheet's front and side views show four swept surfaces about the collar, not two. The upper and lower pair were added, at 0.62 of the lateral pair's span. From ahead the ship is now a cross.
- The asari cruiser and dreadnought were left: the atlas says their hulls are not established.

## Compared and left alone

Alliance frigate, asari cruiser and dreadnought, quarian cruiser, heavy cruiser and liveship (the cruiser's ring matches its one picture), turian dreadnought and frigate, salarian cruiser and dreadnought (no pictures), Prothean cruiser and dreadnought (the atlas's Prothean folder holds only Collector cruisers, a ship the game does not have).

## Measured and verified

All rendering here is software (SwiftShader) in a cloud container. **Nothing was seen on a graphics card.**

- `npx tsc --noEmit -p .` clean. Unit suite: 840 passed in 113 files (835 in 112 before). `tests/alliance-hulls.test.ts` now asserts the references' shapes for the four human hulls and the carrier's chevron; `tests/capital-hulls.test.ts` both geth capitals; `tests/turian-cruiser.test.ts` is new; `tests/destiny-ascension-silhouette.test.ts` the cross.
- Browser suite: 60 passed, on a build of this tree.
- Frame benchmark (`scripts/frame-benchmark.mjs`, High, bloom off, an Alliance line of dreadnoughts, cruisers and frigates against Reapers; two runs):

  | Ships | View update, ms | Render call, ms | Draw calls | Triangles |
  | --- | --- | --- | --- | --- |
  | 489 | 1.05, 0.85 | 0.89, 0.75 | 161 | 0.71 M |
  | 2,129 | 1.90, 1.92 | 1.13, 1.00 | 215 | 2.85 M (2.51 M before) |

  The day before, at 2,129 ships: 2.01 to 2.31 ms, 1.11 to 1.34 ms, 215 draw calls. The main-thread cost is the same; the scene holds 13.5 % more triangles, which a graphics card pays for and this benchmark cannot measure. At a distance a hull is drawn without its ports and flashes: the cruiser is then 1,060 triangles (420 before) and the dreadnought 1,028 (556).

## Limits

- The human hulls' undersides were plain dark structure; on 5 Dec they were given armour plates, lights and a bay (`ALL_MODELS_2026-12-05.md`).
- The turian cruiser rests on one photograph of a replica.
- The Alliance carrier's plan is still the project's own invention; only its section and flashes were brought into line.
- Alliance fleets carry more triangles than before. If a graphics card shows a cost at thousands of ships, the ports are the first thing to thin.
