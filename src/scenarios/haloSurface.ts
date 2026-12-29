import { scale, v3 } from '@/core/vec3';
import { getShipClass } from '@/data/ships';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import type { BattleConfig } from '@/simulation/types';
import { reliefAnchor, reliefFleet } from '@/simulation/vancouver';

/** Keep the existing APEX crossover scale. One heavy cruiser heads each
 * wing. An Infinity or CAS would span almost the whole 5.4 km district. */
export const HALO_SUPPORT = [
  {id:'unsc_longsword', name:'Longsword', faction:'unsc', max:12},
  {id:'unsc_paris', name:'Paris frigate', faction:'unsc', max:3},
  {id:'unsc_charon', name:'Charon frigate', faction:'unsc', max:2},
  {id:'unsc_marathon', name:'Marathon cruiser', faction:'unsc', max:1},
  {id:'covenant_seraph', name:'Seraph', faction:'covenant', max:12},
  {id:'covenant_crs', name:'CRS light cruiser', faction:'covenant', max:3},
  {id:'covenant_sdv', name:'SDV corvette', faction:'covenant', max:2},
  {id:'covenant_ccs', name:'CCS battlecruiser', faction:'covenant', max:1},
] as const;

export type HaloSupport=Partial<Record<string,number>>;

/** Keep empty optional air groups out of legacy layouts. Never let a file
 * supply a fleet, name, model, class outside the roster or combat values. */
export function readHaloSupport(data:unknown):HaloSupport|undefined {
  if(data===undefined)return;
  if(!data||typeof data!=='object'||Array.isArray(data))throw new Error('Invalid Halo support');
  const roster:HaloSupport={};
  for(const [id,n] of Object.entries(data)){
    const entry=HALO_SUPPORT.find(c=>c.id===id);
    if(!entry||!Number.isInteger(n)||n<0||n>entry.max)throw new Error('Invalid Halo support');
    if(n)roster[entry.id]=n;
  }
  return Object.keys(roster).length?roster:undefined;
}

export const hasHaloEscort=(halo?:HaloSupport):boolean=>HALO_SUPPORT.some(({id})=>
  (halo?.[id]??0)>0 && getShipClass(id).role!=='fighter');

export function addHaloSupport(config:BattleConfig,halo?:HaloSupport):void {
  const roster=readHaloSupport(halo);
  if(!roster)return;
  if(config.worldState?.surface_site!=='vancouver'||config.rules.strictLore||config.rules.category==='canon')
    throw new Error('Halo support requires an alternate Vancouver battle');
  config.alternateHistory=true;
  // Prime APEX leaves non-Mass Effect hulls on their own crossover stats.
  // One command per faction keeps both groups independently selectable.
  for(const faction of ['unsc','covenant'] as const){
    const ships=HALO_SUPPORT.filter(entry=>entry.faction===faction && roster[entry.id])
      .map(entry=>({classId:entry.id,count:roster[entry.id]!}));
    if(!ships.length)continue;
    config.fleets.push({
      id:'van-'+faction, name:faction==='unsc'?'UNSC · West End':'Covenant · East Bank',
      faction, side:'A', playerControlled:true, formation:'defensive_screen',
      position:scale(reliefAnchor(faction),1/BATTLESPACE_SCALE), heading:v3(0,0,1),
      ships, initialOrder:{order:'attack',priority:'reaper_capitals'},
    });
  }
}

export function editHaloSupport(config:BattleConfig):HaloSupport|undefined {
  const counts:HaloSupport={};
  for(const fleet of config.fleets){
    if(!reliefFleet(fleet.id))continue;
    for(const ship of fleet.ships)counts[ship.classId]=ship.count;
  }
  return readHaloSupport(counts);
}
