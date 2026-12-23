import { layoutLabels } from '@/ui/labelLayout';
import { trackWindow } from '@/ui/trackGlass';
import type { BattleView } from '@/rendering/battleView';
import { describe, expect, it } from 'vitest';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { type BattleEvent } from '@/simulation/types';
import { weaponWorldOffset } from '@/simulation/fireControl';
import { displayGun, inspectTrack, reloadLabel, TrackHistory, trackPoint } from '@/rendering/sight';
import { primaryGunneryMount } from '@/rendering/gunnery';

type Shot = Extract<BattleEvent, { type: 'weapon_fired' }>;
type Hit = Extract<BattleEvent, { type: 'projectile_impact' }>;

function scene() {
  const sim = new BattleSimulation(buildCustomBattle({ seed: 11, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 40, maxDuration: 200,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
    sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: { reaper_capital: 2 } } } as never));
  const ship = sim.ships.find(s => s.role === 'dreadnought')!;
  const [target, other] = sim.ships.filter(s => s.role === 'reaper_capital');
  ship.heading = { x:0,y:0,z:1 };
  ship.targetId = target.id;
  const gun = primaryGunneryMount(ship)!;
  gun.cooldown = 0;
  const origin = weaponWorldOffset(ship,gun);
  target.pos = { ...origin, z:origin.z+gun.def.range*.5 };
  const shot: Shot = { type:'weapon_fired', shipId:ship.id, weaponId:gun.def.id, weaponIndex:gun.index, t:1, kind:gun.def.kind, targetId:target.id };
  const hit = { type:'projectile_impact', shipId:ship.id, weaponId:gun.def.id, t:4, targetId:target.id, damage:15, hullDamage:0, barrierDamage:15 } as Hit;
  return { sim, ship, target, other, gun, origin, shot, hit, log:new TrackHistory() };
}
describe('one target designation across flight glass and the gun camera', () => {
  it('uses the displayed position and the same mount as the station', () => {
    const { ship, target, gun } = scene();
    expect(displayGun(ship)).toBe(gun);
    target.prevPos={ x:1,y:3,z:5 };
    target.pos={ x:5,y:11,z:-3 };
    expect(trackPoint(target,.25)).toEqual({x:2,y:5,z:3});
    expect(trackPoint(target,1)).toEqual(target.pos);
  });
  it('distinguishes a designation from a contact and honours the actual origin, gates and cooldown', () => {
    const { sim, ship, target, gun, origin } = scene();
    const status = () => inspectTrack(sim,ship,target,gun);
    expect(status()).toMatchObject({label:'TRACK',contact:false,within:true,aligned:true});
    target.pos.z = origin.z+gun.def.range+.001;
    expect(status().label).toBe('RANGE');
    target.pos.z = origin.z-gun.def.range*.5;
    expect(status().label).toBe('ALIGN');
    target.pos.z = origin.z+gun.def.range*.5;
    const orders = sim.fleets.get(ship.fleetId)!.orders;
    orders.primaryFire='hold';
    expect(status().label).toBe('HOLD');
    orders.primaryFire=undefined;
    gun.cooldown=.015;
    expect(status().label).toBe('0.1 S');
    gun.cooldown=0;
    gun.ammo=0;
    expect(reloadLabel(gun,ship)).toBe('EMPTY');
    gun.ammo=1;
    ship.overheated=true;
    expect(status().label).toBe('VENTING');
  });
  it('never infers a strike or miss on expiry and can confirm a delayed shield contact', () => {
    const { ship, target, shot, hit, log } = scene();
    log.observe(shot,ship);
    expect(log.read(1,target.id,true)).toMatchObject({label:'AWAY',contact:false});
    expect(log.read(2,target.id,true)).toBeUndefined();
    log.observe(hit,ship);
    expect(log.read(4.4,target.id,true)).toMatchObject({label:'FIELD HIT',contact:true});
    expect(log.read(5,target.id,true)).toBeUndefined();
  });
  it('rejects crossed targets, other hulls, unrelated mounts and empty damage', () => {
    const { ship, target, other, shot, hit, log } = scene();
    log.observe(shot,ship);
    for (const e of [{...hit,shipId:other.id},{...hit,targetId:other.id},{...hit,weaponId:'secondary'},{...hit,barrierDamage:0}])
      log.observe(e,ship);
    expect(log.read(4,target.id)).toBeUndefined();
    expect(log.read(4,other.id)).toBeUndefined();
    log.observe({...hit,glancing:true,hullDamage:3},ship);
    expect(log.read(4,target.id)?.label).toBe('GLANCE');
    log.focus(other.id);
    log.focus(ship.id);
    log.observe(hit,ship);
    expect(log.read(4,target.id)).toBeUndefined();
  });
  it('a guided hit never lights up the main gun and a rapid second launch preserves its feedback', () => {
    const { ship, target, gun, shot, hit, log } = scene();
    const tube = { ...gun, index:ship.weapons.length, hardpointIndex:999,
      def:{ ...gun.def,id:'test_torpedo',kind:'disruptor_torpedo' as const } };
    ship.weapons.push(tube);
    const launch = {...shot, weaponId:tube.def.id, weaponIndex:tube.index, kind:tube.def.kind};
    log.observe(launch,ship);
    log.observe({...hit,weaponId:tube.def.id,hullDamage:5},ship);
    log.observe({...launch,t:4.05},ship);
    expect(log.read(4.1,target.id,true)).toBeUndefined();
    expect(log.read(4.1,target.id)).toMatchObject({family:'TORP',label:'HULL HIT'});
  });
  it('requires real beam contact on the designated hull', () => {
    const { sim, ship, target, other, gun } = scene();
    const beam = {...gun, def:{...gun.def,kind:'thanix' as const},beamTargetId:target.id,beamRemaining:.2,beamHit:false};
    expect(inspectTrack(sim,ship,target,beam).label).toBe('FIRING');
    beam.beamHit=true;
    expect(inspectTrack(sim,ship,target,beam).contact).toBe(true);
    beam.beamTargetId=other.id;
    expect(inspectTrack(sim,ship,target,beam).contact).toBe(false);
  });
});

describe('clear space on the flight glass', () => {
  it('reserves one sight window, leaves the tactical map intact and gives only a bearing offscreen', () => {
    const { ship, sim, target } = scene();
    const view = { sim, followId:ship.id, alpha:.5, project:()=>({x:600,y:300,depth:150}) };
    const camera = view as unknown as BattleView;
    expect(trackWindow(camera,1200,600,'tactical')).toBeUndefined();
    const track = trackWindow(camera,1200,600,'cockpit')!;
    expect(track.id).toBe(target.id);
    const labels = [{id:ship.id,x:570,y:294,width:60,height:15,priority:1}];
    expect(layoutLabels(labels,1200,600,10)).toHaveLength(1);
    expect(layoutLabels(labels,1200,600,10,track)).toHaveLength(0);
    view.project=()=>({x:610,y:-180,depth:100});
    expect(trackWindow(camera,1200,600,'follow')?.outside).toBe(true);
    expect(trackWindow(camera,1200,600,'cockpit')).toBeUndefined();
    target.escaped=true;
    expect(trackWindow(camera,1200,600,'follow')).toBeUndefined();
  });
});
