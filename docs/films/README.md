# Successful Refuse · Eclipse 04

Open **War films** on the first screen. **The Fleets Arrive** is selected. Use **Watch chapter** for a 66-second run at normal simulation speed. **Record chapter** starts a new run and saves one film at the end. **Play all 19** starts at the Citadel. The **1800s / Prologue** button explains the point of divergence.

![Seventh Fleet arrives over Earth](relief.jpg)

## Direct a take

- **Seed 52** gives the opening used in this gallery. The seed fixes the battle's random choices. Camera timing can differ with frame delivery and worker batching.
- **Film titles** controls the location, year, contact and story captions in the exported picture. Keep it off for footage you intend to caption yourself.
- In Theatre, move the mouse to see the controls. Press **Shift + I** to start or stop a recording. **War films** ends the screening and returns to the library. Select **Save shot log** for JSON containing simulation times, shot types and subjects from a fleet chapter.
- Choose **Take command** to play an engagement without the film's time limit. At Bahak choose **Time the intercept**. A screening gives the historical account and never awards a campaign win.

### The Fleets Arrive

The camera follows ships as they actually enter the simulation. The opening looks past the watch over Earth's limb. Then eight arrivals change the scale and direction of the action. These are original APEX compositions.

| Clock | Subject | Camera |
| --- | --- | --- |
| 00:05 | Normandy leads Sword | Pass beneath the bow |
| 00:11 | Turian Seventh Fleet | Wide formation reveal |
| 00:16 | Salarian First Fleet | Crossing shot |
| 00:21 | Quarian Heavy Fleet | Low pass |
| 00:25 | Geth Consensus | Formation approach |
| 00:31 | Destiny Ascension | Crane over the flank |
| 00:39 | Alliance Titan | Bow pass |
| 00:49 | Reaper counterstroke | Reverse the approach |

![Asari Second Fleet at the limb](ascension.jpg)
![The counterstroke](counterstroke.jpg)

## Continuity

Javik's nineteenth-century awakening, extended lifespan, early warning and the Alliance's later planning are APEX assumptions. The campaign follows a conventional war with no Crucible. The films retain the existing campaign's 2195 date for the last defence. The epilogue describes this timeline. Live combat can end differently. A chapter can close while its battle is still going.

| Act | Chapters |
| --- | --- |
| I · The warning | Citadel, Omega 4, Bahak |
| II · Holding the line | Khar’shan, Arcturus, First Defence of Earth, Mars, Palaven, Menae, Rannoch |
| III · The long war | Horizon, Thessia, Omega, Titan Line, Klendagon, the Normandy patrol |
| IV · All routes to Sol | Charon, The Fleets Arrive, Second Defence of Earth |

At Bahak, Aratoht is clear and the relay is the target of a timed asteroid impact. The first wave leaves FTL twenty seconds into the sequence. The relay detonates 2.5 seconds later. In the APEX story this destroys a quarter of the Reaper armada and buys six months.

The last chapter keeps 5,694 Alliance ships, 3,551 Black Fleet reinforcements, 1,601 Reapers in the first wave and 1,505 in the second. The Black Fleet arrives at 70 seconds and Harbinger at 115. The 12,351 total counts assigned vessels before hangar launches. Directors react to real arrivals, losses and firing events. They do not decide which ships survive.

## Three new orbits

The game renders these environments in 3D. Mars uses an illustrative surface. Phobos, Palaven and the station provide landmarks for close passes and orbital shots. The orbital atlas includes three viewpoints per location.

| Mars and Phobos | Menae under Palaven | Arcturus shipyard |
| --- | --- | --- |
| ![Phobos](mars.jpg) | ![Menae](menae.jpg) | ![Arcturus](arcturus.jpg) |

## Check the capture before a long take

1. Keep the tab in front. Start recording and check that the Stop clock advances. Wait ten seconds, stop, open the file and check the picture and game audio.
2. Expect MP4 or WebM according to browser support. Oversized pictures are fitted into even dimensions up to 4K. The renderer keeps your original supersampling. On a failed start the recorder can retry at 30 fps and then at up to 1080p. A retry may miss the first moment of a scene.
3. Hiding the tab or losing the WebGL context can finish a take. Limits are five minutes and roughly 512 MiB. Long chapters have an encoding budget for normal speed. A slow run, pauses or variable compression can still reach the limit. The recording uses game sound only. Add your own licensed soundtrack in the edit.

## Verification and limits

Automated coverage checks all chapter rosters, eight arrival subjects under batched updates, the two Earth fleet totals and a directed deployment against the same undirected simulation. Recorder tests include failed encoders, interrupted tracks, mute and resume, repeated takes and export boundaries.

Local Chromium used software WebGL. A separate 5758 × 3241 encoder test produced decodable 3840 × 2160 video with Opus audio. In-game playback and exports were checked at smaller sizes. These checks establish functionality. They do not measure RTX 5090 recording speed or reproduce every Windows codec combination. The gallery uses frames rendered by the simulator.
