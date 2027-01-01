import { groundBattle, haloPreset } from '../src/scenarios/groundBattle';
import { BattleSimulation, SIM_DT } from '../src/simulation/battle';
import { GROUND_EDGE } from '../src/simulation/groundPlan';
import { groundUnit } from '../src/simulation/homeGuard';
import type { ShipState } from '../src/simulation/types';
import { cityGun, grounded } from '../src/simulation/vancouver';

// Vancouver already uses city kilometres. Export physical lengths and positions,
// independent of display exaggeration, camera zoom and the space battle scale.
const metres = (km: number) => Math.round(km * 1e6) / 1000;
const fraction = (n: number) => Math.round(n * 1e6) / 1e6;

export function unit(s: ShipState) {
  const groundKind = cityGun(s) ? 'tower' : groundUnit(s) ?? null;
  return {
    id: s.id, name: s.name, classId: s.classId, faction: s.faction, team: s.side,
    fleetId: s.fleetId, role: s.role, lengthM: metres(s.lengthKm),
    groundKind, groundVariant: s.groundVariant ?? null,
    groundYaw: groundKind ? fraction(Math.atan2(s.heading.x, s.heading.z)) : null,
  };
}

const columns = ['x', 'y', 'z', 'hx', 'hy', 'hz', 'alive', 'hull', 'grounded'] as const;

export function sample(s: ShipState) {
  const { pos, heading } = s;
  const row = [
    metres(pos.x), metres(pos.y), metres(pos.z),
    fraction(heading.x), fraction(heading.y), fraction(heading.z),
    Number(s.alive), fraction(Math.max(0, Math.min(1, s.hull / s.maxHull))),
    Number(s.faction === 'reaper' && grounded(s)),
  ];
  if (!row.every(Number.isFinite)) throw new Error(`Non-finite replay sample for ${s.id}`);
  return row;
}

/** Offline capture only. No commands, models, effects or gameplay logic go into the clip. */
export function vancouverReplay(seed = 42) {
  if (!Number.isInteger(seed) || seed < 0 || seed > 0xffffffff) throw new Error('Invalid seed');
  const fps = 10, duration = 20;
  const stride = 1 / (fps * SIM_DT);
  if (!Number.isInteger(stride)) throw new Error('Replay sampling must align with simulation ticks');
  const config = groundBattle(haloPreset(seed));
  const sim = new BattleSimulation(config);
  // Keep dead tracks in place so engines can reuse one node per initial unit.
  const tracks = [...sim.ships];
  const units = tracks.map(unit);
  const frames: number[][][] = [tracks.map(sample)];
  for (let i = 1; i <= duration * fps; i++) {
    for (let step = 0; step < stride; step++) sim.step();
    if (sim.ships.length !== tracks.length) throw new Error('Joint Relief roster changed during capture');
    frames.push(tracks.map(sample));
  }
  const impacts = sim.events.flatMap(event => {
    if (event.type !== 'projectile_impact' || !event.trailOrigin) return [];
    const a=event.trailOrigin, b=event.pos;
    return [[fraction(event.t), metres(a.x), metres(a.y), metres(a.z),
      metres(b.x), metres(b.y), metres(b.z), Number(event.hullDamage > 0)]];
  });
  const x = metres(GROUND_EDGE.x), z = metres(GROUND_EDGE.z);
  return {
    format: 'apex.vancouver.replay', version: 1, scenario: 'vancouver', name: config.name,
    seed, fps, duration, ticksPerSecond: 1 / SIM_DT,
    axes: { handedness: 'right', up: '+Y', forward: '+Z', right: '+X', units: 'metres' },
    bounds: { minX: -x, maxX: x, minZ: -z, maxZ: z, shoreX: metres(GROUND_EDGE.shore) },
    layout: {
      impacts: 'seconds, trail origin xyz, impact xyz, hull contact flag. Includes only recorded trails',
      frames: 'frames[i][j] samples units[j] at i / fps seconds, including both endpoints',
      heading: 'hx, hy, hz form the forward unit vector. groundYaw is deployment yaw in radians from +Z toward +X',
      flags: 'alive is 1 for a living unit. grounded is 1 for a grounded Reaper. hull is a fraction from 0 to 1',
      bounds: 'Ground placement district only. Aircraft and approaching units can travel beyond it',
    },
    columns, units, frames, impacts,
  };
}
