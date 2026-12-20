import { Color, Group, Mesh, Raycaster, Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { instantiateShip } from '@/rendering/ships';
import { createRefit } from '@/rendering/refit';
import { animateReaperRig, captureReaperRig } from '@/rendering/reaperMotion';
import type { ShipState } from '@/simulation/types';

function fitted(id: string) {
  const ship = instantiateShip(id);
  ship.group.add(createRefit(id));
  ship.group.updateMatrixWorld(true);
  return ship;
}

// Test the foremost visible triangle. Previously the inboard eyes were
// completely buried in the hood and the central glass behind a solid cap.
function lens(group: Group, origin: Vector3, direction: Vector3) {
  const hit = new Raycaster(origin, direction).intersectObject(group, true).find((p) => p.object.visible)!;
  expect(hit.object.name).toBe('refit-optics');
  const colour = (hit.object as Mesh).geometry.getAttribute('color');
  return new Color().fromBufferAttribute(colour, hit.face!.a);
}

describe('close Reaper optics', () => {
  it.each(['reaper_capital', 'reaper_destroyer', 'harbinger'])(
    '%s exposes its lens between the shutters',
    (id) => {
      const ship = fitted(id);
      const root = ship.group.getObjectByName('reaper-model-root')!;
      const eye = root.getObjectByName('eye')!.position;
      const r = -eye.y / 0.85;
      const light = (x: number, y: number) =>
        lens(
          ship.group,
          eye
            .clone()
            .addScaledVector(new Vector3(x, y, 8), r)
            .applyMatrix4(root.matrixWorld),
          new Vector3(0, 0, -1),
        );
      const core = light(0.075, 0.064);
      expect(core.r).toBeGreaterThan(0.8);
      if (id !== 'harbinger') {
        expect(core.g).toBeLessThan(0.05);
        return;
      }
      expect(core.g).toBeGreaterThan(0.2);
      for (const x of [-0.62, -0.34, 0.34, 0.62]) {
        const gold = light(x, 0.34 - 0.1 * Math.abs(x));
        expect(gold.r).toBeGreaterThan(gold.g);
        expect(gold.g).toBeGreaterThan(gold.b * 2);
      }
    },
  );

  it('shows both pairs of Collector flank lenses in green', () => {
    const ship = fitted('collector_cruiser');
    for (const side of [-1, 1])
      for (const z of [0.1, -0.08]) {
        const colour = lens(
          ship.group,
          new Vector3(side, 0.004, z).multiplyScalar(ship.muzzle!.z / 0.3),
          new Vector3(-side, 0, 0),
        );
        expect(colour.g).toBeGreaterThan(Math.max(colour.r, colour.b));
      }
  });

  it('opens the lower fan on charge and lets it close as a rigid assembly', () => {
    const ship = fitted('reaper_destroyer');
    const rig = captureReaperRig(ship.group, 'lens');
    const state = {
      role: 'reaper_destroyer',
      vel: { x: 0, y: 0, z: 0 },
      maxSpeed: 1,
      weapons: [{ def: { kind: 'reaper_beam' }, beamRemaining: 1, cooldown: 4 }],
    } as unknown as ShipState;
    const pivots = rig.mandibles.map((part) => part.position.clone());
    const run = () => {
      for (let i = 0; i < 60; i++) animateReaperRig(rig, state, i * 0.05, 0.05);
      return rig.mandibles[2].rotation.x;
    };
    expect(run()).toBeGreaterThan(0.12);
    state.weapons[0].beamRemaining = 0;
    expect(Math.abs(run())).toBeLessThan(0.03);
    expect(rig.mandibles.map((part) => part.position)).toEqual(pivots);
  });
});
