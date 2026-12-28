import { describe, expect, it } from 'vitest';
import { AudioEngine, detuneOf, panOf, sceneLevels, spaceOf, type SoundId } from '@/audio/engine';

/**
 * Owner's request, 7 Dec 2026: "subtle sounds, improve existing sound effects".
 *
 * Every sound is synthesised. They were all in the middle of the head, dry, and the same every time; a gun was a
 * burst of noise and a falling tone. Now each is placed left or right of the listener, sent in part into a space,
 * tuned a little off its last playing, and built of more parts; and there are quiet sounds that were not there:
 * the air and hum of a bridge, someone working a console, a drive felt through the deck.
 */
const ALL: SoundId[] = ['oculus_pulse', 'gunner_spinal', 'gunner_beam', 'gunner_thanix', 'gunner_glance', 'gunner_charge', 'gunner_signal', 'gunner_warning', 'target_lock', 'battery_ready',
  'ui_open', 'ui_click', 'ui_hover', 'ui_confirm', 'alert', 'ma_small', 'ma_large', 'teraton', 'hades_internal', 'nuclear_internal', 'nuclear_external', 'thanix', 'reaper_beam', 'impact_barrier',
  'impact_hull', 'explosion_small', 'explosion_large', 'reaper_death', 'reaper_death_small', 'gardian', 'torpedo', 'rail_fire', 'barrier_down', 'fighter_launch', 'helm_bell', 'console_blip', 'klaxon'];

/** A Web Audio context that makes nothing and writes down what was asked of it: there is no browser here. */
function fakeContext() {
  const log = { nodes: 0, starts: 0, connects: 0, panners: [] as number[], bad: [] as string[] };
  let now = 0;
  const param = (name: string, initial = 0) => {
    const check = (v: number, what: string): void => { if (!Number.isFinite(v)) log.bad.push(`${name}.${what}(${v})`); };
    return { value: initial, setValueAtTime(v: number, t: number) { check(v, 'set'); check(t, 'at'); },
      // An exponential ramp to nothing or below is an error in a real browser.
      exponentialRampToValueAtTime(v: number, t: number) { check(v, 'ramp'); check(t, 'at'); if (!(v > 0)) log.bad.push(`${name}.ramp to ${v}`); },
      setTargetAtTime(v: number, t: number, c: number) { check(v, 'target'); check(t, 'at'); if (!(c > 0)) log.bad.push(`${name}.target constant ${c}`); } };
  };
  const node = (extra: Record<string, unknown> = {}) => ({ ...extra, connect(to: unknown) { log.connects++; return to; }, disconnect() { /* nothing */ },
    start(t?: number) { log.starts++; if (t !== undefined && !Number.isFinite(t)) log.bad.push(`start(${t})`); }, stop(t?: number) { if (t !== undefined && !Number.isFinite(t)) log.bad.push(`stop(${t})`); } });
  const make = (extra: Record<string, unknown> = {}) => { log.nodes++; return node(extra); };
  const ctx = {
    sampleRate: 8000, state: 'running', destination: node(),
    get currentTime() { return now; },
    createGain: () => make({ gain: param('gain', 1) }),
    createDynamicsCompressor: () => make({ threshold: param('threshold'), ratio: param('ratio') }),
    createBuffer: (channels: number, length: number) => ({ getChannelData: () => new Float32Array(length), numberOfChannels: channels, length }),
    createBufferSource: () => make({ buffer: null, loop: false }),
    createBiquadFilter: () => make({ type: 'lowpass', frequency: param('frequency'), Q: param('Q') }),
    createOscillator: () => make({ type: 'sine', frequency: param('frequency'), detune: param('detune') }),
    createConvolver: () => make({ buffer: null }),
    createStereoPanner: () => { const pan = param('pan'); const n = make({ pan }); log.panners.push(0); Object.defineProperty(pan, 'value', { set: (v: number) => { log.panners[log.panners.length - 1] = v; }, get: () => 0 }); return n; },
    resume: async () => undefined,
  };
  return { ctx, log, advance: (seconds: number) => { now += seconds; } };
}

function engine() {
  const fake = fakeContext();
  (globalThis as unknown as { window: unknown }).window = { AudioContext: function () { return fake.ctx; } };
  const audio = new AudioEngine();
  audio.init();
  return { audio, ...fake };
}

describe('how a sound is heard', () => {
  it('the interface is dry; a small gun has a little of the space about it; a heavy gun and an explosion have the most', () => {
    for (const id of ALL) { expect(spaceOf(id), id).toBeGreaterThanOrEqual(0); expect(spaceOf(id), id).toBeLessThanOrEqual(0.5); }
    for (const id of ['ui_click', 'ui_confirm', 'ui_hover', 'ui_open', 'alert', 'console_blip'] as const) expect(spaceOf(id)).toBe(0);
    expect(spaceOf('ma_small')).toBeGreaterThan(0);
    expect(spaceOf('ma_large')).toBeGreaterThan(spaceOf('ma_small'));
    expect(spaceOf('explosion_large')).toBeGreaterThan(spaceOf('ma_large'));
    expect(spaceOf('nuclear_external')).toBe(spaceOf('explosion_large'));
    expect(spaceOf('rail_fire')).toBeGreaterThan(spaceOf('ma_large'));
  });

  it('each playing is tuned a little off the last, within six parts in a hundred, the same for the same count', () => {
    const tunings = Array.from({ length: 200 }, (_, i) => detuneOf(i + 1));
    for (const t of tunings) { expect(t).toBeGreaterThanOrEqual(0.94); expect(t).toBeLessThanOrEqual(1.06); }
    expect(new Set(tunings.map((t) => t.toFixed(4))).size).toBeGreaterThan(150);
    // Spread over the range, not gathered at one end of it.
    expect(tunings.filter((t) => t > 1).length).toBeGreaterThan(70);
    expect(tunings.filter((t) => t < 1).length).toBeGreaterThan(70);
    expect(detuneOf(17)).toBe(detuneOf(17));
    expect(Math.abs(detuneOf(5, 0.3) - 1)).toBeLessThanOrEqual(0.3);
  });

  it('it is placed by where it is: ahead in the middle, to the right on the right, never hard over', () => {
    expect(panOf(0, 100)).toBe(0);
    expect(panOf(50, 100)).toBeCloseTo(0.4, 9);
    expect(panOf(-50, 100)).toBeCloseTo(-0.4, 9);
    expect(panOf(100, 100)).toBeCloseTo(0.8, 9);
    expect(panOf(-500, 100)).toBe(-0.8);
    // At the camera itself, or with a number that is not one, it is in the middle.
    expect(panOf(3, 0)).toBe(0);
    expect(panOf(Number.NaN, 10)).toBe(0);
  });

  it('the beds are quiet: air and hum on a bridge, the drive louder with thrust and louder from outside, nothing with no ship', () => {
    expect(sceneLevels({ seat: 'none', thrust: 1, alert: 1 })).toEqual({ air: 0, hum: 0, drive: 0 });
    const idle = sceneLevels({ seat: 'bridge', thrust: 0, alert: 0 }), full = sceneLevels({ seat: 'bridge', thrust: 1, alert: 0 }), outside = sceneLevels({ seat: 'ship', thrust: 1, alert: 0 });
    expect(idle.air).toBeGreaterThan(0);
    expect(idle.hum).toBeGreaterThan(0);
    expect(full.drive).toBeGreaterThan(idle.drive);
    expect(outside.drive).toBeGreaterThan(full.drive);
    expect(outside.air).toBe(0);
    // A thrust out of range is held; and nothing is loud (a main gun's parts are 0.4 to 0.6).
    expect(sceneLevels({ seat: 'ship', thrust: 9, alert: 0 })).toEqual(outside);
    for (const level of [idle, full, outside]) for (const v of Object.values(level)) expect(v).toBeLessThan(0.08);
  });
});

describe('the synthesiser', () => {
  it('every sound can be played, with no value that is not a number and no ramp to nothing', () => {
    for (const id of ALL) {
      const { audio, log, advance } = engine();
      const before = log.starts;
      for (let i = 0; i < 3; i++) { audio.play(id, 5, 1, 0.4); advance(0.5); }
      expect(log.starts, id).toBeGreaterThan(before);
      expect(log.bad, id).toEqual([]);
    }
  });

  it('a sound is placed where it is asked to be, and one in the middle has no panner at all', () => {
    const { audio, log, advance } = engine();
    audio.play('ma_large', 0, 1, 0);
    expect(log.panners).toEqual([]);
    advance(1);
    audio.play('ma_large', 0, 1, -0.6);
    expect(log.panners).toEqual([-0.6]);
    advance(1);
    audio.play('ma_large', 0, 1, 7);
    expect(log.panners).toEqual([-0.6, 1]);
  });

  it('silent vacuum leaves what is heard inside the ship: the interface, the bridge, the helm; and takes the battle away', () => {
    const { audio, log, advance } = engine();
    audio.settings.vacuum = true;
    const played = (id: SoundId): boolean => { const before = log.starts; audio.play(id); advance(1); return log.starts > before; };
    for (const id of ['ma_large', 'rail_fire', 'explosion_large', 'barrier_down', 'fighter_launch', 'reaper_beam'] as const) expect(played(id), id).toBe(false);
    for (const id of ['ui_click', 'console_blip', 'klaxon', 'helm_bell', 'gunner_spinal'] as const) expect(played(id), id).toBe(true);
  });

  it('on a bridge the beds sound, a console is worked now and then, and the klaxon sounds only while the hull is failing', () => {
    const { audio, log, advance } = engine();
    const before = log.starts;
    audio.setScene({ seat: 'bridge', thrust: 0.5, alert: 0 }, 1 / 60);
    // The beds are made once: two of noise, two of hum, one drive tone. And the first blip.
    const made = log.starts - before;
    expect(made).toBeGreaterThanOrEqual(6);
    let starts = log.starts;
    for (let i = 0; i < 60 * 30; i++) { audio.setScene({ seat: 'bridge', thrust: 0.5, alert: 0 }, 1 / 60); advance(1 / 60); }
    // Thirty seconds: a console worked between six and twenty times (every 1.6 to 5 seconds), each one or two tones.
    const blips = log.starts - starts;
    expect(blips).toBeGreaterThanOrEqual(5);
    expect(blips).toBeLessThanOrEqual(40);
    // The hull failing: the klaxon, about every 2.6 seconds, and the console worked harder.
    starts = log.starts;
    for (let i = 0; i < 60 * 30; i++) { audio.setScene({ seat: 'bridge', thrust: 0.5, alert: 1 }, 1 / 60); advance(1 / 60); }
    expect(log.starts - starts).toBeGreaterThan(blips + 15);
    // Off the bridge nothing more is started.
    starts = log.starts;
    for (let i = 0; i < 60 * 10; i++) { audio.setScene({ seat: 'none', thrust: 0, alert: 1 }, 1 / 60); advance(1 / 60); }
    expect(log.starts).toBe(starts);
    expect(log.bad).toEqual([]);
  });
});

describe('Vancouver sound budget', () => {
  it('reserves the next capital footfall even if a destroyer just stepped onto land', () => {
    const { audio, log } = engine();
    audio.setHarbour(0);
    audio.play('walker_step', .25, .46);
    const first = log.starts;
    audio.play('water_step', .25, .46);
    expect(log.starts).toEqual(first);
    audio.play('water_step', .25, .96);
    expect(log.starts).toBeGreaterThan(first);
    const second = log.starts;
    for (let i = 0; i < 200; i++) audio.play('walker_step', .25, .96);
    expect(log.starts).toEqual(second);
  });

  it('disables all seven city cues outside the harbour, thins the high end at distance and limits simultaneous strikes', () => {
    const cues = ['street_strike','walker_step','water_step','air_crack','pylon_pulse','pylon_loss','district_collapse'] as const;
    const { audio, log, advance } = engine();
    const before = log.starts;
    for (const id of cues) audio.play(id);
    expect(log.starts).toBe(before);
    audio.setHarbour(0);
    for (const id of cues) {
      advance(2);
      const start = log.starts;
      audio.play(id,.2,.9);
      const near = log.starts - start;
      expect(near).toBeGreaterThan(1);
      for (let i=0;i<100;i++) audio.play(id,.2,.9);
      expect(log.starts - start).toEqual(near);
      advance(2);
      audio.play(id,12,.9);
      expect(log.starts - start - near).toBeLessThan(near);
    }
    expect(log.bad).toEqual([]);
    audio.setHarbour();
    advance(2);
    const ended = log.starts;
    for (const id of cues) audio.play(id);
    expect(log.starts).toEqual(ended);
    audio.settings.muted = true;
    expect(audio.setHarbour(4)).toBe(false);
    audio.settings.muted = false;
    audio.settings.vacuum = true;
    expect(audio.setHarbour(4)).toBe(false);
  });
});
