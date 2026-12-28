import { v3, type Vec3 } from '@/core/vec3';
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
export const grounded = (s: Pick<ShipState,'fleetId'>) => s.fleetId === 'van-ground';
export const cityGun = (s: Pick<ShipState,'fleetId'>) => s.fleetId === 'van-grid';
export const flightsClear = (t: number) => LIFTS.filter(at => t + 1e-8 >= at).length;

// A few short routes across both the waterfront and the downtown blocks.
// x and z refer to the body centre. Only the first two machines wade along the inlet.
const approaches = [
  [-.32, 1.67], [.43, 1.73], [1.54, 1.74], [-2.1, 1.78],
  [.99, 2.30], [-.96, 2.52], [2.2, 2.06], [-1.52, 2.87],
];

export function placeVancouver(ships: ShipState[]) {
  let walkers = 0, air = 0, capitals = 0, scouts = 0, posts = 0;
  for (const s of ships) {
    const capital = s.role === 'reaper_capital';
    if (cityGun(s)) {
      const site = CITY_SITES[posts++];
      s.pos = v3(site.x, CITY_PIVOT, site.z);
      s.heading = v3(-Math.sign(site.x)*.48, .36, .8);
      s.name = site.name;
    } else if (grounded(s)) {
      const [x,z] = capital ? [-1.25, 1.17] : approaches[walkers++];
      s.pos = v3(x, s.lengthKm*.44, z);
      s.maxSpeed = capital ? .018 : .024;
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

// Integrate a local heading so even a damaged machine stays on its path through the district.
export function march(s: ShipState, dt: number) {
  const speed = s.maxSpeed * (.4 + .6*s.subsystems.engines);
  const capital = s.role === 'reaper_capital';
  const angle = capital ? 0 : .49 * Math.sin(5*s.pos.z + (s.pos.x < 0 ? .4 : 2.3));
  s.heading = v3(Math.sin(angle), 0, -Math.cos(angle));
  s.vel = v3(speed*s.heading.x, 0, speed*s.heading.z);
  s.pos = v3(s.pos.x+s.vel.x*dt, s.lengthKm*.44, s.pos.z+s.vel.z*dt);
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
