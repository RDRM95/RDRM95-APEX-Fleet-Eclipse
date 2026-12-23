import type { FactionId } from '@/data/types';
import type { ShipState } from './types';
import type { Vec3 } from '@/core/vec3';

// Distances are fractions of the ship's own engagement range. A profile
// describes where the ship wants to go, never a displacement or dodge roll.
type Course = readonly [brief: string, width: number, climb: number, press: number, reserve: number];
const courses: Record<FactionId, Course> = {
  alliance: ['Stagger the capital line. Keep the frigate screen moving.', .095, .4, .018, .25],
  turian: ['Advance by files. The next file covers each push.', .072, .28, .054, .12],
  asari: ['Pass above and below the line. Turn away as barriers run low.', .146, 1.7, .012, .48],
  salarian: ['Make oblique runs and recover range on the return leg.', .172, .76, .052, .57],
  quarian: ['Keep escorts near the liveships and cover the convoy.', .066, .42, .01, .45],
  geth: ['Shift the firing line together to keep adjacent lanes clear.', .085, .2, .014, .32],
  cerberus: ['Drive a wedge into the flank and press through broken barriers.', .129, .61, .064, .13],
  reaper: ['Close from separate bearings. Destroyers cut across the screen.', .119, .95, .06, 0],
  unsc: ['Stay bow-on. Step the line forward between salvos.', .055, .22, .035, .16],
  covenant: ['Roll shielded wings across the target at different heights.', .12, 1.1, .04, .42],
  imperium: ['Hold a long lateral course to keep the broadside in action.', .18, .08, .01, .08],
  chaos: ['Rake the enemy line with diagonal crossing passes.', .195, .62, .034, .2],
  skynet: ['Split high and low to cut off isolated ships.', .124, 1.28, .047, 0],
  galactic_empire: ['Push forward under overlapping arcs of heavy fire.', .058, .21, .052, .14],
  super_earth: ['Approach in short oblique rushes and spread on the return.', .153, .73, .061, .08],
  starfleet: ['Sweep across the threat and open the range to recover shields.', .164, .53, .012, .61],
  sangheili: ['Sweep the flank and close hard when enemy shields fail.', .14, .82, .059, .21],
  prothean: ['Drive down on the enemy in steeply staggered waves.', .095, 1.53, .045, .16],
  past_cycle: ['Use a shallow broken line and fall back under pressure.', .079, .53, .025, .34],
  player_civ: ['Spread the line across two heights and shield the reserves.', .108, .78, .022, .33],
  axiom_guard: ['Cross the enemy axis to interpose a heavy escort.', .079, .62, .018, .1],
  exile_hegemony: ['Advance in depth while the arks stay close to the line.', .068, .88, .032, .38],
  terminus_compact: ['Raid from the flanks and break away early to regroup.', .19, .34, .03, .5],
};
export const fleetTactic = (faction: FactionId) => courses[faction][0];

/** Per station rather than per frame. Only the Geth issue a fleet-wide
 * change of leg. Other hulls turn after physically crossing a shoulder. */
export interface Traversal {
  side: number;
  slope: number;
  reach: number;
  lastFlip: number;
  started: number;
}
export function newTraversal(ship: ShipState, now: number): Traversal {
  let h = 5381;
  for (let i=0; i<ship.id.length; i++) h = Math.imul(h ^ ship.id.charCodeAt(i), 0x5bd1e995);
  const side = ship.faction === 'turian' ? Math.sign(ship.slot.x) || 1 : (h & 1) ? 1 : -1;
  const u = (h >>> 8 & 255) / 255;
  return { side, slope: (h & 2 ? 1 : -1) * (.68 + .64*u), reach: .80 + .4*((h >>> 16 & 255) / 255),
    lastFlip: now, started: now };
}

/** Move the aiming station across a bounded front, leaving heading,
 * clearance and acceleration to the normal motion controller. Mutates
 * only the caller's newly computed station, never a ship or target pose. */
export function combatCourse(ship: ShipState, target: ShipState, goal: Vec3, leg: Traversal,
                             now: number, range: number, dist: number, open: number): void {
  const dx = ship.pos.x-target.pos.x, dy = ship.pos.y-target.pos.y, dz = ship.pos.z-target.pos.z;
  const planar = Math.sqrt(dx*dx + dz*dz);
  if (dist < 1e-5 || planar < 1e-5 || ship.maxSpeed <= 0 || range <= 0) return;
  // Against a screen, ease out the station pull on the close pass.
  // Against larger hulls keep the assigned flanking station, so several
  // destroyers stay on separate bearings when their line wheels.
  if (ship.role === 'reaper_destroyer' && dist < .5 * range &&
      (target.role === 'fighter' || target.role === 'frigate' || target.role === 'cruiser')) {
    const weight = dist / (.5 * range);
    goal.x = ship.pos.x + (goal.x - ship.pos.x) * weight;
    goal.y = ship.pos.y + (goal.y - ship.pos.y) * weight;
    goal.z = ship.pos.z + (goal.z - ship.pos.z) * weight;
  }
  const profile = courses[ship.faction];
  const geth = ship.faction === 'geth';
  const capital = ship.role === 'dreadnought' || ship.role === 'carrier' || ship.role === 'reaper_capital';
  const reaper = ship.faction === 'reaper';
  const rise = profile[2] * (geth ? 1 : leg.slope);
  // Tangent to the actual line of sight, including nearly vertical shots.
  const inv = 1 / Math.sqrt(1 + rise*rise);
  const x = (-dz - rise*dx*dy/dist) * inv/planar;
  const y = rise * planar * inv/dist;
  const z = (dx - rise*dz*dy/dist) * inv/planar;
  const width = Math.min(range*profile[1], ship.maxSpeed*(capital ? 11 : 8))
    * (geth ? 1 : leg.reach) * (ship.role === 'carrier' ? .48 : capital ? .73 : 1);
  const turn = Math.min(.28*width, ship.maxSpeed*ship.maxSpeed / Math.max(.001, 5*ship.acceleration));
  const offset = (ship.pos.x-goal.x)*x + (ship.pos.y-goal.y)*y + (ship.pos.z-goal.z)*z;
  if (geth) {
    // A single oblique shift frees the same side of every Geth firing lane.
    leg.side = (Math.floor((now-open)/16) & 1) ? -1 : 1;
  } else if (leg.side*offset > .76 * width - turn && now-leg.lastFlip > (capital ? 7 : 3)) {
    leg.side = -leg.side;
    leg.lastFlip = now;
  }
  // A spent screen yields to the next line. Aggressive ships press the
  // exposed side of a damaged opponent. Never change maximum gun range.
  const cover = ship.maxBarriers ? ship.barriers/ship.maxBarriers : ship.hull/ship.maxHull;
  const exposed = !target.barriers || target.barriers < .2*target.maxBarriers;
  const reset = profile[4] > 0 ? Math.max(0,1-cover/profile[4]) : 0;
  let drive = exposed ? 1 : .5;
  if (ship.faction === 'salarian' || ship.faction === 'super_earth') drive = leg.side;
  if (ship.faction === 'turian' || ship.faction === 'unsc') drive = leg.side > 0 ? 1 : .1;
  if (ship.faction === 'quarian' && ship.role === 'carrier') drive = 0;
  const ramp = Math.max(0,Math.min(1,(now-leg.started)/4,(range-dist)/(.08*range)));
  const span = leg.side * width * ramp;
  const depth = ramp * Math.min(width, range*.085) * (reset - profile[3]*drive/profile[1]);
  goal.x += x*span + dx/dist*depth;
  goal.y += y*span + dy/dist*depth;
  goal.z += z*span + dz/dist*depth;
  if (reaper) {
    // Inside the preferred line the old controller asked for a reversal,
    // then braked to a stop. Continue through the lane instead. Cap inward
    // pressure at the hull clearance radius and never request a retreat.
    const inward = (dx*(ship.pos.x-goal.x)+dy*(ship.pos.y-goal.y)+dz*(ship.pos.z-goal.z))/dist;
    const floor = Math.min(.12 * width, Math.max(0,dist - Math.max(range*.45, 1.5*(ship.radiusKm + target.radiusKm))));
    if (inward < floor) {
      const correction = (floor-inward)/dist;
      goal.x -= dx*correction;
      goal.y -= dy*correction;
      goal.z -= dz*correction;
    }
  } else {
    const a=goal.x-target.pos.x, b=goal.y-target.pos.y, c=goal.z-target.pos.z;
    const lengthSq=a*a+b*b+c*c, edge=range*.945;
    if (lengthSq>edge*edge) {
      const factor=edge/Math.sqrt(lengthSq);
      goal.x = target.pos.x+a*factor;
      goal.y = target.pos.y+b*factor;
      goal.z = target.pos.z+c*factor;
    }
  }
}
