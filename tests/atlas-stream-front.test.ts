import { describe, expect, it } from 'vitest';
import { Vector3 } from 'three';
import { placeStreamTip } from '@/rendering/moltenStream';
import { KM } from '@/rendering/geometry';
import { v3 } from '@/core/vec3';
import type { ReaperStreamView } from '@/simulation/reaperStreams';

const pulse = (): ReaperStreamView => ({
  start: v3(), prevStart: v3(), end: v3(3,0,0), prevEnd: v3(0,9,0),
  continuous: false, detached: false, hit: true, age: .05, offset: 0,
  shooterId: 'a', targetId: 'b', weaponIndex: 0, barrierDamage: 12, hullDamage: 0, barriersCollapsed: false,
});

describe('Reaper front between simulation ticks', () => {
  it('crosses a close gap before the impact lights, without swinging from a different victim', () => {
    const p = pulse(), tip = new Vector3(), muzzle = new Vector3();
    expect(placeStreamTip(p,0,0,0,muzzle,tip)).toBe(false);
    expect(tip.length()).toBe(0);
    expect(placeStreamTip(p,.25,1.3*KM,0,muzzle,tip)).toBe(false);
    expect(tip.x).toBeCloseTo(1.3*KM);
    expect(tip.y).toBe(0);
    expect(placeStreamTip(p,.75,3.9*KM,0,muzzle,tip)).toBe(true);
    expect(tip.toArray()).toEqual([3*KM,0,0]);
    expect(p.end.x).toBe(3);
  });

  it('uses physical travel time even if the rendered emitter is offset', () => {
    const p = pulse(), tip = new Vector3(), muzzle = new Vector3(1,1,0);
    expect(placeStreamTip(p,.5,1.5*KM,0,muzzle,tip)).toBe(false);
    expect(tip.toArray()).toEqual([(3*KM+1)/2,.5,0]);
    expect(placeStreamTip(p,.6,3*KM,0,muzzle,tip)).toBe(true);
  });

  it('keeps an in-flight front advancing after the emitter has cut off', () => {
    const p = pulse(), tip = new Vector3();
    p.detached = true;
    p.start.x = p.offset = 1;
    expect(placeStreamTip(p,.5,2*KM,.5*KM,new Vector3(.5*KM,0,0),tip)).toBe(false);
    expect(tip.x).toBeCloseTo(2*KM);
  });

  it('sweeps between consecutive contacts and never fabricates a hit from a miss', () => {
    const p = pulse(), tip = new Vector3();
    p.prevEnd = v3(3,-1,0);
    p.continuous = true;
    expect(placeStreamTip(p,.75,16*KM,0,new Vector3(),tip)).toBe(true);
    expect(tip.toArray()).toEqual([3*KM,-.25*KM,0]);
    p.continuous = p.hit = false;
    expect(placeStreamTip(p,1,16*KM,0,new Vector3(),tip)).toBe(false);
  });
});
