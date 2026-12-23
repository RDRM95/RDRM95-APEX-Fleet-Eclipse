import { NORMANDY, normandySelector, SR2 } from './subjects';
import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent, ShipState } from '@/simulation/types';
import type { Vec3 } from '@/core/vec3';
import type { FilmBeat, FilmCue, FilmFrame, FilmPlan, FilmView } from './types';

type Battle = Pick<BattleLike, 'time'|'ships'|'getShip'|'config'>;
type Action = { beat: FilmBeat; source?: ShipState; target?: ShipState; point?: Vec3; weight: number; t: number };
export interface Cut {
  time: number; view: FilmView; name: string; id: string; beat: FilmBeat; rate: number; cue?: number;
}
const normal = (s: string) => s.trim().toLowerCase().replace(/[\s_-]+/g,' ');
const selector = (s: string) => normandySelector(s) ?? normal(s);
const flying = (s?: ShipState): s is ShipState => !!s && s.alive && !s.escaped && !s.rearming;
const fighter = (s: ShipState) => s.role === 'fighter' && s.faction !== 'reaper';
const isHeavy = (s?: ShipState) => s && ['dreadnought','carrier','reaper_capital'].includes(s.role);

function fits(s: ShipState, key: string, selected?: string): boolean {
  if (!key || key === 'any' || key === 'all') return true;
  if (key === 'selected') return s.id === selected;
  if (key === 'a' || key === 'b') return key === s.side.toLowerCase();
  if (key === NORMANDY) return s.isNormandy === true;
  if (key === SR2 || key === 'alliance_normandy_sr1' || key === 'normandy_sr3') return s.classId === key;
  return key === s.faction || key === s.role || key === normal(s.id) ||
    normal(s.name).includes(key) || normal(s.classId).includes(key);
}

function gap(s: ShipState, p: Vec3) {
  const x = p.x - s.pos.x, y = p.y - s.pos.y, z = p.z - s.pos.z;
  return Math.sqrt(x*x+y*y+z*z);
}
function ahead(s: ShipState, p: Vec3, range = gap(s,p)) {
  return ((p.x-s.pos.x)*s.heading.x + (p.y-s.pos.y)*s.heading.y + (p.z-s.pos.z)*s.heading.z) / Math.max(.0001,range);
}

/** Pick a seat with a plausible line of sight. No sort, AI changes, or simulation RNG.
 * A pilot close to the subject with a useful bearing wins over one looking away. */
export function chooseSeat(sim: Battle, view: FilmView, subject: string, a?: Action, selected?: string, pool:readonly ShipState[]=sim.ships): ShipState | undefined {
  const key = selector(subject);
  const seat = view === 'fighter' || view === 'bridge';
  const allowed = (s?: ShipState): s is ShipState => flying(s) && (view === 'fighter' ? fighter(s) :
    view !== 'bridge' || (s.role !== 'fighter' && s.faction !== 'reaper'));
  if (key === 'event' || key === 'target') {
    const exact = key === 'event' ? a?.source : a?.target;
    if (allowed(exact)) return exact;
    if (!seat) return undefined;
  }
  if (key === 'selected') {
    const ship = selected && sim.getShip(selected);
    return ship && allowed(ship) ? ship : undefined;
  }
  if (!key && !seat && allowed(a?.source)) return a.source;
  const point = a?.point ?? a?.source?.pos ?? a?.target?.pos;
  let best: ShipState | undefined, high = -Infinity;
  for (const s of pool) {
    if (!allowed(s) || (key !== 'event' && key !== 'target' && !fits(s,key,selected))) continue;
    let score = s.side === sim.config.perspectiveSide ? 1.35 : 0;
    if (s.targetId) score += .4;
    if (seat && point && s !== a?.source) {
      const d = gap(s, point), bearing = ahead(s,point,d);
      score += 3*bearing + 6 / (1 + .17*d) - (bearing < .15 ? 8 : 0);
      if (d < .55 * (a?.source?.lengthKm ?? 0)) score -= 4;
    } else if (seat && a?.source === s) score += 2;
    else score += Math.min(4,Math.log1p(s.lengthKm*2));
    if (score > high) { high=score; best=s; }
  }
  return best;
}

function beatFor(e: BattleEvent): FilmBeat | undefined {
  switch(e.type) {
    case 'weapon_fired':
      if (e.weaponId === 'klendagon_rift') return 'rift';
      if (e.kind === 'reaper_beam') return 'beam';
      if (e.kind === 'disruptor_torpedo' || e.kind === 'missile') return 'torpedo';
      if (e.kind === 'mass_accelerator' || e.kind === 'thanix') return 'volley';
      return;
    case 'projectile_impact': return 'impact';
    case 'hades_detonation': return 'impact';
    case 'barriers_down': return 'barrier';
    case 'ship_destroyed': return 'loss';
    case 'ftl_arrival': return 'jump';
    case 'reinforcement_arrival': return 'arrival';
    case 'fighters_launched': return 'launch';
  }
}
const rank: Record<FilmBeat,number> = {
  open:0,time:0,action:1,volley:2,charge:13,rift:16,impact:3,beam:8,
  torpedo:5,barrier:6,loss:7,jump:11,arrival:10,launch:6,
};
interface Slot {
  cue: FilmCue; index: number; subject: string; watch: string;
  done: boolean; next: number; pending?: Action;
}

/** Presentation-only. In patrol mode interest changes the pilot's gaze, never
 * the flight path. In coverage mode the regular director fills quiet intervals. */
export class LiveDirector {
  private readonly slots: Slot[];
  private readonly byBeat = new Map<FilmBeat,Slot[]>();
  private readonly flights = new Map<string,ShipState>();
  private readonly prototypes: ShipState[] = [];
  private readonly pilots: ShipState[] = [];
  private readonly crewFilm: boolean;
  private normandy?: ShipState;
  private known = 0;
  private glanceUntil = 0;
  private nextGlance = 0;
  private nextSeat = 0;
  private pilotId?: string;
  private serial = 0;
  private activeCue = false;
  private latest?: Action;
  private activeAction?: Action;
  private until = 0;
  private since = 0;
  private nextCut = 0;
  private lastFeature?: FilmBeat;
  private lastFeatureTime = -100;
  private lookWeight = 0;
  private lastFrame = -1;
  private preferredSide?: string;
  readonly cuts: Cut[] = [];
  readonly origin: number;
  frame?: FilmFrame;
  rate = 1;
  get completed() { return this.slots.filter(s => s.done).length; }
  status(index: number) {
    const slot=this.slots[index];
    return !slot ? '' : slot.done ? 'Shown' : slot.pending ? 'Queued' : 'Waiting';
  }
  constructor(readonly plan: FilmPlan, sim: Battle, private selected?: string) {
    this.origin = sim.time;
    this.slots = plan.cues.map((cue,index) => ({cue,index,subject:selector(cue.subject), watch:selector(cue.watch), done:false, next:0}));
    this.crewFilm = !plan.ride && this.slots.length > 0 && this.slots.every(slot => slot.subject === NORMANDY);
    for (const slot of this.slots) {
      const list = this.byBeat.get(slot.cue.beat) ?? [];
      list.push(slot);
      this.byBeat.set(slot.cue.beat,list);
    }
    const initial = selected ? sim.getShip(selected) : undefined;
    if (flying(initial) && fighter(initial)) {this.pilotId = selected;this.preferredSide=initial.side;}
  }

  private index(sim: Battle) {
    while (this.known < sim.ships.length) {
      const ship=sim.ships[this.known++];
      if (ship.isNormandy) this.normandy = ship;
      if (fighter(ship)) this.pilots.push(ship);
      if (ship.classId === 'cerberus_klendagon') this.prototypes.push(ship);
      if (!this.flights.has(ship.fleetId) || ship.role !== 'fighter' && this.flights.get(ship.fleetId)?.role === 'fighter')
        this.flights.set(ship.fleetId,ship);
    }
  }

  private candidate(sim: Battle, beat: FilmBeat, t: number, weight: number, source?: ShipState, target?: ShipState, point?: Vec3) {
    if (!source && !target && !point) return;
    const pilot = this.frame?.view === 'fighter' ? sim.getShip(this.frame.subjectId) : undefined;
    const p = point ?? (source === pilot ? target?.pos : source?.pos) ?? target?.pos;
    let priority = weight;
    if (pilot && p) {
      const d = gap(pilot,p);
      priority += 5 / (1+.24*d) + 2*ahead(pilot,p,d);
      if (pilot === target || pilot === source) priority += 3;
    }
    let action: Action | undefined;
    if (!this.latest || priority > this.latest.weight) {
      this.latest=action={beat,t,weight:priority,source,target,point};
    }
    for (let k=0;k<2;k++) {
      const list=this.byBeat.get(k ? 'action' : beat);
      if (!list) continue;
      for (const slot of list) {
        if (slot.done || t-this.origin+.0001 < slot.cue.at ||
            (slot.pending && slot.pending.weight >= priority && t-slot.pending.t < 1.5)) continue;
        if (slot.watch && !(source && fits(source,slot.watch,this.selected)) &&
            !((beat==='impact' || beat==='loss' || beat==='barrier') && target && fits(target,slot.watch,this.selected))) continue;
        slot.pending = action ??= {beat,t,weight:priority,source,target,point};
      }
    }
  }

  private observe(sim: Battle, events: readonly BattleEvent[]) {
    this.index(sim);
    // The prototype is visible and about to discharge. A failed or
    // interrupted charge does not synthesize a firing event.
    for (const source of this.prototypes) if (flying(source)) {
      const gun = source.weapons.find(w=>w.def.id==='klendagon_rift');
      if (gun && gun.cooldown > 0 && gun.cooldown <= 3.2 && source.targetId) {
        this.candidate(sim,'charge',sim.time,rank.charge,source,sim.getShip(source.targetId));
      }
    }
    for (const e of events) {
      const beat=beatFor(e);
      if (!beat) continue;
      const actor = 'shipId' in e ? sim.getShip(e.shipId) : 'carrierId' in e ? sim.getShip(e.carrierId)
        : 'fleetId' in e ? this.flights.get(e.fleetId) : undefined;
      const other = 'targetId' in e ? sim.getShip(e.targetId) : 'killerId' in e && e.killerId ? sim.getShip(e.killerId) : undefined;
      let weight=rank[beat];
      if (beat==='impact' && 'weaponId' in e && e.weaponId==='klendagon_rift') weight=15;
      else if (isHeavy(actor)) weight+=2;
      else if (actor?.role === 'fighter' && beat!=='torpedo') weight-=2;
      // Ignore repetitive low-value events once a better candidate exists
      // unless a shot has explicitly requested this event.
      if (!this.byBeat.has(beat) && !this.byBeat.has('action') && weight+10 <= (this.latest?.weight ?? 0)) continue;
      this.candidate(sim,beat,e.t,weight,actor,other,'pos' in e ? e.pos : beat==='loss' ? actor?.pos : undefined);
    }
  }

  private take(sim: Battle, view: FilmView, subject: ShipState | undefined, hold: number, rate: number, a?: Action, slot?: Slot) {
    const id=subject?.id ?? '';
    const continued = this.frame && this.frame.view===view && this.frame.subjectId===id && (view==='fighter' || view==='bridge');
    const focus = subject && (a?.source === subject || !flying(a?.source)) ? a?.target : a?.source;
    const lookId = focus && focus !== subject && flying(focus) ? focus.id : a?.point ? undefined : subject?.targetId;
    this.frame = {view,subjectId:id,lookId,point:a?.point && {...a.point},
      serial:continued ? this.frame!.serial : ++this.serial, elapsed:0,duration:hold};
    this.since=sim.time;
    this.until=this.since+hold*rate;
    this.rate=rate;
    this.activeCue=!!slot;
    if (this.latest===a) this.latest=undefined;
    this.activeAction=a;
    this.glanceUntil=sim.time + Math.min(hold*rate,1.8);
    this.lookWeight=a?.weight ?? 0;
    this.nextCut=sim.time+Math.min(hold*rate,1.4);
    if (slot) {
      slot.done=true;
      for (const sibling of this.byBeat.get(slot.cue.beat) ?? []) {
        if (sibling.pending?.t===a?.t) sibling.pending=undefined;
      }
    }
    if (slot || !continued) {
      if (this.cuts.length===240) this.cuts.shift();
      this.cuts.push({time:sim.time,view,name:subject?.name ?? 'Director',id,beat:slot?.cue.beat ?? a?.beat ?? 'action',rate,cue:slot?.index});
    }
  }

  private glance(sim: Battle, a: Action|undefined) {
    const f=this.frame!;
    const pilot=sim.getShip(f.subjectId);
    if (!flying(pilot) || sim.time < this.nextGlance) return;
    this.nextGlance=sim.time+.18;
    if (sim.time<this.glanceUntil && (!a || a.weight<this.lookWeight+4)) return;
    // Keep the requested subject through an explicit point-of-view take.
    if (this.activeCue && this.activeAction && this.activeAction.beat!=='action') return;
    let look: ShipState|undefined;
    if (a && a.weight>=5) {
      for (const other of [a.source,a.target]) {
        if (other && other !== pilot && flying(other) && ahead(pilot,other.pos)>.26) {look=other;break;}
      }
    }
    const target=pilot.targetId ? sim.getShip(pilot.targetId) : undefined;
    if (!look && firingAhead(pilot,target)) look=target;
    const point=!look && a?.point && ahead(pilot,a.point)>.32 ? a.point : undefined;
    if (!look && !point) {
      // Retain a useful sightline between sensor updates. Never chase an
      // off-screen bearing around the rear of the aircraft.
      const old=f.lookId ? sim.getShip(f.lookId) : undefined;
      if (firingAhead(pilot,old) && sim.time-this.glanceUntil<1) return;
    }
    f.lookId=look?.id;
    f.point=point && {...point};
    this.glanceUntil=sim.time+1.35;
    this.lookWeight=a?.weight ?? 0;
  }

  /** Called once per displayed frame after events have been drained, before
   * interpolation. No event subscriptions or scans when studio is off. */
  update(sim: Battle, events: readonly BattleEvent[]): FilmFrame | undefined {
    const now=sim.time;
    if (now===this.lastFrame && !events.length) return this.frame;
    this.lastFrame=now;
    // Keep noteworthy events between the pilot's glances, including at high refresh rates.
    if (this.latest && now-this.latest.t>.42) this.latest=undefined;
    this.observe(sim,events);
    const a=this.interest();
    const current=this.frame?.subjectId ? sim.getShip(this.frame.subjectId) : undefined;
    const valid=this.frame && (this.frame.view==='auto' || flying(current));
    if (this.frame) this.frame.elapsed=Math.max(0,(now-this.since)/this.rate);
    for (const slot of this.slots) {
      const cue=slot.cue;
      const timed=cue.beat==='time' || cue.beat==='open';
      if (slot.done || now+.0001 < this.origin+cue.at || now<slot.next || (!timed && !slot.pending)) continue;
      if (slot.pending && now-slot.pending.t>Math.max(2,1.8*this.rate)) {slot.pending=undefined;continue;}
      // Scripted shots can interrupt a fill shot immediately. Keep an
      // explicit hold intact except for a scheduled time cut.
      if (valid && this.activeCue && now+.0001<this.until && !timed) continue;
      let action=slot.pending;
      if (timed && slot.watch) {
        const source=sim.ships.find(s=>flying(s)&&fits(s,slot.watch,this.selected));
        if (!source) {slot.next=now+.5;continue;}
        action={beat:cue.beat,t:now,weight:10,source};
      }
      const actor=action?.source;
      const pilot = this.pilotId && sim.getShip(this.pilotId);
      const retain = cue.view==='fighter' && pilot && flying(pilot) && fits(pilot,slot.subject,this.selected)
        && (timed && !slot.watch || cue.beat==='rift' && actor && ahead(pilot,actor.pos)>.12);
      let subject = cue.view==='auto' ? undefined : retain ? pilot : chooseSeat(sim,cue.view,slot.subject,action,this.selected,cue.view==='fighter' ? this.pilots : sim.ships);
      if (!slot.subject && actor && action?.beat==='loss' && flying(action.target) && !['fighter','bridge','auto'].includes(cue.view)) subject=action.target;
      if (!flying(subject) && cue.view!=='auto') {slot.next=now+.45;continue;}
      if (subject && cue.view==='fighter') {this.pilotId=subject.id;this.preferredSide=subject.side;}
      this.take(sim,cue.view,subject,cue.hold,cue.rate,action,slot);
      return this.frame;
    }
    if (valid && now+.0001<this.until) {
      if (this.frame?.view==='fighter' || this.frame?.view==='bridge') this.glance(sim,a);
      return this.frame;
    }
    // Do not fill the gaps in a crew portrait with unrelated action, or
    // transfer the camera to an ordinary SR-2 after the Normandy is lost.
    // A cinematic wide shot can frame the last position of a destroyed hull.
    if (this.crewFilm && this.normandy && !this.normandy.escaped &&
        (current === this.normandy || !this.normandy.alive)) {
      const view = this.normandy.alive ? 'track' : 'wide';
      if (this.activeCue || this.frame?.view !== view || current !== this.normandy) {
        this.take(sim, view, this.normandy, 8, 1);
      }
      return this.frame;
    }
    if (this.plan.ride) {
      let seat=this.pilotId ? sim.getShip(this.pilotId) : undefined;
      if (!flying(seat) && now>=this.nextSeat) {
        // Only inspect launch candidates while waiting for a carrier. A
        // distant capital formation may have thousands of uncrewed hulls.
        seat=chooseSeat(sim,'fighter',this.preferredSide ?? sim.config.perspectiveSide,a,this.selected,this.pilots)
          ?? chooseSeat(sim,'fighter','',a,this.selected,this.pilots);
        this.nextSeat=now+1;
        if (seat) { this.pilotId=seat.id; this.preferredSide=seat.side; }
      }
      if (flying(seat)) {
        if (this.frame?.view!=='fighter' || current!==seat || this.activeCue)
          this.take(sim,'fighter',seat,8,1);
        this.glance(sim,a);
        return this.frame;
      }
    }
    // When no pilot is airborne keep watching the battle. Re-evaluate
    // the fallback regularly so a launch can put us in a real seat.
    if (!this.crewFilm && !this.plan.ride && a && now>=this.nextCut && a.weight>=7 &&
        (a.beat!==this.lastFeature || now-this.lastFeatureTime>8)) {
      const subject = flying(a.source) ? a.source : flying(a.target) ? a.target : undefined;
      if (subject) {
        const view = a.beat==='arrival' || a.beat==='jump' ? 'wide' :
          a.beat==='beam' || a.beat==='volley' ? 'reverse' : 'track';
        this.lastFeature=a.beat; this.lastFeatureTime=now;
        this.take(sim,view,subject,4.5,1,a);
        return this.frame;
      }
    }
    if (this.frame?.view!=='auto' || this.activeCue) this.take(sim,'auto',undefined,this.plan.ride ? .4 : 1,1);
    return this.frame;
  }

  private interest(): Action | undefined { return this.latest; }
}
function firingAhead(pilot: ShipState, s?: ShipState) {
  return flying(s) && ahead(pilot,s.pos)>.2;
}
