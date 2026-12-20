import { describe, expect, it } from 'vitest';
import { activityAfter, Ambience, colourOf, distanceCutoff, Exterior } from '@/audio/field';

// Record graph changes independently of a real audio device.
function graph() {
  const ramps: { target: number; tau: number }[] = [];
  const param = () => ({
    value: 0,
    setTargetAtTime(target: number, _time: number, tau: number) { ramps.push({ target, tau }); },
  });
  let starts = 0;
  const node = () => ({
    gain: param(), frequency: param(), Q: param(),
    connect<T>(dest: T) { return dest; },
    start() { ++starts; },
  });
  const ctx = {
    currentTime: 1, sampleRate: 48000,
    createGain: node, createBiquadFilter: node, createOscillator: node,
  } as unknown as AudioContext;
  return { ctx, ramps, starts: () => starts };
}

describe('adaptive sound field', () => {
  it('keeps low frequencies in the distance and restores brightness at close range', () => {
    expect(distanceCutoff(0)).toBeGreaterThan(16000);
    expect(distanceCutoff(5)).toBeGreaterThan(distanceCutoff(25));
    expect(distanceCutoff(25)).toBeGreaterThan(distanceCutoff(100));
    expect(distanceCutoff(10000)).toBeGreaterThan(1400);
  });

  it('decays in elapsed time independently of frame rate, bounded during salvos', () => {
    let activity = 0;
    for (let i = 0; i < 500; i++) activity = activityAfter(activity, 0, 0.12);
    expect(activity).toBe(1);
    for (let i = 0; i < 60; i++) activity = activityAfter(activity, 1 / 60);
    expect(activity).toBeCloseTo(activityAfter(1, 1), 9);
    expect(activityAfter(activity, 30)).toBeLessThan(0.001);
  });

  it('leaves space for bridge alerts and gives the quiet upper voices back after combat', () => {
    const idle = colourOf(0, 0, false);
    const fighting = colourOf(0.5, 0, false);
    const warning = colourOf(0, 1, true);
    expect(warning.bed).toBeLessThan(fighting.bed);
    expect(fighting.bed).toBeLessThan(idle.bed);
    expect(warning.pulse).toBeGreaterThan(fighting.pulse);
    expect(idle.pulse).toBe(0);
    expect(idle.air).toBeGreaterThan(warning.air);
  });

  it('keeps the exterior silent on a seat change in vacuum, then restores the feed', () => {
    const { ctx, ramps } = graph();
    const exterior = new Exterior(ctx, ctx.createGain(), {} as ConvolverNode);
    exterior.vacuum(true);
    expect(ramps.map(r => r.target)).toEqual([0, 0]);
    exterior.relocate(true, true);
    expect(ramps.at(-1)?.target).toBe(0);
    exterior.vacuum(false);
    expect(ramps.at(-1)?.target).toBeGreaterThan(0);
    expect(ramps.at(-1)?.target).toBeLessThan(1);
    exterior.relocate(false, false);
    expect(ramps.at(-1)?.target).toBe(1);
    expect(ramps.every(r => r.tau > 0)).toBe(true);
  });

  it('keeps the oscillator count fixed and avoids redundant ramps even without stereo panners', () => {
    const { ctx, ramps, starts } = graph();
    const ambience = new Ambience(ctx, ctx.createGain());
    const initial = ramps.length, voices = starts();
    expect(voices).toBeGreaterThan(0);
    for (let i = 0; i < 120; i++) ambience.update(0, 0, false);
    expect(ramps.length).toBe(initial);
    ambience.update(0.86, 1, true);
    expect(ramps.length).toBeGreaterThan(initial);
    expect(starts()).toBe(voices);
    expect(ramps.every(r => Number.isFinite(r.target) && r.tau > 0)).toBe(true);
  });
});
