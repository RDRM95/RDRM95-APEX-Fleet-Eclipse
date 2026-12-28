import type { BattleView } from '@/rendering/battleView';
import { KM } from '@/rendering/geometry';
import { v3 } from '@/core/vec3';
import type { ShipState } from '@/simulation/types';
import { labelAnchor } from './fleetLabels';
import { projectInto } from './sensors';
import { CONTACT, contactRole, solTheatre, type DotRole } from './sol';

export const DOT_LIMIT = 600;
const PER_SIDE = DOT_LIMIT / 2 - 3;
type Point = { ship:ShipState; x:number; y:number; role:DotRole; priority:number; radius:number };
const TAU = 2 * Math.PI;

const ROLES = Object.keys(CONTACT) as DotRole[];

/** Each side can claim one contact per screen cell. A priority replacement
 * updates the existing slot. No world meshes, DOM per vessel or sorting. */
export class ContactDots {
  private slots = new Int16Array(0);
  private readonly points: Point[] = [];
  private readonly groups = new Map(ROLES.map(role=>[role,[] as Point[]]));
  private readonly rings:Point[]=[];
  private readonly anchor = v3();
  private readonly projected = { x:0, y:0, depth:0 };
  count = 0;
  live = 0;
  clear() { this.count = 0; }
  pick(x:number,y:number) {
    let best:ShipState | undefined, d = 11*11;
    for(let i=this.count-1;i>=0;i--) {
      const p=this.points[i], dist=(x-p.x)**2+(y-p.y)**2;
      if(dist<d && p.ship.alive && !p.ship.escaped) { d=dist; best=p.ship; }
    }
    return best;
  }

  draw(ctx:CanvasRenderingContext2D, view:BattleView, width:number, height:number, hover?:string) {
    const {sim,rig,selectedIds}=view, cam=rig.camera;
    const own=sim.config.perspectiveSide, orbital=solTheatre(sim.config)==='orbit';
    const gap=Math.max(14,Math.ceil(Math.sqrt(width*height/(sim.ships.length>900?1850:6000))));
    const cols=Math.ceil(width/gap), cells=2*cols*Math.ceil(height/gap);
    if(this.slots.length<cells) this.slots=new Int16Array(cells);
    else this.slots.fill(0,0,cells);
    let primary:ShipState|undefined;
    for (const id of selectedIds) {
      const unit=sim.getShip(id);
      if(unit?.alive && !unit.escaped) { primary=unit; break; }
    }
    let label:Point|undefined;
    this.live=this.count=0;
    let allies=0, foes=0;
    const watched=view.watchedGuardId;
    for (const ship of sim.ships) {
      if(!ship.alive || ship.escaped) continue;
      this.live++;
      if (ship.id===watched) continue;
      const friendly=ship.side===own, p=labelAnchor(ship,view.alpha,this.anchor), q=this.projected;
      if(!projectInto(cam.matrixWorldInverse.elements,cam.projectionMatrix.elements,p.x*KM,p.y*KM,p.z*KM,width,height,q)
        || q.depth<cam.near || q.depth>cam.far || q.x<4 || q.x>=width-4 || q.y<4 || q.y>=height-4) continue;
      const key=2*((q.x/gap|0)+(q.y/gap|0)*cols)+(friendly?0:1);
      const role=contactRole(ship,own,orbital);
      const priority=ship.id===hover?9:ship===primary?8:ship.id===view.followId && rig.mode==='follow'?7:
        selectedIds.has(ship.id)?6:role!=='hostile' && role!=='fleet'?5:ship.role==='reaper_capital'?4:
        ship.role==='dreadnought'?3:ship.role==='fighter'?1:2;
      let idx=this.slots[key]-1;
      if(idx<0) {
        // Reserve slots for hover, follow and primary selection even in an armada.
        if(priority<7 && (friendly?allies:foes)>=PER_SIDE) continue;
        this.slots[key]=this.count+1;
        idx=this.count++;
        if(friendly) allies++; else foes++;
      } else if(this.points[idx].priority>=priority) continue;
      const out=this.points[idx] ??= {ship,role,x:0,y:0,priority:0,radius:0};
      out.ship=ship; out.role=role; out.x=q.x; out.y=q.y; out.priority=priority;
      if(priority>=7 && (!label || label.priority<priority)) label=out;
    }
    this.rings.length=0;
    for(const group of this.groups.values()) group.length=0;
    ctx.save();
    ctx.setLineDash([]);
    for(let i=0;i<this.count;i++) {
      const mark=this.points[i];
      const {ship,y,role,priority}=mark;
      let x=mark.x;
      const hostile=role==='hostile', site=!hostile&&role!=='fleet';
      const big=ship.role==='reaper_capital'||ship.role==='dreadnought';
      // Separate opposing contacts in a shared cell. Hit testing uses the
      // displayed centres so the two can still be selected independently.
      const cell=2*((x/gap|0)+(y/gap|0)*cols);
      if(this.slots[cell+(hostile?0:1)]) {
        x=mark.x=Math.max(5,Math.min(width-5,(Math.floor(x/gap)+(hostile ? .85 : .15))*gap));
      }
      mark.radius=site?4:big?3.5:ship.role==='fighter'?1.6:2.7;
      this.groups.get(role)!.push(mark);
      if(site || priority>=6 || big && sim.ships.length<120) this.rings.push(mark);
    }
    // Submit one fill and outline per colour, even with several hundred
    // contacts. Only the installations and highlighted hulls need rings.
    for(const [role,group] of this.groups) {
      if(!group.length)continue;
      ctx.fillStyle=CONTACT[role].tint; ctx.strokeStyle='#030d19'; ctx.lineWidth=2;
      if(sim.ships.length>=120 && (role==='fleet'||role==='hostile')) {
        // Snap distant flecks to pixel rows. This keeps a crowded plot
        // crisp and avoids tessellating hundreds of very small curves.
        for(const rim of [1,0]) {
          ctx.fillStyle=rim?'#030d19':CONTACT[role].tint;
          for(const mark of group) {
            const x=Math.round(mark.x),y=Math.round(mark.y),r=Math.round(mark.radius)+rim;
            if(role==='hostile') {
              for(let row=0;row<r;row++)ctx.fillRect(x-row-1,y-r+row*2,2*row+3,2);
            } else {
              ctx.fillRect(x-r+1,y-r,2*r-1,2*r+1);
              ctx.fillRect(x-r,y-r+1,2*r+1,2*r-1);
            }
          }
        }
        continue;
      }
      ctx.beginPath();
      for(const {x,y,radius:r} of group) {
        if(role==='hostile') {
          ctx.moveTo(x,y-r-1);ctx.lineTo(x+r+1,y+r);ctx.lineTo(x-r-1,y+r);ctx.closePath();
        } else {ctx.moveTo(x+r,y);ctx.arc(x,y,r,0,TAU);}
      }
      ctx.stroke();ctx.fill();
    }
    for(const {x,y,priority,role,radius} of this.rings) {
      ctx.lineWidth=priority>=6?2:1;ctx.strokeStyle=priority>=6?'#ffffff':CONTACT[role].tint;
      ctx.beginPath();ctx.arc(x,y,radius+(priority>=6?4:2.5),0,TAU);ctx.stroke();
    }
    if(label) {
      const {ship,role,x,y}=label;
      const title=ship.name.toUpperCase()+'  '+Math.ceil(100*ship.hull/ship.maxHull)+'%';
      ctx.font='500 11px "IBM Plex Mono",monospace';
      const w=Math.min(width-12,ctx.measureText(title).width+20),left=Math.max(6,Math.min(width-6-w,x-w/2));
      const top=y<height*.65?y+16:y-40;
      ctx.fillStyle='#041322ed';ctx.fillRect(left,top,w,24);
      ctx.fillStyle=CONTACT[role].tint;ctx.fillRect(left,top,2,24);
      ctx.textAlign='center';ctx.textBaseline='middle';ctx.fillText(title,left+w/2,top+12,w-12);
    }
    ctx.restore();
    return label?1:0;
  }
}
