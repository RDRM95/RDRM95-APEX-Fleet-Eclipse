import { isFixedDefence } from '@/simulation/defence';
import { Rng } from '@/core/rng';
import type { BattleEvent, ShipState } from '@/simulation/types';
import type { BattleLike } from '@/simulation/battleLike';
import type { FilmBeat, FilmFrame, FilmView } from '@/director/types';
import type { Cut } from '@/director/live';
import type { Grade } from '@/rendering/optics';
import type { FilmMove } from '@/rendering/filmCamera';

type Battle = Pick<BattleLike, 'getShip'|'time'|'ships'|'config'>;
type View = Exclude<FilmView, 'auto'>;
interface Highlight { beat: FilmBeat; id: string; other?: string; t: number; score: number }
interface Take extends FilmFrame { move?: FilmMove; grade?: Grade }

const live = (s?: ShipState): s is ShipState => !!s?.alive && !s.rearming && !s.escaped;
const heavy = (s: ShipState) => s.role==='dreadnought' || s.role==='carrier' || s.role==='reaper_capital';

function sight(ship: ShipState, target?: ShipState): number {
  if (!live(target)) return -1;
  const x=target.pos.x-ship.pos.x, y=target.pos.y-ship.pos.y, z=target.pos.z-ship.pos.z;
  return (ship.heading.x*x+ship.heading.y*y+ship.heading.z*z)/Math.max(.0001, Math.sqrt(x*x+y*y+z*z));
}

/** An endless unscripted take. Randomness belongs entirely to this camera.
 * Resolve candidates at a cut, then follow IDs in the live mirror. No roster
 * traversal, sorting or allocations per ship on an ordinary display frame. */
export class ShuffleDirector {
  readonly cuts: Cut[] = [];
  private readonly random: Rng;
  private readonly deck: View[] = [];
  private lastTime: number;
  private clock = 0;
  private started = 0;
  private lastAccent = -100;
  private lastWreck = -100;
  private feature?: Highlight;
  private shot = 0;
  private linger = false;
  private previous?: string;
  private lastColour?: Grade;
  frame?: Take;
  private currentBeat?: FilmBeat;
  constructor(readonly seed: number, sim: Battle, private readonly calm = false,
              private readonly selected?: string, private readonly avoid?: FilmView) {
    this.random=new Rng(seed);
    this.lastTime=sim.time;
  }

  /** Cap event memory at a single strong, recent opportunity. In a volley
   * thousands of ordinary shots must not build a backlog of stale edits. */
  private observe(events: readonly BattleEvent[], now: number) {
    if (this.feature && now-this.feature.t>.75) this.feature=undefined;
    let best=this.feature?.score ?? 0;
    for (const event of events) {
      if (now-event.t>.75) continue;
      let beat: FilmBeat, id: string, other: string|undefined, score: number;
      switch (event.type) {
        case 'weapon_fired':
          id=event.shipId;other=event.targetId;
          if (event.weaponId==='klendagon_rift') {beat='rift';score=14;}
          else if (event.kind==='reaper_beam') {beat='beam';score=6;}
          else if (event.kind==='disruptor_torpedo' || event.kind==='missile') {beat='torpedo';score=5;}
          else if (event.kind==='mass_accelerator' || event.kind==='thanix') {beat='volley';score=2;}
          else continue;
          break;
        case 'ship_destroyed':
          if (event.role==='fighter' || this.clock-this.lastWreck<13) continue;
          id=event.shipId;other=event.killerId;beat='loss';
          score=event.role==='reaper_capital'||event.role==='dreadnought'||event.role==='carrier' ? 11 : 4;
          break;
        case 'ftl_arrival':
          if (!event.shipIds.length) continue;
          id=event.shipIds[0];beat='jump';score=12;break;
        case 'fighters_launched': id=event.carrierId;beat='launch';score=5;break;
        case 'barriers_down': id=event.shipId;beat='barrier';score=4;break;
        case 'hades_detonation': id=event.targetId;other=event.shipId;beat='impact';score=13;break;
        case 'projectile_impact':
          if (event.weaponId!=='klendagon_rift') continue;
          id=event.targetId;other=event.shipId;beat='impact';score=13;break;
        default: continue;
      }
      if (score<best || (score===best && this.feature?.t===event.t)) continue;
      best=score;
      this.feature={id,other,beat,t:event.t,score};
    }
  }

  private nextView(available: (v: View)=>boolean, preferred?: View): View {
    const previous=this.frame?.view ?? this.avoid;
    if (preferred && preferred!==previous && available(preferred)) return preferred;
    // Draw without replacement. Remove unavailable seats for this round
    // only, allowing a fresh carrier launch to join the next round.
    for (let round=0;round<2;round++) {
      if (!this.deck.length) {
        this.deck.push('wide','track','reverse','chase');
        if (!this.calm) this.deck.push('bridge','fighter');
      }
      while (this.deck.length) {
        const i=this.random.int(0,this.deck.length);
        const view=this.deck.splice(i,1)[0];
        if (view===previous || !available(view)) continue;
        if ((view==='bridge'||view==='fighter') && (previous==='bridge'||previous==='fighter')) continue;
        return view;
      }
    }
    return previous==='track' ? 'chase' : 'track';
  }

  private cut(sim: Battle, speed: number): Take {
    const rng=this.random;
    const event=this.feature;
    this.feature=undefined;
    const actor=event && sim.getShip(event.id);
    const previous=this.frame?.subjectId;
    const major=event && event.score>=10 && !this.calm && this.clock-this.lastAccent>=8;
    const wreck=major && event.beat==='loss' && actor && !actor.alive && !actor.escaped &&
      sim.time-event.t<.48 && speed<=1;
    // Find alternate subjects in a single pass. Random tie-breaking among
    // viable hulls avoids following the first ship in deployment order.
    let lead: ShipState|undefined, bridge: ShipState|undefined, pilot: ShipState|undefined, duel: ShipState|undefined;
    const establish = !this.shot && !this.avoid && sim.config?.worldState?.defence_grid==='orbital';
    let landmark:ShipState|undefined;
    let high=-Infinity, onDeck=high, inSeat=high, paired=high;
    for (const ship of sim.ships) {
      if (!live(ship)) continue;
      if (establish && (!landmark || ship.lengthKm>landmark.lengthKm) && isFixedDefence(ship.classId)) landmark=ship;
      const score=rng.next()*3+(ship.targetId ? .8 : 0)+(ship===actor ? 1 : 0)+
        (ship.isNormandy ? .3 : 0) - (ship.id===previous ? 7 : ship.id===this.previous ? 2 : 0);
      const hull=score+(heavy(ship) ? 1 : ship.role==='fighter' ? -.6 : 0);
      if (hull>high) {lead=ship;high=hull;}
      if (!ship.targetId) continue;
      const target=sim.getShip(ship.targetId);
      if (!live(target) || ship.side===target.side) continue;
      const forward=sight(ship,target);
      if (hull>paired) {duel=ship;paired=hull;}
      if (this.calm || ship.faction==='reaper') continue;
      if (ship.role==='fighter') {
        if (forward>.58 && score>inSeat) {pilot=ship;inSeat=score;}
      } else if (forward>.85 && hull>onDeck) {bridge=ship;onDeck=hull;}
    }
    const first=!this.shot;
    const initial=first && this.selected ? sim.getShip(this.selected) : undefined;
    let subject=live(initial) ? initial : landmark ?? lead;
    const preferred:View|undefined=landmark ? 'wide' : first && !this.avoid ? rng.chance(.55) ? 'wide' : 'track' :
      major ? event.beat==='jump' ? 'wide' : event.beat==='rift' ? 'reverse' : 'track' : undefined;
    const chosen=this.nextView(v=>v==='fighter'?!!pilot:v==='bridge'?!!bridge:v==='reverse'?!!duel:true,preferred);
    let view: FilmView=chosen, beat:FilmBeat=first ? 'open' : 'action';
    if (chosen==='bridge') subject=bridge;
    else if (chosen==='fighter') subject=pilot;
    else if (chosen==='reverse') subject=duel;
    else if (chosen==='chase' && pilot && !this.calm && rng.chance(.72)) subject=pilot;
    if (wreck) {
      // Stay on the recorded wreck position long enough to see the break.
      subject=actor; view='track'; this.lastWreck=this.clock;
    } else if (live(actor) && event && (major || (!first && previous!==actor.id &&
        chosen!=='fighter' && chosen!=='bridge' && chosen!=='wide' && rng.chance(.48)))) {
      subject=actor;
      if (major) view=event.beat==='jump' ? 'wide' : event.beat==='rift' ? 'reverse' : 'track';
    }
    if (!subject) view='auto';
    if (subject && subject===actor && event) {
      beat=event.beat;
      if (major) this.lastAccent=this.clock;
    }
    let lookId=beat!=='action' && subject===actor && event?.other ? event.other : subject?.targetId;
    if (lookId && !live(sim.getShip(lookId))) lookId=undefined;
    const duration=!subject ? .7 : wreck ? 2.1 : this.calm ? rng.range(7,10) :
      view==='wide' ? rng.range(4.9,6.3) : view==='fighter'||view==='bridge' ? rng.range(3.1,4.6) : rng.range(3.4,5.5);
    const move:FilmMove=this.calm ? 'steady' : view==='wide' && (establish || rng.chance(.68)) ? 'limb' : view==='track' ?
      (wreck ? 'crane' : rng.pick(['crane','crossing','standard'] as const)) :
      view==='chase' && rng.chance(.6) ? 'outrigger' : 'standard';
    const grade:Grade= this.calm ? 'film' : wreck || (subject?.faction==='reaper' && rng.chance(.58)) ? 'ember' :
      (view==='fighter' || view==='bridge') && this.lastColour!=='sensor' ? 'sensor' : 'film';
    this.lastColour=grade;
    this.previous=previous;
    this.currentBeat=beat;
    this.started=this.clock;
    this.linger=!!wreck;
    const id=subject?.id ?? '';
    this.frame={view,subjectId:id,lookId,serial:++this.shot,elapsed:0,duration,move,grade};
    if (this.cuts.length===240) this.cuts.shift();
    this.cuts.push({ time:sim.time,view,id,name:subject?.name??'Director',beat,rate:speed });
    return this.frame;
  }

  update(sim: Battle, events: readonly BattleEvent[], speed=1): Take {
    // Cadence is in viewing seconds. Pausing the battle freezes the take.
    this.clock+=Math.max(0,sim.time-this.lastTime)/Math.max(.25,speed);
    this.lastTime=sim.time;
    this.observe(events, sim.time);
    const f=this.frame;
    if (!f) return this.cut(sim,speed);
    f.elapsed=this.clock-this.started;
    const ship=f.subjectId ? sim.getShip(f.subjectId) : undefined;
    const expired=f.elapsed>=f.duration;
    const lost=f.view!=='auto' && (!ship || ship.escaped || (!this.linger && (!ship.alive || ship.rearming)));
    const accent=!this.calm && this.feature && this.feature.score>=10 && this.currentBeat!==this.feature.beat &&
      f.elapsed>=2.6 && this.clock-this.lastAccent>=8;
    if (expired || lost || accent) return this.cut(sim,speed);
    if (ship && (f.view==='bridge'||f.view==='fighter') && ship.targetId!==f.lookId) {
      const target=ship.targetId ? sim.getShip(ship.targetId) : undefined;
      if (target && sight(ship,target)>.45) f.lookId=target.id;
    }
    return f;
  }
}
