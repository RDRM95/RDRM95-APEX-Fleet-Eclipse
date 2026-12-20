// Run against Vite or the launcher URL to check the in-game atlas and its preview cameras.
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { mkdir } from 'node:fs/promises';
import assert from 'node:assert/strict';

const url = process.argv[2] || 'http://127.0.0.1:5173/';
const width = Number(process.argv[3] || '1440');
const folder = 'e2e-screenshots/atlas-' + width;
await mkdir(folder, { recursive: true });
const browser = await chromium.launch({
  executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium') ? '/usr/bin/chromium' : undefined),
  args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--disable-gpu-compositing'],
});
try {
  const page = await browser.newPage({ viewport: { width, height: Math.round(width * 9 / 16) } });
  const errors = [];
  page.on('pageerror', e => { console.log(e.message); errors.push(e.message); });
  page.on('console', msg => { if (msg.type() === 'error') { console.log(msg.text().slice(-700)); errors.push(msg.text()); } });
  page.setDefaultTimeout(90000);
  await page.routeWebSocket('**/*', () => {}); // Ignore development server hot reloads during a capture.
  await page.goto(url, {waitUntil:'networkidle'});
  const shot = async name => {
    await page.evaluate(async () => {
      await document.fonts.ready;
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    });
    await page.screenshot({ path: folder + '/' + name + '.jpg', quality: 93, animations: 'disabled' });
    console.log(name);
  };
  await shot('operations');
  await page.click('[data-menu="orbital-atlas"]');
  const locations = await page.locator('[data-location]').evaluateAll(nodes=>nodes.map(n=>n.dataset.location));
  assert.equal(locations.length,16);
  for (const id of locations) {
    await page.click('[data-location="'+id+'"]');
    await page.waitForSelector('canvas[data-ready="'+id+'"]');
    if (id === 'earth_orbit') await page.waitForLoadState('networkidle');
    await shot(id);
    const foci = page.locator('.atlas-focus button');
    for(let j=1;j<await foci.count();j++) {
      await foci.nth(j).click();
      await shot((await foci.nth(j).innerText()).toLowerCase());
    }
  }
  await page.click('[data-location="collector_base"]');
  await page.click('.atlas-use');
  const select = page.locator('[data-action="battlefield"]');
  assert.equal(await select.inputValue(), 'collector_base');
  await shot('builder');
  await page.click('[data-action="view-location"]');
  await page.click('[data-location="dark_space"]');
  await page.click('.atlas-use');
  assert.equal(await select.inputValue(),'dark_space');
  await page.click('[data-action="save-custom"]');
  await page.reload({waitUntil:'networkidle'});
  await page.click('[data-menu="custom-battle"]');
  await page.waitForSelector('option[value="dark_space"]:checked',{state:'attached'});
  assert.deepEqual(errors, []);
  console.log('Atlas, satellite selection and saved custom battlefield passed.');
} finally { await browser.close(); }
