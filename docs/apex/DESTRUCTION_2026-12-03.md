# Hull damage, destruction and plating — 3 Dec 2026

**The owner's request, in their words:** "maximum effort ship design and destruction effects, none of the lego frame fall apart bs, satisfying impacts, damage levels and destruction, not asking for impossible physics engine, just good effects and allow unique and varied destruction animation relevant to each ship type".

**On the reference pack:** none had reached the session when this was written. It arrived later the same day, and its guidance on damage was then applied: wounds are drawn out along the way the blow was going, a drive core going is kept for few deaths, and there is a twelfth death, the hulk. Those changes, with the measured shares, are in `docs/apex/REFERENCE_ATLAS_2026-12-03.md`; where the table in section 2 below gives shares for deaths by guns, that note's table supersedes it.

## What it was

A ship model is five merged meshes (armour, structure, accents, engines, windows). When a hull died, a fireball was drawn and those meshes, or a few boxes cut from them, were flung apart whole and faded. That is the "lego frame": a ship came apart at seams it does not have. A hull that was hurt but alive looked as it did when new, apart from a Reaper's seam glow.

## What it is now

### 1. A hull can be opened (`src/rendering/hullDamage.ts`)

Each hull that is hurt or destroyed near the camera gets its own copy of its plating materials, with a few lines added to their shader. One set of uniforms per hull describes its damage in the hull's own frame:

- **Wounds**: up to eight holes, each a ragged-edged sphere of removed plating, hot at the rim and cooling. (Later the same day: each may be drawn out into a furrow along the blow's line.)
- **Cuts**: up to two planes. Plating on the wrong side of a plane is not drawn. The edge is toothed by noise, and the teeth of the two sides of one cut fit, so two sections of a hull part along one tear line.
- **Burn**: a sphere that eats outward from a point (a drive space on fire, a core breach, a warhead inside).
- **Crumble**: the plating dissolves in flakes at the end of a wreck's life.
- **Char**: patchy soot.
- **Inside**: the hull is drawn double-sided, so a hole shows the inside of the far plating: dark, with a pattern of frames and decks lit by fire.
- **Dead**: running lights, windows and drive glow off.

No geometry is cut and none is made. A model has no interior: what is seen through a hole is the inside face of its shell. That is the limit of the method and it holds up from every angle tried.

### 2. A death is planned (`src/rendering/destruction.ts`)

A plan is worked out when a hull dies, from its type, what killed it, where the blow fell and which way it was going. It is pure and seeded by the ship, so it is the same on every run and can be tested without a renderer.

| Hull | Killed by guns | By a beam | By a warhead inside | Caught in a blast |
| --- | --- | --- | --- | --- |
| Fighter | **Burst** (55 %), or **spiral** (45 %): rolls off its line with the drive lit, trailing fire, then goes | Burst | Burst | Burst |
| Frigate | **Back broken** (62 %): parts where the blow fell, the ends fold away, the stern may cook off. Or **gutted** (38 %): fire takes the stern from inside and one dark hull is left turning | **Sliced** along the beam's own line | **Vaporised**: the middle is gone (about half the hull), the ends thrown clear | **Shattered** in four, across and along |
| Cruiser | **Magazines** (62 %): fires break out one after another away from the blow, then the keel parts in two or three and the middle goes. Or back broken | Sliced, sometimes twice | Vaporised (about a third) | Shattered |
| Carrier | **Hangar cook-off** (70 %): fuel and ordnance go down one flank and the hull splits along its length; the hangar half burns on. Or core breach | Sliced twice | Vaporised (about a quarter) | Shattered |
| Dreadnought | **Core breach** (70 %): discharges along the keel, the lights fail, the drive core goes with a nuclear flash, and the bow and stern are left adrift. Or magazines, in three | Sliced twice | Vaporised (about a quarter) | Shattered |
| Reaper | **Harvester**: its staged death as before (bursts from the hood aft, quickening), each burst now opening the armour; then the limbs come away whole, the body parts across the spine and the core burns out. By a beam, the body parts along the beam | | A larger burn at the strike | |

Every plan also sets how fast the sections part and tumble (from the blow's push and its lever arm about the hull's centre), how hot the tear is and how long it cools, how long each section lasts, which goes on burning and which cooks off.

### 3. Wrecks are the ship (`src/rendering/wrecks.ts`)

A section of a wreck is the ship's own model, drawn with its side of the cuts. A hull that breaks in three is its model drawn three times, each a different part; geometry is shared, nothing is copied. Each section turns about its own centre, cools, sheds embers from its torn edge, may burn (fires open new holes in it), may cook off, and in the end crumbles and is disposed of. At most 40 sections exist at once; beyond that a death falls back to a fireball. Small debris is now thin hot plates, shards and struts, not grey blocks.

### 4. Damage levels on living hulls

Hero hulls (the hundred nearest the camera, fighters excepted) show their state:

| Hull left | Shown |
| --- | --- |
| above 85 % | as new |
| 85 to 60 % | one wound, first scorching |
| 60 to 35 % | three wounds, scorching, fire seen inside |
| 35 to 15 % | five wounds, lights flicker, venting |
| below 15 % | seven wounds, drive falters, heavy venting |

Wounds are where the hull was hit: a hit that takes more than 0.4 % of a hull opens a hole at its point of impact (found by a ray cast against the model, four casts a frame at most), sized by its share of the hull. A beam that dwells on bare plating burns in. Where a hull has lost more than it shows, scars are added to make up the level. A wound cannot grow past a sixth of the hull's length.

### 5. Impacts

A hit on bare hull sprays sparks and shards away from the hull's centre, not back along the shot. A heavy hit adds a white core and plating fragments, and leaves its hole. A nuclear strike lights the hull from inside. The last blow before a hull dies (what it was, where and which way) is kept for 1.2 seconds and decides the death.

### 6. Plating (`src/rendering/plating.ts`)

The design pass. Every non-Reaper hull's armour and structure are divided into plates 25 m by 12 m, laid in courses like brickwork, each a shade off its neighbours and a little rougher or smoother, with a fine seam between. It is a few lines in the shader of materials the fleet already shares, so batched fleets have it too: no geometry, no texture, no draw call. It fades out where a plate is under a few pixels, so distant fleets neither shimmer nor pay. The plates are a fixed size, so they give scale: a frigate is a few plates long and a dreadnought forty. Silhouettes, colours and models are unchanged. Reapers are not plated.

## Cost

- A hull that has never been hurt is drawn exactly as before, with the fleet's shared materials.
- A hurt hero hull: the same draw calls, its own materials.
- A wreck section: the model's draw calls again for the section's life (5 to 30 s by type), 40 sections at most.
- Shader programs: five more in the battle measured below (hulls with damage; classes whose materials ask different things of the shader each need their own). They are compiled in the first frames of a battle by drawing one damaged hull of each class, too small to see, so the first death does not stall a frame. A class that first arrives as a reinforcement was not covered; since 5 Dec it is (`ALL_MODELS_2026-12-05.md`).
- Ray casts for wound placement: four a frame at most.

## Measured

All figures are from software rendering (SwiftShader) in this container. They compare builds; they are not frame rates.

**A battle as fought, nothing staged** (`scripts/destruction-qa.mjs … live`): a custom battle under canon rules, seed 7 (an allied line of dreadnoughts, carriers, cruisers, frigates and fighters against three Reaper capital ships and four destroyers; 134 hulls at the start), the camera 2.2 km from whichever allied hull is worst hurt, the view stepped at 30 frames a second for 60 s of battle. The same battle and seed on the previous commit (`0188d60`) and on this one:

| Battle time | View update, ms (before → now) | Render, ms (before → now) |
| --- | --- | --- |
| 0 to 10 s | 0.43 → 0.45 | 3.3 → 5.8 |
| 10 to 20 s | 0.35 → 0.46 | 54.2 → 54.7 |
| 20 to 30 s | 0.36 → 0.36 | 36.0 → 32.2 |
| 30 to 40 s | 0.27 → 0.38 | 9.0 → 4.7 |
| 40 to 50 s | 0.24 → 0.28 | 20.9 → 21.1 |
| 50 to 60 s | 0.22 → 0.27 | 17.0 → 14.1 |

- The view's update costs about 0.06 ms more a frame. Rendering is the same within the run-to-run spread, apart from the first ten seconds, where the damage programs are compiled (32 programs, 27 before).
- In those 60 s six hulls near the camera were destroyed and drawn torn: one back broken, one gutted, four sliced by beams; ten wreck sections in all, two at once at most, all crumbled and disposed of in their time. One living hull carried five wounds.
- After the first two frames of the battle no shader was compiled. (With one pre-warmed hull of each kind, two more variants were compiled at the first death, a 0.29 s frame here; the pre-warm now draws one hull of each class.)
- **Found, not caused by this change:** both builds have single frames of one to two seconds (up to 3.7 s on the previous commit) at the same moments of this battle (17.7 to 20 s, 29.5 to 30 s, 39.75 s, 49.2 to 50 s, 59.4 to 60 s), with no program compiled and no hull torn in them. A frame that stalled was drawn again at once and took 1 to 2 ms, so the cost is paid once, the first time something is drawn in a state not drawn before, and not by what is on screen. That is how the software renderer builds its drawing routines; a graphics card does the same work in far less time. It has not been checked on one.

**Fleets** (`scripts/frame-benchmark.mjs`, High, bloom off; no hero hulls are hurt in it, so it measures what the change costs when nothing is being destroyed):

| | Previous commit (5 runs) | This build (6 runs) |
| --- | --- | --- |
| 489 ships: view update / render, ms | 0.98 to 1.33 / 0.92 to 1.49 | 0.97 to 1.42 / 0.89 to 1.36 |
| 2,129 ships: view update, ms | 1.55 to 1.94, mean 1.76 | 1.82 to 2.31, mean 2.04 |
| 2,129 ships: render, ms | 0.82 to 1.11, mean 0.97 | 0.99 to 1.31, mean 1.13 |
| Draw calls, 489 / 2,129 ships | 161 / 215 | 161 / 215 |

The runs were taken alternately on a machine whose timing of the unchanged simulation tick varied from 22 to 29 ms between runs. Set against the tick of the same run, the view update at 2,129 ships is about 5 % dearer and the render call about 9 %: 0.1 to 0.3 ms a frame. Draw calls are the same. The likeliest cause is the heavier impacts (more sparks and plating fragments in the air in a battle of that size); it was not isolated. At 489 ships no difference can be told.

**Tests:** `npx tsc --noEmit -p .` clean; unit suite 817 passed (111 files); browser suite 60 passed, the new destruction test among them. There is no ESLint configuration in the repository, so lint was not run.

## Verified, and not

- `tests/destruction.test.ts`: styles by type and cause, the plan is the same for the same ship, sections partition the hull, a beam's cut contains the beam, wreck life cycle and cap, wound merging and its limit, plating.
- `e2e/destruction.spec.ts`, in the real renderer: a cruiser at 30 % shows five wounds; killed by a beam it is `sliced` into at least two sections, each the whole model; the wreck is gone within 30 s; no shader or page error.
- Pictures of every style, staged, in `docs/apex/qa/destruction-20261203/`. `scripts/destruction-qa.mjs` makes them and runs the live battle.
- **Not seen on a graphics card.** Every picture and figure here is from software rendering (SwiftShader), which is not proof of how it looks or runs on hardware.
- Compared with the reference pack's guidance afterwards: see `docs/apex/REFERENCE_ATLAS_2026-12-03.md`.

## Limits

- Only hero hulls are wounded and torn. A hull in a batched fleet far from the camera still dies as a fireball; at that distance it is a few pixels.
- A hull is a shell. A cut shows the inside of the plating, not decks. Very close to a cut on a large hull this reads as a hollow.
- A section is not a rigid body. Sections drift and tumble; they do not collide with each other or with ships.
- Wreck sections do not block fire or sight in the simulation. Nothing in the simulation was changed: damage, survivability and results are as they were.
