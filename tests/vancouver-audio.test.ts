import { describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import { Footfalls, HarbourAir, harbourDistance } from '@/audio/surface';
import { AudioEngine } from '@/audio/engine';
import type { Exterior } from '@/audio/field';
import { walkerBeat, walkerBeatSeconds } from '@/rendering/stride';

const camera = { position: { x: 0, y: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0] } };
const walker = { id: 'a', fleetId: 'van-ground', role: 'reaper_capital' as const, alive: true, escaped: false,
  pos: { x: 2, y: 1, z: 0 }, vel: { x: 0, y: 0, z: -.01 } };

describe('Vancouver exterior sound', () => {
  it('uses the visible stride phase and leaves parked and flying Reapers silent', () => {
    const feet = new Footfalls();
    const moment = (2 - walkerBeat(walker, 0)) * walkerBeatSeconds(walker);
    const emit = vi.fn();
    const ships = [walker, { ...walker, fleetId: 'orbital' }, { ...walker, alive: false },
      { ...walker, escaped: true }, { ...walker, vel: { x: 0, y: 0, z: 0 } }];
    feet.update(moment - .1, ships, { emit });
    feet.update(moment + .01, ships, { emit });
    feet.update(moment + .12, ships, { emit });
    expect(emit).toHaveBeenCalledExactlyOnceWith('walker_step', { x: 2, y: 0, z: 0 }, .96);
    feet.update(moment + 4, ships, { emit });
    feet.update(moment - .1, ships, { emit });
    feet.reset();
    feet.update(moment + .1, ships, { emit });
    expect(emit).toHaveBeenCalledTimes(1);
  });

  it('batches a crowd to one step and resolves beam and projectile positions in the same space', () => {
    const feet = new Footfalls();
    const play = vi.fn();
    const mix = new BattleAcoustics({ play }, camera);
    const moment = (2 - walkerBeat(walker, 0)) * walkerBeatSeconds(walker);
    const crowd = Array.from({ length: 250 }, (_, i) => ({ ...walker, pos: { x: i + 1, y: .5, z: 0 } }));
    feet.update(moment - .1, crowd, mix);
    feet.update(moment + .1, crowd, mix);
    mix.emit('air_crack', { x: -20, y: 0, z: 0 }, .8, undefined, 10);
    mix.emit('air_crack', { x: 3, y: 0, z: 0 }, .8);
    mix.flush();
    expect(play).toHaveBeenCalledTimes(2);
    expect(play).toHaveBeenCalledWith('walker_step', 1, .96, .8);
    expect(play).toHaveBeenCalledWith('air_crack', 2, .8, -.8);
  });

  it('differentiates spray and pavement and keeps the strongest landing between them', () => {
    const feet = new Footfalls();
    const play = vi.fn();
    const mix = new BattleAcoustics({ play }, camera);
    const moment = (2 - walkerBeat(walker, 0)) * walkerBeatSeconds(walker);
    const ships = [walker, { ...walker, pos: { x: .52, y: .7, z: 0 } }];
    feet.update(moment - .15, ships, mix);
    feet.update(moment + .01, ships, mix);
    mix.flush();
    expect(play).toHaveBeenCalledExactlyOnceWith('water_step', .52, .96, .8);
    const small = { ...walker, role: 'reaper_destroyer' as const, pos: { x: 1.2, y: .07, z: 2.7 } };
    const crossing = (2 - walkerBeat(small, 0)) * walkerBeatSeconds(small);
    feet.reset();
    feet.update(crossing - .08, [small], mix);
    feet.update(crossing + .05, [small], mix);
    mix.flush();
    expect(play).toHaveBeenLastCalledWith('water_step', Math.hypot(1.2, 2.7), .46, expect.any(Number));
  });

  it('keeps close detail, rolls off across the bay and caps the distant delay', () => {
    const close = harbourDistance(.2), middle = harbourDistance(2.3), high = harbourDistance(16);
    expect(close.detail).toBe(1);
    expect(close.delay).toBe(0);
    expect(high.detail).toBe(0);
    expect(high.delay).toBeLessThanOrEqual(.2);
    for (const part of ['cutoff','detail','direct'] as const) {
      expect(close[part]).toBeGreaterThan(middle[part]);
      expect(middle[part]).toBeGreaterThan(high[part]);
    }
  });

  it('uses one wind source, throttles automation, and fades and releases both paths', () => {
    const set = vi.fn(), start = vi.fn(), stop = vi.fn(), disconnect = vi.fn();
    const node = () => ({ gain: { value: 0, setTargetAtTime: set }, Q: { value: 0 }, frequency: { value: 0 },
      connect: (to: AudioNode) => to, disconnect });
    const wind = { ...node(), start, stop, onended: () => {} };
    const ctx = { currentTime: 4, createGain: node, createBiquadFilter: node, createBufferSource: () => wind };
    const layer = new HarbourAir(ctx as unknown as AudioContext, {} as AudioBuffer, { dry: node(), wet: node() } as unknown as Exterior);
    for (let t = 0; t < .25; t += .01) layer.update(t, 0);
    expect(start).toHaveBeenCalledTimes(1);
    expect(set).toHaveBeenCalledTimes(2);
    layer.update(.4, 10);
    expect(set.mock.calls[2][0]).toBeLessThan(set.mock.calls[0][0]);
    layer.dispose();
    expect(stop).toHaveBeenCalledOnce();
    expect(set).toHaveBeenLastCalledWith(0, 4, .012);
    wind.onended();
    expect(disconnect).toHaveBeenCalledTimes(3);
  });

  it('never opens a context without a user gesture', () => {
    const audio = new AudioEngine();
    expect(audio.setHarbour(0)).toBe(false);
    expect(audio.ready).toBe(false);
  });
});
