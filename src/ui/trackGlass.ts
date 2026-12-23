import type { BattleView } from '@/rendering/battleView';
import { displayGun, inspectTrack, mountLabel, trackPoint, type TrackHistory } from '@/rendering/sight';

export interface TrackWindow {
  x: number; y: number; width: number; height: number;
  id: string; px: number; py: number; outside: boolean; u: number;
}

export function trackWindow(view: BattleView,w: number,h: number,mode: string): TrackWindow | undefined {
  if (mode !== 'cockpit' && mode !== 'follow' && mode !== 'chase' && mode !== 'gunnery') return;
  const id = mode==='gunnery' ? view.gunneryLockedShipId ?? view.followId : view.followId;
  const ship = id ? view.sim.getShip(id) : undefined;
  const target = ship?.targetId ? view.sim.getShip(ship.targetId) : undefined;
  if (!ship?.alive || ship.escaped || !target?.alive || target.escaped || ship.side===target.side || !displayGun(ship)) return;
  const point = view.project(trackPoint(target,view.alpha),w,h);
  if (!point || !Number.isFinite(point.x+point.y)) return;
  const u = Math.max(.8,Math.min(1.36,Math.min(w/1250,h/780)));
  const outside = point.x<30 || point.x>w-30 || point.y<37 || point.y>h-37;
  if (outside && mode!=='follow' && mode!=='chase') return;
  const half = (mode==='gunnery' ? 48 : 102)*u;
  return { x:point.x-half, y:point.y-70*u, width:2*half, height:(mode==='cockpit' ? 144 : 112)*u,
    id:target.id,px:point.x,py:point.y,outside,u };
}

/** A single designation painted in CSS pixels. The centre remains clear.
 * Two interrupted rails measure charge. Only a reported impact closes the
 * four inner ticks, and a quiet designation never flashes as a hit. */
export function paintTrack(ctx: CanvasRenderingContext2D, view: BattleView, w: number, h: number,
  mode: string, log: TrackHistory, fighterMarks: boolean, box: TrackWindow) {
  if (mode==='gunnery' || !view.followId) return;
  const ship = view.sim.getShip(view.followId);
  const target = view.sim.getShip(box.id);
  if (!ship || !target) return;
  const gun = displayGun(ship);
  if (!gun) return;
  const {px,py,u}=box;
  const state = inspectTrack(view.sim,ship,target,gun);
  const report = log.read(view.sim.time,target.id);
  const hit = !!report?.contact || state.contact;
  const label = report && (report.contact || !state.contact) ? report.family+'  '+report.label :
    mountLabel(gun)+'  '+(state.label==='RANGE' ? 'OUT OF RANGE' : state.label);
  const ink = hit ? '#ffdf9f' : report || state.label === 'TRACK' ? '#94ecff' :
    state.label === 'ALIGN' || state.label === 'RANGE' ? '#adbfcb' : '#ffbf7d';
  const fighter = fighterMarks && mode === 'cockpit' && ship.role === 'fighter';
  const radius = (fighter ? 26 : 21) + (1-state.fraction)*4;
  ctx.save();
  ctx.setLineDash([]);
  if (box.outside) {
    // A single bearing at the safe edge, never a false lock at the edge.
    const dx=px-w/2, dy=py-h/2;
    const k=Math.min((w*.43)/Math.max(1,Math.abs(dx)),(h*.33)/Math.max(1,Math.abs(dy)));
    ctx.translate(w/2+dx*k,h/2+dy*k);ctx.rotate(Math.atan2(dy,dx));
    ctx.beginPath();ctx.moveTo(-5,-7);ctx.lineTo(3,0);ctx.lineTo(-5,7);
    ctx.lineWidth=2;ctx.strokeStyle=ink;ctx.stroke();
    ctx.restore();
    return;
  }
  ctx.translate(px,py); ctx.scale(u,u);
  ctx.globalAlpha = .96;
  const line = (colour: string,width: number) => {
    ctx.strokeStyle='#03101ed9'; ctx.lineWidth=width+2; ctx.stroke();
    ctx.strokeStyle=colour; ctx.lineWidth=width; ctx.stroke();
  };
  if (!fighter) {
    ctx.beginPath();
    for (let i=0;i<4;i++) {
      ctx.moveTo(radius-7,-radius);ctx.lineTo(radius,-radius);ctx.lineTo(radius,-radius+7);
      ctx.rotate(Math.PI/2);
    }
    line(ink,1.45);
  }
  if (state.fraction > .018 && state.label !== 'EMPTY') {
    ctx.beginPath();
    for (const a of [-.54,Math.PI-.54]) {
      ctx.moveTo(Math.cos(a)*(radius+4),Math.sin(a)*(radius+4));
      ctx.arc(0,0,radius+4,a,a+1.08*state.fraction);
    }
    line(ink,1.6);
  }
  if (hit) {
    const gap = 8+5*Math.min(1,report ? (view.sim.time-report.at)*5 : 1);
    ctx.beginPath();
    for (let i=0;i<4;i++) {
      ctx.moveTo(gap*.7,gap*.7); ctx.lineTo(gap*.7+4,gap*.7+4);
      ctx.rotate(Math.PI/2);
    }
    line('#fff3dc',1.85);
  }
  // The two lines sit above the glass boresight. Keep the command
  // deck's reload label below it and the view through the centre clear.
  if (w>480 && h>300) {
    const title = target.name.toUpperCase();
    const name = title.length>22 ? title.slice(0,21)+'…' : title;
    ctx.font='bold 11px "IBM Plex Mono",Consolas,monospace';
    const width=Math.ceil(Math.max(ctx.measureText(label).width,ctx.measureText(name).width))+18;
    const cx=Math.max((width/2+5)-px/u, Math.min(0,(w-px)/u-width/2-5));
    const y=py<.24*h ? radius+10 : -radius-43;
    ctx.fillStyle='#03101ed4';ctx.fillRect(cx-width/2,y,width,30);
    ctx.fillStyle=ink;ctx.fillRect(cx-width/2,y,2,30);
    ctx.textAlign='center'; ctx.textBaseline='middle';
    ctx.fillText(label,cx,y+21);
    ctx.fillStyle='#ffad96';ctx.font='10px "IBM Plex Mono",Consolas,monospace';
    ctx.fillText(name,cx,y+8);
  }
  ctx.restore();
}
