/**
 * Render real Web Audio buffers without a sound device, Vite server or GPU.
 * From the project root after npm ci and npx playwright install chromium,
 * run node scripts/battle-audio-qa.mjs. CHROMIUM_EXECUTABLE_PATH can point
 * to an installed Chromium or Edge.
 */
import { strict as assert } from 'node:assert';
import { chromium } from '@playwright/test';
import { build } from 'esbuild';

const bundle = await build({
  entryPoints: ['src/audio/engine.ts'], target: 'es2022', platform: 'browser',
  bundle: true, write: false, format: 'iife', globalName: 'battleAudio',
});
const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_EXECUTABLE_PATH || undefined });
try {
  const page = await browser.newPage();
  await page.addScriptTag({ content: bundle.outputFiles[0].text });
  const renders = await page.evaluate(async () => {
    const sr = 44100;
    const dB = value => 20 * Math.log10(Math.max(1e-6, value));
    const rms = (arr, a, b) => {
      const samples = arr.subarray(Math.floor(a * sr), Math.floor(b * sr));
      return Math.sqrt(samples.reduce((sum, v) => sum + v * v, 0) / samples.length);
    };
    const barrage = ['ma_large', 'reaper_beam', 'rail_fire', 'ma_small', 'thanix', 'torpedo', 'gardian',
      'impact_barrier', 'impact_hull', 'barrier_down', 'explosion_large', 'reaper_death', 'fighter_pass', 'nuclear_external'];
    const penetration = ['field_rupture', 'hades_entry', 'nuclear_internal'];
    const results = {};
    for (const cue of ['impact_barrier', 'impact_hull', 'barrier_down', 'deck_strike', 'deck_field', 'deck_collapse',
      'field_rupture', 'hades_entry', 'hull_rupture', 'penetration',
      'fighter_pass', 'reaper_death', 'explosion_large', 'salvo', 'maximum', 'vacuum', 'muted', 'aboard']) {
      // Only this empty test page gets the deterministic noise source and offline clock.
      let seed = 1764;
      Math.random = () => (seed = (Math.imul(1664525, seed) + 1013904223) >>> 0) / 4294967296;
      const context = new OfflineAudioContext(2, 6 * sr, sr);
      window.AudioContext = function () { return context; };
      const engine = new window.battleAudio.AudioEngine();
      engine.settings.vacuum = cue === 'vacuum' || cue === 'aboard';
      engine.settings.muted = cue === 'muted';
      if (cue === 'maximum' || cue === 'penetration') engine.settings.master = engine.settings.sfx = 1;
      engine.init();
      if (cue === 'penetration') {
        // Stack the stages in a single render quantum at maximum volume.
        for (const id of penetration) engine.play(id, 0, 1, 0.8);
      } else if (['salvo', 'maximum', 'vacuum', 'muted'].includes(cue)) {
        if (cue === 'vacuum') for (const id of [...penetration, 'hull_rupture']) engine.play(id);
        for (let i = 0; i < 1000; i++) {
          for (const id of barrage) engine.play(id, i * 0.001, 1, (i % 5 - 2) * 0.4);
        }
      } else if (cue === 'fighter_pass') engine.play(cue, 0, 1, -0.8, 0.8);
      else engine.play(cue === 'aboard' ? 'deck_strike' : cue);
      const buffer = await context.startRendering();
      const left = buffer.getChannelData(0), right = buffer.getChannelData(1);
      let peak = 0;
      for (let i = 0; i < buffer.length; i++) peak = Math.max(peak, Math.abs(left[i]), Math.abs(right[i]));
      const result = results[cue] = {
        peakDBFS: +dB(peak).toFixed(2),
        voices: [...engine.played.values()].reduce((a, b) => a + b, 0),
        tailDBFS: +dB(rms(left, 5.9, 6)).toFixed(2),
      };
      if (cue === 'fighter_pass') {
        result.leftLeadDB = +dB(rms(left, 0.04, 0.14) / rms(right, 0.04, 0.14)).toFixed(2);
        result.rightLeadDB = +dB(rms(right, 0.32, 0.46) / rms(left, 0.32, 0.46)).toFixed(2);
      }
    }
    return results;
  });
  console.table(renders);
  for (const [cue, result] of Object.entries(renders)) {
    assert.ok(Number.isFinite(result.peakDBFS) && result.peakDBFS < 0, cue + ' clipped or produced invalid samples');
    assert.ok(result.tailDBFS < -60, cue + ' did not decay');
    if (cue === 'vacuum' || cue === 'muted') {
      assert.equal(result.voices, 0);
      assert.equal(result.peakDBFS, -120);
    } else assert.ok(result.peakDBFS > -48, cue + ' was inaudible');
  }
  assert.equal(renders.penetration.voices, 3);
  assert.ok(renders.hull_rupture.peakDBFS > renders.impact_hull.peakDBFS);
  assert.equal(renders.aboard.peakDBFS, renders.deck_strike.peakDBFS);
  assert.ok(renders.fighter_pass.leftLeadDB > 3 && renders.fighter_pass.rightLeadDB > 3);
  for (const result of [renders.salvo, renders.maximum]) assert.ok(result.voices > 1 && result.voices <= 12);
} finally {
  await browser.close();
}
