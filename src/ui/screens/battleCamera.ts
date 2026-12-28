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
  function update() {
    const v = ctrl.view;
    bar.hidden = ctrl.hudLevel !== 'minimal' || v.rig.mode !== 'cinematic' || !!v.filmFrame;
    if (bar.hidden) return;
    const set = (node:Element,value:string)=>{if(node.textContent!==value)node.textContent=value;};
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
