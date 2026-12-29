# Vancouver · Ground Builder

Choose **Sol defence → Vancouver → Ground builder**. The selected garrison and district open as editable placements. The **Fleet Builder** shortcut opens a fresh Vancouver plan using its current seed. Ground Builder uses Prime APEX rules and its own rosters. Save any separate fleet design before changing screens.

![A Marine arc on the east bank and a second arc being previewed in the west](vancouver-ground-builder.jpg)

## Try Joint Relief

Choose **Halo → Load joint relief** or import [Joint-Relief.ground.json](Joint-Relief.ground.json). Both factions are allies. Select **UNSC** or **Covenant** in the Halo tab to place or paint teams and vehicles. Adjust the air groups independently. Ground points cover the ground units alone. The two new vehicles hold their positions. Use **Squad orders** on UNSC Marines as you would on other squads.

[Field guide, unit caps, visual references and plans](halo-surface.md)

## Try Twin Shores

Open **Layouts → Import JSON** and choose [Twin-Shores.ground.json](Twin-Shores.ground.json) from the docs folder of the GitHub download. This seed 42 defence costs 1,990 of 2,000 points. Six painted formations add 36 squads to the 20 installations and vehicles along the two banks. Open **Squad orders**, choose a Marine team, then **Same group** to move its entire six-team formation.

## Build a defence

1. Choose a unit in **Deploy** and click land to place it. **Clear** empties the ground roster and keeps the forces. **Layouts** includes three district presets and Joint Relief. The grid covers a 5.4 × 3.9 km area. Shorelines, landmarks and large installations need clearance.
2. Select **Paint**, choose a spacing in metres, then drag across the map. **Line** joins the endpoints. **Arc** bows to one side, so reverse your drag to bend the other way. **Ranks** paints two rows. **Trace** follows the pointer. Snap to streets is optional. Only green placements commit when you release.
3. Click **Select** and drag any member to move a painted group. Shift-click toggles one member. Drag a box for a custom selection. Group, ungroup, rotate, duplicate or mirror it across the inlet. The whole selection must fit. If one post is blocked, the original formation stays put.
4. Open **Forces** to set the Alliance escort, fighters, walkers, airborne assault, objective and seed. **Walkers** shows their starting positions. Machines arriving from outside the district appear at the northern edge. The largest triangle marks the walking capital.
5. Save a named layout under **Layouts**. A draft is also kept after an edit if local storage is available. Export JSON to share a plan or move it between browser profiles. Files store placements, groups, forces, objective, point limit and seed. Import checks positions and limits again.

| Control | Action |
| --- | --- |
| Wheel or + / − | Zoom, centred on the pointer when using the wheel |
| Middle drag, right drag or Pan | Move around the editor |
| Crosshair | Fit both banks |
| R / Shift+R | Turn 15° in either direction |
| Esc | Cancel a stroke and return to selection |
| Ctrl+A / Ctrl+D / Delete | Select all, duplicate, remove |
| Ctrl+Z / Ctrl+Y | Undo or redo an edit, including a whole stroke |

## Choose the stakes

**Hold ground** allows zero ships. Keep at least one ground unit or non-fighter escort alive for 90–600 seconds. **Last flight** requires a mobile escort and ends at 90 seconds. Both objectives fail if a walker reaches the evacuation line. Destroy the assault early to win.

Points are off by default. The limit counts the displayed ground roster only. Unit values use their existing battle costs. If the limit is lowered, the editor keeps the current deployment and shows the excess. Remove units, increase the limit or switch it off before launch.

## Command squads

Open **Squad orders** on the Vancouver defence panel. Time pauses. Select a squad on the map or in the roster, Shift-click more, drag a box or use **Same group** for a painted formation. Click or right-click the destination. Only squads on that bank receive the order. Diamonds mark assigned cover positions. The connecting lines indicate destinations, while squads follow streets around pads. At 6 m/s a straight 90 m leg takes about 15 seconds. A longer street route may outlast the battle.

**Hold position** stops the squad immediately, even while exposed. **Seek cover** sends it to the nearest available roadside position. Squads deploy shields in half a second. Cover reduces direct hull damage by 40%. Warheads and trampling bypass cover. Moving teams can pass through one another. Each team shares one launcher, shield and damage record.

Close orders to continue. A battle that was already paused stays paused. **Edit layout** ends this run after confirmation and restores the starting setup. **Edit deployment** does the same from results. Replay restarts from the original seed without recording your manual orders.

## Street routes in Build 12

In **Squad orders**, select one or more moving teams. Once the simulation confirms the destination, the map draws estimated street routes to the cover positions that the teams reserved. The strip below the map shows distance, time to cover and remaining battle time. For a group the longest route and slowest arrival can belong to different teams. An amber warning flags a late arrival.

Estimates use current speed, detours and a half-second allowance for deploying cover. A later hit can delay a squad. **Hold position** cancels its move. **Seek cover** lets the simulation choose nearby cover without an explicit player destination.

## Performance limits

Each deployment allows **96 ground units**, including up to **48 four-person Marine squads**, **12 Aurora towers** and **32 of each other type**. All rover variants share one limit of 32 and both Marine variants share the 48-squad limit. Ground vehicles remain at their chosen positions. The renderer prioritizes the watched team among four detailed squads. Other nearby teams share a simpler batched model. Navigation runs on new orders. The orders panel reuses a cached city map and suspends the underlying 3D draw while paused.

## Ideas worth testing

1. **Before and after.** Drag a time slider over the last battle to see which blocks fell, which teams lost sight of a target and when each battery stopped firing. Select a loss to jump from the map to its last few seconds in Battle Cam.
2. **View from here.** Drop a temporary street camera anywhere. A height ruler and outlines for a person, a tower, a destroyer and a capital show the scale before launching.
3. **Two runs, one change.** Save a baseline. Move a group, repeat the same invasion and compare evacuation flights, time held, losses and frame times.
4. **Change the objective.** Defence of the terminal, a convoy crossing a bridge, or a damaged battery awaiting repair can share one map and deployment.
5. **Power and repairs.** Optional links to field generators, depots or engineers would give the player a reason to defend buildings. A destroyed link should be visible and recoverable.
6. **Carry a result forward.** A surviving Luna battery could appear as optional support over Earth. Keep standalone battles independent of campaign outcomes.

A future ground war could add opposing infantry, transports and vehicle manoeuvres. Decisions still open include resupply, damage to occupied buildings and which support can carry over from Luna.
