# Sovereign and the Klendagon duel

Choose **Fleet builder → Klendagon vs Sovereign · AU → Launch**. Try seed **52** for a direct hit. The preset keeps the current seed and starts at 94 nominal km in Prime APEX. Each named hull can enter only once per battle across initial deployments, allies, opponents and reserves. Ordinary Sovereign-class capitals remain available in numbers.

![Sovereign releasing the stream](contacts/jet-8.webp)

## Two unique deployments

**Sovereign** is the named Citadel vanguard. Its 2 km length and combat profile match an ordinary capital. Its wider overhanging double collar, illuminated forked ridge and hooked arms have their own geometry and six moving shoulders. The Citadel operation now fields the unique ship. Type **Sovereign** in the Shipyard for the individual ship.

![Sovereign in four orientations](contacts/sovereign.jpg)

**Project Klendagon** belongs to an alternate history where the Illusive Man pursues Destroy. His engineers build a 4.8 km ship around a relic that preserves three imprints of the field that scarred Klendagon. Each shot consumes one. The first charge takes at least eight seconds, and recharging takes 90 seconds. A clean hit can kill a fully shielded Sovereign. A miss spends an imprint. Strict Lore excludes the prototype.

![Project Klendagon studio render](contacts/kl-d-0.webp)

In an isolated 40-seed run at 94 km, 38 opening shots destroyed the capital and two missed. At seed 52 the projectile launched at 8.65 seconds and hit at 8.95. These are simulation observations. Other fleets, rules and seeds change the results.

## Reading a battle

- Reaper capital, destroyer and Ascendant main streams throw molten matter along a predicted sweep. Once released, material travels independently. Another enemy can intercept it. Only actual contact lights a barrier or chars the hull. The Oculus and Collector retain separate particle effects.
- The ship and tracer use the same interpolation interval. The glowing wake trails the leading point. Conventional fleet batteries have tighter near misses and a smaller accuracy penalty when following slow targets at long range.
- **Engagement range** changes the reach of main batteries on both sides. Standard preserves the original ranges. Extended adds 25% and is the initial choice on a fresh custom setup. Deep adds 50%. Missile, point defence, small-craft and FTL ranges stay separate. Starting distance controls the deployment gap. The simulation compresses distances for play.
- Frigates make crossing passes. Heavier hulls ease into station. Fighters prefer screen targets and break away from capital attacks. Moving passes trade some sustained light fire for speed and clearance.
- Press **?** for searchable controls. **Y** switches Watch, **P** hides the side panels, **J** and **K** cycle warships and **N** follows fighters. Hold **Shift** to browse opponents. Changing the camera preserves the fleet selection.

## Reading a HADES impact

Only the struck area of the fitted kinetic field lights up. An absorbed shot sends a ripple across the local surface for 0.41 seconds. The rest of the ship stays clear. The envelope follows the hull section by section, with a shared span across separated Reaper limbs.

If the field fails, it tears open at the last hit and disappears in 0.23 seconds. Incoming hits on exposed plating leave sparks and a hot scar. Stronger hits cover more surface, up to a limit set by hull length. A HADES round that actually penetrates cues a second sound and delayed vent jets. A blocked shot cannot trigger that sequence. Penetration and collapse are separate events, so a partial breach can occur while some field strength remains.

The images below use controlled contacts in the battle renderer. The second pair shows a rupture with penetration, followed by venting from inside. The final pair shows a later impact on exposed plating and the remaining scar.

| Alliance field catches a hit | Reaper field catches a hit |
| --- | --- |
| ![Alliance field at impact](contacts/alliance-contact.webp) | ![Reaper field at impact](contacts/hades-field.webp) |
| **Field rupture and entry** | **HADES venting** |
| ![Collapsed field](contacts/hades-tear.webp) | ![Delayed jets](contacts/hades-vent.webp) |
| **Direct hit** | **Cooling armour** |
| ![Bare plating hit](contacts/hades-hull.webp) | ![After the hit](contacts/hades-scar.webp) |

## Replay the Omaha hit

1. Open **Fleet builder → Klendagon vs Sovereign · AU**. Set the Cerberus count for **Project Klendagon** to zero and add one **SSV Omaha — Cerberus Black Fleet**. Leave Sovereign alone on the opposite side.
2. Choose **54 km** starting distance and seed **52**. Keep Prime APEX and Standard engagement range. Launch without giving orders. **Shift + J** selects an opposing warship.
3. Watch the first few seconds at low speed. In this run the HADES strike at 2.45 seconds took Sovereign’s field from 42,000 to 39,465. The round reached armour while the field still had most of its strength. The orange stream is Sovereign returning fire.

| 2.50 s · Entry | 2.75 s · Delayed jets |
| --- | --- |
| ![The field catches the incoming shot at the claw tips](contacts/omaha-50.webp) | ![Violet jets vent from the carapace behind the claws](contacts/omaha-55.webp) |

These frames come from the running simulation with a fixed side camera. The field spans the claws, so the entry wound can sit well behind the first flash. The renderer checks the carapace when a cross section falls in a gap. The initial hit and internal vent share that location. Detailed placement is limited to four ray casts per frame across all ships. Under heavy fire the game falls back to simulation coordinates once those are spent.

## Visual audit

The owner's [reference notes and linked imagery](../apex/research/REAPER_CANON_REFERENCE_2026-12-18.md) and the Reaper archive guided the side and top profiles. The ordinary capital remains 2 km long. The mantle now spans about 29.7% of that length across its shoulders, up from 24.2%. Its upward sweep raises the tail emitter by about 303 m. The unique vanguard measures 35.3% across its collar. All the pictures here are renders of original APEX geometry. The damage examples use controlled impacts and matched view directions.

| Earlier Atlas | Revised Atlas |
| --- | --- |
| ![Earlier capital](contacts/before-reaper_capital-clean.webp) | ![Revised standard capital](contacts/combat-reaper_capital-clean.webp) |
| ![Earlier hull damage](contacts/before-alliance_dreadnought-scar.webp) | ![Opaque scorched plating](contacts/combat-alliance_dreadnought-scar.webp) |

| Damaged vanguard | Separated capital |
| --- | --- |
| ![Hot fissures](contacts/combat-sovereign-scar.webp) | ![Closed rupture surfaces](contacts/combat-reaper_capital-dead.webp) |

## Reproduction

From a source checkout with dependencies installed, run the following.

```sh
npm test -- --testTimeout=120000 tests/unique-deployment.test.ts tests/klendagon.test.ts tests/reaper-streams.test.ts tests/engagement-range.test.ts tests/barrier-envelope.test.ts tests/impact-events.test.ts tests/field-contact.test.ts tests/atlas-breach.test.ts tests/atlas-entry.test.ts tests/solid-damage.test.ts tests/rupture-face.test.ts tests/fighter-pass.test.ts tests/line-flight.test.ts
```

A controlled 90-second fighter drill used eight Tridents and a frigate against an isolated capital with damage suppressed. Within 11 nominal km, samples below 24% of maximum fighter speed fell from 74.26% to 1.67%. Both runs released 16 torpedoes. In the revised pass, cannon shots at the capital fell from 4,888 to 44. This drill compares movement under controlled conditions and does not predict a normal battle's winner.

A separate six-battle sample of conventional line batteries recorded 250 intended hits from 374 resolved rounds before and 279 from 394 during this update. Changing movement and engagement time also influence this comparison. The stream renderer batches six triangles per visible discharge into one instanced mesh. The geometry test submits 2,048 synthetic discharges. This measures buffer capacity, not frame rate.

### Game clock and simulation throughput

Ship movement affects the winner in close battles. With the Annihilation squadron from `tests/nuclear-battery.test.ts`, seed 3 used to end with Reaper victory at 116 seconds. With the revised approaches a damaged Valkyrie faces two surviving destroyers at 400 seconds. The Valkyrie wins on points at that time limit. In the same battle with 600 seconds available, the destroyers finish it at 554.6 seconds. The regression checks cover both clocks. The field, jet and armour effects do not alter damage or scoring.

For a comparison with the previous player, I ran the production worker on Linux, Chromium 156, Xeon Platinum 8573C with two available CPU threads. These single runs time worker steps and snapshot handling with rendering and sound disabled. Setup time is excluded. Each run starts with the same fleets as its comparison, but the different manoeuvres and hit rolls change the amount of work.

| Deployed | Game time | Build 14 elapsed | Build 16 elapsed | Build 16 speed | Build 16 p95 step and snapshot |
| --- | --- | --- | --- | --- | --- |
| 2,048 per side | 30 s | 23.58 s | 19.06 s | 1.574× | 68.6 ms |
| Four fleets, 12,351 ships | 6 s | 19.61 s | 18.50 s | 0.324× | 351.1 ms |

The second run uses a synthetic class mix with all four fleets arriving together. The simulation can add fighters during play. At 12,351 ships it falls behind real time on this machine. Neither measurement predicts a graphics frame rate on the player's PC.

```sh
npm run build
node scripts/worker-pace.mjs dist 600
node scripts/worker-pace.mjs dist 120 --four-fleets
```
