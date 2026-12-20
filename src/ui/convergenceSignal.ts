import { FACTIONS } from '@/data/factions';
import { EARTH_REPLY_DELAY, EARTH_REPLY_DURATION, LAST_RELIEF, PASSAGES } from '@/scenarios/convergence';
import type { BattleConfig, FleetSpec } from '@/simulation/types';
import { el, fmtTime } from './dom';
import { portrait } from './portraits';

/** Captions follow deployments, including early relief and replays. No wall
 * timers, per-ship listeners or speculative displays of future arrivals. */
export class ConvergenceSignal {
  readonly root = el('aside', { class: 'cv-signal', role: 'status', 'aria-live': 'polite' });
  private until = -1;
  private readonly fleet = new Map<string, FleetSpec>();

  constructor(config: BattleConfig, private readonly subtitles: boolean) {
    for (const f of config.fleets) this.fleet.set(f.id, f);
    this.arrive('convergence-sol', 0);
  }

  arrive(id: string, time: number): void {
    const f = this.fleet.get(id);
    const passage = PASSAGES.find(p => 'convergence-' + p.key === id);
    if (!f || !passage) return;
    const navy = FACTIONS[f.faction];
    this.until = time + EARTH_REPLY_DELAY;
    this.root.hidden = false;
    this.root.dataset.fleet = id;
    this.root.style.setProperty('--signal', f.side === 'B' ? '#ff7e68' : navy.colour);
    const status = time === 0 ? 'Sol distress call' : f.side === 'B' ? 'Hostile contact' : 'Allied arrival';
    const count = f.ships.reduce((n, g) => n + g.count, 0);
    const body = el('div', {}, [
      el('small', {}, status + '  /  ' + fmtTime(time) + '  /  ' + count + ' hulls'),
      el('strong', {}, f.name),
      this.subtitles ? el('span', {}, passage.line) : null,
    ]);
    const art = portrait(f.ships[0].classId);
    this.root.replaceChildren(...(art ? [art, body] : [body]));
  }

  update(t: number): boolean {
    if (t >= this.until && !this.root.hidden) {
      if (this.root.dataset.fleet === LAST_RELIEF && this.subtitles && t < this.until + EARTH_REPLY_DURATION) {
        this.root.dataset.fleet = 'earth-reply';
        this.root.style.setProperty('--signal', '#83dfff');
        this.root.replaceChildren(el('div', {}, [
          el('small', {}, 'Surface uplink  /  ' + fmtTime(this.until)),
          el('strong', {}, 'Vancouver · Civil defence'),
          el('span', {}, 'We told the kids those lights were stars. They know better now. They’re waving at you.'),
        ]));
        this.until += EARTH_REPLY_DURATION;
      } else this.root.hidden = true;
    }
    return !this.root.hidden;
  }
}
