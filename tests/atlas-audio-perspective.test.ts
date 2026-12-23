import { describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import { AudioEngine } from '@/audio/engine';
import { exteriorGain } from '@/audio/field';
import { v3 } from '@/core/vec3';
import { KM } from '@/rendering/geometry';
import type { ShipState } from '@/simulation/types';

const observer = () => ({ position: v3(), matrixWorld: { elements: [1, 0, 0] } });

describe('battle perspective', () => {
  it('preserves near-field gain and recedes smoothly to silence in wide views', () => {
    for (const d of [0, 2, 25, 50]) expect(exteriorGain(d)).toBeCloseTo(25 / (25 + d), 10);
    let last = exteriorGain(50);
    for (const d of [50.01, 60, 100, 140, 420, 1400, 3000, 1e6]) {
      const level = exteriorGain(d);
      expect(level).toBeLessThan(last);
      expect(level).toBeGreaterThan(0);
      last = level;
    }
    expect(last).toBeLessThan(.002);
    expect(exteriorGain(Infinity)).toBe(0);
    expect(exteriorGain(NaN)).toBe(0);
  });

  it('keeps both surfaces audible through the old wide-view cutoff', () => {
    const camera = observer(), play = vi.fn<AudioEngine['play']>();
    const mix = new BattleAcoustics({ play }, camera);
    const path = [8, 24, 42, 64, 100, 160, 260, 440, 820, 1400, 3000, 140, 40, 8];
    for (const d of path) {
      camera.position.x = KM * d;
      mix.impact(v3(), 300, 150, false);
      mix.flush();
    }
    camera.position.x = 1e9;
    mix.impact(v3(), 300, 150, false);
    mix.flush();
    expect(play.mock.calls).toEqual(path.flatMap(d => [
      ['impact_hull', d, .5, -.8],
      ['impact_barrier', d, Math.sqrt(300 / 800), -.8],
    ]));
  });

  it('ranks a salvo by ear before cooldowns and pans at the final camera position', () => {
    const camera = observer(), play = vi.fn<AudioEngine['play']>();
    const mix = new BattleAcoustics({ play }, camera);
    mix.emit('ma_small', v3(4), .6);
    for (let i = 0; i < 5000; i++) mix.emit('ma_large', v3(340 + i), 1);
    mix.emit('ma_large', v3(-1), 1);
    camera.position.x = -2 * KM;
    mix.flush();
    mix.flush();
    expect(play.mock.calls).toEqual([['ma_large', 1, 1, .8], ['ma_small', 6, .6, .8]]);
  });

  it('moves a playing stream without retriggering it and reroutes it when boarding', () => {
    const camera = observer();
    const relocate = vi.fn(), stop = vi.fn(), sustain = vi.fn();
    const start = vi.fn(() => ({ relocate, stop, sustain }));
    const mix = new BattleAcoustics({ play: vi.fn(), startReaperStream: start as unknown as AudioEngine['startReaperStream'] }, camera);
    const ship = {
      id: 's', alive: true, pos: v3(),
      weapons: [{ def: { id: 'reaper_capital_beam', beamDuration: 2.8 }, beamRemaining: 2.6 }],
    } as unknown as ShipState;
    camera.position.x = 75 * KM;
    mix.reaperStream(ship, 0, false);
    mix.flush(1, null);
    expect(start).toHaveBeenCalledWith('capital', 75, -.8, false, true);
    camera.position.x = -2 * KM;
    mix.flush(1, null);
    expect(relocate).toHaveBeenLastCalledWith(2, .8);
    expect(start).toHaveBeenCalledTimes(1);
    mix.flush(1, ship.id);
    expect(start).toHaveBeenLastCalledWith('capital', 2, .8, true, false);
    mix.flush(1, null);
    expect(start).toHaveBeenLastCalledWith('capital', 2, .8, false, false);
    expect(stop).toHaveBeenCalledTimes(2);
  });

  it('only retries existing interrupted contexts, tolerating sync and async failures', async () => {
    const audio = new AudioEngine();
    audio.resumeIfInterrupted();
    expect(audio.ready).toBe(false);
    const resume = vi.fn().mockImplementationOnce(() => { throw Error('device'); })
      .mockRejectedValueOnce(Error('gesture')).mockResolvedValue(undefined);
    const ctx = { state: 'running', resume };
    Object.assign(audio, { ctx });
    audio.init();
    audio.resumeIfInterrupted();
    expect(resume).not.toHaveBeenCalled();
    ctx.state = 'suspended';
    audio.init();
    ctx.state = 'interrupted';
    audio.resumeIfInterrupted();
    await Promise.resolve();
    audio.init();
    ctx.state = 'closed';
    audio.resumeIfInterrupted();
    expect(resume).toHaveBeenCalledTimes(3);
  });
});
