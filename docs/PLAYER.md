# APEX Fleet · Atlas

## Play on Windows

1. [Download the Atlas ZIP](https://github.com/RDRM95/APEX-Fleet-NextGen/archive/refs/heads/atlas-live.zip) and choose **Extract All**. Use a new, writable folder so your existing APEX installation stays separate.
2. Install [Node.js 24 LTS](https://nodejs.org/) if needed. Use a recent browser with WebGL 2 and graphics acceleration enabled.
3. Double-click **PLAY_APEX_FLEET.cmd**. Keep its window open while playing. If the tab does not open, visit [the local GPU game](http://127.0.0.1:5194/?profile=local-gpu).
4. Close the launcher window when finished. Leave the files together. You can make a Windows shortcut to the launcher.

Keep Windows security protections enabled. If Defender flags a download, leave it quarantined and check **Windows Security → Protection history**.

**Check the edition.** In the main menu, look under the APEX Fleet logo for **Atlas / Build** and the build number. The Atlas player opens on port `5194`. Convergence runs independently on `5192`. The ZIP for playing is named `APEX-Fleet-NextGen-atlas-live.zip`.

## Inspect a ship

Open **Shipyard** and search for a ship or role. Select a model, then choose **Expand**. Drag to orbit, scroll to zoom or use **Spin** for a slow turn. Switch the lighting to inspect the hull from different angles. **Base hull** hides the close-range fittings. Choose **Remaster** to restore them.

With Atlas running, [open Harbinger in Charge pose](http://127.0.0.1:5194/?profile=local-gpu&ship=harbinger&pose=charge&expand=1). This is an optional model preview. Press **Esc** to leave the expanded view.

To open it manually, type **Harbinger** in **Find a ship or role** and select the ship. Switch the pose from **Travel** to **Combat** to watch the four shoulders open. **Charge** retracts the shutters and lights the inner chamber. Select **Static** to stop the movement. With reduced motion enabled, these changes happen immediately. These controls also appear on the Sovereign class, destroyer, Ascendant and both Axiom hulls.

[Compare the Shipyard with Build 8](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/feature/atlas-overhaul/docs/atlas)

## Defend Earth

Choose **Convergence** on the main menu to open **Every Earth Answers**. Select a fleet in **Fleet arrivals** to inspect its ships and arrival time. Start with **Vanguard**, **Standard** and **Director**, then choose **Launch battle**.

Command allied fleets as they arrive. **Director** follows the arrivals, while **Tactical** keeps you on the command map. Choose **Armada** or **Galactic** to increase fleet sizes. **Last stand** adds more Reapers to both waves.

To load the 12,351-ship battle, select **Fleet builder → Prime APEX**. Its four fleets match the reported totals. The example mix includes 5,000 fighters already in flight. All four fleets appear together by default. Adjust the class counts or delay a group before choosing **Launch**. This is a demanding simulation even on a powerful graphics card.

For a custom engagement, open **Fleet builder → Convergence AU · vs Reapers**. Pick one navy or **All four fleets · Temporary truce**. This replaces both fleets and their reinforcements, keeping your chosen battlefield. The crossover uses alternate-universe balance estimates.

## Custom battles

### Try the new ships

Choose **Klendagon vs Sovereign · AU**, set seed **52** and launch to see the 94 km encounter. The prototype has three charges and a 90 second recharge. It takes at least eight seconds to release the first shot. In Shipyard, search **Sovereign** for the unique ship or **reaper_capital** for the standard capital.

**Engagement range** changes the reach of both sides’ main batteries. Standard preserves the previous reach. Extended adds 25% and is the default in a new custom setup. Deep adds 50%. The distance controls still set the starting separation.

Press **?** to find a shortcut. **Y** toggles Watch and **P** toggles panels. Cycle warships with **J** and **K** or chase a fighter with **N**. Hold **Shift** to browse opponents.

### Read impacts

A barrier is invisible at rest. A strike lights the armour contour at the point of impact. A widening ragged edge means the local field is failing. Subsequent bare hull hits heat the plating directly. A HADES round that gets inside produces a second, delayed burst at the entry wound. Its field and hull effects depend on how much of the strike actually reached each layer.

[Replay a HADES penetration against Sovereign](atlas/ENGAGEMENTS.md#replay-the-omaha-hit) with the Cerberus Black Fleet Omaha at 54 km.

### Choose a seed

Open **Fleet builder**. The **Battle seed** is the starting number for random choices like AI timing and hit rolls. The number you see is used for that launch. Changing the roster or visiting a different part of the editor keeps it stable. Each fresh setup rolls again unless **Lock seed** is checked. Typing a number locks it, including zero. **Randomise** gives you a new number and unlocks it. **Save setup** remembers the lock. Older saves with the previous default of 42 start in automatic mode. Other saved seed values stay locked.

The clock tooltip and results show the seed. For a repeatable comparison use the same build, fleets, rules, orders and timing. Choose **Replay battle** to keep the seed or **Re-run with new seed** to roll again.

### Defend a line

Fixed gun platforms, batteries and orbital stations deploy ahead of the fleet, including on the second side and in later waves. When only one side has a fortified line, its supporting ships on the default attack order wait for an approaching opponent until contact. Select **Advance past defences** to release them early. If both sides have installations, mobile forces can close normally. Fixed installations stay put. If both sides consist only of installations, set a close start within their firing range.

### Cross a long opening

1. Choose **Set 300 km for FTL approach**, or drag **Starting distance** to 300–600 km. Shorter starts use sublight.
2. **Auto** charges eligible fleets on both sides. **Manual** lets you press **Engage FTL** while the AI charges its own fleets. **Off** disables opening jumps for both sides.
3. Watch the six-second countdown in the orders panel. **Abort FTL** cancels the charge. Starting again takes the full six seconds. A fleet gets one completed jump, preserving its formation and fighters. Both sides drop out at least 80 km apart and close under normal power.

A fleet with fixed installations or only fighters cannot jump. Put a mobile wing in a separate allied fleet if you want it to jump away from the line after **Advance past defences**. Holding position, guarding, individual ship orders, engine damage or combat can block the jump. A short remaining gap below 180 km also ends the opportunity. Opposing fleets share the corridor on simultaneous jumps. An obstructed exit can shorten or cancel the approach.

**Reinforcements** use their scheduled arrival and visual effect independently of this setting. To see the effect without a long approach, add a second fleet, give it a delay and use Director view. Only mobile hulls leave wakes. [Alliance arrival](atlas/arrival-alliance.png) · [Reaper arrival](atlas/arrival-reaper.png)

## Fleet command and cameras

Click a fleet name to select the group. **Show ships** lets you find individuals. Click **Flagship** to ride with either fleet and press **1** to return. The number beside **Simulation** shows the actual pace. Reduce the battle size if it consistently falls below your requested speed.

Follow a fighter and press **9** for the cockpit. Use **Panels** to restore the fleet controls, or **H** to cycle display modes.

Open **Star map** beside Shipyard to explore the planets, moons and stations. Drag to orbit and scroll to zoom. Select **Plan battle** to open Fleet builder at the chosen location.

## Updates and saves

Each launch checks [the tested Atlas build](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/atlas-live) and downloads changed game files. The tab title displays **Atlas** and the build number. The launcher prints the source revision. If an update fails, the last verified local build remains playable. The ZIP includes a complete offline copy.

Atlas stores updates in `.apex-updates/atlas` inside its own folder. It never rewrites the launcher. Its local address uses port **5194**, so your browser keeps these saves and settings separate from other APEX editions. Use the same browser profile and local address each time. For a backup, use **Settings → Export save data** before trying an older build.

For offline play or recovery, open a terminal in the extracted folder and run one of these commands.

| Command | Starts |
| --- | --- |
| `.\PLAY_APEX_FLEET.cmd --offline` | Latest verified local game |
| `.\PLAY_APEX_FLEET.cmd --previous` | Previous cached build or the bundled game |
| `.\PLAY_APEX_FLEET.cmd --bundled` | Original game from this ZIP |

These options apply to one launch. Double-click as usual to resume updates.

[Controls, game modes and source](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/feature/atlas-overhaul) · [Atlas Windows builds](https://github.com/RDRM95/APEX-Fleet-NextGen/actions/workflows/windows-launcher.yml?query=branch%3Afeature%2Fatlas-overhaul)

Unofficial, non-commercial fan project. The fictional settings belong to their respective rights holders. Third-party licences for Three.js and the bundled fonts are in `licenses`. See [Earth and Moon map credits](orbital/globes.md) for NASA Earth Observatory, NASA/GSFC and Arizona State University sources.
