import { describe,expect,it } from 'vitest';
import { groundBattle, editGroundBattle, groundPreset, haloPreset, readGroundSetup, planCost } from '@/scenarios/groundBattle';
import { BattleSimulation } from '@/simulation/battle';
import { HALO_ROVERS, type GroundPost } from '@/simulation/groundPlan';
import { summariseSide } from '@/simulation/results';
import { resolveQuickBattle } from '@/simulation/quickBattle';
import { ShipKillScoreboard } from '@/simulation/killScoreboard';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';
import { paint,moveGroup } from '@/ui/screens/groundBrush';
import { postKind } from '@/ui/sol';

describe('Joint relief ground operations',()=>{
  it('restores mixed ground and air groups from the original deployment after combat begins',()=>{
    const model=haloPreset(42);
    const cfg=groundBattle(JSON.parse(JSON.stringify(model)));
    const sim=new BattleSimulation(cfg);
    const mirror=new SimMirror(cfg);
    mirror.apply(structuredClone(new SnapshotEncoder(sim).encode()));
    const extras=mirror.ships.filter(s=>s.groundVariant);
    expect(extras).toHaveLength(11);
    expect(extras.map(postKind).sort()).toEqual(['kestrel','veil','unscSquad'].flatMap((key,i)=>Array(i===2?5:3).fill(key)).sort());
    for(const s of extras){
      expect(s.faction).toBe(s.groundVariant);
      if(postKind(s)==='unscSquad'){expect(s.squadStatus).toBe('cover');continue;}
      const v=HALO_ROVERS[s.groundVariant!];
      expect(s.lengthKm).toBeCloseTo(v.lengthKm);
      expect(s.radiusKm).toBeCloseTo(v.radius);
      expect(s.pos.y).toBeCloseTo(v.pivotKm);
      expect(s.maxBarriers>0).toBe(s.groundVariant==='covenant');
    }
    for(let i=0;i<12;i++)sim.step();
    expect(editGroundBattle(cfg)).toEqual(model);
    expect(groundPreset(42).plan.units.every(u=>u.variant===undefined)).toBe(true);
  });
  it('counts mixed deployments, labels and casualties separately from standard units',()=>{
    const setup=haloPreset(42);
    setup.forces.fill(0,0,4);delete setup.halo;
    const config=groundBattle(setup);
    const sim=new BattleSimulation(config);
    const score=new ShipKillScoreboard();
    const full=summariseSide(sim,'A');
    const quick=resolveQuickBattle(config).battle.sides.A;
    for(const summary of [full,quick]){
      expect(summary.pointsDeployed).toBe(planCost(setup.plan.units));
      expect(summary.lossesByClass['sol-rover-unsc']).toMatchObject({deployed:3,name:'UNSC Kestrel'});
      expect(summary.lossesByClass['sol-rover-covenant']).toMatchObject({deployed:3,name:'Covenant Veil'});
      expect(summary.lossesByClass['van-infantry-unsc']).toMatchObject({deployed:5,name:'UNSC Marines'});
      expect(summary.lossesByClass['van-infantry'].deployed).toBe(6);
      expect(summary.lossesByClass['sol-rover'].deployed).toBe(6);
    }
    score.sync(sim.ships.filter(s=>s.groundVariant).map(s=>({
      type:'ship_destroyed',t:1,shipId:s.id,classId:s.classId,faction:s.faction,side:s.side,name:s.name,pos:s.pos,role:s.role,
      installation:s.squadStatus?'infantry':'rover',
    })));
    expect(score.rows('A').map(r=>r.className).sort()).toEqual(['Covenant Veil','UNSC Kestrel','UNSC Marines']);
  });
  it('preserves painted variants under the shared ground budget and through mirrored copies',()=>{
    const plan={units:[] as GroundPost[],budget:52};
    const draft=paint(plan,{kind:'rover',variant:'unsc',yaw:0,formation:'Line',snap:false,spacing:20},
      [{x:-1.1,z:0},{x:-1.3,z:0}]);
    expect(draft.accepted).toHaveLength(4);
    expect(draft.reason).toMatch(/Point/);
    plan.units=draft.accepted;
    expect(planCost(plan.units)).toBe(52);
    plan.budget=104;
    const copy=moveGroup(plan,new Set([0,1,2,3]),{x:0,z:0},0,true,true);
    expect(copy.accepted).toHaveLength(4);
    expect(copy.accepted.every(p=>p.variant==='unsc'&&p.x>0)).toBe(true);
  });
  it('rejects invalid variant pairs, overlap and crossover data in strict or canon battles',()=>{
    const setup=groundPreset(73);
    for(const [kind,variant] of [['tower','unsc'],['infantry','covenant'],['rover','other'],['silo','unsc'],['rover','__proto__']]){
      const site={kind,variant,x:2,z:0,yaw:0,group:0};
      expect(()=>readGroundSetup({...setup,plan:{units:[site]}})).toThrow();
    }
    const model=haloPreset(42);delete model.halo;
    const config=groundBattle(model);
    expect(()=>new BattleSimulation({...config,rules:{...config.rules,category:'canon'}})).toThrow(/Crossover/);
    expect(()=>new BattleSimulation({...config,rules:{...config.rules,strictLore:true}})).toThrow(/Crossover/);
    model.plan.units.push({...model.plan.units.at(-1)!});
    expect(()=>groundBattle(model)).toThrow(/layout/);
  });
});
