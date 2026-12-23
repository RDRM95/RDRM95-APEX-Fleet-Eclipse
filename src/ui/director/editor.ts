import { EXAMPLE_BRIEF, FILM_PRESETS, parseBrief, validatePlan } from '@/director/brief';
import { BEATS, RATES, VIEWS, type FilmBeat, type FilmCue, type FilmPlan } from '@/director/types';
import type { LiveDirector } from '@/director/live';
import type { BattleController } from '../app';
import { el, fmtTime } from '../dom';

const LIBRARY='apex.film.plans.v1';
interface EditOptions {
  battle:BattleController; initial:FilmPlan; selected?:string; previous?:Pick<LiveDirector,'cuts'>; supported:boolean;
  exit:(plan:FilmPlan,action?:{record:boolean;restart:boolean;shuffle?:boolean})=>void;
}
const eventTitle:Record<FilmBeat,string>={
  open:'Opening', time:'Timed cut', action:'Any action', volley:'Opening fire', charge:'Rift charge',
  rift:'Rift discharge', impact:'Impact', beam:'Reaper fire', torpedo:'Torpedo launch',
  barrier:'Barrier failure', loss:'Ship lost', jump:'FTL exit', arrival:'Reinforcements', launch:'Fighter launch',
};
const plain=(s:string)=>s.replace(/_/g,' ').replace(/^./,x=>x.toUpperCase());
function button(id:string, text:string, click:()=>void, tip?:string) {
  return el('button',{type:'button','data-film':id,title:tip??text,onclick:click},text);
}
function field(title:string, input:HTMLElement, tip?:string) {
  return el('label',{title:tip},[el('span',{},title),input]);
}
function select<T extends string|number>(values:readonly T[], value:T, show:(v:T)=>string, change:(v:T)=>void) {
  const node=el('select',{}, values.map(v=>el('option',{value:String(v),selected:v===value},show(v))));
  node.onchange=()=>change(values[node.selectedIndex]);
  return node;
}
function library():FilmPlan[] {
  try {
    const data:unknown=JSON.parse(localStorage.getItem(LIBRARY)??'[]');
    return Array.isArray(data) ? data.slice(0,64).map(validatePlan) : [];
  } catch { return []; }
}
function download(plan:FilmPlan) {
  const url=URL.createObjectURL(new Blob([JSON.stringify(plan,null,2)],{type:'application/json'}));
  el('a',{href:url,download:(plan.title.replace(/[^a-z0-9]+/gi,'-')||'APEX')+'.film.json'}).click();
  setTimeout(()=>URL.revokeObjectURL(url),10_000);
}

export function editPlan({battle:b,initial,selected,previous,supported,exit}:EditOptions) {
  let draft=structuredClone(initial), active=0;
  const root=el('dialog',{class:'film','data-screen':'studio','aria-label':'Director studio'});
  const note=el('div',{class:'film-note',role:'status','aria-live':'polite'});
  const message=(text:string,error=false)=>{ note.textContent=text; note.classList.toggle('error',error); };
  const check=(use:(plan:FilmPlan)=>void)=>{
    try {use(validatePlan(draft));}catch(e){message(e instanceof Error ? e.message : 'Invalid shot list.',true);}
  };
  const picker=el('select',{'aria-label':'Load preset or saved film','data-film':'presets'});
  const title=el('input',{type:'text','aria-label':'Film title',maxLength:120,'data-film':'title',oninput:()=>{draft.title=title.value;}});
  const list=el('div',{class:'film-list','aria-label':'Shot list'});
  const rows:HTMLButtonElement[]=[];
  const form=el('div',{class:'film-fields'});
  const ride=el('input',{type:'checkbox','data-film':'ride',onchange:()=>{draft.ride=ride.checked;}});
  const bars=el('input',{type:'checkbox','data-film':'bars',onchange:()=>{draft.bars=bars.checked;}});
  const restart=el('input',{type:'checkbox','data-film':'restart'});
  const names=new Set(['selected','event','target','fighter','carrier','dreadnought','cruiser','frigate','A','B']);
  for(const fleet of b.config.fleets) {
    names.add(fleet.faction);
    for (const ship of fleet.ships) names.add(ship.classId);
  }
  for(const ship of b.sim.ships) if(names.size<150) names.add(ship.name);
  const matches=el('datalist',{id:'film-subjects'},[...names].map(value=>el('option',{value})));
  function rowContent(index:number) {
    const c=draft.cues[index], row=rows[index];
    const when=(c.beat==='time' ? '' : eventTitle[c.beat])+(c.at || c.beat==='time' ? ' +'+c.at+'s':'');
    const name=plain(c.view)+(c.subject ? ' · '+plain(c.subject) : '');
    row.replaceChildren(el('b',{},String(index+1).padStart(2,'0')),el('span',{title:when},when),
      el('strong',{title:name},name),el('small',{},c.hold+'s  '+c.rate+'×'));
    row.setAttribute('aria-pressed',String(index===active));
  }
  function focusShot(index:number) {
    active=index;
    rows.forEach((_,i)=>rowContent(i));
    form.replaceChildren();
    const c=draft.cues[active];
    if (!c) {
      form.append(el('p',{},'With no planned cuts the director follows the action. Enable Fighter patrol to stay in one cockpit.'));
      return;
    }
    const changed=()=>rowContent(active);
    function timing(key:'hold'|'at',min:number,max:number) {
      const input=el('input',{type:'number',value:c[key],min,max,step:'any','data-film':key});
      input.oninput=()=>{ c[key]=input.valueAsNumber;changed(); };
      return input;
    }
    function subject(key:'subject'|'watch',placeholder:string) {
      const input=el('input',{type:'text',list:'film-subjects',value:c[key],maxLength:80,placeholder,'data-film':key});
      input.oninput=()=>{c[key]=input.value;changed();};
      return input;
    }
    function move(delta:number) {
      const i=active+delta;
      if (i<0||i>=draft.cues.length) return;
      draft.cues.splice(i,0,...draft.cues.splice(active,1));
      render(i);
    }
    form.append(el('div',{class:'film-line'},[
      el('b',{},'Shot '+String(active+1).padStart(2,'0')),
      button('up','↑',()=>move(-1),'Raise priority'),button('down','↓',()=>move(1),'Lower priority'),
      button('duplicate','Duplicate',()=>add({...c})),button('delete','Remove',()=>{
        draft.cues.splice(active,1);render(Math.max(0,active-1));
      }),
    ]),el('div',{class:'film-grid'},[
      field('Trigger',select(BEATS,c.beat,x=>eventTitle[x],x=>{c.beat=x;changed();})),
      field('After · s',timing('at',0,86400),'Seconds of battle time from Play. Events before this point are ignored.'),
      field('Watch for',subject('watch','Any ship'),'Filter events by source or look toward a ship in a timed shot'),
      field('Camera',select(VIEWS,c.view,plain,x=>{c.view=x;changed();})),
      field('Hold · s',timing('hold',1,120),'Minimum screen time at this speed. Timed cuts can interrupt.'),
      field('Ride with',subject('subject','Best view'),'Choose a ship, class, side, selected ship, event source or target'),
      field('Speed',select(RATES,c.rate,x=>x+'×',x=>{c.rate=x;changed();})),
    ]));
  }
  function render(index=0) {
    list.replaceChildren();
    rows.length=0;
    draft.cues.forEach((_,i)=>{
      const buttonRow=button('shot','',()=>focusShot(i),'Edit shot '+(i+1));
      rows.push(buttonRow);
      list.append(buttonRow);
    });
    focusShot(index);
    const row=rows[active];
    if(row) list.scrollTop=Math.max(0,row.offsetTop-list.clientHeight+row.offsetHeight);
  }
  function add(c:FilmCue) {
    if (draft.cues.length>=64) return message('A take holds up to 64 shots.',true);
    const i=Math.min(active+1,draft.cues.length);
    draft.cues.splice(i,0,c);render(i);
  }
  function load(next:FilmPlan) {
    draft=structuredClone(next); title.value=draft.title;
    ride.checked=draft.ride; bars.checked=draft.bars;
    message(''); render();
  }
  function refreshPicker() {
    const saved=library();
    picker.replaceChildren(el('option',{value:''},'Load shot list…'),
      ...[...FILM_PRESETS,...saved].map((p,i)=>el('option',{value:String(i)},(i>=FILM_PRESETS.length?'Saved · ':'')+p.title)));
    picker.onchange=()=>{
      if(picker.value!=='') load([...FILM_PRESETS,...saved][Number(picker.value)]);
      picker.value='';
    };
  }
  function save(plan:FilmPlan) {
    const items=[plan,...library().filter(x=>x.title!==plan.title)];
    if(items.length>64) return message('Library full. Export the shot list or reuse a saved title.',true);
    localStorage.setItem(LIBRARY,JSON.stringify(items));
    refreshPicker();message('Saved “'+plan.title+'” on this device.');
  }
  const file=el('input',{type:'file',accept:'.json,application/json',hidden:true});
  file.onchange=async()=>{
    const source=file.files?.[0];file.value='';
    if (!source) return;
    try {
      if(source.size>256*1024) throw Error('Choose a shot list smaller than 256 KB.');
      load(validatePlan(JSON.parse(await source.text())));
    } catch(e) {message(e instanceof Error?e.message:'Could not load the shot list.',true);}
  };
  const brief=el('textarea',{'aria-label':'Describe shots','data-film':'brief',maxLength:12000,
    spellcheck:false,placeholder:'Open wide for 5s\nWhen the Reapers fire, cut to a fighter cockpit for 6s at half speed'});
  if (initial.title===FILM_PRESETS[1].title) brief.value=EXAMPLE_BRIEF;
  function applyBrief() {
    const result=parseBrief(brief.value);
    if(result.errors.length) return message(result.errors.join('  '),true);
    draft.cues=result.cues;
    render();message('Applied '+draft.cues.length+' shots. Review them before playback.');
  }
  const cancel=()=>exit(initial);
  root.oncancel=e=>{e.preventDefault();cancel();};
  const play=(record:boolean)=>check(plan=>exit(plan,{record,restart:restart.checked}));
  const pilot=selected && b.sim.getShip(selected);
  const recordButton=button('record','●  Record & play',()=>play(true));
  if(!supported) {recordButton.disabled=true;recordButton.title='Video recording unavailable in this browser';}
  const log=el('details',{class:'film-log'},[el('summary',{},'Last take · '+(previous?.cuts.length??0)+' camera cues')]);
  if(previous) for(const c of previous.cuts.slice().reverse()) log.append(el('div',{},[
    el('b',{},c.time.toFixed(2)+'s '),eventTitle[c.beat]+' / '+plain(c.view)+' · '+c.name+' · '+c.rate+'×',
  ]));
  const restartAllowed=!b.campaignLink && !b.civilizationLink && b.sim.time>0;
  root.append(matches,file,
    el('header',{},[el('div',{},[el('small',{},'APEX   /   CINEMATICS'),el('h2',{},'Director studio')]),
      el('div',{class:'film-meta'},[el('strong',{},b.config.fleets[0]?.name??b.config.name),
        el('span',{},'Seed '+b.config.seed+'   /   '+fmtTime(b.sim.time)+'   /   Paused')]),
      button('cancel','Esc',cancel,'Close and resume')]),
    el('div',{class:'film-tools'},[title,picker,button('save','Save',()=>check(save),'Save by title on this device'),
      button('import','Import',()=>file.click()),button('export','Export',()=>check(download),'Export camera plan as JSON')]),
    el('div',{class:'film-body'},[
      el('section',{},[
        el('div',{class:'film-line'},[el('b',{},'Shot list'),button('add','+ Add shot',()=>{
          const prev=draft.cues[active];
          add({beat:'time',at:prev?prev.at+prev.hold*prev.rate:0,view:'track',watch:'',subject:'',rate:1,hold:5});
        })]),list,form,
        el('p',{},'Shots wait for real events. Timed cuts start from Play. Earlier rows have priority when events overlap.'),
      ]),
      el('aside',{},[
        el('div',{class:'film-line'},[el('b',{},'Describe shots'),button('example','Example',()=>{brief.value=EXAMPLE_BRIEF;})]),
        el('p',{},'One direction per line. The offline parser understands cameras, events, ship names, timing and speed.'),
        brief,button('apply','Apply to shot list',applyBrief,'Replace the current list with these directions'),
        el('div',{class:'film-options'},[
          el('label',{},[ride,'Fighter patrol between shots']),
          el('label',{},[bars,'Cinema bars · 2.39∶1']),
          restartAllowed && el('label',{},[restart,'Restart battle with this seed']),
        ]),
        el('p',{},pilot?'Selected · '+pilot.name:'Select a fighter before pressing I to ride with that pilot.'),
        previous && log,
      ]),
    ]),
    note,
    el('footer',{},[
      el('span',{},['Clean game video + game audio',el('small',{},'Shift + I to save   /   5 min or 512 MB')]),
      button('shuffle','Shuffle',()=>exit(draft,{record:false,restart:false,shuffle:true}),
        'Cover this battle with live shots. Your shot list stays editable. Shift + T for another mix.'),
      recordButton,button('play','▶  Play',()=>play(false)),
    ]));
  refreshPicker(); load(initial);
  return root;
}
