import { afterEach, describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '@/audio/engine';
import { PASSAGES } from '@/scenarios/convergence';

// Capture actual scheduled pitch, timing and voice count independently of sound hardware.
function graph() {
  let now = 0;
  const events: { at: number; stop: number; pitch: number }[] = [];
  const finite = (...values: number[]) => {
    if (!values.every(Number.isFinite)) throw Error('Non-finite automation');
  };
  const param = () => ({
    value: 0, setValueAtTime: finite, linearRampToValueAtTime: finite, setTargetAtTime: finite,
    exponentialRampToValueAtTime(value: number, t: number) {
      finite(value, t);
      if (value <= 0) throw Error('Non-positive ramp');
    },
  });
  const node = () => {
    const event = { at: 0, stop: Infinity, pitch: 0 };
    return {
      frequency: param(), gain: param(), Q: param(), delayTime: param(), pan: param(),
      detune: param(), threshold: param(), ratio: param(),
      connect<T>(target: T) { return target; }, disconnect() {}, setPeriodicWave() {},
      start(t = now) {
        finite(t);
        event.at = t;
        event.pitch = this.frequency.value;
        events.push(event);
      },
      stop(t: number) { finite(t); event.stop = t; },
    };
  };
  class Context {
    get currentTime() { return now; }
    sampleRate = 8000;
    destination = node();
    createGain = node;
    createBiquadFilter = node;
    createConvolver = node;
    createBufferSource = node;
    createOscillator = node;
    createPeriodicWave = node;
    createDelay = node;
    createStereoPanner = node;
    createDynamicsCompressor = node;
    createBuffer(_channels: number, length: number) { return { getChannelData: () => new Float32Array(length) }; }
  }
  vi.stubGlobal('window', { AudioContext: Context });
  const engine = new AudioEngine();
  return {
    engine, events, at(t: number) { now = t; },
    arrive(id: string) {
      const start = events.length;
      engine.convergenceArrival(id);
      return events.slice(start);
    },
  };
}

afterEach(() => { vi.unstubAllGlobals(); });

describe('Every Earth Answers score and jump audio', () => {
  it('scores each scheduled passage differently with bounded, finite voices', () => {
    const { engine, arrive, at } = graph();
    engine.init();
    engine.startAmbience('convergence');
    const signatures = new Set<string>();
    const waves = PASSAGES.filter(p => p.at > 0);
    for (const wave of waves) {
      at(wave.at);
      const played = arrive(wave.faction);
      expect(played.length).toBeGreaterThan(10);
      expect(played.length).toBeLessThanOrEqual(29);
      expect(played.every(e => e.at >= wave.at && e.stop > e.at && e.stop < wave.at + 14)).toBe(true);
      signatures.add(played.filter(e => e.pitch > 0).map(e => e.pitch).join(','));
    }
    expect(signatures.size).toBe(waves.length);
  });

  it('plays only exterior sweeps for ordinary arrivals and keeps a concurrent finale intact', () => {
    const { engine, events, arrive, at } = graph();
    engine.init();
    const start = events.length;
    for (let i = 0; i < 100; i++) engine.jumpArrival('reaper');
    expect(events.length - start).toBe(4);
    at(1);
    engine.settings.vacuum = true;
    engine.jumpArrival('alliance');
    engine.settings.vacuum = false;
    engine.settings.muted = true;
    engine.jumpArrival('alliance');
    engine.settings.muted = false;
    engine.settings.sfx = 0;
    engine.jumpArrival('alliance');
    expect(events.length - start).toBe(4);
    engine.settings.sfx = .5;
    engine.startAmbience('convergence');
    at(2);
    const finale = arrive('super_earth');
    expect(finale).toHaveLength(29);
    const stops = finale.map(e => e.stop);
    const before = events.length;
    engine.jumpArrival('alliance');
    expect(events.length - before).toBe(4);
    expect(finale.map(e => e.stop)).toEqual(stops);
    engine.stopConvergence();
    expect(events.slice(before).every(e => e.stop < 2.1)).toBe(true);
  });

  it('honours independent music, vacuum, effects and mute settings', () => {
    const { engine, arrive, at } = graph();
    engine.init();
    engine.startAmbience('convergence');
    at(1);
    engine.settings.music = 0;
    expect(arrive('unsc')).toHaveLength(4);
    at(2);
    engine.settings.vacuum = true;
    expect(arrive('unsc')).toHaveLength(0);
    engine.settings.music = .5;
    const score = arrive('unsc');
    expect(score.length).toBeGreaterThan(4);
    expect(score.every(e => e.pitch > 0)).toBe(true);
    at(3);
    engine.settings.vacuum = false;
    engine.settings.sfx = 0;
    expect(arrive('unsc')).toHaveLength(score.length);
    at(4);
    engine.settings.muted = true;
    expect(arrive('super_earth')).toHaveLength(0);
  });

  it('starts on a late gesture, coalesces bursts, preserves the finale and cancels pending notes on exit', () => {
    const { engine, events, arrive, at } = graph();
    engine.startAmbience('convergence');
    expect(events).toHaveLength(0);
    engine.init();
    const active = events.length;
    expect(events.some(e => e.at > 1)).toBe(true);
    engine.startAmbience('convergence');
    expect(events).toHaveLength(active);
    at(1);
    const first = arrive('reaper');
    for (let i = 0; i < 100; i++) expect(arrive('reaper')).toHaveLength(0);
    expect(arrive('galactic_empire').length).toBeGreaterThan(first.length);
    const finale = arrive('super_earth');
    expect(finale).toHaveLength(29);
    expect(arrive('salarian')).toHaveLength(0);
    expect(first.every(e => e.stop <= 1.24)).toBe(true);
    at(1.5);
    engine.stopConvergence();
    expect(finale.every(e => e.stop < 1.6)).toBe(true);
    at(10);
    engine.startAmbience('ordinary');
    expect(arrive('super_earth')).toHaveLength(0);
  });
});
