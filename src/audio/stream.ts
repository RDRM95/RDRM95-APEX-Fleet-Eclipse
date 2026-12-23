import { distanceCutoff, exteriorGain } from './field';
import { STREAM_PERIOD, streamPressure } from '@/core/streamProfile';

export interface StreamPosition {
  power: number;
  level: number;
  distance: number;
  pan: number;
  stereo?: AudioParam;
  cutoff?: AudioParam;
}

/**
 * A single noise source excites a broad low resonance and a much thinner
 * surface rattle. The deep vibration blooms briefly under each pressure
 * crest. No new nodes are allocated per crest, frame or damage tick.
 */
export class MetalStream {
  private readonly gate: GainNode;
  private readonly low: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private readonly grit: GainNode;
  private readonly body: GainNode;
  private readonly source: AudioBufferSourceNode;
  private readonly resonance: OscillatorNode;
  private readonly swell: GainNode;
  private next: number;
  private closed = false;
  private duration = 0;
  private origin = 0;
  private rate = 0;
  private readonly noiseScale: number;

  constructor(private readonly ctx: AudioContext, noise: AudioBuffer, output: AudioNode,
              private readonly pitch: number, level: number, private readonly inside: boolean,
              private seed: number, private readonly release: (pressure: number) => void,
              private readonly moving?: StreamPosition) {
    const t = ctx.currentTime;
    // Keep noise power in the same bands comparable across device sample rates.
    this.noiseScale = Math.sqrt(ctx.sampleRate / (44100 * pitch));
    this.gate = ctx.createGain();
    this.gate.gain.value = level;
    this.gate.connect(output);
    this.low = ctx.createBiquadFilter();
    this.low.type = 'bandpass';
    this.low.frequency.value = 112 * pitch;
    this.low.Q.value = 1.65;
    this.high = ctx.createBiquadFilter();
    this.high.type = 'bandpass';
    this.high.Q.value = 1.6;
    this.grit = ctx.createGain();
    this.body = ctx.createGain();
    this.swell = ctx.createGain();
    this.grit.gain.value = this.body.gain.value = this.swell.gain.value = 0;
    this.source = ctx.createBufferSource();
    this.source.buffer = noise;
    this.source.loop = true;
    this.source.connect(this.low).connect(this.body).connect(this.gate);
    this.source.connect(this.high).connect(this.grit).connect(this.gate);
    this.resonance = ctx.createOscillator();
    this.resonance.type = 'triangle';
    this.resonance.frequency.value = 57 * pitch;
    this.resonance.connect(this.swell).connect(this.gate);
    this.next = t;
    this.source.start(t, this.random() * 1.9);
    this.resonance.start(t);
    this.source.stop(t + 25); // Fail-safe if a tab is suspended before its next frame.
    this.resonance.stop(t + 25);
  }

  /** Keep the same playing voice across camera moves. A short glide
   * avoids a click even when the observer cuts to the opposite flank. */
  relocate(distance: number, pan: number): void {
    const s = this.moving;
    if (!s || this.closed || !Number.isFinite(distance) || !Number.isFinite(pan)) return;
    const t = this.ctx.currentTime;
    if (Math.abs(pan - s.pan) >= .008) {
      s.stereo?.setTargetAtTime(pan, t, .034);
      s.pan = pan;
    }
    if (Math.abs(distance - s.distance) >= .04 + .005 * s.distance) {
      s.distance = distance;
      s.level = s.power * exteriorGain(distance);
      this.gate.gain.setTargetAtTime(s.level, t, .038);
      s.cutoff?.setTargetAtTime(Math.min(this.ctx.sampleRate * .45, distanceCutoff(distance)), t, .04);
    }
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Grain and pitch live on the audio clock. Pressure follows the emitter's
   * age in simulation seconds, including when a slowed burst is resumed. */
  sustain(seconds: number, duration?: number, speed = 1) {
    if (this.closed || seconds <= 0 || speed <= 0) return;
    const now = this.ctx.currentTime;
    this.duration = duration ?? Math.max(this.duration, seconds * speed);
    const age = this.duration - seconds * speed;
    // Interpolate between 20 Hz simulation updates. Only re-anchor for a
    // speed change or drift beyond a simulation step, even in slow motion.
    if (this.rate !== speed || Math.abs((now - this.origin) * speed - age) > .065) {
      if (this.next > now) {
        for (const param of [this.low.frequency, this.high.frequency, this.resonance.frequency,
          this.body.gain, this.grit.gain, this.swell.gain]) param.cancelScheduledValues(now);
      }
      this.next = now;
      this.origin = now - age / speed;
      this.rate = speed;
    }
    // Cover a slow frame or worker update without starving the running
    // voice. New timing or an interruption still cancels the queued slice.
    const horizon = now + Math.min(seconds, .24);
    this.next = Math.max(now, this.next);
    if (this.next >= horizon) return;
    while (this.next < horizon) {
      const t = this.next;
      const span = Math.min(.026 + this.random() * .024, Math.max(.014, STREAM_PERIOD / (speed * 12)));
      const dense = this.random();
      const pressure = streamPressure((t - this.origin + span * .5) * speed, this.duration);
      const weight = pressure * this.noiseScale;
      this.low.frequency.setTargetAtTime((89 + 45 * dense + 18 * pressure) * this.pitch, t, .016);
      this.high.frequency.setTargetAtTime((410 + this.random() * 460) * this.pitch * (this.inside ? .5 : 1), t, .006);
      this.body.gain.setTargetAtTime((2.42 + .51 * dense) * weight, t, .012);
      this.grit.gain.setTargetAtTime((.22 + .46 * dense) * weight * (this.inside ? .22 : 1), t, .003);
      this.grit.gain.setTargetAtTime(.05 * weight, t + span * .34, .009);
      this.resonance.frequency.setTargetAtTime((45 + 10 * pressure + 8 * dense) * this.pitch, t, .024);
      this.swell.gain.setTargetAtTime(.215 * pressure * pressure, t, .014);
      this.next = t + span;
    }
    // Fade the last slice if updates stall. During normal playback the
    // next slice replaces these targets at the same instant.
    this.body.gain.setTargetAtTime(0, this.next, .028);
    this.grit.gain.setTargetAtTime(0, this.next, .013);
    this.swell.gain.setTargetAtTime(0, this.next, .04);
  }

  stop(recoil = true) {
    if (this.closed) return;
    this.closed = true;
    const t = this.ctx.currentTime;
    this.gate.gain.setTargetAtTime(0, t, .009);
    this.source.stop(t + .075);
    this.resonance.stop(t + .075);
    if (recoil) this.release(streamPressure((t - this.origin) * this.rate, this.duration));
  }
}
