import type { WeaponSignature } from '@/data/types';
import { MAC_HEAVY } from '@/rendering/visualWeight';

export const SIGNATURE_SOUNDS = ['mac_charge', 'mac_fire', 'mac_fire_heavy', 'mac_impact', 'archer_launch', 'plasma_torpedo_launch', 'plasma_impact', 'plasma_cannon',
  'pulse_laser', 'projector_charge', 'projector_fire', 'javelin_launch', 'overload_launch', 'overload_impact', 'shield_hit', 'shield_down'] as const;

export type SignatureSound = typeof SIGNATURE_SOUNDS[number];
const signed = new Set<string>(SIGNATURE_SOUNDS);
export const isSignatureSound = (id: string): id is SignatureSound => signed.has(id);

/** What a weapon with a signature is heard as. */
export interface SignatureCues {
  /** As it fires or is launched, and how loud (0 to 1). */
  fire: SignatureSound;
  level: number;
  /** As it charges, for one that is seen to charge before it fires. */
  charge?: SignatureSound;
  /** As it strikes a hull, where its kind's sound would be wrong. */
  impact?: SignatureSound;
  /** For a beam: the seconds it holds, which is how long its sound holds. */
  hold?: number;
}

export function signatureCues(weapon: { signature?: WeaponSignature; damage: number; beamDuration?: number } | undefined): SignatureCues | undefined {
  if (!weapon?.signature) return undefined;
  const weight = Math.min(1, Math.max(0, Math.log10(Math.max(1, weapon.damage) / 800) / Math.log10(15)));
  switch (weapon.signature) {
    // A frigate's coil is quieter than a cruiser's; from MAC_HEAVY a round the gun is the heavy kind, with its own sound.
    case 'mac': return { fire: weapon.damage >= MAC_HEAVY ? 'mac_fire_heavy' : 'mac_fire', level: 0.6 + 0.4 * weight, charge: 'mac_charge', impact: 'mac_impact' };
    // A missile's warhead strikes as any warhead does: only its launch is its own. A heavy one (a nuclear missile) leaves louder.
    case 'archer': return { fire: 'archer_launch', level: 0.5 + 0.3 * Math.min(1, weapon.damage / 3000) };
    case 'plasma_torpedo': return { fire: 'plasma_torpedo_launch', level: 0.7, impact: 'plasma_impact' };
    case 'energy_projector': return { fire: 'projector_fire', level: 0.85 + 0.15 * weight, charge: 'projector_charge', hold: weapon.beamDuration ?? 2 };
    case 'pulse_laser': return { fire: 'pulse_laser', level: 0.4 };
    case 'plasma_cannon': return { fire: 'plasma_cannon', level: 0.5, impact: 'plasma_impact' };
    case 'javelin': return { fire: 'javelin_launch', level: 0.6 };
    case 'overload': return { fire: 'overload_launch', level: 0.7, impact: 'overload_impact' };
  }
}

/** Only synthesize a winning voice. Atlas handles positioning, distance filters, reverb,
 * budgets and muting before recipe selection. No samples or additional output buses. */
export class SignatureSynth {
  constructor(
    private readonly ctx: BaseAudioContext,
    private readonly noiseBuffer: AudioBuffer,
    private readonly tone: (type: OscillatorType, f0: number, f1: number, duration: number, gain: number, dest: AudioNode, when?: number) => void,
    private readonly noise: (duration: number, type: BiquadFilterType, freq: number, q: number, gain: number, dest: AudioNode, when?: number, decay?: number) => void,
    private readonly detune: (count: number, spread?: number) => number,
  ) {}

  /**
   * The envelope of a part: `swell` rises all the way and is let go at the end (a charge); `hold` comes up in
   * `edge` seconds, stays, and is cut off in `edge` seconds at the end (a beam that holds and then stops); `fall`
   * is struck and dies away, as `tone` and `noise` do. Ramps are exponential and never to nothing.
   */
  private shape(g: GainNode, t: number, duration: number, gain: number, shape: 'swell' | 'hold' | 'fall', edge = 0.04): void {
    const level = Math.max(0.0002, gain);
    g.gain.setValueAtTime(0.0001, t);
    if (shape === 'swell') {
      g.gain.exponentialRampToValueAtTime(level, t + duration * 0.94);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    } else if (shape === 'hold') {
      g.gain.exponentialRampToValueAtTime(level, t + edge);
      g.gain.setValueAtTime(level, t + Math.max(edge, duration - edge));
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    } else {
      g.gain.exponentialRampToValueAtTime(level, t + 0.008);
      g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    }
  }

  /**
   * A way to `dest` on which a part is made louder and quieter `rate` times a second, between its own level and
   * `depth` (0 to 1) less: a flutter, a rasp, a boil. It is after the part's envelope, so it dies as the part does.
   */
  private flutter(dest: AudioNode, t: number, duration: number, rate: number, depth: number): AudioNode {
    if (!this.ctx || !(rate > 0) || !(depth > 0)) return dest;
    const shake = this.ctx.createGain(), lfo = this.ctx.createOscillator(), amount = this.ctx.createGain();
    shake.gain.value = 1 - depth / 2;
    lfo.frequency.value = rate;
    amount.gain.value = depth / 2;
    lfo.connect(amount).connect(shake.gain);
    lfo.start(t);
    lfo.stop(t + duration + 0.05);
    shake.connect(dest);
    return shake;
  }

  /**
   * A tone with a shape other than struck-and-dying: one that swells or holds, glides from `f0` to `f1`, and may
   * waver in pitch (`vibrato`: times a second, and by how many hertz) or in loudness (`flutter`: times a second,
   * and by what share).
   */
  private voiced(type: OscillatorType, f0: number, f1: number, duration: number, gain: number, dest: AudioNode, when: number, shape: 'swell' | 'hold' | 'fall',
    options: { vibrato?: [number, number]; flutter?: [number, number]; edge?: number } = {}): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator(), g = this.ctx.createGain(), t = this.ctx.currentTime + when;
    o.type = type;
    o.frequency.setValueAtTime(Math.max(1, f0), t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + duration);
    if (options.vibrato) {
      const lfo = this.ctx.createOscillator(), depth = this.ctx.createGain();
      lfo.frequency.value = options.vibrato[0];
      depth.gain.value = options.vibrato[1];
      lfo.connect(depth).connect(o.frequency);
      lfo.start(t);
      lfo.stop(t + duration + 0.05);
    }
    this.shape(g, t, duration, gain, shape, options.edge);
    o.connect(g).connect(options.flutter ? this.flutter(dest, t, duration, options.flutter[0], options.flutter[1]) : dest);
    o.start(t);
    o.stop(t + duration + 0.05);
  }

  /** Noise through a filter whose frequency moves from `f0` to `f1`, with a shape and a flutter as `voiced` has. */
  private swept(filterType: BiquadFilterType, f0: number, f1: number, q: number, duration: number, gain: number, dest: AudioNode, when: number, shape: 'swell' | 'hold' | 'fall',
    options: { flutter?: [number, number]; edge?: number } = {}): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource(), f = this.ctx.createBiquadFilter(), g = this.ctx.createGain(), t = this.ctx.currentTime + when;
    src.buffer = this.noiseBuffer;
    src.loop = true;
    f.type = filterType;
    f.Q.value = q;
    f.frequency.setValueAtTime(Math.max(10, f0), t);
    f.frequency.exponentialRampToValueAtTime(Math.max(10, f1), t + duration);
    this.shape(g, t, duration, gain, shape, options.edge);
    src.connect(f).connect(g).connect(options.flutter ? this.flutter(dest, t, duration, options.flutter[0], options.flutter[1]) : dest);
    src.start(t);
    src.stop(t + duration + 0.05);
  }

  /**
   * A MAC firing. The last of the capacitors' whine, then, a tenth of a second on, the discharge: not a crack (it
   * has no top to it at all) but a clap of thunder low in the chest, a second roll behind it, a sub that falls out
   * of hearing over two seconds, and the gun's own length of metal ringing in tones that are not a chord. The
   * heavy gun (a supercarrier's, a station's) is the same a fourth lower and half as long again, struck twice.
   */
  private macFire(att: number, bus: AudioNode, j: number, heavy: boolean): void {
    const low = heavy ? 0.75 : 1, long = heavy ? 1.5 : 1, at = 0.1;
    this.voiced('sine', 1500, 3100, at, 0.03 * att, bus, 0, 'swell');
    this.noise(0.3 * long, 'bandpass', 760 * low * j, 0.8, 0.5 * att, bus, at);
    this.noise(2.9 * long, 'lowpass', 170 * low, 0.7, 0.95 * att, bus, at, 2.8 * long);
    // The sub is given four seconds to fall to nothing, so that it is still there after two.
    this.tone('sine', 47 * low * j, 17, 4.2 * long, 0.8 * att, bus, at);
    this.tone('triangle', 94 * low * j, 29, 1.6 * long, 0.34 * att, bus, at);
    if (heavy) this.noise(0.35, 'bandpass', 520 * j, 0.8, 0.45 * att, bus, at + 0.11);
    // The roll.
    this.noise(2.9 * long, 'lowpass', 110 * low, 0.6, 0.5 * att, bus, at + 0.42, 2.8 * long);
    // The ring: three notes that are not a chord, each a pure tone with a narrow band of noise about it (a note
    // with a breath in it), and a lower one under them.
    for (const [freq, level, length] of [[1180, 0.07, 2.6], [1630, 0.045, 2.1], [2290, 0.028, 1.5]] as const) {
      this.tone('sine', freq * low * j, freq * low * j * 0.994, length * long, level * att, bus, at + 0.01);
      this.noise(length * long * 0.6, 'bandpass', freq * low * j, 32, level * 2.2 * att, bus, at + 0.01, length * long * 0.55);
    }
    this.tone('sine', 590 * low * j, 584 * low * j, 2.0 * long, 0.06 * att, bus, at + 0.01);
  }

  play(id: SignatureSound, att: number, bus: AudioNode, j: number, count: number, hold = 2): void {
    const detuneOf = this.detune;
    switch (id) {
      case 'mac_charge':
        // Capacitors filling: a whine that rises for most of a second and is loudest as it ends.
        this.voiced('sine', 210 * j, 1500 * j, 0.8, 0.055 * att, bus, 0, 'swell');
        this.voiced('sawtooth', 105 * j, 750 * j, 0.8, 0.02 * att, bus, 0, 'swell');
        this.swept('bandpass', 900, 4200, 5, 0.8, 0.03 * att, bus, 0, 'swell');
        break;
      case 'mac_fire':
        this.macFire(att, bus, j, false);
        break;
      case 'mac_fire_heavy':
        this.macFire(att, bus, j, true);
        break;
      case 'mac_impact':
        // A slug stopped by plating: a knock with no fire in it, and the plate struck like a bell: high, hard and short.
        this.noise(0.04, 'bandpass', 2300 * j, 1, 0.4 * att, bus);
        this.tone('square', 240 * j, 70, 0.12, 0.12 * att, bus);
        this.tone('sine', 62 * j, 34, 0.22, 0.14 * att, bus);
        for (const [freq, level, length] of [[1420, 0.1, 1.5], [2140, 0.07, 1.1], [3350, 0.04, 0.8]] as const) {
          this.tone('sine', freq * j, freq * j * 0.996, length, level * att, bus, 0.005);
          this.noise(length * 0.5, 'bandpass', freq * j, 30, level * 1.6 * att, bus, 0.005, length * 0.45);
        }
        break;
      case 'archer_launch':
        // Missiles leaving a pod one after another: three hollow thumps in a quarter of a second, each with the
        // rush of its motor going away.
        for (let i = 0; i < 3; i++) {
          const at = 0.085 * i * detuneOf(count + i, 0.15), k = detuneOf(count * 3 + i, 0.12);
          this.tone('sine', 150 * k, 84, 0.07, 0.15 * att, bus, at);
          this.noise(0.07, 'bandpass', 330 * k, 4.5, 0.22 * att, bus, at);
          this.swept('bandpass', 900 * k, 2700 * k, 1.2, 0.24, 0.075 * att, bus, at + 0.02, 'fall');
        }
        break;
      case 'plasma_torpedo_launch':
        // Plasma let out of its bank: a tone that climbs and wavers faster as it climbs, and a breath under it.
        this.voiced('sine', 170 * j, 540 * j, 0.85, 0.13 * att, bus, 0, 'swell', { vibrato: [11, 34] });
        this.voiced('triangle', 340 * j, 1080 * j, 0.85, 0.04 * att, bus, 0, 'swell', { vibrato: [13, 60] });
        this.swept('bandpass', 500, 1700, 1.4, 0.85, 0.06 * att, bus, 0, 'swell', { flutter: [19, 0.5] });
        this.tone('sine', 260 * j, 120, 0.3, 0.06 * att, bus, 0.85);
        break;
      case 'plasma_impact':
        // Plasma going over a hull: a slap, then a low roar that boils (it is louder and quieter seventeen times a
        // second) as it falls, and a sizzle over it.
        this.noise(0.06, 'bandpass', 700 * j, 2, 0.3 * att, bus);
        this.swept('lowpass', 520 * j, 140, 0.8, 1.4, 0.5 * att, bus, 0.01, 'fall', { flutter: [17, 0.55] });
        this.tone('sine', 120 * j, 44, 0.8, 0.28 * att, bus, 0.01);
        this.swept('highpass', 2600, 3400, 0.7, 1.2, 0.07 * att, bus, 0.03, 'fall', { flutter: [29, 0.6] });
        break;
      case 'plasma_cannon':
        // A bolt leaving a turret: a round, hollow thump, a hiss, and a short falling note after it.
        this.tone('sine', 210 * j, 88, 0.14, 0.2 * att, bus);
        this.noise(0.12, 'bandpass', 420 * j, 6, 0.24 * att, bus);
        this.noise(0.3, 'highpass', 3400, 0.7, 0.05 * att, bus, 0.01, 0.28);
        this.tone('sine', 700 * j, 380 * j, 0.18, 0.03 * att, bus, 0.03);
        break;
      case 'pulse_laser':
        // Three pulses in a sixth of a second: each a dry crack at the top of hearing, with nothing under it.
        for (let i = 0; i < 3; i++) {
          this.noise(0.018, 'highpass', 6200, 1, 0.12 * att, bus, 0.055 * i);
          this.tone('sine', 5200 * j, 3000 * j, 0.03, 0.05 * att, bus, 0.055 * i);
        }
        break;
      case 'projector_charge':
        // The projector gathering: two whines a fifth apart that climb for a second, and a hiss that climbs with them.
        this.voiced('sine', 400 * j, 2600 * j, 1.1, 0.05 * att, bus, 0, 'swell');
        this.voiced('sine', 600 * j, 3900 * j, 1.1, 0.022 * att, bus, 0, 'swell');
        this.voiced('sawtooth', 200 * j, 1300 * j, 1.1, 0.014 * att, bus, 0, 'swell');
        this.swept('bandpass', 1500, 5200, 4, 1.1, 0.03 * att, bus, 0, 'swell');
        break;
      case 'projector_fire': {
        // The beam: it opens with a tearing crack, then holds as an organ holds a chord (a note, its fifth and
        // their octaves, each a little out of tune with its twin, so that the whole beats) with a rasp torn across
        // it forty-six times a second, and at the end it is cut off, not let die.
        const length = Math.max(0.6, Math.min(6, hold));
        this.voiced('sine', 2600, 5200, 0.12, 0.03 * att, bus, 0, 'swell');
        this.noise(0.07, 'bandpass', 1300, 0.9, 0.4 * att, bus, 0.1);
        for (const [freq, level] of [[98, 0.13], [147, 0.075], [196, 0.064], [294, 0.038], [392, 0.026]] as const) {
          this.voiced('sawtooth', freq * j, freq * j, length, level * att, bus, 0.1, 'hold');
          this.voiced('sawtooth', freq * j * 1.007, freq * j * 1.007, length, level * 0.7 * att, bus, 0.1, 'hold');
        }
        this.voiced('sine', 49 * j, 49 * j, length, 0.2 * att, bus, 0.1, 'hold');
        this.swept('bandpass', 1900, 1900, 0.9, length, 0.2 * att, bus, 0.1, 'hold', { flutter: [46, 0.7] });
        this.swept('highpass', 5000, 5000, 0.7, length, 0.045 * att, bus, 0.1, 'hold', { flutter: [23, 0.6] });
        this.tone('sine', 800, 180, 0.14, 0.05 * att, bus, 0.1 + length);
        break;
      }
      case 'javelin_launch':
        // A torpedo thrown clear of its rack by gas, then its motor lighting: a thud, and a tenth of a second on, a rush.
        this.noise(0.09, 'lowpass', 260 * j, 0.9, 0.3 * att, bus);
        this.tone('sine', 96 * j, 54, 0.12, 0.2 * att, bus);
        this.swept('bandpass', 480 * j, 1500 * j, 1.5, 0.34, 0.1 * att, bus, 0.11, 'fall');
        this.tone('sawtooth', 180 * j, 430 * j, 0.26, 0.03 * att, bus, 0.11);
        break;
      case 'overload_launch':
        // An electrical snap: a click, a note that falls the length of the scale in a twentieth of a second, and a
        // mains buzz that is gone in a fifth.
        this.noise(0.012, 'highpass', 4500, 1, 0.4 * att, bus);
        this.tone('square', 1800 * j, 240, 0.05, 0.13 * att, bus);
        this.voiced('square', 100, 96, 0.2, 0.06 * att, bus, 0.01, 'fall', { flutter: [50, 0.8] });
        this.noise(0.16, 'bandpass', 3000 * j, 8, 0.06 * att, bus, 0.01, 0.15);
        break;
      case 'overload_impact': {
        // A barrier's emitters shorting out: a thump, crackles that come thick at first and then further and
        // further apart as the discharge spreads, and the emitters' own note falling away.
        this.tone('sine', 82 * j, 40, 0.2, 0.07 * att, bus);
        for (let i = 0; i < 12; i++) {
          const at = 0.03 * i + 0.0055 * i * i * detuneOf(count + i, 0.2);
          this.noise(0.016, 'bandpass', 2500 + 4000 * (detuneOf(count * 7 + i, 0.5) - 0.5), 1.5, (0.55 - 0.03 * i) * att, bus, at);
        }
        this.tone('sine', 2400 * j, 300, 0.6, 0.05 * att, bus, 0.02);
        break;
      }
      case 'shield_hit':
        // An energy shield taking a blow (another setting's: not a kinetic barrier's two falling tones): a low
        // note and its fifth that rise a little and shake, and a fizz.
        this.voiced('sine', 320 * j, 385 * j, 0.4, 0.12 * att, bus, 0, 'fall', { flutter: [38, 0.7] });
        this.voiced('sine', 480 * j, 578 * j, 0.32, 0.06 * att, bus, 0, 'fall', { flutter: [38, 0.7] });
        this.noise(0.2, 'highpass', 5200, 0.8, 0.012 * att, bus, 0, 0.18);
        break;
      case 'shield_down':
        // An energy shield failing: a note that drops two octaves, a hiss that drops with it, and crackles after.
        this.tone('sine', 240 * j, 60, 0.5, 0.15 * att, bus);
        this.swept('bandpass', 3000, 800, 3, 0.7, 0.07 * att, bus, 0, 'fall');
        for (let i = 0; i < 6; i++) this.noise(0.02, 'bandpass', 2200 + 500 * i, 4, 0.1 * att, bus, 0.1 + 0.08 * i * detuneOf(count + i, 0.3));
        break;
    }
  }
}
