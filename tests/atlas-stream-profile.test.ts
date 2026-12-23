import { Vector3 } from 'three';
import { describe, expect, it } from 'vitest';
import { STREAM_FADE_RANGE, streamWeights } from '@/core/streamProfile';
import { SIM_DT } from '@/simulation/battle';
import { StreamRunout } from '@/rendering/streamRunout';
import type { MoltenStreams } from '@/rendering/moltenStream';

describe('The weight of a Reaper discharge', () => {
  it.each([2.8, 2.4, 3, .41])('conserves the full %ss impulse and puts mass in the leading surge', duration => {
    const profile = streamWeights(duration,SIM_DT);
    expect(profile.reduce((s,x) => s + x,0)).toBeCloseTo(duration,9);
    expect(profile[1]).toBeGreaterThan(1.2*profile[0]);
    expect(profile[1]).toBeGreaterThan(2*profile[7]);
    if (duration >= 2) expect(profile[12]).toBeGreaterThan(1.9*profile[8]);
    expect(profile.at(-1)!).toBeLessThan(profile[1]*.1);
  });

  it('extends a range miss along its original axis, stays still on pause, and releases the last ribbon', () => {
    const tail = new StreamRunout(), key = {};
    const origin = new Vector3(10,8,-4), tip = new Vector3(40,48,-4);
    const frames: number[][] = [];
    const batch: Pick<MoltenStreams,'add'> = { add(start,end,_,detached,hit) {
      expect(detached).toBe(true);
      expect(hit).toBe(false);
      frames.push([start.distanceTo(origin), end.distanceTo(origin)]);
    }};
    expect(tail.begin(0)).toBe(0);
    tail.extend(key,origin,tip,.9,.75,100,2.8,50,0);
    expect(tip.toArray()).toEqual([55,68,-4]);
    tail.finish(batch);
    expect(frames).toHaveLength(0);
    expect(tail.begin(.1)).toBe(1);
    tail.finish(batch);
    tail.begin(.1); tail.finish(batch);
    expect(frames[0]).toEqual([50,85]);
    expect(frames[1]).toEqual(frames[0]);
    tail.begin(.4); tail.finish(batch);
    expect(frames[2]).toEqual([80,50*STREAM_FADE_RANGE]);
    tail.begin(1); tail.finish(batch);
    expect(tail.begin(1.1)).toBe(0);
    expect(frames).toHaveLength(3);
  });

  it('never extends a front still on the way to its target', () => {
    const tail = new StreamRunout(), end = new Vector3(24,0,0);
    tail.begin(0);
    tail.extend({},new Vector3(),end,.4,.1,260,2.4,36,0);
    expect(end.x).toBe(24);
    expect(tail.begin(.05)).toBe(0);
  });
});
