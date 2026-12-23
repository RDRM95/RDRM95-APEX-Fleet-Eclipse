import { Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { WEAPONS } from '@/data/weapons';
import { KM } from '@/rendering/geometry';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation, SIM_DT } from '@/simulation/battle';

const id = 'apex_thanix_casemate';
const ships = ['alliance_aegis_command', 'alliance_titan', 'cerberus_omaha'];
describe('AU capital refits', () => {
  it('keeps the new batteries off the standard line hulls', () => {
    const equipped = Object.values(SHIP_CLASSES).filter(ship => ship.hardpoints.some(point => point.weaponId === id));
    expect(equipped.map(ship => ship.id).sort()).toEqual([...ships].sort());
    expect(WEAPONS[id].provenance.provenance).toBe('AU_MODIFIED');
  });

  it.each(ships)('%s places every live mount on a visible lens', name => {
    const mounts = SHIP_CLASSES[name].hardpoints.filter(point => point.weaponId === id);
    expect(mounts).toHaveLength(name === 'alliance_titan' ? 4 : 2);
    const { group, lengthUnits } = getShipTemplate(name);
    const detail = createRefit(name);
    group.updateMatrixWorld(true);
    detail.updateMatrixWorld(true);
    for (const { offset, facing } of mounts) {
      const origin = new Vector3(...offset).multiplyScalar(KM / 1000);
      const inward = new Vector3(-Math.sign(origin.x), 0, 0);
      const ray = new Raycaster(origin.clone().addScaledVector(inward, -lengthUnits), inward);
      const first = ray.intersectObjects([group, detail])[0];
      expect(first.object.name).toBe('refit-optics');
      expect(first.point.distanceTo(origin)).toBeLessThan(0.00001);
      expect(Math.abs(facing)).toBeGreaterThan(WEAPONS[id].arc / 2);
      expect(Math.sign(facing)).toBe(Math.sign(origin.x));
    }
  });

  it('fires only the bearing-side battery in a crossing engagement', () => {
    const sim = new BattleSimulation(buildCustomBattle({
      seed: 104, rulesId: 'prime_apex', environment: 'deep_space', startingDistanceKm: 24, maxDuration: 30,
      sideA: { faction: 'alliance', name: 'Aegis', formation: 'line_abreast', counts: { alliance_aegis_command: 1 } },
      sideB: { faction: 'reaper', name: 'Opponent', formation: 'line_abreast', counts: { reaper_capital: 1 } },
    }));
    const hull = sim.ships.find(s => s.side === 'A')!;
    for (const ship of sim.ships) {
      ship.pos = { x: ship === hull ? 0 : 10, y: 0, z: 0 };
      ship.prevPos = { ...ship.pos };
      ship.heading = { x: 0, y: 0, z: 1 };
      ship.prevHeading = { ...ship.heading };
      ship.turnRate = 0;
      sim.fleets.get(ship.fleetId)!.anchor = { ...ship.pos };
      sim.issueOrders(ship.fleetId, { order: 'hold_formation', focusFire: false });
    }
    for (let i = 0; i < 10 / SIM_DT; i++) sim.step();
    const hits: number[] = [];
    for (const event of sim.events) {
      if (event.type === 'weapon_fired' && event.shipId === hull.id && event.weaponId === id)
        hits.push(hull.weapons[event.weaponIndex].offset.x);
    }
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every(x => x > 0)).toBe(true);
  });
});
