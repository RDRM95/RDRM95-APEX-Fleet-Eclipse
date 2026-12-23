import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import { CameraRig } from '@/rendering/cameras';
import { cockpitStyle, seatFor } from '@/rendering/cockpit';
import { createRefit } from '@/rendering/refit';
import { fitCanopySeat, readHull } from '@/rendering/seatFit';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { canopyFrame } from '@/ui/screens/flightGlass';

const crewed = Object.entries(SHIP_CLASSES).filter(([id, c]) =>
  hasModel(id) && cockpitStyle(c.role,c.faction) === 'canopy');

describe('fighter window clearance', () => {
  it.each(crewed)('%s keeps the sight above both the body and the close fittings during a bank', (id,c) => {
    const { group, lengthUnits: size } = getShipTemplate(id);
    const hull = readHull(group,size);
    const detail = readHull(createRefit(id),size);
    const seat = fitCanopySeat(hull,size,seatFor(c.role,c.faction));
    const subject = { id, role: c.role, heading: new T.Vector3(0,0,1), up: new T.Vector3(0,1,0),
      position: new T.Vector3(), velocity: new T.Vector3(), size, seat };
    const context = { subject, fleetCentre: new T.Vector3() };
    for (const aspect of [9/16,16/9,32/9]) {
      const rig = new CameraRig(aspect);
      rig.setMode('cockpit');
      for (const turn of [-1,-.5,0,.5,1]) {
        subject.up.set(0,1,0);
        rig.glance(turn,-1);
        rig.update(2,context);
        // The cockpit camera eases the horizon. For this single frame
        // the hull is already banked and the picture is still catching up.
        const roll = new T.Quaternion().setFromAxisAngle(subject.heading,turn <= 0 ? -.76 : .76);
        subject.up.applyQuaternion(roll);
        rig.update(1/60,context);
        expect(rig.camera.near).toBeLessThan(.01*size);
        const inverse = roll.invert();
        const eye = rig.camera.position.clone().applyQuaternion(inverse);
        for (const x of [-.02,0,.02]) {
          const ray = new T.Vector3(x,-.02,.5).applyMatrix4(rig.camera.projectionMatrixInverse)
            .normalize().applyQuaternion(rig.camera.quaternion).applyQuaternion(inverse);
          expect(hull.blocked(eye,ray), 'blocked by hull on turn '+turn).toBe(false);
          expect(detail.blocked(eye,ray), 'blocked by refit on turn '+turn).toBe(false);
        }
      }
    }
  });

  it('has a different bow frame for each piloted class', () => {
    const shapes = crewed.map(([id,c]) => canopyFrame(c.faction,id==='alliance_interceptor'));
    expect(new Set(shapes).size).toBe(shapes.length);
  });
});
