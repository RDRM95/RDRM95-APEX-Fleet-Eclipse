import type { BattleController } from '../app';
import { KM } from '@/rendering/geometry';
import { el } from '../dom';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { isNovaTarget, novaAffected, NOVA_RADIUS } from '@/simulation/nova';
import type { ShipState } from '@/simulation/types';
import './novaDock.css';

/** A fleet action. Reviewing a field never changes selection, steering or the fleet's attack orders. */
export function novaDock(ctrl: BattleController) {
  const groups = ctrl.config.fleets.filter(f => f.novaBomb && f.faction === 'unsc' &&
    f.playerControlled && f.side === ctrl.config.perspectiveSide);
  if (!groups.length || ctrl.config.rules.strictLore) return;
  const sim = ctrl.sim;
  const rig = ctrl.view.rig;
  let before: {focus: typeof rig.focus; distance: number} | undefined;
  function centrePreview(ship:ShipState) {
    if (rig.mode !== 'tactical') return;
    before ??= {focus:rig.focus.clone(), distance:rig.distance};
    // Put the field in the open space between the console rails.
    rig.focus.set(ship.pos.x,ship.pos.y,ship.pos.z).multiplyScalar(KM);
    rig.distance = NOVA_RADIUS * KM * 5.6 / Math.min(1,rig.camera.aspect);
  }
  let fleetId = groups[0].id;
  let targetId: string | undefined;
  let alliesShown = 0;
  const active = () => targetId ? sim.getShip(targetId) : undefined;
  const radius = Math.round(NOVA_RADIUS / BATTLESPACE_SCALE);
  const status = el('span', {class:'nv-count'});
  const toggle = el('button', {type:'button', class:'nv-handle','data-action':'nova-open',
    'aria-expanded':'false', onclick: () => review.hidden ? open() : close()}, [
    el('i', {'aria-hidden':'true'}), el('b', {}, 'NOVA Bomb'), status,
  ]);
  const label = el('b');
  const hostile = el('span');
  const friendly = el('strong');
  const fleet = el('select', {'aria-label':'UNSC fleet', hidden:groups.length === 1,
    onchange:()=>{ fleetId=fleet.value; refresh(); }},groups.map(f=>el('option',{value:f.id},f.name)));
  const cancel = el('button',{type:'button','aria-label':'Cancel NOVA Bomb','data-action':'nova-cancel',onclick:()=>close()},'×');
  const prev = el('button',{type:'button','aria-label':'Previous hostile',onclick:()=>cycle(-1)},'‹');
  const next = el('button',{type:'button','aria-label':'Next hostile',onclick:()=>cycle(1)},'›');
  const locate = el('button',{type:'button',class:'nv-locate',title:'Centre tactical view on this ship',onclick:()=>{
    const ship = active();
    if (!isNovaTarget(sim, fleetId, ship)) return;
    ctrl.setCamera('tactical');
    centrePreview(ship);
  }}, label);
  const confirm = el('button',{type:'button',class:'nv-release','data-action':'nova-confirm',onclick:commit});
  const review = el('div',{class:'nv-review',hidden:true},[
    el('header',{},[el('span',{},'UNSC   /   Single use'),cancel]),
    fleet,
    el('div',{class:'nv-contacts'},[prev,locate,next]),
    el('div',{class:'nv-tally'},[el('span',{},radius+' km radius'),hostile,friendly]),
    confirm,
  ]);
  const panel = el('section',{class:'nova-dock','aria-label':'UNSC NOVA Bomb'},[review,toggle]);
  const ring = el('div',{class:'nova-field',hidden:true,'aria-hidden':'true'},el('i'));

  function close(committed=false) {
    if (before && !committed && rig.mode==='tactical') {
      rig.focus.copy(before.focus);
      rig.distance = before.distance;
    }
    before=undefined;
    const wasOpen = !review.hidden;
    ring.hidden = review.hidden = true;
    targetId = undefined;
    toggle.setAttribute('aria-expanded','false');
    if (wasOpen && !panel.hidden) toggle.focus({preventScroll:true});
    return wasOpen;
  }

  function open() {
    if (sim.novaStatus(fleetId) !== 'ready') return;
    // Honour an explicit selection first. Otherwise show a large hostile, never silently
    // replace it if it leaves the field between the review and the second click.
    let pick: ShipState | undefined;
    for (const ship of sim.ships) {
      if (!isNovaTarget(sim,fleetId,ship)) continue;
      if (ctrl.view.selectedIds.has(ship.id)) { pick=ship; break; }
      if (!pick || ship.lengthKm > pick.lengthKm) pick=ship;
    }
    targetId = pick?.id;
    if (pick) centrePreview(pick);
    review.hidden = false;
    toggle.setAttribute('aria-expanded','true');
    refresh();
  }

  function cycle(step:number) {
    const n=sim.ships.length;
    let i=sim.ships.findIndex(s=>s.id===targetId);
    if (i<0 && step<0) i=0;
    for (let j=0; j<n; j++) {
      i=(i+n+step)%n;
      const ship=sim.ships[i];
      if (isNovaTarget(sim,fleetId,ship)) {targetId=ship.id; centrePreview(ship); break;}
    }
    refresh();
  }

  function commit() {
    const ship = active();
    if (review.hidden || sim.novaStatus(fleetId)!=='ready' || !isNovaTarget(sim,fleetId,ship)) return refresh();
    // Recheck the moving field before committing, even between HUD updates.
    const previous = alliesShown;
    refresh();
    if (alliesShown>previous) {
      ctrl.hud.toast('Allied ships entered the field. Review before confirming.');
      return;
    }
    if (!sim.releaseNova(fleetId,ship.id)) return refresh();
    close(true);
    if (ctrl.paused) ctrl.togglePause();
    refresh();
  }

  function refresh() {
    if (panel.hidden) return;
    const ready = groups.filter(f=>sim.novaStatus(f.id)==='ready');
    if (review.hidden) fleetId=ready[0]?.id ?? groups[0].id;
    if (groups.length>1) {
      for (const opt of fleet.options) opt.disabled=sim.novaStatus(opt.value)!=='ready';
      fleet.value=fleetId;
    }
    toggle.disabled=review.hidden && !ready.length;
    status.textContent = !review.hidden ? 'Cancel' : ready.length ? ready.length+' ready' :
      groups.every(f=>sim.novaStatus(f.id)==='spent') ? 'Spent' : 'Standby';
    if (review.hidden) return;
    const target=active();
    const valid=isNovaTarget(sim,fleetId,target);
    const available=sim.novaStatus(fleetId)==='ready';
    let foes=0;
    alliesShown=0;
    if (valid) for (const ship of sim.ships) {
      if (!novaAffected(sim,ship,target.pos)) continue;
      if (ship.side===ctrl.config.perspectiveSide) alliesShown++;
      else foes++;
    }
    label.textContent=valid ? target.name : targetId ? 'Contact lost · choose another' : 'Choose a contact';
    locate.disabled=!valid;
    hostile.textContent=foes+' hostile';
    friendly.textContent=alliesShown+' allied';
    panel.classList.toggle('nv-danger',alliesShown>0);
    confirm.disabled=!available || !valid;
    confirm.textContent=!available ? 'Fleet unavailable' : !valid ? 'No contact' :
      (ctrl.paused ? 'Resume & detonate' : 'Detonate NOVA')+(alliesShown ? ' · Allies at risk' : '');
  }

  // A projected guide at the contact's depth. The counts above use the full 3D field.
  function frame(visible:boolean) {
    const hidden = !visible;
    if (panel.hidden !== hidden) {
      panel.hidden=hidden;
      if (!visible) close(); else refresh();
    }
    if (review.hidden) return;
    const ship=active();
    const p=ship && isNovaTarget(sim,fleetId,ship) ? ship.pos : undefined;
    const centre=p && ctrl.view.project(p,1,1);
    const m=ctrl.view.rig.camera.matrixWorld.elements;
    const edge=p && centre && ctrl.view.project({x:p.x+m[0]*NOVA_RADIUS,y:p.y+m[1]*NOVA_RADIUS,z:p.z+m[2]*NOVA_RADIUS},1,1);
    ring.hidden=!centre || !edge;
    if (!centre || !edge) return;
    ring.style.left=centre.x*100+'%';
    ring.style.top=centre.y*100+'%';
    ring.style.width=Math.min(200,Math.abs(edge.x-centre.x)*200)+'%';
    ring.classList.toggle('nv-danger',alliesShown>0);
  }
  return {panel,ring,close,refresh,frame};
}
