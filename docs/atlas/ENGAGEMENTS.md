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

![The last packet reaches the Alliance barrier after the emitter stops](contacts/jet-15.webp)

## Visual audit

The owner's [reference notes and linked imagery](../apex/research/REAPER_CANON_REFERENCE_2026-12-18.md) and the Reaper archive guided the side and top profiles. The ordinary capital remains 2 km long. The mantle now spans about 29.7% of that length across its shoulders, up from 24.2%. Its upward sweep raises the tail emitter by about 303 m. The unique vanguard measures 35.3% across its collar. All the pictures here are renders of original APEX geometry. The damage examples use controlled impacts and matched view directions.

| Earlier Atlas | Revised Atlas |
| --- | --- |
| ![Earlier capital](contacts/before-reaper_capital-clean.webp) | ![Revised standard capital](contacts/combat-reaper_capital-clean.webp) |
| ![Earlier hull damage](contacts/before-alliance_dreadnought-scar.webp) | ![Opaque scorched plating](contacts/combat-alliance_dreadnought-scar.webp) |

| Alliance barrier | Sovereign barrier |
| --- | --- |
| ![Dreadnought field](contacts/combat-alliance_dreadnought-ripple.webp) | ![Vanguard field](contacts/combat-sovereign-ripple.webp) |

| Damaged vanguard | Separated capital |
| --- | --- |
| ![Hot fissures](contacts/combat-sovereign-scar.webp) | ![Closed rupture surfaces](contacts/combat-reaper_capital-dead.webp) |

## Reproduction

From a source checkout with dependencies installed, run the following.

```sh
npm test -- --testTimeout=120000 tests/unique-deployment.test.ts tests/klendagon.test.ts tests/reaper-streams.test.ts tests/engagement-range.test.ts tests/barrier-envelope.test.ts tests/solid-damage.test.ts tests/rupture-face.test.ts tests/fighter-pass.test.ts tests/line-flight.test.ts
```

A controlled 90-second fighter drill used eight Tridents and a frigate against an isolated capital with damage suppressed. Within 11 nominal km, samples below 24% of maximum fighter speed fell from 74.26% to 1.67%. Both runs released 16 torpedoes. In the revised pass, cannon shots at the capital fell from 4,888 to 44. This drill compares movement under controlled conditions and does not predict a normal battle's winner.

A separate six-battle sample of conventional line batteries recorded 250 intended hits from 374 resolved rounds before and 279 from 394 during this update. Changing movement and engagement time also influence this comparison. The stream renderer batches six triangles per visible discharge into one instanced mesh. The geometry test submits 2,048 synthetic discharges. This measures buffer capacity, not frame rate.
