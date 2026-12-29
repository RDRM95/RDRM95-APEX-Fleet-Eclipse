# Burrard Inlet · Godot study

This independent, silent 20-second viewer plays the opening of **APEX Joint Relief, seed 42**. It includes the captured frames and models. No API key, Node.js, browser, paid plug-in or network connection is needed to play the clip.

## Play

1. Extract the whole project. Use the free [Godot standard editor](https://godotengine.org/download/) for your operating system. The tested version is Godot 4.7.2 with the Compatibility renderer.
2. In Project Manager choose **Import**, select **project.godot**, then **Import & Edit**. Press **F5**.
3. Press **Space** to pause. Drag the lower time bar or use the left and right arrows to move a tenth of a second at a time.

| Control | Action |
|---|---|
| 1, 2, 3, 4 | Inlet, waterline, ship tracking and district views |
| C | Next view |
| Tab | Follow the next surviving ship |
| Right drag, wheel | Orbit, zoom |
| R, H | Rewind, hide or show the display |

The player interpolates 76 tracks at 10 samples per second from a 20 Hz APEX simulation. The main capital carries an independent world-space walk keyed by the APEX foot solver. Aircraft display at catalogue size. Background machines use fixed poses for ground and flight. Alliance and Halo surface teams and installations appear as survey markers. The viewer includes 29 recorded trails. It has no orders, full effects, campaign, sound or city destruction. It uses a separate city built for the scale comparison. The normal Build 12 player remains the game.

## Reproduce

From the Eclipse repository root with development dependencies installed, use these commands. The two .bin files are binary glTF scenes loaded at runtime. The exporter writes standard .glb files to avoid accidental replacement of unrelated files. The reference walk expects the original seed and a surviving walker.

```sh
node --import tsx/esm scripts/export-vancouver.ts native/vancouver/relief.json 42
node --import tsx/esm scripts/export-replay-models.ts native/vancouver/relief.json hulls.glb
node --import tsx/esm scripts/export-replay-rig.ts native/vancouver/relief.json walk.glb
node -e "for(const name of ['walk','hulls']) require('node:fs').copyFileSync(name+'.glb','native/vancouver/'+name+'.bin')"
godot4 --path native/vancouver --script res://check.gd
```

Use the local Godot executable name on your system. To also save the four view checks, append `--` and an existing absolute output directory. The checks load the real files, visit all views, verify the final walker position and rewind to the first frame.

The APEX simulation and models belong to the existing noncommercial fan project. No game engine executable is bundled. [Godot license and credits](https://godotengine.org/license/).
