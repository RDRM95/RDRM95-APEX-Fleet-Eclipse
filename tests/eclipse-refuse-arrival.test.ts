import { describe, expect, it } from 'vitest';
import type * as THREE from 'three';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { ConvergenceArrival, DRIVE_WAKE_SECONDS } from '@/rendering/convergenceArrival';
import { REFUSE_WAKE_SECONDS } from '@/rendering/refuseArrival';
import { KM } from '@/rendering/geometry';

function formation() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 102, rulesId: 'prime_apex', environment: 'earth_orbit', startingDistanceKm: 100,
    sideA: { faction: 'alliance', name: 'Guard', formation: 'line_abreast', counts: { alliance_dreadnought: 1 } },
    sideB: { faction: 'reaper', name: 'Wave', formation: 'pincer', counts: { reaper_capital: 1 } },
  }));
  const [lead, reaper] = sim.ships;
  const wing = [0, 2, 15].map((x, i) => ({ ...lead, id: 'escort-'+i, prevPos: {x,y:0,z:0} }));
  const reserve = { type:'reinforcement_arrival', side:lead.side, fleetId:lead.fleetId, t:8 } as const;
  return { lead, reaper, wing, reserve };
}
function batches(fx: ConvergenceArrival) {
  return fx.group.children as THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>[];
}

describe('Successful Refuse drive exits',()=>{
  it('stages a second light pulse from the centre towards the flanks without retiming a single ship',()=>{
    const { reserve, wing } = formation();
    // Deliberately list the distant escort before the inner one.
    const ships = [wing[0],wing[2],wing[1]];
    const prior = structuredClone(ships.map(s=>[s.prevPos,s.prevHeading]));
    const fx = new ConvergenceArrival('high', true, true);
    fx.arrive(reserve, ships, 8.35, false);
    fx.update(8.35,1);
    const [front, trails] = batches(fx);
    expect(front.material.defines).toHaveProperty('REFUSE_EXITS');
    expect(trails.geometry.instanceCount).toBe(3);
    const stamp = trails.geometry.getAttribute('aOrigin');
    const phase = trails.geometry.getAttribute('aCore');
    expect([0,1,2].map(i=>stamp.getW(i))).toEqual([8,8,8]);
    expect(phase.getW(0)).toBe(1);
    // The sampler may swap the leader with the last escort. Assert
    // against the actual hull position, independent of draw order.
    const right = stamp.getX(1) > stamp.getX(2) ? 1 : 2;
    expect(stamp.getX(right)).toBeCloseTo(15 * KM);
    expect(phase.getW(right)).toBeGreaterThan(phase.getW(3-right));
    expect(phase.getW(right)).toBeLessThanOrEqual(2);
    expect(ships.map(s=>[s.prevPos,s.prevHeading])).toEqual(prior);
    const revision = (stamp as THREE.BufferAttribute).version;
    fx.update(8.35,.3);
    expect((stamp as THREE.BufferAttribute).version).toBe(revision);
    expect(front.material.uniforms.uFlash.value).toBe(.3);
    fx.update(8+DRIVE_WAKE_SECONDS+.02,1);
    expect(fx.group.visible).toBe(true);
    fx.update(8+REFUSE_WAKE_SECONDS+.01,1);
    expect(fx.group.visible).toBe(false);
    fx.dispose();
  });

  it('follows the actual Normandy through the Sword cut without promoting ordinary SR-2s',()=>{
    const { lead, reserve } = formation();
    const hero = { ...lead, id:'spear', classId:'normandy_sr2', pointValue:32, lengthKm:.216, isNormandy:true };
    const copy = { ...hero, id:'escort', isNormandy:false };
    const ships=[copy,lead,hero];
    const fx = new ConvergenceArrival('ultra',true,true);
    const ordinary = new ConvergenceArrival('ultra',true);
    expect(fx.arrive(reserve, ships, 8)?.fromId).toBe(hero.id);
    expect(ordinary.arrive(reserve, ships, 8)?.fromId).toBe(lead.id);
    fx.update(8.12,1);
    expect(batches(fx)[0].geometry.getAttribute('aAxis').getW(0)).toBeCloseTo(-hero.lengthKm*KM);
    fx.dispose();
    ordinary.dispose();
  });

  it('keeps Reaper field geometry distinct on oblique FTL jumps and respects the true displacement',()=>{
    const { lead, reaper } = formation();
    const fx = new ConvergenceArrival('low', false, true);
    for(const hull of [lead,reaper]) fx.arrive({
      type:'ftl_arrival',side:hull.side,t:2, fleetId:hull.fleetId, origin:hull.pos,
      delta:{x:3,y:4,z:0}, shipIds:[hull.id],
    },[lead,reaper],2,false);
    fx.update(2.1,1);
    expect(batches(fx)).toHaveLength(2);
    for (const { geometry:g } of batches(fx)) {
      const core = g.getAttribute('aCore');
      expect(g.instanceCount).toBe(2);
      expect(core.getW(0)).toBe(1);
      expect(core.getW(1)).toBe(-1);
      expect(core.getX(1)).toBeGreaterThan(core.getZ(1));
      expect(core.getZ(0)).toBeGreaterThan(core.getX(0));
      for(const i of [0,1]) {
        expect(g.getAttribute('aAxis').getX(i)).toBeCloseTo(.6);
        expect(g.getAttribute('aAxis').getY(i)).toBeCloseTo(.8);
        expect(g.getAttribute('aEdge').getW(i)).toBeLessThanOrEqual(5*KM);
      }
    }
    fx.dispose();
  });

  it('keeps the two-draw pool bounded and ignores stale arrivals or unrelated editions',()=>{
    const { wing, reserve } = formation();
    const fx = new ConvergenceArrival('low',false,true);
    const ships=Array.from({length:2048},(_,n)=>({...wing[n%3],id:'arriving-'+n}));
    fx.arrive(reserve,ships,8+REFUSE_WAKE_SECONDS+.01,false);
    fx.update(10,1);
    expect(fx.group.visible).toBe(false);
    fx.arrive(reserve,ships,8,false);
    fx.update(8.2,1);
    expect(batches(fx)[1].geometry.instanceCount).toBe(40);
    const standard = new ConvergenceArrival('low',false);
    standard.arrive(reserve,ships,8,false);
    standard.update(8+DRIVE_WAKE_SECONDS+.01,1);
    expect(batches(standard)[0].material.defines).not.toHaveProperty('REFUSE_EXITS');
    expect(standard.group.visible).toBe(false);
    fx.dispose();
    standard.dispose();
  });
});
