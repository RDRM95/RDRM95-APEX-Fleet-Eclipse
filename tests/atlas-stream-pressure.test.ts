import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { STREAM_PEAK, STREAM_PERIOD } from '@/core/streamProfile';
import { MoltenStreams } from '@/rendering/moltenStream';

describe('molten material in flight', () => {
  const origin = new Vector3(), contact = new Vector3(145, 0, 0);
  it('keeps the same crest and distance at a world point after detachment', () => {
    const jet = new MoltenStreams();
    const speed = 100, age = 2.65, duration = 2.4, range = 120;
    jet.begin(2, 776);
    jet.add(origin, contact, .39, false, false, age, speed, duration, range);
    jet.add(new Vector3(25,0,0), contact, .39, true, false, age, speed, duration, range, 25);
    jet.end();
    const g = jet.mesh.geometry;
    const timing = g.getAttribute('timing'), travel = g.getAttribute('travel');
    // At this point a crest emitted 1.2 s after opening has travelled
    // 145 units, including 25 units beyond normal range. No false impact.
    for (let i = 0; i < 2; i++) {
      const distance = travel.getX(i) + contact.x - g.getAttribute('originRadius').getX(i);
      expect(timing.getX(i) - distance * timing.getY(i)).toBeCloseTo(STREAM_PEAK + 2 * STREAM_PERIOD);
      expect(timing.getZ(i)).toBeCloseTo(duration);
      expect(distance * travel.getY(i)).toBeCloseTo(145 / 120);
      expect(g.getAttribute('tipFlags').getW(i) % 2).toBe(0);
    }
    jet.dispose();
  });

  it('reuses the instance buffers and streams only the active rows in reduced flash mode', () => {
    const jet = new MoltenStreams();
    jet.begin(2000, 100);
    for (let i = 0; i < 2000; i++) jet.add(origin, contact, .92, false, true, i / 1000, 900, 2.8, 200);
    jet.end();
    const { geometry, material } = jet.mesh;
    const timing = geometry.getAttribute('timing'), travel = geometry.getAttribute('travel');
    expect(timing.getX(1999)).toBeCloseTo(1.999);
    const strength = material.uniforms.strength.value;
    jet.begin(1, 101, true);
    jet.add(origin, contact, 1.75, true, false, 3.1, 1000, 3, 250, 100);
    jet.end();
    expect(material.uniforms.strength.value).toBeLessThan(strength);
    expect(geometry.instanceCount).toBe(1);
    expect(geometry.getAttribute('timing')).toBe(timing);
    expect(geometry.getAttribute('travel')).toBe(travel);
    expect(timing.getX(0)).toBeCloseTo(3.1);
    expect(travel.getX(0)).toBe(100);
    for (const attribute of [timing, travel]) {
      expect('updateRanges' in attribute && attribute.updateRanges).toEqual([{start: 0, count: attribute.itemSize}]);
    }
    jet.dispose();
  });
});
