import { Rng } from '@/core/rng';
import { addScaled, cross, lengthSq, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import type { MovementGoal } from './ai';
import { flightFor, type Flight } from './fighterFlight';
import type { BattleConfig, ShipState } from './types';

type Radio = (ship: ShipState, message: string) => void;
type Calibration = { target?: string; lockAt: number; reported: boolean };

/** Shepard's crew belongs to the first deployed SR-2 for the entire battle.
 * Every other SR-2 is a regular ship. Utah calibrations remain per hull. */
export class NormandyWatch {
  private escort = 0;
  private covered?: boolean;
  private until = -1;
  private notice = -20;
  private breakSide = 1;
  private vector = v3();
  private readonly called = { A: -Infinity, B: -Infinity };
  private readonly locks = new WeakMap<ShipState, Calibration>();
  private pilot?: Flight;
  private hadEscort = false;
  private attemptMade = false;
  private departure?: { ship: ShipState; axis: Vec3; ready: number; lastSteered: number };
  constructor(private readonly roster: readonly ShipState[], private readonly radio: Radio,
              private readonly config?: Pick<BattleConfig, 'normandyPlotArmour' | 'seed'>) {}

  /** A system departure compacts the live roster. The escort cursor no
   * longer refers to the same hull, even when Normandy stays behind. */
  rosterChanged(): void {
    this.escort = 0;
    if (!this.roster.some(s => s.isNormandy)) {
      this.departure = this.pilot = this.covered = undefined;
      this.until = -1;
    }
  }

  protected(ship: ShipState): boolean {
    if (!ship.isNormandy || !ship.alive || ship.escaped || this.config?.normandyPlotArmour === false) return false;
    // The roster only grows. Dead or escaped ships never rejoin it. Resume
    // at the last escort, checking for losses even within the same tick.
    while (this.escort < this.roster.length) {
      const other = this.roster[this.escort];
      if (other.side === ship.side && other !== ship && other.alive && !other.escaped) {
        this.hadEscort = true;
        return true;
      }
      this.escort++;
    }
    return false;
  }

  evade(ship: ShipState, from: Vec3, now: number, graze: boolean): void {
    if (now < this.until || !this.protected(ship)) return;
    const line = normalize(sub(ship.pos, from));
    let right = cross(line, v3(0,1,0));
    if (lengthSq(right) < .001) right = v3(1,0,0);
    right = normalize(right);
    this.vector = scale(normalize(addScaled(right,cross(right,line), this.breakSide * .62)), this.breakSide);
    this.breakSide *= -1;
    this.until = now + 1.6;
    if (now - this.notice >= 10) {
      this.notice = now;
      this.radio(ship, graze ? 'Joker · Just a scrape, Commander. Bringing her around.' : 'Joker · Breaking clear. Hold on, Commander.');
    }
  }

  /** Ease into turns under AI control. Keep the frigate’s own velocity,
   * acceleration and angular limits and the player’s direct helm. */
  controller(ship: ShipState): Flight | undefined {
    if (ship.command) this.pilot = undefined;
    else this.pilot ??= flightFor(0, ship.faction);
    return this.pilot;
  }

  steer(ship: ShipState, goal: MovementGoal, now: number, freeToJump = false): void {
    if (!ship.isNormandy || !ship.alive || ship.escaped) return;
    const covered = this.protected(ship);
    const enabled = this.config?.normandyPlotArmour !== false;
    if (this.covered !== covered) {
      this.radio(ship, covered || !enabled ? 'Normandy · Shepard aboard. Joker has the helm.' :
        'Joker · We’re the last ship standing. No more cover.');
      this.covered = covered;
    }
    if (!covered) this.until = -1;
    // A solo deployment should fight first. A fresh escort, new orders or
    // engine damage can interrupt a charge. Never reroll on the next tick.
    if (covered || !enabled || ship.command || !freeToJump || ship.subsystems.engines < .25) {
      if (this.departure) this.radio(ship, 'Joker · Jump aborted. Back on sublight.');
      this.departure = undefined;
    } else if (!this.attemptMade && (this.hadEscort || ship.hull < .35 * ship.maxHull)) {
      this.attemptMade = true;
      // A private draw leaves the shared combat RNG stream unchanged.
      const laneBlocked = new Rng('Normandy:FTL:' + (this.config?.seed ?? 0)).chance(.45);
      if (!laneBlocked) {
        const speed = Math.sqrt(lengthSq(ship.vel));
        const axis = normalize(addScaled(ship.heading, ship.vel, .6 / Math.max(.01, speed, ship.maxSpeed)));
        this.departure = { ship, axis, ready: now + 2.5, lastSteered: now };
        this.radio(ship, 'Joker · I have a clear vector. Charging the drive.');
      }
    }
    if (this.departure) {
      this.departure.lastSteered = now;
      goal.position = goal.face = addScaled(ship.pos, this.departure.axis, ship.maxSpeed * 20);
      goal.speedFraction = goal.sprint = 1;
      goal.travelSpeed = undefined;
      return;
    }
    // Jink through the normal acceleration controller without overruling
    // player orders or consuming thrust needed for immediate clearance.
    if (this.until <= now || ship.command) return;
    const lift = Math.sin(Math.PI * (this.until - now) / 1.6);
    const avoid = goal.avoidanceAcceleration ?? v3();
    const headroom = Math.max(0, ship.acceleration - Math.sqrt(lengthSq(avoid)));
    goal.avoidanceAcceleration = addScaled(avoid, this.vector, headroom * 1.65 * lift);
  }

  /** Called after projectile damage, so the drive can fail even on the
   * last tick. A jump can never save a destroyed hull or steal a win. */
  jumpReady(now: number): ShipState | undefined {
    const d = this.departure;
    if (!d || d.lastSteered !== now || now < d.ready) return;
    this.departure = undefined;
    const ship = d.ship;
    if (!ship.alive || ship.escaped || ship.subsystems.engines < .25 || this.protected(ship)) return;
    return ship;
  }

  trackTarget(ship: ShipState, now: number): void {
    let lock = this.locks.get(ship);
    if (!lock || lock.target !== ship.targetId) {
      lock = { target: ship.targetId, lockAt: now, reported: false };
      this.locks.set(ship, lock);
    }
    if (lock.target && !lock.reported && now - lock.lockAt >= 6 && now - this.called[ship.side] >= 30) {
      this.called[ship.side] = now;
      lock.reported = true;
      this.radio(ship, 'Utah · Garrus here. Calibrations complete. Hold that target.');
    }
  }

  accuracy(ship: ShipState, targetId: string, now: number): number {
    const lock = this.locks.get(ship);
    return lock?.target === targetId ? 1 + .12 * Math.max(0, Math.min(1, (now - lock.lockAt) / 6)) : 1;
  }
}
