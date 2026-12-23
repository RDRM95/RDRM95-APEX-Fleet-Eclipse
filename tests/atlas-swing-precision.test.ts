import { describe, expect, it } from 'vitest';
import { add, cross, lengthSq, normalize, scale, sub, v3, type Vec3 } from '../src/core/vec3';
import { swingStation, type AttackBearing } from '../src/simulation/manoeuvre';

// Build 35's vector expression is the oracle for the allocation-free local frame.
// Compare exact components, including the signs of zeros and the vertical fallback.
function reference(station: Vec3, target: Vec3, bearing: AttackBearing, amount: number) {
  const delta = sub(station, target);
  const radiusSq = lengthSq(delta), angle = bearing.swing * amount;
  if (radiusSq < 1e-12 || angle <= 0) return station;
  const radius = Math.sqrt(radiusSq);
  const radial = scale(delta, 1 / radius);
  const forward = scale(radial, -1);
  const lateral = cross(v3(0, 1, 0), forward);
  const right = lengthSq(lateral) > 1e-8 ? normalize(lateral) : v3(1, 0, 0);
  const up = cross(forward, right);
  const tangent = add(scale(right, bearing.right), scale(up, bearing.up));
  return add(target, add(scale(radial, radius * Math.cos(angle)), scale(tangent, radius * Math.sin(angle))));
}

describe('Attack bearing arithmetic', () => {
  it('retains the original station on a zero swing or coincident target', () => {
    const bearing = { swing: 1.2, right: 1, up: 0 };
    const station = v3(4, 1, -2);
    expect(swingStation(station, v3(), bearing, 0)).toBe(station);
    expect(swingStation(station, { ...station }, bearing, 1)).toBe(station);
  });

  it('matches the vector frame at both vertical poles, near both cutoffs and away from the origin', () => {
    const offsets = [
      v3(-0, 1, 0), v3(0, -1, -0), v3(-1, -0, 0), v3(0, 0, 1),
      v3(.00009999, 1, 0), v3(0, -1, .00010001), v3(.99999e-6, 0, 0), v3(0, 0, 1.00001e-6),
      v3(4.2, -1.1, 3.5), v3(-120, 42, 98.14),
    ];
    for (const target of [v3(-0, 0, -0), v3(-232.7, .7, 182)]) {
      for (const offset of offsets) {
        const station = add(target, offset);
        for (const angle of [0, Math.PI / 2, -1.2, 2.19]) {
          const bearing = { swing: 2.6, right: Math.cos(angle), up: Math.sin(angle) };
          for (const amount of [0, .17, 1]) {
            expect(swingStation(station, target, bearing, amount)).toStrictEqual(reference(station, target, bearing, amount));
          }
        }
      }
    }
  });
});
