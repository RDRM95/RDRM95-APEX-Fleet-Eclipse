import type { ShipState } from '@/simulation/types';
import { walkerBeat } from '@/rendering/stride';
import type { BattleAcoustics } from './battle';
import type { Exterior } from './field';

type Walker = Pick<ShipState, 'id' | 'fleetId' | 'role' | 'alive' | 'escaped' | 'pos' | 'vel'>;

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
      if (ship.fleetId !== 'van-ground' || !ship.alive || ship.escaped ||
          (ship.role !== 'reaper_capital' && ship.role !== 'reaper_destroyer')) continue;
      if (ship.vel.x ** 2 + ship.vel.z ** 2 < 1e-8 ||
          Math.floor(walkerBeat(ship, time)) === Math.floor(walkerBeat(ship, from))) continue;
      this.street.x = ship.pos.x;
      this.street.z = ship.pos.z;
      // Contact.offer copies these coordinates and keeps the strongest audible foot.
      mix.emit('walker_step', this.street, ship.role === 'reaper_capital' ? .96 : .46);
    }
  }
}

/** One looping source per active waterfront. Give it two colours, salt wind
 * up high and a deeper swell below. The dry and reflected paths are also the
 * gates for city one-shots, so their echoes don't follow the user into menus. */
export class HarbourAir {
  readonly dry: GainNode;
  readonly wet: GainNode;
  private readonly wind: AudioBufferSourceNode;
  private readonly swell: GainNode;
  private readonly gust: GainNode;
  private last = -Infinity;

  constructor(private readonly ctx: AudioContext, noise: AudioBuffer, exterior: Exterior) {
    this.dry = ctx.createGain();
    this.wet = ctx.createGain();
    this.dry.connect(exterior.dry);
    this.wet.connect(exterior.wet);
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

  update(time: number, altitudeKm: number) {
    if (time >= this.last && time - this.last < .28) return;
    this.last = time;
    const rise = 1 / (1 + Math.max(0, altitudeKm) / 4);
    const now = this.ctx.currentTime;
    this.gust.gain.setTargetAtTime((.035 + .022 * Math.sin(time * .53)) * rise, now, .37);
    this.swell.gain.setTargetAtTime((.16 + .07 * Math.sin(time * .29 + .7)) * rise, now, .54);
  }

  dispose() {
    const now = this.ctx.currentTime;
    for (const bus of [this.dry, this.wet]) bus.gain.setTargetAtTime(0, now, .012);
    this.wind.onended = () => { this.dry.disconnect(); this.wet.disconnect(); this.wind.disconnect(); };
    this.wind.stop(now + .07);
  }
}
