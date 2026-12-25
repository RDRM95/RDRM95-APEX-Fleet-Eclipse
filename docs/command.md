# Fleet command

Each side in a battle has a commander of its own. It is never drawn and has no panel. It reads the field every two seconds and gives its fleets the same orders a player can give.

## What it does

A side needs two or more fleets for any of this. With one fleet a side there is nothing to arrange and the battle runs as before.

| Move | When | What you see |
| --- | --- | --- |
| **Line** | Always | The strongest fleet goes straight at the enemy. |
| **Flank** | Two or more fleets, and the line can stand without it. See *How the odds are judged*. | One fast fleet marches out to the side beyond the enemy's gun range, then round the end of his line, and turns in. It marches at approach pace, not at its own speed. Carrier groups are never sent. A march longer than 50 seconds is not begun. |
| **Reserve** | Three or more fleets | The rearmost fleet waits on its own altitude level. |
| **Commit** | A line fleet is under 55% strength, the enemy is under 60% of his peak, 14 seconds after a flank turns in, the enemy reaches it, or 40 seconds have passed | The reserve goes forward. It is never left out of a battle. |
| **Fall back** | A fleet is under 35% strength and another line fleet is still fighting. Once per fleet. Never Reapers. | The fleet pulls back behind the line for 24 seconds, then returns. |
| **Arrival** | An enemy wave is two seconds from arriving | The wave leaves FTL at gun range of the enemy's strongest formation, off its outer side. If one of its own line fleets is breaking it comes in behind that fleet instead. |

The decisions come from the state of the battle and its seed. The same battle gives the same decisions.

The figures in the table are the methodical commander's. The others weigh the same moves differently.

## How the odds are judged

A commander sends a fleet round only when what is left can hold the line. It weighs its side against the enemy's by what each hull is worth in a fight under the battle's rules: the damage it does in a second, times the damage it takes to kill, and the root of that.

It used to weigh them by point value, which is a build cost. By point value one Reaper capital outweighs nearly eight dreadnoughts, so no commander ever went round a Reaper fleet. In a fight it is worth fewer than two.

- **What changed:** commanders now flank Reapers when their temperament allows it.
- **What did not:** a fleet is still judged against its own starting strength by point value, for falling back and for a broken line.
- **Measured:** the sixteen films measured before this change give the same numbers after it.

## Temperaments

| Temperament | How it fights | Factions |
| --- | --- | --- |
| **Methodical** | A line, one flank, a reserve committed on a clear signal. | Turian, Alliance, UNSC, Starfleet, Galactic Empire, and any faction not listed |
| **Bold** | Everything forward. Both wings if it has the fleets, on thinner odds. No reserve. Nobody falls back. | Covenant, Sangheili, Super Earth, Exile Hegemony |
| **Guarded** | Keeps its fleets together. Flanks only when clearly stronger. Holds a reserve up to 60 seconds, pulls a fleet out at 50% strength, and brings new waves in behind its own line. | Asari, Quarian, Imperium, Axiom Guard |
| **Cunning** | Both wings, wider, and the reserve follows the flank in after 8 seconds. | Salarian, Cerberus, Geth, Prothean, Terminus Compact |
| **Relentless** | No flank and no retreat. Straight at the enemy, and the second line goes in after 20 seconds. | Reaper, Skynet, Chaos |

A side takes the temperament of its first fleet's faction. The custom battle screen has a choice for each side, and a scenario can set `commanderA` or `commanderB` in its world state.

## What the other side says

The side watching a move calls it in its own voice. Twenty factions have their own wording; the rest speak as a navy does.

| Faction | A flank going wide, as they call it |
| --- | --- |
| Alliance | "Contacts breaking off to port. They are going wide for the flank." |
| Turian | "Enemy element detaching to port. Outer files, refuse that wing." |
| Asari | "They are sending ships wide to port. Watch that wing, sisters." |
| Salarian | "Enemy group breaking to port. Flanking move, as modelled." |
| Quarian | "They’re sending ships around to port. Keep them off the liveships." |
| Geth | "Hostile formation detaching to port. Flanking vector projected." |
| Reaper | "You divide what little you have. Go where you will." |

Reapers report nothing to anyone. They speak to the fleet in front of them, and they never give a bearing.

## Faction voices

Every faction has its own lines for all twelve kinds of radio call: battle start, first contact, focus fire, a ship lost, a capital lost, an enemy capital destroyed, a kill, a withdrawal, heavy losses, victory, defeat and a fighter launch. They are in `src/ui/radioVoices.ts`, with a one-line note on each faction's attitude.

- Each faction has at least two lines per call, so it does not repeat itself.
- No line names an enemy or a place, so each is right in any battle.
- No two factions share a line.
- The speaker shown is the faction's own: Hierarchy command, Admiralty, Control, Consensus and so on.
- Reapers have no line for a kill, a target call or a launch.

### Ship calls

A single ship, or a fleet as it arrives, also speaks for itself: barriers down, engines, weapons or sensors lost, fighters launched, withdrawing, out of FTL, arrived as reinforcement. These are in `src/ui/shipCalls.ts`.

- Every faction but the Reapers has its own set, at least two lines per call.
- Each uses its own word for its own equipment: kinetic barriers, shields, void shields, deflector shields; FTL, slipspace, warp, hyperspace.
- Geth, Skynet and Axiom Guard hulls state the fault as a machine would. They were silent before.
- A Reaper says nothing about its own damage.

## Your side

Your side has a commander too. It fights every fleet you have not ordered.

- **Give a fleet any movement order and it is yours.** Formation and fire settings do not take a fleet.
- **The Fleet Command strip shows who has each fleet.** It sits at the top of the Allied Fleet panel.
- **A blue badge means fleet command has it,** with what it is doing: Line, Flank, Reserve or Regroup.
- **An orange badge, Yours, means it is under your orders.** Fleet command will not move it.
- **Take** takes a fleet without changing its orders. **Hand back** returns it, and fleet command gives it a task at its next look, within two seconds.
- **Click a fleet's name to select it.** Shift adds it to the selection.
- **Your own reinforcements are not moved.** They arrive where the scenario put them.

A fleet the commander leaves alone, such as a garrison holding with its platforms, is not listed. The strip is hidden in a battle where your side has no commander. In a replay it shows the badges without the buttons.

## Films

The film director cuts to a flank as it turns in and to a reserve as it is committed. The Line Over Earth sets every fleet's place itself, so its commanders give orders and leave the arrivals alone.

**Both Wings at Sur’Kesh** is the film of the commanders themselves: eight allied fleets against seven, 4:55, under Features. Only the opening positions are set. Every order is named on screen with a banner and given its own shot, one at a time. See the [films guide](films/README.md).

## Time limit

A battle started from the game has no clock. It ends when one side is beaten or withdraws, or after four minutes in which nobody has fired, when it is judged as it stands.

To set a limit for a custom battle, enter the seconds in **Time limit** on the custom battle screen. Leave it at 0 for none. Replays keep whatever the recorded battle had. The Second Defence of Earth keeps its own hold-until timer, which is its objective.

## Settings for scenario authors

These go in a battle's world state.

| Key | Value | Effect |
| --- | --- | --- |
| `command` | `none` | No commanders. Every fleet keeps its first order. |
| `command` | `enemy` | Only side B has one. |
| `command` | `orders` | Commanders give orders but leave every arrival where the scenario put it. |
| `commanderA`, `commanderB` | `methodical`, `bold`, `guarded`, `cunning`, `relentless` | That side's commander fights this way, whatever its faction. |
| `timeLimit` | `none` | The battle ignores its time limit. |
| `engagement` | `massed` | Fleets steer at one shared enemy centre, as they did before fronts. |

## Measured

Share of hulls that fired during each film, seed 52, before and after the commanders. 

| Film | Allied before | Allied now | Opposing before | Opposing now |
| --- | --- | --- | --- | --- |
| Citadel | 99% | 97% | 100% | 100% |
| The Fleets Arrive | 72% | 79% | 97% | 93% |
| The Line Over Earth | 99% | 97% | 90% | 92% |
| Both Wings at Sur’Kesh | 92% | 99% | 100% | 100% |

The other thirteen films with three or more fleets measured the same before and after: they are short, and in most of them a side has one fleet on the field at a time. A longer battle with several fleets a side is where the commanders show: Both Wings at Sur’Kesh is that battle. With no commanders only 61% of its last allied wave fires before the cut. That straight fight also costs the allies fewer ships: on seed 52 it stands at 118 allied hulls to 16 at the 4:55 cut, where the commanders' plan stands at 55 to 38. The plan is what commanders of those temperaments would do. It is not the cheapest way to win. The Second Defence of Earth, at 12,351 ships, was not measured.
