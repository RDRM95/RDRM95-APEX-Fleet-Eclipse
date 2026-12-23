# Eclipse 02 · Visual field guide

[Download the offline edition](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/feature/eclipse-cinematic.zip) · [Launch and save guide](../ECLIPSE.txt)

## Take the command seat

Follow an Alliance dreadnought, press **9** once and use the arrow keys to look around. A second press cycles to a fighter. Check **Settings → Graphics** if the interior is off.

![Looking over the bow of SSV Kilimanjaro in Earth orbit](cockpit.jpg)

The offline player rendered this view over Earth with the external interface hidden. The cockpit glass carries the range, heading and closing speed. The forward consoles show the ship and target. The room uses seven shared material batches, including the holograms and glass. Its geometry stays out of exterior views.

| Earlier Alliance aft bulkhead | Rebuilt hatch, recessed trim and nameplate |
| --- | --- |
| ![Earlier rear wall](aft-earlier.png) | ![New pressure door](aft.png) |

## Watch a barrier fail

The following plates use controlled game scenes, fixed cameras and test lighting so the surrounding battle does not mask the effects. The flight study places separate projectiles together for comparison.

| Reaper streams and mass rounds | First contact on the field |
| --- | --- |
| ![Two hot filaments and two thin blue trails](finalE-flight.png) | ![Local field contact](finalE-shield.png) |
| **Field collapse** | **Bare plating** |
| ![Last ripple breaking apart](finalE-break_.06.png) | ![Hot material leaving the hull](finalE-hit.png) |

Look for the difference between a strike caught on a moving barrier and one that ejects material. The footprint follows the hull through a turn. The free debris keeps its momentum.

## Inspect the armour

| Earlier Alliance Titan | New Titan with the same hits |
| --- | --- |
| ![Earlier Titan wounds](pre_alliance_titan_close.png) | ![Armoured deck structure under surface damage](v3_alliance_titan_close.png) |
| **Reaper capital** | **Cerberus dreadnought** |
| ![Reaper conduits](v3_reaper_capital_close.png) | ![Cerberus scorched decks](v3_cerberus_dreadnought_close.png) |

The damage shader retains the surface depth of a surviving hull. Scars reveal shaded internal layers. Confirmed penetrations have distinct entry and exit treatment. During a breakup, the renderer traces the hull sections and fills closed compartments while keeping open space between independent structures.

In three fixed views, **131,872** Titan, **121,774** Reaper and **153,034** Cerberus opaque pixels remained covered after damage. This check covers these poses and hits. It cannot rule out a gap on every model or at every angle.

## Follow the core discharge

The camera stays fixed for each pair. A rupture pushes a distorted sheet of light out from the failure site and vents material in the ship's local frame. The illumination decays as the sections separate. Up to 24 simultaneous discharge effects share one instanced draw. The simulation still determines the outcome of every event.

| Alliance dreadnought | Reaper capital |
| --- | --- |
| ![Early blue discharge](final-alliance_dreadnought-14.jpg) | ![Early red discharge](final-reaper_capital-14.jpg) |
| ![Cooling exposed decks](final-alliance_dreadnought-40.jpg) | ![Separating Reaper armour and limbs](final-reaper_capital-40.jpg) |

## Check the build and performance

![Eclipse 02 main menu](menu2.jpg)

The [source checks](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/actions/runs/51374572876) for the bundled player at `5a04b3ac0ae0` include 2,097 unit tests, a 148-file Atlas parity check and offline Chrome launches using both the simulation worker and main thread. Each launch also exercised the formation planning worker.

In **Settings → Benchmark**, run **Four fleets (12,351 ships)**. The local test used Prime APEX, Deep Space 3D, 24 km, seed 42 and the normal worker. It started with 9,245 against 3,106. At tick 80 there were 12,671 vessels including launched craft.

[Raw benchmark JSON](report.json) records software WebGL on a shared CPU at 1120 × 630, Ultra, shadows and LOD enabled. It delivered five frames in 62.73 seconds, rounded to 0.1 FPS, and 195 simulation ticks covering 9.75 seconds at 0.155×. The run verifies that the full benchmark finishes. Frame percentiles on five frames are unreliable. GPU performance and sustained late combat need a hardware run. To compare against Eclipse 01, first use the same Armada preset, scale and LOD setting on both versions.
