// Reproduce the mission stills from the same models used on the field.
// node scripts/operations-art.mjs [width] [scene names or badges]
import { build } from 'esbuild';
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir, writeFile } from 'node:fs/promises';
const width = Number(process.argv[2] || 3840);
const out = process.env.STILLS_DIR || 'src/art';
await mkdir(out, { recursive: true });
const { outputFiles } = await build({
  entryPoints: ['scripts/stage-operation.ts'],
  bundle: true,
  loader: { '.jpg': 'dataurl' },
  write: false,
  platform: 'browser',
  target: 'es2022',
});
const browser = await chromium.launch({
  executablePath:
    process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const page = await browser.newPage({
    viewport: { width, height: Math.round((width * 9) / 16) },
    serviceWorkers: 'block',
  });
  const errors = [];
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text().slice(0, 2400));
  });
  page.on('pageerror', error => errors.push(error.message));
  await page.route('**/*', (r) => r.abort());
  await page.addScriptTag({ content: outputFiles[0].text });
  for (const scene of ['earth', 'palaven', 'thessia', 'deep_space', 'surkesh', 'rannoch', 'horizon', 'citadel']) {
    if (process.argv.length > 3 && !process.argv.slice(3).includes(scene)) continue;
    const data = await page.evaluate((scene) => window.renderShot(scene), scene);
    if (errors.length) throw Error(errors.join('\n'));
    if (!data.startsWith('data:image/webp;')) throw new Error('No WebP image');
    await writeFile(out + '/' + scene + '.webp', Buffer.from(data.split(',')[1], 'base64'));
    console.log(scene, width);
  }
  if (process.argv.length === 3 || process.argv.length === 2 || process.argv.includes('badges')) {
    for (const id of ['earth', 'palaven', 'thessia']) {
      const data = await page.evaluate(id => window.planetBadge(id + '_orbit'), id);
      if (!data.startsWith('data:image/webp;')) throw Error('No planet badge for ' + id);
      await writeFile(out + '/' + id + '-globe.webp', Buffer.from(data.split(',')[1], 'base64'));
    }
  }
} finally {
  await browser.close();
}
