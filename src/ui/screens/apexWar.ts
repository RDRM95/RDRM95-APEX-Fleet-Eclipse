import type { App } from '../app';
import { freshSeed } from '@/core/rng';
import { APEX_CAMPAIGN, buildApexOperation } from '@/scenarios/apexCampaign';
import { SOL_SCENARIOS } from '@/system/solScenario';
import { getShipClass } from '@/data/ships';
import { createShipyard } from '../shipyard';
import { el, fmtTime } from '../dom';
import './apexWar.css';

export function renderApexWar(app: App, selected?:string) {
  const log=app.prefs.apexRecord??{};
  const yard=createShipyard(), list=el('nav',{'aria-label':'War chronology'});
  const title=el('h1'), era=el('div',{class:'aw-era'}), briefing=el('p'), objective=el('p');
  const manifest=el('div',{class:'aw-manifest'}), classes=el('div',{class:'aw-ships'});
  const order=el('div',{class:'aw-order'}), last=el('div',{class:'aw-last'});
  const scale=el('select',{'aria-label':'Deployed strength'},
    [[1,'Full'],[.5,'Half'],[.25,'Quarter']].map(([value,name])=>el('option',{value},String(name))));
  const seed=el('input',{type:'number',value:freshSeed(),min:1,max:2147483647,required:true});
  const launch=el('button',{class:'aw-start','data-action':'launch-war'});
  const settings=el('div',{class:'aw-config'},[el('label',{},['Strength',scale]),el('label',{},['Seed',seed]),
    el('button',{title:'Draw a new seed',onclick:()=>seed.value=String(freshSeed())},'↻')]);
  const tabs=el('div',{class:'aw-tabs'});
  const routes=[...APEX_CAMPAIGN.map((o,i)=>({id:o.id,name:o.name,era:o.era.slice(0,4),number:String(i+1).padStart(2,'0')})),
    ...SOL_SCENARIOS.map((o,i)=>({id:o.id,name:o.name,era:'SOL',number:i?'B':'A'}))];
  const current=routes.find(o=>o.id===selected)??routes.find(o=>!log[o.id])??routes[0];
  const buttons=routes.map(route=>el('button',{'data-operation':route.id,onclick:()=>choose(route.id)},[
    el('small',{},route.era),el('span',{},route.name),el('i',{},log[route.id]?'✓':route.number)]));
  list.append(...buttons.slice(0,APEX_CAMPAIGN.length),el('div',{class:'aw-split'},'Sol system  /  Standalone'),...buttons.slice(APEX_CAMPAIGN.length));
  function choose(id:string) {
    const op=APEX_CAMPAIGN.find(o=>o.id===id), sol=SOL_SCENARIOS.find(o=>o.id===id);
    const bahak=id==='bahak';
    const route=routes.find(o=>o.id===id)!;
    buttons.forEach(b=>b.setAttribute('aria-current',String(b.dataset.operation===id)));
    title.textContent=route.name;
    era.textContent=op?op.era+'    /    '+op.sector:'Sol  /  Six simultaneous fronts';
    briefing.textContent=op?.briefing??sol!.blurb;
    objective.textContent=op?.objective??(id==='sol_system'?'Hold Earth. Use Shift + U to send your fleets between the six sites.':'Escort the Crucible to Earth. Keep it alive at the Citadel for 100 seconds.');
    const models=op?.spotlight??(id==='sol_system'?['alliance_dreadnought','reaper_capital']:['crucible','destiny_ascension','reaper_capital']);
    function inspect(key:string) {
      yard.select(getShipClass(key));
      for(const b of classes.querySelectorAll('button'))b.setAttribute('aria-pressed',String(b.dataset.ship===key));
    }
    classes.replaceChildren(...models.map(key=>el('button',{'data-ship':key,onclick:()=>inspect(key),title:getShipClass(key).name},getShipClass(key).shortName || getShipClass(key).name)));
    inspect(models[0]);
    const prior=log[id];
    last.textContent=prior?'Last run   /   '+prior:'';
    settings.hidden=bahak;
    scale.parentElement!.hidden=!!sol;
    scale.value=String([1,.5,.25].includes(app.prefs.apexScale??0)?app.prefs.apexScale:1);
    const refresh=()=>{
      if(bahak){
        order.textContent='Timed intercept';
        manifest.replaceChildren(...['Object Rho · EDI link','Aratoht evacuated','No fleet deployment'].map(line=>el('div',{},line)));return;
      }
      if(sol){
        order.textContent='System command';
        manifest.replaceChildren(...['Earth orbit · Luna · Mars','Jupiter · Saturn · Charon','U  Sensors     Shift + U  Map',app.getTimeline(app.prefs.lastTimelineId).name].map(line=>el('div',{},line)));return;
      }
      const cfg=buildApexOperation(id,1,Number(scale.value));
      const count=(fleet:typeof cfg.fleets[number])=>fleet.ships.reduce((sum,s)=>sum+s.count,0);
      const total=cfg.fleets.reduce((sum,f)=>sum+count(f),0);
      order.textContent=total.toLocaleString('en-US')+' hulls  /  Before launches';
      manifest.replaceChildren(...[...cfg.fleets].sort((a,b)=>(a.arrivalTime??0)-(b.arrivalTime??0)).map(f=>
        el('div',{'data-side':f.side,title:f.ships.map(s=>s.count+' × '+getShipClass(s.classId).name).join('\n')},
          [el('time',{},f.arrivalTime?'+'+fmtTime(f.arrivalTime):'Start'),el('span',{},f.name),el('b',{},count(f).toLocaleString('en-US'))])));
    };
    scale.onchange=()=>{app.prefs.apexScale=Number(scale.value);void app.savePrefs();refresh();};
    refresh();
    launch.textContent=bahak?'Open intercept  ›':sol?'Command Sol  ›':'Deploy fleets  ›';
    launch.onclick=()=>{
      if(!bahak && !seed.reportValidity())return;
      app.playUi('ui_confirm');
      if(bahak)app.show('arrival');
      else if(sol)app.startSystem(sol.build(app.getTimeline(app.prefs.lastTimelineId),seed.valueAsNumber));
      else app.startBattle(buildApexOperation(id,seed.valueAsNumber,Number(scale.value)));
    };
  }
  const go=(id:string)=>{choose(id);buttons.find(b=>b.dataset.operation===id)?.scrollIntoView({block:'nearest'});};
  tabs.append(el('button',{onclick:()=>app.show('war_films',{id:buttons.find(b=>b.getAttribute('aria-current')==='true')?.dataset.operation})},'War films'),el('button',{onclick:()=>go('citadel')},'War record'),el('button',{onclick:()=>go('second-earth')},'Final stand'),
    el('button',{onclick:()=>go('sol_system')},'Sol system'));
  const root=el('section',{class:'screen aw-room yard-database'},[
    el('header',{},[el('button',{onclick:()=>app.show('menu')},'‹   Operations'),el('b',{},'APEX   /   2183 – 2195'),tabs]),
    el('div',{class:'aw-layout'},[
      list,el('article',{},[era,title,briefing,yard.host,classes]),
      el('aside',{},[el('h2',{},'Mission orders'),objective,order,manifest,last])]),
    el('footer',{},[el('span',{},'War record   /   '+APEX_CAMPAIGN.filter(o=>log[o.id]).length+' of '+APEX_CAMPAIGN.length+' played'),settings,launch])
  ]);
  choose(current.id);
  requestAnimationFrame(()=>buttons.find(b=>b.dataset.operation===current.id)?.scrollIntoView({block:'nearest'}));
  return root;
}
