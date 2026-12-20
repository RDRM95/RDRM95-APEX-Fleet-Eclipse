/**
 * One molten stream. The high splatter and low tumbling body share an
 * irregular grain clock. Keep the audio graph constant even in slow motion.
 * Only the brief launch and release transients are one-shots.
 */
export class MetalStream {
  private readonly gate: GainNode;
  private readonly low: BiquadFilterNode;
  private readonly high: BiquadFilterNode;
  private readonly grit: GainNode;
  private readonly body: GainNode;
  private readonly source: AudioBufferSourceNode;
  private next: number;
  private closed = false;

  constructor(private readonly ctx: AudioContext, noise: AudioBuffer, output: AudioNode,
              private readonly pitch: number, level: number, private readonly inside: boolean,
              private seed: number, private readonly release: () => void) {
    const t = ctx.currentTime;
    this.gate = ctx.createGain();
    this.gate.gain.value = level;
    this.gate.connect(output);
    this.low = ctx.createBiquadFilter();
    this.low.type = 'lowpass';
    this.low.Q.value = 2;
    this.high = ctx.createBiquadFilter();
    this.high.type = 'bandpass';
    this.high.Q.value = 1.7;
    this.grit = ctx.createGain();
    this.body = ctx.createGain();
    this.grit.gain.value = this.body.gain.value = 0;
    this.source = ctx.createBufferSource();
    this.source.buffer = noise;
    this.source.loop = true;
    this.source.connect(this.low).connect(this.body).connect(this.gate);
    this.source.connect(this.high).connect(this.grit).connect(this.gate);
    this.next = t;
    this.source.start(t, this.random() * 1.9);
    this.source.stop(t + 25); // Fail-safe if a tab is suspended before its next frame.
  }

  private random() {
    this.seed = (Math.imul(this.seed, 1664525) + 1013904223) >>> 0;
    return this.seed / 4294967296;
  }

  /** Use real elapsed audio time for texture. The emission itself follows
   * the actual mount, including an interrupted burst or speed change. */
  sustain(seconds: number) {
    if (this.closed || seconds <= 0) return;
    const now = this.ctx.currentTime;
    const horizon = now + Math.min(seconds, .24);
    this.next = Math.max(now, this.next);
    while (this.next < horizon) {
      const t = this.next;
      const span = .025 + this.random() * .043;
      const dense = this.random();
      const weight = (.15 + this.random() * .36) * (this.inside ? .28 : 1);
      this.low.frequency.setTargetAtTime((240 + dense * 285) * this.pitch, t, .012);
      this.high.frequency.setTargetAtTime((840 + this.random() * 2120) * this.pitch * (this.inside ? .36 : 1), t, .004);
      this.body.gain.setTargetAtTime(.53 + .41 * dense, t, .004);
      this.body.gain.setTargetAtTime(.18, t + span * .55, .017);
      this.grit.gain.setTargetAtTime(weight, t, .0025);
      this.grit.gain.setTargetAtTime(.021, t + span * .34, .008);
      this.next = t + span;
      this.body.gain.setTargetAtTime(0, this.next, .023);
      this.grit.gain.setTargetAtTime(0, this.next, .013);
    }
  }

  stop(recoil = true) {
    if (this.closed) return;
    this.closed = true;
    const t = this.ctx.currentTime;
    this.gate.gain.setTargetAtTime(0, t, .009);
    this.source.stop(t + .075);
    if (recoil) this.release();
  }
}
