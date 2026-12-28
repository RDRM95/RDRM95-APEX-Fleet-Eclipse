import type { BattleController } from './app';
import type { CameraMode } from '@/rendering/cameras';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { summariseFleetLabels } from './fleetLabels';
import { CONTACT_MARKS, SIDE_COLOURS, contactKind, frameContacts, formatRange, liftFromDrag,
  moveDestination, moveReadout, projectInto, ringLadder, summariseField, traceMark, type MoveDisc, type Point3 } from './sensors';

interface Tag { x: number; y: number; w: number; id: string; at: Point3 }
const MARK_LIMIT = 1800;
interface Mark { x:number; y:number; wx:number; wy:number; wz:number; key:number; kind:ReturnType<typeof contactKind> }
interface Drag { pointer: number; y: number; orders: string[]; disc: MoveDisc }
const screen = () => ({ x: 0, y: 0, depth: 0 });
const units = 10;
const rad = Math.PI / 180;

/** A separate pass replacing ordinary labels only while commanding the plot.
 * One interpolated survey, bounded marks, no render-scene picking per vessel. */
export class SensorPlot {
  active = false;
  marks = 0;
  readonly tags: Tag[] = [];
  private saved?: { mode: CameraMode; distance: number; pitch: number; yaw: number; at: Point3 };
  private centre: Point3 = { x: 0, y: 0, z: 0 };
  // Reuse slots across frames. Each side can borrow any unused share of the plot.
  private readonly contacts: Mark[][] = [[], []];
  private occupied = new Set<number>();
  private fit = 1;
  private drag?: Drag;
  private fitted = false;
  private ctx: CanvasRenderingContext2D;
  constructor(private ctrl: BattleController, private overlay: HTMLCanvasElement) {
    this.ctx = overlay.getContext('2d')!;
  }

  open() {
    if (this.active || this.ctrl.theatre.active) return;
    const { view } = this.ctrl, r = view.rig;
    this.saved = { mode:r.mode, distance:r.distance, pitch:r.pitch, yaw:r.yaw, at:r.focus.clone() };
    this.ctrl.setCamera('tactical');
    this.active = true;
    this.fitted = false;
    this.tick(0);
    this.ctrl.hud.toast('SENSORS   /   Select a fleet · Right-drag for altitude · Double-click to descend');
  }
  close(restore = true) {
    if (!this.active) return;
    const r = this.ctrl.view.rig, saved = this.saved;
    this.active = false;
    this.drag = this.saved = undefined;
    if (saved && restore) {
      this.ctrl.setCamera(saved.mode);
      r.focus.copy(saved.at); r.pitch = saved.pitch; r.distance = saved.distance; r.yaw = saved.yaw;
    }
  }
  private get unitScale() { return this.ctrl.config.worldState?.surface_site === 'vancouver' ? 1 : BATTLESPACE_SCALE; }
  tick(_dt: number) {
    if (!this.active) return;
    const { view, sim } = this.ctrl, r = view.rig;
    if (r.mode !== 'tactical' || this.ctrl.theatre.active) { this.close(false); return; }
    if (this.fitted) return;
    const field = summariseField(sim.ships);
    if (!field.count) return;
    this.centre = field.centre;
    const pose = frameContacts(field.points.map(p => ({x:p.x*units, y:p.y*units, z:p.z*units, r:p.r*units})),
      { yaw:r.yaw, pitch:.84, fovY:50*rad, aspect:r.camera.aspect, planeY:field.centre.y*units,
        safe:{left:.235, right:.255, top:.235, bottom:.13}, minDistance:120 });
    r.pitch = .84; r.distance = this.fit = pose.distance; r.focus.copy(pose.focus);
    this.fitted = true;
  }
  bind(c: HTMLCanvasElement, signal: AbortSignal) {
    const opts = { signal, capture:true };
    const over = (x:number, y:number) => this.tags.find(t => x >= t.x-6 && x <= t.x+t.w+6 && Math.abs(t.y-y)<15);
    c.addEventListener('wheel', e => {
      if (!this.active) return;
      const r = this.ctrl.view.rig;
      if (e.deltaY < 0 && r.distance < this.fit*.52) this.close(false);
      else if (e.deltaY > 0 && this.ctrl.system && r.distance >= this.fit*1.5) {
        e.preventDefault(); e.stopImmediatePropagation();
        this.ctrl.app.toggleSystemMap(true,this.ctrl.system.site);
      }
    }, { ...opts, passive:false });
    c.addEventListener('dblclick', e => {
      if (!this.active) return;
      e.stopImmediatePropagation();
      const tag = over(e.offsetX,e.offsetY);
      const target = tag?.at ?? this.ctrl.view.pointOnLevel(e.offsetX,e.offsetY,c.clientWidth,c.clientHeight,this.centre.y);
      if (!target) return;
      const r = this.ctrl.view.rig;
      this.close(false);
      r.focus.copy(target).multiplyScalar(units);
      r.distance = Math.max(40, Math.min(240,this.fit*.25)); r.pitch = .38;
    }, opts);
    c.addEventListener('pointerdown', e => {
      if (!this.active || this.drag) return;
      const tag = over(e.offsetX,e.offsetY);
      if (e.button===0 && tag) {
        e.stopImmediatePropagation(); this.ctrl.selectBattleFleet(tag.id,e.shiftKey); return;
      }
      if (e.button !== 2) return;
      e.stopImmediatePropagation();
      const ids = new Set<string>(), allowed = new Set(this.ctrl.playerFleetIds);
      const centre = { x:0, y:0, z:0 };
      let n=0;
      for (const id of this.ctrl.view.selectedIds) {
        const s = this.ctrl.sim.getShip(id);
        if (!s?.alive || s.escaped || !allowed.has(s.fleetId)) continue;
        ids.add(s.fleetId); n++; centre.x+=s.pos.x; centre.y+=s.pos.y; centre.z+=s.pos.z;
      }
      if (!n) { this.ctrl.hud.toast('Select a friendly fleet first'); return; }
      centre.x/=n; centre.y/=n; centre.z/=n;
      const foot = this.ctrl.view.pointOnLevel(e.offsetX,e.offsetY,c.clientWidth,c.clientHeight,centre.y);
      if (!foot) return;
      this.drag={ pointer:e.pointerId, y:e.clientY, orders:[...ids], disc:{centre,foot,lift:0} };
      c.setPointerCapture(e.pointerId);
    }, opts);
    c.addEventListener('pointermove',e=>{
      if (!this.drag || this.drag.pointer!==e.pointerId) return;
      e.stopImmediatePropagation();
      this.drag.disc.lift=liftFromDrag(this.drag.y-e.clientY,this.ctrl.view.rig.distance/units/c.clientHeight);
    },opts);
    c.addEventListener('pointercancel',()=>{this.drag=undefined;},opts);
    c.addEventListener('pointerup',e=>{
      if (!this.drag || this.drag.pointer!==e.pointerId) return;
      e.stopImmediatePropagation();
      const {disc,orders}=this.drag, p=moveDestination(disc);
      this.drag=undefined;
      const position={x:p.x/BATTLESPACE_SCALE,y:p.y/BATTLESPACE_SCALE,z:p.z/BATTLESPACE_SCALE};
      for(const id of orders) this.ctrl.sim.issueOrders(id,{order:'defend_position',position});
      this.ctrl.app.playUi('ui_confirm');
      this.ctrl.hud.toast(moveReadout(disc,1/this.unitScale));
    },opts);
  }
  draw(w:number,h:number) {
    const ctx=this.ctx, {view,sim,config}=this.ctrl, cam=view.rig.camera;
    const a=screen(), b=screen(), plane=this.centre, dense=sim.ships.length>900;
    const project=(x:number,y:number,z:number,out:ReturnType<typeof screen>)=>
      projectInto(cam.matrixWorldInverse.elements,cam.projectionMatrix.elements,x*units,y*units,z*units,w,h,out);
    ctx.save(); ctx.setTransform(this.overlay.width/w,0,0,this.overlay.height/h,0,0);
    ctx.clearRect(0,0,w,h);
    ctx.fillStyle='rgba(3,12,24,.70)';ctx.fillRect(0,0,w,h);
    ctx.font='11px "IBM Plex Mono", monospace';ctx.textBaseline='middle';ctx.textAlign='left';
    const panels=this.ctrl.hudLevel==='full' && this.ctrl.hud.root.classList.contains('panels-open') && w>=900;
    const left=panels ? Math.max(235,.21*w) : 10, right=w-(panels ? Math.max(300,.24*w) : 10);
    const top=this.ctrl.hudLevel==='none' ? 24 : Math.max(100,.20*h);
    let lastRange=-Infinity;
    const pixels=h*units/(2*Math.tan(cam.fov*rad/2)*view.rig.distance);
    const {major}=ringLadder(pixels*this.unitScale,90);
    const ring=(p:Point3,r:number,colour:string)=>{
      ctx.beginPath();let start=true;
      for(let i=0;i<=72;i++){
        const angle=Math.PI*i/36;
        if(!project(p.x+r*Math.cos(angle),p.y,p.z+r*Math.sin(angle),a)){start=true;continue;}
        if(start)ctx.moveTo(a.x,a.y);else ctx.lineTo(a.x,a.y);
        start=false;
      }
      ctx.strokeStyle=colour;ctx.stroke();
    };
    for(let i=1;i<=7;i++) {
      const r=i*major*this.unitScale;
      ring(plane,r,'rgba(110,203,255,.22)');
      // Label the visible arc, even if its +X intersection sits behind the orders panel.
      for(let j=0;j<16;j++){
        const angle=Math.PI*j/8;
        if(!project(plane.x+r*Math.cos(angle),plane.y,plane.z+r*Math.sin(angle),a)
          || a.x<left || a.x>right-70 || a.y<top || a.y>h-50 || Math.abs(a.y-lastRange)<16)continue;
        ctx.fillStyle='#93b3c8';ctx.fillText(formatRange(major*i),a.x+5,a.y);lastRange=a.y;break;
      }
    }
    this.occupied.clear();this.tags.length=this.marks=0;
    const size=Math.max(dense?13:6, Math.sqrt(w*h/3400));
    const groups=new Map<string,{strength:number;total:number;chosen:boolean}>();
    const counts=[0,0];
    const fleets=summariseFleetLabels(sim.ships,view.alpha,(s,p)=>{
      let g=groups.get(s.fleetId);
      if(!g)groups.set(s.fleetId,g={strength:0,total:0,chosen:false});
      g.strength+=s.hull+s.barriers;g.total+=s.maxHull+s.maxBarriers;
      if(view.selectedIds.has(s.id))g.chosen=true;
      const side=s.side===config.perspectiveSide ? 0 : 1;
      if(counts[side]>=MARK_LIMIT || !project(p.x,p.y,p.z,a) || a.x<0 || a.x>w || a.y<0 || a.y>h) return;
      const key=((a.x/size|0)+(a.y/size|0)*65536)*2+side;
      if(this.occupied.has(key))return;
      this.occupied.add(key);
      const m=this.contacts[side][counts[side]++] ??= { x:0,y:0,wx:0,wy:0,wz:0,key,kind:'fighter' };
      m.key=key;m.x=a.x;m.y=a.y;m.wx=p.x;m.wy=p.y;m.wz=p.z;m.kind=contactKind(s);
    });
    // Draw in pairs so a battle ordered by faction cannot consume the budget
    // before the opposition. Split disputed cells instead of hiding a side.
    let stalks=0;
    for(let i=0;i<Math.max(...counts) && this.marks<MARK_LIMIT;i++)for(let side=0;side<2;side++){
      if(i>=counts[side] || this.marks>=MARK_LIMIT)continue;
      const m=this.contacts[side][i], {kind}=m, shared=this.occupied.has(m.key^1);
      const x=shared ? (Math.floor(m.x/size)+(side ? .75 : .25))*size : m.x;
      const colour=side ? SIDE_COLOURS.hostile : SIDE_COLOURS.friendly;
      if((kind==='capital'||kind==='carrier') && stalks<60 && project(m.wx,plane.y,m.wz,b) && Math.abs(b.y-m.y)>4){
        ctx.beginPath();ctx.moveTo(x,m.y);ctx.lineTo(b.x,b.y);ctx.strokeStyle=colour+'70';
        if(m.wy<plane.y)ctx.setLineDash([3,3]);
        ctx.stroke();ctx.setLineDash([]);stalks++;
      }
      ctx.beginPath();traceMark(ctx,kind,x,m.y,Math.min(size*(shared ? .22 : .42),CONTACT_MARKS[kind].size));
      ctx.fillStyle=colour;ctx.fill();this.marks++;
    }
    for(const {fleetId:id,position:p,count} of fleets) {
      const fleet=sim.fleets.get(id), g=groups.get(id)!;
      if(!fleet || !project(p.x,p.y,p.z,a))continue;
      const label=fleet.spec.name.slice(0,24)+'   '+count+'  /  '+Math.round(100*g.strength/Math.max(1,g.total))+'%';
      ctx.font='600 13px Barlow, sans-serif';
      const width=ctx.measureText(label).width+22;
      const x=Math.max(left,Math.min(right-width,a.x-width/2));
      const ideal=Math.max(top,Math.min(h-64,a.y-28));
      let y=ideal;
      for(let i=0;i<32;i++){
        y=ideal+Math.ceil(i/2)*(i%2?30:-30);
        if(y>=top && y<=h-32 && !this.tags.some(t=>Math.abs(t.y-y)<30 && x<t.x+t.w+12 && x+width+12>t.x))break;
        y=-1;
      }
      if(y<0)continue;
      this.tags.push({x,y,w:width,id,at:p});
      const ink=fleet.spec.side===config.perspectiveSide?SIDE_COLOURS.friendly:SIDE_COLOURS.hostile;
      ctx.strokeStyle=ink;ctx.beginPath();ctx.moveTo(a.x,a.y);ctx.lineTo(x+width/2,y);ctx.stroke();
      ctx.fillStyle=g.chosen?'#174d6b':'#071326ed';ctx.fillRect(x,y-12,width,24);
      ctx.fillStyle=g.chosen?'white':ink;ctx.fillRect(x,y-12,3,24);ctx.fillText(label,x+11,y);
    }
    if(this.drag) {
      const d=this.drag.disc, p=moveDestination(d);
      ring(d.centre,Math.hypot(d.centre.x-p.x,d.centre.z-p.z),'#fff3b9');
      ctx.beginPath();
      for(const q of [d.centre,d.foot,p]) if(project(q.x,q.y,q.z,a))ctx.lineTo(a.x,a.y);
      ctx.strokeStyle='#ffdf84';ctx.stroke();ctx.fillStyle='#fff5be';
      ctx.fillText(moveReadout(d,1/this.unitScale),a.x+10,a.y-12);
    }
    ctx.restore();
  }
}
