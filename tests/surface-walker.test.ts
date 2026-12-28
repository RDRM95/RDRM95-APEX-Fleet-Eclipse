import { expect, it } from 'vitest';
import { Mesh, Vector3 } from 'three';
import { instantiateShip, type BuiltShip } from '@/rendering/ships';
import { poseWalker } from '@/rendering/surfaceWalker';
import { walkerBeat, walkerBeatSeconds } from '@/rendering/stride';

/** Identify contact by the actual lowest vertex of each visible claw. */
function feet(built: BuiltShip) {
  const points: Vector3[] = [];
  built.group.updateMatrixWorld();
  built.group.traverseVisible(part => {
    if (!(part instanceof Mesh) || part.name !== 'reaper-claw') return;
    const p = part.geometry.getAttribute('position');
    const v = new Vector3(), low = new Vector3(0, Infinity, 0);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld);
      if (v.y < low.y) low.copy(v);
    }
    points.push(low);
  });
  return points.slice(-4);
}

it.each(['reaper_capital', 'reaper_destroyer'] as const)('%s transfers its weight between planted pairs without sliding', role => {
  const built = instantiateShip(role);
  const heading = { x: .6, y: 0, z: -.8 };
  const speed = role === 'reaper_capital' ? .025 : .012;
  const vel = {x: heading.x * speed, y: 0, z: heading.z * speed};
  const ship = {role, id: 'ground-1', vel, heading, prevHeading: heading};
  const period = walkerBeatSeconds(ship);
  const at = (beat: number) => {
    const t = (beat - walkerBeat(ship, 0)) * period;
    built.group.position.set(t * vel.x * 10, built.lengthUnits * .44, t * vel.z * 10);
    poseWalker(ship, built, t, 1);
    return feet(built);
  };
  const strike = at(2), swing = at(2.58), opposite = at(3), returnSwing = at(3.58);
  expect(strike).toHaveLength(4);
  const pinned = (p: Vector3) => Math.abs(p.y) < .0001;
  expect(strike.every(pinned)).toBe(true);
  expect(opposite.every(pinned)).toBe(true);
  expect(swing.filter(pinned)).toHaveLength(2);
  expect(returnSwing.filter(pinned)).toHaveLength(2);
  for (let i = 0; i < 4; i++) {
    const support = pinned(swing[i]);
    expect(pinned(returnSwing[i])).toBe(!support);
    const delta = support ? strike[i].distanceTo(swing[i]) : opposite[i].distanceTo(returnSwing[i]);
    expect(delta).toBeLessThan(.0002);
    expect((support ? returnSwing[i] : swing[i]).y).toBeGreaterThan(built.lengthUnits * .03);
  }
  expect(built.group.scale.toArray()).toEqual([1, 1, 1]);
});
