import { describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import { MetalStream } from '@/audio/stream';
import { STREAM_PEAK, STREAM_PERIOD } from '@/core/streamProfile';
import { v3 } from '@/core/vec3';
import type { ShipState } from '@/simulation/types';

/** Trace the resonance gain through the actual mixer. Audio clock steps and
 * simulation snapshots deliberately have different rates. */
function setup() {
  let time = 0, starts = 0;
  const param = () => ({
    value: 0,
    targets: new Map<number, number>(),
    setTargetAtTime(value: number, at: number) { this.targets.set(at, value); },
    cancelScheduledValues(at: number) {
      for (const t of this.targets.keys()) if (t >= at) this.targets.delete(t);
    },
  });
  const node = () => ({
    gain: param(), frequency: param(), Q: param(),
    connect<T>(dest: T) { return dest; },
    start() { ++starts; }, stop: vi.fn(),
  });
  const noise = node(), mode = node(), release = vi.fn();
  let resonance: ReturnType<typeof node>;
  const ctx = {
    get currentTime() { return time; }, sampleRate: 48000,
    createGain: node, createBiquadFilter: node, createBufferSource: () => noise,
    createOscillator: () => ({ ...mode, connect(dest: typeof mode) { resonance = dest; return dest; } }),
  } as unknown as AudioContext;
  const mix = new BattleAcoustics({
    play: vi.fn(),
    startReaperStream: () => new MetalStream(ctx, {} as AudioBuffer, ctx.createGain(), 1, 1, false, 655, release),
  }, { position: v3(), matrixWorld: { elements: [1, 0, 0] } });
  const slot = { def: { id: 'reaper_capital_beam', beamDuration: 2.8 }, beamRemaining: 2.8 };
  mix.reaperStream({ alive: true, pos: v3(), weapons: [slot] } as unknown as ShipState, 0, false);
  return {
    noise, mode, release, starts: () => starts,
    update(now: number, age: number, speed = 1) {
      time = now;
      slot.beamRemaining = Math.max(0, slot.def.beamDuration - age);
      mix.flush(speed);
    },
    peak(at: number, width: number) {
      return Math.max(0, ...[...resonance.gain.targets].filter(([t]) => Math.abs(t - at) < width).map(([, v]) => v));
    },
  };
}

describe('molten stream resonance', () => {
  it.each([.25, 1, 2, 8])('synchronises pressure crests at %sx without spawning extra voices', speed => {
    const rig = setup();
    for (let i = 0; i / 60 * speed < 2.8; i++) {
      rig.update(i / 60, Math.floor(i / 60 * speed * 20) / 20, speed);
    }
    const level = (age: number) => rig.peak(age / speed, .1 / speed);
    const crest = STREAM_PEAK + STREAM_PERIOD;
    expect(level(crest)).toBeGreaterThan(.1);
    expect(level(crest)).toBeGreaterThan(2 * level(crest + STREAM_PERIOD / 2));
    expect(level(crest)).toBeGreaterThan(level(crest + 3 * STREAM_PERIOD));
    expect(level(2.7)).toBeLessThan(.01);
    expect(rig.starts()).toBe(2);
  });

  it('changes speed and resumes from the current pressure phase', () => {
    const rig = setup();
    rig.update(0, 0);
    rig.update(.04, .05, 2);
    // A crest at .65 simulation seconds now occurs at .34 wall seconds.
    rig.update(.25, .45, 2);
    expect(rig.peak(.34, .04)).toBeGreaterThan(.1);
    rig.update(.37, .7, 0);
    expect(rig.release).not.toHaveBeenCalled();
    rig.update(2, .7);
    expect(rig.peak(2, .04)).toBeGreaterThan(.06);
    rig.update(2.5, 1.2);
    rig.update(2.51, 2.8);
    rig.update(2.52, 2.8);
    expect(rig.release).toHaveBeenCalledTimes(1);
    expect(rig.release.mock.calls[0][0]).toBeGreaterThan(.65);
    for (const source of [rig.noise, rig.mode]) {
      expect(source.stop).toHaveBeenLastCalledWith(2.51 + .075);
    }
  });

  it('leaves only the quiet ring when the whole burst was emitted', () => {
    const rig = setup();
    rig.update(0, 0);
    rig.update(2.8, 2.8);
    expect(rig.release).toHaveBeenCalledWith(0);
  });
});
