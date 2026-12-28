import { KM } from '@/rendering/geometry';
import type { ShipState } from '@/simulation/types';
import type { Listener } from './battle';
import { panOf } from './engine';
import { exteriorGain } from './field';
import { harbourDistance, type HarbourAir } from './surface';

type Caller = Pick<ShipState, 'fleetId' | 'role' | 'alive' | 'escaped' | 'pos'>;
type Battle = { readonly ships: readonly Caller[] };

// The standalone build carries a data URL. Hosted builds load its chunk
// only on entering an audible waterfront. Reuse the decoded clip on restart.
let clip: Promise<AudioBuffer> | undefined;
function loadHorn(ctx: AudioContext) {
  return clip ??= import('./vancouver-horn.mp3?inline').then(async ({ default: url }) => {
    const bytes = await (await fetch(url)).arrayBuffer();
    return ctx.decodeAudioData(bytes);
  }).catch(error => {
    clip = undefined;
    throw error;
  });
}

function caller(ships: readonly Caller[]) {
  let descending: Caller | undefined, destroyer: Caller | undefined;
  for (const ship of ships) {
    if (!ship.alive || ship.escaped || (ship.fleetId !== 'van-ground' && ship.fleetId !== 'van-sky')) continue;
    if (ship.role === 'reaper_capital') {
      if (ship.fleetId === 'van-ground') return ship;
      descending ??= ship;
    } else if (ship.role === 'reaper_destroyer') destroyer ??= ship;
  }
  return descending ?? destroyer;
}

interface Voice {
  ship: Caller;
  source: AudioBufferSourceNode;
  level: GainNode;
  filter: BiquadFilterNode;
  stereo?: StereoPannerNode;
}

/** One schedule per battle. Only an active frame can start a call, even
 * when the clip finishes decoding during a pause or after leaving the city. */
export class VancouverHorn {
  private requested = false;
  private buffer?: AudioBuffer;
  private voice?: Voice;
  private next = .3;
  private last?: number;
  private coolUntil = 0;
  private moveAt = 0;

  constructor(private readonly listener: Listener, private readonly battle: Battle,
              private readonly load = loadHorn) {}

  update(time: number, ctx: AudioContext, air: HarbourAir) {
    if (ctx.state !== 'running') { this.stop(); return; }
    if (!this.requested) {
      this.requested = true;
      // A browser without MP3 support still plays the procedural mix.
      void this.load(ctx).then(buffer => { this.buffer = buffer; }).catch(() => {});
    }
    const now = ctx.currentTime;
    if (this.last !== undefined && (time < this.last - .1 || time > this.last + 3)) {
      this.stop();
      this.next = Math.max(this.next, time + 19);
    }
    this.last = time;
    if (this.voice) {
      if (!this.voice.ship.alive || this.voice.ship.escaped) this.stop();
      else if (now >= this.moveAt) this.move(this.voice, now);
      return;
    }
    if (!this.buffer || time < this.next || now < this.coolUntil) return;
    this.next = time + 24 + 3 * Math.sin(time * .73);
    const ship = caller(this.battle.ships);
    if (!ship) return;
    // Fast-forward cannot stack bellow tails. Camera cuts and pauses keep
    // the same cooldown, measured on the audio clock.
    this.coolUntil = now + 15;
    const source = ctx.createBufferSource(), level = ctx.createGain(), send = ctx.createGain();
    const filter = ctx.createBiquadFilter(), stereo = ctx.createStereoPanner?.();
    source.buffer = this.buffer;
    source.playbackRate.value = (ship.role === 'reaper_destroyer' ? 1.18 : .97) + .026 * Math.sin(time);
    filter.type = 'lowpass';
    filter.Q.value = -.7;
    level.gain.value = 0;
    send.gain.value = .24;
    source.connect(filter).connect(level);
    const out = stereo ? level.connect(stereo) : level;
    out.connect(air.dry);
    air.reflect(out.connect(send));
    source.onended = () => {
      for (const node of [source, filter, level, stereo, send]) node?.disconnect();
      if (this.voice?.source === source) this.voice = undefined;
    };
    this.voice = { ship, source, level, filter, stereo };
    const delay = this.move(this.voice, now);
    air.disturb(.52);
    source.start(now + delay);
  }

  private move({ ship, level, filter, stereo }: Voice, now: number) {
    this.moveAt = now + .05;
    const { position, matrixWorld: { elements: right } } = this.listener;
    const x = ship.pos.x - position.x / KM, y = ship.pos.y - position.y / KM, z = ship.pos.z - position.z / KM;
    const km = Math.hypot(x, y, z);
    const { direct, cutoff, delay } = harbourDistance(km);
    const power = ship.role === 'reaper_destroyer' ? .76 : 1.1;
    level.gain.setTargetAtTime(power * direct * exteriorGain(km), now, .05);
    filter.frequency.setTargetAtTime(cutoff, now, .05);
    stereo?.pan.setTargetAtTime(panOf(x * right[0] + y * right[1] + z * right[2], km), now, .05);
    return delay;
  }

  stop() {
    if (!this.voice) return;
    const { source, level } = this.voice;
    this.voice = undefined;
    const now = source.context.currentTime;
    level.gain.setTargetAtTime(0, now, .018);
    source.stop(now + .10);
  }
}
