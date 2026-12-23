import { describe, expect, it } from 'vitest';
import { PerspectiveCamera, Vector3 } from 'three';
import { TacticalOverlay } from '@/ui/overlay';
import { layoutLabels } from '@/ui/labelLayout';
import { v3, type Vec3 } from '@/core/vec3';
import type { BattleView } from '@/rendering/battleView';
import type { ShipState } from '@/simulation/types';

function fixture(count: number) {
  const camera = new PerspectiveCamera(50, 16 / 9, 1, 600000);
  const text: string[] = [];
  const noop = () => {};
  const ctx = {
    beginPath: noop, moveTo: noop, lineTo: noop, stroke: noop, closePath: noop, setLineDash: noop,
    clearRect: noop, fillRect: noop, strokeRect: noop, measureText: (s: string) => ({ width: s.length * 7 }),
    fillText: (s: string) => text.push(s),
  };
  const overlay = new TacticalOverlay({ getContext: () => ctx } as unknown as HTMLCanvasElement);
  const ships = Array.from({ length: count }, (_, i) => {
    const side = i % 2 ? 'B' : 'A', faction = side === 'A' ? 'alliance' : 'reaper';
    const pos = v3((i % 23 - 11) * 1.25, (i % 13 - 6) * 1.5, 0);
    return { id: String(i), name: 'Vessel ' + i, alive: true, escaped: false, pos, prevPos: { ...pos },
      side, fleetId: side, faction, lengthKm: .4, role: 'frigate', weapons: [],
      hull: 200, maxHull: 200, barriers: 80, maxBarriers: 80 } as unknown as ShipState;
  });
  const sim = { config: { perspectiveSide: 'A' }, ships, getShip: (id: string) => ships[Number(id)],
    fleets: new Map([['A', { spec: { name: 'Alliance line', side: 'A', faction: 'alliance' } }],
      ['B', { spec: { name: 'Reaper line', side: 'B', faction: 'reaper' } }]]) };
  const view = {
    sim, rig: { camera }, alpha: 1, selectedIds: new Set<string>(),
    project(p: Vec3, w: number, h: number) {
      const v = new Vector3(p.x, p.y, p.z).multiplyScalar(10);
      const depth = v.distanceTo(camera.position);
      v.project(camera);
      if (v.z > 1) return;
      return { x: (1 + v.x) * w / 2, y: (1 - v.y) * h / 2, depth };
    },
  };
  const draw = (distance: number, w = 1280, h = 720) => {
    text.length = 0;
    camera.position.z = distance;
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    camera.updateMatrixWorld();
    overlay.draw(view as unknown as BattleView, w, h, 'tactical');
    return { ...overlay.drawStats, text: [...text] };
  };
  return { draw, view, camera, ships, overlay };
}

describe('camera-aware tactical contacts', () => {
  it('resolves nearby hulls, including optical zoom, and holds the transition across small changes', () => {
    const { draw, camera } = fixture(48);
    expect(draw(1800)).toMatchObject({ fleetLabels: 2, shipProjections: 0 });
    expect(draw(1150).shipLabels).toBeGreaterThan(0);
    expect(draw(1290).shipLabels).toBeGreaterThan(0);
    expect(draw(1450).fleetLabels).toBe(2);
    expect(draw(1290).fleetLabels).toBe(2);
    camera.zoom = 2;
    expect(draw(1800).shipLabels).toBeGreaterThan(0);
  });

  it('mixes fleet and ship detail on the interpolated frame and keeps a visible wing when the centroid is off screen', () => {
    const { draw, view, ships } = fixture(6);
    for (const ship of ships) {
      ship.pos = v3(ship.side === 'A' ? -5 : 20, 0, ship.side === 'A' ? 120 : 0);
      ship.prevPos = v3(ship.pos.x, 0, 0);
    }
    ships[1].pos.x = 1000;
    view.alpha = 0;
    expect(draw(1800).fleetLabels).toBe(2);
    view.alpha = 1;
    const mixed = draw(1800);
    expect(mixed.fleetLabels).toBe(1);
    expect(mixed.shipLabels).toBeGreaterThan(0);
    expect(mixed.text.some(x => x.includes('REAPER LINE · 3 SHIPS'))).toBe(true);
  });

  it('keeps selected fighters, current counts and the narrow-screen budget at 12,000 contacts', () => {
    const { draw, view, ships } = fixture(12000);
    ships[0].role = 'fighter';
    ships[0].name = 'Golden Kestrel';
    ships[0].pos = v3();
    ships[2].escaped = true;
    ships[4].alive = false;
    view.selectedIds.add('0');
    const far = draw(4800);
    expect(far).toMatchObject({ liveShips: 11998, shipProjections: 1, fleetLabels: 2 });
    expect(far.text).toContain('ALLIANCE LINE · 5998 SHIPS');
    expect(far.text).toContain('ALLIANCE · GOLDEN KESTREL');
    const near = draw(160, 480, 270);
    expect(near.text).toContain('ALLIANCE · GOLDEN KESTREL');
    expect(near.shipLabels).toBeGreaterThan(1);
    expect(near.shipLabels).toBeLessThanOrEqual(4);
    expect(near.shipProjections).toBeLessThanOrEqual(9);
  });

  it('respects explicit detail choices independently of distance', () => {
    const { draw, overlay } = fixture(192);
    overlay.detail = 'ships';
    expect(draw(8000).shipProjections).toBe(192);
    overlay.detail = 'fleets';
    expect(draw(180)).toMatchObject({ fleetLabels: 2, shipProjections: 0 });
  });

  it('flips an edge tag above the hull instead of covering its reticle', () => {
    const [tag] = layoutLabels([{ id: 'a', x: 80, y: 325, width: 110, height: 20, priority: 1,
      marker: { x: 135, y: 304, radius: 12 } }], 640, 320);
    expect(tag.y + tag.height).toBeLessThan(292);
  });
});
