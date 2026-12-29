import { availableCityShots, type CityCategory } from '@/rendering/vancouverDirector';
import type { BattleController } from '../app';
import { el, fmtTime } from '../dom';
import './battleCamera.css';

/** A compact viewfinder for Watch battle. It stays inside the header so
 * layout, recording, and the theatre's idle behaviour need no exceptions. */
export function battleCamera(ctrl:BattleController) {
  const button = (action:string, key:string, hint:string, click:()=>void, label:string) =>
    el('button',{type:'button','data-shot':action,title:hint,onclick:click},[
      el('kbd',{},key),el('span',{},label)
    ]);
  const clock = el('b');
  const angle = el('span');
  const name = el('strong');
  const style = button('style','/','Cycle camera style',()=>ctrl.view.nextShot(true),'Director');
  const hold = button('hold','Z','Keep this angle as the action moves',()=>ctrl.view.toggleShotHold(),'Hold');
  const play = button('pause','Space','Pause or resume the battle',()=>ctrl.togglePause(),'Pause');
  const bar = el('div',{class:'battle-camera',role:'group','aria-label':'Battle camera',hidden:true},[
    el('div',{class:'bc-clock'},[el('span',{},'Battle cam'),clock]),
    el('div',{class:'bc-subject'},[angle,name]),
    style,hold,button('next','2','Cut to the next shot',()=>ctrl.view.nextShot(),'Next cut'),
    play,button('theatre','T','Watch with auto-hiding controls',()=>ctrl.setTheatre(true),'Theatre'),
    button('exit','Y','Return to command',()=>ctrl.toggleWatch(),'Command')
  ]);
  const cues = new Map<CityCategory, HTMLButtonElement>();
  let availabilityAt = -1;
  if (ctrl.config.worldState?.surface_site === 'vancouver') {
    const group=el('nav',{class:'bc-angles','aria-label':'Vancouver angles'});
    for (const [category,label,title] of [
      ['street','Street','Look up from the street'],
      ['flyby','Flyby','Follow a fighter or a surviving escort'],
      ['battery','Guns','Watch a surface battery'],
      ['landing','Lift / Land','Follow a machine lifting off or settling into the city']
    ] as const) {
      if (category==='landing' && !ctrl.sim.ships.some(s=>s.surfaceRoute)) continue;
      const cue=el('button',{type:'button','data-city-shot':category,title,
        onclick:()=>ctrl.view.cueCity(category)},label);
      cues.set(category,cue);
      group.append(cue);
    }
    bar.classList.add('bc-city');
    bar.append(group);
  }
  function update() {
    const v = ctrl.view;
    bar.hidden = ctrl.hudLevel !== 'minimal' || v.rig.mode !== 'cinematic' || !!v.filmFrame;
    if (bar.hidden) return;
    const set = (node:Element,value:string)=>{if(node.textContent!==value)node.textContent=value;};
    if (cues.size) {
      const tick=Math.floor(ctrl.sim.time*2);
      if (tick!==availabilityAt) {
        availabilityAt=tick;
        const available=availableCityShots(ctrl.sim.ships,ctrl.sim.time);
        for (const [id,b] of cues) b.disabled=!available[id];
        set(cues.get('flyby')!,available.flyby==='cruiser'?'Cruiser':available.flyby==='frigate'?'Escort':'Flyby');
      }
      for (const [id,b] of cues) b.setAttribute('aria-pressed',String(v.cityShot===id));
    }
    set(clock,fmtTime(ctrl.sim.time)+'  '+(ctrl.paused?'II':ctrl.speed+'×'));
    set(angle, v.shotLabel);
    set(name, v.shotSubject || ctrl.config.name);
    set(style.lastElementChild!,v.coverageName);
    set(hold.lastElementChild!,v.shotHeld?'Release':'Hold');
    set(play.lastElementChild!,ctrl.paused?'Resume':'Pause');
    hold.setAttribute('aria-pressed',String(v.shotHeld));
    play.setAttribute('aria-pressed',String(ctrl.paused));
  }
  return {bar,update};
}
