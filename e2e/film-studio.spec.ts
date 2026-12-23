import { expect, test } from '@playwright/test';
import type { App } from '../src/ui/app';

test('Director studio follows a live Rift patrol and gives the battle controls back', async ({ page }, info) => {
  const capture = async (id:string) => {
    if(process.env.FILM_QA) await page.screenshot({path:info.outputPath(id+'.png')});
  };
  test.setTimeout(240_000);
  const errors: string[] = [];
  page.on('pageerror', error => errors.push(error.message));
  page.on('console', message => {
    if (message.type() === 'error' && /WebGL|Shader Error|GL_INVALID/.test(message.text()))
      errors.push(message.text().slice(0, 400));
  });
  await page.setViewportSize({ width: 1280, height: 720 });
  await page.goto('/');
  const launch = page.locator('[data-action="director-studio"]');
  const editor = page.locator('[data-screen="studio"]');
  const theatre = page.locator('[data-screen="theatre"]');
  const shots = editor.locator('[data-film="shot"]');
  await launch.waitFor();
  await page.evaluate(() => {
    const app = (window as unknown as { reaperwar: App }).reaperwar;
    app.prefs.simulationThread = 'main';
    app.prefs.graphics.quality = 'low';
    app.prefs.graphics.bloom = false;
  });
  await capture('menu');
  await launch.click();
  await expect(editor).toBeVisible({ timeout: 60_000 });
  await expect(shots).toHaveCount(4);

  const state = () => page.evaluate(() => {
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    const run = b.studio.run;
    const frame = run?.frame;
    const seat = frame && b.sim.getShip(frame.subjectId);
    const focus = frame?.lookId ? b.sim.getShip(frame.lookId) : undefined;
    return {
      seed: b.config.seed, paused: b.paused, active: b.studio.active, theatre: b.inTheatre,
      hud: b.hudLevel, overlay: b.overlay.visible, speed: b.speed, camera: b.view.rig.mode,
      cuts: run?.cuts.map(cut => cut.beat), view: frame?.view, focus: focus?.classId,
      canopy: document.body.classList.contains('film-canopy'),
      hull: seat?.classId, alive: seat?.alive, ordered: !!seat?.command,
      gl: b.view.renderer.getContext().getError(),
    };
  });
  await capture('studio');
  const before = await state();
  expect(before).toMatchObject({ seed: 2186, paused: true, theatre: false, gl: 0 });

  // Freeze on the opening shot within the click task. On a slow software
  // renderer an actionability wait after Play can span several real frames.
  const play = editor.locator('[data-film="play"]');
  await expect(play).toBeVisible();
  await expect(play).toBeEnabled();
  await play.evaluate(button => {
    (button as HTMLButtonElement).click();
    const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
    if (!b.paused) b.togglePause();
  });
  await expect(editor).toBeHidden();
  await expect(theatre).toBeVisible();
  await expect.poll(state, { timeout: 30_000 }).toMatchObject({
    active: true, theatre: true, hud: 'none', overlay: false,
    cuts: ['open'], view: 'wide', hull: 'cerberus_klendagon', camera: 'cinematic',
  });

  await capture('opening');
  // Only advance the fixed-step battle. Its normal event queue, director and
  // render loop must discover each cue, pick a seat and move the camera.
  const advance = async (seconds: number) => {
    await page.evaluate(async to => {
      const b = (window as unknown as { reaperwar: App }).reaperwar.battle!;
      if (!b.paused) throw new Error('The studio resumed a paused take');
      while (!b.sim.finished && b.sim.time + 1e-6 < to) {
        const tick = b.sim.tick;
        b.sim.step();
        if (b.sim.tick === tick) throw new Error('A main-thread simulation is required to step this battle');
      }
      await new Promise(resolve => requestAnimationFrame(() => requestAnimationFrame(resolve)));
    }, seconds);
    await capture('take-'+seconds);
    return state();
  };
  const cockpit = {
    view: 'fighter', camera: 'cockpit', hull: 'cerberus_fighter', alive: true,
    canopy: true, focus: 'cerberus_klendagon', ordered: false, gl: 0,
  };
  expect(await advance(6)).toMatchObject({ ...cockpit, cuts: ['open', 'charge'], speed: .5 });
  expect(await advance(8.7)).toMatchObject({ ...cockpit, cuts: ['open', 'charge', 'rift'], speed: .25 });
  expect(await advance(10)).toMatchObject({
    cuts: ['open', 'charge', 'rift', 'impact'], view: 'reverse', camera: 'cinematic',
    hull: 'cerberus_klendagon', speed: .5, canopy: false, gl: 0,
  });

  await page.keyboard.press('t');
  await expect(theatre).toBeHidden();
  const restored = {
    active: false, theatre: false, hud: before.hud, overlay: before.overlay, canopy: false,
    camera: before.camera, speed: before.speed, gl: 0,
  };
  expect(await state()).toMatchObject(restored);
  await capture('restored');
  await page.keyboard.press('i');
  await expect(editor).toBeVisible();
  await editor.locator('[data-film="brief"]').fill([
    'Open wide on Klendagon for 4.5 seconds',
    'When Klendagon fires, stay in a Cerberus fighter cockpit for 4s at quarter speed',
  ].join('\n'));
  await editor.locator('[data-film="apply"]').click();
  await expect(shots).toHaveCount(2);
  await page.keyboard.press('Escape');
  await expect(editor).toBeHidden();
  await expect(page.locator('[data-action="pause"]')).toBeVisible();
  expect(await state()).toMatchObject(restored);
  expect(errors).toEqual([]);
});

test('a selected pilot gets the first take without accepting the helm or changing orders', async ({page})=>{
  test.setTimeout(180_000);
  await page.setViewportSize({width:960,height:600});
  await page.goto('/');
  await page.locator('[data-menu="director-studio"]').waitFor();
  const requested=await page.evaluate(()=>{
    const app=(window as unknown as {reaperwar:App}).reaperwar;
    app.prefs.graphics.quality='low';
    app.prefs.graphics.bloom=false;
    app.prefs.simulationThread='main';
    app.startBattle({
      id:'pilot-test', name:'Patrol', scenarioId:'custom', seed:2186,
      rules:app.getTimeline('prime_apex'), environment:'deep_space', maxDuration:180,
      perspectiveSide:'A', objective:'Monitor patrol', fleets:[
        {id:'screen',name:'Flight',faction:'alliance',side:'A',playerControlled:true,
          formation:'line_abreast',position:{x:0,y:0,z:-12},heading:{x:0,y:0,z:1},
          ships:[{classId:'alliance_cruiser',count:1},{classId:'alliance_fighter',count:4}]},
        {id:'vanguard',name:'Reapers',faction:'reaper',side:'B',oculus:0,
          formation:'line_abreast',position:{x:0,y:0,z:12},heading:{x:0,y:0,z:-1},
          ships:[{classId:'reaper_destroyer',count:1}]},
      ],
    });
    const b=app.battle!;
    b.togglePause();
    const id=b.sim.ships.filter(s=>s.role==='fighter').at(-1)!.id;
    b.select(id);
    return id;
  });
  await page.keyboard.press('i');
  await expect(page.locator('[data-film="title"]')).toHaveValue('Fighter patrol');
  await expect(page.locator('[data-film="ride"]')).toBeChecked();
  const state=await page.locator('[data-film="play"]').evaluate(btn=>{
    (btn as HTMLButtonElement).click();
    const b=(window as unknown as {reaperwar:App}).reaperwar.battle!;
    return {id:b.view.followId, camera:b.cameraMode, controlled:!!b.helm,
      selected:[...b.view.selectedIds], ordered:!!b.sim.getShip(b.view.followId!)?.command};
  });
  expect(state).toEqual({id:requested,camera:'cockpit',controlled:false,selected:[requested],ordered:false});
});
