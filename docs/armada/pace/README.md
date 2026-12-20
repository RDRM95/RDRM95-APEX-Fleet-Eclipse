# Armada performance

The two fleets deploy **2,048 individual ships each**. The engine still runs 20 fixed steps per simulated second. A real-time minute requires 1,200 steps. Rendering can draw several frames between steps, or fall behind during a busy engagement.

## Measure your PC

1. Launch **PLAY_APEX_FLEET.cmd**. Open **Settings → Benchmark → Armada (4,096 ships)**. You can also [start Armada directly](http://127.0.0.1:5186/?profile=local-gpu&benchmark=armada) while the launcher is running.
2. Keep the tab visible for a minute. Armada uses your current simulation thread and graphics settings. The first worker reply and initial deployment draw happen before the clock starts.
3. Read **simulation pace**, **average FPS** and **p95 frame time** together. At 1×, a 60-second measurement should advance about 60 simulated seconds. A longer frame time means a less responsive picture. Check the reported renderer and drawing-buffer size before comparing machines.
4. For a playable battle, open **Fleet builder**, choose **Strict Lore** and **2,048 vs 2,048**, then **Launch**. Use 24 km, deep space, 3D and seed 42 to match the benchmark.

## Build 7 game clock

Large battles with a dedicated worker now start their fixed-step clock after deployment. With 256 or more vessels at launch, the worker keeps stepping even if the display is waiting for a frame. It holds at most one unanswered snapshot. The next update carries all intervening combat events. Pause and hidden tabs stop the clock. Slow machines can still fall behind, and the game bounds the time spent catching up after a stall.

In the [rendered Build 7 test](software-stream.json), the visible battle advanced **52.30 seconds in 61.33 wall seconds**. That is 0.853× at 0.3 FPS with Ultra graphics and software WebGL sharing two CPUs. The [timing tests](../../../tests/tick-stream.test.ts) also compare a ten-second display stall with an uninterrupted simulation. Native graphics performance requires measurement on a GPU.

![Armada report on the two-CPU software renderer](armada.jpg)

## Browser worker throughput in Build 6

The same Chromium 156 installation ran the published Build 5 package and the production Build 6 worker on a two-CPU Linux environment. Each run measured a 60-second battle at 24 km with a separate update and main-thread mirror apply for every tick. This test bypasses frame pacing, rendering, HUD and sound. Deployment is timed separately. These are single-run measurements.

| 1,200 updates | [Build 5](build-5-worker.json) | [Build 6](build-6-worker.json) |
| --- | ---: | ---: |
| Elapsed time | 91.78 s | 37.19 s |
| Simulation throughput | 0.654× | 1.613× |
| Median update interval | 70.5 ms | 27.3 ms |
| 95th percentile | 118.4 ms | 51.2 ms |
| Updates over 50 ms | 1,145 | 66 |
| Snapshot typed-array payloads | 6.48 GB | 3.44 GB |

Both runs ended with 1,650 Alliance and 1,912 Reaper vessels active, 26,111 firing events and 42,143 total events. The payload total counts typed-array views across the whole run. The game recycles the backing buffers. The longest measured Build 6 interval was 306.3 ms, so there can still be hitches.

A [two-minute run](build-6-worker-120.json) of the packaged worker took 69.46 seconds for 2,400 individual responses, with a 45.5 ms 95th percentile. That run used the same production worker before the documentation commit. The worker script always uses explicit requests without display pacing so results remain comparable across versions.

## Full game in Build 6

The cloud browser uses **SwiftShader**, a software renderer sharing two CPUs with the simulation. At 1280 × 720, Ultra, with bloom on its normal automatic setting, this machine could not play the full scene at real time. These development measurements isolate the clock change. They are not hardware GPU results.

| Chromium software WebGL | [Before the shared clock](software-before-clock.json) | [With the shared clock](software-worker-clock.json) |
| --- | ---: | ---: |
| Time measured | 61.85 s | 65.85 s |
| Simulated time | 2.25 s | 46.35 s |
| Simulation pace | 0.036× | 0.704× |
| Display rate | 0.4 FPS | 0.3 FPS |

The test ends at the first frame boundary after 60 seconds. The second run reached heavier combat with more visible effects. A first run exposed a pending tick arriving after the report had paused the game. The updated test verifies the visible tick stays frozen at the reported value.

## Simulation checks

The [Build 5 simulation](build-5-node-60.json) took 90.07 seconds and [Build 6](build-6-node-60.json) took 42.39 seconds for 60 simulated seconds. Their final state checksums match. Both have 1,651 Alliance and 1,912 Reaper ships active, 26,106 firing events and 42,131 events overall.

The ship and weapon catalogues, faction rules, time step and graphics presets are unchanged. Build 6 reuses spatial indices, avoids redundant target searches, keeps snapshots in double precision and tracks active beam mounts once per tick. A common clock lets the worker continue between slow display frames, while the renderer interpolates positions at the current frame rate.

Compare state within the same runtime. Node and Chromium produced slightly different totals in both builds. The Node script checksums the final ships, events, projectiles, missiles, fleets and random generator state after the timed window. It sorts object keys for a stable comparison. The [90-second simulation](build-6-node-90.json) ran 1,800 ticks in 63.35 seconds and matched the state checksum from before the missile index.

A legacy combat activity test still expects more than 32 cruiser shots per hull-minute in one Canon ME3 scenario. Both versions produce 31.22449. A later destroyer check in the same test also has a higher threshold than the four-seed result. The original test, combat rules and target preferences are unchanged. See [the preservation check](../../REMASTER_PARITY.md).

## Reproduce

From the source branch with Node 24, npm and Playwright Chromium installed, run

```sh
npm ci
npx playwright install chromium
npm run build
node scripts/worker-pace.mjs dist 1200
node --import tsx/esm scripts/doctrine-benchmark.ts 1200 24 strict_lore 2048
node --import tsx/esm scripts/doctrine-benchmark.ts 1800 24 strict_lore 2048
```

The worker script also accepts a local launcher URL in place of `dist`. For a source comparison, run the same Node script in a separate checkout of Build 5 at `66f8e03`. Run one benchmark at a time. The browser test in `e2e/armada-pace.spec.ts` checks the displayed clock and pause in software WebGL. Use the in-game test for native GPU results.
