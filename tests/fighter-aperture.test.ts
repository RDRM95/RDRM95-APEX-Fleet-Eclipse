import { describe, expect, it, vi } from 'vitest';
import { Vector3 } from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import { CameraRig } from '@/rendering/cameras';
import { cockpitStyle, seatFor } from '@/rendering/cockpit';
import { createRefit } from '@/rendering/refit';
import { fitCanopySeat, readHull } from '@/rendering/seatFit';
import { getShipTemplate, hasModel } from '@/rendering/ships';

const pilots = Object.entries(SHIP_CLASSES).filter(([id, c]) =>
  hasModel(id) && cockpitStyle(c.role, c.faction) === 'canopy');

describe('fighter cockpit sight lines', () => {
  it.each(pilots)('%s has clear glass around the sight even with close-range fittings', (id, cls) => {
    const { group, lengthUnits: length } = getShipTemplate(id);
    const hull = readHull(group, length);
    const fittings = readHull(createRefit(id), length);
    const table = seatFor(cls.role, cls.faction);
    const seat = fitCanopySeat(hull, length, table);
    expect(seat.forward).toBe(table.forward);
    expect(seat.up).toBeLessThan(.15);
    const eye = new Vector3(0, seat.up * length, seat.forward * length);
    // Start at the eye so clipping cannot hide a blocked ray. The nose should
    // still be visible farther down, below this band of unobstructed glass.
    for (let yaw = -35; yaw <= 35; yaw += 5) {
      for (let pitch = -8; pitch <= 8; pitch += 4) {
        const direction = new Vector3(Math.tan(yaw * Math.PI / 180), Math.tan(pitch * Math.PI / 180), 1).normalize();
        expect(hull.blocked(eye, direction), `hull at ${yaw}, ${pitch}`).toBe(false);
        expect(fittings.blocked(eye, direction), `refit at ${yaw}, ${pitch}`).toBe(false);
      }
    }
    if (id === 'alliance_fighter') {
      expect(seat).toEqual(table);
      expect(hull.blocked(eye, new Vector3(0, -.5, 1).normalize())).toBe(true);
    }
  });

  it('an impact can shake the view without displacing the eye through the fuselage', () => {
    const rig = new CameraRig(16 / 9);
    const subject = { id: 'fighter', heading: new Vector3(0, 0, 1), up: new Vector3(1, 0, 0),
      position: new Vector3(17, -135, 28), velocity: new Vector3(), size: .36, seat: seatFor('fighter', 'alliance') };
    const step = () => rig.update(1 / 60, { subject, fleetCentre: new Vector3() });
    rig.setMode('cockpit');
    step();
    const eye = rig.camera.position.clone();
    const random = vi.spyOn(Math, 'random').mockReturnValue(.99);
    try {
      rig.addShake(1);
      step();
      expect(rig.camera.position.distanceTo(eye)).toBeLessThan(1e-9);
      const kick = rig.camera.getWorldDirection(new Vector3()).angleTo(subject.heading);
      expect(kick).toBeGreaterThan(0);
      expect(kick).toBeLessThan(.01);
      for (let i = 0; i < 30; i++) step();
      expect(rig.camera.getWorldDirection(new Vector3()).dot(subject.heading)).toBeCloseTo(1, 7);
    } finally {
      random.mockRestore();
    }
  });
});
