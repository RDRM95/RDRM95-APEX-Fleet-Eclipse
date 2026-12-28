import { v3 } from '@/core/vec3';
import type { FleetSpec } from './types';

/** Squad locations in city kilometres. Each four-person team occupies
 * one road verge, with one launcher and one shared field generator. */
export const SQUAD_POST = {lengthKm:.014,pivotKm:.00125};
export const DISTRICTS = {
  west:{name:'West End', description:'Cover the western boulevard and the walking capital’s approach.'},
  east:{name:'East bank', description:'Hold the east bank against destroyers approaching the city.'},
  harbour:{name:'Waterfront', description:'Split the teams between the two approaches to the terminal.'}
} as const;
export type District = keyof typeof DISTRICTS | 'off';
export function district(id?:string):District {
  return id && Object.hasOwn(DISTRICTS,id) ? id as keyof typeof DISTRICTS : 'off';
}

const line=(side:number)=>[
  {x:side*1.2295,z:.1065},{x:side*1.2455,z:.284},
  {x:side*1.0645,z:.447},{x:side*1.3945,z:.452},
  {x:side*1.5595,z:.615},{x:side*1.7245,z:.779}
];
const positions={
  west:line(-1),east:line(1),
  harbour:[-1,1].flatMap(side=>[
    {x:side*.8995,z:-.215},{x:side*.9155,z:.134},{x:side*.8995,z:.303}])
};
export function squadSites(id:District) {
  return positions[id==='off'?'harbour':id];
}

export function infantryFleet(id:Exclude<District,'off'>):FleetSpec {
  const sites=squadSites(id);
  const names=sites.map((_,i)=>DISTRICTS[id].name+' · Squad '+String(i+1).padStart(2,'0'));
  return {
    id:'van-infantry',name:DISTRICTS[id].name+' · Marines',faction:'alliance',side:'A',playerControlled:true,
    formation:'line_abreast',position:v3(),heading:v3(0,0,1),
    ships:[{classId:'alliance_defence_platform',count:names.length,names}],
    initialOrder:{order:'hold_formation',priority:'reaper_destroyers'},
  };
}
