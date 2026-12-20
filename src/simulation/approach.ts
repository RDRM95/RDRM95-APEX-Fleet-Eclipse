import { add, clone, dot, normalize, scale, sub, v3, type Vec3 } from '@/core/vec3';
import { resetApproach } from './ai';
import { BATTLESPACE_SCALE as S, FTL_MIN_EXIT_KM, FTL_SPOOL_SECONDS } from './constants';
import { isFixedDefence } from './defence';
import { closing } from './guard';
import type { BattleConfig, BattleEvent, FleetState, Missile, Projectile, ShipState, Side } from './types';

interface Traffic {
  time: number;
  fleets: ReadonlyMap<string, FleetState>;
  ships: readonly ShipState[];
  missiles: readonly Missile[];
  projectiles: readonly Projectile[];
}
interface Formation {
  fleet: FleetState;
  members: ShipState[];
  front: number;
  rear: number;
}

const sides = ['A', 'B'] as const;
const sign = (side: Side) => side === 'A' ? 1 : -1;
const opposite = (side: Side) => side === 'A' ? 'B' : 'A';
// Nominal km. Leave enough room for the first sublight tick after translation.
const exit = (FTL_MIN_EXIT_KM + 2) * S;
const minimumGap = 180 * S;

/** Resolve the two sides' departures together on a fixed axis. All intervals
 * include hull radii. Projecting onto the axis is conservative even for allied
 * echelons offset in altitude. Never advance through the hostile screen. */
export class ApproachControl {
  private readonly axis: Vec3;
  private readonly pending = new Set<FleetState>();

  constructor(private readonly config: BattleConfig) {
    const a = config.fleets.find(f => f.side === 'A');
    const b = config.fleets.find(f => f.side === 'B');
    this.axis = a && b ? normalize(sub(b.position, a.position)) : v3(0, 0, 1);
  }

  register(fleet: FleetState, members: ShipState[]): void {
    const reason = members.some(s => isFixedDefence(s.classId)) ? 'Fixed defence'
      : members.every(s => s.role === 'fighter') ? 'Fighters need a carrier group' : undefined;
    if (reason) {
      fleet.ftl = { phase: 'locked', reason };
      return;
    }
    fleet.orders.ftl ??= this.config.ftlApproach === 'auto' || !fleet.spec.playerControlled;
    fleet.ftl = { phase: 'ready' };
    this.pending.add(fleet);
  }

  private lock(fleet: FleetState, reason: string) {
    fleet.ftl = { phase: 'locked', reason };
    fleet.orders.ftl = false;
    this.pending.delete(fleet);
  }

  step(ctx: Traffic, dt: number, emit: (event: BattleEvent) => void): void {
    if (!this.pending.size) return;
    const groups = new Map<string, Formation>();
    const leading = { A: -Infinity, B: -Infinity };
    const incoming = new Set<string>();
    for (const m of ctx.missiles) if (m.alive) incoming.add(m.targetId);
    for (const p of ctx.projectiles) incoming.add(p.intendedTargetId);
    for (const s of ctx.ships) {
      const fleet = ctx.fleets.get(s.fleetId)!;
      if (!s.alive || s.escaped) {
        if (this.pending.has(fleet)) this.lock(fleet, 'Formation broken');
        continue;
      }
      let g = groups.get(s.fleetId);
      if (!g) {
        g = { fleet, members: [], front: -Infinity, rear: Infinity };
        groups.set(s.fleetId, g);
      }
      const x = sign(s.side) * dot(s.pos, this.axis);
      g.members.push(s);
      g.front = Math.max(g.front, x + s.radiusKm * 1.1);
      g.rear = Math.min(g.rear, x - s.radiusKm * 1.1);
      leading[s.side] = Math.max(leading[s.side], g.front);
    }

    const due: Record<Side, Formation[]> = { A: [], B: [] };
    const first = { A: -Infinity, B: -Infinity };
    for (const f of this.pending) {
      const g = groups.get(f.spec.id);
      if (!g) { this.lock(f, 'Formation lost'); continue; }
      const side = f.spec.side;
      const gap = -leading[opposite(side)] - g.front;
      if (f.opened || f.underFire || g.members.some(s => s.stats.shotsFired || s.lastHitAt >= 0 || incoming.has(s.id))) {
        this.lock(f, 'In combat');
      } else if (gap < minimumGap) {
        this.lock(f, 'Final approach');
      } else if (g.members.some(s => s.subsystems.engines < 1 || s.withdrawing)) {
        this.lock(f, 'Formation impaired');
      } else {
        const fleetTarget = f.orders.order === 'attack_target' ? f.orders.targetId : undefined;
        const blocked = f.guarding ? 'Guarding defence line' : !closing(f) ? 'Fleet orders'
          : g.members.some(s => s.command || (s.forcedTargetId && s.forcedTargetId !== fleetTarget)) ? 'Individual orders'
          : !Number.isFinite(gap) ? 'Awaiting contact' : undefined;
        if (blocked || !f.orders.ftl) {
          if (blocked && blocked !== 'Awaiting contact') f.orders.ftl = false;
          f.ftl = blocked ? { phase: 'locked', reason: blocked } : { phase: 'ready' };
          continue;
        }
        if (f.ftl?.phase !== 'charging') f.ftl = { phase: 'charging', until: ctx.time - dt + FTL_SPOOL_SECONDS };
        if (ctx.time + 1e-8 < f.ftl.until!) continue;
        due[side].push(g);
        first[side] = Math.max(first[side], g.front);
      }
    }
    if (!due.A.length && !due.B.length) return;

    const moved = new Set<FleetState>();
    // Compute both sides from the same snapshot. Simultaneous groups split the
    // available corridor and preserve their mutual spacing. If a friendly fleet
    // already occupies the exit, fall short of its rear instead of overlapping.
    for (const side of sides) {
      if (!due[side].length) continue;
      const other = opposite(side);
      const front = first[side];
      const rear = Math.min(...due[side].map(g => g.rear));
      let travel = Math.min(-leading[other] - front - exit, (-first[other] - front - exit) / 2);
      // A manual order usually comes a few seconds after the AI starts its
      // charge. Preserve room for that second jump while the player is ready.
      if (!due[other].length && this.config.ftlApproach === 'manual') {
        const waiting = [...this.pending].some(f => f.spec.side === other && f.spec.playerControlled &&
          (f.ftl?.phase === 'charging' || f.ftl?.phase === 'ready'));
        if (waiting && travel > 145 * S) travel = Math.min(travel / 2, travel + exit - 210 * S);
      }
      const friendly = [...groups.values()].filter(g => g.fleet.spec.side === side && !due[side].includes(g))
        .sort((a, b) => b.front - a.front);
      for (const g of friendly) {
        if (front + travel >= g.rear - S && rear + travel <= g.front + S)
          travel = g.rear - S - front;
      }
      for (const g of due[side]) {
        const f = g.fleet;
        if (travel < 10 * S) { this.lock(f, 'No clear exit'); continue; }
        moved.add(f);
        const origin = clone(f.anchor);
        const delta = scale(this.axis, sign(side) * travel);
        f.anchor = add(f.anchor, delta);
        for (const s of g.members) {
          s.pos = add(s.pos, delta);
          s.prevPos = clone(s.pos);
          s.prevHeading = clone(s.heading);
        }
        f.orders.ftl = false;
        f.ftl = { phase: 'used', distanceKm: travel / S };
        this.pending.delete(f);
        emit({ t: ctx.time, type: 'ftl_arrival', side, fleetId: f.spec.id, shipIds: g.members.map(s => s.id), origin, delta });
      }
    }
    if (moved.size) resetApproach(ctx.fleets, ctx.ships, moved);
  }
}
