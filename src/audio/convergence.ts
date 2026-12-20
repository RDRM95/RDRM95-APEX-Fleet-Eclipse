import type { Exterior } from './field';

/**
 * Original music for the Earth defence. The existing ambience supplies a low A and E.
 * These lines move through A Dorian above that pedal. Times are beats at 88 bpm and
 * pitches are MIDI numbers. Everything runs on the audio clock, including the rests.
 */
const BEAT = 60 / 88;
type Note = readonly [start: number, pitch: number, beats: number];
type Instrument = 'horn' | 'bow' | 'reed' | 'glass' | 'growl';
interface Phrase {
  instrument: Instrument;
  chord: readonly [number, number, number, number];
  line: readonly Note[];
  /** Centre frequencies of the opening and closing noise filters. */
  sweep: readonly [number, number];
}

// The opening descends to B. Later arrivals answer it in different registers.
// A final D major sixth above A puts the rising fourth in the foreground.
const phrases: Record<string, Phrase> = {
  opening: { instrument: 'bow', chord: [33, 52, 55, 60], sweep: [220, 900],
    line: [[0, 64, 2.4], [2.5, 60, 1], [3.5, 57, 1.5], [5.5, 59, 3]] },
  alliance: { instrument: 'horn', chord: [33, 48, 55, 64], sweep: [320, 2100],
    line: [[0, 57, 1.2], [1.5, 64, .45], [2, 60, 1.6], [4, 62, .8], [5, 64, 2.8]] },
  turian: { instrument: 'horn', chord: [43, 50, 57, 59], sweep: [310, 2750],
    line: [[0, 55, .7], [.75, 62, .6], [1.5, 59, 1.1], [3, 57, 1], [4.5, 62, 2]] },
  asari: { instrument: 'glass', chord: [42, 52, 57, 60], sweep: [780, 4200],
    line: [[0, 76, 1.8], [1, 72, 1.8], [2.5, 69, 2], [4, 67, 1.6], [5, 64, 3]] },
  salarian: { instrument: 'reed', chord: [38, 50, 57, 64], sweep: [500, 3250],
    line: [[0, 64, .4], [.5, 69, .7], [1.5, 66, .7], [2.5, 62, 1.8], [4.5, 64, 2]] },
  quarian: { instrument: 'bow', chord: [36, 48, 55, 62], sweep: [460, 1720],
    line: [[0, 60, .6], [.75, 62, .6], [1.5, 67, 2], [4, 64, .6], [5, 62, 2.5]] },
  geth: { instrument: 'glass', chord: [40, 47, 55, 62], sweep: [1600, 400],
    line: [[0, 71, .4], [.5, 64, .4], [1.5, 67, 1], [3, 74, .5], [3.75, 71, .6], [4.5, 67, 2]] },
  cerberus: { instrument: 'reed', chord: [33, 48, 52, 59], sweep: [1700, 255],
    line: [[0, 57, .65], [1, 52, .45], [1.5, 59, 1.75], [3.5, 60, .45], [4.25, 55, 2]] },
  reaper: { instrument: 'growl', chord: [33, 40, 48, 55], sweep: [1800, 84],
    line: [[0, 45, 1.4], [2, 40, .85], [3.5, 43, 2.8], [6.5, 36, 2.5]] },
  unsc: { instrument: 'horn', chord: [36, 43, 52, 59], sweep: [170, 3320],
    line: [[0, 52, .65], [.75, 55, .65], [1.5, 62, 1.9], [3.5, 59, .5], [4, 60, 2.5]] },
  imperium: { instrument: 'growl', chord: [38, 45, 50, 57], sweep: [2900, 142],
    line: [[0, 50, 1.8], [2, 57, .65], [2.75, 52, 1.55], [4.5, 55, 1], [5.5, 50, 2.8]] },
  starfleet: { instrument: 'reed', chord: [43, 50, 59, 64], sweep: [260, 5050],
    line: [[0, 59, 1], [1, 64, 1.25], [2.5, 69, .45], [3, 67, 1.5], [5, 62, 2.5]] },
  sangheili: { instrument: 'glass', chord: [40, 50, 55, 59], sweep: [4100, 620],
    line: [[0, 67, 1.2], [1, 71, .6], [1.75, 74, 1.2], [3.5, 69, 1], [4.5, 64, 3]] },
  galactic_empire: { instrument: 'horn', chord: [33, 43, 50, 57], sweep: [112, 1380],
    line: [[0, 45, 1.35], [1.5, 52, .7], [2.25, 55, 1.25], [3.5, 50, 1.25], [5, 57, 2.8]] },
  super_earth: { instrument: 'horn', chord: [38, 45, 54, 59], sweep: [210, 4650],
    line: [[0, 57, .9], [1, 62, 1.1], [2.25, 66, .5], [3, 64, .9], [4, 69, 1.8], [6, 71, 1.25], [7.5, 69, 4.5]] },
};

// Relative partials of each section. Bright attacks settle as the upper partials roll away.
const spectra: Record<Instrument, number[]> = {
  horn:  [0, 1, .83, .71, .48, .44, .27, .16, .09, .06, .03, .02],
  bow:   [0, 1, .46, .32, .13, .19, .08, .11, .05, .03, .04, .02, .01, .018],
  reed:  [0, 1, .09, .58, .03, .22, .13, .08, .03, .04],
  glass: [0, 1, .12, .025, .35, .03, .02, .02, .1],
  growl: [0, 1, .84, .16, .19, .57, .41, .12, .08, .04, .11, .06, .03],
};
const hz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);
const priority = (id: string) => id === 'super_earth' ? 3 : id === 'galactic_empire' ? 2 : id === 'opening' ? 0 : 1;

/** One finite phrase. Its music and exterior paths stay independent all the way to their respective buses. */
class Cue {
  private readonly score: GainNode;
  private readonly portal: GainNode;
  private readonly sources = new Set<AudioScheduledSourceNode>();

  constructor(private readonly ctx: AudioContext, private readonly musicOutput: GainNode, exterior: Exterior,
      private readonly waves: Map<Instrument, PeriodicWave>) {
    this.score = ctx.createGain();
    this.portal = ctx.createGain();
    this.score.connect(this.musicOutput);
    this.portal.connect(exterior.dry);
    const send = ctx.createGain();
    send.gain.value = .34;
    this.portal.connect(send).connect(exterior.wet);
  }

  private pan(output: AudioNode, position: number): AudioNode {
    if (!position || !this.ctx.createStereoPanner) return output;
    const pan = this.ctx.createStereoPanner();
    pan.pan.value = position;
    pan.connect(output);
    return pan;
  }

  private schedule(source: AudioScheduledSourceNode, start: number, end: number) {
    this.sources.add(source);
    source.onended = () => {
      this.sources.delete(source);
      source.disconnect();
      if (!this.sources.size) {
        this.score.disconnect();
        this.portal.disconnect();
      }
    };
    source.start(start);
    source.stop(end);
  }

  release(seconds: number) {
    const now = this.ctx.currentTime;
    for (const bus of [this.score, this.portal]) {
      bus.gain.setTargetAtTime(0, now, seconds / 6);
    }
    // Cancels even notes still waiting for their beat. No JS timers outlive a battle.
    for (const source of this.sources) source.stop(now + seconds);
  }

  private voice(instrument: Instrument, pitch: number, start: number, length: number, volume: number,
      position: number, attack: number, cents = 0) {
    const ctx = this.ctx, osc = ctx.createOscillator();
    let wave = this.waves.get(instrument);
    if (!wave) {
      const partials = new Float32Array(spectra[instrument]);
      wave = ctx.createPeriodicWave(new Float32Array(partials.length), partials);
      this.waves.set(instrument, wave);
    }
    osc.setPeriodicWave(wave);
    const frequency = hz(pitch);
    osc.frequency.value = frequency;
    osc.detune.setValueAtTime(cents - (instrument === 'horn' ? 14 : 3), start);
    osc.detune.linearRampToValueAtTime(cents, start + attack);
    osc.detune.linearRampToValueAtTime(cents * .36, start + length);
    const colour = ctx.createBiquadFilter(), gain = ctx.createGain();
    colour.type = 'lowpass';
    colour.Q.value = -.6;
    colour.frequency.setValueAtTime(frequency * 2.2, start);
    colour.frequency.exponentialRampToValueAtTime(Math.min(ctx.sampleRate * .45, frequency * 10), start + attack);
    colour.frequency.exponentialRampToValueAtTime(frequency * 3, start + length);
    gain.gain.setValueAtTime(0, start);
    gain.gain.linearRampToValueAtTime(volume, start + attack);
    gain.gain.linearRampToValueAtTime(volume * .65, start + length * .79);
    const tail = instrument === 'glass' ? 1.6 : .75;
    gain.gain.exponentialRampToValueAtTime(.00001, start + length + tail);
    osc.connect(colour).connect(gain).connect(this.pan(this.score, position));
    this.schedule(osc, start, start + length + tail + .02);
  }

  playMusic(phrase: Phrase, id: string, beat: number, variation: number) {
    const final = id === 'super_earth', dark = id === 'reaper';
    // Two early reflections on the music path only. The battle's hall returns to the SFX bus.
    for (const [delay, side] of [[.079, -.65], [.137, .65]]) {
      const tap = this.ctx.createDelay(.2), gain = this.ctx.createGain();
      tap.delayTime.value = delay;
      gain.gain.value = .17;
      this.score.connect(tap).connect(gain).connect(this.pan(this.musicOutput, side));
    }
    const length = (final ? 16 : 12) * BEAT;
    const [root, tenor, alto, top] = phrase.chord;
    this.voice('bow', root, beat, length, .086, 0, .36);
    this.voice('bow', tenor, beat + .04, length, .057, -.44, .6, -6);
    this.voice('bow', alto, beat + .11, length, .046, .4, .87, 4);
    this.voice('bow', top, beat + .16, length, .035, -.28, 1.1, -5);
    this.voice('bow', top, beat + .24, length, .03, .58, 1.25, 7);
    const register = variation % 2 ? (dark ? 12 : -12) : 0;
    const lead = dark ? .122 : phrase.instrument === 'glass' ? .079 : .103;
    for (const [offset, pitch, hold] of phrase.line) {
      const start = beat + offset * BEAT;
      const attack = Math.min(hold * BEAT * .28, phrase.instrument === 'glass' ? .018 : .15);
      this.voice(phrase.instrument, pitch + register, start, hold * BEAT, lead * (hold < .8 ? .78 : 1),
        variation % 2 ? -.18 : .18, attack, 3);
      if (final || id === 'galactic_empire') {
        this.voice('bow', pitch + (final ? 0 : 12), start + .03, hold * BEAT, .055, -.36, attack, -6);
      }
    }
    // A low bow pulse answers the lead. The two concluding arrivals open into a longer phrase.
    const rhythm = final ? [0, 1.5, 3, 4, 5.5, 7.5] : dark ? [0, 2, 3.5] : [0, 1.5, 3];
    for (const offset of rhythm) this.voice('bow', root + 12, beat + offset * BEAT, .32, .061, -.12, .034);
  }

  playJump(phrase: Phrase, noise: AudioBuffer, start: number, impact: number, size: number) {
    const ctx = this.ctx;
    const [from, to] = phrase.sweep;
    const hiss = ctx.createBufferSource(), filter = ctx.createBiquadFilter(), level = ctx.createGain();
    hiss.buffer = noise;
    hiss.loop = true;
    filter.type = 'bandpass';
    filter.Q.value = 1.7;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(Math.min(ctx.sampleRate * .45, to), impact);
    filter.frequency.exponentialRampToValueAtTime(130, impact + .95);
    level.gain.setValueAtTime(.0001, start);
    level.gain.linearRampToValueAtTime(.19 * size, impact - .025);
    level.gain.exponentialRampToValueAtTime(.018, impact);
    level.gain.linearRampToValueAtTime(.28 * size, impact + .018);
    level.gain.exponentialRampToValueAtTime(.0001, impact + 1.65);
    hiss.connect(filter).connect(level).connect(this.portal);
    this.schedule(hiss, start, impact + 1.7);

    // Split the arrival across the stereo field. Twin accelerating overtones
    // converge at the opening, then give way to a short pitched pressure wave.
    for (const side of [-1, 1]) {
      const tone = ctx.createOscillator(), gain = ctx.createGain();
      const rise = to > from;
      tone.frequency.setValueAtTime((rise ? 110 : 880) * (1 + side * .12), start);
      tone.frequency.exponentialRampToValueAtTime((rise ? 660 : 110) + side * 2, impact);
      gain.gain.setValueAtTime(0, start);
      gain.gain.linearRampToValueAtTime(.032 * size, impact - .035);
      gain.gain.exponentialRampToValueAtTime(.0001, impact + .08);
      tone.connect(gain).connect(this.pan(this.portal, side * .72));
      this.schedule(tone, start, impact + .1);
    }
    const sub = ctx.createOscillator(), weight = ctx.createGain();
    sub.frequency.setValueAtTime(168, impact);
    sub.frequency.exponentialRampToValueAtTime(55, impact + .18);
    sub.frequency.exponentialRampToValueAtTime(39, impact + 1.2);
    weight.gain.setValueAtTime(0, impact);
    weight.gain.linearRampToValueAtTime(.17 * size, impact + .012);
    weight.gain.exponentialRampToValueAtTime(.048 * size, impact + .32);
    weight.gain.exponentialRampToValueAtTime(.0001, impact + 1.6);
    sub.connect(weight).connect(this.portal);
    this.schedule(sub, impact, impact + 1.65);
  }
}

/** The next arrival crossfades the previous phrase. Skip simultaneous fleets
 * from one simulation advance unless the new cue is a higher-priority finale. */
export class ConvergenceScore {
  private readonly waves = new Map<Instrument, PeriodicWave>();
  private readonly occurrences = new Map<string, number>();
  private current?: Cue;
  private lastAt = -Infinity;
  private lastPriority = 0;
  private readonly origin: number;

  constructor(private readonly ctx: AudioContext, private readonly music: GainNode,
      private readonly exterior: Exterior, private readonly noise: AudioBuffer) {
    this.origin = ctx.currentTime;
  }

  play(id: string, score: boolean, effects: boolean) {
    if (!score && (!effects || id === 'opening')) return;
    if (!Object.hasOwn(phrases, id)) id = 'alliance';
    const now = this.ctx.currentTime;
    if (now - this.lastAt < .55 && priority(id) <= this.lastPriority) return;
    this.lastAt = now;
    this.lastPriority = priority(id);
    this.current?.release(.23);
    const cue = new Cue(this.ctx, this.music, this.exterior, this.waves);
    this.current = cue;
    const variation = this.occurrences.get(id) ?? 0;
    this.occurrences.set(id, variation + 1);
    const phrase = phrases[id];
    const halfBeat = BEAT / 2;
    const beat = this.origin + Math.ceil((now + .24 - this.origin) / halfBeat) * halfBeat;
    if (score) cue.playMusic(phrase, id, beat, variation);
    if (effects && id !== 'opening') cue.playJump(phrase, this.noise, now + .01, beat, priority(id) === 1 ? 1 : 1.35);
  }

  dispose() {
    this.current?.release(.075);
    this.current = undefined;
    this.waves.clear();
    this.occurrences.clear();
  }
}
