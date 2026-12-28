import { getShipClass } from '@/data/ships';
import { buildScenario } from './index';
import type { BattleConfig } from '@/simulation/types';
import { groundUnit, groundPoints, GUARD_LABEL, GUARD_SITES, type Garrison } from '@/simulation/homeGuard';
import { CITY_SITES } from '@/simulation/vancouver';
import { squadSites, type District } from '@/simulation/sectorDefence';
import { GROUND_CAP, GROUND_KINDS, siteError, type GroundPlan, type GroundPost, type GroundKind } from '@/simulation/groundPlan';

export const unitName=(kind:GroundKind)=>kind==='tower'?'Aurora tower':GUARD_LABEL[kind];
export const price=(kind:GroundKind)=>{
  const points=getShipClass('alliance_defence_platform').pointValue;
  return kind==='tower'?points:groundPoints(kind,points);
};
export const planCost=(units:readonly GroundPost[])=>units.reduce((n,u)=>n+price(u.kind),0);

export const AIRCRAFT=[
  ['alliance_dreadnought','Dreadnoughts',12],['alliance_cruiser','Cruisers',24],
  ['alliance_frigate','Frigates',36],['alliance_fighter','Fighters',96],
  ['reaper_capital','Walking capital',1],['reaper_destroyer','Walkers',8],
  ['reaper_capital','Airborne capitals',2],['reaper_destroyer','Air destroyers',12],
] as const;
export const defaultForces=[5,8,9,10,1,6,1,5];
export interface GroundSetup {
  version:1;
  name:string;
  seed:number;
  plan:GroundPlan;
  forces:number[];
}

export function groundPreset(seed:number,district:District='west',garrison:Garrison='apex'):GroundSetup {
  const units:GroundPost[]=[];
  for(const kind of GROUND_KINDS) {
    if(kind==='infantry' && district==='off') continue;
    if(kind!=='tower' && kind!=='infantry' && garrison==='off') continue;
    if((kind==='silo'||kind==='hades') && garrison!=='apex') continue;
    const sites=kind==='tower'?CITY_SITES:kind==='infantry'?squadSites(district):GUARD_SITES[kind];
    for (const {x,z} of sites) units.push({x,z,kind,group:0,yaw:-Math.sign(x)*(kind==='tower'?.54:.29)});
  }
  return {version:1,name:'Vancouver defence',seed,plan:{units,objective:'hold'},forces:[...defaultForces]};
}

export function launchIssue({forces,plan}:GroundSetup):string|undefined {
  if(!forces.slice(0,3).some(Boolean)) {
    if(plan.objective!=='hold') return 'Add a mobile escort to protect the evacuation';
    if(!plan.units.length) return 'Deploy a ground force or a mobile escort';
  }
  if(!forces.slice(4).some(Boolean)) return 'Add at least one Reaper';
  const cost=planCost(plan.units);
  if(plan.budget!==undefined && cost>plan.budget) return 'Ground force is '+(cost-plan.budget)+' points over budget';
}

/** Whitelist fields across both storage and file imports. Only the
 * deployment is saved. A loaded file can never replace the ruleset. */
export function readGroundSetup(value:unknown):GroundSetup {
  const data=value as GroundSetup;
  const fail=()=>{throw new Error('Invalid Vancouver layout')};
  if(!data || data.version!==1 || typeof data.name!=='string' || !Number.isSafeInteger(data.seed) ||
    data.seed<0 || data.seed>0xffffffff || !Array.isArray(data.forces) || data.forces.length!==AIRCRAFT.length ||
    data.forces.some((n,i)=>!Number.isInteger(n)||n<0||n>AIRCRAFT[i][2]) ||
    !Array.isArray(data.plan?.units) || data.plan.units.length>GROUND_CAP) fail();
  const {budget,objective,holdSeconds}=data.plan;
  if(holdSeconds!==undefined && (!Number.isInteger(holdSeconds)||holdSeconds<90||holdSeconds>600))fail();
  if(objective!==undefined && objective!=='hold' && objective!=='evacuation') fail();
  if(budget!==undefined && (!Number.isInteger(budget)||budget<1||budget>99999)) fail();
  const units:GroundPost[]=[];
  for(const u of data.plan.units) {
    if(!u || !GROUND_KINDS.includes(u.kind) || !Number.isFinite(u.x) || !Number.isFinite(u.z) ||
      !Number.isFinite(u.yaw) || !Number.isSafeInteger(u.group) || u.group<0 || u.group>1e6 || siteError(u,units)) fail();
    units.push({x:u.x,z:u.z,kind:u.kind,yaw:u.yaw,group:u.group});
  }
  return {version:1,name:data.name.trim().slice(0,48)||'Vancouver defence',seed:data.seed,forces:[...data.forces],plan:{units,budget,objective,holdSeconds}};
}

const airFleet=(i:number)=>i<4?'van-guard':i<6?'van-ground':'van-sky';
export function groundBattle(input:GroundSetup):BattleConfig {
  const setup=readGroundSetup(input), issue=launchIssue(setup);
  if(issue) throw new Error(issue);
  // Use the real Vancouver templates for timelines, combat orders, tuning
  // and arrivals. Convert positions to per-kind spawn order exactly once.
  const config=buildScenario('vancouver','prime_apex',setup.seed,{garrison:'apex',district:'west'});
  config.groundPlan=setup.plan;
  config.name=setup.name;
  if(setup.plan.objective==='hold') {
    config.maxDuration=setup.plan.holdSeconds??90;
    config.objective='Hold the terminal for '+config.maxDuration+' seconds. Keep at least one ground unit or mobile escort alive.';
  }
  config.worldState={...config.worldState,district:'custom',garrison:'custom',
    assault:!setup.forces.slice(4,6).some(Boolean)?'air':!setup.forces.slice(6).some(Boolean)?'ground':'mixed'};
  for (const fleet of config.fleets) {
    const kind=fleet.id==='van-grid'?'tower':groundUnit({fleetId:fleet.id});
    if(kind){
      const posts=setup.plan.units.filter(p=>p.kind===kind);
      const names=posts.map((_,i)=>unitName(kind)+' '+String(i+1).padStart(2,'0'));
      fleet.ships=posts.length?[{classId:'alliance_defence_platform',count:posts.length,names}]:[];
    } else {
      for(const ship of fleet.ships) {
        const i=AIRCRAFT.findIndex(([id],j)=>id===ship.classId && airFleet(j)===fleet.id);
        ship.count=setup.forces[i]??0;
      }
      fleet.ships=fleet.ships.filter(s=>s.count);
    }
  }
  config.fleets=config.fleets.filter(f=>f.ships.length);
  return config;
}

export function editGroundBattle(config:BattleConfig):GroundSetup {
  const forces=AIRCRAFT.map(([id],i)=>config.fleets.find(f=>f.id===airFleet(i))?.ships.find(s=>s.classId===id)?.count??0);
  return readGroundSetup({version:1,name:config.name,seed:config.seed,plan:config.groundPlan,forces});
}
