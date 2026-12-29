import type { GroundKind, GroundVariant } from '@/simulation/groundPlan';
import type { BattleConfig, ShipState } from '@/simulation/types';
import { groundUnit, type GroundUnit } from '@/simulation/homeGuard';
import { cityGun } from '@/simulation/vancouver';
import { isSurfaceGun } from '@/simulation/surface';

export type HaloPost='unscSquad'|'kestrel'|'veil';
export function groundIcon(kind:GroundKind,variant?:GroundVariant): GroundKind|HaloPost {
  if(variant==='unsc')return kind==='infantry'?'unscSquad':'kestrel';
  return variant==='covenant'?'veil':kind;
}
export type Post = HaloPost | GroundUnit | 'tower' | 'teraton' | 'station' | 'platform' | 'torpedo';
export type DotRole = Post | 'fleet' | 'hostile';
export const CONTACT: Record<DotRole, { name:string; tint:string }> = {
  unscSquad: { name:'UNSC Marines', tint:'#ffe194' },
  kestrel: { name:'UNSC Kestrel', tint:'#e1eca4' },
  veil: { name:'Covenant Veil', tint:'#e5a3ff' },
  infantry: { name:'Marine squad', tint:'#c9ff80' },
  tower: { name:'Aurora tower', tint:'#fff3cf' },
  teraton: { name:'Teraton gun', tint:'#fff3cf' },
  rover: { name:'Hover armour', tint:'#86f6a9' },
  bastion: { name:'Bastion', tint:'#41e4e2' },
  artillery: { name:'Field artillery', tint:'#ffbd60' },
  silo: { name:'ME-field silo', tint:'#b79aff' },
  hades: { name:'HADES', tint:'#ff91db' },
  station: { name:'Orbital station', tint:'#fff3cf' },
  platform: { name:'Gun platform', tint:'#41e4e2' },
  torpedo: { name:'Torpedo platform', tint:'#ffbd60' },
  fleet: { name:'Allies', tint:'#6ebaff' },
  hostile: { name:'Hostiles', tint:'#ff6558' },
};

export function solTheatre(config: Pick<BattleConfig,'worldState'|'environment'>) {
  const ws = config.worldState;
  if (ws?.surface_site === 'vancouver') return 'vancouver';
  if (ws?.orbitalLocation === 'luna_orbit' && config.environment === 'deep_space') return 'luna';
  if (ws?.defence_grid === 'orbital' && config.environment === 'earth_orbit') return 'orbit';
}
export function postKind(s: Pick<ShipState,'fleetId'|'classId'|'groundVariant'>): Post | undefined {
  if (cityGun(s)) return 'tower';
  if (isSurfaceGun(s.classId)) return 'teraton';
  const kind=groundUnit(s);
  if(kind)return groundIcon(kind,s.groundVariant);
}
export function orbitalPost(classId:string): Post | undefined {
  switch(classId) {
    case 'alliance_orbital_station': return 'station';
    case 'alliance_defence_platform': return 'platform';
    case 'alliance_torpedo_platform': return 'torpedo';
  }
}
export function contactRole(s: Pick<ShipState,'side'|'fleetId'|'classId'>, own:ShipState['side'], orbit:boolean):DotRole {
  if (s.side !== own) return 'hostile';
  return postKind(s) ?? (orbit ? orbitalPost(s.classId) : undefined) ?? 'fleet';
}
