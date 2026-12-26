import { throughArmour, armourReduction } from './damage';
import { isCapitalShip } from './fireControl';
import type { ShipState, Side, WeaponState } from './types';

/**
 * Fire discipline. A target takes the ships it needs and no more: the rest shoot at something else, or keep their
 * rounds until there is room. Without it every gun without a better target joined in on the same hull (41 Alliance
 * warships on one Reaper inside two seconds), and most of what they threw arrived after it was dead.
 *
 * It limits who fires, never what a round does, and three things are outside it: a fleet's opening volley, a
 * target the player has named, and the moment a capital ship's barriers fall.
 */

/** A ship counts as firing on a target for this long after its last shot at it. */
export const ENGAGED_SECONDS = 3;
/** Warships that may fire on one hull at a time, once between them they are enough to destroy it (below). */
export const FIRING_SHIPS = { frigate: 5, cruiser: 9, reaper_destroyer: 12, capital: 14 } as const;
/** Enough: those already firing would destroy it from fresh within this many seconds. Short of that, more may join. */
export const ENOUGH_SECONDS = 10;
/** However little they do, this many times the usual number is a crowd. */
export const CROWD = 1.5;
/** Attackers of any kind on Normandy at once. She is a stealth frigate: most of a fleet has no lock on her. */
export const NORMANDY_ATTACKERS = 2;
/** With fewer ships than this on a target besides the one asking, nobody is massing on it, and every gun fires. */
export const COMPANY = 3;
/** Rounds in flight are enough when they can expect to do this many times what the target has left. */
export const OVERKILL = 1.6;
/** A capital ship's barriers have fallen: every gun that bears may take the shot, for this long... */
export const KILL_SHOT_SECONDS = 2.5;
/** ...and a side does so at most this often. A massed volley is an event, not a rate of fire. */
export const KILL_SHOT_INTERVAL = 25;

interface Shooter { until: number; rate: number }
interface Flight { lands: number; damage: number }
interface Engagement { shooters: Map<string, Shooter>; flights: Flight[] }

export class FireDiscipline {
  private readonly engaged = new Map<string, Engagement>();
  private readonly shot: Record<Side, { targetId?: string; until: number; next: number }> = {
    A: { until: -1, next: 0 }, B: { until: -1, next: 0 },
  };

  /** Whether this ship should leave this target to those already firing on it. Asking changes nothing in the battle. */
  full(ship: ShipState, target: ShipState, now: number): boolean {
    const e = this.engaged.get(target.id);
    if (!e) return false;
    let others = 0, rate = 0;
    for (const [id, s] of e.shooters) {
      if (s.until < now) e.shooters.delete(id);
      else if (id !== ship.id) { others++; rate += s.rate; }
    }
    if (target.isNormandy) return others >= NORMANDY_ATTACKERS;
    if (ship.role === 'fighter') return false;
    if (others < COMPANY) return false;
    const moment = this.shot[ship.side];
    if (moment.targetId === target.id && now <= moment.until) return false;
    if (this.settled(e, target, now)) return true;
    const most = isCapitalShip(target) ? FIRING_SHIPS.capital : FIRING_SHIPS[target.role as 'frigate'] ?? FIRING_SHIPS.capital;
    return others >= most && (rate * ENOUGH_SECONDS >= 1 || others >= most * CROWD);
  }

  /** What is already on its way will do. */
  private settled(e: Engagement, target: ShipState, now: number): boolean {
    if (!e.flights.length) return false;
    let coming = 0, kept = 0;
    for (const f of e.flights) if (f.lands >= now) { coming += f.damage; e.flights[kept++] = f; }
    e.flights.length = kept;
    return coming >= (target.barriers + target.hull) * OVERKILL;
  }

  /** A shot has been fired. `chance` is its chance to hit, `rate` the ship's share of the target destroyed each second. */
  fired(ship: ShipState, target: ShipState, weapon: WeaponState, chance: number, rate: number, distanceKm: number, now: number): void {
    if (ship.role === 'fighter' && !target.isNormandy) return;
    let e = this.engaged.get(target.id);
    if (!e) this.engaged.set(target.id, e = { shooters: new Map(), flights: [] });
    e.shooters.set(ship.id, { until: now + ENGAGED_SECONDS, rate });
    const def = weapon.def, beam = def.kind === 'thanix' || def.kind === 'reaper_beam';
    const hit = def.damage * (beam ? def.beamDuration ?? 1.5 : 1);
    if (!(hit > 0)) return;
    // The worse of the two layers it has to get through: a round counts for no more than it will do.
    const through = throughArmour(hit, armourReduction(target.armour, def));
    e.flights.push({ damage: Math.min(hit, through) * chance,
      lands: now + (beam ? def.beamDuration ?? 1.5 : distanceKm / Math.max(.01, def.projectileSpeed)) + .1 });
  }

  /** A hull's barriers are down. True when this opens the moment for a massed volley. */
  exposed(target: ShipState, now: number): boolean {
    if (!isCapitalShip(target) || target.isNormandy || !target.alive) return false;
    const moment = this.shot[target.side === 'A' ? 'B' : 'A'];
    if (now < moment.next) return false;
    moment.targetId = target.id;
    moment.until = now + KILL_SHOT_SECONDS;
    moment.next = now + KILL_SHOT_INTERVAL;
    return true;
  }

  /** The target is gone: whoever was on it is free. */
  forget(targetId: string): void { this.engaged.delete(targetId); }
}
