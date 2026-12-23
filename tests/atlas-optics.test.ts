import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CameraRig } from '@/rendering/cameras';
import { COCKPIT_FOV } from '@/rendering/cockpit';
import { cycle, GRADES, gradeOf, LENSES, lensOf, type Lens } from '@/rendering/optics';

const subject = { id:'test', size:20, position:new Vector3(), velocity:new Vector3(), heading:new Vector3(0,0,1) };
const settle = (rig:CameraRig) => {
  for (let i=0; i<40; i++) rig.update(.1, { subject, fleetCentre:subject.position });
  rig.camera.updateMatrixWorld(true);
};
const ends = (rig:CameraRig) => [-10,10].map(z => new Vector3(0,0,z).project(rig.camera));

describe('exterior lens', () => {
  it('upgrades missing preferences and cycles back to the clean view', () => {
    expect(lensOf()).toBe('action');
    expect(gradeOf()).toBe('clean');
    expect(cycle(GRADES,'ember')).toBe('clean');
    expect(cycle(LENSES,'close')).toBe('wide');
  });

  for (const aspect of [4/3,16/9,21/9]) it('protects both ends of the hull at '+aspect, () => {
    for (const lens of Object.keys(LENSES) as Lens[]) {
      for (const pitch of [.15,.6,1.3,-.6,-1.3]) for (let i=0;i<=16;i++) {
        const rig = new CameraRig(aspect);
        rig.lens = lens;
        rig.setMode('follow');
        rig.yaw = Math.PI*i/16;
        rig.pitch = pitch;
        settle(rig);
        for (const p of ends(rig)) expect(Math.max(Math.abs(p.x),Math.abs(p.y))).toBeLessThan(.9);
      }
    }
  });

  it('enlarges a broadside, retains manual close-ups and leaves the seat calibrated', () => {
    const rig = new CameraRig(16/9);
    rig.setMode('follow');
    rig.yaw = Math.PI/2;
    const width = (lens:Lens) => {
      rig.lens = lens;
      settle(rig);
      const [a,b] = ends(rig);
      return Math.abs(a.x-b.x)/2;
    };
    const wide = width('wide');
    expect(width('action')).toBeGreaterThan(wide*1.26);
    expect(width('close')).toBeGreaterThan(wide*1.54);
    rig.distance = 160;
    expect(width('close')).toBeGreaterThan(1);
    rig.setMode('cockpit');
    settle(rig);
    expect(rig.camera.fov).toBeCloseTo(COCKPIT_FOV);
  });
});
