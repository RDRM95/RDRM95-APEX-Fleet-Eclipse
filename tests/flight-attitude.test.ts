import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SIM_DT } from '@/simulation/battle';
import type { ShipState } from '@/simulation/types';
import { attitudeOffset, drawnUp, hullAttitude, turnBank } from '@/rendering/attitude';
import { animateReaperRig, captureReaperRig } from '@/rendering/reaperMotion';
import { CameraRig, type CameraSubject } from '@/rendering/cameras';
import { InstancedFleet } from '@/rendering/instancedFleet';
import { buildPlume, plumeMaterial } from '@/rendering/plumes';

const vector = (x = 0, y = 0, z = 0) => new THREE.Vector3(x, y, z);
const nose = (bearing: number) => vector(Math.sin(bearing), 0, Math.cos(bearing));
const aircraft = (role: ShipState['role'] = 'fighter'): ShipState => ({
  role, id: 'flight-1', faction: 'alliance', classId: 'alliance_fighter', alive: true,
  pos: vector(), prevPos: vector(), prevHeading: nose(0), heading: nose(0), vel: nose(0), maxSpeed: 1, turnRate: 1.6,
} as unknown as ShipState);
const turn = (s: ShipState, sign = 1) => {
  s.heading = nose(sign * s.turnRate * SIM_DT);
  s.vel = s.heading;
};
const sample = (s: ShipState, t: number, alpha = 1) => turnBank(s, s.heading.x, s.heading.z, t, alpha);

describe('banked flight', () => {
  it('a full pass rolls in over several frames and recovers smoothly even through a reversal', () => {
    const s = aircraft();
    expect(sample(s, 0)).toBe(0);
    turn(s);
    const first = sample(s, .05), peak = sample(s, .5);
    expect(first).toBeLessThan(0);
    expect(first).toBeGreaterThan(-.2);
    expect(peak).toBeLessThan(-1);
    turn(s, -1);
    expect(sample(s, .5)).toBe(peak);
    expect(sample(s, .55)).toBeLessThan(-.7);
    expect(sample(s, 1)).toBeGreaterThan(1);
    turn(s, 0);
    expect(Math.abs(sample(s, 1.8))).toBeLessThan(THREE.MathUtils.degToRad(.05));
  });

  it('slower, heavier hulls roll less and fixed defences remain upright', () => {
    const demand = (role: ShipState['role']) => {
      const s = aircraft(role);
      sample(s, 0);
      turn(s);
      return Math.abs(sample(s, .5));
    };
    expect(demand('frigate')).toBeGreaterThan(.18);
    expect(demand('fighter')).toBeGreaterThan(4 * demand('frigate'));
    expect(demand('frigate')).toBeGreaterThan(demand('cruiser'));
    expect(demand('reaper_destroyer')).toBeGreaterThan(demand('reaper_capital'));
    expect(demand('carrier')).toBeLessThan(.02);
    expect(demand('dreadnought')).toBeLessThan(.01);
    const defence = aircraft('frigate');
    turn(defence);
    defence.maxSpeed = 0;
    expect(sample(defence, 2)).toBe(0);
  });

  it('produces the same response over one coarse frame and six interpolation samples', () => {
    const once = aircraft(), interpolated = aircraft();
    for (const s of [once, interpolated]) { sample(s, 0); turn(s); }
    for (let i = 1; i <= 6; i++) sample(interpolated, SIM_DT, i / 6);
    expect(sample(once, SIM_DT)).toBeCloseTo(sample(interpolated, SIM_DT), 10);
  });

  it('the chase subject and a batched fighter have the same up with no simulation edits', () => {
    const s = aircraft();
    sample(s, 0); turn(s);
    const fleet = new InstancedFleet();
    const before = JSON.stringify(s);
    const r = .6;
    const h = nose(0).lerp(nose(s.turnRate * SIM_DT), r).normalize();
    const up = drawnUp(s, h, .3, vector(), r);
    const q = hullAttitude(h, new THREE.Quaternion());
    q.multiply(attitudeOffset(s, .3, turnBank(s, h.x, h.z, .3, r))!);
    expect(vector(0, 1, 0).applyQuaternion(q).distanceTo(up)).toBeLessThan(1e-6);
    fleet.begin([s], .3);
    fleet.add(s, r, 'full');
    fleet.end();
    const m = new THREE.Matrix4();
    const part = fleet.group.children.find(e => e.visible) as THREE.InstancedMesh;
    part.getMatrixAt(0, m);
    expect(vector(0, 1, 0).transformDirection(m).distanceTo(up)).toBeLessThan(1e-6);
    expect(JSON.stringify(s)).toEqual(before);
    fleet.dispose();
  });

  it('the tail camera rolls partway, follow tracks steep climbs, and the fleet view resets upright', () => {
    const rig = new CameraRig(16 / 9);
    const subject: CameraSubject = { id: 'pilot', role: 'fighter', heading: nose(0), velocity: nose(0), position: vector(), size: .36,
      up: vector(0, 1, 0).applyAxisAngle(nose(0), 1.1) };
    const fly = () => {
      for (let i = 0; i < 240; i++) rig.update(1 / 60, { subject, fleetCentre: vector() });
      rig.camera.updateMatrixWorld();
    };
    rig.setMode('chase');
    fly();
    const lean = rig.camera.up.angleTo(vector(0, 1, 0));
    expect(lean).toBeGreaterThan(.3);
    expect(lean).toBeLessThan(.6);
    expect(rig.camera.position.length()).toBeLessThan(subject.size * 3.5);
    expect(rig.camera.near).toBeLessThan(.03);
    expect(Math.abs(subject.position.clone().project(rig.camera).y)).toBeLessThan(.55);
    rig.setMode('follow');
    subject.heading = vector(0, .95, .31).normalize();
    subject.up = vector(0, .31, -.95).normalize();
    fly();
    expect(rig.camera.position.dot(subject.heading)).toBeLessThan(-subject.size * 4);
    rig.setMode('tactical');
    expect(rig.camera.up).toEqual(vector(0, 1, 0));
  });

  it.each([1, -1])('holds the cockpit and tail camera through a vertical loop (%i)', sign => {
    const s = aircraft();
    const chase = new CameraRig(16 / 9);
    chase.setMode('chase');
    let previous = vector(0, 1, 0);
    const camQ = new THREE.Quaternion();
    for (let i = -60; i <= 180; i++) {
      // Reach vertical exactly, reverse bearing, then roll out on the opposite heading.
      const pitch = THREE.MathUtils.degToRad(Math.min(180, Math.max(0, i * 3))) * sign;
      s.prevHeading = s.heading;
      const h = vector(0, Math.sin(pitch), Math.cos(pitch));
      s.heading = s.vel = h;
      const up = drawnUp(s, h, 4 + i * SIM_DT, vector());
      expect(previous.angleTo(up)).toBeLessThan(.18);
      const subject = { id: s.id, role: s.role, position: vector(), heading: h, velocity: h, up, size: .36 };
      chase.update(SIM_DT, { subject, fleetCentre: vector() });
      if (i > 0) expect(chase.camera.quaternion.angleTo(camQ)).toBeLessThan(.35);
      camQ.copy(chase.camera.quaternion);
      previous = up;
    }
    expect(previous.y).toBeGreaterThan(.999);
  });

  it('gathers the inside Reaper limb and eases the flare without snapping a joint', () => {
    const root = new THREE.Group();
    for (const side of [-1, 1]) {
      const pivot = new THREE.Group();
      pivot.userData = { reaperRig: 'shoulder', side, hinge: [1, 0, 0] };
      root.add(pivot);
    }
    const a = captureReaperRig(root, 'reaper');
    const b = captureReaperRig(root.clone(), 'reaper');
    const s = aircraft('reaper_destroyer');
    s.weapons = [{ beamRemaining: 1, cooldown: .2, def: { kind: 'reaper_beam' } }] as ShipState['weapons'];
    const straight = { ...s };
    turn(s);
    for (let i = 0; i < 30; i++) {
      animateReaperRig(a, s, i * SIM_DT, SIM_DT);
      animateReaperRig(b, straight, i * SIM_DT, SIM_DT);
      if (!i) expect(a.flare).toBeLessThan(.35);
    }
    expect(a.flare).toBeGreaterThan(.99);
    expect(a.shoulders[1].quaternion.angleTo(b.shoulders[1].quaternion)).toBeGreaterThan(.04);
    expect(a.shoulders[0].quaternion.angleTo(b.shoulders[0].quaternion)).toBeLessThan(1e-6);
    expect(root.position.length()).toBe(0);
  });

  it('a bank sweeps trailing light without passing its bend to another ship sharing the material', () => {
    const material = plumeMaterial(0x5fb8ff, true);
    const engine = () => buildPlume([vector(0, 0, -.25)], [.08], material, { seconds: 3 });
    const a = engine(), b = engine();
    a.userData.bank = -.9;
    const draw = (m: THREE.Mesh) => (m.onBeforeRender as unknown as () => void)();
    draw(a);
    const sweep: THREE.Vector2 = material.uniforms.uSweep.value;
    expect(sweep.length()).toBeGreaterThan(.03);
    expect(sweep.clone().rotateAround(new THREE.Vector2(), -.9).y).toBeCloseTo(0);
    draw(b);
    expect(sweep.length()).toBe(0);
    a.geometry.dispose(); b.geometry.dispose(); material.dispose();
  });
});
