# The Alliance fleshed out (18 Dec 2026)

Owner's request: "flesh out Alliance and Cerberus Ships, weapons variety, capabiltiy, guns and orbital placements".
This is the Alliance half: six weapons and seven classes.

Before it, every Alliance warship was a spinal gun, broadside guns and GARDIAN lasers, with disruptor torpedoes on
frigates. Nothing stood in orbit, no craft was built to kill fighters, no ship's guns bore all round, and the only
carrier was the size of a dreadnought.

- Data: `src/data/allianceExpansion.ts`
- Models: `src/rendering/ships/allianceExpansion.ts`
- Tests: `tests/alliance-expansion.test.ts` (21 tests)
- Pictures (the game's own renders, software rendering): `docs/apex/qa/alliance-20261218/`

Every figure is a simulation estimate in the catalogue's compressed battlespace. Nothing here was seen on a real
graphics card or heard.

## What canon gives, and what is the simulator's own

The owner's reference atlas was read for its catalogue and written guidance. None of its pictures was used: none of
these seven has a canon shape, so every hull is the simulator's own, drawn from no picture.

| | Canon standing | Strict lore |
|---|---|---|
| Javelin torpedo rack | Canon weapon (atlas SYS-008). Tubes to a rack, ripple, damage and timing are the simulator's. | (a weapon) |
| Alliance interceptor | Canon role (atlas ME-013: "canon role; separate design unresolved"). The hull is an adaptation. | admitted |
| Torpedo frigate | Inferred: a canon weapon on a canon type of ship. The hull is the simulator's own. | admitted |
| Twin turret, strike cruiser | Invented (AU). Canon describes spinal guns and broadsides, not a turret of this size. | excluded |
| Escort carrier | Invented (AU). Humanity's carriers are canon; a cruiser-sized one is not. | excluded |
| Orbital defence gun, defence platform | Invented (AU). | excluded |
| Emplacement torpedo, torpedo platform | The warhead is canon; the emplacement is invented (AU). | excluded |
| Station GARDIAN, orbital defence station | GARDIAN is canon; the station is invented (AU). | excluded |

Written from recollection and not checked against a source (each says so in its provenance note, so that the
owner's research can correct it):

- that the codex says interceptors have "no ability to damage starships";
- that Javelins were fitted to "a handful of Alliance warships";
- that canon describes no trainable turret of this size on an Alliance ship;
- that canon speaks of orbital defences and stations (Arcturus) without describing an Alliance gun platform. If
  the owner's research finds one described, the platforms could move from AU to "inferred" and into strict lore.

## The weapons

| Weapon | What it is | Figures (damage, seconds, range km) |
|---|---|---|
| `javelin_rack` | A rack of twelve disposable tubes. Ripples six, rests 24 s, ripples six, and is empty. The fleet's disruptor torpedo, a little heavier a strike because a ripple arrives together. Signature `javelin`. | 300 a torpedo, 0.4 between tubes, 18 |
| `alliance_dorsal_turret` | Twin mass accelerators that train through 300 degrees. Between the broadside gun (140, 32 km, 120 degrees) and the cruiser's spinal gun (320, 60 km, 15 degrees). | 190, 2.8, 46 |
| `alliance_interceptor_gun` | Guns for small craft. 80 a second from a pair against the fighter cannon's 48, truer and longer-reaching. Armour stops all it can of each round: 1.2 of 8 reaches a frigate's hull. | 8, 0.2, 6.5 |
| `alliance_platform_cannon` | The dreadnought's round, rate and reach from an emplacement: steadier (accuracy 0.76 to 0.72) and a 20 degree arc to the dreadnought's 12. Still a spinal battery to salvo orders and the opening volley. | 1000, 4, 74 |
| `alliance_station_gardian` | A station's GARDIAN: more reach (8.5 to 6) and a longer burst (14 to 10). | 16, 0.3, 8.5 |
| `alliance_platform_torpedo` | The fleet's warhead on a larger torpedo from a fixed tube: twice the reach, a casing that takes three GARDIAN hits where a ship's torpedo takes one, sixteen rounds a tube. | 260, 7, 38 |

## The classes

| Class | Role | Length | Hull / armour / barriers | Points | What it brings |
|---|---|---|---|---|---|
| `alliance_interceptor` | fighter | 15 m | 24 / 1 / 28 | 3 | Kills fighters; carries nothing that hurts a ship. Faster (4.5 to 3.9) and handier (120 to 95 degrees a second) than the Trident. |
| `alliance_frigate_javelin` | frigate | 175 m | 500 / 12 / 430 | 24 | Two racks: 24 torpedoes in four ripples of six. Small to a gunner (signature 0.30, ECM 0.30). One light gun when the racks are empty. |
| `alliance_strike_cruiser` | cruiser | 560 m | 2,900 / 50 / 1,800 | 120 | Three twin turrets (fore, aft, keel), four racks, the cruiser's spinal gun, no broadsides. Fights on either beam and astern. |
| `alliance_escort_carrier` | carrier | 540 m | 2,500 / 40 / 1,700 | 95 | Ten interceptors on a cruiser's hull. A broadside gun a side and GARDIAN. |
| `alliance_defence_platform` | dreadnought | 420 m | 5,200 / 150 / 3,200 | 220 | One orbital defence gun, six GARDIAN. Does not move; turns at 7 degrees a second; sensors 140. |
| `alliance_torpedo_platform` | cruiser | 300 m | 2,600 / 90 / 1,500 | 100 | Eight racks (96 Javelins), four emplacement tubes. Does not move. Nothing reaches past 38 km. |
| `alliance_orbital_station` | carrier | 1,100 m | 22,000 / 140 / 11,000 | 800 | Six twin turrets that leave no bearing uncovered, two orbital defence guns, four tubes, sixteen station GARDIAN, 24 interceptors. Does not move. |

The simulator has no role for an emplacement. The gun platform is a `dreadnought` (its gun answers the player's
salvo orders and joins the opening volley), the torpedo platform a `cruiser`, the station a `carrier`. Formations
place them by those roles, and they stay where they are placed.

## The models

All are the simulator's own shapes, in the navy's colours and manner as the project already draws it (pale slab
armour over dark structure, a spinal gun run out ahead of the bow, blue flashes, blue drives).

Every turret, rack, tube cluster, gun house and GARDIAN blister is drawn at its hardpoint's offset: the model reads
the offsets from the class's data. A test moves each hardpoint in turn and checks that the mount goes with it
(50 mounts on six hulls).

- **Interceptor**: from the fighter kit. A plain delta, one drive, two long guns ahead of the nose. The Trident's
  wing is cranked with booms and it has two drives.
- **Torpedo frigate**: a lean hull with a keel gun, and two short hanging wings that carry a twelve-tube rack each
  at their ends. A rack is drawn with twelve tubes because it carries twelve torpedoes (tested).
- **Strike cruiser**: three layers (pale belt, dark waist, pale deck), a ram bow with the gun's rails ahead of it,
  a stepped citadel, a turret on the fore deck, one on the quarterdeck trained aft, one under the keel, and a
  sponson on each flank with two racks one above the other. Three drives.
- **Escort carrier**: a flat hangar hull whose forward face is two launch mouths, a prow between them and a boom
  outboard of each: three prongs forward, where the fleet carrier is two prongs and a channel. Recovery strips on
  the roof, a bridge tower.
- **Defence platform**: the gun the whole length, through an eight-sided mantlet of armour; a body with four
  capacitor drums; four arms to pods with thrusters, blisters and radiators; a reactor with radiator fins.
- **Torpedo platform**: a spine of four long tubes and a magazine, and two girders swept back like an arrowhead,
  four racks on each, every rack further aft and further out than the last so that none fires over another.
- **Orbital station**: a drum of a core with a command tower above and a reactor keel below; four arms carrying a
  flat ring; a gun bastion fore and aft; turrets on the bastions and the ring. The fore arm houses the two guns.

The two carriers' hangar mouths are where the simulation launches their craft from. `carrierBays.ts` gives any
carrier without its own entry a bay low on either flank, a little forward of amidships; both models have their
mouths there (tested), so that file was not changed.

Each hull was looked at from six sides (the sheets in the QA folder) and three were changed for what was seen:

- the escort carrier was a box with a needle for a prow; it was rebuilt with a deep prow, outer booms, a keel and
  recovery strips;
- the strike cruiser's turrets were too small to read and were made a fifth larger;
- seen from above, the station's two tower blisters and its mast made a face; the mast was replaced by a sensor
  head between the blisters.

Not done: no hull was looked at from inside (the cockpit camera), and none was seen breaking up.

## What was measured

Headless battles under crossover rules, `line_abreast` both sides, seeds as stated. "Points" are catalogue point
values. Figures are from the final catalogue unless a line says otherwise.

**Torpedo frigates** (seeds 1, 2)

- 5 torpedo frigates (120 points) v 6 Hierarchy frigates (120): won both, 2 and 4 of 5 left, in 150 s and 43 s.
  Of 108 Javelins fired, 9 and 15 struck: GARDIAN stops most.
- 11 torpedo frigates (264) v 1 Reaper destroyer (260): won both in 17 to 18 s with 9 and 10 left; 18 of 120 to
  132 Javelins struck. 13 ordinary frigates (260) did the same in 26 to 36 s with 9 and 13 left.

**Strike cruiser** (seeds 1, 2)

- 2 strike cruisers (240) v 2 Hierarchy cruisers (168): won both for no loss in about 45 s. 2 cruisers of the
  line (160) lost both.
- 2 strike cruisers (240) v 3 Hierarchy cruisers (252): lost both. 3 cruisers of the line (240) also lost both.
  (This pair was measured with 2,700 hull and 1,700 barriers, before they were raised to 2,900 and 1,800; the
  tests re-run it at the final figures and it still loses.)
- Its Javelins fired only when something closed: 4 in the cruiser duels, 16 to 18 against a Cerberus group with
  frigates. See "What is unfinished".

**Interceptors** (seeds 1, 2, 3)

- 12 interceptors v 12 Hierarchy fighters, a frigate behind each: all 12 fighters shot down for 3, 4 and 3
  interceptors. 12 Tridents in their place lost 9 and 10 for 11 and 12 (seeds 1, 2).

**Emplacements** (seeds 1, 2, 3 unless stated)

- 3 defence platforms (660) v 2 Hierarchy dreadnoughts (660): won all three with 2 of 3 left, in 120 to 141 s.
  2 Alliance dreadnoughts (640) against the same won two of three with 1 left. In a head-on duel immobility costs
  a platform nothing, which is why it is costed above its share of a dreadnought's hull.
- 1 torpedo platform (100) v 5 Hierarchy frigates (100), seeds 1, 2: lost one with 2 frigates left, won one.
- 1 torpedo platform v 1 Hierarchy cruiser, seeds 1, 2: destroyed in about 133 s without firing (timed when its
  tubes reached 26 km; at 38 km it still never fires, which the tests check). The cruiser stands
  off at 45 km and the platform reaches 38. This is the type's weakness and is pinned by a test.
- 3 torpedo platforms (300) v 1 Reaper destroyer (260), seeds 1, 2: won both for no loss in 43 s; 22 of about 44
  emplacement torpedoes struck.
- The station (800) v 2 Hierarchy dreadnoughts (660): won all three for no loss in 126 to 173 s.
- The station v 1 Reaper capital ship (2,600), seed 1: destroyed in about 123 s (measured before the second gun
  and the extra hull; the tests re-run it at the final figures and it is still destroyed).

Two things were changed because of what was measured:

- With a ship torpedo's casing the torpedo platform's four tubes landed none of 36 torpedoes on five frigates. The
  emplacement torpedo was given a casing that takes three GARDIAN hits, and 38 km of reach in place of 26.
- With turrets alone the station was destroyed by two dreadnoughts standing off at 62 km without firing a round.
  It was given two orbital defence guns and more hull.

## A suggested chapter: the orbital line

For the lead to add; not added here. Earth orbit, the Alliance holding against a Reaper harvest group.

- **Alliance, the line** (one fleet): 1 `alliance_orbital_station`, 4 `alliance_defence_platform`,
  3 `alliance_torpedo_platform`.
- **Alliance, the squadron** (a second fleet on the same side): 2 `alliance_dreadnought`,
  2 `alliance_strike_cruiser`, 4 `alliance_cruiser`, 1 `alliance_escort_carrier`, 6 `alliance_frigate_javelin`,
  6 `alliance_frigate`.
- **Reapers**: 2 `reaper_capital`, 5 `reaper_destroyer`, six Oculus to each capital ship.
- Starting distance 140 km. The classes are AU, so the chapter needs a rule set that is not strict lore.

Measured over seeds 1 to 4 (3,539 points against 6,500):

| | Seed 1 | Seed 2 | Seed 3 | Seed 4 |
|---|---|---|---|---|
| Line and squadron | lost at 399 s, 1 capital ship left | won at 301 s: station, 4 platforms, 3 torpedo platforms, 1 dreadnought left | won at 332 s: 4 platforms, 2 torpedo platforms left | won at 303 s: station, 4 platforms, 1 torpedo platform left |
| With a second wave of 4 destroyers at 120 s | lost at 244 s | won at 335 s: 4 platforms, 2 torpedo platforms left | lost at 333 s | won at 627 s: 1 platform, 1 torpedo platform left |
| Squadron alone | lost at 155 s; no Reaper destroyed | lost at 224 s; 1 destroyer destroyed | lost at 278 s; 4 destroyers destroyed | lost at 191 s; none destroyed |
| Line alone | lost at 200 s; all 5 destroyers destroyed | lost at 183 s; 4 destroyers destroyed | lost at 194 s; 4 destroyers | lost at 195 s; 4 destroyers |

Neither half holds alone; together they win three of four, and with the second wave two of four, which is the
version to use if the result should be in doubt. In every win the squadron is all but wiped out and the
emplacements are what is left. Against 3 capital ships and 7 destroyers (the canon Battle of Earth's first group,
here without Oculus) the same Alliance force lost all four seeds, with 1 to 4 destroyers left to the Reapers
beside all three capitals.

Placing the line and the squadron in one fleet also works (won four of four without Oculus), but a fleet whose
core cannot move does not advance, so the squadron holds beside the platforms until the enemy is in reach.
Reapers launch no Oculus in a custom battle unless the fleet is given them; without them the interceptors have
nothing to do.

## One change outside this package's files

`src/simulation/ai.ts`, in `chooseTarget`: a fighter that carries guns for small craft and nothing else takes no
warship as its target. Without it a wing of interceptors that had shot down the enemy's small craft went on to
strafe the Reapers and was shot down to the last craft (0 of 20 left, two seeds). With it they keep their place in
their fleet when there is nothing small to fight (20, 20 and 19 of 20 left, three seeds). The rule asks for every
weapon to be an anti-small mass accelerator, which is true of the interceptor alone: every strike fighter has a
torpedo and an Oculus's weapon is a beam, so no existing battle changes (the full unit suite passes).

## What is unfinished or unverified

- **The strike cruiser's Javelins seldom fire.** The battle AI closes to torpedo range only for frigates and
  fighters; a cruiser stands off at its spinal gun's range (about 45 km) and its racks reach 18. They fire at what
  closes with it and under the player's own helm. Making a class close for its torpedoes would be a change to
  `shipEngagementRange` in `ai.ts`, which was left alone.
- **Reapers out-range the torpedo platform's racks.** A Reaper destroyer holds at about 23 km and a capital ship at
  about 37: the tubes (38 km) reach both, the racks (18 km) seldom do. The platform's racks are for conventional
  enemies that must close.
- **Ship names.** Emplacements are named by the Alliance's ordinary rule for their role (a platform gets a
  dreadnought's name). That is in `shipNames.ts`, not changed here.
- **Sound and effects.** The Javelin has the signature `javelin` for the view and the sound engine to use; whether
  they yet draw or sound it differently from a torpedo was not looked into, and nothing was heard.
- **Bays.** The two carriers use the default bays. If the lead adds entries to `carrierBays.ts` the mouths are at
  (±0.06, −0.04, 0.08) of the length on both.
- **Balance was measured in small head-on battles and one large one**, two to four seeds each. Flanking, mixed
  fleets and the campaign were not measured.
- **Provenance from recollection**, listed above, awaits the owner's research.
- Rendering was software (SwiftShader), at 1280 by 720. No hull was seen on a real graphics card.
