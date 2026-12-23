import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { CameraRig } from '@/rendering/cameras';
import type { BattleView } from '@/rendering/battleView';
import { TacticalOverlay } from '@/ui/overlay';
import { summariseFleetLabels } from '@/ui/fleetLabels';
import { v3, type Vec3 } from '@/core/vec3';

describe('moving camera annotations', () => {
  it('takes a centroid of the displayed survivors, including arrivals with no previous pose', () => {
    const m = { fleetId: 'line', alive: true, escaped: false };
    const members = [
      { ...m, prevPos: v3(4,-6,10), pos: v3(12,6,-14) },
      { ...m, pos: v3(8,3,2) },
      { ...m, alive: false, prevPos: v3(0,1,1), pos: v3(102,3,4) },
    ];
    const before = structuredClone(members);
    expect(summariseFleetLabels(members, .25)).toEqual([{ fleetId: 'line', count: 2, position: v3(7,0,3) }]);
    expect(summariseFleetLabels(members, 1)).toEqual(summariseFleetLabels(members));
    expect(members).toEqual(before);
  });

  for (const detail of ['ships', 'fleets'] as const) {
    it('keeps the ' + detail + ' label attached through fractional frames and step boundaries', () => {
      const width = 800, height = 450, rig = new CameraRig(width / height);
      rig.setMode('follow');
      rig.yaw = 1;
      const motion = new Vector3(.027, -.012, .093);
      const at = (time: number) => new Vector3(1, 0, -8).addScaledVector(motion, time);
      const ship = { id: 's1', fleetId: 'line', name: 'Arcadia', faction: 'alliance', role: 'frigate', side: 'A',
        alive: true, escaped: false, prevPos: at(0), pos: at(1), hull: 100, maxHull: 100, barriers: 80, maxBarriers: 100 };
      const subject = { id: ship.id, size: 2, velocity: motion.clone(), heading: motion.clone().normalize(), position: at(0) };
      const update = { subject, fleetCentre: new Vector3() };
      for (let i = 0; i < 90; i++) rig.update(.05, update);
      const noop = () => {};
      const text: { x: number; y: number }[] = [];
      const ctx = {
        beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, closePath: noop, setLineDash: noop,
        clearRect: noop, fillRect: noop, strokeRect: noop, measureText: () => ({ width: 100 }),
        fillText: (_s: string, x: number, y: number) => text.push({ x, y }),
      };
      const overlay = new TacticalOverlay({ getContext: () => ctx } as unknown as HTMLCanvasElement);
      overlay.detail = detail;
      const view = {
        alpha: 0, selectedIds: new Set(detail === 'ships' ? [ship.id] : []),
        sim: {
          config: { perspectiveSide: 'A' }, ships: [ship], getShip: () => ship,
          fleets: new Map([[ship.fleetId, { spec: { faction: ship.faction, side: ship.side, name: 'Line' } }]]),
        },
        project: (p: Vec3) => {
          const v = new Vector3(p.x, p.y, p.z).multiplyScalar(10).project(rig.camera);
          return { x: (1 + v.x) * width / 2, y: (1 - v.y) * height / 2, depth: 8 };
        },
      };
      for (let step = 0; step < 3; step++) {
        ship.prevPos = at(step);
        ship.pos = at(step + 1);
        for (const alpha of [0, .13, .41, .87, .99, 1]) {
          view.alpha = alpha;
          subject.position = at(step + alpha).multiplyScalar(10);
          rig.update(.008, update);
          rig.camera.updateMatrixWorld();
          const centre = view.project(at(step + alpha));
          text.length = 0;
          overlay.draw(view as unknown as BattleView, width, height, 'follow');
          expect(text).toHaveLength(1);
          expect(text[0].x).toBeCloseTo(centre.x, 6);
          expect(text[0].y).toBeCloseTo(centre.y + (detail === 'ships' ? 24 : 23.5), 6);
        }
      }
    });
  }
});
