// Publish only the files we play and test. No npm install or Git needed on a player's PC.
import { copyFile, mkdir, readFile, readdir, writeFile } from 'node:fs/promises';
import { join } from 'node:path';
import { channel, digest, validateManifest } from './launcher.mjs';

const out = 'windows-build';
const source = process.env.GITHUB_SHA || process.argv[2];
const sequence = Number(process.env.GITHUB_RUN_NUMBER || process.argv[3]);
const manifest = { format: 1, channel, source, sequence, files: [] };
const index = (await readFile('dist/index.html', 'utf8'))
  .replace('</title>', ' · Atlas · Build ' + sequence + '</title>\n    <meta name="apex-build" content="' + sequence + '">');

async function collect(path = '') {
  for (const entry of await readdir(join('dist', path), { withFileTypes: true })) {
    const key = path + entry.name;
    if (entry.isDirectory()) await collect(key + '/');
    else if (entry.isFile()) {
      const data = key === 'index.html' ? Buffer.from(index) : await readFile(join('dist', key));
      manifest.files.push({ path: key, bytes: data.length, sha256: digest(data) });
    } else throw Error('Unexpected build entry ' + key);
  }
}
await collect();
validateManifest(manifest);

// Require a fresh destination, so files from an older build cannot slip through.
await mkdir(out);
await mkdir(join(out, 'game', 'assets'), { recursive: true });
await mkdir(join(out, 'scripts'));
await mkdir(join(out, 'licenses'));
for (const file of manifest.files) {
  const dest = join(out, 'game', file.path);
  if (file.path === 'index.html') await writeFile(dest, index);
  else await copyFile(join('dist', file.path), dest);
}
await writeFile(join(out, 'game.json'), JSON.stringify(manifest, null, 2) + '\n');
await writeFile(join(out, '.gitattributes'), '* -text\n');
const batch = await readFile('PLAY_APEX_FLEET.cmd', 'utf8');
await writeFile(join(out, 'PLAY_APEX_FLEET.cmd'), batch.replace(/\r?\n/g, '\r\n'));
await copyFile('scripts/launcher.mjs', join(out, 'scripts', 'launcher.mjs'));
const player = await readFile('docs/PLAYER.md', 'utf8');
await writeFile(join(out, 'README.md'), player.replace('(orbital/globes.md)', '(licenses/orbital-maps.md)'));
await copyFile('docs/orbital/globes.md', join(out, 'licenses', 'orbital-maps.md'));
for (const pkg of ['three', '@fontsource/barlow', '@fontsource/barlow-condensed', '@fontsource/ibm-plex-mono']) {
  await copyFile(join('node_modules', pkg, 'LICENSE'), join(out, 'licenses', pkg.split('/').at(-1) + '.txt'));
}
console.log('Packaged ' + manifest.files.length + ' game files for build ' + sequence + ' (' + source + ').');
