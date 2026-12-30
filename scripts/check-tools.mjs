// Offline inventory for the local APEX project. No tools are launched or installed.
// Only report fixed labels and release identifiers, never paths or credentials.
import { accessSync, constants, readdirSync, statSync } from 'node:fs';
import { dirname, join, delimiter, isAbsolute } from 'node:path';
import { fileURLToPath } from 'node:url';
import { loadGame } from '../player/eclipse-local.mjs';

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const win = process.platform === 'win32';
const env = process.env;
const locations = (env.PATH ?? '').split(delimiter).map(p => p.replace(/^"|"$/g, '')).filter(isAbsolute);
const system = [env.ProgramFiles, env['ProgramFiles(x86)']].filter(Boolean);
const user = [env.LOCALAPPDATA].filter(Boolean);
const candidates = (folders, suffix) => win ? folders.map(dir => join(dir, suffix)) : [];

function file(path, executable = false) {
  try {
    accessSync(path, executable ? constants.X_OK : constants.F_OK);
    return statSync(path).isFile();
  } catch { return false; }
}

// Inspect versioned install directories only under their known product roots.
function versioned(parent, pattern, suffix) {
  return candidates(system, parent).flatMap(dir => {
    try {
      return readdirSync(dir).filter(name => pattern.test(name)).map(name => join(dir, name, suffix));
    } catch { return []; }
  });
}

function tool(label, names, extra = []) {
  const paths = locations.flatMap(dir => names.map(name => join(dir, win && !name.endsWith('.cmd') ? name + '.exe' : name)));
  const found = [...paths, ...extra].some(path => file(path, true));
  console.log('  ' + label.padEnd(25) + (found ? 'found' : 'not detected'));
}

console.log('APEX | ' + process.platform + ' ' + process.arch + ' | Node ' + process.versions.node);
try {
  const { manifest } = await loadGame({ mode: 'bundled' });
  console.log('Bundled player verified | Build ' + manifest.build + ' | ' + manifest.revision);
} catch {
  console.error('Bundled player failed verification. Check the full Git checkout before testing.');
  process.exitCode = 1;
}
console.log('Development');
tool('Git', ['git'], candidates(system, 'Git/cmd/git.exe'));
tool('Git LFS', ['git-lfs'], candidates(system, 'Git/mingw64/bin/git-lfs.exe'));
tool('npm', win ? ['npm.cmd'] : ['npm']);
console.log('  Playwright dependency    ' + (file(join(root, 'node_modules/@playwright/test/package.json')) ? 'present' : 'not installed here'));
tool('Chrome', ['chrome', 'google-chrome'], candidates([...system, ...user], 'Google/Chrome/Application/chrome.exe'));
tool('Edge', ['msedge', 'microsoft-edge'], candidates([...system, ...user], 'Microsoft/Edge/Application/msedge.exe'));
if (!win) tool('Chromium', ['chromium', 'chromium-browser']);
console.log('Optional art and engine tools');
tool('Blender', ['blender'], versioned('Blender Foundation', /^Blender [0-9]/i, 'blender.exe'));
tool('Godot', ['godot4', 'godot']);
tool('FFmpeg', ['ffmpeg']);
tool('Unreal Editor', ['UnrealEditor'], versioned('Epic Games', /^UE_5/i, 'Engine/Binaries/Win64/UnrealEditor.exe'));
if (win) {
  tool('Visual Studio installer', ['vswhere'], candidates(system, 'Microsoft Visual Studio/Installer/vswhere.exe'));
  tool('C++ compiler on PATH', ['cl']);
  tool('NVIDIA tools', ['nvidia-smi'], candidates(system, 'NVIDIA Corporation/NVSMI/nvidia-smi.exe'));
}
console.log('Optional assistant CLIs');
for (const [label, name] of [['Codex', 'codex'], ['Claude Code', 'claude'], ['Antigravity', 'agy'], ['Gemini CLI', 'gemini']]) {
  tool(label, win ? [name, name + '.cmd'] : [name]);
}
console.log('Discovery checks PATH and common Windows locations. Portable or custom installs may be missed.');
console.log('This does not check account access, GPU acceleration or any editor licence.');
