import { displayGun, mountLabel, reloadLabel } from '@/rendering/sight';
import { displayScale } from '@/simulation/constants';
import type { ShipState } from '@/simulation/types';
import { el } from '../dom';

const degrees = 180 / Math.PI;
const whole = (v:number) => Math.round(v).toString().padStart(2,'0');
const compass = (v:number) => String((Math.round(v) + 360) % 360).padStart(3,'0');
const pct = (v:number, max:number) => max > 0 ? Math.max(0,Math.min(100,Math.round(100*v/max))) : 0;
const rate = (v:number) => (Math.abs(v) < .005 ? 0 : v).toFixed(2);
export function crewLabel(ship:ShipState):string {
  return ship.name.toUpperCase() + (ship.isNormandy ? ' · SHEPARD / JOKER' : ship.classId === 'normandy_sr2' ? ' · SR-2' : '');
}

/** Both cockpit displays use the live supply, including Annihilation's
 * replenished stores. Never turn an unlimited rack into a zero warning. */
export function flightStores(ship:ShipState) {
  let rounds=0, capacity=0, torpedoes=false, missiles=false, unlimited=false;
  for(const w of ship.weapons){
    if(w.def.kind!=='disruptor_torpedo'&&w.def.kind!=='missile')continue;
    if(w.def.magazine===undefined)continue;
    torpedoes ||= w.def.kind==='disruptor_torpedo';
    missiles ||= w.def.kind==='missile';
    if(w.ammo===undefined){unlimited=true;continue;}
    rounds+=w.ammo;
    capacity+=w.def.magazine;
  }
  if(!capacity&&!unlimited)return undefined;
  return {label:torpedoes?(missiles?'Ordnance':'Torpedoes'):'Missiles',capacity,rounds,unlimited};
}

/** The same bow reference, velocity projection and display scale as the
 * physical bridge, without asking its plot to survey the surrounding fleet. */
export function flightReadout(ship:ShipState, contact?:ShipState) {
  const target = contact?.alive && !contact.escaped ? contact : undefined;
  const scale = displayScale(ship);
  const bearing = (Math.atan2(ship.heading.x,ship.heading.z)*degrees+360)%360;
  const pitch = Math.asin(Math.max(-1,Math.min(1,ship.heading.y)))*degrees;
  const speed = Math.hypot(ship.vel.x,ship.vel.y,ship.vel.z)/scale;
  const hull = pct(ship.hull,ship.maxHull);
  const shielded = ship.maxBarriers > 0;
  const field = shielded ? pct(ship.barriers,ship.maxBarriers) : pct(ship.armour,ship.maxArmour);
  let track: { name:string; distance:string; movement:string; radial:string; layer:string; integrity:number } | undefined;
  if(target){
    const x=target.pos.x-ship.pos.x, y=target.pos.y-ship.pos.y, z=target.pos.z-ship.pos.z;
    const d = Math.hypot(x,y,z);
    const closing = d>1e-6 ? (x*(ship.vel.x-target.vel.x)+y*(ship.vel.y-target.vel.y)+z*(ship.vel.z-target.vel.z))/(scale*d) : 0;
    const barrier = target.maxBarriers>0 && target.barriers>0;
    track = {
      name:target.name,
      distance:(d/scale).toFixed(d/scale>=100 ? 0 : 1),
      movement:Math.abs(closing)<.005 ? 'Steady' : closing>0 ? 'Closing' : 'Opening',
      radial:rate(Math.abs(closing)),
      layer:barrier ? 'Barrier' : 'Hull',
      integrity:barrier ? pct(target.barriers,target.maxBarriers) : pct(target.hull,target.maxHull),
    };
  }
  const gun=displayGun(ship);
  const status=gun ? reloadLabel(gun,ship) : 'Offline';
  const charge=!gun || status==='EMPTY' || status==='VENTING' ? 0 :
    gun.def.cooldown>0 ? pct(gun.def.cooldown-gun.cooldown,gun.def.cooldown) : 100;
  const stores=flightStores(ship);
  return {
    bearing, pitch, speed:rate(speed), travel:!!ship.travel && ship.alive && !ship.escaped,
    hull, field, shielded, fieldAvailable:shielded || ship.maxArmour>0,
    gun:gun ? mountLabel(gun) : 'Gun', charge, status, stores, heat:pct(ship.heat,ship.heatCapacity),
    track, wing:ship.squadron, name:crewLabel(ship), rearming:!!ship.rearming,
  };
}

// Permanent geometry and instrument labels. All data from the simulation,
// including player-provided ship names, is assigned via textContent.
const panel = `
  <div class="glass-brow">
    <div class="glass-id">
      <svg viewBox="0 0 32 32" aria-hidden="true">
        <path d="M16 2 31 24 19 19 16 12 13 19 1 24Z" fill="currentColor"/>
        <path d="M5 26 16 21 27 26 M11 29 16 27 21 29" fill="none" stroke="currentColor" stroke-width="1.4"/>
      </svg>
      <div><strong data-v="call"></strong><span data-v="identity"></span></div>
    </div>
    <div class="glass-axis">
      <div class="glass-tape"><div data-v="tape">${'<span></span>'.repeat(9)}</div></div>
      <span class="glass-index" data-v="bearing"></span>
    </div>
    <div class="glass-wing">
      <span data-v="station"></span><strong data-v="wing"></strong>
    </div>
  </div>
  <div class="glass-pitch">
    <span>Pitch</span><div class="pitch-scale"><div data-v="ladder">${'<span></span>'.repeat(7)}</div></div>
    <b data-v="pitch"></b>
  </div>
  <svg class="glass-cycle" viewBox="0 0 92 92" aria-hidden="true" fill="none" stroke="currentColor">
    <path d="M9 44 H16 M76 44 H83 M14 48 H18 M74 48 H78 M42 17 L46 22 50 17" stroke-width="1.7"/>
    <path d="M24 63 A28 28 0 0 0 68 63" opacity=".24" stroke-width="2.7"/>
    <path d="M24 63 A28 28 0 0 0 68 63" data-v="cycle" pathLength="100" stroke-dasharray="100" stroke-width="1.8"/>
  </svg>
  <div class="glass-sill">
    <div class="glass-panel glass-ship">
      <div class="glass-caption">
        <svg viewBox="0 0 32 24" aria-hidden="true"><path d="M1 18 9 6H14L6 18ZM10 18 18 6H23L15 18ZM19 18 27 6H32L24 18Z" fill="currentColor"/></svg>
        <span data-v="drive"></span><strong data-v="speed"></strong><span class="unit">km/s</span>
      </div>
      <div class="glass-meter" data-v="hull"><span>Hull</span><i><u></u></i><b></b></div>
      <div class="glass-meter" data-v="field"><span></span><i><u></u></i><b></b></div>
    </div>
    <div class="glass-panel glass-target" data-v="contact">
      <div class="glass-caption">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M8 3H3V8 M16 3H21V8 M3 16V21H8 M21 16V21H16 M12 7 17 12 12 17 7 12Z" fill="none" stroke="currentColor" stroke-width="1.7"/></svg>
        <strong data-v="target"></strong>
      </div>
      <div class="glass-solution">
        <span><b data-v="range"></b> km</span>
        <span class="glass-close"><span data-v="movement"></span> <b data-v="radial"></b> km/s</span>
      </div>
      <div class="glass-meter" data-v="integrity"><span></span><i><u></u></i><b></b></div>
    </div>
    <div class="glass-panel glass-systems">
      <div class="glass-caption">
        <svg viewBox="0 0 32 24" aria-hidden="true"><path d="M2 17H7L10 8H14L17 18H21L25 4H30" fill="none" stroke="currentColor" stroke-width="2.4"/></svg>
        <span data-v="mount"></span><strong data-v="status"></strong>
      </div>
      <div class="glass-meter" data-v="charge"><span>Charge</span><i><u></u></i><b></b></div>
      <div class="glass-meter" data-v="stores"><span></span><i><u></u></i><b></b></div>
    </div>
  </div>`;
const write = (node:Element,text:string) => {
  if(node.textContent!==text)node.textContent=text;
};
function meter(row:HTMLElement,label:string,value:number,limit=100,warning=false,count?:string) {
  const [key,bar,number]=row.children;
  write(key,label);
  write(number,count ?? (limit ? value+'%' : '—'));
  const scale='scaleX('+(limit ? Math.max(0,Math.min(1,value/limit)) : 0)+')';
  const fill=(bar.firstElementChild as HTMLElement).style;
  if(fill.transform!==scale)fill.transform=scale;
  row.classList.toggle('alert',warning);
  row.classList.toggle('count',!!count);
  if(count)row.style.setProperty('--segments',String(Math.min(24,limit)));
  else row.style.removeProperty('--segments');
}

/** One cached set of flight instruments per battle, updated at 10 Hz. */
export class CockpitGlass {
  readonly root=el('div',{class:'flight-glass',html:panel});
  private readonly fields:Record<string,HTMLElement>={};
  private bearingTick=-1;
  private pitchTick=-100;
  constructor(){
    this.root.querySelectorAll<HTMLElement>('[data-v]').forEach(n=>this.fields[n.dataset.v!]=n);
  }
  update(ship:ShipState,contact?:ShipState) {
    const d=flightReadout(ship,contact);
    const f=this.fields;
    write(f.call,d.wing ? d.wing.callsign+' · '+d.wing.seat : d.name);
    write(f.identity,d.wing ? d.name : ship.faction.replaceAll('_',' '));
    if (f.identity.title !== d.name) f.identity.title = d.name;
    write(f.station,d.rearming ? 'Returning' : d.wing ? 'Formation' : 'Station');
    write(f.wing,d.rearming ? 'Rearm' : d.wing?.shape ?? (ship.role==='fighter' ? 'Flight' : 'Bridge'));
    f.wing.classList.toggle('alert',d.rearming);
    const tick=Math.floor(d.bearing/15);
    if(tick!==this.bearingTick){
      this.bearingTick=tick;
      for(let i=0;i<9;i++)write(f.tape.children[i],compass((tick+i-4)*15));
    }
    // A moving label fades as a whole before it passes behind the central index.
    for(const i of [4,5]){
      const angle=Math.abs((tick+i-4)*15-d.bearing);
      (f.tape.children[i] as HTMLElement).style.opacity=String(Math.max(0,Math.min(1,(angle-11)/4)));
    }
    f.tape.style.transform='translateX('+(-100/9*(d.bearing/15-tick)).toFixed(2)+'%)';
    write(f.bearing,compass(d.bearing)+'°');
    const band=Math.floor(d.pitch/10);
    if(band!==this.pitchTick){
      this.pitchTick=band;
      for(let i=0;i<7;i++){
        const mark=(band+3-i)*10;
        write(f.ladder.children[i],Math.abs(mark)>90 ? '' : (mark>0 ? '+' : '')+mark);
      }
    }
    for(const i of [2,3]){
      const angle=Math.abs((band+3-i)*10-d.pitch);
      (f.ladder.children[i] as HTMLElement).style.opacity=String(Math.max(0,Math.min(1,(angle-5)/3)));
    }
    f.ladder.style.transform='translateY('+(100/7*(d.pitch/10-band)).toFixed(2)+'%)';
    write(f.pitch,(Math.round(d.pitch)<0?'−':'+')+whole(Math.abs(d.pitch))+'°');
    write(f.drive,d.rearming?'Rearm':d.travel?'Travel':'Speed');
    f.drive.classList.toggle('alert',d.rearming);
    write(f.speed,d.speed);
    meter(f.hull,'Hull',d.hull,100,d.hull<35);
    meter(f.field,d.shielded?(d.travel?'Barrier ↓':'Barrier'):'Armour',d.field,d.fieldAvailable?100:0,d.shielded&&d.field===0);
    write(f.mount,d.gun);
    write(f.status,d.status);
    f.cycle.style.strokeDashoffset=String(100-d.charge);
    f.status.classList.toggle('alert',d.status==='EMPTY'||d.status==='VENTING');
    meter(f.charge,'Charge',d.charge);
    if(d.stores){
      const {label,rounds,capacity,unlimited}=d.stores;
      if(!capacity)meter(f.stores,label,1,1,false,'∞');
      else meter(f.stores,label,rounds,capacity,!rounds,whole(rounds)+'/'+whole(capacity)+(unlimited?' +∞':''));
    }else meter(f.stores,'Heat',d.heat,100,d.heat>=90);
    f.contact.classList.toggle('idle',!d.track);
    write(f.target,d.track?.name??'No target');
    if(d.track){
      write(f.range,d.track.distance);
      write(f.movement,d.track.movement);
      write(f.radial,d.track.radial);
      meter(f.integrity,d.track.layer,d.track.integrity);
    }else{
      write(f.range,'');write(f.movement,'');write(f.radial,'');
      meter(f.integrity,'',0,0);
    }
  }
}
