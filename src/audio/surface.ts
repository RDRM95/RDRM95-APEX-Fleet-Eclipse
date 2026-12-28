import { grounded } from '@/simulation/vancouver';
import type { ShipState } from '@/simulation/types';
import { walkerBeat, walkerOnLand } from '@/rendering/stride';
import type { BattleAcoustics } from './battle';
import type { Exterior } from './field';

type Walker = Pick<ShipState, 'id' | 'fleetId' | 'surfaceRoute' | 'role' | 'alive' | 'escaped' | 'pos' | 'vel'> & Partial<Pick<ShipState,'lengthKm'>>;

/** Clear close detail at street level, then increasingly diffuse sound across
 * the inlet. Bound the distant delay to keep cuts to an aerial camera legible. */
export function harbourDistance(km: number) {
  const across = Math.min(1, Math.max(0, (km - .45) / 3.6));
  const high = Math.min(1, Math.max(0, (km - 4.05) / 6));
  return {
    detail: (1 - .76 * across) * (1 - high),
    cutoff: 13500 - 10400 * across - 2050 * high,
    delay: .05 * across + .15 * high,
    direct: 1 - .28 * across - .38 * high,
  };
}

/** Check the same phase as the animated feet at most ten times a simulated second.
 * A slow frame or fast-forward gets a single audible step, never a catch-up roll. */
export class Footfalls {
  private last?: number;
  private readonly street = { x: 0, y: 0, z: 0 };

  reset() { this.last = undefined; }

  update(time: number, ships: readonly Walker[], mix: Pick<BattleAcoustics, 'emit'>) {
    const from = this.last;
    if (from !== undefined && time >= from && time - from < .099) return;
    this.last = time;
    if (from === undefined || from >= time || time - from > .65) return;
    for (const ship of ships) {
      if (!grounded(ship) || !ship.alive || ship.escaped ||
          (ship.role !== 'reaper_capital' && ship.role !== 'reaper_destroyer')) continue;
      const land=ship.surfaceRoute?.land;
      const touchdown=land!==undefined && from<land && time>=land;
      if (!touchdown && (ship.vel.x ** 2 + ship.vel.z ** 2 < 1e-8 ||
          Math.floor(walkerBeat(ship, time)) === Math.floor(walkerBeat(ship, from)))) continue;
      this.street.x = ship.pos.x;
      this.street.z = ship.pos.z;
      // Contact.offer copies these coordinates and keeps the strongest audible foot.
      const ground = walkerOnLand(ship.pos.x, ship.pos.z);
      mix.emit(ground ? 'walker_step' : 'water_step', this.street, touchdown ? (ship.role==='reaper_capital'?1.35:.84) : ship.role === 'reaper_capital' ? .96 : .46);
    }
  }
}

/** One looping source per active waterfront. Give it two colours, salt wind
 * up high and a deeper swell below. The dry and reflected paths are also the
 * gates for city one-shots, so their echoes don't follow the user into menus. */
export class HarbourAir {
  readonly dry: GainNode;
  readonly wet: GainNode;
  private readonly reflections: DelayNode[] = [];
  private readonly wind: AudioBufferSourceNode;
  private readonly swell: GainNode;
  private readonly gust: GainNode;
  private last = -Infinity;
  private pressure = 0;

  constructor(private readonly ctx: AudioContext, noise: AudioBuffer, exterior: Exterior) {
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.connect(exterior.dry);
    this.wet.connect(exterior.wet);
    // Two short, asymmetric waterfront returns. All city voices share these
    // taps and the main mix's diffuse tail. No feedback or per-event delay nodes.
    if (typeof ctx.createDelay === 'function' && typeof ctx.createStereoPanner === 'function') {
      const reflection = (seconds: number, pan: number, clarity: number, level: number) => {
        const bounce = ctx.createDelay(.4), filter = ctx.createBiquadFilter();
        const stereo = ctx.createStereoPanner(), gain = ctx.createGain();
        bounce.delayTime.value = seconds;
        filter.type = 'lowpass';
        filter.frequency.value = clarity;
        filter.Q.value = -.7;
        gain.gain.value = level;
        stereo.pan.value = pan;
        this.reflections.push(bounce);
        this.wet.connect(bounce).connect(filter).connect(stereo).connect(gain).connect(this.dry);
      };
      reflection(.128, -.61, 2300, .39);
      reflection(.311, .67, 1080, .28);
    }
    this.wind = ctx.createBufferSource();
    this.wind.buffer = noise;
    this.wind.loop = true;
    const band = (freq: number, q: number) => {
      const filter = ctx.createBiquadFilter(), level = ctx.createGain();
      filter.type = 'bandpass';
      filter.frequency.value = freq;
      filter.Q.value = q;
      level.gain.value = 0;
      this.wind.connect(filter).connect(level).connect(this.dry);
      return level;
    };
    this.gust = band(1130, 1.4);
    this.swell = band(146, .72);
    this.wind.start();
  }

  /** Samples with their own long tail need just the wall reflections. Both
   * taps end at the city gate, so they cannot ring out into the next map. */
  reflect(source: AudioNode) {
    for (const delay of this.reflections) source.connect(delay);
  }

  /** Let a heavy blow push down the high wind and leave a rolling low wash. */
  disturb(level: number) {
    this.pressure = Math.min(1, this.pressure + level);
  }

  update(time: number, altitudeKm: number) {
    if (time >= this.last && time - this.last < .28) return;
    this.pressure *= Math.exp(-Math.max(0, time - this.last) / 2.1);
    this.last = time;
    const rise = 1 / (1 + Math.max(0, altitudeKm) / 4);
    const now = this.ctx.currentTime;
    this.gust.gain.setTargetAtTime((.035 + .022 * Math.sin(time * .53 + .7 * Math.sin(time * .11))) * rise * (1 - .65 * this.pressure), now, .37);
    this.swell.gain.setTargetAtTime((.14 + .07 * Math.sin(time * .29 + .7) + .1 * this.pressure) * rise, now, .54);
  }

  dispose() {
    const now = this.ctx.currentTime;
    for (const bus of [this.dry, this.wet]) bus.gain.setTargetAtTime(0, now, .012);
    this.wind.onended = () => { this.dry.disconnect(); this.wet.disconnect(); this.wind.disconnect(); };
    this.wind.stop(now + .07);
  }
}
