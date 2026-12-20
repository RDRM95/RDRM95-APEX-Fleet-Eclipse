# The Reaper fleet checked against the owner's canon reference — 18 Dec 2026

The owner supplied `docs/apex/research/REAPER_CANON_REFERENCE_2026-12-18.md` (Mass Effect Wiki, read on 18 Dec 2026) as "guidance, not instruction". This note records what was changed to follow it, what already agreed, and what the game still contradicts.

## Changed

| Thing | Reference | Was | Now |
| --- | --- | --- | --- |
| Collector particle beam | "ignores kinetic barriers"; "can critically damage an Alliance frigate in a few shots"; fires "in several directions", as "rapid repeated shots or as one heavy blast" | 60% passed a barrier; one 2.2 s burst every 8.5 s over a 50° arc | No barrier stops it or is worn down by it (`barrierFactor: 0`, a new option on any weapon); a 1 s shot every 3.4 s over 150°. A frigate dies to between its second and sixth shot (six seeds), most often its fourth |
| Collector cruiser hull | "eye-shaped weapons on their sides": leaf-shaped pods, a green lens ringed by petal-like plates | none | Two a side on the model, as its point defence |
| Collector cruiser's Oculus | The Collectors used Oculi; nothing says a cruiser carries them | "It carries Oculus" | Still flies eight; its entry says that this is the simulator's choice |
| Oculus hull | Codex: "three apertures hold long-range sensors, around one large central lens"; by picture, wrapped in curved rib-like rings | a lens and eight vanes | Three sensor apertures round the lens and two rib rings added |
| Troop transport, processor ship, Oculus, Harbinger, Collector cruiser entries | Codex and editors' text | written from recollection | Rewritten from the reference; each says which of its facts canon states and which are the simulator's |

The convoy chapter was re-measured with the new beam: over four seeds, two Allied wins and two Reaper wins, as before.

## Already agreed

- **Sizes:** capital ship 2,000 m, destroyer 160 m, transport within 200 m to 1 km.
- **Oculus from capital ships:** the Codex says some capital ships launch "small drones equivalent to fighters" and the wiki names them as swarms of Oculi. The game's default of eight from each capital ship (11 Dec) is in keeping.
- **Oculus beam "cuts through shields":** 60% of it already passes a barrier, as with every Reaper beam. Its numbers are unchanged.
- **Harbinger "fires considerably faster":** it carries three primary emitters to a capital ship's two.
- **Transports and processors:** unarmed in canon; here point defence only, and labelled the simulator's.

## Measured against the Codex's two fleet rules

**"Two dreadnoughts firing together is held off, three strains it, four typically destroys it"** (one capital ship against Alliance dreadnoughts, four seeds each):

| Dreadnoughts | Strict Lore rules | Canon ME3 rules |
| --- | --- | --- |
| 2 | Reaper wins 4/4; barriers never under 15% | Reaper wins 4/4; barriers never under 58% |
| 3 | Reaper destroyed 2/4; survives the other two at about a third of its hull | Reaper wins 4/4; barriers down to 24–36% |
| 4 | Reaper destroyed 4/4 | Reaper wins 4/4 with its barriers gone and 22–71% of its hull left |

Strict Lore follows the Codex. Under the ordinary canon rules a capital ship is stronger than the Codex has it: four dreadnoughts bring its barriers down and still lose.

**"One cruiser or many fighters can kill one if they reach range first"; a destroyer "destroys cruisers in seconds"** (one Alliance cruiser against one destroyer, eight seeds, both rule sets):

- The destroyer wins 8/8 and its barriers never fall under 61%. The cruiser opens fire first (at 9 s against the destroyer's 19 s) and it does not matter.
- The destroyer takes between 72 and 124 s to kill the cruiser, not seconds.
- Scaling the destroyer's barriers alone down to 35% changed no result: the cruiser's guns do too little to so small a target, and what gets through meets 160 armour.

So the game contradicted the Codex here on both counts, under every rule set.

### The Codex's destroyer (added the same day)

Asked whether to rebalance, the owner said: "allow for both strict low and my aus , you decide best". What was done:

- **A second destroyer, not a changed one.** The catalogue's destroyer is the one every standard battle was tuned with, and it stays. A timeline may instead take the Codex's destroyer: the same ship with a tenth of its barriers and of their recovery, 35% of its hull, 30% of its armour, a beam of two and a half times the strength, and as easy to hit as a cruiser (`CODEX_DESTROYER` in `src/timelines/rules.ts`).
- **Strict Lore always takes it.**
- **Ten alternate timelines take it**: Prime/Apex, Prepared Galaxy, Humanity Ascendant, Cerberus Reformed, Cerberus Ascendant, Aligned Humanity, Iron Dawn, Beacon 1800, Relay-Free Humanity and the Terran Ascendancy. These are the histories where the galaxy or humanity stands better.
- **The rest keep the tuned destroyer**: the balanced canon rules, Reaper Escalation, Reaper Hardcore, the crossover sandbox and the other eras. A custom timeline chooses in the timeline editor ("Codex destroyers").

Measured under Strict Lore (eight seeds unless said):

| Fight | Tuned destroyer | Codex's destroyer |
| --- | --- | --- |
| One cruiser against one destroyer | cruiser wins 0 of 8 | cruiser wins 3 of 8 |
| Time for the destroyer to kill the cruiser, from its first shot | 72 to 124 s from the start | 12 s |
| A carrier's 24 fighters against one destroyer (4 seeds) | fighters win 1 of 4 | fighters win 4 of 4 |
| Three frigates against one destroyer | frigates win 0 of 8 | frigates win 2 of 8 |
| Eight cruisers and twelve frigates against eight destroyers (4 seeds) | allies win 0 of 4 | allies win 4 of 4 |

Why the ten and not all: fought both ways over two seeds each, the Prime/Apex chapters (Final Battle of Earth, The Long Rail, Sol Defence) were allied wins either way, a little quicker and cheaper with the Codex's destroyer. Under the balanced canon rules the Final Battle of Earth turned from a Reaper victory with 15 to 18 of 32 Reapers left into an allied win with 44 to 50 of 125 ships left, and the convoy chapter became a walkover. So the balanced canon rules were left alone.

Four tests that use a Prime/Apex battle as a long fixture for how fleets behave (shape held, share of time firing, sustained fire, what the camera director picks) keep the tuned destroyer through `tests/helpers/tunedDestroyers.ts`: their thresholds were measured on that battle. With the Codex's destroyer the same battle is over sooner, and those four read lower (for one, 44% of hull-time firing against a floor of 48%).

**Still not as the Codex has it:** under the balanced canon rules, which keep the tuned destroyer, a lone cruiser never kills one. A capital ship there also survives four dreadnoughts.

## Not established by the reference

Lengths of the processor ship, the Oculus and the Collector cruiser; any weapon on a transport or processor; what transports and processors look like; how many Oculi a ship launches. The game's figures for all of these remain its own and are labelled so.
