import { expect, it } from 'vitest';
import * as THREE from 'three';
import { BattleView, type ShipVisual } from '@/rendering/battleView';
import { BreachEffects } from '@/rendering/breach';
import { KM } from '@/rendering/geometry';
import { createHullDamage, woundCount } from '@/rendering/hullDamage';
import { instantiateShip } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import type { BattleEvent } from '@/simulation/types';

interface EntryView {
  eventQueue: BattleEvent[];
  processEvents(): void;
  placeVisual(visual: ShipVisual, alpha: number): void;
  castHull(visual: ShipVisual, origin: THREE.Vector3, direction: THREE.Vector3): THREE.Vector3 | undefined;
  surfaceCasts: number;
}

it.each([
  { line: 'incoming trail', casts: 1 },
  { line: 'empty claw gap', casts: 2 },
])('places the Sovereign HADES entry, scar and delayed vent on one plate via the $line', ({ line, casts }) => {
  const config = buildCustomBattle({
    seed: 52, rulesId: 'prime_apex', startingDistanceKm: 54, maxDuration: 420,
    environment: 'deep_space', theatreLayout: 'three_dimensional',
    sideA: { name: 'Omaha', faction: 'cerberus', formation: 'capital_column', counts: { cerberus_omaha: 1 } },
    sideB: { name: 'Sovereign', faction: 'reaper', formation: 'capital_column', counts: { sovereign: 1 }, oculus: 0 },
  });
  const sim = new BattleSimulation(config);
  const ship = sim.ships.find(s => s.classId === 'sovereign')!;
  const built = instantiateShip(ship.classId), g = built.group;
  const damage = createHullDamage(built.lengthUnits, true);
  const visual: ShipVisual = { ship, built, damage, glows: [], removed: false, tinted: true, lod: 'full' };
  const camera = new THREE.PerspectiveCamera(), breaches = new BreachEffects();
  const tracks: THREE.Vector3[] = [];
  const impacts: THREE.Vector3[] = [], detonations: THREE.Vector3[] = [];
  // Run the actual event handlers and all their mesh raycasts. Only the renderer
  // and light/spark sinks are absent in this headless view.
  const view: EntryView = Object.assign(Object.create(BattleView.prototype), {
    sim, visuals: new Map([[ship.id,visual]]), breaches, rig: { camera },
    effects: {
      terminalTracer: (event: Extract<BattleEvent,{ type: 'projectile_impact' }>, at: THREE.Vector3) => {
        expect(event.trailOrigin).toBeDefined();
        tracks.push(at.clone());
      },
      impact: (p: THREE.Vector3) => impacts.push(p.clone()),
      internalDetonation: (p: THREE.Vector3) => detonations.push(p.clone()),
      barriers: { hit: () => undefined },
    },
    surfaceCasts: 0, surfaceRay: new THREE.Raycaster(), surfaceHits: [],
    tmpA: new THREE.Vector3(), tmpB: new THREE.Vector3(), tmpC: new THREE.Vector3(), tmpD: new THREE.Vector3(),
    impactOrigin: new THREE.Vector3(), tmpQ: new THREE.Quaternion(),
  });
  // As in BattleView.update, process the incoming pair against the last drawn
  // transform. At tick 49 the nominal entry lies between two forward claws.
  for (let i=0; i<48; i++) sim.step();
  view.placeVisual(visual,1);
  sim.step();
  const index = sim.events.findIndex(e => e.type === 'projectile_impact' && e.targetId === ship.id && e.weaponId === 'cerberus_hades_spinal');
  const strike = sim.events[index];
  if (strike?.type !== 'projectile_impact') throw new Error('Missing HADES entry in seed 52 at tick 49');
  expect(sim.events[index+1]?.type).toBe('hades_detonation');
  const initial = new THREE.Vector3(strike.pos.x,strike.pos.y,strike.pos.z).multiplyScalar(KM);
  const local = g.worldToLocal(initial.clone()).multiply(g.scale);
  expect(local.z).toBeGreaterThan(.45*built.lengthUnits);
  const axis = new THREE.Vector3(0,0,.45*built.lengthUnits);
  const out = local.clone().sub(axis).normalize();
  const gap = axis.clone().addScaledVector(out,.8*built.lengthUnits);
  expect(view.castHull(visual,gap.clone(),out.clone().negate())).toBeUndefined();
  view.surfaceCasts = 0;
  view.eventQueue = sim.events.slice(index,index+2);
  // A nominal point between the claws need not mean an empty incoming line.
  // Exercise the real trail unchanged, then the known empty ray above.
  if (line === 'empty claw gap') {
    const origin = gap.applyQuaternion(g.quaternion).add(g.position).divideScalar(KM);
    view.eventQueue[0] = { ...strike, trailOrigin: { x:origin.x, y:origin.y, z:origin.z } };
  }
  view.processEvents();
  expect(impacts).toHaveLength(1);
  expect(tracks).toHaveLength(1);
  expect(detonations).toHaveLength(1);
  const at = impacts[0];
  expect(tracks[0].distanceTo(at)).toBeLessThan(1e-5);
  expect(at.distanceTo(initial)).toBeGreaterThan(.1);
  // Independently verify a real triangle lies at the chosen contact.
  const inward = g.position.clone().sub(at).normalize();
  const ray = new THREE.Raycaster(at.clone().addScaledVector(inward,-.01),inward,0,.02);
  expect(ray.intersectObjects(visual.plating!,false).some(hit => hit.point.distanceTo(at) < .001)).toBe(true);
  const w = damage.uniforms.uWounds.value[0];
  const wound = new THREE.Vector3(w.x,w.y,w.z).applyQuaternion(g.quaternion).add(g.position);
  expect(woundCount(damage)).toBe(1);
  expect(wound.distanceTo(at)).toBeLessThan(1e-5);
  expect(detonations[0].distanceTo(at)).toBeLessThan(1e-5);
  // The internal event must reuse the projected entry. Only the empty
  // incoming line needs a second cast to reach the carapace.
  expect(view.surfaceCasts).toBe(casts);
  breaches.update(.25,camera);
  const geometry = breaches.mesh.geometry;
  const vent = Array.from({ length: geometry.instanceCount }, (_,i) => i)
    .find(i => geometry.getAttribute('style').getX(i) === 3);
  expect(vent).toBeDefined();
  expect(new THREE.Vector3().fromBufferAttribute(geometry.getAttribute('contact'),vent!).distanceTo(at)).toBeLessThan(1e-4);
  breaches.dispose();
});
