import { normalize, scale, v3, type Vec3 } from '@/core/vec3';
import { SHIP_CLASSES } from '@/data/ships';
import { isFixedDefence } from '@/simulation/defence';
import { harvestAuxiliary } from '@/simulation/reaperDoctrine';
import type { BattleConfig, FleetSpec, ShipSpec, Side } from '@/simulation/types';

/**
 * Multiple approaches. Two fleets placed face to face fight across a plate,
 * whatever is painted behind them. Here each side comes in as several task
 * groups, each on a bearing and an elevation of its own, and closes along
 * that line: over the top, up from below, in on a beam.
 *
 * The bearings are set so that no group starts on top of an enemy: seen from
 * above, the two sides' groups alternate round the battle, and neighbours
 * differ in height as well.
 */
export const MULTI_AXIS = 'multi_axis';

/** Degrees: round from the side's own rear, and above the level of the battle. The first is the main body's,
 * and side B's comes from above: it is the one arriving. */
export const APPROACHES: readonly (readonly [azimuth: number, elevation: number])[] = [
  [0, -4], [-62, 40], [64, -30], [0, 62],
  // Beyond four groups a side, further out between the others.
  [-30, -26], [32, 20],
];
export const DESCENT = 22;
/** Nominal km. A group further out than this would only reach a battle already over. */
export const FARTHEST_WING_KM = 105;
/** Nominal km. A wing arriving mid-battle leaves FTL this far out: clear of the fighting, close enough to matter. */
export const WING_ARRIVAL_KM = 75;
/** What each detached wing takes of every class in the main body. Single ships stay with the flag. */
export const WING_SHARE = 0.25;
/** A wing smaller than this is a patrol, not an approach. */
export const LEAST_WING = 3;

const mobile = (classId: string): boolean => !!SHIP_CLASSES[classId] && !isFixedDefence(classId);
const isConvoy = (f: FleetSpec): boolean => f.ships.some(s => s.count > 0 && harvestAuxiliary({ classId: s.classId }));
const fixedOnly = (f: FleetSpec): boolean => f.ships.every(s => s.count <= 0 || !mobile(s.classId));

/** A battle whose plan is only "destroy the enemy". Convoys, holds and scripted orders keep the places they were given. */
export function canApproach(config: BattleConfig): boolean {
  return !config.fleets.some(f => isConvoy(f) || (!fixedOnly(f) && !!f.initialOrder?.order && f.initialOrder.order !== 'attack'));
}

/** Take a wing out of a fleet. Undefined when it is too small to divide. */
function detach(f: FleetSpec, wings: number): { main: FleetSpec; wings: ShipSpec[][] } | undefined {
  const parts: ShipSpec[][] = Array.from({ length: wings }, () => []);
  const kept: ShipSpec[] = [];
  let least = 0;
  for (const s of f.ships) {
    const cls = SHIP_CLASSES[s.classId];
    let each = mobile(s.classId) && cls.role !== 'carrier' ? Math.floor(s.count * WING_SHARE) : 0;
    // Fighters go in flights of four.
    if (cls?.role === 'fighter') each -= each % 4;
    else least += each;
    let used = s.count - each * wings;
    kept.push({ ...s, count: used, ...(s.names ? { names: s.names.slice(0, used) } : {}) });
    if (each) for (const part of parts) {
      part.push({ ...s, count: each, ...(s.names ? { names: s.names.slice(used, used + each) } : {}) });
      used += each;
    }
  }
  return least >= LEAST_WING ? { main: { ...f, ships: kept }, wings: parts } : undefined;
}

export function stageApproaches(config: BattleConfig): BattleConfig {
  const first = (side: Side) => config.fleets.find(f => f.side === side && !fixedOnly(f));
  const a = first('A'), b = first('B');
  if (!a || !b) return config;
  const middle = scale(v3(a.position.x + b.position.x, a.position.y + b.position.y, a.position.z + b.position.z), .5);
  const dx = a.position.x - b.position.x, dz = a.position.z - b.position.z, gap = Math.hypot(dx, dz);
  if (!(gap > 0)) return config;
  // Which way round it goes, and a few degrees either way, are the seed's.
  const roll = (n: number): number => { const v = Math.sin((config.seed + 1) * 12.9898 + n * 78.233) * 43758.5453; return v - Math.floor(v); };
  const hand = roll(0) < .5 ? -1 : 1;
  const place = (f: FleetSpec, side: Side, i: number): FleetSpec => {
    const [azimuth, elevation] = APPROACHES[i < APPROACHES.length ? i : 1 + (i - 1) % (APPROACHES.length - 1)];
    const lap = Math.floor((i - 1) / (APPROACHES.length - 1));
    const at = (n: number, spread: number) => (roll(n + i * 2 + (side === 'A' ? 1 : 40)) - .5) * 2 * spread;
    const turn = (i === 0 ? 0 : azimuth * hand + at(3, 5)) * Math.PI / 180, rise = (i === 0 && side === 'B' ? DESCENT : elevation + at(4, 3)) * Math.PI / 180;
    const sign = side === 'A' ? 1 : -1, ux = sign * dx / gap, uz = sign * dz / gap;
    const flat = Math.cos(rise), c = Math.cos(turn), s = Math.sin(turn);
    const out: Vec3 = v3((ux * c + uz * s) * flat, Math.sin(rise), (uz * c - ux * s) * flat);
    const late = (f.arrivalTime ?? 0) > 0;
    const far = i === 0 ? gap / 2 : Math.min(late ? WING_ARRIVAL_KM : FARTHEST_WING_KM, gap / 2 * (i > 3 ? 1.8 : 1.6)) + Math.max(0, lap) * 25;
    const offset = scale(out, far);
    return { ...f, approach: true, position: v3(middle.x + offset.x, middle.y + offset.y, middle.z + offset.z), heading: normalize(scale(out, -1)) };
  };

  const fleets = [...config.fleets], wings: FleetSpec[] = [];
  for (const side of ['A', 'B'] as const) {
    const lead = first(side)!;
    let next = 1;
    const others = fleets.filter(f => f.side === side && f !== lead && !fixedOnly(f));
    // A side with fewer than three groups on the field at the start divides its main body to make them.
    const present = 1 + others.filter(f => !((f.arrivalTime ?? 0) > 0)).length;
    const names = ['High wing', 'Low wing'];
    for (let want = 3 - present; want > 0; want--) {
      const divided = detach(lead, want);
      if (!divided) continue;
      fleets[fleets.indexOf(lead)] = divided.main;
      divided.wings.forEach((ships, i) => wings.push(place({ ...lead, id: `${lead.id}-wing${i + 1}`, name: `${lead.name} · ${names[i]}`, ships }, side, next++)));
      break;
    }
    // A fleet with fixed defences in it is where they are.
    const main = fleets.find(f => f.id === lead.id)!;
    if (!main.ships.some(s => s.count > 0 && !mobile(s.classId))) fleets[fleets.indexOf(main)] = place(main, side, 0);
    for (const f of others) if (!f.ships.some(s => s.count > 0 && !mobile(s.classId))) fleets[fleets.indexOf(f)] = place(f, side, next++);
  }
  return { ...config, fleets: [...fleets, ...wings] };
}
