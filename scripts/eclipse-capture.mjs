// npm run build or npm run eclipse, then
// node --import tsx/esm scripts/eclipse-capture.mjs [URL|html] [out-dir] [width] [scene...]
import { chromium } from '@playwright/test';
import { mkdirSync, existsSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { buildCustomBattle } from '../src/scenarios/index.ts';
const [src='dist-standalone/APEX Fleet - Eclipse.html',out='e2e-screenshots/eclipse',w='1280',...scenes]=process.argv.slice(2);
const enabled = name => !scenes.length || scenes.includes(name);
const base = src.startsWith('http') ? src : pathToFileURL(resolve(src)).href;
const width=Number(w),height=Math.round(width*9/16);
const browser=await chromium.launch({executablePath:process.env.CHROMIUM_EXECUTABLE_PATH || (existsSync('/usr/bin/chromium')?'/usr/bin/chromium':undefined),
  args:process.env.HARDWARE ? [] : ['--use-angle=swiftshader','--enable-unsafe-swiftshader','--disable-gpu-compositing']});
mkdirSync(out,{recursive:true});
const errors=[];
const report={width,height};
try {
 const page=await browser.newPage({viewport:{width,height},reducedMotion:'reduce'});
 page.setDefaultTimeout(120000);
 page.on('pageerror',e=>errors.push(e.message));
 page.on('console',m=>{if(m.type()==='error'||m.text().includes('GL_INVALID')){errors.push(m.text());console.error(m.text().slice(0,1400))}});
 page.on('request',r=>{if(src.endsWith('.html') && /^https?:/.test(r.url()) && (new URL(r.url()).origin !== new URL(base).origin || !r.isNavigationRequest())) errors.push('External URL '+r.url())});
 const shot=async (name)=>{
   await page.screenshot({path:out+'/'+name+'.png',animations:'disabled'});
   console.log(name,report[name]??'');
 };
 const open=async(q='')=>{
   const url=new URL(base);
   url.searchParams.set('profile','local-gpu');
   for(const [k,v] of new URLSearchParams(q))url.searchParams.set(k,v);
   await page.goto(url.href);
   await page.waitForFunction(()=>window.reaperwar?.prefs?.hardwareProfile === 'local-gpu' && document.querySelector('#boot.hidden'));
   await page.evaluate(()=>document.fonts.ready);
 };
 await open();
 if(enabled('menu')) await shot('menu');
 for(const id of ['reaper_capital','sovereign','alliance_titan','alliance_dreadnought']) if(enabled(id)){
   await open('expand=1&ship='+id);
   await page.locator('.shipyard[data-state=ready]').waitFor();
   await shot(id);
 }
 for(const [kind,id,tick,yaw,tilt,distance] of [
    ['reaper','reaper_capital',56,0.88,.24,1.28],
    ['titan','alliance_titan',55,2.45,.27,1.12],
    ['battle','alliance_dreadnought',160,2.75,.22,1.16],
    ['tactical','alliance_dreadnought',160,2.45,.32,35],
    ['cockpit','alliance_dreadnought',106,0,0,1]
 ]){
  if (!enabled(kind)) continue;
  await open();
  const cfg=buildCustomBattle({seed:52,rulesId:'prime_apex',environment:'earth_orbit',startingDistanceKm:62,maxDuration:360,
    sideA:{faction:'alliance',name:'Alliance',formation:'line_abreast',counts:{alliance_titan:1,alliance_dreadnought:4,alliance_cruiser:6,alliance_fighter:22}},
    sideB:{faction:'reaper',name:'Reapers',formation:'strike_wedge',counts:{reaper_capital:5,reaper_destroyer:9}}});
  report[kind]=await page.evaluate(async({cfg,kind,id,tick,yaw,tilt,distance})=>{
    const app=window.reaperwar;
    app.prefs.simulationThread='main';
    app.startBattle(cfg);
    const b=app.battle,v=b.view,sim=b.sim;
    b.paused=true;
    cancelAnimationFrame(b.raf);
    const ship=sim.ships.find(s=>s.classId===id);
    b.select(ship.id);
    v.followId=ship.id;
    b.setCamera(kind==='cockpit'?'cockpit':'follow');
    while(sim.tick<tick&&!sim.finished){sim.step();v.update(.05,1)}
    if(kind!=='cockpit'){
      const body=v.visuals.get(ship.id).built;
      const p=body.group.position.clone(),len=body.lengthUnits;
      const c=v.rig.camera;
      b.setCamera('free');
      const off=p.clone().set(Math.cos(tilt)*Math.sin(yaw),Math.sin(tilt),Math.cos(tilt)*Math.cos(yaw));
      c.position.copy(p).addScaledVector(off,len*distance);
      c.lookAt(p);c.near=.02;c.fov=40;c.updateProjectionMatrix();c.updateMatrixWorld();
      v.updateCamera=()=>{};
      v.update(0,1);
    }
    b.hud.root.style.visibility='hidden';
    document.querySelector('#overlay-canvas').style.visibility='hidden';
    document.querySelector('#ui').style.visibility='hidden';
    const frame=()=>{v.update(0,1);v.render()};
    await new Promise(ok=>setTimeout(ok,750));
    frame();
    return {tick:sim.tick,alive:sim.ships.filter(s=>s.alive).length,draws:v.drawCalls,triangles:v.triangles,renderer:v.renderer.getContext().getParameter(7937),shadows:v.renderer.shadowMap.enabled};
  },{cfg,kind,id,tick,yaw,tilt,distance});
  await shot(kind);
 }
} finally {await browser.close();writeFileSync(out+'/audit.json',JSON.stringify({report,errors},null,2))}
if(errors.length)throw Error(errors.join('\n').slice(0,1600));
