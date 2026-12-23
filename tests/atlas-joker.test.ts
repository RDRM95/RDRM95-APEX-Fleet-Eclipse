import { describe, expect, it } from 'vitest';
import { addScaled, distance, length, sub, v3 } from '@/core/vec3';
import { ConvergenceArrival, ARRIVAL_SECONDS } from '@/rendering/convergenceArrival';
import { turnBank } from '@/rendering/attitude';
import { buildCustomBattle } from '@/scenarios';
import { normandyFlight } from '@/scenarios/normandy';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { crossScreen, type ScreenLeg } from '@/simulation/lineFlight';
import { resolveQuickBattle } from '@/simulation/quickBattle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

function encounter(seed = 1, armour?: boolean, reserves = false) {
  const input = normandyFlight(seed);
  input.normandyPlotArmour = armour;
  input.sideA.counts = { normandy_sr2: 2 };
  input.sideB.counts = { cerberus_dreadnought: 1 };
  if (reserves) input.extraA = [{ ...input.sideA, arrivalTime: 12 }];
  const config = buildCustomBattle(JSON.parse(JSON.stringify(input)));
  const sim = new BattleSimulation(config);
  const [hero, sister] = sim.ships.filter(s => s.side === 'A');
  const foe = sim.ships.find(s => s.side === 'B')!;
  const weapon = { ...foe.weapons.find(w => w.def.kind === 'mass_accelerator')!.def,
    damage: 1e6, internalWarheadFraction: .3 };
  for (const ship of sim.ships) { ship.weapons = []; ship.hangar = undefined; }
  const advance = (seconds: number) => {
    for (let i = 0; i < Math.round(seconds / SIM_DT); ++i) sim.step();
  };
  const hit = () => {
    const pos = addScaled(hero.pos, v3(1, 0, 0), -1);
    sim.projectiles.push({ id: sim.tick, shooterId: foe.id, side: 'B', weapon, pos, prevPos: pos,
      vel: v3(40, 0, 0), ttl: 1, intendedTargetId: hero.id });
    sim.step();
  };
  sim.step();
  return { sim, hero, sister, foe, advance, hit };
}

describe('Joker’s flight and emergency jump', () => {
  it('preserves crew identity but actually permits a fatal hit with plot armour off', () => {
    for (const setting of [undefined, true, false]) {
      const { sim, hero, sister, hit } = encounter(1, setting);
      expect(hero.isNormandy).toBe(true);
      expect(sister.isNormandy).toBe(false);
      hit();
      expect(sister.alive).toBe(true);
      expect(hero.alive).toBe(setting !== false);
      expect(sim.events.some(e => e.type === 'comms' && e.text.includes('Shepard aboard'))).toBe(true);
    }
  });

  it('respects the same switch in aggregate attrition', () => {
    const input = normandyFlight(61);
    input.sideA.counts = { normandy_sr2: 1, alliance_dreadnought: 10 };
    input.sideB.counts = { cerberus_dreadnought: 8 };
    for (const enabled of [true, false]) {
      const { battle } = resolveQuickBattle(buildCustomBattle({ ...input, normandyPlotArmour: enabled }));
      expect(battle.sides.A.survivors).toBeGreaterThan(0);
      expect(battle.sides.A.lossesByClass.normandy_sr2.lost).toBe(enabled ? 0 : 1);
    }
  });

  it('spools under fire, crosses the worker boundary and leaves the field without a false casualty', () => {
    const { sim, hero, sister, advance } = encounter();
    const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
    mirror.apply(structuredClone(encoder.encode()));
    sister.alive = false;
    const start = { ...hero.pos };
    advance(2.4);
    expect(hero.escaped).toBe(false);
    expect(distance(start, hero.pos)).toBeGreaterThan(.1);
    advance(.4);
    mirror.apply(structuredClone(encoder.encode()));
    expect(mirror.getShip(hero.id)).toMatchObject({ alive: true, escaped: true, isNormandy: true });
    expect(mirror.result?.winner).toBe('B');
    expect(mirror.result?.reason).toContain('escaped by FTL');
    expect(mirror.result?.sides.A.survivors).toBe(1);
    const event = mirror.events.find(e => e.type === 'normandy_jump');
    if (event?.type !== 'normandy_jump') throw new Error('missing departure wake');
    expect(event.shipId).toBe(hero.id);
    expect(length(event.direction)).toBeCloseTo(1);
    const wake = new ConvergenceArrival('low', false);
    wake.arrive(event, mirror.ships, mirror.time);
    wake.update(mirror.time, .2, .05);
    expect(wake.group.visible).toBe(true);
    wake.update(mirror.time, .2, ARRIVAL_SECONDS);
    expect(wake.group.visible).toBe(false);
    wake.dispose();
  });

  it('loses the ship if the last shot lands before FTL', () => {
    const { sim, hero, sister, advance, hit } = encounter();
    sister.alive = false;
    advance(2.4);
    hit();
    expect(hero.alive).toBe(false);
    expect(sim.events.some(e => e.type === 'normandy_jump')).toBe(false);
    expect(sim.result?.sides.A.survivors).toBe(0);
  });

  it.each(['manual', 'reserves', 'disabled', 'engine', 'closed lane'])('keeps the ship in play for %s', reason => {
    const { sim, hero, sister, advance } = encounter(reason === 'closed lane' ? 61 : 1, reason !== 'disabled', reason === 'reserves');
    sister.alive = false;
    advance(.7);
    if (reason === 'manual') sim.orderShips([hero.id], { kind: 'helm', heading: v3(0, 0, 1), throttle: .45 });
    if (reason === 'engine') hero.subsystems.engines = .1;
    advance(4);
    expect(hero.escaped).toBe(false);
    expect(sim.finished).toBe(false);
    expect(sim.events.some(e => e.type === 'normandy_jump')).toBe(false);
  });

  it('carries a smooth climbing bank through both shoulders without extending firing range', () => {
    const { hero, sister, foe } = encounter();
    const station = v3(0, 0, -8), leg: ScreenLeg = { target: '', side: 1 };
    foe.pos = v3();
    hero.pos = station;
    hero.vel = sister.vel = v3(hero.maxSpeed, 0, 0);
    expect(Math.abs(turnBank(hero, 0, 1))).toBeGreaterThan(Math.abs(turnBank(sister, 0, 1)));
    let first = true, previous = station, height = 0, depth = 0;
    for (let i = 0; i < 1200; ++i) {
      const p = crossScreen(hero, foe, station, { right: 0, up: 1, swing: 0 }, leg, 8, 14, i * SIM_DT);
      expect(length(p)).toBeCloseTo(8);
      if (!first) expect(length(sub(p, previous))).toBeLessThan(hero.maxSpeed * SIM_DT * 1.1);
      first = false;
      height = Math.max(height, p.y);
      depth = Math.min(depth, p.y);
      previous = p;
    }
    expect(height).toBeGreaterThan(1);
    expect(depth).toBeLessThan(-1);
  });
});
