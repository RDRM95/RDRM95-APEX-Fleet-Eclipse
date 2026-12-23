import { expect, test } from '@playwright/test';
import { SIGNATURE_SOUNDS } from '../src/audio/signatures';
import { buildCustomBattle } from '../src/scenarios';
import type { App } from '../src/ui/app';

/** Exercise the packaged game's own renderer and audio graph. An isolated
 * effects pass keeps stars and lit hulls out of the colour measurements. */
test('crossover fire is visible at the current position and all voices produce samples', async ({page}) => {
  test.setTimeout(180_000);
  const errors: string[] = [];
  page.on('pageerror', e => errors.push(e.message));
  page.on('console', m => { if (/Shader Error|GL_INVALID|INVALID_OPERATION/.test(m.text())) errors.push(m.text().slice(0,400)); });
  await page.setViewportSize({width:960,height:540});
  await page.goto('/');
  await page.locator('[data-menu="custom-battle"]').waitFor();
  const config = buildCustomBattle({ seed:11, rulesId:'multiverse_crossover', environment:'deep_space', startingDistanceKm:18,
    sideA:{faction:'unsc',name:'A',formation:'line_abreast',counts:{unsc_marathon:2}},
    sideB:{faction:'covenant',name:'B',formation:'line_abreast',counts:{covenant_ccs:1}},
  });
  const result = await page.evaluate(async ({config, ids}) => {
    const app = (window as unknown as {reaperwar:App}).reaperwar;
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
    app.prefs.simulationThread = 'main';
    app.startBattle(config);
    const battle = app.battle!;
    battle.paused = true;
    cancelAnimationFrame(battle['raf']);
    const {view,sim} = battle;
    const {effects:fx, renderer} = view;
    const camera = view.rig.camera.clone();
    camera.position.set(0,0,24);
    camera.lookAt(0,0,0);
    camera.updateMatrixWorld();
    const p = (x:number, y:number) => camera.position.clone().set(x,y,0);
    const weapons = sim.ships.flatMap(s => s.weapons);
    const shot = (signature:string,y:number) => ({
      id:1, pos:p(.5,y), vel:p(12,0), ttl:1, weapon:weapons.find(w => w.def.signature === signature)!.def,
    });
    fx.clear();
    fx.setTracers([shot('mac',.4)],1,.05);
    fx.setMissiles([shot('plasma_torpedo',0)],1,.05,camera.position,1);
    fx.signatures.beam(p(-8,-4),p(8,-4),1,false,.4,1.6,false,0);
    fx.update(.05);
    renderer.setClearColor(0);
    renderer.render(fx.group, camera);
    const canvas = renderer.domElement;
    const copy = document.createElement('canvas');
    copy.width = canvas.width; copy.height = canvas.height;
    const context = copy.getContext('2d')!;
    context.drawImage(canvas,0,0);
    function colour(x:number,y:number) {
      const ndc = p(x,y).project(camera);
      const pixels = context.getImageData((1+ndc.x)*copy.width/2-10,(1-ndc.y)*copy.height/2-10,21,21).data;
      const rgb = [0,0,0];
      for (let i=0; i<pixels.length; i+=4) for (let c=0;c<3;c++) rgb[c]+=pixels[i+c];
      return rgb;
    }
    const visual = [colour(3,4),colour(5,0),colour(0,-4)];
    const regular = [fx['tracerMesh'].count, fx.torpedoes.trails.geometry.instanceCount];
    const Audio = battle['acoustics']['audio'].constructor as new () => import('../src/audio/engine').AudioEngine;
    const previous = window.AudioContext;
    const voices = [];
    try {
      for (const id of ids) {
        const ctx = new OfflineAudioContext(2,72000,24000);
        window.AudioContext = function() { return ctx; } as unknown as typeof AudioContext;
        const engine = new Audio();
        engine.init();
        engine.play(id,0,1,.3,undefined,1.6);
        const samples = (await ctx.startRendering()).getChannelData(1);
        let peak = 0, energy = 0;
        for (const sample of samples) { peak = Math.max(peak,Math.abs(sample)); energy += sample*sample; }
        voices.push({id,peak,rms:Math.sqrt(energy/samples.length)});
      }
    } finally { window.AudioContext = previous; }
    return {visual, regular, voices, gl:renderer.getContext().getError()};
  },{config, ids:SIGNATURE_SOUNDS});
  expect(result.gl).toBe(0);
  expect(result.regular).toEqual([0,0]);
  const [mac,plasma,projector] = result.visual;
  expect(mac[0]).toBeGreaterThan(mac[2]);
  expect(plasma[0]).toBeGreaterThan(plasma[1]);
  expect(projector[2]).toBeGreaterThan(projector[1]);
  for (const {id,rms,peak} of result.voices) {
    expect(rms,id).toBeGreaterThan(.0001);
    expect(peak,id).toBeLessThan(1);
  }
  expect(errors).toEqual([]);
});
