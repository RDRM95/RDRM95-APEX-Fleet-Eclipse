# Eclipse 03 playtest · Earth defence grid

Open **Custom Battle → Load Earth defence grid → Launch**. Loading the preset replaces both fleets and their reinforcements, keeping your seed. Four Alliance stations and 54 platforms form staggered arcs ahead of the fleet. Watch for the Turian relief wing at 24 seconds.

![Alliance and Reaper ships spread across several layers above Earth's blue horizon](look-shot0.jpg)

## From the command seat

Select a station and press **3** to follow it. Here the camera stays with **SSV Lovelace** while the combat log credits **SSV Turing** with destroying Reaper Destroyer 41. In **Ship losses by class**, click **Reports · All** to cycle through **Major** and **Off**. The totals keep updating.

![Lovelace in Follow view with the confirmed loss, allied and hostile totals, and radio caption](look-contact.jpg)

## Let Shuffle follow the fight

Press **Shift + T** to start a live sequence. Press it again for a different take, or **Esc** to return to your camera. Shuffle follows events in the current battle. The same fleet seed can produce different cuts.

| Reaper pass | Inside the grid |
| --- | --- |
| ![A red stream crosses blue-white trails in a close view of a Reaper](look-shot1.jpg) | ![Mass rounds pass an Alliance defence platform as a Reaper takes a hit](look-shot2.jpg) |

The wide shot below puts the stations back in view. Follow the crossing streams down towards Earth to see how far apart the defences sit.

![Streams converge on the defence grid against the curve of Earth](look-shot4.jpg)

These are paused frames from one simulated engagement, captured at 1360 × 768 on Ultra in Chromium with SwiftShader. The [Earth battle in Mass Effect 3](https://archive.org/details/Mass_Effect_3_Walkthrough_HD_X360) (part 10, around 57m 45s) served as a visual reference for the curved blue horizon, overlapping flight paths and the white core and lingering red edges of a Reaper stream. Eclipse rendered every image here.

## Four fleets · 12,351 ships

**The worker averaged 0.721× real time**, up from 0.710× in Eclipse 02. The [comparison run](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/actions/runs/51392823845) timed a separate Deep Space 3D battle using Prime APEX, seed 42 and a 24 km start. All ships and fighters stayed in the simulation.

Fresh Chrome workers ran 1,200 ticks at 20 Hz, covering 60 simulated seconds. Elapsed time includes the simulation and applying its snapshots to the main thread. Rendering was disabled, so these results measure CPU pace only.

| Elapsed time | Eclipse 02 · `8cd44fc` | Preview simulation · `f899474` |
| --- | ---: | ---: |
| Trial 1 · Eclipse 02 first | 85.0388 s | 82.0477 s |
| Trial 2 · preview first | 83.8713 s | 84.4665 s |
| Full minute · mean | 84.45505 s | 83.25710 s |
| Last 30 simulated seconds · mean | 47.38595 s | 46.64445 s |
| Last 30 seconds · pace | 0.633× | 0.643× |

The preview used **1.418% less elapsed time** on average. It was slower in the second trial. Two trials on a shared runner leave considerable uncertainty, particularly under sustained combat. For rendered performance on your PC, run **Settings → Benchmark → Four fleets (12,351 ships)** and compare simulation pace alongside FPS.

### Replay checks

The [replay test](../../scripts/eclipse-replay.mjs) compared every worker-visible snapshot, including the initial state, and the complete ordered event history for each interval. It brought reserves forward in the Second Earth test only.

| Battle | Matching snapshots | Matching events |
| --- | ---: | ---: |
| Armada | 301 / 301 | 6,738 |
| Four fleets | 1,201 / 1,201 | 266,165 |
| Second Earth · early reserves | 101 / 101 | 13,930 |
