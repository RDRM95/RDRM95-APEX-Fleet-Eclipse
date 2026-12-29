import type { GroundUnit } from './homeGuard';

export type GroundVariant='unsc'|'covenant';
/** APEX field designs. Dimensions and clearances in Vancouver kilometres. */
export const HALO_ROVERS={
  unsc:{name:'UNSC Kestrel',lengthKm:.006,pivotKm:.00228,radius:.005,points:13},
  covenant:{name:'Covenant Veil',lengthKm:.008,pivotKm:.0024,radius:.006,points:17},
} as const;
export type GroundKind = GroundUnit | 'tower';
export interface MapPoint { x:number; z:number }
export interface GroundPost extends MapPoint {
  kind:GroundKind;
  variant?:GroundVariant;
  /** Radians clockwise from +Z, in uncompressed city kilometres. */
  yaw:number;
  group:number;
}
export interface GroundPlan {
  units:GroundPost[];
  /** No points ceiling unless the player enables one. */
  budget?:number;
  objective?:'hold'|'evacuation';
  holdSeconds?:number;
}

export const GROUND_KINDS = ['infantry','rover','bastion','artillery','silo','hades','tower'] as const;
export const GROUND_CAP=96;
export const GROUND_EDGE={x:2.7,z:1.95,shore:.77};
export const groundCap=(kind:GroundKind)=>kind==='infantry'?48:kind==='tower'?12:32;
const radius:Record<GroundKind,number>={infantry:.009,rover:.032,bastion:.05,artillery:.072,silo:.082,hades:.095,tower:.15};
export const groundRadius=(kind:GroundKind,variant?:GroundVariant)=>
  kind==='rover'&&variant ? HALO_ROVERS[variant].radius : radius[kind];

/** Bound free placement to the developed districts. Ordinary parcels
 * clear for field works, but the harbour landmarks stay intact. */
export function groundLand(x:number,z:number,r=0) {
  const a=Math.abs(x);
  if(!Number.isFinite(a+z) || a-r<GROUND_EDGE.shore || a+r>GROUND_EDGE.x || Math.abs(z)+r>GROUND_EDGE.z) return false;
  if(a-r<.85 && Math.abs(z-1.85)<.023+r) return false;
  if(x>0 && x-r<1.095 && z+r>.58 && z-r<1.42) return false;
  return (x-1.2)**2+(z-.7)**2>(.095+r)**2 && (a-1.5)**2+(z+.9)**2>(.19+r)**2 &&
    (a-2.1)**2+(z-.4)**2>(.14+r)**2;
}

export function siteError(site:GroundPost,others:readonly GroundPost[]):string|undefined {
  if(site.variant!==undefined && !(site.variant==='unsc'&&(site.kind==='rover'||site.kind==='infantry')) &&
    !(site.variant==='covenant'&&site.kind==='rover')) return 'Unknown ground unit variant';
  const r=groundRadius(site.kind,site.variant);
  if(!groundLand(site.x,site.z,r)) return 'Choose open land inside the boundary';
  if(others.some(p=>(site.x-p.x)**2+(site.z-p.z)**2 < (r+groundRadius(p.kind,p.variant))**2-1e-10)) return 'Footprints overlap';
  if (others.length>=GROUND_CAP) return 'All '+GROUND_CAP+' ground slots are in use';
  if (others.filter(p=>p.kind===site.kind).length>=groundCap(site.kind)) return 'Limit of '+groundCap(site.kind)+' for this unit';
}
