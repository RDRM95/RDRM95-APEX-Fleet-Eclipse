# Fleet command

Each side in a battle has a commander of its own. It is never drawn and has no panel. It reads the field every two seconds and gives its fleets the same orders a player can give.

## What it does

A side needs two or more fleets for any of this. With one fleet a side there is nothing to arrange and the battle runs as before.

| Move | When | What you see |
| --- | --- | --- |
| **Line** | Always | The strongest fleet goes straight at the enemy. |
| **Flank** | Two or more fleets, and the line can stand without it | One fast fleet marches wide round the enemy's weaker wing and turns in. Carrier groups are never sent. A march longer than 50 seconds is not begun. |
| **Reserve** | Three or more fleets | The rearmost fleet waits on its own altitude level. |
| **Commit** | A line fleet is under 55% strength, the enemy is under 60% of his peak, 14 seconds after a flank turns in, the enemy reaches it, or 40 seconds have passed | The reserve goes forward. It is never left out of a battle. |
| **Fall back** | A fleet is under 35% strength and another line fleet is still fighting. Once per fleet. Never Reapers. | The fleet pulls back behind the line for 24 seconds, then returns. |
| **Arrival** | An enemy wave is two seconds from arriving | The wave leaves FTL at gun range of the enemy's strongest formation, off its outer side. If one of its own line fleets is breaking it comes in behind that fleet instead. |

The decisions come from the state of the battle and its seed. The same battle gives the same decisions.

## Your side

Your side has a commander too. It fights your fleets until you give one a movement order: attack, defend, hold, advance, withdraw, escort, intercept, or an order to single ships. From that order on the fleet is yours and the commander does not touch it again. Formation and fire settings do not take a fleet.

Your own reinforcements are not moved. They arrive behind your line where the plan put them, and so does any fleet with fixed defences in it.

The radio tells you once that fleet command has the line. After that your officers call what the enemy does: a force going wide, a flank turning in, a second line moving up, jump signatures on a bearing.

## Films

The film director cuts to a flank as it turns in and to a reserve as it is committed. The Line Over Earth sets every fleet's place itself, so its commanders give orders and leave the arrivals alone.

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
| `timeLimit` | `none` | The battle ignores its time limit. |
| `engagement` | `massed` | Fleets steer at one shared enemy centre, as they did before fronts. |

## Measured

Share of hulls that fired during each film, seed 52, before and after the commanders. 

| Film | Allied before | Allied now | Opposing before | Opposing now |
| --- | --- | --- | --- | --- |
| Citadel | 99% | 100% | 100% | 100% |
| The Fleets Arrive | 72% | 79% | 97% | 93% |
| The Line Over Earth | 99% | 98% | 90% | 92% |

The other fourteen films with three or more fleets measured the same before and after: they are short, and in most of them a side has one fleet on the field at a time. A longer battle with several fleets a side is where the commanders show. The Second Defence of Earth, at 12,351 ships, was not measured.
