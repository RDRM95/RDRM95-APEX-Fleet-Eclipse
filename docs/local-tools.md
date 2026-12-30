# APEX on the RTX 5090 PC

Start in [ChatGPT for Windows](https://chatgpt.com/download/). In the [project menu](https://learn.chatgpt.com/docs/projects#use-local-projects-for-folders-and-codebases), choose **Edit project → Add folder**, attach a new empty folder dedicated to APEX and start a **local Codex chat** there. Astra is a model choice if your account offers it. Opening the Cloud conversation on Windows alone does not give it local GPU access.

## First message for the local chat

> Set up APEX in this empty folder. Check for Git and Node.js 24 LTS first. Clone https://github.com/RDRM95/RDRM95-APEX-Fleet-Eclipse.git at branch codex/apex-tools into a new APEX subfolder. Follow docs/local-tools.md through the GPU check. You may install the locked npm dependencies inside that fresh clone. Tell me which GPU the player sees, which tools are available and what needs my attention. Stop before the full benchmark, system installs, account changes or pushes.

## GPU check

Use the repository root in the local chat. If Git or Node is missing, use the official [Git](https://git-scm.com/downloads/win) and [Node](https://nodejs.org/en/download) installers with the PC owner's permission. Keep existing work and saves intact.

1. Run `node scripts/check-tools.mjs`. It verifies the packaged player against its manifest and looks for development tools on PATH and in common Windows folders. Portable or custom installs can be missed. The inventory makes no account or installation changes.
2. In **a fresh clone** run `npm.cmd ci --no-audit --no-fund` to install the locked project dependencies. Skip this step if they are already installed. npm ci replaces an existing node_modules directory.
3. Run `node scripts/pc-benchmark.mjs` with Windows unlocked. It opens a temporary Edge profile, checks WebGL 2 and the Four fleets control, prints the renderer and closes. Use `--chrome` if you prefer installed Chrome. There is no need to grant access to a personal browser profile. The script serves only the bundled player on 127.0.0.1 port 5197 and closes the server afterwards.

**Read the renderer name.** If it names the RTX 5090, the browser is using the intended GPU. If it lists an integrated GPU, stop before testing and review Windows graphics preferences for that browser. The tool refuses known software renderers for timed runs. No benchmark evidence is sent to GitHub.

## When ready to measure

Ask the local chat to run `node scripts/pc-benchmark.mjs --run`. Keep the browser in front. Four fleets measures 12,351 ships with seed 42 for 60 seconds after loading. The tool validates the game's own JSON and saves the original report and frame trace in the ignored `benchmarks.local/` directory. It tests the verified **packaged player**, so edits to source files will only affect measurements after packaging a new player.

This starts a fresh local GPU profile with Ultra, automatic bloom and LOD on. Record the actual dimensions, settings, simulation speed, GPU time, 1% low, p99 and worst frame. The earlier 112.6 FPS run used 5758 × 3241 and LOD off. Match those settings in the in-game benchmark before comparing numbers directly. The [engine plan](engine-route.md) explains the remaining tests.

## Optional art checks

These tools are independent of the browser test. Use the full executable path for portable installs.

- **Blender** checks the exported Vancouver assets, metres, motion and all 201 walker positions in a new background process. It leaves the project files unchanged.
- **Godot 4** checks the [Burrard Inlet replay](../native/vancouver/README.md), including four cameras and rewind.

```text
blender --background --factory-startup --disable-autoexec --python-exit-code 1 --python scripts/check-blender.py
godot4 --path native/vancouver --script res://check.gd
```

Use [Computer Use](https://learn.chatgpt.com/docs/computer-use) only for hands-on editor work. Allow the app in use and keep Windows unlocked. The terminal checks can run independently. Unreal Engine, Claude Code and Antigravity are optional. An executable found on disk says nothing about entitlement, connected accounts or API billing. Keep each assistant on a separate branch or worktree and review changes before sharing. Never paste tokens or account passwords into project files or chat.
