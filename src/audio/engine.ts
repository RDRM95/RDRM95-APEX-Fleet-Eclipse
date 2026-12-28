import { isSignatureSound, SIGNATURE_SOUNDS, SignatureSynth, type SignatureSound } from './signatures';
import { MetalStream, type StreamPosition } from './stream';
import { HarbourAir, harbourDistance } from './surface';
import { ConvergenceScore } from './convergence';
import { activityAfter, Ambience, distanceCutoff, Exterior, exteriorGain, MIN_EVENT_LEVEL } from './field';

/**
 * Procedural Web Audio sound design. No recorded assets: every sound is
 * synthesised (noise bursts, filtered oscillators, modulated drones). Audio
 * starts only after a user gesture, per browser policy.
 */
export type SoundId = SignatureSound
  | 'pylon_pulse'
  | 'pylon_loss'
  | 'district_collapse'
  | 'water_step'
  | 'street_strike'
  | 'walker_step'
  | 'air_crack'
  | 'oculus_pulse'
  | 'gunner_spinal'
  | 'gunner_beam'
  | 'gunner_thanix'
  | 'gunner_glance'
  | 'gunner_charge'
  | 'gunner_signal'
  | 'gunner_warning'
  | 'target_lock'
  | 'battery_ready'
  | 'ui_open'
  | 'ui_click'
  | 'ui_hover'
  | 'ui_confirm'
  | 'alert'
  | 'ma_small'
  | 'teraton'
  | 'ma_large'
  | 'hades_internal'
  | 'nuclear_internal'
  | 'nuclear_external'
  | 'thanix'
  | 'reaper_beam'
  | 'field_rupture'
  | 'hades_entry'
  | 'hull_rupture'
  | 'impact_barrier'
  | 'impact_hull'
  | 'deck_field'
  | 'deck_strike'
  | 'deck_collapse'
  | 'fighter_pass'
  | 'klendagon_charge'
  | 'klendagon_release'
  | 'klendagon_contact'
  | 'explosion_small'
  | 'explosion_large'
  | 'reaper_death'
  | 'reaper_death_small'
  | 'gardian'
  | 'torpedo'
  // Added 7 Dec 2026 (the owner: "subtle sounds, improve existing sound effects").
  | 'rail_fire'
  | 'barrier_down'
  | 'fighter_launch'
  | 'helm_bell'
  | 'console_blip'
  | 'klaxon';

export interface AudioSettings {
  master: number;
  sfx: number;
  music: number;
  muted: boolean;
  /**
   * Silent vacuum: nothing that happens outside the ship is heard, because nothing carries it. What is left is
   * what a crew would hear: the interface, and in the gun sight the ship's own guns and the blows on its own hull,
   * which come through the structure. Off (the default): the simulated observer hears the battle, as a film does.
   */
  vacuum?: boolean;
}

/** Sounds made outside the listener's own ship: silent with `vacuum` on. */
const CITY: ReadonlySet<SoundId> = new Set<SoundId>(['street_strike', 'walker_step', 'water_step', 'air_crack',
  'pylon_pulse', 'pylon_loss', 'district_collapse']);
const OUTSIDE: ReadonlySet<SoundId> = new Set<SoundId>([...CITY, 'oculus_pulse', 'ma_small', 'ma_large', 'teraton', 'hades_internal', 'nuclear_internal', 'nuclear_external', 'thanix', 'reaper_beam',
  'field_rupture', 'hades_entry', 'hull_rupture',
  'impact_barrier', 'impact_hull', 'explosion_small', 'explosion_large', 'reaper_death', 'reaper_death_small', 'gardian', 'torpedo', 'rail_fire', 'barrier_down', 'fighter_launch', 'fighter_pass',
  'klendagon_charge', 'klendagon_release', 'klendagon_contact', ...SIGNATURE_SOUNDS]);

// Preserve a few slots for contact cues even during a large simultaneous salvo.
// Longer voices need time to decay before another can start.
const MIN_INTERVAL: Partial<Record<SoundId, number>> = {
  street_strike: .62, air_crack: .27,
  pylon_pulse: .39, pylon_loss: .82, district_collapse: .81,
  mac_charge: .28, mac_fire: .35, mac_fire_heavy: .6, mac_impact: .18,
  projector_charge: .4, projector_fire: .55, pulse_laser: .15, plasma_cannon: .09, plasma_impact: .16,
  archer_launch: .15, javelin_launch: .12, overload_launch: .12, overload_impact: .18,
  plasma_torpedo_launch: .22, shield_hit: .15, shield_down: .3,
  klendagon_charge: 0.18, klendagon_release: 0.65, klendagon_contact: 0.58,
  field_rupture: 0.24, hades_entry: 0.145, hull_rupture: 0.205,
  impact_hull: 0.088, impact_barrier: 0.092, barrier_down: 0.31,
  deck_strike: 0.14, deck_field: 0.14, deck_collapse: 0.43, fighter_pass: 0.52,
  explosion_large: 0.26, explosion_small: 0.105, reaper_death: 1.3, reaper_death_small: 0.68,
  reaper_beam: 0.26, teraton: 0.36, rail_fire: 0.14, ma_large: 0.09, thanix: 0.14, gardian: 0.08,
};
const FOREGROUND: ReadonlySet<SoundId> = new Set<SoundId>([
  'street_strike', 'walker_step', 'water_step', 'pylon_loss', 'district_collapse',
  'klendagon_charge', 'klendagon_release', 'klendagon_contact',
  'field_rupture', 'hades_entry', 'hull_rupture',
  'mac_fire_heavy', 'projector_fire', 'shield_down',
  'impact_hull', 'impact_barrier', 'barrier_down', 'explosion_large', 'reaper_death', 'reaper_death_small', 'fighter_pass',
]);

/**
 * How much of a sound is sent into the space it is heard in (a long dark tail, as of a large hull or a hall): 0 to
 * 1. The interface is dry; a small gun has a little; an explosion and a heavy gun have the most. Pure, so it can
 * be tested.
 */
export function spaceOf(id: SoundId): number {
  if (id === 'street_strike' || id === 'air_crack') return .49;
  if (id === 'walker_step' || id === 'water_step') return .36;
  if (id === 'pylon_loss' || id === 'district_collapse') return .5;
  if (id === 'pylon_pulse') return .34;
  if (id.startsWith('ui') || id === 'alert' || id === 'target_lock' || id === 'battery_ready' || id === 'gunner_glance' || id === 'gunner_warning' || id === 'console_blip') return 0;
  if (id === 'field_rupture' || id === 'hull_rupture') return 0.41;
  if (id === 'hades_entry') return 0.24;
  if (id === 'mac_fire' || id === 'mac_fire_heavy') return 0.5;
  if (id === 'pulse_laser' || id === 'overload_launch') return 0.06;
  if (id === 'plasma_impact' || id === 'shield_down') return 0.42;
  if (id === 'mac_impact' || id === 'projector_charge' || id === 'mac_charge' || id === 'shield_hit' || id === 'overload_impact' || id === 'plasma_torpedo_launch') return 0.32;
  if (id.startsWith('deck_')) return 0.09;
  if (id.startsWith('klendagon_')) return id === 'klendagon_charge' ? 0.26 : 0.5;
  if (id === 'teraton' || id.startsWith('nuclear_') || id === 'explosion_large' || id === 'reaper_death' || id === 'rail_fire') return 0.5;
  if (id === 'reaper_beam' || id === 'explosion_small' || id === 'reaper_death_small' || id === 'hades_internal' || id === 'barrier_down') return 0.42;
  if (id === 'ma_large' || id === 'thanix' || id === 'impact_hull' || id === 'impact_barrier' || id === 'oculus_pulse') return 0.32;
  if (id === 'helm_bell' || id === 'klaxon') return 0.25;
  return 0.16;
}

/**
 * The same gun fired a hundred times is not the same sound a hundred times: each playing is tuned a little off
 * the last, by a factor between 1 − `spread` and 1 + `spread`, the same for the same count. Pure.
 */
export function detuneOf(count: number, spread = 0.06): number {
  const x = Math.sin(count * 12.9898 + 4.1414) * 43758.5453;
  return 1 + (2 * (x - Math.floor(x)) - 1) * spread;
}

/**
 * Where a sound is heard from, −1 hard left to 1 hard right: `across` is how far to the camera's right the thing
 * is and `distance` how far away it is, in the same units. Never hard over: a thing dead abeam is 0.8. Pure.
 */
export function panOf(across: number, distance: number): number {
  if (!(distance > 1e-9) || !Number.isFinite(across)) return 0;
  return Math.max(-0.8, Math.min(0.8, (across / distance) * 0.8));
}

/** What the listener is in: nothing (a free view of the battle), with a ship (its drives are heard), or on a bridge. */
export interface AudioScene {
  seat: 'none' | 'ship' | 'bridge';
  /** The ship's main drive, 0 to 1. */
  thrust: number;
  /** 0 all well, 0.5 action stations, 1 the hull failing. */
  alert: number;
}

/**
 * The levels of the beds that sound all the time, from what the listener is in. On a bridge: air and the hum of
 * the ship, and the drive felt through the deck. With a ship, from outside: its drive. Otherwise nothing. All are
 * quiet: the loudest is under a tenth of a gun. Pure.
 */
export function sceneLevels(scene: AudioScene): { air: number; hum: number; drive: number } {
  const thrust = Math.max(0, Math.min(1, scene.thrust));
  if (scene.seat === 'bridge') return { air: 0.026, hum: 0.012, drive: 0.012 + 0.03 * thrust };
  if (scene.seat === 'ship') return { air: 0, hum: 0, drive: 0.01 + 0.05 * thrust };
  return { air: 0, hum: 0, drive: 0 };
}

export class AudioEngine {
  private ctx?: AudioContext;
  private master?: GainNode;
  private sfxBus?: GainNode;
  private musicBus?: GainNode;
  private noiseBuffer?: AudioBuffer;
  private signatures?: SignatureSynth;
  private ambience?: Ambience;
  private ambienceRequested = false;
  private convergenceActive = false;
  private convergence?: ConvergenceScore;
  private transit?: ConvergenceScore;
  private exterior?: Exterior;
  private harbour?: HarbourAir;

  /** No context or active surface battle means no dedicated audio graph. */
  setHarbour(time?: number, altitudeKm = 0): boolean {
    const { muted, master, sfx, vacuum } = this.settings;
    if (time === undefined || !this.ctx || !this.exterior || !this.noiseBuffer ||
        muted || master <= 0 || sfx <= 0 || vacuum) {
      this.harbour?.dispose();
      this.harbour = undefined;
      return false;
    }
    this.harbour ??= new HarbourAir(this.ctx, this.noiseBuffer, this.exterior);
    this.harbour.update(time, altitudeKm);
    return true;
  }
  private activity = 0;
  private noiseOffset = 0;
  private lastDrive = -1;
  private lastMuted = false;
  private lastSeat?: AudioScene['seat'];
  private nextRecovery = 0;
  private recovering = false;
  private lastPlay = new Map<SoundId, number>();
  private lastCapitalStep = -Infinity;
  private lastStream = { capital: -Infinity, destroyer: -Infinity, ascendant: -Infinity };
  /** The space sounds are sent into: a long dark tail made once from noise. */
  private space?: ConvolverNode;
  /** How many times each sound has been played, for its tuning (see detuneOf). */
  private played = new Map<SoundId, number>();
  /** The beds that sound all the time (see sceneLevels), made the first time a scene is set. */
  private beds?: { air: GainNode; hum: GainNode; drive: GainNode; driveTone: OscillatorNode };
  private nextBlip = 0;
  private nextKlaxon = 0;
  settings: AudioSettings = { master: 0.8, sfx: 0.9, music: 0.5, muted: false };
  /** Max simultaneous one-shots per 100 ms window to avoid clipping during big battles. */
  private budget = 0;
  private budgetTime = 0;

  get ready(): boolean {
    return !!this.ctx;
  }

  /** A separate output from the same final mix. Disconnect only this tap
   * on stop so a film never reroutes speakers or requests input devices. */
  captureMix(): { stream: MediaStream; release: () => void } | undefined {
    this.init();
    const master = this.master;
    if (!master || !this.ctx?.createMediaStreamDestination) return;
    const output = this.ctx.createMediaStreamDestination();
    master.connect(output);
    return {
      stream: output.stream,
      release() {
        master.disconnect(output);
        for (const track of output.stream.getTracks()) track.stop();
      },
    };
  }

  /** Focus and visibility events can race autoplay restrictions. Leave a
   * rejected context available for the next actual input gesture. */
  resumeIfInterrupted(): Promise<void> | undefined {
    const ctx = this.ctx;
    if (!ctx || (ctx.state !== 'suspended' && String(ctx.state) !== 'interrupted')) return;
    try { return ctx.resume().catch(() => {}); }
    catch { /* Some engines throw synchronously if a device was removed. */ }
  }

  // An output-device interruption can occur while filming without a tab
  // switch or key press. Retry only a previously acquired visible context.
  // Use wall time because currentTime freezes while suspended. A pending
  // autoplay request never blocks a later, explicit input gesture.
  private recoverPlayback(ctx: AudioContext) {
    if (ctx.state === 'running') { this.nextRecovery = 0; return; }
    if (ctx.state === 'closed' || this.recovering || this.settings.muted ||
        (typeof document !== 'undefined' && document.hidden)) return;
    const now = performance.now();
    if (now < this.nextRecovery) return;
    this.nextRecovery = now + 1000;
    const recovery = this.resumeIfInterrupted();
    if (!recovery) return;
    this.recovering = true;
    void recovery.then(() => { this.recovering = false; });
  }

  /** Must be called from a user gesture. */
  init(): void {
    if (this.ctx) {
      this.resumeIfInterrupted();
      return;
    }
    const Ctx = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!Ctx) return;
    this.ctx = new Ctx();
    this.master = this.ctx.createGain();
    // A remembered mute must be effective before the first gesture's click.
    this.master.gain.value = this.settings.muted ? 0 : this.settings.master;
    this.sfxBus = this.ctx.createGain();
    this.musicBus = this.ctx.createGain();
    this.sfxBus.gain.value = this.settings.sfx;
    this.musicBus.gain.value = this.settings.music;
    const comp = this.ctx.createDynamicsCompressor();
    comp.threshold.value = -14;
    comp.ratio.value = 6;
    this.sfxBus.connect(comp);
    this.musicBus.connect(comp);
    // The compressor's attack lets through the first few milliseconds of a
    // fleet-wide volley. Leave normal levels untouched and round only peaks
    // to below digital full scale. The input pad gives the curve 6 dB of
    // headroom for overlapping transients before the master volume.
    if (typeof this.ctx.createWaveShaper === 'function') {
      const pad = this.ctx.createGain(), ceiling = this.ctx.createWaveShaper();
      pad.gain.value = 0.5;
      const curve = new Float32Array(4097);
      for (let i = 0; i < curve.length; i++) {
        const x = i / 1024 - 2;
        const excess = Math.abs(x) - 0.66;
        curve[i] = excess <= 0 ? x : Math.sign(x) * (0.66 + 0.27 * Math.tanh(excess / 0.27));
      }
      ceiling.curve = curve;
      comp.connect(pad).connect(ceiling).connect(this.master);
    } else comp.connect(this.master);
    this.master.connect(this.ctx.destination);
    const len = this.ctx.sampleRate * 2;
    this.noiseBuffer = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = this.noiseBuffer.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    // The space: two seconds of noise dying away, each channel its own, darkened so that the tail is a rumble
    // and not a hiss.
    const tail = Math.floor(this.ctx.sampleRate * 2.2);
    const impulse = this.ctx.createBuffer(2, tail, this.ctx.sampleRate);
    for (let c = 0; c < 2; c++) {
      const data = impulse.getChannelData(c);
      let smooth = 0;
      for (let i = 0; i < tail; i++) {
        const t = i / tail;
        smooth += ((Math.random() * 2 - 1) - smooth) * (0.5 - 0.42 * t);
        data[i] = smooth * Math.exp(-5.2 * t) * (i < 400 ? i / 400 : 1);
      }
      // Discrete, asymmetric early reflections precede the diffuse metal tail.
      // The convolver normalises the complete impulse, including these taps.
      data[Math.round(this.ctx.sampleRate * (c ? 0.022 : 0.015))] += 5;
      data[Math.round(this.ctx.sampleRate * (c ? 0.037 : 0.049))] -= 3.5;
    }
    this.space = this.ctx.createConvolver();
    this.space.buffer = impulse;
    this.exterior = new Exterior(this.ctx, this.sfxBus, this.space);
    const wet = this.ctx.createGain();
    wet.gain.value = 0.9;
    this.space.connect(wet).connect(this.sfxBus);
    this.applySettings();
    // A direct scenario launch can precede the first gesture that enables audio.
    if (this.ambienceRequested) this.startAmbience(this.convergenceActive ? 'convergence' : undefined);
  }

  /** A sound's own way to the listener: placed left or right, and a share of it sent into the space. */
  private voice(id: SoundId, pan: number, distance: number, endPan?: number, moving?: StreamPosition, aboard = false, cityCutoff?: number): AudioNode {
    const ctx = this.ctx!;
    const city = cityCutoff !== undefined;
    const field = !aboard && OUTSIDE.has(id) ? (city ? this.harbour : this.exterior) : undefined;
    // A distant salvo loses brightness before it loses body. Substitute this
    // filter for the input gain, keeping the same per-event node count.
    let out: AudioNode;
    if (field && (distance > 2 || moving || (city && distance > .45))) {
      const filter = ctx.createBiquadFilter();
      filter.type = 'lowpass';
      filter.frequency.value = Math.min(ctx.sampleRate * 0.45, cityCutoff ?? distanceCutoff(distance));
      filter.Q.value = -2;
      if (moving) moving.cutoff = filter.frequency;
      out = filter;
    } else out = ctx.createGain();
    let last: AudioNode = out;
    if ((pan || endPan || moving) && typeof ctx.createStereoPanner === 'function') {
      const panner = ctx.createStereoPanner();
      panner.pan.value = Math.max(-1, Math.min(1, pan));
      if (moving) moving.stereo = panner.pan;
      if (endPan !== undefined) {
        // The drive crosses the listener just as the pitched component bends down.
        panner.pan.setTargetAtTime(Math.max(-1, Math.min(1, endPan)), ctx.currentTime + 0.125, 0.105);
      }
      out.connect(panner);
      last = panner;
    }
    last.connect(field?.dry ?? this.sfxBus!);
    const send = spaceOf(id);
    if (send > 0 && this.space) {
      const share = ctx.createGain();
      share.gain.value = send;
      last.connect(share).connect(field?.wet ?? this.space);
    }
    return out;
  }

  applySettings(): void {
    if (!this.ctx || !this.master || !this.sfxBus || !this.musicBus) return;
    const s = this.settings;
    this.exterior?.vacuum(!!s.vacuum);
    if (this.harbour && (s.muted || s.vacuum || s.master <= 0 || s.sfx <= 0)) this.setHarbour();
    if (s.muted || s.vacuum) this.activity = 0;
    this.master.gain.setTargetAtTime(s.muted ? 0 : s.master, this.ctx.currentTime, 0.05);
    this.sfxBus.gain.setTargetAtTime(s.sfx, this.ctx.currentTime, 0.05);
    this.musicBus.gain.setTargetAtTime(s.music, this.ctx.currentTime, 0.05);
  }

  private noise(duration: number, filterType: BiquadFilterType, freq: number, q: number, gain: number, dest: AudioNode, when = 0, decay = duration): void {
    if (!this.ctx || !this.noiseBuffer) return;
    const src = this.ctx.createBufferSource();
    src.buffer = this.noiseBuffer;
    src.loop = true;
    const f = this.ctx.createBiquadFilter();
    f.type = filterType;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = this.ctx.createGain();
    const t = this.ctx.currentTime + when;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.008);
    g.gain.exponentialRampToValueAtTime(0.0001, t + decay);
    src.connect(f).connect(g).connect(dest);
    // Stagger repeated layers within the same two-second sample, avoiding
    // identical transients and unintended reinforcement during a salvo.
    this.noiseOffset = (this.noiseOffset + 0.763933) % 2;
    src.start(t, this.noiseOffset);
    src.stop(t + duration + 0.05);
  }

  private tone(type: OscillatorType, f0: number, f1: number, duration: number, gain: number, dest: AudioNode, when = 0): void {
    if (!this.ctx) return;
    const o = this.ctx.createOscillator();
    o.type = type;
    const t = this.ctx.currentTime + when;
    o.frequency.setValueAtTime(f0, t);
    o.frequency.exponentialRampToValueAtTime(Math.max(1, f1), t + duration);
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(gain, t + 0.01);
    // Give long sweeps a body. A single exponential down to the noise
    // floor used to bury most of their pitch motion after the attack.
    if (duration >= 0.65) {
      g.gain.exponentialRampToValueAtTime(gain * 0.22, t + duration * 0.31);
    }
    g.gain.exponentialRampToValueAtTime(0.0001, t + duration);
    o.connect(g).connect(dest);
    o.start(t);
    o.stop(t + duration + 0.05);
  }

  /** A decelerating resonance with a delayed pitch break. Its attack and
   * crest use the audio clock, including when simulation frames arrive in bursts. */
  private sweep(dest: AudioNode, hz: number, end: number, crest: number, tail: number,
                gain: number, type: OscillatorType = 'sine', delay = 0): void {
    const ctx = this.ctx!;
    const t = ctx.currentTime + delay;
    const osc = ctx.createOscillator(), amp = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    osc.frequency.exponentialRampToValueAtTime(hz * 0.94, t + crest);
    osc.frequency.exponentialRampToValueAtTime(end * 1.15, t + crest + tail * 0.32);
    osc.frequency.exponentialRampToValueAtTime(end, t + crest + tail);
    amp.gain.setValueAtTime(0.0001, t);
    amp.gain.exponentialRampToValueAtTime(gain * 0.36, t + crest * 0.38);
    amp.gain.exponentialRampToValueAtTime(gain, t + crest);
    amp.gain.exponentialRampToValueAtTime(gain * 0.33, t + crest + tail * 0.35);
    amp.gain.exponentialRampToValueAtTime(0.0001, t + crest + tail);
    osc.connect(amp).connect(dest);
    osc.start(t);
    osc.stop(t + crest + tail + 0.01);
  }

  /**
   * Play a one-shot. `distance` is in km from the camera; volume falls off
   * with distance (not physically accurate — space is silent — but a
   * cinematic convention). `pan` places it, −1 left to 1 right (see panOf).
   */
  play(id: SoundId, distance = 0, intensity = 1, pan = 0, endPan?: number, hold?: number, aboard = false): void {
    if (!this.ctx || !this.sfxBus || this.settings.muted || this.settings.master <= 0 || this.settings.sfx <= 0) return;
    if (!this.harbour && CITY.has(id)) return;
    const outside = !aboard && OUTSIDE.has(id);
    if (this.settings.vacuum && outside) return;
    let att = outside ? intensity * exteriorGain(distance) : intensity / (1 + Math.max(0, distance) / 25);
    // Inaudible events must not take a slot from the next nearby ship.
    if (!Number.isFinite(att) || att < (outside ? MIN_EVENT_LEVEL : .02)) return;
    const now = this.ctx.currentTime;
    if (now - this.budgetTime > 0.1) {
      this.budgetTime = now;
      this.budget = 0;
    }
    const priority = FOREGROUND.has(id);
    const landmark = id.startsWith('nuclear_') || id === 'klendagon_release' || id === 'klendagon_contact';
    if (outside && !landmark && this.budget >= (priority ? 11 : 7)) return;
    // One shared limit across both surfaces. A small footfall should never
    // steal a capital's much slower, visually prominent landing.
    const step = id === 'walker_step' || id === 'water_step';
    const rateKey = step ? 'walker_step' : id;
    const capitalStep = step && intensity > .65;
    const last = capitalStep ? this.lastCapitalStep : this.lastPlay.get(rateKey) ?? -Infinity;
    const minGap = step ? .44 : MIN_INTERVAL[id] ?? (id.startsWith('ui') ? 0.03 : id.startsWith('nuclear_') ? 0.12 : 0.05);
    if (now - last < minGap) return;
    this.lastPlay.set(rateKey, now);
    if (capitalStep) this.lastCapitalStep = now;
    if (outside) {
      // Thin a dense wash before it reaches the shared compressor, preserving
      // local transients and allowing cockpit/interface cues through separately.
      const density = Math.max(0, this.budget - 1) * 0.085 + this.activity * 0.38;
      att /= 1 + density * (priority ? 0.45 : 1);
      ++this.budget;
    }
    if (outside || id === 'gunner_spinal' || id === 'gunner_beam' || id === 'gunner_thanix') {
      this.activity = activityAfter(this.activity, 0, spaceOf(id) * 0.29 * att);
    }
    const count = (this.played.get(id) ?? 0) + 1;
    this.played.set(id, count);
    // Each playing is tuned a little off the last (the interface is not: its tones are its own).
    const j = id.startsWith('ui') || id === 'alert' ? 1 : detuneOf(count);
    const coast = CITY.has(id) ? harbourDistance(distance) : undefined;
    if (coast) {
      att *= coast.direct;
      this.harbour?.disturb(att * spaceOf(id));
    }
    const bus = this.voice(id, pan, distance, endPan, undefined, aboard, coast?.cutoff);
    if (isSignatureSound(id)) {
      if (!this.noiseBuffer) return;
      this.signatures ??= new SignatureSynth(this.ctx, this.noiseBuffer, this.tone.bind(this), this.noise.bind(this), detuneOf);
      this.signatures.play(id, att, bus, j, count, hold);
      return;
    }
    switch (id) {
      case 'ui_open':
        // Soft command-terminal wake: low contact tone and delayed data chirp.
        this.tone('triangle', 350, 540, 0.22, 0.032 * att, bus);
        this.tone('sine', 720, 940, 0.26, 0.013 * att, bus, 0.08);
        break;
      case 'ui_click':
        // Soft mechanical console feedback, not a harsh click.
        this.tone('triangle', 1120, 720, 0.055, 0.038 * att, bus);
        this.tone('sine', 1600, 1250, 0.07, 0.014 * att, bus);
        break;
      case 'ui_hover':
        this.tone('sine', 880, 1140, 0.038, 0.013 * att, bus);
        break;
      case 'ui_confirm':
        this.tone('triangle', 420, 750, 0.16, 0.055 * att, bus);
        this.tone('sine', 960, 1420, 0.23, 0.028 * att, bus, 0.05);
        break;
      case 'alert':
        this.tone('square', 440, 440, 0.12, 0.06 * att, bus);
        this.tone('square', 440, 440, 0.12, 0.06 * att, bus, 0.2);
        break;
      case 'gunner_spinal':
        // Heard INSIDE the hull: dense actuator click, pressure pulse,
        // low-frequency structure-borne rumble. No sharp external explosion.
        this.tone('triangle', 75, 36, .46, .24*att, bus);
        this.noise(.16, 'lowpass', 240, .8, .25*att, bus);
        this.tone('sine', 48, 33, .82, .13*att, bus, .07);
        break;
      case 'oculus_pulse':
        // A compact red particle-emitter discharge, not the two-second
        // capital Reaper horn. Short electrical chirp plus low hull resonance.
        this.tone('sawtooth', 760, 310, 0.40, 0.09 * att, bus);
        this.tone('triangle', 220, 100, 0.58, 0.075 * att, bus, 0.025);
        this.noise(0.09, 'highpass', 1350, 1, 0.045 * att, bus);
        break;
      case 'gunner_beam':
        // Inside a Reaper: structural field resonance, not a duplicated
        // exterior MHD beam blast. All frequencies low and short.
        this.tone('triangle', 62, 41, .75, .16*att, bus);
        this.noise(.48, 'lowpass', 260, .7, .12*att, bus);
        this.tone('sine', 125, 82, .45, .07*att, bus, .06);
        break;
      case 'gunner_thanix':
        // Mass-effect liquid-metal pump and breech pressure.
        this.tone('triangle', 120, 64, .44, .12*att, bus);
        this.noise(.22, 'bandpass', 480, 1.1, .10*att, bus);
        this.tone('sine', 59, 39, .55, .09*att, bus, .06);
        break;
      case 'gunner_glance':
        // A subdued fire-control confirmation for a shallow hull strike.
        this.tone('sine', 715, 540, .09, .025*att, bus);
        break;
      case 'gunner_charge':
        this.tone('triangle', 105, 195, .3, .07*att, bus);
        this.tone('sine', 230, 330, .17, .03*att, bus, .19);
        break;
      case 'gunner_signal':
        this.noise(.18,'bandpass',980,1.3,.13*att,bus);
        this.tone('triangle',640,170,.5,.11*att,bus);
        this.noise(.3,'highpass',2400,1,.025*att,bus,.15);
        break;
      case 'gunner_warning':
        this.tone('sine',560,560,.12,.047*att,bus);
        this.tone('sine',560,560,.12,.037*att,bus,.19);
        break;
      case 'target_lock':
        this.tone('sine',890,1060,.08,.055*att,bus);
        this.tone('sine',1100,1330,.11,.03*att,bus,.11);
        break;
      case 'battery_ready':
        this.tone('triangle',370,690,.14,.055*att,bus);
        break;
      case 'ma_small':
        // A light gun: a crack, a short body, a thump under it.
        this.noise(0.03, 'highpass', 2600 * j, 1, 0.16 * att, bus);
        this.noise(0.1, 'bandpass', 1500 * j, 1.2, 0.22 * att, bus);
        this.tone('sawtooth', 250 * j, 64, 0.11, 0.1 * att, bus);
        this.tone('sine', 112 * j, 46, 0.13, 0.09 * att, bus);
        break;
      case 'water_step':
      case 'walker_step': {
        const { detail, delay } = coast!;
        const large = intensity > .65, water = id === 'water_step';
        const size = large ? 1 : 1.56;
        const settle = delay + (large ? .16 : .084) * j;
        // Hard heel and broad low crest. A second, slower compression reaches
        // the body after the foot. Its upper component survives small speakers.
        this.sweep(bus, 137 * size * j, 54 * size, .02, .37, .32 * att, 'triangle', delay);
        this.sweep(bus, 76 * size, 31 * size, .064, large ? 1.32 : .7, .47 * att, 'sine', delay + .046);
        this.sweep(bus, 103 * size * j, 43 * size, .041, .66, .23 * att, 'triangle', settle);
        this.noise(large ? 1.43 : .86, 'lowpass', (water ? 238 : 386) * j, .82, .94 * att, bus, settle);
        if (detail > .1 && water) {
          // Broad spray followed by falling water.
          this.noise(.49, 'bandpass', 719 * j, .61, .52 * att * detail, bus, delay);
          this.noise(1.47, 'bandpass', 1560 * j, .61, .28 * att * detail, bus, settle + .14);
        } else if (detail > .1) {
          this.noise(.106, 'bandpass', 1150 * j, 1, .74 * att * detail, bus, delay);
          this.noise(.62, 'bandpass', 2740 * j, 1.3, .19 * att * detail, bus, settle + .09);
        }
        break;
      }
      case 'air_crack': {
        const { detail, delay } = coast!;
        if (detail > .1) this.noise(.085, 'highpass', 1620 * j, .8, .27 * att * detail, bus, delay);
        this.sweep(bus, 166 * j, 52, .016, .36, .23 * att, 'triangle', delay);
        this.noise(.52, 'bandpass', 580 * j, .9, .68 * att, bus, delay + .057);
        this.noise(.63, 'lowpass', 294 * j, 1.3, .56 * att, bus, delay + .19 * j);
        break;
      }
      case 'street_strike': {
        const { detail, delay } = coast!;
        // A sharp break in the street, then two displaced thunder crests under the glass.
        const lag = delay + .14 + Math.min(.42, distance * .043);
        if (detail > .1) this.noise(.09, 'highpass', 2200 * j, .85, .32 * att * detail, bus, delay);
        this.noise(.56, 'lowpass', 1260 * j, .8, .92 * att, bus, delay);
        this.sweep(bus, 122 * j, 35, .026, .53, .4 * att, 'triangle', delay);
        this.sweep(bus, 63 * j, 23, .102, 1.63, .46 * att, 'sine', lag);
        this.noise(1.7, 'lowpass', 302 * j, .9, 1.15 * att, bus, lag);
        if (detail > .1) this.noise(.72, 'bandpass', 2350 * j, 1.4, .14 * att * detail, bus, lag + .12);
        this.noise(1.85, 'lowpass', 180, .85, .8 * att, bus, lag + .39 * j);
        break;
      }
      case 'pylon_pulse': {
        const { detail, delay } = coast!;
        // Ember-bright rising chirp above the short resonant thud.
        this.tone('sine', 228 * j, 972, .152, .13 * att, bus, delay);
        this.sweep(bus, 139 * j, 58, .011, .38, .3 * att, 'triangle', delay + .046);
        this.noise(.44, 'bandpass', 1180 * j, 2.3, .45 * att, bus, delay + .07);
        if (detail > .1) this.noise(.068, 'highpass', 2300 * j, 1, .22 * att * detail, bus, delay);
        break;
      }
      case 'pylon_loss': {
        const { detail, delay } = coast!;
        // The signature of the working tower winds down and breaks apart.
        this.sweep(bus, 927 * j, 77, .051, 1.18, .15 * att, 'triangle', delay);
        this.noise(.3, 'bandpass', 840 * j, 1.1, .77 * att, bus, delay);
        this.sweep(bus, 88, 29, .047, 1.48, .43 * att, 'sine', delay + .18);
        this.noise(1.27, 'lowpass', 302, .96, .91 * att, bus, delay + .23);
        if (detail > .1) this.noise(.54, 'highpass', 3160 * j, 1, .17 * att * detail, bus, delay + .32);
        break;
      }
      case 'district_collapse': {
        const { detail, delay } = coast!;
        // Creaking frame, lower floors folding and a later wave of loose rubble.
        this.sweep(bus, 224 * j, 96, .083, .54, .14 * att, 'triangle', delay);
        this.noise(.51, 'bandpass', 493 * j, 1.1, .58 * att, bus, delay + .08);
        if (detail > .1) this.noise(1.04, 'bandpass', 2710, 1.4, .23 * att * detail, bus, delay + .17);
        this.noise(1.64, 'lowpass', 410 * j, 1.22, .87 * att, bus, delay + .25);
        this.sweep(bus, 72, 32, .087, 1.24, .31 * att, 'sine', delay + .38 * j);
        this.noise(1.88, 'lowpass', 230 * j, .7, 1.04 * att, bus, delay + .57 * j);
        if (detail > .1) this.noise(1.1, 'bandpass', 1560 * j, .87, .26 * att * detail, bus, delay + .72);
        break;
      }
      case 'teraton':
        // A short metallic snap, descending body and staggered structural echoes.
        this.noise(.074, 'highpass', 2100, 1, .35 * att, bus);
        this.tone('triangle', 286 * j, 48, .43, .38 * att, bus);
        this.noise(.68, 'lowpass', 760 * j, .85, .62 * att, bus, .025);
        this.tone('sine', 83 * j, 26, 1.85, .52 * att, bus, .04);
        this.tone('sine', 154, 61, .84, .23 * att, bus, .17);
        this.noise(1.65, 'bandpass', 310 * j, 1.6, .34 * att, bus, .29);
        this.noise(2.1, 'lowpass', 170, 1, .26 * att, bus, .54);
        this.tone('sine', 715 * j, 485, 1.54, .035 * att, bus, .06);
        break;
      case 'ma_large':
        // A main gun: the crack of the round leaving, the body of the discharge, a sub that drops away, and the
        // rails ringing after it.
        this.noise(0.05, 'highpass', 3200, 1, 0.3 * att, bus);
        this.noise(0.35, 'lowpass', 900 * j, 0.8, 0.62 * att, bus);
        this.tone('sawtooth', 118 * j, 26, 0.55, 0.4 * att, bus);
        this.tone('sine', 58 * j, 25, 0.95, 0.42 * att, bus);
        this.noise(0.9, 'bandpass', 620 * j, 14, 0.11 * att, bus, 0.03, 0.85);
        this.noise(0.7, 'bandpass', 930 * j, 16, 0.06 * att, bus, 0.03, 0.65);
        break;
      case 'rail_fire':
        // The long rail: the coils wind up, then a crack sharper than any gun's, a sub that falls a long way, and
        // the rail singing and spitting for more than a second after.
        this.tone('sine', 900, 3400, 0.14, 0.05 * att, bus);
        this.tone('sawtooth', 300, 1500, 0.14, 0.028 * att, bus);
        this.noise(0.04, 'highpass', 4200, 1, 0.5 * att, bus, 0.14);
        this.tone('square', 180 * j, 40, 0.35, 0.26 * att, bus, 0.14);
        this.tone('sine', 70 * j, 23, 1.15, 0.5 * att, bus, 0.14);
        this.noise(1.4, 'bandpass', 2600 * j, 9, 0.13 * att, bus, 0.15, 1.35);
        this.noise(1.0, 'bandpass', 5200 * j, 12, 0.06 * att, bus, 0.15, 0.95);
        this.tone('sine', 1240 * j, 1170 * j, 1.2, 0.035 * att, bus, 0.16);
        break;
      case 'hades_internal':
        this.noise(0.055, 'highpass', 2600, 1, 0.3 * att, bus);
        this.tone('sine', 78, 23, 1.5, 0.55 * att, bus, 0.16);
        this.noise(1.2, 'lowpass', 280, 0.6, 0.55 * att, bus, 0.16, 1.2);
        break;
      case 'nuclear_internal':
        // A warhead inside a hull: the crack of the round going in, a beat, then a thud with almost no top to it
        // (it is heard through a hull, not through air) and the long groan of structure taking it.
        this.noise(0.04, 'highpass', 3800, 1, 0.34 * att, bus);
        this.tone('sine', 62, 17, 2.4, 0.85 * att, bus, 0.15);
        this.tone('triangle', 124, 31, 1.1, 0.3 * att, bus, 0.15);
        this.noise(2.4, 'lowpass', 190, 0.7, 0.75 * att, bus, 0.15, 2.3);
        this.noise(1.6, 'bandpass', 420, 6, 0.16 * att, bus, 0.55, 1.5);
        break;
      case 'nuclear_external':
        // A warhead in the open: a click as the flash saturates the pickup, nothing for an instant, then everything
        // at once from the bottom up, and a roar that takes seconds to fall away.
        this.noise(0.012, 'highpass', 6000, 1, 0.5 * att, bus);
        this.tone('sine', 44, 13, 3.6, 1.0 * att, bus, 0.09);
        this.tone('sawtooth', 88, 22, 1.4, 0.34 * att, bus, 0.09);
        this.noise(3.4, 'lowpass', 150, 0.5, 1.0 * att, bus, 0.09, 3.2);
        this.noise(1.1, 'bandpass', 900, 0.7, 0.42 * att, bus, 0.1, 1.0);
        this.noise(2.6, 'lowpass', 70, 0.9, 0.6 * att, bus, 0.7, 2.4);
        break;
      case 'thanix':
        // Molten metal driven down a field: a rising drive tone, the stream's roar, and its hiss.
        this.noise(1.6, 'bandpass', 700 * j, 3, 0.33 * att, bus, 0, 1.4);
        this.tone('sawtooth', 160 * j, 250 * j, 1.5, 0.17 * att, bus);
        this.tone('sine', 88 * j, 122 * j, 1.6, 0.2 * att, bus);
        this.noise(1.4, 'highpass', 3200, 0.7, 0.07 * att, bus, 0.05, 1.3);
        break;
      case 'reaper_beam': {
        // Iconic low-frequency blast: deep sub tone with a modulated mid growl.
        this.tone('sawtooth', 48, 42, 2.6, 0.55 * att, bus);
        this.tone('square', 96, 90, 2.4, 0.18 * att, bus);
        this.noise(2.6, 'lowpass', 400, 0.7, 0.5 * att, bus, 0, 2.4);
        this.noise(0.3, 'bandpass', 1200, 1, 0.4 * att, bus);
        if (this.ctx) {
          const lfo = this.ctx.createOscillator();
          lfo.frequency.value = 11;
          const lg = this.ctx.createGain();
          // The throat of the beam opens over the first blast, then decays.
          // Repeated fire can overlap without leaving a full-level drone.
          const t = this.ctx.currentTime;
          lg.gain.setValueAtTime(0.0001, t);
          lg.gain.exponentialRampToValueAtTime(0.15 * att, t + 0.094);
          lg.gain.exponentialRampToValueAtTime(0.065 * att, t + 0.78);
          lg.gain.exponentialRampToValueAtTime(0.0001, t + 2.45);
          const carrier = this.ctx.createOscillator();
          carrier.type = 'triangle';
          carrier.frequency.setValueAtTime(144 * j, t);
          carrier.frequency.exponentialRampToValueAtTime(115 * j, t + 2.45);
          const cg = this.ctx.createGain();
          cg.gain.value = 0;
          lfo.connect(lg).connect(cg.gain);
          carrier.connect(cg).connect(bus);
          lfo.start(t);
          carrier.start(t);
          lfo.stop(t + 2.5);
          carrier.stop(t + 2.5);
        }
        break;
      }
      case 'field_rupture':
        // The familiar paired overtones tear apart abruptly, then the pressure drops.
        this.sweep(bus, 1210 * j, 176, 0.015, 0.165, 0.103 * att, 'triangle');
        this.sweep(bus, 1810 * j, 2820, 0.024, 0.10, 0.043 * att);
        this.noise(0.19, 'bandpass', 3560 * j, 3, 0.19 * att, bus, 0.013);
        this.sweep(bus, 126 * j, 32, 0.026, 0.43, 0.36 * att, 'sine', 0.028);
        break;
      case 'hades_entry':
        // A short metallic shear in the gap before the separate internal thud.
        this.noise(0.105, 'bandpass', 1430 * j, 3, 0.28 * att, bus);
        this.sweep(bus, 602 * j, 127, 0.014, 0.105, 0.098 * att, 'triangle');
        this.sweep(bus, 142 * j, 49, 0.022, 0.103, 0.19 * att, 'sine', 0.013);
        this.noise(0.055, 'bandpass', 810 * j, 5, 0.17 * att, bus, 0.061);
        break;
      case 'hull_rupture':
        // Two failing layers of plating over a slower, low-frequency frame flex.
        this.noise(0.063, 'highpass', 2960 * j, 1, 0.15 * att, bus);
        this.tone('triangle', 179 * j, 46, 0.33, 0.24 * att, bus);
        this.noise(0.52, 'lowpass', 520 * j, 1, 0.55 * att, bus, 0.021);
        this.sweep(bus, 91 * j, 30, 0.05, 0.77, 0.27 * att, 'sine', 0.039);
        this.noise(0.16, 'bandpass', 1750 * j, 3, 0.22 * att, bus, 0.086);
        this.sweep(bus, 358 * j, 173, 0.09, 0.54, 0.064 * att, 'triangle', 0.093);
        break;
      case 'impact_barrier':
        // A low pressure impulse and a glassy pair that spreads across the
        // field, cresting just behind the point of contact.
        this.tone('sine', 186 * j, 61, 0.23, 0.205 * att, bus);
        this.sweep(bus, 1210 * j, 680 * j, 0.033, 0.28, 0.071 * att);
        this.sweep(bus, 1810 * j, 1028 * j, 0.055, 0.38, 0.029 * att, 'sine', 0.027);
        this.noise(0.17, 'bandpass', 3950 * j, 5, 0.10 * att, bus);
        break;
      case 'impact_hull':
        // A sharp fracture, a heavy contact and the slower stress wave in the frame.
        this.noise(0.064, 'highpass', 2450 * j, 1, 0.135 * att, bus);
        this.noise(0.34, 'lowpass', 580 * j, 1, 0.48 * att, bus);
        this.tone('triangle', 138 * j, 44, 0.28, 0.21 * att, bus);
        this.sweep(bus, 102 * j, 47, 0.037, 0.42, 0.125 * att);
        this.tone('sine', 310 * j, 300 * j, 0.55, 0.057 * att, bus);
        this.tone('sine', 487 * j, 474 * j, 0.36, 0.038 * att, bus);
        this.noise(0.13, 'bandpass', 1250 * j, 3, 0.093 * att, bus, 0.075 * j);
        break;
      case 'barrier_down':
        // The field folds in and splits into two pitches before extinguishing.
        this.sweep(bus, 1140 * j, 121, 0.052, 0.72, 0.096 * att);
        this.sweep(bus, 1495 * j, 87, 0.066, 0.63, 0.046 * att, 'triangle');
        this.sweep(bus, 143, 35, 0.047, 0.69, 0.19 * att, 'sine', 0.068);
        this.noise(0.55, 'bandpass', 1850 * j, 3, 0.15 * att, bus, 0.04);
        this.noise(0.15, 'highpass', 4300 * j, 1, 0.045 * att, bus, 0.19);
        break;
      case 'deck_field':
        // Structure-borne vibration is audible even with the external feed off.
        this.tone('sine', 175 * j, 112, 0.22, 0.162 * att, bus);
        this.sweep(bus, 590 * j, 334, 0.037, 0.25, 0.034 * att);
        break;
      case 'deck_strike':
        this.noise(0.22, 'lowpass', 490, 1, 0.36 * att, bus);
        this.tone('triangle', 109 * j, 57, 0.29, 0.19 * att, bus);
        this.sweep(bus, 66, 40, 0.042, 0.62, 0.18 * att);
        this.noise(0.21, 'bandpass', 960 * j, 3, 0.081 * att, bus, 0.076);
        break;
      case 'deck_collapse':
        this.sweep(bus, 386, 74, 0.047, 0.45, 0.10 * att, 'triangle');
        this.sweep(bus, 89, 36, 0.064, 0.78, 0.16 * att);
        this.noise(0.38, 'bandpass', 655, 2, 0.093 * att, bus, 0.05);
        break;
      case 'klendagon_charge': {
        // Each coil crosses one audible step as its actual cooldown advances.
        // Short separate notes also stop naturally when paused or interrupted.
        const root = 105 * 2 ** (2.2 * Math.min(1, intensity));
        this.tone('triangle', root, root * 1.48, .55, .086 * att, bus);
        this.tone('sine', root * 2.71, root * 3.1, .68, .04 * att, bus, .044);
        this.sweep(bus, 77, 43, .075, .45, .115 * att, 'sine');
        this.noise(.17, 'bandpass', 2200 * j, 2, .085 * att, bus);
        break;
      }
      case 'klendagon_release':
        // A sharp break, then a low, dissonant field note opening in two.
        this.noise(.075, 'highpass', 2860, 1, .34 * att, bus);
        this.tone('triangle', 1870 * j, 144, .37, .23 * att, bus);
        this.sweep(bus, 134 * j, 30, .042, 1.56, .42 * att, 'triangle');
        this.sweep(bus, 217 * j, 54, .061, 1.18, .155 * att, 'sawtooth');
        this.sweep(bus, 72, 22, .068, 2.28, .48 * att, 'sine', .036);
        this.noise(1.34, 'lowpass', 740, .9, .56 * att, bus, .083);
        this.noise(1.14, 'bandpass', 1570, 6, .14 * att, bus, .18);
        this.tone('sine', 642, 281, 1.48, .045 * att, bus, .25);
        break;
      case 'klendagon_contact':
        // Arrives from the target only after a real strike, never on a miss.
        this.noise(.18, 'bandpass', 1350, 1.1, .63 * att, bus);
        this.sweep(bus, 285 * j, 65, .018, .91, .22 * att, 'triangle');
        this.sweep(bus, 91, 25, .056, 1.48, .39 * att, 'sine');
        this.noise(1.24, 'lowpass', 365, 1, .69 * att, bus, .054);
        this.sweep(bus, 66, 37, .09, 1.56, .28 * att, 'sine', .225);
        this.tone('sine', 1160, 775, .98, .045 * att, bus, .13);
        break;
      case 'fighter_pass':
        this.sweep(bus, 438 * j, 158 * j, 0.19, 0.62, 0.080 * att, 'triangle');
        this.sweep(bus, 128 * j, 49 * j, 0.21, 0.62, 0.15 * att);
        this.noise(0.39, 'bandpass', 980 * j, 1.1, 0.22 * att, bus, 0.166);
        this.noise(0.22, 'highpass', 2400, 1, 0.041 * att, bus, 0.21);
        break;
      case 'explosion_small':
        // A small hull going: the boom, its roar, and debris crackling after it.
        this.noise(0.6, 'lowpass', 700 * j, 0.6, 0.5 * att, bus);
        this.tone('sine', 95 * j, 28, 0.7, 0.32 * att, bus);
        for (let i = 0; i < 4; i++) this.noise(0.05, 'bandpass', 1800 + 350 * i, 2, 0.11 * att, bus, 0.08 + 0.11 * i * detuneOf(count + i, 0.3));
        break;
      case 'reaper_death':
      case 'reaper_death_small': {
        // A Reaper dying: its horn sags in pitch and breaks up over the seconds before the hull comes apart.
        // Original synthesis; 5 s for a capital ship, 2.2 s for a destroyer (their staged deaths last 5.2 and 2.4 s).
        const length = id === 'reaper_death' ? 5 : 2.2;
        this.tone('sawtooth', 58 * j, 21, length, 0.32 * att, bus);
        // Strained, beating harmonics separate as the hull loses cohesion.
        this.sweep(bus, 87 * j, 28, length * 0.29, length * 0.65, 0.16 * att, 'triangle');
        this.sweep(bus, 89 * j, 36, length * 0.27, length * 0.65, 0.12 * att);
        this.tone('square', 116, 38, length * 0.9, 0.16 * att, bus);
        this.tone('triangle', 174, 52, length * 0.7, 0.1 * att, bus, 0.1);
        this.noise(length, 'lowpass', 320, 0.7, 0.4 * att, bus, 0, length * 0.9);
        // Stutters as the lights fail, in the second half.
        for (let i = 0; i < 4; i++) this.noise(0.14, 'bandpass', 900 - i * 150, 1.2, 0.22 * att, bus, length * (0.5 + 0.11 * i));
        break;
      }
      case 'explosion_large':
        // A capital ship going: the roar, a mid burst, a sub that falls out of hearing, a second swell as the rest
        // of her goes, and debris crackling for a second and a half.
        this.noise(2.2, 'lowpass', 350, 0.5, 0.9 * att, bus, 0, 2.0);
        this.noise(0.5, 'bandpass', 1500 * j, 0.8, 0.4 * att, bus, 0.05);
        this.tone('sine', 60 * j, 18, 2.4, 0.46 * att, bus);
        this.sweep(bus, 186 * j, 63, 0.13, 1.05, 0.135 * att, 'triangle');
        this.sweep(bus, 103 * j, 42, 0.085, 1.18, 0.14 * att, 'sine', 0.52);
        this.tone('sine', 46, 13, 2.9, 0.34 * att, bus, 0.1);
        this.noise(1.5, 'lowpass', 200, 0.5, 0.6 * att, bus, 0.6, 1.4);
        for (let i = 0; i < 7; i++) this.noise(0.06, 'bandpass', 1500 + 300 * i, 2, 0.12 * att, bus, 0.15 + 0.2 * i * detuneOf(count + i, 0.3));
        break;
      case 'gardian':
        // A point-defence laser: a brief falling chirp and a tick, not a square-wave beep.
        this.tone('sine', 2600 * j, 1700 * j, 0.045, 0.035 * att, bus);
        this.noise(0.03, 'highpass', 5000, 1, 0.018 * att, bus);
        break;
      case 'torpedo':
        // A torpedo leaving: its motor lighting, rising, over a low push.
        this.noise(0.6, 'bandpass', 420 * j, 1.6, 0.14 * att, bus);
        this.tone('sawtooth', 220 * j, 560 * j, 0.5, 0.05 * att, bus);
        this.tone('sine', 110 * j, 70, 0.5, 0.06 * att, bus);
        break;
      case 'fighter_launch':
        // A wing leaving its bays: a rush of drives, rising.
        this.noise(0.5, 'bandpass', 700 * j, 1, 0.1 * att, bus);
        this.tone('sawtooth', 160 * j, 420 * j, 0.45, 0.04 * att, bus);
        break;
      case 'helm_bell':
        // The helm changing hands: two soft notes, as a ship's bell is two strokes.
        this.tone('triangle', 660, 656, 0.5, 0.05 * att, bus);
        this.tone('sine', 990, 984, 0.6, 0.022 * att, bus);
        this.tone('triangle', 880, 875, 0.55, 0.04 * att, bus, 0.18);
        break;
      case 'console_blip':
        // Someone at a station on the bridge: one small tone, sometimes answered.
        this.tone('sine', 1100 * detuneOf(count, 0.35), 1060 * detuneOf(count, 0.35), 0.05, 0.011 * att, bus);
        if (count % 3 === 0) this.tone('sine', 1500 * detuneOf(count + 1, 0.2), 1460 * detuneOf(count + 1, 0.2), 0.045, 0.008 * att, bus, 0.08);
        break;
      case 'klaxon':
        // Action stations, heard on the bridge: two low notes, not loud.
        this.tone('triangle', 392, 392, 0.3, 0.045 * att, bus);
        this.tone('triangle', 330, 330, 0.34, 0.045 * att, bus, 0.34);
        break;
    }
  }

  /** One foreground emitter per size. BattleAcoustics owns the lifetime
   * and stops the particulate wash as soon as the mount stops emitting. */
  startReaperStream(kind: 'capital' | 'destroyer' | 'ascendant', distance: number, pan: number,
                    aboard: boolean, attack = true): MetalStream | undefined {
    const ctx = this.ctx;
    const { muted, master, sfx, vacuum } = this.settings;
    if (!ctx || !this.noiseBuffer || muted || master <= 0 || sfx <= 0 || (vacuum && !aboard)) return;
    const id = aboard ? 'gunner_beam' : 'reaper_beam';
    const small = kind === 'destroyer';
    const power = small ? .64 : 1;
    const level = aboard ? .57 : power * exteriorGain(distance);
    if (level < MIN_EVENT_LEVEL) return;
    const moving: StreamPosition | undefined = aboard ? undefined : { power, level, distance, pan };
    const count = (this.played.get(id) ?? 0) + 1;
    this.played.set(id, count);
    const pitch = (small ? 1.46 : kind === 'ascendant' ? .84 : 1) * detuneOf(count, .039);
    const bus = this.voice(id, aboard ? 0 : pan, aboard ? 0 : distance, undefined, moving);
    // Very short interrupted discharges can restart between two accelerated
    // frames. Keep the wash, but never stack a screenful of opening horns.
    if (attack && ctx.currentTime - this.lastStream[kind] >= .26) {
      this.lastStream[kind] = ctx.currentTime;
      this.activity = activityAfter(this.activity, 0, .23 * level);
      // The initial knock is over in tens of milliseconds. Its lower
      // modes ring across the first pressure crest. Aboard, keep only
      // vibrations conducted by the structure and lose the airier crack.
      this.sweep(bus, 103 * pitch, 42 * pitch, .007, .24, .63 * level, 'triangle');
      this.sweep(bus, 64 * pitch, 37 * pitch, .027, .45, .46 * level);
      this.noise(.24, 'lowpass', 910 * pitch, 2, 1.12 * level, bus);
      this.sweep(bus, 133 * pitch, 106 * pitch, .045, .32, .17 * level, 'triangle', .011);
      if (!aboard) {
        this.noise(.061, 'highpass', 1950, 1, .315 * level, bus);
        this.noise(.48, 'bandpass', 528 * pitch, 1.25, .72 * level, bus, .018);
      }
    }
    return new MetalStream(ctx, this.noiseBuffer, bus, pitch, level, aboard, count * 6417, pressure => {
      // An interruption under pressure rings harder than a spent burst.
      const ring = (moving?.level ?? level) * (.52 + .63 * pressure);
      this.noise(.23, 'bandpass', (aboard ? 314 : 728) * pitch, 1.1, .31 * ring, bus);
      this.sweep(bus, 114 * pitch, 109 * pitch, .018, .55, .093 * ring, 'triangle');
      if (!aboard) this.sweep(bus, 286 * pitch, 272 * pitch, .031, .46, .038 * ring, 'sine', .008);
    }, moving);
  }

  /** Score one fleet event, independent of its ship count and the salvo sound budget. */
  convergenceArrival(faction: string): void {
    if (!this.convergenceActive || !this.convergence || this.settings.muted || this.settings.master <= 0) return;
    this.convergence.play(faction, this.settings.music > 0, this.settings.sfx > 0 && !this.settings.vacuum);
  }

  /** The same exterior FTL sweep, without conducting or interrupting the Convergence score. */
  jumpArrival(faction: string): void {
    const { muted, master, sfx, vacuum } = this.settings;
    if (muted || master <= 0 || sfx <= 0 || vacuum || !this.ctx || !this.musicBus || !this.exterior || !this.noiseBuffer) return;
    this.transit ??= new ConvergenceScore(this.ctx, this.musicBus, this.exterior, this.noiseBuffer);
    this.transit.play(faction, false, true);
  }

  stopConvergence(): void {
    if (!this.ctx) this.ambienceRequested = false;
    this.transit?.dispose();
    this.transit = undefined;
    this.convergenceActive = false;
    this.convergence?.dispose();
    this.convergence = undefined;
  }

  /** Low atmospheric drone + engine ambience; idempotent. */
  startAmbience(scenarioId?: string): void {
    this.ambienceRequested = true;
    if (scenarioId === 'convergence') {
      this.convergenceActive = true;
      if (!this.convergence && this.ctx && this.musicBus && this.exterior && this.noiseBuffer) {
        this.convergence = new ConvergenceScore(this.ctx, this.musicBus, this.exterior, this.noiseBuffer);
        this.convergenceArrival('opening');
      }
    } else if (this.convergenceActive) this.stopConvergence();
    if (!this.ctx || !this.musicBus || this.ambience) return;
    const ctx = this.ctx;
    this.ambience = new Ambience(ctx, this.musicBus);
    const bed = this.ambience.bed;
    const make = (freq: number, type: OscillatorType, gain: number, detune = 0) => {
      const o = ctx.createOscillator();
      o.type = type;
      o.frequency.value = freq;
      o.detune.value = detune;
      const g = ctx.createGain();
      g.gain.value = gain;
      o.connect(g).connect(bed);
      o.start();
      return g;
    };
    make(55, 'sine', 0.08);
    make(55 * 1.5, 'sine', 0.03, 6);
    make(27.5, 'triangle', 0.05);
    const pad = make(110, 'sawtooth', 0.0);
    // Slow swell on the pad.
    const lfo = ctx.createOscillator();
    lfo.frequency.value = 0.07;
    const lg = ctx.createGain();
    lg.gain.value = 0.02;
    lfo.connect(lg).connect(pad.gain);
    lfo.start();
    const f = ctx.createBiquadFilter();
    f.type = 'lowpass';
    f.frequency.value = 220;
    pad.disconnect();
    pad.connect(f).connect(bed);
    // Distant rumble bed.
    if (this.noiseBuffer) {
      const src = ctx.createBufferSource();
      src.buffer = this.noiseBuffer;
      src.loop = true;
      const nf = ctx.createBiquadFilter();
      nf.type = 'lowpass';
      nf.frequency.value = 120;
      const ng = ctx.createGain();
      ng.gain.value = 0.12;
      src.connect(nf).connect(ng).connect(bed);
      src.start();
    }
  }

  /**
   * What the listener is in, told every frame: the beds that sound all the time follow it (see sceneLevels), and
   * on a bridge someone works a console now and then and the klaxon sounds while the hull is failing. `dt` in
   * seconds of the wall clock. Nothing here is loud, and all of it is inside the ship: it is heard with silent
   * vacuum on.
   */
  setScene(scene: AudioScene, dt: number): void {
    if (this.ctx) this.recoverPlayback(this.ctx);
    if (!this.ctx || !this.sfxBus || !this.noiseBuffer) return;
    const ctx = this.ctx;
    if (!this.beds) {
      const bed = (type: BiquadFilterType, freq: number): GainNode => {
        const src = ctx.createBufferSource();
        src.buffer = this.noiseBuffer!;
        src.loop = true;
        const f = ctx.createBiquadFilter();
        f.type = type; f.frequency.value = freq; f.Q.value = 0.6;
        const g = ctx.createGain();
        g.gain.value = 0;
        src.connect(f).connect(g).connect(this.sfxBus!);
        src.start();
        return g;
      };
      // Air handling: a soft band of noise. The ship's hum: mains and its octave. The drive: a low rumble and a tone under it.
      const air = bed('bandpass', 900), drive = bed('lowpass', 95);
      const hum = ctx.createGain();
      hum.gain.value = 0;
      for (const [freq, share] of [[59, 1], [118, 0.5]] as const) {
        const o = ctx.createOscillator(), g = ctx.createGain();
        o.type = 'sine'; o.frequency.value = freq; g.gain.value = share;
        o.connect(g).connect(hum);
        o.start();
      }
      hum.connect(this.sfxBus);
      const driveTone = ctx.createOscillator(), toneGain = ctx.createGain();
      driveTone.type = 'triangle'; driveTone.frequency.value = 38; toneGain.gain.value = 0.6;
      driveTone.connect(toneGain).connect(drive);
      driveTone.start();
      this.beds = { air, hum, drive, driveTone };
    }
    const inside = scene.seat === 'bridge';
    this.activity = dt === 0 && scene.seat === 'none' ? 0 : activityAfter(this.activity, dt);
    this.ambience?.update(this.activity, scene.alert, inside);
    this.exterior?.relocate(inside, !!this.settings.vacuum);
    const thrust = Math.max(0, Math.min(1, scene.thrust));
    // The audio clock continues a glide between frames. Leave an unchanged
    // automation target alone instead of scheduling it once per video frame.
    if (scene.seat !== this.lastSeat || this.lastMuted !== this.settings.muted || Math.abs(thrust - this.lastDrive) >= 0.005) {
      const levels = sceneLevels(scene), now = ctx.currentTime, muted = this.settings.muted ? 0 : 1;
      this.beds.air.gain.setTargetAtTime(levels.air * muted, now, 0.4);
      this.beds.hum.gain.setTargetAtTime(levels.hum * muted, now, 0.4);
      this.beds.drive.gain.setTargetAtTime(levels.drive * muted, now, 0.25);
      this.beds.driveTone.frequency.setTargetAtTime(34 + 14 * thrust, now, 0.3);
      this.lastSeat = scene.seat;
      this.lastMuted = this.settings.muted;
      this.lastDrive = thrust;
    }
    if (scene.seat !== 'bridge') { this.nextBlip = 0; this.nextKlaxon = 0; return; }
    this.nextBlip -= dt;
    if (this.nextBlip <= 0) {
      // More is being worked at action stations.
      this.nextBlip = (1.6 + 3.4 * Math.random()) * (scene.alert >= 0.5 ? 0.5 : 1);
      this.play('console_blip', 0, 1, Math.random() * 1.4 - 0.7);
    }
    this.nextKlaxon -= dt;
    if (scene.alert >= 1 && this.nextKlaxon <= 0) { this.nextKlaxon = 2.6; this.play('klaxon'); }
  }
}

export const audio = new AudioEngine();
