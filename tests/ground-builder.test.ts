import { describe, expect, it } from 'vitest';
import { AIRCRAFT, editGroundBattle, groundBattle, groundPreset, launchIssue, planCost, price, readGroundSetup } from '@/scenarios/groundBattle';
import { BattleSimulation } from '@/simulation/battle';
import { groundUnit } from '@/simulation/homeGuard';
import { groundLand, type GroundPlan, type GroundPost } from '@/simulation/groundPlan';
import { moveGroup, paint, snapStreet, type Brush } from '@/ui/screens/groundBrush';

const brush:Brush={kind:'infantry',yaw:.3,spacing:100,formation:'Line',snap:false};
const a={x:-2.4,z:.05},b={x:-1.4,z:.05};
const line=()=>paint({units:[]},brush,[a,b]).accepted;
const site=(x:number,z:number):GroundPost=>({kind:'infantry',x,z,yaw:0,group:0});

describe('Vancouver ground builder',()=>{
  it('round trips all three sectors and the reduced garrisons through real fleet templates',()=>{
    for(const sector of ['west','east','harbour','off'] as const){
      for(const mode of ['guard','apex','off'] as const){
        const template=groundPreset(52,sector,mode);
        const config=groundBattle(template);
        expect(editGroundBattle(config)).toEqual(template);
        const sim=new BattleSimulation(config);
        const ground=sim.ships.filter(s=>s.fleetId==='van-grid'||groundUnit(s));
        expect(ground.length).toBe(template.plan.units.length);
        expect(ground.reduce((n,s)=>n+s.pointValue,0)).toBe(planCost(template.plan.units));
        for(const s of ground)expect(template.plan.units.some(p=>p.x===s.pos.x&&p.z===s.pos.z)).toBe(true);
      }
    }
  });
  it('supports one-sided air support, no support and the largest legal assault',()=>{
    const setup=groundPreset(112);
    setup.forces=[0,0,0,0,0,1,0,0];
    expect(launchIssue(setup)).toBeUndefined();
    setup.plan.objective='evacuation';
    expect(launchIssue(setup)).toMatch(/escort/);
    setup.forces.fill(0);setup.forces[1]=1;
    expect(launchIssue(setup)).toMatch(/Reaper/);
    setup.forces=AIRCRAFT.map(([, ,max])=>max);
    const config=groundBattle(setup);
    expect(editGroundBattle(config)).toEqual(setup);
    const sim=new BattleSimulation(config);
    sim.step();
    expect(sim.ships.every(s=>Number.isFinite(s.pos.x+s.pos.y+s.pos.z))).toBe(true);
    expect(sim.ships.filter(s=>s.fleetId==='van-ground')).toHaveLength(9);
  });
  it('uses only the placed units and can exceed the four original tower sites',()=>{
    const setup=groundPreset(101);
    setup.plan.units=Array.from({length:12},(_,i)=>({...site(-2.48+(i%2)*.5,[-1.6,-1.15,-.7,-.25,.86,1.42][Math.floor(i/2)]),kind:'tower',yaw:Math.PI/2}));
    setup.forces=[0,0,0,0,0,0,0,2];
    const sim=new BattleSimulation(groundBattle(setup));
    expect(sim.ships.filter(s=>s.side==='A')).toHaveLength(12);
    expect(sim.ships.find(s=>s.fleetId==='van-grid')?.heading.x).toBeGreaterThan(.9);
    sim.step();expect(sim.finished).toBe(false);
  });
  it('validates files without importing rules, overflows, overlaps, or arbitrary fleet types',()=>{
    const setup=groundPreset(2027);
    expect(readGroundSetup({...setup,rules:'custom'})).not.toHaveProperty('rules');
    expect(()=>readGroundSetup({...setup,seed:1.3})).toThrow();
    expect(()=>readGroundSetup({...setup,forces:[...setup.forces,0]})).toThrow();
    for(const units of [[site(0,0)],[site(-1.2,.3),site(-1.2,.3)],[{...site(-1.2,.3),kind:'carrier'}], [site(NaN,0)]])
      expect(()=>readGroundSetup({...setup,plan:{units}})).toThrow();
    expect(groundLand(.98,.74)).toBe(false);
  });
  it('clips the brush to points and rechecks limits on launch and duplicate',()=>{
    const budget=3*price('infantry'),plan:GroundPlan={budget,units:[]};
    const draft=paint(plan,brush,[a,b]);
    expect(draft.accepted).toHaveLength(3);expect(draft.rejected).toHaveLength(8);
    plan.units=draft.accepted;
    expect(moveGroup(plan,new Set([0]),{x:0,z:.4},0,true).reason).toMatch(/Point/);
    const setup={...groundPreset(9),plan};
    expect(launchIssue(setup)).toBeUndefined();
    setup.plan.budget=budget-1;
    expect(()=>groundBattle(setup)).toThrow(/over budget/);
  });
  it('keeps street, trace and ranks spacing independent of event density',()=>{
    const plan={units:[]};
    const dense=Array.from({length:101},(_,i)=>({...a,x:a.x+i*.01}));
    const trace=paint(plan,{...brush,formation:'Trace'},dense).accepted;
    expect(trace).toHaveLength(11);
    trace.forEach((p,i)=>expect(p.x).toBeCloseTo(line()[i].x));
    expect(new Set(trace.map(p=>p.group))).toEqual(new Set([1]));
    expect(paint(plan,{...brush,formation:'Ranks'},[a,b]).accepted).toHaveLength(22);
    const arc=paint(plan,{...brush,formation:'Arc'},[a,b]).accepted;
    expect(arc[5].z).toBeLessThan(a.z-.17);
    expect(snapStreet(a).x).toBeCloseTo(-2.3925);
    expect(paint(plan,brush,[a,b],true).accepted).toEqual([{...b,group:0,kind:'infantry',yaw:.3}]);
  });
  it('accepts only legal sites when painting through water and transforms whole groups atomically',()=>{
    const {accepted,rejected}=paint({units:[]},brush,[a,{...b,x:1.55}]);
    expect(accepted.some(p=>p.x>0)).toBe(true);
    expect(rejected.some(p=>Math.abs(p.x)<.1)).toBe(true);
    const units=line(), plan={units};
    const selection=new Set(units.map((_,i)=>i));
    const invalid=moveGroup(plan,selection,{x:1,z:0});
    expect(invalid.accepted).toHaveLength(0);expect(invalid.rejected).toHaveLength(11);
    const copy=moveGroup(plan,selection,{x:0,z:-.45},Math.PI,true);
    expect(copy.accepted).toHaveLength(11);
    expect(copy.accepted[0].group).toBe(2);
    expect(copy.accepted[0].x).toBeCloseTo(b.x);
    expect(units).toEqual(line());
  });
});

describe('advanced layout tools',()=>{
  it('mirrors a facing across the inlet and preserves the first formation',()=>{
    const units=line(),selection=new Set(units.map((_,i)=>i));
    const copy=moveGroup({units},selection,{x:0,z:0},0,true,true);
    expect(copy.accepted).toHaveLength(11);
    expect(copy.accepted[0]).toMatchObject({x:-a.x,z:a.z,yaw:-brush.yaw,group:2});
    expect(units[0].x).toBe(a.x);
  });
  it('keeps the evacuation schedule fixed when switching back from a long hold',()=>{
    const setup=groundPreset(123);
    setup.plan.holdSeconds=480;
    expect(groundBattle(setup).maxDuration).toBe(480);
    setup.plan.objective='evacuation';
    expect(groundBattle(setup).maxDuration).toBe(90);
    setup.plan.holdSeconds=700;
    expect(()=>groundBattle(setup)).toThrow();
  });
});
