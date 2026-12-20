/** Exercise a real packaged build with its network disabled except for the
 * one local document under test. Pass --file to test the double-click route. */
import { chromium } from '@playwright/test';
import { existsSync } from 'node:fs';
import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
import { buildCustomBattle } from '../src/scenarios/index.ts';

const address = process.argv.includes('--file')
  ? new URL('../dist-standalone/APEX Fleet - Eclipse.html',import.meta.url).href
  : 'http://127.0.0.1:5196/';
const cfg=buildCustomBattle({
  seed:52,rulesId:'prime_apex',environment:'earth_orbit',startingDistanceKm:85,maxDuration:600,
  sideA:{faction:'alliance',name:'Sol',formation:'line_abreast',counts:{alliance_frigate:3,alliance_dreadnought:1}},
  sideB:{faction:'reaper',name:'Vanguard',formation:'strike_wedge',counts:{reaper_capital:1},oculus:0}
});
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH ||
  (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:process.env.HARDWARE ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-compositing']});
const errors=[];
try {
 const page=await browser.newPage({viewport:{width:800,height:450},reducedMotion:'reduce'});
 page.setDefaultTimeout(180000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'||m.text().includes('GL_INVALID'))errors.push(m.text())});
 await page.route(/^https?:/,r=>{
   if (r.request().isNavigationRequest() && r.request().url()===address) return r.continue();
   errors.push('unexpected request '+r.request().url());
   return r.abort();
 });
 await page.goto(address);
 await page.locator('[data-menu="settings"]').waitFor();
 const ready=await page.evaluate(()=>({
  version:document.querySelector('[name=eclipse-source]').content,
  quality:window.reaperwar.prefs.graphics.quality, thread:window.reaperwar.prefs.simulationThread,
  db:window.reaperwar.allTimelines().length
 }));
 console.log('Initial',ready);
 assert.equal(ready.quality,'ultra');
 assert.equal(ready.thread,'worker');
 await page.evaluate(()=>localStorage.setItem('reaperwar:preferences','atlas-sentinel'));
 await page.locator('[data-menu="settings"]').click();
 await page.locator('[data-action="eclipse-scale"]').selectOption('1.25');
 await page.waitForFunction(()=>JSON.parse(localStorage.getItem('apex-eclipse:preferences'))?.graphics.renderScale===1.25);
 await page.reload();
 await page.locator('[data-menu="settings"]').waitFor();
 assert.equal(await page.evaluate(()=>window.reaperwar.prefs.graphics.renderScale),1.25);
 assert.equal(await page.evaluate(()=>localStorage.getItem('reaperwar:preferences')),'atlas-sentinel');
 await page.evaluate(cfg=>window.reaperwar.startBattle(cfg),cfg);
 await page.waitForFunction(()=>window.reaperwar.battle.sim.tick>=2);
 const pilot=await page.evaluate(()=>{
   const b=window.reaperwar.battle;
   b.togglePause();
   const s=b.sim.ships.find(v=>v.side===b.config.perspectiveSide&&v.alive);
   b.select(s.id);
   b.view.followId=s.id;
   b.setCamera('follow');
   b.order({formation:'strike_wedge'});
   b.toggleHelm();
   return {id:s.id,helm:b.helm?.shipId,paused:b.paused,tick:b.sim.tick,worker:!!b.worker,
     width:b.view.renderer.domElement.width,height:b.view.renderer.domElement.height,shadow:b.view.renderer.shadowMap.enabled};
 });
 console.log('At helm',pilot);
 assert(pilot.paused && pilot.worker && pilot.shadow);
 assert.equal(pilot.helm,pilot.id);
 assert.equal(pilot.width,1000);
 const [download]=await Promise.all([page.waitForEvent('download'),page.keyboard.press('F8')]);
 const png=await readFile(await download.path());
 assert.equal(png.toString('ascii',1,4),'PNG');
 assert.equal(png.readUInt32BE(16),pilot.width);
 assert.equal(png.readUInt32BE(20),pilot.height);
 console.log('Clean frame',download.suggestedFilename(),png.length);
 assert.equal(await page.evaluate(()=>window.reaperwar.battle.paused),true);
 await page.evaluate(()=>{const b=window.reaperwar.battle;b.releaseHelm();b.setCamera('tactical');b.togglePause()});
 await page.waitForFunction(t=>{
   const b=window.reaperwar.battle;
   return b.sim.tick>t && b.sim.fleets.get(b.playerFleetIds[0])?.orders.formation==='strike_wedge';
 },pilot.tick);
 console.log('Resumed with formation order');
 await page.reload();
 await page.locator('[data-menu="settings"]').click();
 await page.locator('[data-action="quality"]').selectOption('low');
 await page.locator('[data-action="simulation-thread"]').selectOption('main');
 await page.evaluate(cfg=>window.reaperwar.startBattle(cfg),cfg);
 await page.waitForFunction(()=>window.reaperwar.battle.sim.tick>3);
 assert.deepEqual(await page.evaluate(()=>[!!window.reaperwar.battle.worker,window.reaperwar.battle.view.renderer.shadowMap.enabled]),[false,false]);
 console.log('Low fallback on main thread');
 assert.deepEqual(errors,[]);
 console.log('Passed. No external requests, browser errors or WebGL errors.');
} finally {
 if(errors.length) console.error(errors.join('\n').slice(0,2000));
 await browser.close();
}
