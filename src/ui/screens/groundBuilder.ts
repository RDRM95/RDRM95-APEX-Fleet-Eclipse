import { getShipClass } from '@/data/ships';
import { HALO_SUPPORT } from '@/scenarios/haloSurface';
import { portrait } from '../portraits';
import { approaches, capitalApproach } from '@/simulation/vancouver';
import { freshSeed } from '@/core/rng';
import { AIRCRAFT, groundPreset, haloPreset, groundBattle, launchIssue, planCost, price, readGroundSetup, unitName, type GroundSetup } from '@/scenarios/groundBattle';
import { GROUND_CAP, GROUND_KINDS, groundCap, type GroundKind, type GroundVariant, type MapPoint } from '@/simulation/groundPlan';
import { el } from '../dom';
import type { App } from '../app';
import { CONTACT, groundIcon } from '../sol';
import { GroundMap, insignia, inside, type Box } from './groundMap';
import { moveGroup, nextGroup, paint, spacingMin, type Brush, type Draft } from './groundBrush';
import { groundLibrary, saveDraft } from './groundLibrary';
import './groundBuilder.css';

const modes=['Select','Place','Paint','Pan'] as const;
type Mode=typeof modes[number];
const step=Math.PI/12;
function btn(label:string,title:string,fn:()=>void){
  return el('button',{title,'aria-label':title,onclick:fn},label);
}
function numeric(label:string,value:number,min:number,max:number,commit:(n:number)=>void){
  const input=el('input',{type:'number','aria-label':label,value,min,max,step:1});
  input.onchange=()=>{
    const v=Number.isFinite(input.valueAsNumber)?Math.min(max,Math.max(min,Math.round(input.valueAsNumber))):value;
    input.value=String(v);
    if(value!==v)commit(v);
  };
  return input;
}
function toggle(label:string,active:boolean,change:(v:boolean)=>void){
  const input=el('input',{type:'checkbox',checked:active,onchange:()=>change(input.checked)});
  return el('label',{class:'gb-switch'},[input,label]);
}
const format=(v:number)=>v.toLocaleString('en-US');
const headings=(v:number)=>String((Math.round(v*180/Math.PI)%360+360)%360).padStart(3,'0')+'°';

export function renderGroundBuilder(app:App,initial=groundPreset(freshSeed())){
  const root=el('div',{class:'screen ground-builder',tabIndex:-1});
  let model=readGroundSetup(initial);
  const past:GroundSetup[]=[],future:GroundSetup[]=[];
  let mode:Mode='Select',threats=true;
  let panel:'Deploy'|'Halo'|'Forces'=model.halo||model.plan.units.some(p=>p.variant)?'Halo':'Deploy';
  let faction:GroundVariant='unsc';
  const brush:Brush={kind:'infantry',spacing:110,formation:'Line',yaw:0,snap:false};
  let pick=new Set<number>();
  let start:MapPoint|undefined,box:Box|undefined,path:MapPoint[]=[],draft:Draft|undefined;
  let drag=false,add=false;
  const map=new GroundMap(draw);
  const {canvas}=map;
  const sidebar=el('aside'),palette=el('div',{class:'gb-list'}),totals=el('div',{class:'gb-totals'});
  const controls=el('div',{class:'gb-controls'}),hint=el('span',{role:'status'}),coords=el('code');
  const title=el('strong'),note=el('span',{class:'gb-issue',role:'alert'});
  const undo=btn('↶','Undo (Ctrl+Z)',()=>history(false)),redo=btn('↷','Redo (Ctrl+Y)',()=>history(true));
  const launch=btn('Launch battle  ›','Launch battle',()=>{
    try{
      const config=groundBattle(model);
      saveDraft(model);
      app.playUi('ui_confirm');app.startBattle(config);
    }catch(error){say(error instanceof Error?error.message:'Could not launch battle',true);}
  });
  launch.className='gb-primary';launch.dataset.action='launch-ground';
  const layouts=btn('Layouts','Save, load and share layouts',()=>{
    const library=groundLibrary(model,load);
    root.append(library);library.showModal();
  });
  layouts.dataset.action='ground-layouts';
  const tools=modes.map(name=>{
    const b=btn(name,name+' tool',()=>tool(name));b.dataset.tool=name;return b;
  });
  const recon=btn('▲  Walkers','Show walker starts and entry points along the north edge',()=>{
    threats=!threats;recon.setAttribute('aria-pressed',String(threats));map.draw();
  });
  recon.className='gb-recon';recon.setAttribute('aria-pressed','true');
  const tabs=(['Deploy','Halo','Forces'] as const).map(label=>{
    const button=btn(label,label==='Forces'?'Edit fleets and objective':label==='Halo'?'Halo · Allied ground and air units':'Choose ground units',()=>{
      panel=label;
      if(label!=='Forces')cancelPlacement();
      palette.scrollTop=0;refresh();
    });
    button.dataset.groundTab=label;
    return button;
  });
  sidebar.append(el('nav',{},tabs),palette,totals);
  root.append(el('header',{class:'gb-header'},[
    btn('‹  Sol defence','Return to Sol defence',()=>app.show('sol')),
    el('div',{class:'gb-heading'},[el('small',{},'Vancouver  /  Prime APEX  ·  AU'),el('b',{},'Ground builder')]),
    title,layouts,launch]),
    el('main',{},[sidebar,el('section',{class:'gb-workspace'},[
      el('div',{class:'gb-tools'},[...tools,el('span'),recon,undo,redo,
        btn('Clear','Clear all ground units',()=>{pick.clear();change(s=>s.plan.units=[]);})]),
      map.host,controls,el('div',{class:'gb-feedback'},[hint,coords])
    ])]),note);

  function say(text:string,bad=false){
    hint.textContent=text;hint.classList.toggle('bad',bad);
  }
  function help(){
    const what=mode==='Paint'?'Drag to paint. Red sites are skipped.':mode==='Place'?'Click land to place. Press R to turn or Esc to select.':
      mode==='Pan'?'Drag to pan the district.':pick.size?'Drag to move. Shift-click edits individual members.':'Click a unit or drag a box. Shift-click adds to selection.';
    say(what+'   Scroll to zoom.');
  }
  function resetDrag(){
    box=undefined;start=undefined;draft=undefined;drag=false;path=[];map.endPan();
  }
  function load(s:GroundSetup){
    pick.clear();mode='Select';
    panel=s.halo||s.plan.units.some(p=>p.variant)?'Halo':'Deploy';
    apply(s);map.zoom(0);
  }
  function cancelPlacement(){
    if(mode==='Paint'||mode==='Place')mode='Select';
  }
  function apply(next:GroundSetup){
    past.push(model);if(past.length>60)past.shift();
    model=next;future.length=0;saveDraft(model);refresh();
  }
  function change(edit:(s:GroundSetup)=>void){
    const next=structuredClone(model);edit(next);apply(next);
  }
  function history(forward:boolean){
    const target=(forward?future:past).pop();if(!target)return;
    (forward?past:future).push(model);model=target;pick.clear();saveDraft(model);refresh();
  }
  function tool(next:Mode){
    mode=next;
    if(mode==='Place'||mode==='Paint'){
      pick.clear();
      if(panel==='Forces')panel=brush.variant?'Halo':'Deploy';
      if(panel==='Deploy'&&brush.variant)choose('infantry');
      if(panel==='Halo'&&brush.variant!==faction)choose(faction==='unsc'?'infantry':'rover',faction);
    }
    refresh();canvas.focus({preventScroll:true});
  }
  function choose(kind:GroundKind,variant?:GroundVariant){
    if(brush.kind!==kind||brush.variant!==variant)brush.spacing=Math.max(110,Math.ceil(spacingMin(kind,variant)/50)*50);
    brush.kind=kind;brush.variant=variant;
  }
  function refresh(){
    resetDrag();
    undo.disabled=!past.length;redo.disabled=!future.length;
    tabs.forEach(b=>b.setAttribute('aria-pressed',String(panel===b.dataset.groundTab)));
    tabs[1].classList.toggle('has-halo',!!model.halo||model.plan.units.some(u=>u.variant));
    tools.forEach((b,i)=>b.setAttribute('aria-pressed',String(mode===modes[i])));
    canvas.dataset.mode=mode;title.textContent=model.name;
    const issue=launchIssue(model);
    launch.disabled=!!issue;note.textContent=issue??'';note.hidden=!issue;
    if(panel==='Forces')showForces();else if(panel==='Halo')showHalo();else showUnits();
    const {units,budget}=model.plan,cost=planCost(units);
    const budgetSwitch=toggle('Point limit',budget!==undefined,v=>change(s=>{
      s.plan.budget=v?Math.max(2000,Math.ceil(cost/100)*100):undefined;
    }));
    totals.replaceChildren(
      el('div',{},['Ground units',el('b',{},units.length+' / '+GROUND_CAP)]),
      el('div',{},['Ground points',el('b',{class:budget!==undefined&&cost>budget?'bad':''},format(cost))]),
      el('div',{},[budgetSwitch,budget===undefined?el('small',{},'Unlimited'):
        numeric('Ground point limit',budget,1,99999,n=>change(s=>s.plan.budget=n))]));
    showControls();help();map.draw();
  }
  function showUnits(){
    palette.replaceChildren(...GROUND_KINDS.map(kind=>unitButton(kind)));
  }
  function unitButton(kind:GroundKind,variant?:GroundVariant){
    const key=groundIcon(kind,variant),name=unitName(kind,variant);
    const count=model.plan.units.filter(u=>u.kind===kind&&u.variant===variant).length;
    const description=kind==='infantry'?'4 Marines':variant==='unsc'?'6 m scout':'8 m skimmer';
    const b=el('button',{'data-unit':key,title:'Place '+name+' · shared limit '+groundCap(kind),
      'aria-pressed':String(brush.kind===kind&&brush.variant===variant&&(mode==='Paint'||mode==='Place')),
      onclick:()=>{choose(kind,variant);tool(mode==='Paint'?'Paint':'Place');}},[
        insignia(key),el('span',{},[el('b',{},name),el('small',{},price(kind,variant)+' pts'+(variant?'  /  '+description:''))]),
        el('strong',{},count||'–')]);
    b.style.setProperty('--tint',CONTACT[key].tint);return b;
  }
  function airCount(side?:GroundVariant){
    return HALO_SUPPORT.reduce((sum,craft)=>sum+(!side||craft.faction===side?model.halo?.[craft.id]??0:0),0);
  }
  function showHalo(){
    const sideTabs=el('div',{class:'gb-factions'});
    for(const side of ['unsc','covenant'] as const){
      const count=airCount(side)+model.plan.units.filter(u=>u.variant===side).length;
      sideTabs.append(el('button',{'aria-pressed':String(faction===side),'data-detachment':side,
        onclick:()=>{if(faction!==side){faction=side;cancelPlacement();refresh();}}},
        [side==='unsc'?'UNSC':'Covenant',el('small',{},count||'–')]));
    }
    const list=el('div',{class:'gb-wing'});
    for(const {id,name,max} of HALO_SUPPORT){
      const craft=getShipClass(id);
      if(craft.faction!==faction)continue;
      const n=model.halo?.[id]??0;
      const set=(value:number)=>change(s=>{
        s.halo??={};
        if(value)s.halo[id]=value;
        else delete s.halo[id];
        if(!Object.keys(s.halo).length)delete s.halo;
      });
      const minus=btn('−','Remove '+name,()=>set(n-1)),plus=btn('+','Add '+name,()=>set(n+1));
      minus.disabled=n===0;plus.disabled=n===max;
      const label=id==='unsc_longsword'?'C709 Longsword':name;
      const metres=format(craft.lengthM.value)+' m';
      list.append(el('div',{'data-air':id,title:craft.name+' · '+metres+' · maximum '+max,
        class:n?'deployed':''},[portrait(id),el('span',{},[el('b',{},label),el('small',{},metres)]),
          el('div',{},[minus,numeric(name,n,0,max,set),plus])]));
    }
    const demo=btn('Load joint relief','Load the joint relief preset. Undo restores your layout.',()=>load(haloPreset(model.seed)));
    demo.dataset.action='joint-relief';
    palette.replaceChildren(sideTabs,el('div',{class:'gb-allied'},'Allied ground units'),
      ...(faction==='unsc'?[unitButton('infantry',faction)]:[]),unitButton('rover',faction),
      el('div',{class:'gb-allied'},'Air support  /  '+(faction==='unsc'?'West End':'East Bank')),
      list,el('div',{class:'gb-relief'},[demo,el('small',{},'Both factions defend Vancouver.')]));
  }
  function showForces(){
    const list=el('div',{class:'gb-forces'});
    const hold=model.plan.objective==='hold';
    const objective=el('select',{'aria-label':'Objective',onchange:()=>change(s=>{
      s.plan.objective=objective.value==='hold'?'hold':'evacuation';
    })},[el('option',{value:'hold',selected:hold},'Hold ground'),el('option',{value:'evacuation',selected:!hold},'Last flight')]);
    list.append(objective);
    if(hold)list.append(el('div',{class:'gb-duration'},[
      'Hold for (90–600 s)',numeric('Hold duration in seconds',model.plan.holdSeconds??90,90,600,n=>change(s=>s.plan.holdSeconds=n))
    ]));
    list.append(el('p',{},hold?'Keep one ground unit or escort alive.':'Keep a mobile escort alive for 90 s.'));

    AIRCRAFT.forEach(([,label,max],i)=>{
      if(i===0||i===4)list.append(el('h3',{},i?'Reaper assault':'Alliance support'));
      const set=(n:number)=>change(s=>s.forces[i]=n);
      const n=model.forces[i];
      const minus=btn('−','Remove '+label,()=>set(n-1));
      const plus=btn('+','Add '+label,()=>set(n+1));
      minus.disabled=!n;plus.disabled=n>=max;
      list.append(el('div',{},[el('span',{},label),minus,numeric(label,n,0,max,set),plus]));
    });
    list.append(el('div',{class:'gb-seed'},['Seed',numeric('Battle seed',model.seed,0,0xffffffff,n=>change(s=>s.seed=n)),
      btn('↻','Random seed',()=>change(s=>s.seed=freshSeed()))]));
    palette.replaceChildren(list);
  }
  function showControls(){
    controls.replaceChildren();
    const rotate=(dir:number)=>btn(dir<0?'↶ 15°':'15° ↷',dir<0?'Turn left':'Turn right (R)',()=>{
      if(mode==='Select')transform(step*dir);
      else{brush.yaw+=step*dir;showControls();}
    });
    if(mode==='Paint'||mode==='Place'){
      if(mode==='Paint'){
        const shapes=el('div',{class:'gb-shapes'});
        for(const shape of ['Line','Arc','Ranks','Trace'] as const){
          const b=btn(shape,shape+' formation',()=>{brush.formation=shape;showControls();});
          b.setAttribute('aria-pressed',String(brush.formation===shape));shapes.append(b);
        }
        controls.append(shapes,el('label',{},['Spacing ',numeric('Spacing in metres',brush.spacing,spacingMin(brush.kind,brush.variant),1500,
          n=>{brush.spacing=n;showControls();}),' m']));
      }else controls.append(el('b',{},unitName(brush.kind,brush.variant)));
      controls.append(toggle('Snap to streets',brush.snap,v=>brush.snap=v),el('span'),
        rotate(-1),el('code',{},headings(brush.yaw)),rotate(1));
    }else if(mode==='Select'&&pick.size){
      const single=pick.size===1?model.plan.units[[...pick][0]]:null;
      const linked=[...pick].some(i=>model.plan.units[i].group);
      controls.append(el('b',{},single?unitName(single.kind,single.variant)+'  '+headings(single.yaw):pick.size+' selected'),
        el('span'),rotate(-1),rotate(1));
      if(pick.size>1)controls.append(btn('Group','Group selection',()=>group(true)));
      if(linked)controls.append(btn('Ungroup','Ungroup selection',()=>group(false)));
      controls.append(btn('Mirror','Copy across the inlet',mirror),btn('Duplicate','Duplicate selection (Ctrl+D)',()=>transform(0,true)),btn('Delete','Remove selection',remove));
    }else{
      controls.append(el('b',{},model.plan.objective==='hold'?'Hold ground':'Last flight'),
        el('small',{},(model.plan.objective==='hold'?model.plan.holdSeconds??90:90)+' s  /  '+model.forces.slice(0,4).reduce((a,b)=>a+b,airCount())+' air support  /  '+model.forces.slice(4).reduce((a,b)=>a+b,0)+' hostiles'),
        el('span'),btn('Select all','Select all ground units',selectAll));
    }
  }
  function selectAll(){
    pick=new Set(model.plan.units.map((_,i)=>i));tool('Select');
  }
  function mirror(){
    const copy=moveGroup(model.plan,pick,{x:0,z:0},0,true,true);
    commit(copy,true);
  }
  function group(link:boolean){
    change(s=>{
      const id=link?nextGroup(s.plan):0;
      for(const i of pick)s.plan.units[i].group=id;
    });
  }
  function remove(){
    if(!pick.size)return;
    change(s=>{s.plan.units=s.plan.units.filter((_,i)=>!pick.has(i));pick.clear();});
  }
  function transform(angle:number,duplicate=false){
    if(!pick.size)return;
    let d:Draft;
    if(duplicate){
      // Test local offsets around the selection. Respect the whole footprint,
      // caps and price before adding any copy to the plan.
      search:for(const r of [.06,.12,.2,.32,.45,.6,.8,1.1,1.4]){
        for(let i=0;i<8;i++){
          d=moveGroup(model.plan,pick,{x:r*Math.sin(i*Math.PI/4),z:r*Math.cos(i*Math.PI/4)},0,true);
          if(d.accepted.length)break search;
        }
      }
    }else d=moveGroup(model.plan,pick,{x:0,z:0},angle);
    commit(d!,duplicate);
  }
  function commit(d:Draft,append:boolean){
    if(!d.accepted.length){
      resetDrag();say(d.reason??'No open sites',true);map.draw();return;
    }
    change(s=>{
      if(append){
        if(mode==='Select')pick=new Set(d.accepted.map((_,i)=>s.plan.units.length+i));
        s.plan.units.push(...d.accepted);
      }else{
        let j=0;
        s.plan.units=s.plan.units.map((u,i)=>pick.has(i)?d.accepted[j++]:u);
      }
    });
    say((append?'Placed ':'Updated ')+d.accepted.length+(d.rejected.length?'  /  skipped '+d.rejected.length+' · '+d.reason:''),!!d.rejected.length);
  }

  function draw(g:CanvasRenderingContext2D){
    if(threats){
      const walker=([x,z]:readonly number[],capital=false)=>{
        const p=map.point({x,z:Math.min(z,1.94)});
        const r=capital?11:7;
        g.save();g.translate(p.x,p.y);g.lineWidth=1.5;
        g.fillStyle='#a13831';g.strokeStyle='#ff9881';
        g.beginPath();g.moveTo(0,-r);g.lineTo(-r,r*.8);g.lineTo(r,r*.8);g.closePath();g.fill();g.stroke();
        if(capital){
          g.fillStyle='#ffddba';g.fillRect(-1.3,-2,2.6,8);
          g.setLineDash([3,5]);g.strokeStyle='#fa806c91';g.beginPath();g.moveTo(0,r);g.lineTo(0,r+Math.min(50,map.scale*.3));g.stroke();
        }
        g.restore();
      };
      if(model.forces[4])walker(capitalApproach,true);
      for(let i=0;i<model.forces[5];i++)walker(approaches[i]);
    }
    const groups=new Map<number,MapPoint[]>();
    model.plan.units.forEach((u,i)=>{
      if(!pick.has(i)||!u.group)return;
      if(!groups.has(u.group))groups.set(u.group,[]);
      groups.get(u.group)!.push(u);
    });
    g.strokeStyle='#a3e3ffaa';g.setLineDash([4,4]);
    for(const group of groups.values()){
      g.beginPath();
      for(const p of group){const {x,y}=map.point(p);g.lineTo(x,y);}
      g.stroke();
    }
    g.setLineDash([]);
    model.plan.units.forEach((u,i)=>{
      g.globalAlpha=drag&&draft&&pick.has(i)?.35:1;
      map.mark(g,u,pick.has(i));
    });
    g.globalAlpha=1;
    if(draft){
      for(const p of draft.accepted)map.mark(g,p,false,'#65ffca');
      for(const p of draft.rejected)map.mark(g,p,false,'#ff7162');
    }
    if(box)map.box(g,box);
  }
  function preview(p:MapPoint){
    if(mode==='Place'||mode==='Paint'){
      if(start){
        const a=path.at(-1)!;
        if(Math.hypot(p.x-a.x,p.z-a.z)*map.scale>1)path.push(p);
      }
      draft=paint(model.plan,brush,start?path:[p],mode==='Place');
      if(start)say(draft.accepted.length+' ready  /  '+format(price(brush.kind,brush.variant)*draft.accepted.length)+' pts'+
        (draft.reason?'  ·  '+draft.reason:''),!!draft.reason);
      else if(draft.reason)say(draft.reason,true);
      else help();
    }else if(start){
      if(drag){
        if(Math.hypot(p.x-start.x,p.z-start.z)*map.scale>2){
          draft=moveGroup(model.plan,pick,{x:p.x-start.x,z:p.z-start.z});
          say(draft.reason??'Release to move '+pick.size+' units',!!draft.reason);
        }else draft=undefined;
      }else box={a:start,b:p};
    }
    map.draw();
  }
  canvas.onpointerdown=e=>{
    if(!e.isPrimary||start||map.panning)return;
    canvas.focus({preventScroll:true});
    if(mode==='Pan'||e.button!==0||e.altKey){
      draft=undefined;map.startPan(e);map.draw();return;
    }
    start=map.world(e);path=[start];add=e.shiftKey;
    if(mode==='Select'){
      const i=map.hit(model.plan.units,e);
      if(i>=0){
        if(add){
          if(pick.has(i))pick.delete(i);else pick.add(i);
          resetDrag();showControls();help();map.draw();return;
        }
        if(!pick.has(i)){
          const group=model.plan.units[i].group;
          pick=new Set([i]);
          if(group)model.plan.units.forEach((u,j)=>{if(u.group===group)pick.add(j);});
        }
        drag=true;
      }else if(!add)pick.clear();
      showControls();help();
    }
    canvas.setPointerCapture(e.pointerId);preview(start);
  };
  canvas.onpointermove=e=>{
    if(!e.isPrimary)return;
    if(map.panning){map.pan(e);return;}
    const p=map.world(e);
    coords.textContent=Math.round(p.x*1000)+' / '+Math.round(p.z*1000)+' m';
    if(start||mode==='Paint'||mode==='Place')preview(p);
  };
  canvas.onpointerup=e=>{
    if(!e.isPrimary)return;
    if(map.panning){map.endPan();return;}
    if(!start)return;
    preview(map.world(e));
    if(draft){commit(draft,!drag);return;}
    if(box){
      if(!add)pick.clear();
      const area=box;
      model.plan.units.forEach((u,i)=>{if(inside(u,area))pick.add(i);});
    }
    resetDrag();showControls();help();map.draw();
  };
  canvas.onpointerleave=()=>{
    coords.textContent='';
    if(!start){draft=undefined;map.draw();help();}
  };
  canvas.onpointercancel=canvas.onlostpointercapture=()=>{if(start||map.panning){resetDrag();help();map.draw();}};
  map.onChange=()=>{if(!start)draft=undefined;};
  root.onkeydown=e=>{
    if(e.target instanceof Element&&e.target.closest('input,select,dialog'))return;
    const key=e.key.toLowerCase(),ctrl=e.ctrlKey||e.metaKey;
    if(key==='escape'){pick.clear();tool('Select');}
    else if(ctrl&&key==='z')history(e.shiftKey);
    else if(ctrl&&key==='y')history(true);
    else if(ctrl&&key==='a')selectAll();
    else if(ctrl&&key==='d')transform(0,true);
    else if(key==='delete'||key==='backspace')remove();
    else if(key==='r'&&!ctrl){
      if(pick.size)transform(step*(e.shiftKey?-1:1));
      else{brush.yaw+=step*(e.shiftKey?-1:1);draft=undefined;showControls();map.draw();}
    }else return;
    e.preventDefault();e.stopPropagation();
    canvas.focus({preventScroll:true});
  };
  refresh();return root;
}
