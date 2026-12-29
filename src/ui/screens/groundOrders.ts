import { editGroundBattle } from '@/scenarios/groundBattle';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { groundLand, type MapPoint } from '@/simulation/groundPlan';
import { groundUnit } from '@/simulation/homeGuard';
import { SquadRoutePreview, type CoverRoute } from '@/simulation/squadMovement';
import type { ShipState } from '@/simulation/types';
import { cityGun, grounded } from '@/simulation/vancouver';
import type { BattleController } from '../app';
import { el, fmtTime } from '../dom';
import { CONTACT, groundIcon } from '../sol';
import { GroundMap, inside, insignia, type Box } from './groundMap';
import './groundOrders.css';

const stateLabels={cover:'In cover',exposed:'Exposed',moving:'Moving',seeking:'Taking cover',blocked:'Blocked'};
export const squadState=(s:ShipState)=>s.squadStatus?stateLabels[s.squadStatus]:'Fortified squad';
const live=(s:ShipState)=>s.alive&&!s.escaped;
const action=(cls:string,text:string,onclick:()=>void,title?:string)=>
  el('button',{class:'go-'+cls,onclick,title},text);

/** Only allocate the map and roster while the commander needs them. */
export function groundOrders(ctrl:BattleController){
  let panel:ReturnType<typeof ordersPanel>|undefined;
  const button=action('open','Squad orders',()=>{
    panel??=ordersPanel(ctrl,()=>{panel=undefined;});
  },'Pause to give orders or edit the original deployment');
  button.prepend(insignia('infantry'));
  button.setAttribute('aria-haspopup','dialog');
  return {button,get open(){return !!panel;},refresh:()=>panel?.refresh(),close:()=>panel?.close(false)};
}

function ordersPanel(ctrl:BattleController,dispose:()=>void){
  const plan=ctrl.config.groundPlan!;
  const resume=!ctrl.paused&&!ctrl.sim.finished;
  if(resume)ctrl.togglePause();
  const writable=!ctrl.isReplay&&!ctrl.sim.finished;
  const posts=plan.units.filter(p=>p.kind==='infantry');
  const squads=ctrl.sim.ships.filter(s=>groundUnit(s)==='infantry'&&s.side===ctrl.config.perspectiveSide);
  const selected=new Set<ShipState>();
  const roster=el('div',{class:'go-roster','aria-label':'Marine squads'});
  const heading=el('strong');
  const feedback=el('div',{class:'go-feedback',role:'status'});
  const estimate=el('div',{class:'go-route',hidden:true,role:'status'});
  const preview=new SquadRoutePreview(plan);
  const routes=new Map<ShipState,CoverRoute>();
  const remaining=()=>Math.max(0,ctrl.config.maxDuration-ctrl.sim.time);
  let message='', lastTime=-1;
  const stamp=el('span',{class:'go-time'});
  const map=new GroundMap(draw);
  map.host.classList.add('go-map');
  map.canvas.setAttribute('aria-label','Squad positions, estimated street routes and assigned cover');
  let box:Box|undefined;
  let pointer:{id:number;start:MapPoint;shift:boolean;right:boolean}|undefined;
  let hover:ShipState|undefined;

  const rows=squads.map((s,i)=>{
    const group=posts[i]?.group;
    const status=el('span');
    const health=el('small');
    const number=String(i+1).padStart(2,'0');
    const row=el('button',{class:'go-unit','data-squad':i+1,onclick:(e:MouseEvent)=>select(s,e.shiftKey),
      onmouseenter:()=>highlight(s),onmouseleave:()=>highlight()},[
      insignia(groundIcon('infantry',s.groundVariant)),el('b',{},(s.groundVariant?'UNSC ':'Squad ')+number),el('em',{},group?'G'+group:''),status,health,
    ]);
    if(s.groundVariant)row.querySelector('i')!.style.color=CONTACT.unscSquad.tint;
    roster.append(row);
    return {s,row,group,status,health,number,goal:s.command};
  });

  const all=action('all','All',()=>pick(squads));
  const group=action('group','Same group',()=>{
    const ids=selectedGroups();
    pick(rows.filter(r=>r.group&&ids.has(r.group)).map(r=>r.s));
  },'Select the other squads in the same painted formation');
  const clear=action('clear','Clear',()=>pick([]));
  const hold=action('hold','Hold position',()=>{
    ctrl.orderShips([...selected],{kind:'hold'});
    reply('Holding current positions.');
  },'Stop immediately, even if exposed');
  const cover=action('cover','Seek cover',()=>{
    ctrl.orderShips([...selected],null);
    reply('Seeking the nearest open cover.');
  },'Move to nearby cover and take 40% less direct hull damage');
  const edit=action('edit','Edit layout',()=>confirmEdit(true));
  const prompt=el('div',{class:'go-prompt',hidden:true},[
    el('span',{},'End this battle and edit the starting layout?'),
    action('cancel','Cancel',()=>confirmEdit(false)),
    action('confirm','End & edit',()=>{
      const setup=editGroundBattle(ctrl.config);
      close(false);
      ctrl.app.show('ground',setup);
    }),
  ]);
  const help=el('div',{class:'go-help'},[
    el('span',{},'Drag a box to select · Shift adds squads · Click or right-click to move on the same bank.'),
    el('span',{},'Wheel to zoom · Middle drag to pan'),
  ]);
  const dialog=el('dialog',{class:'go-dialog','aria-labelledby':'go-title'},[
    el('header',{},[
      el('div',{},[el('small',{},'Vancouver  /  Ground command'),el('h2',{id:'go-title'},'Squad orders')]),
      stamp,action('close',resume?'Resume battle':'Back to battle',()=>close()),
    ]),
    el('div',{class:'go-body'},[
      el('section',{class:'go-chart'},[map.host,el('div',{},[estimate,feedback])]),
      el('section',{class:'go-sidebar'},[
        heading,el('div',{class:'go-tools'},[all,group,clear]),roster,
        el('div',{class:'go-actions'},[hold,cover]),
        el('p',{},'Cover cuts direct hull damage by 40%. Warheads and trampling bypass it.'),
        el('div',{class:'go-legend'},[
          el('span',{},'▲ Walker'),el('span',{},'△ Airborne'),el('b',{},'◇ Cover'),
        ]),
      ]),
    ]),
    el('footer',{},[help,edit,prompt]),
  ]);

  function confirmEdit(show:boolean){
    help.hidden=edit.hidden=show;prompt.hidden=!show;
    (show?prompt.querySelector('button')!:edit).focus();
  }

  function close(unpause=true){
    if(!dialog.open)return;
    dialog.close();
    map.dispose();
    dialog.remove();
    dispose();
    if(unpause&&resume&&ctrl.paused&&!ctrl.sim.finished)ctrl.togglePause();
  }

  function highlight(s?:ShipState){hover=s;map.draw();}
  function selectedGroups(){return new Set(rows.filter(r=>r.group&&selected.has(r.s)).map(r=>r.group));}
  function pick(ships:ShipState[],add=false){
    if(!add)selected.clear();
    for(const s of ships)if(live(s))selected.add(s);
    message='';
    refresh();
  }
  function select(s:ShipState,add:boolean){
    if(add&&selected.delete(s))pick([],true);
    else pick([s],add);
  }
  function reply(text:string){
    message=text;
    ctrl.app.playUi('ui_confirm');
    refresh();
  }
  function move(p:MapPoint){
    if(!writable||!selected.size)return;
    if(!groundLand(p.x,p.z)){
      feedback.textContent=message='Choose open land inside the district boundary.';
      return;
    }
    const movers=[...selected].filter(s=>p.x*s.pos.x>0);
    if(!movers.length){
      feedback.textContent=message='Squads cannot cross the inlet. Choose their bank.';
      return;
    }
    // Send a single destination. The street solver assigns distinct open
    // kerbs near it and returns the actual endpoints on the ship commands.
    ctrl.orderShips(movers,{kind:'move',position:{x:p.x/BATTLESPACE_SCALE,y:0,z:p.z/BATTLESPACE_SCALE}},{...p,y:0});
    const skipped=selected.size-movers.length;
    reply('Move order sent to '+movers.length+(movers.length===1?' squad':' squads')+(skipped?' · '+skipped+' on the other bank':''));
  }
  function refreshRoutes(){
    routes.clear();
    const left=remaining();
    let longest=0,slowest=0,late=0;
    if(left>0)for(const s of selected){
      const route=preview.get(s);
      if(!route)continue;
      routes.set(s,route);
      longest=Math.max(longest,route.metres);
      slowest=Math.max(slowest,route.seconds);
      if(route.seconds>left+1e-8)late++;
    }
    estimate.hidden=!routes.size;
    if(!routes.size)return;
    const distance=longest>=1000?(longest/1000).toFixed(2)+' km':Math.round(longest)+' m';
    const eta=fmtTime(Math.ceil(slowest-1e-8));
    estimate.classList.toggle('go-late',late>0);
    estimate.textContent=(routes.size>1?routes.size+' routes · up to ':'Street route · ')+distance+
      '  /  Est. time to cover '+(routes.size>1?'≤ ':'')+eta+'  /  '+fmtTime(Math.floor(left+1e-8))+' left'+
      (late?'  ·  '+late+(late===1?' squad may arrive late':' squads may arrive late'):'');
  }
  function refresh(){
    if(!dialog.open)return;
    // The worker may acknowledge commands on a paused frame. Redraw on
    // those replies or selection changes, not every HUD telemetry sample.
    let count=0,blocked=0,dirty=lastTime!==ctrl.sim.time;
    lastTime=ctrl.sim.time;
    for(const item of rows){
      const {s,row,status,health}=item;
      const alive=live(s);
      if(!alive)selected.delete(s);
      else count++;
      if(selected.has(s)&&s.squadStatus==='blocked')blocked++;
      const pressed=String(selected.has(s));
      if(item.goal!==s.command||row.getAttribute('aria-pressed')!==pressed||row.dataset.state!==(s.squadStatus||'')||row.disabled===alive){
        dirty=true;
        item.goal=s.command;
        row.disabled=!alive;
        row.setAttribute('aria-pressed',pressed);
        row.dataset.state=s.squadStatus||'';
      }
      const state=alive?squadState(s):'Lost';
      if(status.textContent!==state)status.textContent=state;
      const hp=alive?Math.ceil(100*s.hull/s.maxHull)+'%':'';
      if(health.textContent!==hp)health.textContent=hp;
    }
    const summary=selected.size+' selected  /  '+count+' active';
    if(heading.textContent!==summary)heading.textContent=summary;
    if(dirty)stamp.textContent=(ctrl.sim.finished?'Complete':ctrl.isReplay?'Replay paused':'Paused')+' · '+fmtTime(ctrl.sim.time);
    all.disabled=!count;
    group.disabled=!selectedGroups().size;
    clear.disabled=!selected.size;
    hold.disabled=cover.disabled=!writable||!selected.size;
    const note=!count?(squads.length?'No surviving squads.':'No squads deployed. Edit the layout to add marines.'):
      !writable?'Orders unavailable during replay or after battle.':
      blocked?blocked+' blocked · Choose a different street or seek cover.':
      message||(selected.size?'Choose a destination. Squads follow streets to the nearest open cover.':'Select a squad on the map or in the roster.');
    if(feedback.textContent!==note)feedback.textContent=note;
    map.canvas.classList.toggle('go-ready',writable&&!!selected.size);
    if(dirty){refreshRoutes();map.draw();}
  }

  map.canvas.onpointerdown=e=>{
    if(pointer||map.panning||!e.isPrimary)return;
    if(e.button===1||e.altKey){map.startPan(e);return;}
    if(e.button!==0&&e.button!==2)return;
    map.canvas.setPointerCapture(e.pointerId);
    pointer={id:e.pointerId,start:map.world(e),shift:e.shiftKey,right:e.button===2};
  };
  map.canvas.onpointermove=e=>{
    if(!e.isPrimary)return;
    if(map.panning)return map.pan(e);
    if(!pointer||pointer.id!==e.pointerId||pointer.right)return;
    const a=pointer.start,b=map.world(e);
    if(box||Math.hypot(a.x-b.x,a.z-b.z)*map.scale>5){
      box={a,b};map.draw();
    }
  };
  map.canvas.onpointerup=e=>{
    if(!e.isPrimary)return;
    if(map.panning){map.endPan();return;}
    if(!pointer||pointer.id!==e.pointerId)return;
    const {shift,right}=pointer,selection=box;
    pointer=undefined;box=undefined;
    if(selection){pick(squads.filter(s=>inside(s.pos,selection)),shift);map.draw();return;}
    const alive=squads.filter(live);
    const hit=right?-1:map.hit(alive.map(s=>({kind:'infantry',x:s.pos.x,z:s.pos.z})),e);
    if(hit>=0){
      select(alive[hit],shift);
      rows.find(r=>r.s===alive[hit])?.row.scrollIntoView({block:'nearest'});
    }else if(!shift)move(map.world(e));
  };
  map.canvas.onpointercancel=map.canvas.onlostpointercapture=()=>{
    pointer=undefined;box=undefined;map.endPan();map.draw();
  };
  dialog.onkeydown=e=>{
    e.stopPropagation();
    if(e.key==='Escape'&&!prompt.hidden){e.preventDefault();confirmEdit(false);}
  };
  dialog.oncancel=e=>{e.preventDefault();close();};

  function draw(g:CanvasRenderingContext2D){
    for(const s of ctrl.sim.ships){
      if(!live(s))continue;
      if(s.side!==ctrl.config.perspectiveSide){
        const {x,y}=map.point(s.pos);
        const r=s.role==='reaper_capital'?10:6;
        g.beginPath();g.moveTo(x,y-r);g.lineTo(x-r,y+r*.8);g.lineTo(x+r,y+r*.8);g.closePath();
        g.lineWidth=1.8;g.strokeStyle='#ff806b';g.fillStyle=grounded(s)?'#c43f32':'#221d2e';
        g.fill();g.stroke();
      }else{
        const kind=cityGun(s)?'tower':groundUnit(s);
        if(kind&&kind!=='infantry'){
          g.globalAlpha=.55;map.mark(g,{kind,variant:s.groundVariant,...s.pos});g.globalAlpha=1;
        }
      }
    }
    // Keep unselected destinations quiet. Only the selected street
    // routes need a search, and zooming or hovering just reprojects them.
    for(const s of squads)if(live(s)&&s.command?.kind==='move'&&
        (s.squadStatus==='moving'||s.squadStatus==='seeking')){
      const to=map.point(s.command.position),route=routes.get(s);
      const tone=route&&route.seconds>remaining()+1e-8?'#ffb86b':'#91eaff';
      g.save();
      if(route){
        g.lineJoin='round';g.lineCap='round';g.beginPath();
        for(let i=0;i<route.path.length;i++){
          const p=map.point(route.path[i]);
          if(i)g.lineTo(p.x,p.y);else g.moveTo(p.x,p.y);
        }
        g.lineWidth=4;g.strokeStyle='#04131e';g.stroke();
        g.lineWidth=2;g.strokeStyle=tone;g.setLineDash([6,4]);g.stroke();
        g.setLineDash([]);
      }
      g.lineWidth=route?2:1;
      g.strokeStyle=tone;g.fillStyle='#103344';g.globalAlpha=route?1:.55;
      g.translate(to.x,to.y);g.rotate(Math.PI/4);
      g.fillRect(-4,-4,8,8);g.strokeRect(-4,-4,8,8);g.restore();
    }
    for(const {s,number} of rows)if(live(s)){
      const active=selected.has(s)||s===hover;
      const state=s.squadStatus;
      const tint=state==='cover'?CONTACT[groundIcon('infantry',s.groundVariant)].tint:state==='blocked'||state==='exposed'?'#ffb86b':'#7ae4ff';
      map.mark(g,{kind:'infantry',variant:s.groundVariant,...s.pos},active,tint);
      if(active&&(selected.size<=4||map.scale>330||s===hover)){
        const {x,y}=map.point(s.pos);
        g.fillStyle='#071628';g.fillRect(x+12,y-9,22,17);
        g.fillStyle=tint;g.font='bold 11px monospace';g.fillText(number,x+16,y+4);
      }
    }
    if(box)map.box(g,box);
  }
  ctrl.hud.root.append(dialog);
  dialog.showModal();
  map.canvas.focus();
  refresh();
  return {refresh,close};
}
