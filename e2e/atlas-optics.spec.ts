import { expect, test } from '@playwright/test';
import { buildCustomBattle } from '../src/scenarios';
import type { App } from '../src/ui/app';

const config = buildCustomBattle({ seed:3, rulesId:'canon_me3', environment:'deep_space', startingDistanceKm:36,
  sideA:{faction:'alliance',name:'A',formation:'line_abreast',counts:{alliance_dreadnought:1}},
  sideB:{faction:'reaper',name:'B',formation:'line_abreast',counts:{reaper_destroyer:1}},
});

for (const bloom of [false,true]) test('optics and recovery, bloom '+bloom, async ({page},info) => {
  test.setTimeout(180_000);
  const errors:string[] = [];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if (/Shader Error|GL_INVALID|INVALID_OPERATION/.test(m.text())) errors.push(m.text().slice(0,500));});
  await page.setViewportSize({width:800,height:450});
  await page.goto('/');
  const menu = page.locator('[data-menu="quick-battle"]');
  await menu.waitFor();
  // Simulate the GPU refusing context creation *after* the menu was cleared.
  await page.evaluate(config=>{
    const app = (window as unknown as {reaperwar:App}).reaperwar;
    app.prefs.simulationThread='main';
    const original = app.canvas.getContext;
    try {
      app.canvas.getContext = (()=>null) as typeof original;
      app.startBattle(config);
    } finally {
      app.canvas.getContext = original;
    }
  },config);
  await expect(menu).toBeVisible();
  await expect(page.getByText(/DEPLOYMENT FAILED/)).toBeVisible();
  const result = await page.evaluate(({config,bloom})=>{
    const app = (window as unknown as {reaperwar:App}).reaperwar;
    app.prefs.graphics.quality='low';
    app.prefs.graphics.bloom=bloom;
    app.startBattle(config);
    const battle=app.battle!;
    cancelAnimationFrame(battle['raf']);
    battle.paused=true;
    battle.setCamera('follow');
    const {view}=battle;
    view.rig.yaw=-1.1;
    view.rig.pitch=.19;
    for (let i=0;i<30;i++) view.update(.1,1);
    const {renderer}=view, gl=renderer.getContext();
    renderer.info.autoReset=false;
    const frame=(grade:'film'|'sensor'|'ember'|'clean', strength=1)=>{
      view.settings.grade=grade;
      view.settings.gradeStrength=strength;
      renderer.info.reset();
      view.render();
      const data=new Uint8Array(96*96*4);
      gl.readPixels(0,0,96,96,gl.RGBA,gl.UNSIGNED_BYTE,data);
      const rgb = [0,0,0];
      for(let i=0;i<data.length;i+=4) for(let j=0;j<3;j++) rgb[j]+=data[i+j];
      const snapshot = renderer.domElement.toDataURL('image/jpeg',.94).split(',')[1];
      return {rgb,calls:renderer.info.render.calls,snapshot};
    };
    frame('clean');
    const samples = [frame('clean'),frame('sensor',0),frame('film'),frame('sensor'),frame('ember')];
    view.settings.grade='clean';
    return samples;
  },{config,bloom});
  console.log({bloom,calls:result.map(r=>r.calls),errors});
  for (const [i,label] of ['clean','zero','film','sensor','ember'].entries()) {
    await info.attach(label,{contentType:'image/jpeg',body:Buffer.from(result[i].snapshot,'base64')});
  }
  expect(errors).toEqual([]);
  const [base,off,film,sensor,ember]=result;
  expect(base.calls).toBeGreaterThan(1);
  expect(off).toEqual(base);
  for(const treated of [film,sensor,ember]) {
    expect(treated.calls).toBe(base.calls+(bloom?0:1));
    expect(treated.rgb).not.toEqual(base.rgb);
  }
  expect(sensor.rgb[2]-sensor.rgb[0]).toBeGreaterThan(ember.rgb[2]-ember.rgb[0]);
  await page.keyboard.press('.');
  await page.keyboard.press(',');
  expect(await page.evaluate(()=>{
    const b=(window as unknown as {reaperwar:App}).reaperwar.battle!;
    return [b.view.rig.lens,b.cameraLook];
  })).toEqual(['close','Film']);
});
