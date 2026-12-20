# Cerberus's navy fleshed out — 18 Dec 2026

The owner: "your task is to flesh out Alliance and Cerberus Ships, weapons variety, capabiltiy, guns and orbital placements".

**Before.** Cerberus had a fighter, a frigate, a cruiser and three alternate-universe ships (a dreadnought, the Black Fleet Omaha, the Phantom raider). It had fighters and no ship that carried them, nothing in orbit, and the Alliance's guns under other names.

**Now.** Five more classes and six more weapons, and a way of fighting that is Cerberus's own: few ships, each dear, that take an enemy apart in order. Overload torpedoes bring barriers down; a Thanix cannon and the squadron's guns work on what is left; light fast turrets deal with what gets close; and round a station there are guns and torpedo batteries that do not move.

Files: `src/data/cerberusExpansion.ts`, `src/rendering/ships/cerberusExpansion.ts`, `tests/cerberus-expansion.test.ts`. Pictures: `docs/apex/qa/cerberus-20261218/` (the game's own renders).

## Canon standing

Everything added is the simulator's own: marked `AU_MODIFIED`, named "(AU)", and left out by strict lore (tested). What canon does establish, and where it was read:

- From the owner's reference atlas: its six Cerberus entries are ME-019 (the cruiser), ME-020 (the cruiser Elbrus), ME-021 (a dreadnought "role" with no established hull), ME-022 (the fighter) and ME-023, ME-024 (liveries). It has no carrier, no electronic-warfare ship, no second cruiser and no emplacement. The Thanix cannon is its SYS-003 and the disruptor torpedo its SYS-007.
- **From recollection; not checked against a source** (the wiki cannot be reached from the build machine): that Cronos Station had defences the Alliance fleet had to fight through; that the Normandy SR-2 was built by Cerberus and fitted with a Thanix cannon after she was launched; that Cerberus's troops are called Nemesis, Atlas, Centurion, Guardian and Combat Engineer, from which the classes take their names as the Phantom raider already does. The catalogue entries that rest on this say so.

**The hull shapes are original.** None is modelled from a picture, in the atlas or elsewhere, and none is a copy of a ship from the games: there is nothing in the atlas to model them from, and each was drawn for this project. They wear the livery the game's Cerberus hulls already wear (white plating, black structure, orange lights).

## Weapons

| Weapon | What it is | Figures, and what they were set against |
| --- | --- | --- |
| **Cerberus heavy Thanix cannon** `cerberus_thanix` | A Thanix cannon at cruiser size. | 936 points a burst (the frigate's: 672), every 7 s (6), reach 52 km (26). A barrier stops under half of it. Runs cool (16 heat). |
| **Overload torpedo** `cerberus_overload_torpedo` | Brings a barrier down; barely marks a hull. Signature `overload`. | Takes 900 points off a barrier that is up and nothing off the hull. On a bare cruiser: about 20 points (a disruptor torpedo: about 245). Fired four together, every 18 s, four salvoes. Reach 40 km. |
| **Sentry turret battery** `cerberus_turret_battery` | Light turrets against fighters. | 16 points, clips of eight, reach 9 km (a GARDIAN laser: 6). Slugs: a fighter's barrier stops the first of them. |
| **Rapid light battery** `cerberus_rapid_battery` | Fast-training light guns against frigates and bare hulls. | 46 points every 0.7 s, all round, reach 32 km. Does 35 to a frigate, 10 to a cruiser, 7 to a dreadnought. |
| **Guardian siege accelerator** `cerberus_platform_gun` | A defence platform's gun. | 820 points every 6 s at 78 km (a dreadnought's: 1,000 every 4 s at 74 km). |
| **Heavy station torpedo** `cerberus_station_torpedo` | A torpedo too large for a ship's tubes. | 620 points (a disruptor torpedo: 260), reach 42 km (18), three to a cell. Three GARDIAN hits stop one. |

Two things about the simulator shaped these, and are worth knowing:

- **A gun marked for small craft fires at fighters and at nothing else.** It does not shoot at torpedoes (only GARDIAN lasers do) or at ships. So "turrets good against small ships and fighters" had to be two weapons: the sentry turret for fighters, the rapid battery for frigates.
- **A ship's heat is one pool, the same size for a frigate and a dreadnought.** A ship over its limit fires nothing that makes heat, its point defence included. More guns do not make a ship stronger past a point: they make it hotter. The Cerberus weapons are cool for what they do, and the ships carry few mounts.

## Classes

| Class | Role | Length | Points | What it is |
| --- | --- | --- | --- | --- |
| **Nemesis** electronic-warfare frigate `cerberus_nemesis` | frigate | 230 m | 58 | Four overload tubes and one frigate gun. Hard to hit (signature 0.2, countermeasures 0.55), sees furthest of any Cerberus ship. |
| **Atlas** heavy cruiser `cerberus_atlas` | cruiser | 680 m | 200 | A cruiser's spinal gun over a Thanix cannon, four rapid turrets, armoured shoulders. Slower than the cruiser. |
| **Centurion** strike carrier `cerberus_carrier` | carrier | 640 m | 190 | Sixteen Cerberus fighters from two hangar pods under its flanks. Six sentry turrets, two rapid turrets, six GARDIAN lasers. No gun that troubles a cruiser. |
| **Guardian** defence platform `cerberus_defence_platform` | cruiser | 320 m | 135 | One siege accelerator in an armoured cradle. Does not move; turns to bear at 5 degrees a second. |
| **Engineer** sentry battery `cerberus_sentry_battery` | frigate | 210 m | 75 | Four heavy torpedo cells, two overload tubes, two sentry turrets and two rapid turrets on an open frame. Does not move. |

An emplacement has no role of its own in the simulator. The platform is ranked with the cruisers and the battery with the frigates, which a formation puts ahead of its cruisers: so the batteries stand in front of the guns.

The carrier's fighters leave by the simulator's ordinary bays (a point low on either flank, a little ahead of amidships). The hull was drawn so that its hangar mouths are there. If the lead would rather they left from somewhere else, a line in `src/simulation/carrierBays.ts` does it.

## What was measured

Headless battles under canon rules (`canon_me3`), 90 km apart, line abreast, seeds 1 to 4. "Points" are catalogue point values.

**Nemesis.**
- 4 Cerberus cruisers and 3 Nemesis (518 points) against 6 Alliance cruisers (480): won 4 of 4 in 101 to 137 s, losing 144 to 374 points. Six Cerberus cruisers (516) do the same job: 4 of 4, losing 172 to 344.
- The same squadron against 2 Alliance dreadnoughts (640): won 4 of 4, losing 58 to 346 points. Six cruisers: 4 of 4, losing 86 to 344.
- 8 Nemesis alone against 6 cruisers: won 1 of 4. 4 Nemesis against 10 Alliance frigates: lost all 4.
- Four Nemesis against two dreadnoughts for 90 s (seed 2): 56 torpedoes fired, 36 struck, 7,200 points of barrier taken and 252 of hull.

**Atlas.**
- 2 Atlas (400) against 4 Alliance cruisers (320): won 4 of 4, losing neither. Against 5 (400): won 3 of 4, losing one each time.
- 3 Atlas (600) against 2 dreadnoughts (640): lost 4 of 4, destroying one dreadnought each time. (7 Cerberus cruisers, 602 points, win that fight.)
- 1 Atlas against 8 Alliance frigates: lost in 46 to 80 s, destroying 2 to 5. It needs an escort.
- 2 Atlas and 4 frigates (496) against 4 Alliance cruisers and 6 frigates (440): won 4 of 4, both Atlas alive.

**Centurion.**
- 1 Centurion and 2 cruisers (362) against an Alliance carrier and a cruiser (380): won 4 of 4. Against 5 Alliance cruisers (400): lost 4 of 4, destroying 1 or 2 (an Alliance carrier and 2 cruisers lose to 5 Cerberus cruisers the same way).
- 3 Centurion (570) against 2 Alliance carriers (600): won 1 of 4.

**Guardian platform.**
- 4 platforms (540) against 5 Alliance cruisers (400): won 4 of 4. Against 6 (480): 2 of 4, with one platform or one cruiser left.
- Against a dreadnought and a cruiser (400): won 4 of 4 in about a minute. Against a dreadnought, 2 cruisers and 4 frigates (560): won 4 of 4, with 1 or 2 platforms left.
- Against 20 frigates (400): won 3 of 4.

**Engineer battery.**
- 6 batteries (450) against 4 Alliance cruisers (320): won 4 of 4. Against 6 (480): won 1 of 4.
- Against 15 frigates (300): won 4 of 4 in a minute. Against 22 (440): lost 4 of 4.
- Against a dreadnought and 2 cruisers (480): lost 4 of 4; the dreadnought out-ranges them. Against an Alliance carrier and 2 cruisers (460): won 4 of 4, losing none.

**Platforms and batteries together.** 3 of each (630) against 6 cruisers (480): won 4 of 4. Against a dreadnought, 3 cruisers and 6 frigates (680): won 3 of 4. Fixed defences are worth more together than apart.

No battle produced a number that was not finite. The whole run is 34 match-ups of four seeds each, and the chapter's three below.

## What was changed because of a measurement

1. **The overload torpedo did not work as first built.** One tube firing every ten seconds, reach 22 km: in a battle of 4 cruisers and 3 Nemesis against 6 cruisers, 52 were fired, 43 were shot down and the rest took no barrier at all, because they arrived at ships whose barriers the guns had already brought down. It was given a frigate gun's reach, twice the speed, a casing that takes four laser hits, and its tubes now fire together.
2. **It did too much to hulls.** At 150 points a strike the torpedoes did 1,600 to 2,900 points of hull damage in a battle, more than a cruiser's hull. It now strikes for 60 and takes fifteen times that off a barrier.
3. **The Atlas never fired its Thanix cannon.** A cruiser holds about 46 km from its target and the cannon reached 34. It now reaches 52.
4. **The Atlas cooked itself.** In a close action (2 Atlas and 4 frigates against 4 cruisers and 6 frigates) with three broadside casemates a side, its point defence fired 11 to 20 times in a battle while 16 to 23 torpedoes hit it. With two casemates a side and cooler weapons it won 2 of 4, and in the two it lost it was too hot to fire anything for 45 and 48 % of the time. With no casemates and four rapid turrets it is too hot for 17 to 31 % of the same action and wins it 4 times in 4.
5. **The battery could be left with nothing to fire.** With torpedoes and anti-fighter turrets only, a battle of batteries against frigates ran to the time limit with neither side able to hurt the other. Two of its four turrets are now rapid batteries.

## What is unverified, or not as good as it should be

- **The overload torpedo is worth much more against capital ships than against cruisers.** Against a line of cruisers the squadron's guns have usually taken the barriers of their target down before the first salvo lands, and the fleet's fire control sends the Nemesis after that same target: in a battle of 2 Nemesis and 2 cruisers against 2 cruisers the torpedoes took 0 and 900 points of barrier. Against dreadnoughts they take thousands. A rule in the fire control that sent an overload weapon after a target whose barriers are up would mend this; it is not in this package's files.
- **Point values are set from these battles and nothing else.** Fixed defences are hard to price: they cannot choose where to fight, which a headless battle in open space does not charge them for.
- **A lone expensive ship loses to numbers** in this simulator: an Atlas to eight frigates, three to two dreadnoughts. That is the simulator's rule for every navy, not a fault of the class, but it sits badly with "small numbers of expensive ships".
- **Nothing here was seen on a real graphics card or heard.** The pictures are from software rendering; the sound of the new weapons was not listened to. The `overload` signature's look and sound are another package's.
- Under rules that take Thanix cannon away (`thanixAvailability: 'none'`) the Atlas's cannon becomes an Alliance cruiser gun, as every Thanix cannon does. Not measured.
- The bridge and cockpit views of the new classes were not looked at.

## Suggested chapter: the assault on Cronos Station's outer defences

The Alliance comes for Cerberus's headquarters and must break the defences before it can land. The player commands the Alliance.

- **Alliance:** 3 dreadnoughts, 10 cruisers, 16 frigates, 1 carrier (2,380 points).
- **Cerberus, the outer defences (one fleet, in front):** 4 Guardian platforms, 6 Engineer batteries (990 points).
- **Cerberus, the station squadron (a second fleet, beside and a little behind):** 1 Centurion, 2 Atlas, 3 cruisers, 2 Nemesis, 4 frigates (1,060 points).

Measured with the custom-battle builder, 110 km apart, canon rules, seeds 1 to 4:

| Alliance fleet | Points | Alliance won | When | Alliance losses |
| --- | --- | --- | --- | --- |
| 3 dreadnoughts, 10 cruisers, 16 frigates, 1 carrier | 2,380 | 4 of 4 | 167 to 178 s | 960 to 1,340 points: two or three dreadnoughts, nearly every frigate, up to two cruisers |
| 3 dreadnoughts, 8 cruisers, 12 frigates, 1 carrier | 2,140 | 3 of 4 | 235 to 325 s | about 1,500 points in each win |
| 2 dreadnoughts, 8 cruisers, 12 frigates, 1 carrier | 1,820 | 0 of 4 | 195 to 239 s | all of it; 3 or 4 platforms left standing |

The first is a victory that costs half the fleet; the second is a close thing; the third is a defeat. The emplacements must be in a fleet of their own: a fleet's line advances at the pace of its slowest ship, and a platform's pace is nothing, so ships put in a fleet with platforms stay beside them.

The ships are alternate-universe, so the chapter cannot run under strict lore.
