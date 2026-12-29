import type { GroundPlan } from './groundPlan';
import { SlotClearance } from './slotClearance';
import { normalize, sub, v3, type Vec3 } from '@/core/vec3';
import type { ShipState, BattleEvent } from './types';

export const LAST_LIFT = 90;
export const LIFTS = [25, 55, LAST_LIFT];
// These distances are city kilometres, independent of the space map's range compression.
export const PIER = -.42;
export const CITY_SITES = [
  { x: -.96, z: -.5, name: 'Aurora · Pacific' },
  { x:  .96, z: -.5, name: 'Aurora · Cascade' },
  { x: -1.7, z: 1.2, name: 'Aurora · Northstar' },
  { x:  1.7, z: 1.2, name: 'Aurora · Summit' },
] as const;
export const CITY_PIVOT = .235;
type Walker = Pick<ShipState,'fleetId'|'surfaceRoute'|'pos'> & Partial<Pick<ShipState,'lengthKm'>>;
/** Flight plans are fixed at deployment. Feet, shadows, the terminal gate and
 * garrison collisions all use the same contact, including on worker mirrors. */
export const walkingRig = (s: Pick<ShipState,'fleetId'|'surfaceRoute'>) =>
  s.fleetId === 'van-ground' || !!s.surfaceRoute;
export const grounded = (s: Walker) => s.surfaceRoute
  ? s.pos.y <= (s.lengthKm ?? 0)*.44 + 1e-7
  : s.fleetId === 'van-ground';
export function landingPhase(s: Walker & Pick<ShipState,'vel'>) {
  if (!s.surfaceRoute || grounded(s)) return;
  if (Math.abs(s.vel.y)<1e-6) return 'Airborne';
  return s.vel.y>0 ? 'Taking off' : 'Landing';
}
export const cityGun = (s: Pick<ShipState,'fleetId'>) => s.fleetId === 'van-grid';
export const flightsClear = (t: number) => LIFTS.filter(at => t + 1e-8 >= at).length;

// A few short routes across both the waterfront and the downtown blocks.
// x and z refer to the body centre. Only the first two machines wade along the inlet.
export const capitalApproach=[-1.25,1.17] as const;
export const approaches = [
  [-.32, 1.67], [.43, 1.73], [1.54, 1.74], [-2.1, 1.78],
  [.99, 2.30], [-.96, 2.52], [2.2, 2.06], [-1.52, 2.87],
];

/** City kilometres. The command anchor and the individual opening
 * stations share a +Z heading so returning to formation preserves lanes. */
export const reliefAnchor=(faction:'unsc'|'covenant')=>v3(faction==='unsc'?-1.8:1.8,1.65,-1.46);
export const reliefFleet=(id:string)=>id==='van-unsc'||id==='van-covenant';

function placeRelief(ships:ShipState[]) {
  // Place after Vancouver's patrols and walkers have taken their final
  // openings. Reserve the visible span of the wings as well as their hull.
  const radius=(s:ShipState)=>s.role==='fighter'?Math.max(s.radiusKm,s.lengthKm*1.45):s.radiusKm;
  const grid=new SlotClearance(1.1,0);
  for(const s of ships)if(!reliefFleet(s.fleetId))grid.reserve(s.pos,radius(s));
  const wings={unsc:{fighter:0,light:0,heavy:0},covenant:{fighter:0,light:0,heavy:0}};
  for(const s of ships){
    if(!reliefFleet(s.fleetId))continue;
    const faction=s.fleetId==='van-unsc'?'unsc':'covenant';
    const side=faction==='unsc'?-1:1;
    const wing=wings[faction];
    let p:Vec3;
    if(s.role==='fighter'){
      // Four flights of three. The leader crosses the shoreline first.
      const i=wing.fighter++,row=Math.floor(i/3),lane=i%3;
      p=v3(side*(.41+.4*row+(lane===1?-.16:lane===2?.16:0)),.89+.12*row+.03*lane,
        -.33-.39*row-(lane?.21:0));
    }else if(s.role==='cruiser'){
      p=v3(side*1.98,3.38,-1.87);
    }else if(s.classId==='unsc_charon'||s.classId==='covenant_sdv'){
      const i=wing.heavy++;
      p=v3(side*(1.43+1.26*i),1.86+.14*i,-1.54-.1*i);
    }else{
      const i=wing.light++;
      p=v3(side*(1.55+.69*i),1.22+.12*i,-.61-.14*i);
    }
    p.y=Math.max(p.y,flightFloor(s));
    s.pos=grid.place(p,radius(s));
    s.prevPos={...s.pos};
    s.slot=sub(s.pos,reliefAnchor(faction));
    s.openingSlot=undefined;
  }
}

export function placeVancouver(ships: ShipState[], plan?:GroundPlan) {
  const towers=plan?.units.filter(u=>u.kind==='tower');
  let walkers = 0, air = 0, capitals = 0, scouts = 0, posts = 0;
  const mixed = ships.some(s => s.fleetId==='van-sky') && ships.some(s => s.fleetId==='van-ground');
  for (const s of ships) {
    const capital = s.role === 'reaper_capital';
    if (cityGun(s)) {
      const post=towers?.[posts];
      const site=CITY_SITES[posts++];
      s.pos = v3(post?.x ?? site.x, CITY_PIVOT, post?.z ?? site.z);
      s.heading = post ? normalize(v3(Math.sin(post.yaw),.36,Math.cos(post.yaw))) : v3(-Math.sign(site.x)*.48, .36, .8);
      if (!post) s.name = site.name;
    } else if (grounded(s)) {
      const [x,z] = capital ? capitalApproach : approaches[walkers++];
      s.pos = v3(x, s.lengthKm*.44, z);
      s.maxSpeed = capital ? .018 : .024;
      // In the combined assault two machines clear the inlet under power
      // before settling into the shallows. Ground-only stays on foot.
      if (mixed && !capital) {
        if (walkers===5) s.surfaceRoute={lift:2.8,land:11.8,height:.48,speed:.146,bearing:-.94};
        if (walkers===2) s.surfaceRoute={lift:6.4,land:13.6,height:.36,speed:.09,bearing:-1.45};
      }
      s.heading = v3(0, 0, -1);
    } else {
      if (s.fleetId === 'van-guard' && s.classId === 'alliance_frigate' && scouts < 4) {
        const j = scouts++;
        s.pos = v3((j%2 ? 1 : -1)*(.86+.19*Math.floor(j/2)), .86+.17*j, -.6-.62*Math.floor(j/2));
      }
      if (s.fleetId === 'van-sky') {
        if (capital) s.pos = v3(capitals++ === 0 ? 1.05 : -2.35, 2.21, 4.05);
        else {
          const i = air++;
          s.pos = v3((i%2 ? 1 : -1)*(.52+(i%5)*.68), .91+(i%4)*.38, 2.35+(i%3)*.61);
        }
      }
      if (mixed && s.fleetId==='van-sky') {
        // The capital descends behind the bridge and braces before crossing
        // the waterfront. The lead escort clears the cables and lands first.
        if (capital) s.surfaceRoute={land:22,height:s.pos.y,speed:.091,bearing:.29};
        else if (air===1) s.surfaceRoute={land:9.6,height:s.pos.y,speed:.108,bearing:.035};
        if (s.surfaceRoute) s.heading=v3(Math.sin(s.surfaceRoute.bearing),0,-Math.cos(s.surfaceRoute.bearing));
      }
      s.pos.y = Math.max(s.pos.y, flightFloor(s));
      s.maxSpeed *= s.role === 'fighter' ? .42 : capital ? .09 : s.role === 'reaper_destroyer' ? .48 : .19;
      s.acceleration *= s.role === 'fighter' || s.role === 'reaper_destroyer' ? .46 : capital ? .075 : .22;
    }
    if (capital) {
      // A local encounter modifier. Leave the fleet catalogue, space battles and other timelines intact.
      s.hull = s.maxHull = Math.round(s.maxHull * 1.32);
      s.barriers = s.maxBarriers = Math.round(s.maxBarriers * 1.25);
    }
    s.prevPos = {...s.pos};
    s.prevHeading = {...s.heading};
  }
  if (ships.some(s=>reliefFleet(s.fleetId))) placeRelief(ships);
}

export function flightFloor(s: ShipState): number {
  return cityGun(s) ? CITY_PIVOT : .66 + s.lengthKm*.56;
}

export function overCity(s: ShipState) {
  const floor = flightFloor(s);
  if (s.pos.y < floor) {
    s.pos.y = floor;
    s.vel.y = Math.max(0,s.vel.y);
  }
}

function ease(t:number) {
  t=Math.max(0,Math.min(1,t));
  return t*t*(3-2*t);
}

// Integrate a local heading so even a damaged machine stays on its path through the district.
export function march(s: ShipState, dt: number, time: number) {
  const capital = s.role === 'reaper_capital';
  const route = s.surfaceRoute;
  const drive = .4 + .6*s.subsystems.engines;
  let speed = s.fleetId==='van-ground' ? s.maxSpeed : capital ? .018 : .024;
  let angle = capital ? 0 : .49 * Math.sin(5*s.pos.z + (s.pos.x < 0 ? .4 : 2.3));
  let y = s.lengthKm*.44;
  if (route && time+1e-8<route.land && time>(route.lift??0)) {
    const t = (time-(route.lift??0))/(route.land-(route.lift??0));
    const arrival = route.lift===undefined;
    const surge = (arrival ? 1 : ease(t/.47)) * (1-ease((t-.56)/.44));
    // Initial arrivals advance at altitude before extending the legs.
    // Local sorties lift clear before committing to forward speed.
    const height = arrival ? 1-ease((t-.14)/.86) :
      ease(t/.38) * (1-ease((t-.58)/.42));
    y += (route.height-y)*height;
    speed += (route.speed-speed)*surge;
    angle += (route.bearing-angle)*surge;
  }
  speed *= drive;
  s.heading = v3(Math.sin(angle), 0, -Math.cos(angle));
  s.vel = v3(speed*s.heading.x, (y-s.pos.y)/dt, speed*s.heading.z);
  s.pos = v3(s.pos.x+s.vel.x*dt, y, s.pos.z+s.vel.z*dt);
  s.travel = false;
}

export function surfaceBeat(ships: readonly ShipState[], tick: number, time: number, dt: number, emit: (e: BattleEvent)=>void) {
  const hz = Math.round(1/dt);
  if (tick % hz === 0 && LIFTS.includes(tick/hz)) emit({type:'objective_completed', side:'A', t:time,
    text:'Vancouver flight '+flightsClear(time)+' of 3 clear of the harbour.'});
  if (tick % (4*hz) !== 2*hz) return;
  const machines = ships.filter(s => s.side === 'B' && s.alive && !s.escaped);
  if (!machines.length) return;
  const beat = Math.floor(tick/(4*hz));
  const s = beat%2 === 0 ? machines.find(s=>s.role==='reaper_capital') ?? machines[0] : machines[(beat*5+1)%machines.length];
  const edge = beat%2 ? 1 : -1;
  const pos: Vec3 = v3(edge*(1.22+.21*(beat%5)), 0, Math.min(1.5, s.pos.z-.78)-(beat%5)*.44);
  emit({type:'surface_impact', shipId:s.id, t:time, pos, strength:s.role==='reaper_capital' ? 1 : .48});
}
