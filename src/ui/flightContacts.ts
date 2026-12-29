import type { BattleView } from '@/rendering/battleView';
import type { ShipState } from '@/simulation/types';
import { v3 } from '@/core/vec3';
import { labelAnchor } from './fleetLabels';

export const MARKS = { wing: '#7bffbf', ally: '#62dbff', enemy: '#ff735e' };
type Kind = keyof typeof MARKS;

export function relation(pilot: ShipState, contact: ShipState): Kind {
  if (pilot.side !== contact.side) return 'enemy';
  return pilot.squadron && pilot.squadron.id === contact.squadron?.id ? 'wing' : 'ally';
}

// Closest contacts in each channel, with a forward bias. Retain IDs across
// worker frames. A hundred escorts must never crowd out the opposing flight.
class Channel {
  ids: string[] = [];
  private keys: number[] = [];
  constructor(private limit: number) {}
  clear() { this.keys.length = this.ids.length = 0; }
  offer(id: string, key: number) {
    let i = this.ids.length;
    if (i === this.limit && key >= this.keys[i - 1]) return;
    while (i && this.keys[i - 1] > key) {
      if (i < this.limit) {
        this.keys[i] = this.keys[i - 1];
        this.ids[i] = this.ids[i - 1];
      }
      --i;
    }
    this.keys[i] = key;
    this.ids[i] = id;
  }
}
const bank = () => ({ wing: new Channel(5), ally: new Channel(8), enemy: new Channel(12) });

export class FlightScan {
  private front = bank();
  private back = bank();
  private pilot?: string;
  private cursor = 0;
  private next = 0;
  private count = 0;
  scanned = 0;

  sample(pilot: ShipState, ships: readonly ShipState[], now: number) {
    this.scanned = 0;
    const first = this.pilot !== pilot.id;
    if (first) { this.cursor = this.next = 0; this.pilot = pilot.id; }
    if (!this.cursor) {
      if (now < this.next) return this.front;
      this.back.wing.clear(); this.back.ally.clear(); this.back.enemy.clear();
      this.count = ships.length;
    }
    // No periodic full-roster spikes. On entering a seat only, acquire
    // immediately so the instruments are populated even on a paused frame.
    const end = Math.min(this.count, ships.length, first ? Infinity : this.cursor + 1024);
    const { pos, heading } = pilot;
    for (; this.cursor < end; ++this.cursor) {
      const s = ships[this.cursor];
      this.scanned++;
      if (s.id === pilot.id || !s.alive || s.escaped || (s.rearmTimer ?? 0) > 0) continue;
      const x = s.pos.x - pos.x, y = s.pos.y - pos.y, z = s.pos.z - pos.z;
      const d2 = x*x + y*y + z*z;
      const forward = x*heading.x + y*heading.y + z*heading.z;
      this.back[relation(pilot, s)].offer(s.id, forward < 0 ? d2 * 2.5 : d2 - .62 * forward * forward);
    }
    if (this.cursor >= Math.min(ships.length, this.count)) {
      const old = this.front;
      this.front = this.back;
      this.back = old;
      this.cursor = 0;
      this.next = now + 145;
    }
    return this.front;
  }
}

/** A nose-centred bearing scope. Forward is the centre, the limb is
 * abeam and the rear hemisphere occupies the outer annulus. */
export class FlightContacts {
  readonly scan = new FlightScan();
  private readonly own = v3();
  private readonly point = v3();
  private occupied = new Float32Array(40);
  projections = 0;
  symbols = 0;
  draw(ctx: CanvasRenderingContext2D, view: BattleView, pilot: ShipState, w: number, h: number) {
    this.projections = this.symbols = 0;
    const sim = view.sim;
    const contacts = this.scan.sample(pilot, sim.ships, performance.now());
    const own = labelAnchor(pilot, view.alpha, this.own);
    const m = view.rig.camera.matrixWorld.elements;
    const u = Math.max(.78, Math.min(2, h / 880, w / 1460));
    const cx = w*.5, cy = h*.5;
    const rx = .185*w, ry = .646*h, r = 53*u;
    // The bridge already has a three-dimensional plot and bearing tape.
    // Use the same bounded symbols through the windows, without a second scope.
    const scope = pilot.role === 'fighter' && w >= 780 && h >= 440;
    ctx.save();
    ctx.lineJoin = ctx.lineCap = 'round';
    ctx.textAlign = 'center';
    ctx.font = 'bold ' + Math.round(12*u) + 'px Consolas, monospace';
    ctx.lineWidth = u;
    if (scope) {
      ctx.beginPath(); ctx.arc(rx, ry, r, 0, 2*Math.PI);
      ctx.fillStyle = 'rgba(3,17,30,.62)'; ctx.fill();
      ctx.strokeStyle = '#80dcff85'; ctx.stroke();
      ctx.beginPath(); ctx.arc(rx,ry,r*.6,0,2*Math.PI);
      for (let i=0; i<12; ++i) {
        const a = i*Math.PI/6, dx = Math.cos(a)*r, dy = Math.sin(a)*r;
        const tick = i%3 ? .94 : .75;
        ctx.moveTo(rx+dx*tick,ry+dy*tick); ctx.lineTo(rx+dx,ry+dy);
      }
      ctx.moveTo(rx-5*u,ry); ctx.lineTo(rx,ry-3*u); ctx.lineTo(rx+5*u,ry);
      ctx.stroke();
      ctx.fillStyle = '#a1dafa'; ctx.fillText('I F F',rx,ry-r-7*u);
      ctx.font = 'bold ' + Math.round(11*u) + 'px Consolas, monospace';
      const tags: [string, string, number][] = [['WING',MARKS.wing,-40],['ALLY',MARKS.ally,0],['FOE',MARKS.enemy,36]];
      for (const [name,colour,offset] of tags) {
        ctx.fillStyle=colour;
        ctx.fillText(name,rx+offset*u,ry+r+14*u);
      }
    }
    const mark = (id: string, lock = false) => {
      const s = sim.getShip(id);
      if (!s?.alive || s.escaped || (s.rearmTimer ?? 0)>0) return;
      const kind = relation(pilot, s), colour = MARKS[kind];
      const p = labelAnchor(s, view.alpha, this.point);
      const dx = p.x-own.x, dy = p.y-own.y, dz = p.z-own.z;
      const lateral = dx*m[0]+dy*m[1]+dz*m[2], vertical = -(dx*m[4]+dy*m[5]+dz*m[6]);
      const ahead = -(dx*m[8]+dy*m[9]+dz*m[10]);
      const side = Math.hypot(lateral, vertical);
      const ax = side > 1e-5 ? lateral/side : 0, ay = side > 1e-5 ? vertical/side : 1;
      ctx.strokeStyle = ctx.fillStyle = colour;
      if (scope) {
        const a = Math.atan2(side, ahead)/Math.PI;
        const radial = r * (a < .5 ? a*1.2 : .6 + (a-.5)*.68);
        const x = rx+ax*radial, y = ry+ay*radial;
        ctx.beginPath(); ctx.arc(x,y,u*(lock ? 4 : kind === 'wing' ? 2.7 : 2),0,2*Math.PI);
        if (lock) ctx.stroke(); else ctx.fill();
      }
      ++this.projections;
      const q = view.project(p,w,h);
      if (!q || Math.abs(q.x-cx) > .365*w || Math.abs(q.y-cy) > .30*h) {
        if (lock) {
          const radius = Math.min(.316*w, .191*h / Math.max(.01, Math.abs(ay)));
          ctx.save(); ctx.translate(cx+radius*ax,cy+radius*ay); ctx.rotate(Math.atan2(ay,ax)); ctx.scale(u,u);
          ctx.beginPath(); ctx.moveTo(9,0); ctx.lineTo(-7,-8); ctx.lineTo(-3,0); ctx.lineTo(-7,8); ctx.closePath(); ctx.fill();
          ctx.restore();
        }
        return;
      }
      const x = q.x, y = q.y;
      if (!lock) {
        if (this.symbols >= (w < 920 ? 9 : 16) || Math.hypot(x-cx, y-cy) < 29*u ||
          (scope && Math.hypot(x-rx,y-ry)<r+12*u)) return;
        for (let i=0; i<2*this.symbols; i+=2) {
          if (Math.abs(x-this.occupied[i])<34*u && Math.abs(y-this.occupied[i+1])<32*u) return;
        }
      }
      this.occupied[2*this.symbols] = x;
      this.occupied[2*this.symbols+1] = y;
      ++this.symbols;
      ctx.save(); ctx.translate(x,y); ctx.scale(u,u);
      ctx.beginPath();
      if (lock) {
        for (let i=0; i<4; i++) {
          ctx.moveTo(9,-17); ctx.lineTo(17,-17); ctx.lineTo(17,-9); ctx.rotate(Math.PI/2);
        }
        ctx.moveTo(-25,0); ctx.lineTo(-13,0); ctx.moveTo(25,0); ctx.lineTo(13,0);
      } else if (kind === 'enemy') {
        ctx.moveTo(0,-7); ctx.lineTo(7,0); ctx.lineTo(0,7); ctx.lineTo(-7,0); ctx.closePath();
      } else {
        ctx.moveTo(-9,2); ctx.lineTo(0,-4); ctx.lineTo(9,2);
      }
      ctx.strokeStyle='#02101bc7'; ctx.lineWidth=lock ? 4 : 3; ctx.stroke();
      ctx.strokeStyle=colour; ctx.lineWidth=lock ? 2 : 1.5; ctx.stroke();
      if (kind === 'wing' && s.squadron) {
        ctx.font = 'bold 12px Consolas, monospace';
        ctx.strokeStyle='#031225'; ctx.lineWidth=3;
        ctx.strokeText(String(s.squadron.seat),0,16); ctx.fillText(String(s.squadron.seat),0,16);
      }
      ctx.restore();
    };
    if (pilot.targetId) mark(pilot.targetId, true);
    for (const group of [contacts.wing, contacts.enemy, contacts.ally]) {
      for (const id of group.ids) if (id !== pilot.targetId) mark(id);
    }
    ctx.restore();
  }
}
