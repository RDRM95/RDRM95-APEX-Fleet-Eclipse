# The bridge as a combat information centre, what is seen from a seat, the lights and the sky — 7 Dec 2026

**The owner's requests, in their words:**

- "cockpit cams have glitch, clip artifacts, , looking for more impressive everything, more polished, professional"
- "bride view looks terrible, give a proper mass effect bridge, tech and CIC"
- "no bars on the window, looks sloppy, something better, like a cool tactical display, different ti tge hud one"

This replaces the room of 25 Nov (`BRIDGE_INTERIOR_2026-11-25.md`). What that note says about where the bridge stands on its hull, how it is drawn in a pass of its own, and how its lamps answer the ship still holds; the room itself is new. Nothing in the simulation is changed. Every picture under `docs/apex/qa/bridge-cic-20261207/` is the game's own render.

## Why the old room looked wrong

Looked at as the owner saw it (`before.jpg`): pale blue-grey walls like painted plastic; thin bars across glass on every side and overhead, so it read as a greenhouse; nobody aboard; small flat screens at the foot of the picture; and the ship's own bow through the glass as a white slab with nothing on it.

## The room now (`src/rendering/interior/bridge.ts`, `bridgeSpec.ts`)

A combat information centre in the manner of the games: dark plating, lit by what the crew work at.

- **An upper deck and a pit.** The commanding officer stands on the upper deck at a low console with haptic boards, a display at either hand (the ship's state to port, the target to starboard). Ahead and 1 to 1.2 m below is the pit.
- **The tactical plot.** A projector stands in the pit before the commanding officer; the plot hangs in the air over it, leaned toward the eye, 1.7 to 2 m across, with a band of figures running round its edge and the projector's light rising under it. It is the same plot as before (turned to the bow, every contact in range, the target boxed), now the centre of the room.
- **The helm** sits either side of the plot under the windows, two seats, each with its display (helm; batteries) hanging in the air between it and the glass.
- **Officers' stations** along either bow in the pit: a console against the wall, a display in the air over it, an officer standing at it, head and shoulders against the window.
- **Crew stations** down both walls of the upper deck (one to three a side by the size of ship): desk, tall display, seat, someone in it.
- **Crew.** Six aboard a frigate, ten a cruiser, twelve a dreadnought, in the navy's colour. A geth bridge has no one aboard and no chairs.
- **Structure.** Walls upright to a knee and leaning in above it; frames (post, haunch, beam) at every bay; strip lights under the beams, along the knee and down the ceiling; conduit; a door aft with its lock in the air before it; lit edges to the deck and steps.
- **Seven navies** keep their own colours (Alliance amber and blue; turian cyan; asari violet; salarian green; quarian; geth; Cerberus white, black and orange), and three sizes of room. All paints are darker than they were.

## The windows: no bars, and a tactical display on the glass

One sweep of glass round the bow, from the sill to a deep beam under the ceiling. Nothing crosses it: no bar, no post at the corners where the glass across the bow meets the glass of either bow, nothing overhead. The ship's name is on the beam.

The glass is smoked (it takes about a third of what is behind it), so that what hangs in the air before it is read against it.

**The glass across the bow carries a tactical display** (`paintDisplay` in `instruments.ts`). It is the bridge's own instrument, drawn in the bridge's inks, and it is not the HUD's overlay:

- **A strip of bearings** along the head of the glass. Each figure stands where that bearing is seen, so the strip is a scale laid on the view. Under it **every contact ahead is marked where it is seen through the glass below**: friends as the plot shows them, hostiles as red diamonds, larger for heavier ships. The target is bracketed with its range under it; if it is off the glass, an arrow at that end of the strip says so.
- **The boresight** at the eye's level, where the main battery lies along the bow, ringed by the battery's reload: the ring fills as the gun charges and holds when it is ready.
- **Range to the target** on a ladder at the port edge (each step roughly as far again, 1 to 500 km) and **rate of closing** on a ladder at the starboard edge.
- Speed and climb beside the boresight, both sides' numbers within the plot's range, the ship's condition when it is not steady.

The HUD's own labels are still cut to the windows as before; its flat reticle is not drawn on a modelled bridge, since the glass now carries the boresight.

## What was wrong from a seat, and is fixed

| Fault | Cause | Now |
| --- | --- | --- |
| The ship's own deck was a white glare through the windows | Not the sun. Seen along its length a hull mirrors the lamps of the neutral surroundings every hull is lit by, at full strength | The surroundings are turned down while the camera is in a seat (`SEAT_ENVIRONMENT` in `battleView.ts`). The deck shows its plating |
| A pale ball filling the picture ahead of a frigate's bridge | A missile is drawn as a point of light 53 m across; leaving the ship's own tubes it was 20 m from the camera | A missile is never drawn wider than a fixed small angle from the camera (`missileScale` in `effects.ts`); far off it is as it was |
| The ship's name and the target written across the Camera panel | The cockpit overlay's title sat at a fixed height | It clears the panel; on a modelled bridge it is not shown (the room shows both) |
| The picture's own reticle over the display's boresight | Two reticles | The flat one is hidden on a modelled bridge |

## Hulls lit to show their form

The battle's lights were a sun of 2.6 with fills that together came to four fifths of it (a sky light of 0.7, an ambient of 0.45 and a fill of 0.9 riding with the camera), so a pale hull was near white from every side. The sun is now 2.3 and the fills 0.4, 0.25 and 0.45: a hull has a lit side and a shaded one. Dark hulls (Reaper, geth) were checked and still read (`outside-four-navies.jpg`).

## The sky and the sun

- **The sky** (`makeGalaxyBand`, `paintSky` in `environment.ts`) was painted by its place on the map a sphere is wrapped in, so toward the sphere's poles it was drawn out into long streaks down the picture (they are in every earlier picture of open space), and it had a seam. It is now painted by the way each point of the sky faces: the galaxy's band with dark dust lanes across it and a brighter, warmer core, and two faint clouds of gas off the band. Same size of texture, same brightness overall.
- **The sun** was a glow that fell away slowly, which showed as a flat pale disc. It is a small hard core, a glow that falls away fast, and fine rays.
- `sky-before-after.jpg`: the old sky above (the streaks), the new below from two sides, with the sun.
- `tests/sky.test.ts`: every colour finite; no seam; one colour all the way round close to a pole; a band round the equator, brightest toward its core.

## Measured and verified

All rendering here is software (SwiftShader) in a cloud container. **Nothing was seen on a graphics card.**

- `npx tsc --noEmit -p .` clean. Unit suite: 863 passed in 116 files (851 in 114 at the last note). `tests/bridge-interior.test.ts` is rewritten for the new room: seven meshes, every instrument, the crew counted, no bar or post anywhere across the bow from the eye's level upward, every hand-built panel with sound normals; the display's marks are checked to stand where a bearing is seen through the display's own pane, and its contents are checked on a canvas that records what is drawn; `missileScale` is checked near and far.
- Browser suite: 61 passed, on a build of this tree. `e2e/bridge-interior.spec.ts` now also checks in the real game that the room is crewed, that the display on the glass has been painted (lines and figures: between 1 % and 20 % of it), that the flat reticle is hidden on a modelled bridge and back without one, and that the surroundings are turned down in a seat.
- **Cost of the room** (a flag bridge, 1920 by 1080, a battle of 228 ships): seven draw calls and 8,780 triangles (six and about 2,900 before). Both canvases together repaint in 0.57 ms, eight times a second, so under 5 ms in each second. Nothing is drawn or painted when the camera is not on a bridge.
- Frame benchmark (`scripts/frame-benchmark.mjs`, High, bloom off, an Alliance line against Reapers): at 2,129 ships the view update took 1.64 ms and the render call 0.92 ms in 215 draw calls and 2.90 M triangles; at 489 ships 1.34 ms and 1.39 ms in 161 draw calls. As on 5 Dec within the spread: the lights' strengths cost nothing.
- The sky is painted once at the start of a battle. Starting a battle took 771 to 814 ms in all here with the new sky (software rendering, one core); the sky's share is its 0.5 million points of noise, three readings each where there was one.
- Pictures: `before-after.jpg` (the old room above, the new below, the same ship and moment); `alliance-dreadnought-ahead.jpg`; `alliance-dreadnought-glances.jpg` (the head turned to port, to starboard, up, down); `navies-and-sizes.jpg` (an Alliance frigate, a turian cruiser, an asari dreadnought, a geth cruiser, a Cerberus cruiser, a quarian cruiser); `outside-four-navies.jpg` (the new lights on pale and dark hulls).

## Limits

- The crew are simple figures and do not move. All navies share one figure.
- The display on the glass marks bearings truly while the ship is level; in a hard roll a mark is off by the roll. It marks contacts within the plot's range, not the whole battle.
- The glass of either bow carries no display; only the glass across the bow does.
- The asari hulls are glossy and still show a bright sheen on the deck ahead in sunlight.
- Fighters and Reapers keep their flat canopy and optic.
