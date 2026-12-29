import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { BattleView } from '@/rendering/battleView';
import { BeamContactPose } from '@/rendering/beamContactPose';
import { KM } from '@/rendering/geometry';
import { createHullDamage, damageHull, woundCount } from '@/rendering/hullDamage';
import { BreachEffects } from '@/rendering/breach';
import type { ReaperStreamView } from '@/simulation/reaperStreams';

function fixture(count = 1) {
  const group = new T.Group(), damage = createHullDamage(10);
  group.scale.setScalar(2);
  group.add(new T.Mesh(new T.BoxGeometry(.3,1,5), new T.MeshStandardMaterial()));
  damageHull(group, damage);
  const ship = { id: 'ship', maxHull: 1000, alive: true, barriers: 0, role: 'cruiser', pos: {x:0,y:0,z:0},
    vel: {x:0,y:0,z:0}, lengthKm: 1 };
  const visual = { ship, built: { group, lengthUnits: 10 }, damage };
  const mounts = Array.from({length: count}, () => ({def: { projectileSpeed: 100, damage: 35, range: 120 }}));
  const streams: ReaperStreamView[] = mounts.map((_,i) => {
    const start = {x:20,y:0,z:i/30}, end = {x:.45,y:0,z:i/30};
    return {shooterId:'source', weaponIndex:i, targetId:ship.id, hit:true, continuous:false, age:.7, offset:0,
      start, prevStart:start, end, prevEnd:end, detached:false, hullDamage:.05, barrierDamage:0, barriersCollapsed:false};
  });
  const source = {id:'source', weapons:mounts, role:'reaper_destroyer', alive:true};
  const sim = { streams, time:1, tick:20, getShip:(id:string) => id===ship.id ? ship : source };
  const tips: T.Vector3[] = [], fields: boolean[] = [];
  const barriers = { exposed() {}, surface: (_id:string,_group:T.Group,p:T.Vector3) => { p.x=.47; } };
  const view = Object.assign(Object.create(BattleView.prototype), {
    sim, settings:{}, rig:{}, visuals:new Map([[ship.id,visual]]), beamContacts:new BeamContactPose(),
    emitterLights:{visible:[]}, streamStart:new T.Vector3(), streamEnd:new T.Vector3(),
    surfaceCasts:0, surfaceRay:new T.Raycaster(), surfaceHits:[], nextBeamShieldAt:new Map(),
    tmpA:new T.Vector3(), tmpC:new T.Vector3(), tmpD:new T.Vector3(), tmpQ:new T.Quaternion(),
    impactOrigin:new T.Vector3(), effects:{barriers}, nextBeamWoundAt:new Map([[ship.id,1.4]]),
    outflow:{begin:()=>0,observe(){},finish(){},extend(){}},
    molten:{begin(){},end(){},add(_from:T.Vector3,to:T.Vector3,...params:unknown[]) {
      tips.push(to.clone()); fields.push(params.at(-1) as boolean);
    }},
  });
  const render = () => { view.surfaceCasts=0; tips.length=fields.length=0; view.drawStreams(1); return tips; };
  return { view, render, fields, sim, group, damage, streams, ship };
}

describe('contact between damage samples', () => {
  it('pins simultaneous low-energy contacts independently through pause and motion without drawing scars', () => {
    const {view,render,sim,group,damage,streams}=fixture(2);
    const before=structuredClone(streams);
    const tips=render();
    expect(view.surfaceCasts).toBe(2);
    expect(tips[0].x).toBeCloseTo(.3);
    expect(tips[1].z).toBeCloseTo(KM/30);
    expect(render()[0].x).toBeCloseTo(.3);
    expect(view.surfaceCasts).toBe(0);
    sim.time+=.05; sim.tick++; group.position.y+=.2;
    for(const s of streams) { s.continuous=true; s.age+=.05; }
    expect(render()[0].y).toBeCloseTo(.2);
    expect(view.surfaceCasts).toBe(0);
    expect(woundCount(damage)).toBe(0);
    expect(streams[0].end).toEqual(before[0].end);
    streams[0].end.z+=.1;
    // Project the sloping ray beyond the nominal radius to the plate.
    expect(render()[0].z).toBeCloseTo((200 - .3) / (200 - 4.5));
    expect(view.surfaceCasts).toBe(1);
  });

  it('releases on misses and field-only collapse, then corrects the next hit even on cooldown', () => {
    const {view,render,fields,streams:[pulse]}=fixture();
    render();
    pulse.hit=false;
    expect(render()[0].x).toBeCloseTo(4.5);
    pulse.hit=true; pulse.barrierDamage=10; pulse.hullDamage=0; pulse.barriersCollapsed=true;
    expect(render()[0].x).toBeCloseTo(.47);
    expect(fields[0]).toBe(true);
    pulse.hullDamage=1;
    expect(render()[0].x).toBeCloseTo(.3);
    expect(fields[0]).toBe(false);
    expect(view.surfaceCasts).toBe(1);
  });

  it('shares four casts, retries unpinned emitters and never writes approximate marks', () => {
    const {view,render,damage}=fixture(6);
    render();
    expect(view.surfaceCasts).toBe(4);
    for(const p of render()) expect(p.x).toBeCloseTo(.3);
    expect(view.surfaceCasts).toBe(2);
    render();
    expect(view.surfaceCasts).toBe(0);
    expect(woundCount(damage)).toBe(0);
  });

  it.each([false,true])('aligns the mass wake, cockpit and sparks with an off-centre panel, graze=%s',glancing=>{
    const {view,damage}=fixture();
    const points:T.Vector3[]=[];
    const copy=(p:T.Vector3)=>points.push(p.clone());
    let face:T.Vector3|undefined;
    view.closeEffects={owner:'source',impact:(_t:number,p:T.Vector3)=>copy(p)};
    view.effects.terminalTracer=(_:unknown,p:T.Vector3)=>copy(p);
    view.effects.impact=(p:T.Vector3,...rest:unknown[])=>{copy(p);face=rest.at(-1) as T.Vector3;};
    const fx=view.breaches=new BreachEffects();
    view.eventQueue=[{t:1,type:'projectile_impact',shipId:'source',targetId:'ship',damageType:'kinetic',
      trailOrigin:{x:10,y:0,z:.35},pos:{x:.45,y:0,z:.35},damage:1000,hullDamage:1,barrierDamage:0,glancing}];
    view.processEvents();
    expect(points).toHaveLength(3);
    for (const p of points) expect(p.distanceTo(new T.Vector3(.3,0,3.5))).toBeLessThan(.00001);
    expect(face?.x).toBeCloseTo(1);
    expect(woundCount(damage)).toBe(0);
    fx.update(.03,new T.PerspectiveCamera());
    if (!glancing) expect(fx.mesh.geometry.getAttribute('normalAge').getX(0)).toBeCloseTo(1);
    fx.dispose();
  });
});
