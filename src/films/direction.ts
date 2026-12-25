import type { BattleLike } from '@/simulation/battleLike';
import type { BattleEvent,ShipState } from '@/simulation/types';
import type { FilmBeat,FilmFrame,FilmView } from '@/director/types';
import type { Cut } from '@/director/live';
import type { FilmMove } from '@/rendering/filmCamera';
import type { Grade } from '@/rendering/optics';
import type { Chapter } from './chronicle';

type Battle=Pick<BattleLike,'ships'|'getShip'|'config'|'time'>;
type Shot=FilmFrame & {move:FilmMove;grade:Grade};
type Angle='wing'|'horizon'|'over'|'passing'|'fighter'|'bridge'|'trail'|'profile'|'bow'|'crane'|'landmark'|'approach'|'reveal';
type Detail={id:string;angle:Angle;beat:FilmBeat;look?:string;name?:string;hold?:number;
  /** A commander's move, named on screen. */ staff?:[heading:string,line:string]};
const active=(s?:ShipState):s is ShipState=>!!s?.alive&&!s.rearming&&!s.escaped;
const poses:Record<Angle,[FilmView,FilmMove]>={
  wing:['wide','standard'],horizon:['wide','limb'],over:['reverse','standard'],passing:['track','crossing'],
  fighter:['fighter','standard'],bridge:['bridge','standard'],trail:['chase','outrigger'],profile:['track','standard'],
  bow:['track','bow'],crane:['track','crane'],landmark:['track','landmark'],approach:['wide','approach'],
  reveal:['wide','reveal'],
};
const landmark:Record<string,[number,number,number]>={
  citadel:[-52,-12,26],charon:[125,22,-165],arcturus:[-49.5,-17,-118],
  menae:[-580,-160,-820],
};
// Each wave has a different scale. Cut on the arrival event itself, even when
// the simulation presents multiple ticks in one browser frame.
const arrivals:Record<string,[string,Angle]>={
  spear:['normandy_sr2','bow'],hierarchy:['turian_dreadnought','approach'],
  union:['salarian_dreadnought','passing'],migrant:['quarian_heavy','bow'],consensus:['geth_dreadnought','approach'],
  ascension:['destiny_ascension','crane'],shield:['alliance_titan','bow'],claw:['reaper_capital','approach'],
  harbinger:['harbinger','bow'],'black-fleet':['cerberus_klendagon','passing'],
  wings:['alliance_carrier','crane'],probe:['reaper_capital','approach'],maw:['reaper_capital','approach'],
  eighth:['alliance_dreadnought','bow'],patrol:['quarian_heavy','passing'],
  'second-wave':['reaper_capital','approach'],'third-wave':['reaper_capital','approach'],'fourth-wave':['reaper_capital','approach'],
};
// What each side's commander does, as a film of its manoeuvres names it and frames it.
type Move=Extract<BattleEvent,{type:'manoeuvre'}>;
const moves:Partial<Record<Move['kind'],[label:string,hostile:string,angle:Angle]>>={
  flank:['Going wide','Force going wide','passing'],turn_in:['Turning in','Flank turning in','wing'],
  reserve:['Held in reserve','Second line holding','crane'],commit:['Reserve committed','Second line committed','approach'],
  regroup:['Falling back to re-form','Formation falling back','trail'],
  stand:['Standing on the defences','Line holding on its platforms','crane'],sortie:['Going out from the defences','Line leaving its platforms','approach'],
};
const coverage:Angle[]=['passing','over','bridge','wing','trail','fighter','crane','horizon','profile','over','bow','fighter'];
const muster:Angle[]=['fighter','over','trail','passing','bridge','wing','crane','horizon'];
// Before the first gun: formations, profiles and decks. Nobody is shooting yet.
const vigil:Angle[]=['profile','horizon','crane','bridge','passing','wing','bow','trail'];
const close:Angle[]=['bow','crane','passing','bow','profile','crane','bow','crane'];
const liveCandidate=(s:ShipState,angle:Angle)=>active(s)&&(angle!=='fighter'||(s.role==='fighter'&&s.faction!=='reaper'))&&
  (angle!=='bridge'||(s.role!=='fighter'&&s.faction!=='reaper'&&s.side==='A'));

// One stable ship binding per cut, with no hull scans between cuts. The
// battle clock drives movement. Event timestamps survive worker batching.
export class ChronicleDirector {
  readonly cuts:Cut[]=[];
  frame?:Shot;
  private since=0;
  private target=0;
  private cue=0;
  private lastHero=0;
  private lastAccent=-10;
  private lastRift=-30;
  private waveIndex=0;
  private readonly waves;
  private readonly offset;
  private readonly slots:Angle[];
  private readonly recent:string[]=[];
  private death=false;
  private time=0;
  private scoreIndex=0;
  private fired=false;
  private opened=false;
  private follow?:string;
  private arrived=0;
  private readonly staff:Move[]=[];
  private order=false;
  banner?:{since:number; heading:string; line:string};
  get elapsed(){return this.time;}
  constructor(readonly chapter:Chapter, sim:Battle, private calm=false){
    this.offset=sim.time;
    this.waves=sim.config.fleets.map(f=>f.arrivalTime??0).filter(t=>t>0).sort((a,b)=>a-b);
    this.slots=chapter.id==='muster'?muster:coverage;
  }
  private choose(sim:Battle,angle:Angle,wanted?:string,fleet?:string) {
    let best:ShipState|undefined, score=-Infinity;
    const bSide=this.cue%3===1;
    for(const s of sim.ships){
      if(!liveCandidate(s,angle)||(fleet&&s.fleetId!==fleet))continue;
      const worth=(s.classId===wanted?1e6:0)+(s.side===(bSide?'B':'A')?160:0)+Math.min(90,s.lengthKm*26)
        +(s.targetId?40:0)-(this.recent.includes(s.id)?600:0);
      if(worth>score){best=s;score=worth;}
    }
    return best;
  }
  private pick(sim:Battle,angle:Angle,wanted?:string,fleet?:string):Detail|undefined {
    let s=this.choose(sim,angle,wanted,fleet);
    if(!s){angle='trail';s=this.choose(sim,angle,wanted,fleet);}
    if(!s)return;
    return {id:s.id,angle,beat:this.cuts.length?'time':'open',look:s.targetId};
  }
  private accent(sim:Battle,events:readonly BattleEvent[],next:number):Detail|undefined{
    if(!events.length&&!this.staff.length)return;
    let special:Detail|undefined;
    const scored=!!this.chapter.score;
    for(const e of events){
      if(scored&&e.type==='weapon_fired'&&e.kind!=='gardian'){
        this.fired=true;
        // The first heavy gun of the allied line opens the battle on screen.
        const s=sim.getShip(e.shipId);
        if(!this.opened&&!special&&active(s)&&s.side==='A'&&(s.role==='dreadnought'||s.maxSpeed===0)&&sim.time-e.t<=.5){
          this.opened=true;
          special={beat:'volley',id:s.id,angle:'over',look:e.targetId,hold:5.2};
        }
      }
      // A commander's move is worth a look: the flank turning in, the reserve going forward.
      if(e.type==='manoeuvre'&&this.chapter.manoeuvres){
        // The plan itself, in a film about the plan. It waits its turn: several orders go out in the same moment.
        if(sim.time-e.t<=1&&moves[e.kind]&&(e.kind!=='reserve'||e.side==='A'))this.staff.push(e);
      }else if(e.type==='manoeuvre'&&(e.kind==='turn_in'||e.kind==='commit')&&!special&&sim.time-e.t<=1){
        special=this.move(sim,e);
      }
      if(e.type==='reinforcement_arrival'){
        const spec=sim.config.fleets.find(f=>f.id===e.fleetId);
        const arranged=scored||this.chapter.id==='muster'||this.chapter.id==='second-earth'?arrivals[e.fleetId]:undefined;
        const hero=arranged?.[0]??this.chapter.focus.find(id=>spec?.ships.some(s=>s.classId===id));
        // In a long film the hero hull fills the arrival and the wider look follows it.
        const near=scored&&spec?.side==='A'&&arranged?close[this.arrived++%close.length]:undefined;
        const take=this.pick(sim,near??arranged?.[1]??(hero?'bow':'approach'),hero,e.fleetId);
        if(take){
          if(scored)this.follow=e.fleetId;
          return {...take,beat:'arrival',name:spec?.name};
        }
      }
      if(next<2.1||sim.time-e.t>.5)continue;
      if(e.type==='weapon_fired'&&e.weaponId==='klendagon_rift'&&this.time-this.lastRift>10){
        if(active(sim.getShip(e.shipId)))special={beat:'rift',id:e.shipId,angle:'over',look:e.targetId};
      }else if(!special&&this.time-this.since>=3.2&&this.time-this.lastAccent>=9&&!this.calm&&this.chapter.seconds-this.time>=3){
        if(e.type==='ship_destroyed'&&(e.role==='dreadnought'||e.role==='reaper_capital')&&sim.getShip(e.shipId)){
          special={beat:'loss',id:e.shipId,angle:'crane'};
        } else if(e.type==='weapon_fired'&&e.kind==='reaper_beam'&&active(sim.getShip(e.shipId))){
          special={beat:'beam',id:e.shipId,angle:'over',look:e.targetId};
        }
      }
    }
    // One held order at a time, once the shot before it has had its look. An order's own shot runs its length.
    while(!special&&this.staff.length&&this.time>=5.5&&next>=2.1&&
        (this.order?this.time>=this.target:this.time-this.since>=3.2)){
      const e=this.staff.shift()!;
      if(sim.time-e.t<=(e.kind==='flank'||e.kind==='reserve'||e.kind==='stand'?30:e.kind==='regroup'?9:14))special=this.move(sim,e);
    }
    return special;
  }
  private move(sim:Battle,e:Move):Detail|undefined{
    const [label,hostile,angle]=moves[e.kind]!;
    const take=this.pick(sim,angle,undefined,e.fleetId);
    if(!take)return;
    const name=sim.config.fleets.find(f=>f.id===e.fleetId)?.name;
    return {...take,beat:'charge',hold:5,staff:this.chapter.manoeuvres&&name?
      [e.side==='A'?'FLEET COMMAND  /  '+label:'HOSTILE MOVEMENT  /  '+hostile,name]:undefined};
  }
  update(sim:Battle,events:readonly BattleEvent[]):Shot|undefined{
    this.time=sim.time-this.offset;
    while(this.waveIndex<this.waves.length&&this.waves[this.waveIndex]<=sim.time+1e-6)this.waveIndex++;
    const next=(this.waves[this.waveIndex]??Infinity)-sim.time;
    const frame=this.frame;
    if(frame)frame.elapsed=Math.max(0,this.time-this.since);
    let detail=this.accent(sim,events,next);
    const score=this.chapter.score;
    const cue=score?.[this.scoreIndex];
    if(!detail&&cue&&this.time>=cue.at){
      this.scoreIndex++;
      detail=this.pick(sim,cue.angle,cue.hero,cue.fleet)??this.pick(sim,cue.angle,cue.hero);
      if(detail){detail.hold=cue.hold;this.follow=undefined;}
    }
    const due=(score?.[this.scoreIndex]?.at??Infinity)-this.time;
    if(detail){
      this.lastAccent=this.time;
      if(detail.beat==='rift')this.lastRift=this.time;
      if(detail.staff)this.banner={since:this.time,heading:detail.staff[0],line:detail.staff[1]};
      if(detail.name)this.banner={since:this.time,heading:'FTL  /  '+(sim.getShip(detail.id)?.side==='B'?'Hostile contact':'Friendly arrival'),line:detail.name};
    }else if(frame&&(this.death||active(sim.getShip(frame.subjectId)))&&(this.time<this.target||next<1.75||(due>0&&due<1.75))){
      return frame;
    }else if(!frame){
      const angle=this.chapter.opening==='limb'?'horizon':this.chapter.opening;
      detail=this.pick(sim,angle,this.chapter.focus[0]);
    }else{
      // Countershots and nearby witnesses break up consecutive hero passes.
      // Skip a scheduled hero until its real fleet has appeared.
      const quiet=!!score&&!this.fired;
      const slots=quiet?vigil:this.slots;
      let angle=slots[(this.cue+++(this.chapter.id==='muster'||score?0:this.chapter.name.length))%slots.length];
      const hero=this.chapter.focus[++this.lastHero%this.chapter.focus.length];
      const closing=this.chapter.seconds-this.time<7;
      if(closing)angle='horizon';
      // Stay with a fleet that has just come in for a second, wider look.
      const fleet=this.follow;
      this.follow=undefined;
      if(fleet)detail=this.pick(sim,'wing',undefined,fleet);
      detail??=this.pick(sim,angle,angle==='fighter'||this.cue%3===0?undefined:hero);
    }
    if(!detail)return frame;
    const s=sim.getShip(detail.id)!;
    const [view,move]=poses[detail.angle];
    const slow=!!score&&!this.fired;
    let duration=detail.hold??(this.calm?7.5:detail.beat==='arrival'?(slow?6:4.2):detail.beat==='loss'?3.3:
      detail.angle==='bridge'?(slow?4.6:3.5):slow?6.4:5.3);
    if(next<duration+1.75)duration=next;
    if(due<duration+1.75&&due>0)duration=Math.min(duration,due);
    this.since=this.time;
    this.target=this.time+duration;
    this.death=detail.beat==='loss';
    this.order=!!detail.staff;
    this.recent.push(s.id);if(this.recent.length>3)this.recent.shift();
    this.cuts.push({time:sim.time,beat:detail.beat,view,id:s.id,name:s.name,rate:1});
    const target=detail.angle==='landmark'?landmark[this.chapter.id]:undefined;
    this.frame={view,move:this.calm?'steady':move,subjectId:s.id,
      lookId:target?undefined:detail.look,point:target?{x:target[0],y:target[1],z:target[2]}:undefined,
      grade:!this.calm&&s.faction==='reaper'?'ember':'film',elapsed:0,duration,serial:this.cuts.length};
    return this.frame;
  }
}
