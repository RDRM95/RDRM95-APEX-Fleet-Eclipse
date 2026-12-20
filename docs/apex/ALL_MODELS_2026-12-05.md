# Every hull in its template's likeness — 5 Dec 2026

**The owner's request, in their words:** "continue work and upgrade all models, the likeness should be like the template one but scaled up, love the detail on, upgrade au ships as required, upgrade models and other tasks we discussed".

**How it was read.** Each navy now has a template: a hull built from the owner's reference pictures in the two earlier passes (`REFERENCE_ATLAS_2026-12-03.md`, `REFERENCE_ATLAS_2026-12-04.md`). Every other hull of that navy, the AU ships above all, should be that design at its own size, with more detail as it grows, and told apart by its fittings. That is what was done. Nothing in the simulation was changed; no reference picture is in the repository; every picture under `docs/apex/qa/all-models-20261205/` is the game's own render.

## What makes a scaled-up hull read as bigger

A model is laid out in shares of its length, so scaling it is free; scaled alone, a 5 km ship is a 900 m ship seen closer. Two things tell size:

- **Grain** (`builder` in `humanLine.ts`, `TurianFit.grain`): the smallest things drawn (ports, gun houses, casemates) are kept near their true size, so a larger hull has more of them and each is a smaller share of it. The Omaha carries twice the dreadnought's ports at half the size.
- **Plating** (3 Dec): plates are a fixed 25 m by 12 m on every hull, so a frigate is a few plates long and the Titan two hundred.

## The human line, scaled up (`src/rendering/ships/humanLine.ts`)

`buildLineDreadnought(L, livery, fit)` now takes the fittings that tell one ship from another. The template is the Alliance dreadnought (the references' Kilimanjaro: an upper hull over two keel hulls, gun rails ahead of the bow).

| Ship | Length | Was | Is: the template plus |
| --- | --- | --- | --- |
| SSV Omaha | 1,800 m | a three-rail box, 1,952 triangles | broader, deeper keels; an armour belt; a citadel; six casemates a side (the nuclear batteries); the HADES gun's barrel bare forward of a cradle of frames, its muzzle collared in blue; six drives. 5,856 triangles |
| Aegis command dreadnought | 1,650 m | the same box with a bridge spine, 1,844 | a flagship's bridge well forward with a raised command spine running aft; bracing rails along the upper hull's shoulders; sensor arrays on the deck's after blade; six drives. 5,484 |
| SSV Normandy Valkyrie | 2,020 m | the same box with outboard rails, 1,812 | leaner keels that end in heavy lance rails with lit tips; the NOVA emitter, a flared throat ringed in light, between and below them; a citadel; fins at the keels' after corners. 6,016 |
| Titan hyper-dreadnought | 5,200 m | two box hulls either side of a barrel, 4,816 | narrower keels; the structure between them cut back to nine yokes so that the KRONOS Lance shows from stern to bow; four turrets on the upper hull's back; twelve casemates a side; ten drives. 6,996 |
| SSV Omaha, Black Fleet | 1,800 m | a dark wedge of boxes, 2,188 | the Omaha in Cerberus's dark plating, with the strakes, fins and raked bow blade Cerberus adds. 6,096 |

Each keeps its length and its muzzle on the gun's line; drive counts are as they were (the Titan ten, the others six).

**The undersides** of the cruiser and dreadnought (and so of every ship above) were bare dark structure, which the 4 Dec note listed as a limit. They now carry plates of pale armour parted by dark gaps, ventral lights and a lit bay (`alliance_dreadnought-underside.jpg`, `alliance_cruiser-underside.jpg`).

## The turian line (`turian.ts`)

The template is the cruiser (one picture, a licensed replica). `turianLine(L, fit)` builds the others from it:

- **Dreadnought, 950 m** (was a tapered box with a pincer bow, 1,696 triangles): the cruiser's design thickened, with a second pair of lesser wings, a dorsal fin on the centre line, a deeper keel fin, four casemates a side and three drives. 2,168.
- **Imperator hyper-dreadnought, 4,400 m** (was a box with wings, 3,336): the same at eight times the length. Its two bow rails are siege rails, heavier and collared in red; a dorsal fin seven hundred metres high and a keel fin to match; two turrets ahead of the fin; ten casemates a side; five drives. 3,768.
- **Frigate**: its own blade of 11 Nov is kept; its wing stripe is now the line's red flash.

All four share one hull material and one red accent, so a turian fleet still batches.

## The asari line (`asari.ts`)

The only picture is a fan's comparison sheet, which draws these ships from the side as a smooth lens of a hull with tall swept blades above and below: the Destiny Ascension's family. `asariLine` builds a lens hull carrying **the Destiny Ascension's own swept surface** at smaller scale, with its leading-edge spar, a dark inlay and lights.

- **Cruiser, 500 m** (was a lathe-turned spindle with three fins, 756 triangles): a deep blade hanging below, a low crest above, two short swept wings. 2,448.
- **Dreadnought, 900 m** (was a larger spindle with four fins, 1,408): a fuller hull with a collar, a tall blade above, a deep one below and broad wings; a cross from ahead. 3,296.

Plan views are reconstruction: the sheet has none.

## The geth line (`geth.ts`)

The frigate was the last geth warship not in the references' carapace design. It is now that design at its smallest and in the fewest faces: one humped shell with two dark laps where the larger ships' shells overlap, the gun pod slung below the bow, two wells in a flat tail, two drives (644 → 980 triangles). The hooded head and mandibles are gone from the navy; the fighter is unchanged.

## Quarian cruiser (`quarian.ts`)

One picture (a fan render from the port quarter). It had the ring but a box for a hull. It now has what the picture shows besides the ring: a long after hull banded with lit galleries, a blocky forward hull drawn to a wedge bow with antennae, booms carried above and below the hull through the ring, arms from the hull's flanks to the ring's sides, and bolted-on modules that differ side to side (1,636 → 2,000 triangles). The heavy cruiser and liveship were left.

## Other tasks carried over

- **Damage shaders are warmed for reinforcements.** The 3 Dec note listed this as not covered: a class that first arrived as a reinforcement compiled its damage shader at its first loss. The battle's orders name every fleet, so their classes are now warmed at the start with the rest (`warmDamageShaders` in `battleView.ts`). Checked in the renderer: a battle with two classes on the field and a third due at 40 s warms three.

## Left as they are, and why

- **Salarian** dreadnought, cruiser, frigate: no picture exists, and they are already a coherent design of the project's own.
- **Quarian** heavy cruiser and liveship: rebuilt or authored earlier around what the fleet is (converted freighters, domes); no picture of either.
- **Alliance and Cerberus frigates, the Normandys, every fighter, the Oculus**: already built to their references or to the fighter kit.
- **Crossover and AU-world hulls** (Imperium, Chaos, Skynet, Prothean, past-cycle, player-civilisation): stand-ins by design, with no template in the owner's pictures. The Compact pair are restyled copies of the Alliance cruiser and dreadnought and took their new shapes on 4 Dec.

## Measured and verified

All rendering here is software (SwiftShader) in a cloud container. **Nothing was seen on a graphics card.**

- `npx tsc --noEmit -p .` clean. Unit suite: 851 passed in 114 files (840 in 113 before). New or rewritten: the AU ships in `tests/alliance-hulls.test.ts`, the turian line in `tests/turian-cruiser.test.ts`, `tests/asari-line.test.ts`, the geth frigate in `tests/frigate-hulls.test.ts`.
- Browser suite: 60 passed, on a build of this tree.
- Frame benchmark (`scripts/frame-benchmark.mjs`, High, bloom off, an Alliance line against Reapers; two runs): at 2,129 ships the view update took 2.08 and 1.71 ms and the render call 1.26 and 1.01 ms, in 215 draw calls and 2.89 M triangles (2.85 M the day before, for the underside plates). At 489 ships: 1.25 and 1.07 ms, 1.10 ms, 161 draw calls. Unchanged within the spread.
- Sheets, before above and now below (side, above, ahead, quarter): one `-before-after.jpg` for each of the twelve hulls. In battles being fought: `in-battle-au-fleet.jpg` (the Omaha beside a line dreadnought; the Titan), `in-battle-turian-asari-quarian.jpg`.

## Limits

- The AU ships share the template's plan by design. Seen alone at a distance, the Omaha, Aegis and Valkyrie are told apart by tower, gun and rails, not by outline.
- The Titan is 0.27 of its length wide where the old model was 0.23: it is the template's proportions, a little narrowed.
- The asari hulls rest on a fan's side views; their plan is this project's.
- A capital ship of the human line costs 5,500 to 7,000 triangles close up. There are one to four in a fleet.
