import { describe, expect, it } from 'vitest';
import { flightReadout } from '@/ui/screens/cockpitGlass';
import { readInstruments } from '@/rendering/interior/instruments';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';

function setup() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 52, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 120,
    sideA: { faction: 'alliance', name: 'A', formation: 'line_abreast', counts: {normandy_sr2: 1} },
    sideB: { faction: 'reaper', name: 'B', formation: 'line_abreast', counts: {reaper_capital: 1} },
  }));
  return {
    ship: sim.ships.find(s => s.classId === 'normandy_sr2')!,
    target: sim.ships.find(s => s.role === 'reaper_capital')!,
  };
}

describe('flight glass', () => {
  it('matches the bridge heading, climb, velocity, range and closing speed', () => {
    const { ship, target } = setup();
    ship.heading = { x: -.6, y: .8, z: 0 };
    ship.vel = { x: 0, y: .3, z: .4 };
    target.pos = { x: ship.pos.x, y: ship.pos.y + 3, z: ship.pos.z + 4 };
    target.vel = { x: 0, y: 0, z: 0 };
    const room = readInstruments(ship, target, []);
    const glass = flightReadout(ship, target);
    expect(glass.name).toContain('SHEPARD / JOKER');
    expect(glass.bearing).toBe(270);
    expect(glass.bearing).toBeCloseTo(room.bearing);
    expect(glass.pitch).toBeCloseTo(room.climb);
    expect(Number(glass.speed)).toBeCloseTo(room.speed);
    expect(Number(glass.track?.distance)).toBeCloseTo(room.target!.range);
    expect(Number(glass.track?.radial)).toBeCloseTo(room.target!.closing);
    expect(glass.track?.movement).toBe('Closing');
    target.vel.z = 1;
    expect(flightReadout(ship,target).track?.movement).toBe('Opening');
    target.pos = {...ship.pos};
    expect(flightReadout(ship,target).track).toMatchObject({movement:'Steady',radial:'0.00'});
  });

  it('tracks field loss and clears invalid contacts without retaining old telemetry', () => {
    const { ship, target } = setup();
    ship.travel = true;
    ship.barriers = ship.maxBarriers * .68;
    target.barriers = target.maxBarriers;
    expect(flightReadout(ship,target)).toMatchObject({field:68,travel:true,track:{layer:'Barrier'}});
    target.barriers = 0;
    target.hull = target.maxHull * .23;
    expect(flightReadout(ship,target).track).toMatchObject({layer:'Hull',integrity:23});
    target.escaped = true;
    expect(flightReadout(ship,target).track).toBeUndefined();
    target.escaped = false;
    target.alive = false;
    expect(flightReadout(ship,target).track).toBeUndefined();
  });

  it('reports actual stores and a depleted magazine separately from a full recharge', () => {
    const { ship } = setup();
    const gun = ship.weapons[0];
    ship.weapons = [{...gun, ammo:3, cooldown:1, beamRemaining:0, def:{
      ...gun.def, kind:'disruptor_torpedo', magazine:6, cooldown:4,
    }}];
    expect(flightReadout(ship)).toMatchObject({charge:75,stores:{label:'Torpedoes',rounds:3,capacity:6}});
    ship.weapons[0].ammo=0;
    ship.weapons[0].cooldown=0;
    expect(flightReadout(ship)).toMatchObject({charge:0,status:'EMPTY',stores:{rounds:0}});
    ship.weapons=[];
    expect(flightReadout(ship)).toMatchObject({charge:0,status:'Offline'});
  });
});
