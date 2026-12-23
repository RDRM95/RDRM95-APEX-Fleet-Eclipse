/** The existing near mix through 50 km, then a progressively softer
 * rolloff for wide tactical and free views. No permanent gain floor. */
export function exteriorGain(km: number): number {
  if (!Number.isFinite(km)) return 0;
  const far = km - 50;
  const range = far <= 0 ? Math.max(0, km) : 50 + 2 * far / (1 + Math.sqrt(1 + far / 160));
  return 25 / (25 + range);
}

/** Reject only after applying the same listener gain as the mixer. */
export const MIN_EVENT_LEVEL = .006;

/**
 * The exterior feed has its own dry and reflected paths. A single scene change
 * can shade every current voice, including a long burst that started outside.
 * Console and shipboard cues bypass these nodes.
 */
export function distanceCutoff(km: number): number {
  const d = Math.max(0, km);
  return 1450 + 15750 / (1 + d / 13) ** 1.45;
}

/** Relative level of a battle event in the score's short activity memory. */
export function activityAfter(current: number, seconds: number, amount = 0): number {
  return Math.max(0, Math.min(1, current * Math.exp(-Math.max(0, seconds) / 2.8) + amount));
}

export function colourOf(activity: number, alert: number, bridge: boolean) {
  const pressure = Math.max(0, Math.min(1, Math.max(activity, alert)));
  return {
    // Leave room for near-field sounds, especially a warning inside the ship.
    bed: (bridge ? 0.68 : 0.88) * (1 - 0.38 * pressure),
    air: 0.018 * (1 - pressure),
    pulse: 0.022 * pressure,
    cutoff: bridge ? 1650 : 18800,
  };
}

export class Exterior {
  readonly dry: GainNode;
  readonly wet: GainNode;
  private readonly window: BiquadFilterNode;
  private bridge = false;

  constructor(private readonly ctx: AudioContext, output: GainNode, space: ConvolverNode) {
    this.window = ctx.createBiquadFilter();
    this.window.type = 'lowpass';
    this.window.Q.value = -2;
    this.window.frequency.value = Math.min(ctx.sampleRate * 0.45, colourOf(0, 0, false).cutoff);
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.connect(this.window).connect(output);
    this.wet.connect(space);
  }

  vacuum(silent: boolean): void {
    const now = this.ctx.currentTime;
    this.dry.gain.setTargetAtTime(silent ? 0 : 1, now, 0.025);
    this.wet.gain.setTargetAtTime(silent ? 0 : this.bridge ? 0.48 : 1, now, 0.025);
  }

  relocate(inside: boolean, silent: boolean): void {
    if (this.bridge === inside) return;
    this.bridge = inside;
    const cutoff = Math.min(this.ctx.sampleRate * 0.45, colourOf(0, 0, inside).cutoff);
    this.window.frequency.setTargetAtTime(cutoff, this.ctx.currentTime, 0.075);
    this.wet.gain.setTargetAtTime(silent ? 0 : inside ? 0.48 : 1, this.ctx.currentTime, 0.11);
  }
}

/**
 * Two slow upper voices over the original A pedal. The open fifth fades
 * towards a pulsing minor third in danger. Each has one oscillator envelope
 * on the audio clock, so even a stalled video frame leaves continuous sound.
 */
export class Ambience {
  readonly bed: GainNode;
  private readonly air: GainNode;
  private readonly pulse: GainNode;
  private lastPressure = -1;
  private lastBridge = false;

  constructor(private readonly ctx: AudioContext, output: GainNode) {
    this.bed = ctx.createGain();
    this.bed.gain.value = 0;
    this.bed.connect(output);
    const layer = (hz: number, rate: number, pan: number): GainNode => {
      const voice = ctx.createOscillator();
      voice.type = 'sine';
      voice.frequency.value = hz;
      const swell = ctx.createOscillator(), depth = ctx.createGain(), envelope = ctx.createGain();
      swell.frequency.value = rate;
      depth.gain.value = 0.43;
      envelope.gain.value = 0.54;
      swell.connect(depth).connect(envelope.gain);
      const channel = ctx.createGain();
      channel.gain.value = 0;
      voice.connect(envelope).connect(channel);
      if (typeof ctx.createStereoPanner === 'function') {
        const panner = ctx.createStereoPanner();
        panner.pan.value = pan;
        channel.connect(panner).connect(this.bed);
      } else channel.connect(this.bed);
      voice.start();
      swell.start();
      return channel;
    };
    this.air = layer(329.55, 0.043, -0.35);
    this.pulse = layer(130.81, 0.83, 0.29);
    this.update(0, 0, false);
  }

  update(activity: number, alert: number, inside: boolean): void {
    const pressure = Math.max(activity, alert);
    if (Math.abs(this.lastPressure - pressure) < 0.025 && inside === this.lastBridge) return;
    const t = this.ctx.currentTime;
    const mix = colourOf(activity, alert, inside);
    const tau = this.lastPressure < 0 ? 0.52 : pressure > this.lastPressure ? 0.19 : 0.85;
    this.bed.gain.setTargetAtTime(mix.bed, t, tau);
    this.air.gain.setTargetAtTime(mix.air, t, 1.2);
    this.pulse.gain.setTargetAtTime(mix.pulse, t, 0.58);
    this.lastPressure = pressure;
    this.lastBridge = inside;
  }
}
