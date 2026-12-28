import { describe,it,expect } from 'vitest';
import { PerspectiveCamera } from 'three';
import { solManifest, solConfig } from '@/ui/screens/solDefence';
import { CONTACT, contactRole, solTheatre } from '@/ui/sol';
import { ContactDots, DOT_LIMIT } from '@/ui/contactDots';
import { ShipKillScoreboard } from '@/simulation/killScoreboard';
import { TacticalOverlay } from '@/ui/overlay';
import type { BattleView } from '@/rendering/battleView';
import type { ShipState, BattleEvent } from '@/simulation/types';
import { resolveOverlayDetail } from '@/ui/fleetLabels';

const noop=()=>{};
const fixture=(n=4)=>{
  const camera=new PerspectiveCamera(53,16/9,.1,30000);
  camera.position.z=100;
  camera.updateMatrixWorld();
  const ships=Array.from({length:n},(_,i)=>({
    id:String(i),classId:'alliance_frigate',fleetId:'fleet',side:i%2?'B':'A',alive:true,escaped:false,
    hull:45,maxHull:100,role:'frigate',name:'Test '+i,pos:{x:(i%61-30)*.24,y:(Math.floor(i/61)%32-16)*.25,z:0},
  } as ShipState));
  const labels:string[]=[];
  const ctx={save:noop,restore:noop,beginPath:noop,arc:noop,closePath:noop,setLineDash:noop,lineTo:noop,
    moveTo:noop,fill:noop,fillRect:noop,stroke:noop,fillText:(s:string)=>labels.push(s),measureText:()=>({width:90})} as unknown as CanvasRenderingContext2D;
  const rig={mode:'tactical',camera};
  const view={rig,alpha:1,selectedIds:new Set<string>(),sim:{ships,config:solConfig('vancouver',42,'apex'),
    getShip:(id:string)=>ships[Number(id)]}} as unknown as BattleView;
  return {view,ships,labels,ctx};
};

describe('Sol defence command',()=>{
  it('matches the launch manifest across the three theatres',()=>{
    const v=solConfig('vancouver',42,'apex'), moon=solConfig('luna',42,'guard'), space=solConfig('orbit',42,'apex');
    expect([v,moon,space].map(solTheatre)).toEqual(['vancouver','luna','orbit']);
    expect(Object.fromEntries(solManifest(v).posts)).toEqual({tower:4,rover:6,bastion:4,artillery:2,silo:2,hades:2});
    expect(Object.fromEntries(solManifest(moon).posts)).toEqual({teraton:4,rover:6,bastion:4,artillery:2});
    expect(Object.fromEntries(solManifest(space).posts)).toEqual({station:4,platform:32,torpedo:22});
    expect(solManifest(space).later).toEqual(29);
    expect(solManifest(solConfig('vancouver',42,'off')).posts.size).toEqual(1);
    expect(solManifest(solConfig('luna',42,'apex')).posts.size).toEqual(6);
  });
  it('keeps five AU unit colours distinct and hostile contacts hostile',()=>{
    const {ships}=fixture(5);
    const roles=['silo','hades','rover','bastion','artillery'];
    const colours=ships.map((s,i)=>{
      s.fleetId='sol-'+roles[i];s.side='A';
      expect(contactRole(s,'B',false)).toEqual('hostile');
      const role=contactRole(s,'A',false);
      expect(role).toEqual(roles[i]);
      return CONTACT[role].tint;
    });
    expect(new Set(colours).size).toEqual(5);
  });
  it('keeps automatic large fleet labels elsewhere and respects manual preferences',()=>{
    const {view}=fixture();
    const overlay=new TacticalOverlay({getContext:()=>({})} as unknown as HTMLCanvasElement);
    expect(overlay.useDots(view)).toBe(true);
    const units=view.sim.ships;
    view.sim.ships=Array(901).fill(units[0]);
    expect(overlay.useDots(view)).toBe(false);
    view.sim.ships=units;
    overlay.detail='fleets';
    expect(overlay.useDots(view)).toBe(false);
    view.sim.config.worldState={};
    overlay.detail='auto';
    expect(overlay.useDots(view)).toBe(false);
    overlay.detail='dots';
    expect(overlay.useDots(view)).toBe(true);
    expect(resolveOverlayDetail('dots','ships',12351)).toBe('fleets');
  });
  it('keeps the canvas budget and honours late hover on a crowded 12,351 unit plot',()=>{
    const {ctx,view,labels}=fixture(12351);
    const dots=new ContactDots();
    expect(dots.draw(ctx,view,1600,900,'12350')).toBe(1);
    expect(dots.live).toEqual(12351);
    expect(dots.count).toBeLessThanOrEqual(DOT_LIMIT);
    expect(dots.count).toBeGreaterThan(500);
    expect(labels).toEqual(['TEST 12350  45%']);
  });
  it('splits co-located sides, drops wrecks, selects the ring and clears stale picks',()=>{
    const {ctx,view,ships}=fixture(4);
    for(const ship of ships)ship.pos={x:0,y:0,z:0};
    ships[2].fleetId='sol-silo';ships[3].escaped=true;
    const dots=new ContactDots();
    dots.draw(ctx,view,1400,784);
    expect(dots.count).toBe(2);
    expect(dots.pick(702,392)).toBe(ships[2]);
    expect(dots.pick(712,392)).toBe(ships[1]);
    ships[2].alive=false;
    expect(dots.pick(702,392)).not.toBe(ships[2]);
    dots.clear();
    expect(dots.pick(702,392)).toBeUndefined();
  });
  it('keeps the live scoreboard from aggregating emplacements as orbital platforms',()=>{
    const board=new ShipKillScoreboard();
    const events:BattleEvent[]=(['aurora','silo','rover','silo'] as const).map((installation,i)=>({
      type:'ship_destroyed',side:'A',name:'test',classId:'alliance_defence_platform',faction:'alliance',role:'cruiser',
      installation,shipId:'unit'+i,pos:{x:0,y:0,z:0},t:i,
    }));
    board.sync(events);
    expect(Object.fromEntries(board.rows('A').map(r=>[r.className,r.destroyed]))).toEqual({'Aurora tower':1,'ME-field silo':2,'Hover armour':1});
  });
});
