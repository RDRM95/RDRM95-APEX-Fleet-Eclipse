import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BeamContactPose } from '@/rendering/beamContactPose';
import { KM } from '@/rendering/geometry';
import { BattleView } from '@/rendering/battleView';

const fixture = () => {
  const mount = { beamHit: true, beamLocalHit: { x: .13, y: -.08, z: .7 }, beamRemaining: 2.8, beamTargetId: 'victim' };
  const frame = new THREE.Group();
  frame.position.set(100, -20, 500);
  frame.scale.setScalar(.04);
  const end = new THREE.Vector3(120, 50, 530);
  return { pose: new BeamContactPose(), mount, frame, end };
};

describe('Attachment of a resolved beam', () => {
  it('follows the drawn pose without applying asset scale twice or moving the shot in simulation', () => {
    const { pose, mount, frame, end } = fixture();
    const before = structuredClone(mount);
    pose.place(mount, 1, frame, false, end);
    expect(end.distanceTo(new THREE.Vector3(.13,-.08,.7).multiplyScalar(KM).add(frame.position))).toBeLessThan(1e-9);
    const local = new THREE.Vector3(.3, .1, 5);
    pose.pin(mount, 1, local);
    local.setScalar(0); // reused intersection scratch space
    frame.rotation.y = Math.PI / 2;
    frame.position.set(160, -24, 499);
    pose.place(mount, 1, frame, false, end);
    expect(end.distanceTo(new THREE.Vector3(165, -23.9, 498.7))).toBeLessThan(1e-9);
    expect(mount).toEqual(before);
    mount.beamRemaining -= .05;
    pose.place(mount, 1.05, frame, false, end);
    expect(end.x).toBeCloseTo(165);
    pose.place({ ...mount }, 1.05, frame, false, end);
    expect(end.x).toBeCloseTo(160 + .7 * KM);
  });

  it('never moves a miss, invisible target or unresolved endpoint onto a previous wound', () => {
    const { pose, mount, frame, end } = fixture();
    const world = end.clone();
    pose.pin(mount, 1, new THREE.Vector3());
    mount.beamHit = false;
    pose.place(mount, 1, frame, false, end);
    mount.beamHit = true;
    pose.place(mount, 1, undefined, false, end);
    pose.place({ ...mount, beamLocalHit: undefined }, 1, frame, false, end);
    expect(end).toEqual(world);
    pose.place(mount, 1, frame, false, end);
    expect(end.x).toBeCloseTo(frame.position.x + .13 * KM);
  });

  it.each(['shield', 'victim', 'point', 'burst', 'scene'])('invalidates the old mark on a change of %s', reason => {
    const { pose, mount, frame, end } = fixture();
    pose.pin(mount, 1, new THREE.Vector3());
    if (reason === 'victim') mount.beamTargetId = 'replacement';
    if (reason === 'point') mount.beamLocalHit.x += .05; // worker rewrites the vector
    if (reason === 'scene') pose.clear();
    const time = reason === 'burst' ? 5 : 1;
    pose.place(mount, time, frame, reason === 'shield', end);
    expect(end.x).toBeCloseTo(frame.position.x + mount.beamLocalHit.x * KM);
    pose.place(mount, time, frame, false, end);
    expect(end.x).toBeCloseTo(frame.position.x + mount.beamLocalHit.x * KM);
  });
});

it('aligns a delayed impact with the recorded wake after a shooter moves', () => {
  const launch = { x: 0, y: 2, z: 3 };
  const shooter = { pos: { x: 8, y: 9, z: 4 }, weapons: [] };
  const target = { id: 'target', pos: {x: 1, y: 2, z: 3}, vel: { x: 0, y: 0, z: 0 } };
  let incident: number[] | undefined, incoming: number[] | undefined;
  const view = Object.assign(Object.create(BattleView.prototype), {
    sim: { getShip: (id: string) => id === 'target' ? target : shooter },
    visuals: new Map([['target', { built: { group: new THREE.Group(), lengthUnits: 1 } }]]),
    eventQueue: [{ type: 'projectile_impact', shipId: 'ship', targetId: 'target', pos: target.pos,
      damageType: 'kinetic', trailOrigin: launch, barrierDamage: 0, hullDamage: 2 }],
    tmpD: new THREE.Vector3(), impactOrigin: new THREE.Vector3(),
    noteBlow() {}, breaches: { impact() {} },
    woundAt(...args: unknown[]) { incident = (args[4] as THREE.Vector3).toArray(); },
    effects: {
      terminalTracer() {},
      impact(...args: unknown[]) { incoming = (args[7] as THREE.Vector3).toArray(); },
    },
  });
  view.processEvents();
  expect(incident).toEqual([1, 0, 0]);
  expect(incoming).toEqual([0, 2 * KM, 3 * KM]);
});
