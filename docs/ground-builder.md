# APEX Fleet · Ground builder proposal

Build 09 has six fortified Marine positions per sector preset. The editor below is a proposal for the next build. The existing Vancouver presets would stay playable.

## First session

Choose Vancouver in Fleet Builder. Load the West End plan or start empty. The same view lets you pan from the harbour to a block, select one emplacement or a whole formation, and preview the layout from street level. Press **Test** to start a disposable copy of the battle. **Back to plan** restores the exact deployment, camera and seed.

| Feature | What it would let you do |
| --- | --- |
| Unit palette | Mix squads, hover armour, bastions, artillery, silos, HADES launchers and Aurora towers. Set facing, group and name, with the active timeline shown. |
| Free placement | Drag, rotate, duplicate or mirror a selection. Optional snapping to roads and platforms helps with small teams. Show the entire footprint, including gun clearance. Undo and redo work on a group as one edit. |
| Draw a line | Drag a line along several blocks and choose an interval or unit count. Preview the result before placing it. Move each unit freely afterwards. |
| Save a formation | Save a group independently of the map. When stamping it elsewhere, mark blocked positions and offer a nearest-clear alternative. Never move placements silently. |
| Ground and fleet layers | Show terrain, ground, air and orbit separately or together. Keep the same position when changing layers. Align a relief wave with an evacuation or a landing. |
| Scenario controls | Choose arrivals, landing zones, evacuation goals and which side to command. Save the seed with the layout. Offer an optional point budget alongside an unrestricted sandbox. |

## Ideas worth testing

1. **Before and after.** Drag a time slider over the last battle to see which blocks fell, which teams lost sight of a target and when each battery stopped firing. Select a loss to jump from the map to its last few seconds in Battle Cam.
2. **View from here.** Drop a temporary street camera anywhere. A height ruler and outlines for a person, a tower, a destroyer and a capital show the scale before launching.
3. **Two runs, one change.** Save a baseline. Move a group, repeat the same invasion and compare evacuation flights, time held, losses and frame times.
4. **Change the objective.** Defence of the terminal, a convoy crossing a bridge, or a damaged battery awaiting repair can share one map and deployment.
5. **Power and repairs.** Optional links to field generators, depots or engineers would give the player a reason to defend buildings. A destroyed link should be visible and recoverable.
6. **Carry a result forward.** A surviving Luna battery could appear as optional support over Earth. Keep standalone battles independent of campaign outcomes.

## Scale and performance

Keep Vancouver in city kilometres. A 1.8 m observer, a 14 m squad position, a 160 m destroyer and a 2 km capital share the same world scale. Increase far-map marker size independently of model size. Use terrain and roads for placement clearance. Let artists choose a small set of lighting and cloud presets per map. Keep environmental detail cosmetic unless weather rules are enabled later.

Simulate teams as groups. Draw close poses only where they can be seen. Cache placement checks and refresh affected tiles after an edit. Use a preview counter for simulated groups and visible detail. Compare the same camera path and seed with and without troops. Record median frame time, slow-frame percentiles, worst frame, draw calls and simulation speed.

## Decisions to settle before expanding combat

- Free placement alone or an optional line tool alongside it.
- Fixed positions, squad movement between cover, or a larger ground war with enemy infantry and transports.
- Sandbox limits, optional fleet points, or a supply system with resupply and repair.
- Which effects should change combat outcomes, especially buildings blocking fire, weather and cross-map support.
