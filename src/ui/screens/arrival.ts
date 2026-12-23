import { arrivalAt, FINAL_BURN, FIRST_TRANSIT, LAST_COMMAND, WAVE_CLEAR, type ArrivalResult } from '@/scenarios/arrival';
import { createArrivalSequence } from '@/rendering/arrivalSequence';
import type { App } from '../app';
import { el } from '../dom';

const reports: Record<ArrivalResult, [string,string]> = {
  early:['Premature detonation','Alpha is gone. Part of the vanguard was still in FTL when the shock front passed. The remaining Reapers can regroup outside Bahak.'],
  hit:['Six months won','Alpha is destroyed. The entire first wave bound for the Batarians was caught in the detonation. One quarter of the Reaper armada is gone. The Hegemony has six months to prepare the Khar’shan Line.'],
  late:['The line is breached','The first Reapers reached the relay corridor. The Batarian frontier is already under attack.'],
};
export function renderArrival(app: App) {
  const back=()=>app.show('apex_war','bahak');
  const host=el('div',{class:'ar-space'});
  const timer=el('strong'), phase=el('span'), predicted=el('span');
  const marker=el('i'), track=el('div',{class:'ar-track'},[el('b'),marker]);
  const hint=el('div',{class:'ar-hint'},'Final course correction takes five seconds. Commit with 3.50 to 1.50 seconds left on the FTL clock.');
  const launch=el('button',{class:'aw-start','data-action':'burn'},'Start countdown');
  const controls=el('section',{class:'ar-console'},[phase,timer,track,predicted,hint,launch]);
  const pause=el('button',{disabled:true},'Pause');
  const root=el('section',{class:'screen ar-event'},[
    host,el('header',{},[el('button',{onclick:back},'‹  War record'), 'BAHAK  /  ALPHA RELAY',pause]),
    el('div',{class:'ar-source'},[el('b',{},'PROJECT BASE'),el('span',{},'Aratoht evacuated  ·  Final convoy clear'),el('span',{},'Object Rho  /  EDI timing link')]),controls,
  ]);
  let t=-20, burn:number|null=null, running=false, started=false, finished=false, last=0, prior=t;
  let scene: ReturnType<typeof createArrivalSequence>;
  try { scene=createArrivalSequence(host,app.prefs.graphics.quality==='low'); }
  catch {
    controls.replaceChildren(el('h1',{},'Orbital display unavailable'),el('p',{},'WebGL could not initialise. Close other 3D tabs or check browser hardware acceleration.'),el('button',{onclick:back},'Return to war record'));
    return root;
  }
  function advance(now:number) {
    // A click can arrive after the next frame's RAF timestamp was sampled.
    // Never count that interval twice when starting or resuming the clock.
    if(now<=last)return;
    if(running && !document.hidden) t+=Math.min(.5,(now-last)/1000);
    last=now;
  }
  pause.onclick=()=>{
    advance(performance.now());running=!running;
    pause.textContent=running?'Pause':'Resume';launch.disabled=!running||burn!==null||t>LAST_COMMAND;
  };
  launch.onclick=()=>{
    advance(performance.now());
    if(!started) { started=running=true;pause.disabled=false;launch.textContent='Commit burn';app.playUi('ui_confirm'); }
    else if(running && burn===null && t<=LAST_COMMAND) {
      burn=t;launch.disabled=true;launch.textContent='Burn committed';app.playUi('ma_large');
      hint.textContent='Course locked. Asteroid on final approach.';
    }
  };
  const signed=(v:number)=>(v<0?'−':'+')+Math.abs(v).toFixed(2)+' s';
  function frame(now:number) {
    if(!root.isConnected) { scene.dispose();return; }
    advance(now);
    const state=arrivalAt(t,burn), elapsed=state.sinceImpact;
    const forecast=state.impact??t+FINAL_BURN;
    const windowOpen=forecast>=WAVE_CLEAR&&forecast<=FIRST_TRANSIT;
    if(prior<0 && t>=0 && elapsed===null)app.playUi('reaper_beam');
    if(state.impact!==null&&prior<state.impact&&elapsed!==null)app.playUi('nuclear_external');
    if(burn===null && t<0 && t>-6 && Math.floor(prior)!==Math.floor(t))app.playUi('ui_click');
    scene.update(state);
    prior=t;
    if(!finished) {
      phase.textContent=elapsed!==null?'Relay detonation':t<0?'First FTL exit':t<WAVE_CLEAR?'Vanguard emerging':t<=FIRST_TRANSIT?'Wave in realspace':'Relay passage';
      timer.textContent=elapsed===null?signed(t):'T '+signed(elapsed);
      predicted.textContent=t>LAST_COMMAND&&burn===null?'Correction window closed':'Impact relative to first exit   '+signed(forecast);
      marker.style.left=Math.min(100,Math.max(0,(forecast+15)*5))+'%';
      controls.classList.toggle('ready',windowOpen);
      if(started) {
        launch.textContent=burn!==null?'Burn committed':t>LAST_COMMAND?'Signal lost':windowOpen?'Commit burn now':'Commit burn';
        launch.disabled=!running||burn!==null||t>LAST_COMMAND;
      }
      if(state.outcome && (elapsed!==null?elapsed>=3:t>=7)) {
        const [title,detail]=reports[state.outcome];finished=true;pause.disabled=true;
        root.dataset.outcome=state.outcome;
        app.recordOperation('bahak',state.outcome==='hit'?'Intercepted':state.outcome==='early'?'Early':'Late');
        controls.replaceChildren(el('span',{},'PROJECT BASE   /   AFTER ACTION'),el('h1',{},title),el('p',{},detail),
          el('button',{onclick:()=>app.show('arrival')},'Retry intercept'),
          el('button',{class:'aw-start',onclick:()=>app.show('apex_war','kharshan')},'The Khar’shan Line  ›'));
      }
    }
    if(finished && (elapsed??t-FIRST_TRANSIT)>=5) { running=false;scene.dispose(true);return; }
    requestAnimationFrame(frame);
  }
  requestAnimationFrame(frame);
  return root;
}
