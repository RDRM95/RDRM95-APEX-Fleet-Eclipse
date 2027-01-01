# APEX on Windows

**Build one playable Vancouver district in Unreal Engine 5. Keep shipping the browser game.** Use the free Godot study to check scale, camera work and animation against the same battle. The deciding shot starts in a fighter cockpit, passes a walking capital at street level and pulls back to fleet command. Pause halfway, give an order and watch the formation change.

## What runs today

[Build 13](harbour.md) connects the Vancouver scene to the existing 20 Hz simulation. The browser chart and the optional Godot client share one battle. Both accept squad moves, pause and step controls. The chart can save, restore, replay and take over from recorded orders. This first live test covers 76 units in Joint Relief, seed 42. The Windows district performance test and the Unreal prototype remain open.

## Original offline comparison

![Burrard Inlet at 4.4 seconds in Godot. The bridge and waterfront towers frame a walking capital.](carapace/inlet.png)

The [Burrard Inlet study](../native/vancouver/README.md) plays 20 seconds of Joint Relief, seed 42. The 20 Hz APEX simulation supplied 76 tracks sampled ten times a second. Godot interpolates them and plays the lead capital’s articulated walk. Press **1** for the inlet, **2** for the waterline and **3** to follow an escort.

The study is silent. Its city is a scale model, ground teams are markers and other walkers use fixed poses. The offline clip has no orders or city destruction. No Unreal build or native fleet benchmark has been completed.

## Three routes

| Route | Next experiment | Cost and limits |
| --- | --- | --- |
| Unreal Engine 5 | Build the Windows district in C++ and DirectX 12. Measure Lumen lighting and Nanite buildings separately. | [Epic’s game licence](https://www.unrealengine.com/license) has no upfront engine fee. The standard royalty is 5% on attributable lifetime gross product revenue above US$1 million, subject to exclusions. Check [Windows requirements](https://dev.epicgames.com/documentation/en-us/unreal-engine/hardware-and-software-specifications-for-unreal-engine) before installing. |
| Godot | Try the same district with desktop Forward+ lighting. Keep the tested Compatibility scene for comparison. | [MIT licensed](https://godotengine.org/license/), free with attribution and licence notices. [Web exports](https://docs.godotengine.org/en/stable/tutorials/export/exporting_for_web.html) use WebGL 2 and Compatibility. |
| Browser | Keep the worker simulation and offline launcher. Test one fleet scene with [Three.js WebGPURenderer](https://threejs.org/docs/pages/WebGPURenderer.html) behind a switch. | The renderer offers a WebGL 2 fallback. Verify custom shaders, post-processing and frame times on both paths before changing defaults. |

Engine terms cover the engine. Keep the fan project noncommercial and check asset rights separately.

## From replay to playable district

![UNSC Patient Resolve alongside the capital above Vancouver in Godot’s tracking view.](carapace/escort.png)

1. **Match the shot.** Import the recorded positions and models. Convert metres and axes once at the Unreal boundary. Check the bridge, windows, escort and capital from the same cameras at the same timestamps. Keep catalogue dimensions. Use street-level perspective and foreground objects to show scale.
2. **Give the city weight.** Plant each foot through the weight transfer, then lift it before the body turns. Let destroyers rise and bank sooner. Time dust, local façade breakage and a low footfall to contact. Keep the horn in atmosphere. Use coastal haze and cloud shadows to separate districts. Pool debris and limit detailed motion to nearby blocks. Test the [Alliance finishes](alliance-designs.md) in silhouette and at cockpit distance.
3. **Close the gameplay loop.** Feed a live 20 Hz simulation into the renderer. Keep orders, squad cover, collisions and casualties in simulation time. Batch distant visuals while every unit keeps its own state. Replay identical orders and compare positions, losses and outcomes against APEX. Verify pause, direct control, save and reload before expanding to Luna.

## Performance gates

Your **Four fleets** run on an RTX 5090 used 12,351 ships, seed 42, Ultra, 5758 × 3241 and a separate simulation thread. Over 60 seconds it averaged **112.6 FPS** at **0.9991×** simulation speed. The 1% low was 14.7 FPS and the 0.1% low was 2.2 FPS. Median frame time was 7 ms, p99 was 20.9 ms and the longest frame took 1,576.8 ms. The worst GPU sample was 1,559.5 ms. Trace the stall before attributing it to a specific effect.

Proposed acceptance tests on the same PC

- Repeat the browser run three times with identical settings. Save cold and warm traces separately, including camera cuts and first effects.
- Run the playable district and full fleet separately at native 3840 × 2160. Target at least 60 rendered FPS, p99 below 25 ms and simulation at 0.99× or better. Report upscaling and generated frames separately.
- Investigate every frame above 100 ms. Compare draw calls, GPU time, memory and simulation ticks. Expand only after the district passes and fleet timing holds without reducing the roster.

## Local AI workflow

Open the repository in [ChatGPT for Windows](https://learn.chatgpt.com/docs/windows/windows-app). Choose [GPT-6.3 Astra](https://learn.chatgpt.com/docs/whats-new/gpt-63-astra) if available on your account. Give it the Unreal district, a test command and the two reference shots. [Computer Use](https://learn.chatgpt.com/docs/computer-use) takes foreground input on Windows. Approve only the apps needed for the task. Use a separate VM for simultaneous desktop work and the physical PC for GPU measurements.

Use [separate Git worktrees](https://learn.chatgpt.com/docs/environments/git-worktrees) for optional reviewers. Claude can review simulation parity and Gemini can compare captures. [Claude Code](https://support.claude.com/en/articles/11145838-use-claude-code-with-your-pro-max-or-ultra-plan) can use an eligible subscription, but a configured API key can trigger separate charges. [Google’s current CLI guidance](https://geminicli.com/docs/get-started/authentication/) directs free and Google One users to Antigravity CLI. Exchange reviewed diffs and benchmark logs through Git. No desktop or AI accounts have been connected here.
