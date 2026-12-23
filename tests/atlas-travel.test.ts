import { describe, expect, it } from 'vitest';
import { distance, length, sub, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { klendagonDuel } from '@/scenarios/klendagon';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';
import { shipEngagementRange } from '@/simulation/ai';
import { BATTLESPACE_SCALE as S } from '@/simulation/constants';
import { SnapshotEncoder, SimMirror } from '@/simulation/snapshot';
import { WeaponTargetField } from '@/simulation/weaponTargetField';
import { spendTravelPower, TRAVEL_BRAKE, TRAVEL_SPEED } from '@/simulation/travel';

function approach(km = 240) {
  const input = klendagonDuel(52);
  input.theatreLayout = 'legacy_plane';
  input.ftlApproach = 'off';
  input.startingDistanceKm = km;
  const sim = new BattleSimulation(buildCustomBattle(input));
  sim.issueOrders('custom-b', {order:'hold_formation'});
  return sim;
}
const advance = (sim: BattleSimulation, seconds: number) => {
  for (let i = 0; i < Math.round(seconds / SIM_DT) && !sim.finished; ++i) sim.step();
};

describe('Automatic sublight travel', () => {
  it('lets Klendagon close at speed, pay for the journey, brake to engage and then recover with the worker mirror in step', () => {
    const sim = approach(), [ship,enemy] = sim.ships;
    const mirror = new SimMirror(sim.config), encoder = new SnapshotEncoder(sim);
    mirror.apply(structuredClone(encoder.encode()));
    advance(sim, 7);
    mirror.apply(structuredClone(encoder.encode()));
    expect(ship.travel).toBe(true);
    expect(length(ship.vel)).toBeGreaterThan(4 * S);
    expect(length(ship.vel)).toBeLessThanOrEqual(TRAVEL_SPEED + 1e-8);
    expect(ship.barriers).toBeLessThan(ship.maxBarriers);
    expect(ship.stats.damageTaken).toBe(0);
    expect(ship.lastHitAt).toBe(-100);
    expect(mirror.ships[0]).toMatchObject({travel:true,travelApproach:true,barriers:ship.barriers});
    let minimum = ship.barriers;
    while (sim.time < 36 && ship.stats.shotsFired === 0) {
      sim.step();
      minimum = Math.min(minimum, ship.barriers);
      if (distance(ship.pos,enemy.pos) <= shipEngagementRange(ship)) expect(ship.travel).toBe(false);
    }
    expect(ship.stats.shotsFired).toBe(1);
    expect(sim.time).toBeLessThan(32);
    expect(ship.travel).toBe(false);
    expect(minimum).toBeCloseTo(.65 * ship.maxBarriers, 5);
    expect(ship.barriers).toBeGreaterThan(minimum);
    expect(length(ship.vel)).toBeLessThanOrEqual(ship.maxSpeed * 1.2);
    mirror.apply(structuredClone(encoder.encode()));
    expect(mirror.ships[0]).toMatchObject({travel:false,barriers:ship.barriers});
  });

  it('never starts in the original 94 km duel', () => {
    const sim = approach(94), ship = sim.ships[0];
    advance(sim, 8);
    expect(ship.travel).toBe(false);
    expect(ship.barriers).toBe(ship.maxBarriers);
  });

  it.each(['hold','retreat','helm','hit','engine','reserve'] as const)('cancels for %s without deleting momentum', reason => {
    const sim=approach(), ship=sim.ships[0];
    advance(sim, 6);
    expect(ship.travel).toBe(true);
    if (reason==='hold') sim.issueOrders(ship.fleetId,{order:'hold_formation'});
    if (reason==='retreat') sim.issueOrders(ship.fleetId,{order:'retreat'});
    if (reason==='helm') sim.orderShips([ship.id],{kind:'helm',heading:v3(1,0,0),throttle:.5});
    if (reason==='hit') ship.lastHitAt=sim.time;
    if (reason==='engine') ship.subsystems.engines=.3;
    if (reason==='reserve') ship.barriers=ship.maxBarriers*.2;
    const before=ship.vel, barrier=ship.barriers;
    sim.step();
    expect(ship.travel).toBe(false);
    expect(ship.barriers).toBeGreaterThanOrEqual(barrier);
    expect(length(sub(before, ship.vel))).toBeLessThanOrEqual(TRAVEL_BRAKE*SIM_DT+1e-8);
    if (reason === 'retreat') {
      expect(ship.escaped).toBe(true);
      return;
    }
    advance(sim,reason === 'engine' ? 4 : 2.5);
    expect(length(ship.vel)).toBeLessThanOrEqual(ship.maxSpeed*2);
  });

  it('does not boost through a closer ship when ordered to attack a distant target', () => {
    const sim=approach(), [ship,enemy]=sim.ships;
    const config=structuredClone(sim.config);
    config.fleets.push({...config.fleets[1],id:'screen',position:v3(0,0,ship.pos.z+90*S)});
    const fleet=new BattleSimulation(config);
    fleet.orderShipsAttack([ship.id],enemy.id);
    advance(fleet,2);
    expect(fleet.ships[0].travel).toBe(false);
    expect(fleet.ships[0].barriers).toBe(ship.maxBarriers);
  });

  it('keeps a moving ship in the contact index as it crosses a boundary during the tick', () => {
    const sim=approach(), [ship,enemy]=sim.ships;
    ship.pos=v3(0,0,10.09);
    ship.vel=v3(0,0,-TRAVEL_SPEED);
    ship.travel=true;
    const field=new WeaponTargetField(sim.ships,SIM_DT,2);
    ship.pos=v3(0,0,9.97);
    const seen:string[]=[];
    field.forRange(enemy.side,v3(),10,s=>seen.push(s.id));
    expect(seen).toContain(ship.id);
  });

  it('matches a live range scan as moving contacts cross grid cells, including the sparse fallback', () => {
    const [observer, enemy] = approach().ships;
    const contacts = Array.from({length: 120}, (_,i) => ({
      ...enemy, id: 'contact-' + i, role: i % 5 === 0 ? 'fighter' as const : enemy.role,
      alive: i % 7 !== 0, escaped: i % 11 === 0,
      pos: v3((i%12)*4+.03, i%3, Math.floor(i/12)*4+.03),
      vel: v3(-TRAVEL_SPEED,0,0),
    }));
    const field = new WeaponTargetField([observer,...contacts], SIM_DT, 2);
    for (const contact of contacts) contact.pos.x -= .1;
    for (let i=0; i<contacts.length; ++i) {
      const p=contacts[i].pos;
      observer.pos=v3(p.x-.02,p.y,p.z);
      for (const radius of [.04,3.98,12,1e4]) {
        const seen=contacts.some(s=>s.alive && !s.escaped && s.role!=='fighter' && distance(s.pos,observer.pos)<=radius);
        expect(field.inContact(observer,radius)).toBe(seen);
      }
    }
  });

  it('leaves the fast drive off while aligning or spooling and preserves the jump', () => {
    const input=klendagonDuel(52);
    input.ftlTransit=true;
    input.startingDistanceKm=480;
    input.ftlApproach='command';
    const sim=new BattleSimulation(buildCustomBattle(input)), ship=sim.ships[0];
    sim.issueOrders(ship.fleetId,{ftlWait:true});
    advance(sim,2);
    expect(ship.travel).toBe(false);
    sim.issueOrders(ship.fleetId,{ftl:true,ftlWait:false});
    advance(sim,4);
    expect(ship.travel).toBe(false);
    expect(ship.barriers).toBe(ship.maxBarriers);
    advance(sim,2.5);
    expect(ship.travel).toBe(false);
    expect(sim.fleets.get(ship.fleetId)?.ftl?.phase).toBe('transit');
    advance(sim,1.5);
    expect(sim.fleets.get(ship.fleetId)?.ftl?.phase).toBe('used');
  });

  it('never refills a damaged field or manufactures combat events by diverting power', () => {
    const sim=approach(), ship=sim.ships[0];
    ship.barriers=ship.maxBarriers*.5;
    const before=ship.barriers, events=sim.events.length;
    spendTravelPower(ship,10);
    expect(ship.barriers).toBe(before);
    expect(sim.events).toHaveLength(events);
  });

  it('gets a rear supercapital in a mixed fleet into the action before a minute has passed', () => {
    const input=klendagonDuel(52);
    input.startingDistanceKm=240;
    input.ftlApproach='off';
    input.sideA.counts={cerberus_dreadnought:12,cerberus_klendagon:1,cerberus_cruiser:30};
    input.sideB.counts={sovereign:12};
    const sim=new BattleSimulation(buildCustomBattle(input));
    const flagship=sim.ships.find(s=>s.classId==='cerberus_klendagon')!;
    while (!sim.finished && sim.time<60 && !flagship.stats.shotsFired) sim.step();
    expect(sim.events.some(e=>e.type==='weapon_fired'&&e.shipId===flagship.id&&e.weaponId==='klendagon_rift')).toBe(true);
    expect(flagship.travel).toBe(false);
  });
});
