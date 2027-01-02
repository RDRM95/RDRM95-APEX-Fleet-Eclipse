# Harbour Command

**Vancouver · Joint Relief · seed 42**
Eleven squads are on the ground. Hold the terminal until the third flight clears. Six surviving squads earn a commendation.

## Play

Extract the whole [Build 13 archive](https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/archive/refs/heads/codex/eclipse-13.zip). With Node.js 24 installed, double-click **PLAY_VANCOUVER.cmd** on Windows. On other platforms run `node scripts/harbour/server.mjs`, then open [the command chart](http://127.0.0.1:5198/). No npm installation is needed. Node may print a warning about its experimental TypeScript transform.

The battle starts paused. Leave the console open. The simulation runs there, so refreshing the chart or closing a tab leaves the battle running. All tabs and the optional [Godot viewer](../native/vancouver/README.md) share this one local session. Closing the launcher ends it.

The fleet player and its saves are unchanged. Start **PLAY_ECLIPSE.cmd** for Fleet Builder, campaigns, films and the full fleet game bundled with your archive.

![Joint Relief at 3.85 seconds with the first squad order in effect](harbour/district.png)

## First orders

1. Choose a number or click a blue squad. Shift-click adds or removes squads. The West, East and UNSC buttons select the survivors in that group.
2. Click open land on the same bank. The simulation assigns a separate kerb to each squad. **Locate** zooms to the selection. Drag to pan, use the wheel or + and − to zoom, and press **Escape** to fit the district. **All units** includes distant aircraft.
3. Pause for a solid street route, remaining distance and estimated time to cover. Dashed lines during play point to destinations. The team can be hit while moving. **Hold** stops it immediately. **Find cover** asks it to seek a nearby kerb.
4. Press **Space** to start or pause. Press **.** while paused for one tick. Choose 0.25× to study movement or 4× to see the outcome sooner.
5. The fleet fights automatically. Keep a defender alive and prevent a grounded enemy from reaching the amber line. Flights clear at 25, 55 and 90 seconds. Defeating every enemy early clears all three.

![The reserved route from Marine squad 02 to a kerb in the West End](harbour/route.png)

## Repeat a decision

Choose **Save** to download a small JSON checkpoint. It records the scenario, tick, selection and up to 256 orders. **Load** reconstructs the battle from tick zero and opens it paused. Failed validation leaves the old session intact. Use the same build for exact playback.

After the battle choose **Watch replay**. The simulation reissues orders at their original ticks, including several commands made during a single pause. Pause before the decision you want to change. **Take command** keeps the orders already played and discards the remaining ones. Save the original result first if you want to keep both runs. Mid-replay checkpoints contain the played portion only.

## Verification

The controls below are reproducible simulation results. They only describe the fixed Joint Relief scenario. An order can change the sequence of later events for other units.

| Seed 42 run | Allies remaining | Squads remaining | Enemy units remaining | Flights clear |
| --- | ---: | ---: | ---: | ---: |
| No orders | 21 | 4 | 5 | 3 |
| Move squad 02 at tick 0 to X −1,180 m and Z 240 m | 25 | 6 | 4 | 3 |

From the repository root, run the first two commands independently. The last command starts and closes its own session on port 5198. Close the regular launcher first.

```sh
node scripts/harbour/check.mjs
godot --headless --path native/vancouver --script res://check.gd
node scripts/harbour/check-godot.mjs godot
```

- The first suite compares every one of the 76 unit rows in each of the 201 saved frames through 20 seconds. It runs the 90-second mission, compares event histories after restoration and replay, checks group orders, and rejects invalid saves and stale controls.
- The offline Godot test checks all four original views and rewind. The live test selects the fifth view and issues an order by projecting a street onto the screen. It checks movement, clock control, route markers, a destroyed walker, restored positions, the final result and a return to the clip.
- The illustrations are renders of the chart layer. The checks ran on Linux with Node 24 and headless Godot 4.8. Windows launch, browser layout, native lighting and GPU frame times still need a desktop pass.

## Scope

This preview covers a single fixed deployment. Ground units in Godot use markers, buildings are scenery and the scene has no audio. Only the lead ground capital uses articulated legs. Position and casualties come from the shared simulation. The camera and visual effects never decide a hit. The Windows Unreal prototype and a native large-fleet benchmark remain separate work.
