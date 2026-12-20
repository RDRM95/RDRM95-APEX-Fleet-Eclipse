import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { hullAttitude } from '@/rendering/attitude';
import { worldHullContact } from '@/simulation/impactGeometry';
import type { ShipState } from '@/simulation/types';

/**
 * Owner's request, 7 Dec 2026: "improve movements".
 *
 * A hull was drawn at the shortest turn from "ahead" to its heading. For a heading near astern that turn is about
 * whichever axis happens to be nearest, so a hull heading away and climbing a little was drawn on its back and its
 * neighbour a degree to port of it upright: fleets rolled as they came about, and from a bridge the planet could
 * be overhead. A hull is now drawn with its bow on its heading and its deck up, which is the simulation's own
 * frame for it.
 */
const heading = (bearing: number, climb: number): THREE.Vector3 => new THREE.Vector3(Math.sin(bearing) * Math.cos(climb), Math.sin(climb), Math.cos(bearing) * Math.cos(climb));
const axes = (h: THREE.Vector3) => {
  const q = hullAttitude(h, new THREE.Quaternion());
  return { bow: new THREE.Vector3(0, 0, 1).applyQuaternion(q), up: new THREE.Vector3(0, 1, 0).applyQuaternion(q), right: new THREE.Vector3(1, 0, 0).applyQuaternion(q) };
};

describe('the attitude a hull is drawn at', () => {
  it('on every heading: its bow on the heading, its deck up, and no roll', () => {
    for (let b = -180; b <= 180; b += 15) for (const c of [-60, -20, -1, 0, 1, 20, 60]) {
      const h = heading(THREE.MathUtils.degToRad(b), THREE.MathUtils.degToRad(c)), a = axes(h);
      expect(a.bow.distanceTo(h), `${b} ${c}`).toBeLessThan(1e-9);
      // Deck up: the hull's up is above the level; no roll: its beam is level.
      expect(a.up.y, `${b} ${c}`).toBeGreaterThan(0.49);
      expect(Math.abs(a.right.y), `${b} ${c}`).toBeLessThan(1e-9);
    }
  });

  it('heading astern and climbing a degree, the hull is upright (the shortest turn drew it on its back)', () => {
    const h = heading(Math.PI, THREE.MathUtils.degToRad(1));
    expect(axes(h).up.y).toBeGreaterThan(0.99);
    const old = new THREE.Vector3(0, 1, 0).applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), h));
    expect(old.y).toBeLessThan(-0.99);
    // And two hulls a degree apart either side of astern are drawn alike, not one upright and one inverted.
    const port = axes(heading(Math.PI - 0.02, 0.01)).up, starboard = axes(heading(-Math.PI + 0.02, 0.01)).up;
    expect(port.dot(starboard)).toBeGreaterThan(0.99);
  });

  it('is where the simulation has the hull: a point of its plating is drawn where the simulation puts it', () => {
    for (const [b, c] of [[0, 0], [90, 0], [-135, 10], [179, -25], [40, 35]]) {
      const h = heading(THREE.MathUtils.degToRad(b), THREE.MathUtils.degToRad(c));
      const ship = { pos: { x: 0, y: 0, z: 0 }, heading: { x: h.x, y: h.y, z: h.z } } as ShipState;
      // Two units to starboard, one up, three ahead, in the hull's own frame.
      const sim = worldHullContact(ship, { x: 2, y: 1, z: 3 });
      const drawn = new THREE.Vector3(2, 1, 3).applyQuaternion(hullAttitude(h, new THREE.Quaternion()));
      expect(drawn.distanceTo(new THREE.Vector3(sim.x, sim.y, sim.z)), `${b} ${c}`).toBeLessThan(1e-6);
    }
  });

  it('straight up or down, where there is no bearing, the bow is still on the heading and nothing is not a number', () => {
    for (const y of [1, -1]) {
      const q = hullAttitude({ x: 0, y, z: 0 }, new THREE.Quaternion());
      for (const v of [q.x, q.y, q.z, q.w]) expect(Number.isFinite(v)).toBe(true);
      expect(new THREE.Vector3(0, 0, 1).applyQuaternion(q).y).toBeCloseTo(y, 6);
    }
  });
});
