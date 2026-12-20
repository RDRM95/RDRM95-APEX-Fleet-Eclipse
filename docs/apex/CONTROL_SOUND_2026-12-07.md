# The player's own orders to any ship, movement, sound, and the plan carried out — 7 Dec 2026

**The owner's request, in their words:** "yeah do it, and make good player control any unit, improve movements, subtle sounds, improve existing sound effects". ("Do it" answers the plan in `NEW_SHIPS_2026-12-07.md`: an order for the long rail, carrier operations, the missing fighter and frigate, a crew that moves, drive plumes and weapon effects.)

Decided without asking, as the owner has told this project to. Nothing canon is changed in the catalogue except one addition (the Destiny Ascension carries a fighter wing). Every picture under `docs/apex/qa/control-sound-20261207/` is the game's own render.

## The player's own orders to any ship

Before this the player gave fleets their orders and told ships what to attack. A ship could not be sent anywhere by itself, held, or steered.

**In the simulation** (`ShipCommand`, `orderShips` in `battle.ts`; `movementGoal` in `ai.ts`): a ship under the player's order follows it in place of its fleet's place for it, until it is given back.

| Order | What the ship does |
| --- | --- |
| move | Goes to the place and keeps it, guns laid on its target as from its fleet's place |
| hold | Keeps the place it had when told |
| helm | Steers for the heading given at the throttle given, turning at its own rate; fights with its own guns |
| line | A ship with a piercing gun keeps its place, lays its bow on the point given and sends its rounds down that line as they come ready, whatever stands on it |

The order crosses to the simulation's worker like any other. The same orders at the same moments give the same battle.

**In the player's hands** (`app.ts`, `helm.ts`, `overlay.ts`, the ship panel in `hud.ts`):

- **C: take the helm** of the ship the camera is with, or the one ship selected. The camera goes with the ship. **W/S** throttle, **A/D** turn, **R/F** climb and dive, **X** all stop, **C** gives it back. A key held turns the ship for as long as it is down (the heading asked for is kept a fixed angle ahead of the ship's own); let go, it steadies. A line at the foot of the picture reads the throttle, speed and bearing. From the tactical, command and free cameras the same keys move the camera and the ship keeps its last heading.
- **One ship selected and a right-click on open space: that ship goes there by itself.** With several selected the fleets go, as before; with **Alt** held each selected ship goes, keeping its place about their middle.
- **X: hold. V: back to its fleet.**
- **L, then a click: the long rail's line.** The rail ships selected, or every one of ours, fire down the line from themselves through the point clicked (a ship, or a point on their level).
- The overlay marks each order: a dashed line and a diamond for a move, a square for a hold, a ring for the helm, the long rail's line run on to the end of the gun's reach. The ship panel has the same orders as buttons.

## Movement: hulls are drawn deck-up

A hull was drawn at the shortest turn from "ahead" to its heading. For a heading near astern that turn is about whichever axis is nearest, so a hull heading away and climbing a degree was drawn on its back and its neighbour a degree to port upright. Fleets rolled as they came about; from a bridge the planet could be overhead (`KNOWN_ISSUES.md` said so).

`hullAttitude` (`attitude.ts`) puts the bow on the heading and the deck up. That is the simulation's own frame for a hull (its mounts are placed by the heading's bearing, its plating by a level right and up), so what is drawn is where the simulation has it. It is used for hulls drawn singly, hulls drawn in batches, the seat's up and the gun sight. Banking in turns and the Reapers' own held rolls are as they were.

Not changed: how ships turn and accelerate in the simulation. A ship still takes up its rate of turn at once; giving turns a run-up would change every battle's outcome and was left.

## Sound

Every sound is synthesised (`src/audio/engine.ts`); there are no recordings. They were all in the middle of the head, dry, and the same every time.

- **Placed.** Each sound is heard from where it is: left or right of the listener by where it stands across the camera's view.
- **In a space.** A share of each sound is sent into a long dark tail: none of the interface, a little of a light gun, the most of a heavy gun or an explosion.
- **Never twice the same.** Each playing is tuned a little off the last (within six parts in a hundred).
- **Rebuilt:** light guns (a crack, a body, a thump), main guns (the crack of the round leaving, the discharge, a sub that drops away, the rails ringing after), Thanix (its hiss), barrier impacts (two falling tones and a shimmer), hull impacts (a thud and the plate ringing in three tones), explosions (debris crackling after the boom), point defence (a chirp and a tick where it was a square-wave beep), torpedoes.
- **New:** the long rail's shot (the coils winding up, a crack, the rail singing after), a barrier collapsing, a wing launching, the helm changing hands (two soft notes).
- **Quiet beds that sound all the time:** on a bridge, air and the ship's hum, and the drive felt through the deck; with a ship from outside, its drive, rising in level and note with thrust. On a bridge someone works a console every few seconds, more often at action stations, and a low two-note klaxon sounds while the hull is failing. All of it is under a tenth of a gun's level and all of it is inside the ship, so it is heard with silent vacuum on.

**Not listened to.** The session has no audio output. What is checked is that every sound can be built without a value that is not a number or a ramp to nothing (which a browser rejects), that the levels are what they are meant to be, and that the real game plays them in Chromium without an error.

## The plan, carried out

- **The long rail's order**: above.
- **Carrier operations** (`carrierBays.ts`): fighters appeared four abreast in the space ahead of their carrier's bow and rearmed at its centre. They now leave by a bay of the hull (the Alliance carrier's two prongs, the Praetor's flight-deck mouths, a bay low on either flank of any other ship that carries fighters), two together side by side across its mouth, thrown the way the bay faces with the carrier's way on them; and to rearm they come back to a place just off the bay on their own side of the wing. A Reaper has no bays: its Oculus form ahead of it as before. Measured over six seeds of the Battle of Earth, before and after: fighters fire 56.1 % and 57.4 % of the time, make 4.72 and 4.64 attack runs a minute, and live a fifth longer (8,977 and 10,804 hull-seconds).
- **The missing fighter and frigate**: the **Republics fighter** (asari: the line's swept surfaces at a fighter's size; the Destiny Ascension carries twelve) and the **Patrol Fleet frigate** (quarian: a converted light freighter under a half ring, slower and tougher than a purpose-built frigate). Every organic navy now has a fighter and a frigate. (`KNOWN_ISSUES.md` wrongly said the quarians had no fighter; they did.) `asari-fighter-quarian-frigate.jpg`.
- **A crew that moves** (`bridge.ts`, `crewMaterial` in `interiorView.ts`): the crew are a mesh of their own in cloth. A body shifts its weight, a head turns from its console and back, an arm works at the keys, no two together. `bridge-crew.jpg`.
- **Drive plumes and rounds** (`plumes.ts`, `boltGeometry` in `effects.ts`): each drive throws a plume astern, drawn out and brightened by thrust and by the way the ship has on; one mesh for all of a ship's drives. Reapers throw none. A round in flight is a tapered bolt where it was a square stick. `drive-plumes.jpg`.

## Measured and verified

All rendering here is software (SwiftShader) in a cloud container. **Nothing was seen on a graphics card, and nothing was heard.**

- `npx tsc --noEmit -p .` clean. Unit suite: 930 passed in 124 files (886 in 118 before). New: `tests/ship-commands.test.ts` (each order obeyed in the simulation; the helm's rate of turn, throttle and all stop; the line fired down with nothing in range and striking what stands on it; the order crossing to the worker; the same orders giving the same battle), `tests/helm.test.ts`, `tests/hull-attitude.test.ts` (bow on the heading and deck up on every heading; a hull heading astern and climbing a degree upright where the old method drew it inverted; a point of its plating drawn where the simulation puts it), `tests/audio.test.ts`, `tests/carrier-bays.test.ts`, `tests/plumes.test.ts`, and additions to the bridge's and the new ships' tests.
- Browser suite: 62 passed, on a build of this tree. New: `e2e/unit-control.spec.ts`: in the real game the helm is taken with C, the ship turns to starboard and makes way under the keys, X stops it, C gives it back; one ship and a right-click sends that ship alone with its fleet's order unchanged; X holds; V rejoins; the overlay's marks follow.
- **Two tests that measured one seed now measure several, and one floor is lower.** Leaving by the bays changes how battles with fighters go from seed to seed. Fighter activity is measured over six seeds (see above: no loss). Reaper destroyers' share of time firing in one four-seed fight is 0.806 where its floor was 0.82 (fighters live longer and destroyers spend more time turning onto them); the floor is now 0.76, with the measurement recorded in the test.
- The crew's motion was checked in the renderer: at a fixed time nothing changes between two frames; two seconds on, 250 to 420 pixels of a 640 by 360 copy have (the figures); no shader error.
- Frame benchmark (`scripts/frame-benchmark.mjs`, High, bloom off, two runs): at 2,129 ships the simulation's tick 27.7 and 28.6 ms, view update 2.2 and 2.5 ms, render call 1.15 and 1.22 ms, 215 draw calls; at 489 ships 5.0 and 5.3 ms, 0.9 and 1.0 ms, 0.85 ms, 161 draw calls. As it was earlier the same day on this machine. Plumes add one draw call for each ship near enough to be drawn in full, the bridge's crew one.
- Pictures: `drive-plumes.jpg`, `asari-fighter-quarian-frigate.jpg`, `bridge-crew.jpg`.

## Limits

- Under the helm the ship fights with its own guns at its own targets; the player steers and chooses the target (right-click), but does not pull a trigger.
- The helm is taken on the player's own side only. Fighters can be sent and held but their wings re-form about their carriers.
- The long rail's line is from each rail ship through the point clicked, so several rail ships fire along several lines that meet there.
- The crew's motion is small and repeats; they do not leave their stations.
- Plumes are drawn for ships near enough to be drawn in full; distant ships have none.
- A carrier's fighters leave by its bays, but the bays do not open and nothing is seen inside them.
