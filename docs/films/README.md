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

### The Line Over Earth · long cut

Find it under **Features** at the foot of the War films list. It runs 4:22. The two films there stand apart from the nineteen chapters, so **Play all** never enters them. Use **Record film** for one file.

This is the project's own staging of the muster, built for a long take. Nobody fires for the first 1:50. Seven allied fleets come in one at a time and each takes its own sector of a front about 280 km wide. The opposing screen then arrives opposite all of them at once, and a second wave follows on three axes.

| Clock | What happens | Camera |
| --- | --- | --- |
| 00:00 | The Luna watch and its platforms | Past Earth's limb |
| 00:12 – 01:11 | Seven fleets arrive in turn | A close pass on each flagship, then a wider look at its formation |
| 01:20 | The assembled line | Climb from behind the Seventh Fleet until Earth fills the frame at 01:29 |
| 01:42 | The screen arrives | Reverse the approach |
| 01:47 | Flagship bridge, then the carrier decks | Interior, then a fighter's seat |
| 01:53 | First heavy gun of the allied line | Over the firing ship |
| 02:58 | The second wave | Three axes |
| 04:15 | The line still fighting | Back to the limb |

### Both Wings at Sur’Kesh · manoeuvre film

The second film under **Features**. It runs 4:55, so one recording holds all of it. Eight allied fleets fight seven Reaper fleets over the salarian homeworld, 2189 CE.

Only the opening positions are set. After that each side's [commander](../command.md) fights the battle, and the film names every order on screen as it is given.

![A wing turns in](surkesh-wing.jpg)
![The Reapers send their second line in](surkesh-second-line.jpg)

| Clock | What happens | Camera |
| --- | --- | --- |
| 00:00 | The Union line in front of Sur’Kesh | Past the planet's limb |
| 00:05 | The Special Tasks Group goes wide, then the Huntress wing on the other side | A crossing pass on each |
| 00:14 | First heavy gun of the allied line | Over the firing ship |
| 00:18 | The Republic guard squadron is held in reserve | Crane |
| 00:23 | The Reapers commit their second line | Reverse the approach |
| 00:54 | Both wings turn in and the reserve goes forward | Wide on each formation |
| 01:32 | The Third Fleet falls back to re-form | From behind, as it pulls out |
| 01:40 | Second harvest wave, then the Eighth Fleet at 01:52 | Arrival, then a second wider look |
| 02:50 | Third harvest wave, then the Consensus at 03:00 | The same |
| 03:45 | Last harvest wave, then the Patrol Fleet at 04:00 | The same |
| 04:48 | The battle still being fought | Back to the limb |

Arrival times are fixed. The times of the orders are the commanders' own and shift a little with the seed. On seed 52 they are as above.

- **Blue banner, FLEET COMMAND:** an allied order. Going wide, Held in reserve, Turning in, Reserve committed, Falling back to re-form.
- **Orange banner, HOSTILE MOVEMENT:** a Reaper order. They hold a second line and send it in. They never go round and never fall back.
- **The Reapers' commander places its own waves.** Each leaves FTL off the outer side of the strongest allied formation. Allied waves arrive behind their own line.
- **The film ends with the battle undecided.** On five seeds the allies had more hulls left at the cut every time, and the Reapers were not yet beaten.

#### Fronts

**Fronts** is how fleets now choose their fight in every battle: films, the campaign and custom battles.

- **Each fleet takes the enemy formation nearest its own sector.** A formation that already has enough allied strength against it is left to the fleets in reach. This applies when a side has two or more fleets and faces two or more formations. With one fleet, or one formation opposite, nothing is divided and the battle runs as it did before.
- **A garrison stays with its platforms.** A garrison is a fleet in which at least a quarter of the hulls are fixed defences. It used to advance once contact was made. It still goes out if nothing means to attack it, or if it is the only fleet of its side and the enemy stands off for 20 seconds.
- **A garrison's fighters take targets no more than 2 km past the foremost platform.** They no longer fly out into the lanes the platforms are firing down.
- **A fleet on a long run in keeps its speed while it climbs to its altitude lane.** It used to crawl in behind the battle.

A battle can ask for the older behaviour by setting `engagement` to `massed` in its world state.

Each side also has a commander of its own that assigns flanks and reserves and places the enemy's reinforcements. See [Fleet command](../command.md).

Measured on seed 52, by the share of each fleet's hulls that fired during its film:

| Film | Fleet | Before | Now |
| --- | --- | --- | --- |
| The Fleets Arrive | Geth Consensus | 96% | 100% |
| The Fleets Arrive | Shield · Alliance line | 0% | 50% |
| The Fleets Arrive | Asari Second Fleet | 5% | 14% |
| The Fleets Arrive | Sword · vanguard | 86% | 51% |
| Mars | Red fleet | 0% | 59% |
| Klendagon | Yard garrison | 44% | 0% |
| The Line Over Earth | all nine allied fleets | 88–100% | 88–100% |

The Klendagon yard is the cost of the garrison rule: its escorts now stay at the yard, and the 81-second film ends before the fight reaches them. The other films with three or more fleets measured the same before and after. The Second Defence of Earth, at 12,351 ships, was not measured.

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

The long cut has its own tests: no shot before the screen arrives, every allied fleet firing, garrison fighters behind the platform line, the reveal on its mark and a cut to each arrival. Its picture was checked on sampled frames from software WebGL, not on a full recorded take.

Automated coverage checks all chapter rosters, eight arrival subjects under batched updates, the two Earth fleet totals and a directed deployment against the same undirected simulation. Recorder tests include failed encoders, interrupted tracks, mute and resume, repeated takes and export boundaries.

Local Chromium used software WebGL. A separate 5758 × 3241 encoder test produced decodable 3840 × 2160 video with Opus audio. In-game playback and exports were checked at smaller sizes. These checks establish functionality. They do not measure RTX 5090 recording speed or reproduce every Windows codec combination. The gallery uses frames rendered by the simulator.
