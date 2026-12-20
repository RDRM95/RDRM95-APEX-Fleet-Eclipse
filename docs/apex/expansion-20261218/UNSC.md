# UNSC: the human navy fleshed out (18 Dec 2026)

Owner's request: "Halo Ships, shape, references, weapons, unique sounds, and weapons effect as its totally
different universe to mass effect, and flesh our their ships and types too".

This is the UNSC's ships, craft and weapons. The Covenant's, and the look and sound of both sides' weapons, are
other packages. The UNSC had two classes (Marathon, Infinity). It now has fourteen: twelve are new.

- Data: `src/data/haloUnsc.ts` (ten weapons, twelve classes)
- Models: `src/rendering/ships/haloUnsc.ts` (twelve builders)
- Tests: `tests/halo-unsc.test.ts` (26 tests)
- Pictures of every hull as the game draws it: `docs/apex/qa/unsc-20261218/`

Everything here exists only under crossover rules. Every class and weapon is `AU_MODIFIED`; strict lore excludes
them all and refuses a battle that fields one (tested).

## What it rests on

Three kinds of fact, kept apart in every entry's provenance note:

1. **The owner's reference atlas** (`APEX_Ship_Reference_Atlas_v2`): class names, lengths, the armament families
   each class carries, and the pictures the models are built from. Each class's note gives its catalogue id
   (`Atlas HALO-0xx`) and each model's comment gives the picture ids. The atlas labels its lengths "secondary wiki
   transcription", and they are labelled so here. None of its pictures is in the repository.
2. **Recollection, not checked against a source.** This machine cannot reach Halopedia, and the atlas's armament
   field "is an index, not a complete weapon count". So how many of each weapon a class carries, and the facts
   listed below, are from memory of the setting. Each says so in its note, in the words "from recollection; not
   checked against a source", so that they can be found and corrected.
3. **The simulator's own figures.** The atlas "deliberately supplies no universal Halo-to-Mass-Effect damage
   multiplier". Every combat number is sized against the UNSC and Covenant classes that were already here, and
   was then measured (below). Every weapon's note ends "The simulator's choice".

### Recalled and unverified, for the owner's research to confirm or correct

| What | Where it is used |
| --- | --- |
| The Longsword is 64 m long (the atlas gives no length) and carries a cannon and ASGM-10 missiles | `unsc_longsword` and its two weapons |
| The Halberd carries two MACs | `unsc_halberd` |
| The Epoch carries two MACs and its strike craft are Longswords | `unsc_epoch` |
| The Vindication carries MACs at all (the atlas lists only Archers and point defence for it) | `unsc_vindication` |
| The Autumn and Vindication carry a "heavy coil" MAC heavier than the Marathon's | `unsc_mac_heavy_coil` |
| The Autumn class, being post-war, has energy shields | `unsc_autumn` (the only new class with a shield) |
| Prowlers lay nuclear mines called HORNET and carry light lasers | `unsc_sahara`, `unsc_hornet_mine` |
| The Halcyon's name for being under-gunned and very hard to kill | `unsc_halcyon`'s figures |
| How many Archer pods, Shiva warheads and point-defence mounts each class has | every class |
| The Stalwart's lower bow is two prongs side by side | its model (a reading of HALOIMG-135) |

## The classes

| Class | id | Role | Length m | Hull | Armour | Shield | Speed | Turn °/s | Signature | ECM | Points | Weapons |
| --- | --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- |
| GA-TL1 Longsword interceptor | `unsc_longsword` | fighter | 64 | 90 | 2 | 0 | 3.2 | 80 | 0.1 | 0.1 | 9 | 2 × unsc_longsword_cannon, 1 × unsc_longsword_missile |
| Stalwart-class light frigate | `unsc_stalwart` | frigate | 478 | 1900 | 65 | 0 | 1.1 | 14 | 0.82 | 0.15 | 230 | 1 × unsc_mac_frigate, 2 × unsc_archer_pod, 4 × crossover_point_defence |
| Charon-class light frigate | `unsc_charon` | frigate | 490 | 2000 | 70 | 0 | 1.05 | 13 | 0.85 | 0.15 | 210 | 1 × unsc_mac_frigate, 2 × unsc_archer_pod, 2 × crossover_point_defence |
| Paris-class heavy frigate | `unsc_paris` | frigate | 535 | 2700 | 95 | 0 | 1 | 12 | 0.9 | 0.15 | 310 | 1 × unsc_mac_frigate, 4 × unsc_archer_pod, 1 × unsc_shiva, 3 × crossover_point_defence |
| Halberd-class light destroyer | `unsc_halberd` | frigate | 485 | 3100 | 125 | 0 | 0.98 | 11 | 0.85 | 0.15 | 400 | 2 × unsc_mac_destroyer, 4 × unsc_archer_pod, 1 × unsc_shiva, 2 × crossover_point_defence |
| Sahara-class heavy prowler | `unsc_sahara` | frigate | 281 | 1000 | 30 | 0 | 1.45 | 20 | 0.13 | 0.6 | 230 | 2 × unsc_hornet_mine, 1 × crossover_point_defence |
| Halcyon-class light cruiser | `unsc_halcyon` | cruiser | 1170.63 | 13500 | 105 | 0 | 0.6 | 4.2 | 1.9 | 0.15 | 720 | 1 × unsc_mac_light_cruiser, 4 × unsc_archer, 1 × unsc_shiva, 4 × crossover_point_defence |
| Autumn-class heavy cruiser | `unsc_autumn` | cruiser | 1425 | 16500 | 170 | 9000 | 0.7 | 4.8 | 2.1 | 0.2 | 1150 | 1 × unsc_mac_heavy_coil, 6 × unsc_archer, 6 × crossover_point_defence |
| Vindication-class light battleship | `unsc_vindication` | dreadnought | 1580 | 24000 | 230 | 0 | 0.55 | 3.4 | 2.4 | 0.18 | 1500 | 2 × unsc_mac_heavy_coil, 10 × unsc_archer, 2 × unsc_shiva, 8 × crossover_point_defence |
| Orion-class assault carrier | `unsc_orion` | carrier | 2220 | 27000 | 170 | 0 | 0.5 | 2.8 | 3.1 | 0.18 | 1200 | 10 × unsc_archer, 12 × crossover_point_defence; 20 × unsc_longsword |
| Epoch-class heavy carrier | `unsc_epoch` | carrier | 2563 | 34000 | 190 | 0 | 0.5 | 2.6 | 3.4 | 0.2 | 2000 | 2 × unsc_mac, 8 × unsc_archer, 10 × crossover_point_defence; 24 × unsc_longsword |
| Moncton-class orbital weapon platform | `unsc_moncton` | dreadnought | 536 | 15000 | 240 | 0 | 0 | 4 | 1.6 | 0.1 | 1500 | 1 × unsc_orbital_mac, 8 × crossover_point_defence |

The seven asked for as a minimum are the Charon, Paris, Halberd, Halcyon, Epoch, Longsword and Moncton. The
Stalwart, Autumn, Vindication, Orion and Sahara are the five named as worth doing if they could be done well.

What each is for, and how it differs from its neighbours:

- **Charon** and **Paris** are the same gun on two different ships. A Marathon's round kills a Charon outright and
  does not kill a Paris. The Paris has twice the missiles and a Shiva launcher; the Charon has a hangar.
- **Stalwart** is the lightest and quickest, with the most point defence: an escort.
- **Halberd** is a frigate's length with nearly twice a Charon's armour and two guns. The simulator has no
  destroyer role, so it fights in the screen as a frigate.
- **Sahara** has no gun and almost no armour. It is very hard to see or hit, lays twelve nuclear mines, and has
  nothing else. Its countermeasures (0.6) are kept just under the Cerberus Phantom's and its signature (0.13) just
  over the STG frigate's, because two older tests hold those two to be the extremes of the whole catalogue.
- **Halcyon** is slower, cheaper and worse armed than the Marathon and no easier to kill.
- **Autumn** is the only new class with a shield: 9,000, under a third of a Covenant cruiser's.
- **Vindication** is a ship of the line: two heavy guns, the largest missile battery below a carrier.
- **Orion** has no MAC, because the atlas lists none for it. It fights with its wing and its missiles.
- **Epoch** carries two of the Marathon's guns and twenty-four Longswords.
- **Moncton** cannot move (`maxSpeed 0`, `acceleration 0`). It stays where the formation puts it, turns to bear
  at four degrees a second, and out-reaches every other UNSC gun. Its role is `dreadnought`, since there is no
  role for a station: that puts it in the capital line and under the player's capital volley orders.
- **Longsword** is three times the length of a Mass Effect fighter, slower and less nimble, tougher, unshielded,
  with four anti-ship missiles a sortie to their two torpedoes. Like every fighter it is drawn at twice its length.

## The weapons

| Weapon | id | Damage | Seconds between | Range km | Speed km/s | Penetration | Arc ° | Magazine | Other | Signature |
| --- | --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: | --- | --- |
| UNSC frigate MAC | `unsc_mac_frigate` | 800 | 8 | 62 | 38 | 0.95 | 12 | – | – | mac |
| UNSC destroyer MAC | `unsc_mac_destroyer` | 1000 | 8 | 64 | 38 | 1 | 12 | – | – | mac |
| Halcyon light-cruiser MAC | `unsc_mac_light_cruiser` | 2100 | 10 | 70 | 38 | 1 | 12 | – | – | mac |
| UNSC heavy-coil MAC | `unsc_mac_heavy_coil` | 3400 | 10 | 76 | 42 | 1.15 | 12 | – | – | mac |
| Orbital platform super MAC | `unsc_orbital_mac` | 12000 | 18 | 100 | 60 | 1.6 | 10 | – | – | mac |
| UNSC Archer missile pod, light | `unsc_archer_pod` | 100 | 0.35 | 60 | 5.5 | 0.8 | 360 | 30 | burst of 6, 13 s recovery; missile hp 60 | archer |
| Shiva nuclear missile | `unsc_shiva` | 3200 | 35 | 70 | 4.2 | 1.2 | 360 | 2 | nuclear; overloads shields ×2; missile hp 160 | archer |
| HORNET nuclear mine | `unsc_hornet_mine` | 3000 | 24 | 44 | 2.6 | 1.1 | 360 | 6 | nuclear; overloads shields ×2; missile hp 320 | archer |
| Longsword rotary cannon | `unsc_longsword_cannon` | 8 | 0.25 | 6 | 14 | 0.25 | 20 | – | anti-fighter | – |
| Longsword ASGM-10 missile | `unsc_longsword_missile` | 150 | 12 | 12 | 2.6 | 0.8 | 60 | 4 | missile hp 10 | archer |

For comparison, what was here already and is unchanged: `unsc_mac` (the Marathon's) 2,600 every 9 s at 72 km;
`unsc_super_mac` (the Infinity's) 11,000 every 12 s at 90 km; `unsc_archer` 520 every 9 s, 24 rounds.

- **Each size of ship has its own MAC**, as the atlas asks ("use the class page's actual weapon fit instead of
  assigning one universal MAC"). In order of weight: frigate, destroyer, light cruiser, the Marathon's, heavy
  coil, the Infinity's, the platform's. All are fixed axial guns: a 10 or 12 degree arc, 8 to 18 seconds a round.
- **A light Archer pod fires in salvoes**: six missiles in two seconds, thirteen seconds to bring up the next
  cell, five cells. Until now `burst` was used only by point defence.
- **The Shiva** has `warhead: 'nuclear'` and two rounds a launcher, 35 seconds apart. It overloads a shield as
  the Alliance's nuclear battery does: while the shield is up it stops the whole warhead and loses twice what it
  stopped. That is what the UNSC has against shields.
- **The Longsword's missile, the Shiva and the mine carry the `archer` signature**, so that they are drawn and
  heard as UNSC missiles and not as Mass Effect torpedoes. The cannon has none: it is a small kinetic gun.
- **Not used: `pierce` and `blast`.** A super MAC round that goes on through its target would be in keeping, but
  `pierce` brings the ARTEMIS rail's own tracer, sound and "fire down a line" order with it, and `blast` the
  KRONOS Lance's shockwave. Both are held by tests to be those weapons' alone, and a MAC should not look or sound
  like either. If the owner wants a super MAC to carry through, it needs its own mechanism in the weapons package.

## The models

Every hull is procedural geometry written for this, laid out from the atlas's pictures of that class. Where the
pictures show one or two oblique views (most classes), the sides they do not show are reconstruction in the
manner of the sides they do: this is said on each builder and in the table.

| Model | Atlas pictures | What makes it that class | Reconstruction |
| --- | --- | --- | --- |
| Charon | HALOIMG-101, 102 | two prongs one over the other, twin MAC rails between, a hangar slung under the middle, stern fins | plan, deck, stern |
| Paris | HALOIMG-126, 127, 128 | the same bow; a narrow waist with the bridge on it; slabs of armour standing off the stern, striped; a keel fin. An arrow from above | underside, inner faces of the armour |
| Stalwart | HALOIMG-134, 135 | one long prong over two short ones; a broad squat stern with a drive pod on each quarter; two fins splayed under the waist | plan, underside; the two lower prongs are a reading of one picture |
| Halberd | HALOIMG-143, 144, 145 | one wedge: a roof with two long sloping faces narrowing to a chisel bow with two barrels; a dark lower hull under the after half; quarter fins | deck detail, stern |
| Sahara | HALOIMG-115, 116 | a dark manta: humped body, wings swept back and down to hanging blades, pods under the wings, a dish on a mast | her back |
| Halcyon | HALOIMG-088, 089 (one side view) | head, neck with a band of paint, body with a notch in its back and an armour belt, taller stern block, a blister underneath | plan, breadth, stern |
| Autumn | HALOIMG-090, 091, 092 | one six-sided block; a jaw under a brow; a trench of bays down each flank; two great drives one above the other | plan |
| Vindication | HALOIMG-099, 100 | a long low lozenge hull that stops short, with a bundle of gun barrels running on ahead of it | stern (cut off in the drawing), underside |
| Orion | HALOIMG-085, 086, 087 | a flat armoured roof over the forward two thirds, a visor and jaw at the bow, a tiered bridge and two masts aft, banded drive pods | underside abaft the jaw, stern face |
| Epoch | HALOIMG-149, 150, 151 | a broad stepped flight deck, a spine of armour blocks on it, a narrower hull under it with bays lit under the eaves, a hooded bow | stern |
| Moncton | HALOIMG-160 (one view) | a long barrel in pale collars, a broad platform round its breech, a spar through the hub | hub, breech, far side; the class length is taken as the barrel's |
| Longsword | HALOIMG-227, 228 | a flat manta broader than long: chisel nose, wings the length of the body, turned-down tips, one fin | underside |

| Model | Triangles | Breadth / length | Height / length | Drives |
| --- | ---: | ---: | ---: | ---: |
| `unsc_longsword` | 352 | 1.10 | 0.23 | 2 |
| `unsc_stalwart` | 2208 | 0.35 | 0.33 | 6 |
| `unsc_charon` | 1864 | 0.28 | 0.36 | 4 |
| `unsc_paris` | 2088 | 0.31 | 0.37 | 4 |
| `unsc_halberd` | 2000 | 0.25 | 0.27 | 4 |
| `unsc_sahara` | 804 | 0.87 | 0.42 | 2 |
| `unsc_halcyon` | 3152 | 0.33 | 0.35 | 6 |
| `unsc_autumn` | 3108 | 0.27 | 0.34 | 8 |
| `unsc_vindication` | 3756 | 0.20 | 0.19 | 5 |
| `unsc_orion` | 3200 | 0.27 | 0.33 | 4 |
| `unsc_epoch` | 3528 | 0.28 | 0.24 | 6 |
| `unsc_moncton` | 1656 | 0.39 | 0.84 | 0 |

(Heights include masts, keel fins and the platform's spar.)

Three things about the models worth knowing:

- **Weapons are drawn where the hardpoints are.** A MAC is a dark barrel with a pale collar and a lit bore; a
  missile battery is a dark panel with a grid of pale cell caps; a Shiva tube is a collar with a pale ring round
  a dark hatch; point defence is a small twin turret; a hangar is a dark mouth with a lit sill. A test measures
  each hardpoint against that geometry: a MAC's hardpoint is within 3 % of the ship's length of a lit bore, a pod
  bank's within 2.5 % of its caps, on the side it faces.
- **The markings are paint.** The pictures show pale bands, stripes and deck lines on gunmetal. The UNSC
  palette's accent is a dark olive (right for the Marathon's hatches), so these hulls put one pale, unlit
  material of their own on their accent mesh. The hull and structure materials are the Marathon's own. The
  Halberd's band is red in its picture; the palette has no red, so it is drawn pale. Nothing in
  `materials.ts` or the palette was changed.
- **The platform has no engine glow or exhaust plume**, because it has no drive: its builder returns no engine
  nodes, and the view draws a glow and a plume only where there is one.

The Longsword is held in `tests/halo-unsc.test.ts` to what `tests/fighter-models.test.ts` holds the other
fighters to (stated length, faces outward, no lit canopy, drives at the stern, 180 to 520 triangles: it has 352),
with one difference stated there: the others must be between 0.45 and 0.85 as broad as long, and the Longsword
is 1.10, because it is a manta and its pictures show it so.

## What was measured

Seeded headless battles under `multiverse_crossover` rules, line abreast, deep space, 140 km apart (160 km for
the chapters, 60 km for the fighter exchanges), four seeds each (11, 23, 37, 51). They were run from a temporary
test file, which is not kept in `tests/`; the figures below are from the last run, after the last change to any
number.

How the classes were priced. The first figures were too generous: ten Charons beat two Marathons of the same
points four times in four with seven or eight left, three Halcyons beat a Covenant cruiser without loss, and two
platforms killed a cruiser in under forty seconds without loss. The Marathon was taken as the measure (it is the UNSC's existing line
ship), and each class was adjusted until a force of it roughly matched the same points of Marathons. What changed
on the way: frigate hulls came down so that a cruiser's MAC round kills a light frigate (2,600 to 2,000 for the
Charon); the light pod's missile went from 170 to 100; the Shiva from 4,200 at ×2.5 to 3,200 at ×2, and the
Halcyon from two launchers to one; the platform's gun from 20,000 every 15 s at 110 km to 12,000 every 18 s at
100 km; the Longsword's armour from 5 to 2 (at 5 a Mass Effect fighter's gun did one point a hit); and points
throughout.

| Battle (points) | First side won | Seconds | What was left, seed by seed (11, 23, 37, 51) |
| --- | ---: | ---: | --- |
| 9 Charon (1890) vs 2 Marathon (1900) | 2 of 4 | 74 to 100 | Charon 3/9; Marathon 1/2; Charon 4/9; Marathon 1/2 |
| 8 Stalwart (1840) vs 2 Marathon (1900) | 2 of 4 | 53 to 80 | Marathon 2/2; Marathon 2/2; Stalwart 5/8; Stalwart 3/8 |
| 9 Paris (2790) vs 3 Marathon (2850) | 2 of 4 | 78 to 90 | Marathon 2/3; Paris 3/9; Marathon 1/3; Paris 3/9 |
| 7 Halberd (2800) vs 3 Marathon (2850) | 3 of 4 | 55 to 65 | Halberd 4/7; Halberd 2/7; Halberd 3/7; Marathon 2/3 |
| 3 Halberd (1200) vs 4 Paris (1240) | 2 of 4 | 42 to 43 | Halberd 1/3; Paris 3/4; Halberd 2/3; Paris 2/4 |
| 4 Paris (1240) vs 6 Charon (1260) | 2 of 4 | 43 to 54 | Charon 2/6; Charon 2/6; Paris 2/4; Paris 2/4 |
| 4 Halcyon (2880) vs 3 Marathon (2850) | 2 of 4 | 85 to 108 | Marathon 2/3; Halcyon 2/4; Halcyon 2/4; Marathon 2/3 |
| 5 Autumn (5750) vs 6 Marathon (5700) | 3 of 4 | 103 to 121 | Autumn 2/5; Autumn 2/5; Marathon 3/6; Autumn 2/5 |
| 2 Vindication (3000) vs 3 Marathon (2850) | 3 of 4 | 71 to 102 | Marathon 1/3; Vindication 2/2; Vindication 1/2; Vindication 1/2 |
| 1 Epoch (2000) vs 2 Marathon (1900) | 3 of 4 | 83 to 97 | Marathon 1/2; Epoch; Epoch; Epoch |
| 3 Orion (3600) vs 4 Marathon (3800) | 1 of 4 | 124 to 150 | Orion 1/3; Marathon 1/4; Marathon 1/4; Marathon 1/4 |
| 2 Moncton (3000) vs 3 Marathon (2850) | 1 of 4 | 101 to 105 | Marathon 2/3; Marathon 2/3; Moncton 1/2; Marathon 2/3 |
| 4 Sahara (920) vs 1 Marathon (950) | 1 of 4 | 41 to 54 | Sahara 1/4; Marathon; Marathon; Marathon |
| 8 Sahara (1840) vs 2 Marathon (1900) | 4 of 4 | 40 to 54 | Sahara 5/8 every time |

Against the Covenant's two existing classes (a CCS is 1,600 points, a CAS 7,400):

| Battle (points) | First side won | Seconds | What was left, seed by seed (11, 23, 37, 51) |
| --- | ---: | ---: | --- |
| 2 Marathon (1900) vs 1 CCS (1600): the classes that were here before | 1 of 4 | 96 to 107 | CCS; CCS; CCS; Marathon 1/2 |
| 2 Charon, 2 Paris, 1 Halberd, 2 Stalwart (1900) vs 1 CCS (1600) | 4 of 4 | 75 to 90 | both Charons lost every time; both Paris lost once; the Halberd and the Stalwarts never |
| 2 Halcyon (1440) vs 1 CCS (1600) | 0 of 4 | 129 to 209 | CCS every time |
| 3 Autumn (3450) vs 2 CCS (3200) | 3 of 4 | 192 to 257 | Autumn 1/3; Autumn 1/3; Autumn 1/3; CCS 1/2 |
| 1 Vindication (1500) vs 1 CCS (1600) | 0 of 4 | 88 to 108 | CCS every time |
| 1 Epoch (2000) vs 1 CCS (1600) | 4 of 4 | 96 to 124 | Epoch every time |
| 1 Orion + 2 Stalwart (1660) vs 1 CCS (1600) | 3 of 4 | 146 to 153 | Orion and 1 Stalwart; CCS; Orion and 1 Stalwart; Orion and 1 Stalwart |
| 1 Moncton (1500) vs 1 CCS (1600) | 3 of 4 | 138 to 173 | Moncton; Moncton; Moncton; CCS |
| 2 Moncton (3000) vs 2 CCS (3200) | 3 of 4 | 129 to 204 | Moncton 2/2; Moncton 2/2; CCS 1/2; Moncton 1/2 |
| 6 Sahara (1380) vs 1 CCS (1600) | 1 of 4 | 59 to 95 | CCS; CCS; CCS; Sahara 3/6 |

Fighters: an Epoch's 24 Longswords (216 points of craft) against an Alliance carrier's 24 fighters (96 points)
with two cruisers in support lost between 6 and 16 of their number and killed all 24 every time. An Orion's 20
Longswords (180 points) against a Praetor's 48 turian fighters (192 points) were all lost every time and killed
between 18 and 34.

### What the measurements show, plainly

- Point for point the new classes are about level with the Marathon, a little over in four cases (Halberd,
  Autumn, Vindication, Epoch win three of four) and a little under in two (Orion, Moncton win one of four).
- The same points do very different things to the Covenant. Big guns on big hulls lose to a CCS (the Marathon
  did already; the Halcyon and Vindication do). Many small ships, strike craft and nuclear weapons beat it: a
  frigate squadron won four of four, an Epoch four of four. The reason is in the Covenant's two existing classes,
  not in these: their weapons are few and heavy, a frigate is a small target that a projector's whole burst is
  spent on, their plasma torpedoes are slow enough for massed point defence to shoot down, and missiles and
  Longsword ordnance go round a shield where a MAC round must break it. **A frigate squadron against a lone CCS is
  close to a walkover, and I have left it so** rather than weaken frigates that are level with the Marathon; the
  Covenant package's new classes (lighter guns, their own small craft) are the proper answer, and this should be
  measured again once they are merged.
- The Sahara swings with numbers: four lose to a Marathon three times in four, eight beat two every time. All its
  harm is in its first mines.
- The platform is strong against what must cross its range slowly (a CCS) and weak against several ships that can
  share its fire (three Marathons). It never moved in any battle.

## A suggested crossover chapter

"The platform line": a UNSC battle group standing in front of three orbital guns against a Covenant fleet, using
only the Covenant classes that exist today.

- **UNSC (11,300 points):** 1 Epoch, 1 Marathon, 2 Halcyon, 2 Halberd, 3 Paris, 3 Charon, 3 Moncton.
- **Covenant (10,600 points):** 1 CAS, 2 CCS.
- Line abreast both sides, 160 km apart, deep space, `multiverse_crossover` rules.

Measured over the four seeds:

| Seed | Winner | Seconds | UNSC left | Covenant left |
| ---: | --- | ---: | --- | --- |
| 11 | UNSC | 352 | 2 of 3 Moncton, nothing else | nothing |
| 23 | UNSC | 360 | 3 of 3 Moncton, nothing else | nothing |
| 37 | Covenant | 327 | nothing | the CAS |
| 51 | Covenant | 382 | nothing | the CAS |

Two each. In all four the mobile group goes forward, kills both CCS and is destroyed by the assault carrier, and
the battle is then decided between the carrier and the platforms: the guns hold or they do not. That is a fair
picture of what an orbital line is for, and it is close. Two variants were measured as well: with a third CCS
(12,200 points) the Covenant won four of four in 262 to 335 s with only the CAS left; with a third CCS and a
fourth Moncton (12,800 points) the UNSC won three of four in 288 to 339 s with three or four platforms left.

Something for whoever writes the chapter: the group advances to its guns' range and leaves the platforms behind
it, because the platforms out-reach it. If the chapter should be a stand at the platforms, the group needs an
order to hold formation, and that changes the result: it was not measured.

## Changed outside this package's files, and why

Two one-line changes to tests that pin a list of weapons, both forced by adding nuclear weapons that overload
shields:

- `tests/nuclear-detonation.test.ts`: the list of weapons with a nuclear warhead gains `unsc_hornet_mine` and
  `unsc_shiva`. The brief asks for the Shiva to be `warhead: 'nuclear'`, so this could not be avoided.
- `tests/nuclear-battery.test.ts`: the check that no other weapon has `barrierOverload` now excepts those two.
  This one was a choice: the Shiva could have been a plain warhead. It overloads shields because that is what a
  UNSC nuclear weapon is for against the Covenant, and because the simulator's one other shield-breaking nuclear
  weapon already works so.

Nothing else outside `src/data/haloUnsc.ts`, `src/rendering/ships/haloUnsc.ts`, `tests/halo-unsc.test.ts` and
these documents was touched.

## Not done, or not verified

- **Nothing was seen on a real graphics card or heard.** Every picture is from headless Chromium with software
  rendering. The `mac` and `archer` signatures are set; how they look and sound is the weapons package's.
- **No carrier bay entries.** Where fighters leave a carrier is a table in `src/simulation/carrierBays.ts`, which
  is not this package's. Both carriers use its default (low on either flank, a little forward of amidships), and
  their models have a lit hangar mouth there: the Epoch's is 1.6 % of its length below the default point, the
  Orion's is 3 % of its length further outboard than it, so Orion craft appear just inside the plating. Suggested
  entries, in shares of length: `unsc_epoch: pair(0.065, -0.055, 0.08, 0.6, -0.2, 0.75)` and
  `unsc_orion: pair(0.09, -0.027, 0.082, 0.6, -0.2, 0.75)`.
- **The Autumn is the weakest likeness.** It is recognisable from astern (the two stacked drives) and from the
  bow (jaw under brow); from the side it is a plain block with a row of bays, which is what its one side picture
  shows, and less distinctive than the rest.
- **The bridge interior** is the simulator's common one for every hull. The cockpit camera was run inside the
  Paris, Epoch, Sahara and Moncton without error; nothing about it was changed or judged further.
- **The recalled facts above** are unverified by definition.
- **Not built:** the atlas's other UNSC entries (Strident, Anlace, Mulsanne, Hillsborough, Diligence, Able, Valiant,
  Poseidon, Punic, Phoenix, the corvettes, the other prowlers, the Erőd platform, Sabre, Broadsword, Pelicans).

## How to look again

```
npx vite build && npx vite preview --port 4173 --strictPort
node --import tsx/esm scripts/hull-views.mjs <outDir> unsc_charon,unsc_paris,unsc_stalwart,unsc_halberd,unsc_sahara,unsc_halcyon,unsc_autumn,unsc_vindication,unsc_orion,unsc_epoch,unsc_moncton,unsc_longsword
node --import tsx/esm scripts/battle-shot.mjs <outDir> group "unsc:unsc_epoch=1,unsc_halcyon=1,unsc_paris=2,unsc_charon=2,unsc_halberd=1,unsc_moncton=2" "covenant:covenant_ccs=2" unsc_paris 6,14,24 4
```

The sheets in `docs/apex/qa/unsc-20261218/` are those six views of each hull (side, above, ahead; astern, below,
quarter), cropped to the hull, and `in-battle.jpg` is four frames of battles being fought.
