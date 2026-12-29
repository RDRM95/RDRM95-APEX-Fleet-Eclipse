import { writeFileSync } from 'node:fs';
import { vancouverReplay } from './engineReplay';

const [path, seed = '42', extra] = process.argv.slice(2);
if (!path || extra !== undefined || !/^\d+$/.test(seed) || Number(seed) > 0xffffffff) {
  console.error('Usage: tsx scripts/export-vancouver.ts output.json [seed 0–4294967295]');
  process.exit(1);
}
const clip = vancouverReplay(Number(seed));
writeFileSync(path, JSON.stringify(clip) + '\n');
console.log(`${path} · seed ${clip.seed} · ${clip.units.length} tracks · ${clip.frames.length} frames at ${clip.fps} Hz`);
