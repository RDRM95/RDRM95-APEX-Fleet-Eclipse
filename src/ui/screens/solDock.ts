import type { BattleController } from '../app';
import type { ShipState } from '@/simulation/types';
import { el } from '../dom';
import { CONTACT, orbitalPost, postKind, solTheatre, type Post } from '../sol';
import { groundOrders, squadState } from './groundOrders';

/** One stable control per role, independent of the number of contacts.
 * The HUD refreshes these at telemetry cadence, including while paused. */
export function solDock(ctrl:BattleController) {
  const sector=solTheatre(ctrl.config);
  if(!sector) return;
  const orbital=sector==='orbit', city=sector==='vancouver';
  const {view,overlay}=ctrl;
  const panel=el('section',{class:'sol-dock','aria-label':'Defence cameras'});
  const title=el('button',{class:'sol-fold','aria-expanded':'true',title:'Fold or expand the defence groups',
    onclick:()=>{
      const folded=panel.classList.toggle('folded');
      title.setAttribute('aria-expanded',String(!folded));
    }},[el('b',{},orbital?'Orbital grid':city?'Vancouver':'Luna'),el('span')]);
  const mode=el('button',{'data-action':'toggle-dots',title:'Switch between dots and labels for this battle',
    onclick:()=>{
      if(!overlay.visible) ctrl.toggleOverlay();
      else overlay.dotOverride=!overlay.useDots(view);
      refresh();
    }});
  const foot=el('span');
  const overview=el('button',{'data-action':'return-defence',onclick:()=>{
    ctrl.setCamera('tactical');
    if(city) view.cityView('harbour');
    else if(saved) view.rig.frameSurface(saved.eye,saved.look);
    saved=undefined;
    refresh();
  }},'Overview');
  let saved:{eye:typeof view.rig.focus;look:typeof view.rig.focus}|undefined;
  const groups=el('div',{class:'sol-groups'});
  const status=el('div',{class:'sol-current'},[foot,overview]);
  const key=el('div',{class:'sol-key'},[el('span',{},'●  Allies'),el('span',{},'▲  Hostiles')]);
  const orders=ctrl.config.groundPlan?groundOrders(ctrl):undefined;
  panel.append(el('header',{},[title,mode]));
  if(orders)panel.append(orders.button);
  panel.append(groups,key,status);
  const rows=new Map<Post,{units:ShipState[];button:HTMLButtonElement;count:HTMLElement; index:number}>();
  let known=-1;
  function add(role:Post,ship:ShipState) {
    let row=rows.get(role);
    if (!row) {
      const contact=CONTACT[role], count=el('span');
      const button=el('button',{'data-watch':role,title:'Watch '+contact.name+' · press again to cycle',onclick:()=>{
        const item=rows.get(role)!;
        for(let k=0;k<item.units.length;k++){
          item.index=(item.index+1)%item.units.length;
          const s=item.units[item.index];
          if(!s.alive||s.escaped)continue;
          if(!city && !saved) saved={eye:view.rig.camera.position.clone(),look:view.rig.focus.clone()};
          if(!orbital) ctrl.watchPost(s.id);
          else {view.followId=s.id;ctrl.setCamera('follow');}
          refresh();
          return;
        }
      }},[el('i'),el('b',{},contact.name),count]);
      button.style.setProperty('--contact',contact.tint);
      groups.append(button);
      rows.set(role,row={button,units:[],count,index:-1});
    }
    row.units.push(ship);
  }
  function refresh() {
    // Arrivals append to the simulation, and the worker mirror keeps identities stable.
    const ships=ctrl.sim.ships;
    if(known!==ships.length){
      for(let i=Math.max(0,known);i<ships.length;i++){
        const s=ships[i];
        if(s.side!==ctrl.config.perspectiveSide)continue;
        const role=orbital?orbitalPost(s.classId):postKind(s);
        if(role) add(role,s);
      }
      known=ships.length;
    }
    const dots=overlay.useDots(view);
    mode.textContent=!overlay.visible?'Off':dots?'Dots':'Labels';
    mode.setAttribute('aria-pressed',String(dots&&overlay.visible));
    key.hidden=!overlay.visible||!dots;
    const id=orbital && view.rig.mode==='follow'?view.followId:view.watchedGuardId;
    let watched:ShipState|undefined;
    for(const row of rows.values()){
      let live=0, active=false;
      for(const s of row.units) if(s.alive&&!s.escaped) {
        live++;
        if(s.id===id){active=true;watched=s;}
      }
      const text=live+'/'+row.units.length;
      if(row.count.textContent!==text)row.count.textContent=text;
      row.button.disabled=!live;
      row.button.setAttribute('aria-pressed',String(active));
    }
    status.hidden=!watched&&!saved;
    if(!status.hidden)foot.textContent=watched ? watched.name+' · '+Math.ceil(100*watched.hull/watched.maxHull)+'%'+
      (watched.squadStatus?' · '+squadState(watched):'') : 'Return to fleet';
  }
  return {panel,refresh,orders};
}
