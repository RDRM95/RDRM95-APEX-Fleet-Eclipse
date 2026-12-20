# More Oculus, and the Reapers' other ships — 11 Dec 2026

The owner: "not enough oculus, can we get some canon reaper ships beyond destroyer and capital? must fit in canon deisgn and functuon tho".

## Oculus

**Before.** Oculus were launched only under Reaper Hardcore rules, four from a capital ship and no more than 24 in a fleet. Under every other set of rules a Reaper fleet flew none.

**Now.** A battle started from the game gives every Reaper fleet eight Oculus from each ship that carries them (capital ships, Harbinger, Collector cruisers), under any rules.

- **Settings → Reaper Oculus** chooses: by the rules (the old behaviour), wings (8, the default) or swarm (16).
- **Custom Battle**: a Reaper fleet has its own choice (as Settings says, none, 4, 8, 16 or 24). The fleet's number wins over the setting.
- A ship carries at most 24; a fleet puts up at most 160.
- A replay keeps the Oculus its battle had.

**What was left alone.** A battle built in code (every existing test, the comparison screen's runs, the benchmark) has no number and behaves exactly as before; the setting is applied where the game starts a battle (`App.startBattle`), not in the simulation. `FleetSpec.oculus` carries the number; `src/scenarios/oculus.ts` holds the setting.

**Measured** (default custom battle, canon rules, three seeds each): Oculus launched 0 by the rules, 32 with wings, 64 with swarm. The Reapers won all nine; Reaper losses were within the spread between seeds (capital ships surviving 3, 3, 3 of 4 by the rules; 3, 4, 3 with wings; 4, 3, 3 with swarm).

## Three classes

What canon establishes is taken from the owner's reference atlas (its Reaper taxonomy and catalogue entries). The Mass Effect wiki could not be reached from the build session, so nothing below rests on a page read there.

| Class | Canon standing | What is the simulator's own |
| --- | --- | --- |
| **Collector cruiser** (1,100 m) | A shipped hull of Mass Effect 2. Fires a particle beam from its bow; carries Oculus. | Its length (canon gives none) and every combat figure. |
| **Reaper troop transport** (600 m) | A canon type: the codex gives transports of 200 to 1,000 m, remotely operated. | Its shape, and every figure. Labelled an adaptation in its catalogue entry. |
| **Reaper processor ship** (900 m) | A canon type, named by the codex: the ship in which the harvested are processed. | Its shape, size and every figure. Labelled an adaptation in its catalogue entry. |

**Function.**
- The Collector cruiser is a warship between a destroyer and a capital ship (700 points against a destroyer's 260 and a capital ship's 2,600): one particle beam, drawn yellow where a Reaper's is red, point defence, and eight Oculus.
- Transports and processor ships carry point defence and nothing else. They hold behind the line as carriers do, and are there to be protected or caught.

**Shape.**
- The Collector cruiser follows the atlas's five pictures of it (legacy folder, Prothean and Collectors, items 018 to 022; unsourced illustrations of the games' model): a bundle of long rough plates round an axis, open at the bow, a ring of spokes and spines round bare machinery at the stern, light in the seams. It is not treated as Reaper-built: it has no limbs to animate, and its seams do not run red when it is hurt.
- The transport and the processor ship are in the Reapers' graphite and red, and are the simulator's designs: a small head and folded arms ahead of a hold in five cells; a ribbed body with a lit maw along its belly, legs folded against its flanks and spines along its back.

All three are allowed under strict lore (they are canon types) and are in the Custom Battle list for Reaper fleets.

## Chapter

"REAPERS — The Harvest Convoy" (canon rules): eight transports and three processor ships behind two capital ships, eight destroyers and four Collector cruisers with twelve Oculus a ship, against an Alliance and Hierarchy raiding group with four dreadnoughts. An invented engagement, not scripted.

Fleets were set by measurement. Over four seeds the final mix gave one Allied win, two Reaper wins and a draw, with between two and eight of the eleven convoy ships destroyed. A lighter escort lost every seed with the convoy wiped out; the first mix, without the dreadnoughts, lost every raider without touching the convoy.

## Checks

- `tests/reaper-auxiliaries.test.ts` (10 tests): Oculus numbers by fleet and by setting, the limits, the classes' standing and function, their models, the chapter.
- `e2e/oculus-setting.spec.ts`: in the game, a custom battle gives the Reapers eight a ship and 32 are launched; Settings changes it; the fleet's own number wins.
- Renders: `docs/apex/qa/reaper-auxiliaries-20261211/`.

On the finished tree: `npx tsc --noEmit` clean; unit suite 943 passed in 125 files; browser suite 63 passed.

Rendered in software only; not seen on a graphics card.
