import { DISTRICTS, type District } from '@/simulation/sectorDefence';
import type { App } from '../app';
import { el } from '../dom';
import { CONTACT, postKind, orbitalPost, type Post } from '../sol';
import { buildCustomBattle, buildScenario } from '@/scenarios';
import { groundPreset } from '@/scenarios/groundBattle';
import { freshSeed } from '@/core/rng';
import type { Garrison } from '@/simulation/homeGuard';
import { lunarDefence, orbitalDefence } from './orbitalDefence';
import cityImage from '../../../docs/vancouver.jpg';
import moonImage from '@/art/luna-guard.webp';
import earthImage from '@/art/earth.webp';
import './solDefence.css';

export type Sector = 'vancouver'|'luna'|'orbit';
const sectors = {
  vancouver:{ name:'Vancouver', type:'Earth surface', img:cityImage, title:'Last flight',
    goal:'Hold the terminal for 90 seconds. Stop the walkers and keep a mobile escort alive until the last flight clears.' },
  luna:{ name:'Luna', type:'Lunar surface', img:moonImage, title:'Earth corridor',
    goal:'Protect the Teraton batteries across the lunar terminator. The Fifth Fleet arrives 45 seconds into the battle.' },
  orbit:{ name:'Earth orbit', type:'Orbital grid', img:earthImage, title:'Orbital guard',
    goal:'Hold the stations above Earth against the invasion fleet. Turian reinforcements arrive after 24 seconds.' },
} as const;
const roles:Record<Post,string>={
  unscSquad:'UNSC infantry',kestrel:'UNSC scout',veil:'Covenant skimmer',
  infantry:'Fortified infantry', tower:'Planetary gun', teraton:'Corridor defence', rover:'Mobile patrol', bastion:'Fixed emplacement',
  artillery:'Mass field', silo:'Mass effect ICBM', hades:'APEX launcher',
  station:'Command & support', platform:'Orbital battery', torpedo:'Orbital salvo',
};

export function solSetup(sector:Exclude<Sector,'vancouver'>, seed:number, mode:Garrison) {
  return sector==='luna' ? {...lunarDefence(seed), garrison:mode} : orbitalDefence(seed);
}
export function solConfig(sector:Sector, seed:number, mode:Garrison, district:District='off') {
  if(sector==='vancouver') return buildScenario('vancouver','prime_apex',seed,{garrison:mode,district});
  const config=buildCustomBattle({...solSetup(sector,seed,mode),ftlTransit:true});
  config.name=sectors[sector].name+' · '+sectors[sector].title;
  config.worldState={...config.worldState,timeLimit:'none'};
  return config;
}

// This is the actual launch roster. Keep previews in sync with presets and scheduled relief.
export function solManifest(config:ReturnType<typeof solConfig>) {
  const posts=new Map<Post,number>();
  let mobile=0, later=0, enemy=0;
  for (const f of config.fleets) for (const ship of f.ships) {
    if(f.side==='B') {enemy+=ship.count; continue;}
    if(f.arrivalTime) {later+=ship.count;continue;}
    const role=postKind({fleetId:f.id,classId:ship.classId}) ??
      (config.environment==='earth_orbit' ? orbitalPost(ship.classId) : undefined);
    if(role) posts.set(role,(posts.get(role)??0)+ship.count);
    else mobile+=ship.count;
  }
  return {posts,mobile,later,enemy};
}

export function renderSol(app:App) {
  const seed=freshSeed();
  let sector:Sector='vancouver', garrison:Garrison='apex', district:District='west';
  const root=el('div',{class:'screen sol-plan'});
  const hero=el('div',{class:'sol-photo','aria-hidden':'true'});
  const nav=el('nav',{'aria-label':'Sol theatre'});
  const title=el('h1'), goal=el('p'), area=el('div',{class:'sol-type'}), summary=el('div',{class:'sol-totals'});
  const heading=el('h2'), table=el('div',{class:'sol-table'}), modes=el('div',{class:'sol-modes',role:'group','aria-label':'Ground forces'});
  const cards=(Object.keys(sectors) as Sector[]).map((key,i)=>{
    const entry=sectors[key];
    return el('button',{'data-sector':key,onclick:()=>{sector=key;app.playUi('ui_click');update();}},[
      el('span',{},'0'+(i+1)),el('b',{},entry.name),el('small',{},entry.type)
    ]);
  });
  nav.append(...cards);
  const choices=(['off','guard','apex'] as const).map((key,i)=>el('button',{
    'data-garrison':key,onclick:()=>{garrison=key;app.playUi('ui_click');update();}
  },['Guns only','Home Guard','APEX'][i]));
  modes.append(...choices);
  const selection=()=>garrison==='off'?'off':district;
  const fort=el('div',{class:'sol-fort'});
  const squadPlan=el('span'),text=el('small');
  const line=el('div',{class:'sol-modes',role:'group','aria-label':'Fortify sector'});
  const zones=(['off','west','east','harbour'] as const).map(key=>el('button',{
    'data-district':key,onclick:()=>{district=key;app.playUi('ui_click');update();}
  },key==='off'?'Off':DISTRICTS[key].name));
  line.append(...zones);
  fort.append(el('div',{class:'sol-fort-title'},[el('b',{},'Fortify sector'),squadPlan]),line,text);
  const update=()=>{
    const site=sectors[sector], config=solConfig(sector,seed,garrison,selection());
    const {posts,mobile,later,enemy}=solManifest(config);
    root.dataset.sector=sector;
    for(const b of cards)b.setAttribute('aria-pressed',String(sector===b.dataset.sector));
    for(const b of choices)b.setAttribute('aria-pressed',String(garrison===b.dataset.garrison));
    hero.style.backgroundImage='url("'+site.img+'")';
    title.textContent=site.title;
    area.textContent=site.name+'   /   '+site.type;
    goal.textContent=site.goal;
    heading.textContent=sector==='orbit'?'Orbital defences':'Surface defences';
    modes.hidden=sector==='orbit';
    fort.hidden=sector!=='vancouver' || garrison==='off';
    for(const b of zones)b.setAttribute('aria-pressed',String(district===b.dataset.district));
    squadPlan.textContent=district==='off'?'No infantry':'6 squads  /  24 marines';
    text.textContent=district==='off'?'Choose a sector to deploy fortified teams.':DISTRICTS[district].description;
    table.replaceChildren(...Array.from(posts,([key,count])=>{
      const row=el('div',{'data-post':key},[
        el('i'),el('b',{},CONTACT[key].name),el('small',{},roles[key]),el('strong',{},String(count).padStart(2,'0'))
      ]);
      row.style.setProperty('--contact',CONTACT[key].tint);
      return row;
    }));
    const stat=(n:number,label:string)=>el('span',{},[el('strong',{},n),label]);
    summary.replaceChildren(stat(mobile,sector==='luna'?'In orbit':'Fleet'),stat([...posts.values()].reduce((a,b)=>a+b,0),'Defences'),
      ...(later?[stat(later,'Relief')]:[]),stat(enemy,'Hostiles'));
  };
  update();
  root.append(hero,
    el('header',{},[el('button',{onclick:()=>app.show('menu')},'‹  Operations'),el('b',{},'Sol defence'),el('span',{},'Prime APEX  /  AU')]),
    el('main',{},[
      el('section',{class:'sol-mission'},[area,title,goal,summary,fort]),
      el('aside',{},[
        el('div',{class:'sol-eyebrow'},'Systems Alliance'),heading,modes,table,
        el('div',{class:'sol-keys'},'Select a defence group in battle to watch its units. Select it again to cycle.'),
        el('div',{class:'sol-go'},[
          el('button',{'data-action':'ground-builder',onclick:()=>app.show('ground',groundPreset(seed,selection(),garrison))},'Ground builder'),
          el('button',{'data-action':'sol-edit',onclick:()=>{
            if(sector==='vancouver')app.show('briefing',{scenarioId:sector,timeline:'prime_apex',seed,garrison,district:selection()});
            else app.show('custom',{template:solSetup(sector,seed,garrison)});
          }},'Customise'),
          el('button',{'data-action':'sol-launch',onclick:()=>{
            app.playUi('ui_confirm');app.startBattle(solConfig(sector,seed,garrison,selection()));
          }},'Launch battle  ›')
        ])
      ])
    ]),nav);
  return root;
}
