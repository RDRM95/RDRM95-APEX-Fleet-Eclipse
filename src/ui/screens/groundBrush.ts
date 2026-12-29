import { price, planCost } from '@/scenarios/groundBattle';
import { groundRadius, siteError, type GroundVariant, type GroundPlan, type GroundPost, type GroundKind, type MapPoint } from '@/simulation/groundPlan';

export type Formation='Line'|'Arc'|'Ranks'|'Trace';
export interface Brush {kind:GroundKind;variant?:GroundVariant;yaw:number;spacing:number;formation:Formation;snap:boolean}
export interface Draft {accepted:GroundPost[];rejected:GroundPost[];reason?:string}
export function snapStreet(p:MapPoint):MapPoint {
  const round=(v:number)=>(Math.round(v/.165-.5)+.5)*.165;
  const x=round(p.x),z=round(p.z);
  return Math.abs(x-p.x)<Math.abs(z-p.z)?{x,z:p.z}:{x:p.x,z};
}
export const spacingMin=(kind:GroundKind,variant?:GroundVariant)=>Math.ceil(groundRadius(kind,variant)*2000)+2;
export function nextGroup(plan:GroundPlan){
  const used=new Set(plan.units.map(u=>u.group));
  let id=1;
  while(used.has(id))id++;
  return id;
}

/** Fixed arc length spacing keeps the painted count independent of
 * pointer speed, frame rate and map zoom. Distances are in km. */
function sample(points:MapPoint[],spacing:number) {
  const out=[points[0]];
  let remain=spacing;
  for(let i=1;i<points.length && out.length<128;i++) {
    const a=points[i-1],b=points[i],dx=b.x-a.x,dz=b.z-a.z;
    const d=Math.hypot(dx,dz);
    if(d<1e-8) continue;
    for(;remain<=d+1e-8 && out.length<128;remain+=spacing)
      out.push({x:a.x+dx*remain/d,z:a.z+dz*remain/d});
    remain-=d;
  }
  return out;
}
export function paint(plan:GroundPlan,brush:Brush,path:MapPoint[],single=false):Draft {
  const {kind,variant,yaw,formation,snap}=brush;
  const spacing=Math.max(spacingMin(kind,variant),brush.spacing)/1000;
  const start=path[0],end=path[path.length-1];
  const group=single?0:nextGroup(plan);
  const dx=end.x-start.x,dz=end.z-start.z;
  const dist=Math.hypot(dx,dz);
  const arc=formation==='Arc'&&!single;
  let points=formation==='Trace'?path:[start,end];
  if(arc) points=Array.from({length:33},(_,i)=>{
    const t=i/32, bend=t*(1-t)*.82;
    return {x:start.x+t*dx+bend*dz,z:start.z+t*dz-bend*dx};
  });
  const targets=single?[end]:sample(points,spacing);
  if(!single && formation==='Ranks' && dist>.001){
    for(const p of targets.slice())targets.push({x:p.x-dz*spacing/dist,z:p.z+dx*spacing/dist});
  }
  const accepted:GroundPost[]=[],rejected:GroundPost[]=[];
  const occupied=[...plan.units];
  let cost=planCost(occupied), reason:string|undefined;
  const fee=price(kind,variant);
  for(const p of targets){
    const {x,z}=snap?snapStreet(p):p;
    const u={kind,x,z,yaw,group,...(variant?{variant}:{})};
    const issue=siteError(u,occupied) ?? (plan.budget!==undefined && cost+fee>plan.budget?'Point limit reached':undefined);
    if(issue){rejected.push(u);reason=issue;continue;}
    occupied.push(u);accepted.push(u);cost+=fee;
  }
  if(accepted.length===1)accepted[0].group=0;
  return {accepted,rejected,reason};
}

/** A selection transform either moves the entire formation or leaves it
 * untouched. Drop invalid members only when painting new placements. */
export function moveGroup(plan:GroundPlan,selection:Set<number>,delta:MapPoint,angle=0,duplicate=false,mirror=false):Draft {
  const picked=plan.units.filter((_,i)=>selection.has(i));
  const rest=plan.units.filter((_,i)=>duplicate||!selection.has(i));
  const cx=picked.reduce((n,p)=>n+p.x,0)/picked.length,cz=picked.reduce((n,p)=>n+p.z,0)/picked.length;
  const group=nextGroup(plan),sin=Math.sin(angle),cos=Math.cos(angle);
  const moved=picked.map(p=>({...p,
    x:mirror?-p.x:cx+delta.x+cos*(p.x-cx)+sin*(p.z-cz),
    z:cz+delta.z+cos*(p.z-cz)-sin*(p.x-cx),
    group:duplicate?(picked.length>1?group:0):p.group,yaw:mirror?-p.yaw:p.yaw+angle}));
  let reason=duplicate && plan.budget!==undefined && planCost(rest)+planCost(moved)>plan.budget ? 'Point limit reached':undefined;
  for(const post of moved) {reason??=siteError(post,rest);rest.push(post);}
  return reason?{accepted:[],rejected:moved,reason}:{accepted:moved,rejected:[]};
}
