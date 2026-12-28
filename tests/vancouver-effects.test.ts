import { expect, it } from 'vitest';
import * as T from 'three';
import { Aurora } from '@/rendering/aurora';
import { SurfaceFX } from '@/rendering/surfaceFX';
import { buildScenario } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { cityGun } from '@/simulation/vancouver';

it('shares two tower draws, changes state when a gun is lost and removes both on disposal', () => {
  const sim = new BattleSimulation(buildScenario('vancouver','canon_me3',42));
  const towers = new Aurora(sim.ships);
  const parent = new T.Group();
  parent.add(towers.group);
  expect(towers.group.children).toHaveLength(2);
  const lamps = towers.group.children[1] as T.InstancedMesh;
  expect(lamps.count).toBe(4);
  const c = new T.Color();
  lamps.getColorAt(0,c);
  expect(c.g).toBeGreaterThan(.1);
  sim.ships.find(cityGun)!.alive=false;
  towers.update(.1);
  lamps.getColorAt(0,c);
  expect(c.g).toBeLessThan(.1);
  lamps.getColorAt(1,c);
  expect(c.g).toBeGreaterThan(.1);
  towers.dispose();
  expect(parent.children).toHaveLength(0);
});

it('sweeps a path once even on skipped frames, without firing again on pause or breakup', () => {
  const scene = new SurfaceFX(true,true);
  const camera = new T.PerspectiveCamera();
  const touched:number[] = [];
  scene.onScorch = point => touched.push(point.x);
  scene.strike(new T.Vector3(0,10,0),new T.Vector3(12,0,6),1,1);
  scene.update(1.1,camera,[]);
  scene.update(2.7,camera,[]);
  expect(touched).toHaveLength(4);
  expect(touched[3]-touched[0]).toBeGreaterThan(5);
  scene.update(2.7,camera,[]);
  scene.collapse(new T.Vector3(),1,3);
  scene.strike(new T.Vector3(0,3,0),new T.Vector3(9,0,4),.48,4);
  expect(scene.update(4.5,camera,[])).toBe(0);
  expect(touched).toHaveLength(4);
  scene.dispose();
});
