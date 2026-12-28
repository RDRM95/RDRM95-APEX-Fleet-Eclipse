import type { EffectiveWeapon } from '@/timelines/rules';
import type { BattleSimulation } from './battle';
import type { BattleConfig, BattleEvent, BattleResult, FleetState, Missile, Projectile, ShipState, WeaponState } from './types';
import type { ReaperStreamView } from './reaperStreams';
import type { Vec3 } from '@/core/vec3';

/**
 * Snapshots of a running battle, for running the simulation off the thread that draws it.
 *
 * The simulation steps in one place (a Web Worker). After each tick `SnapshotEncoder` packs everything that changed
 * into a `SimSnapshot`: the dynamic fields of every ship and weapon as numbers in typed arrays, projectiles,
 * missiles and point-defence flashes the same way, and the few things that are not numbers (ships that have just
 * appeared, weapon definitions seen for the first time, new events, fleet state) as plain data. `SimMirror` on the
 * drawing thread applies each snapshot in place to ship objects it keeps for the whole battle, so code that holds a
 * `ShipState` and reads it every frame goes on working.
 *
 * A snapshot is plain data and typed arrays: it survives `postMessage`, and its arrays can be transferred, not
 * copied. Nothing here steps or alters the simulation.
 */
export interface SimSnapshot {
  solDefence?: import('./apexObjectives').SolDefence;
  tick: number;
  time: number;
  finished: boolean;
  result?: BattleResult;
  /** Ships that did not exist at the previous snapshot, complete, in simulation order. */
  spawned: ShipState[];
  /** Weapon definitions first carried by a projectile or missile in this snapshot, in table order. */
  definitions: EffectiveWeapon[];
  /** `SHIP_STRIDE` numbers for each ship, in simulation order. */
  ships: Float64Array;
  /** Optional blocks selected by the last number of each ship row. */
  details: Float64Array;
  /** Cooldown per mount in deployment order, followed by indexed changes and live beam payloads. */
  weapons: Float64Array;
  /** `PROJECTILE_STRIDE` numbers for each projectile. */
  projectiles: Float64Array;
  /** Visible discharge segments only. Packet trajectories stay on the worker. */
  streams: Float64Array;
  /** `MISSILE_STRIDE` numbers for each missile. */
  missiles: Float64Array;
  /** `FLASH_STRIDE` numbers for each point-defence flash. */
  flashes: Float64Array;
  /** Events emitted since the previous snapshot. */
  events: BattleEvent[];
  /** Every fleet's state, in the simulation's order. */
  fleets: FleetState[];
  /** Replaced by player commands, formation changes and squad cover transitions. */
  orders: { index: number; command?: ShipState['command']; openingSlot?: Vec3; squadStatus?: ShipState['squadStatus'] }[];
  /** Uncommon piercing rounds can hit several ships. */
  piercing: { index: number; struck?: string[]; power?: number }[];
}

// The motion and control row is always present. Put rarely changing state
// in a separate buffer: an undamaged hull with no target pays for neither.
export const SHIP_STRIDE = 22;
const MODE = 3, DRIFT_SET = 4, DRIFT = 8, HOT = 16, DEAD = 32, LEAVING = 64, GONE = 128;
const HEALTH = 256, STATS = 512, LOCK = 1024, AIM = 2048, OVERRIDE = 4096, REARM = 8192, HANGAR = 16384, TRAVEL = 32768, BRAKING = 65536;
const BARRIER = 131072, APPROACH = 262144;
const MAX_DETAILS = 8 + 6 + 2 + 4 + 2 + 3 + 2;
export const WEAPON_STRIDE = 1;
const HIT = 1, AMMO = 2, BURST = 4, CONTACT = 8, TURN = 16, BEAM = 32;
const MAX_MOUNT = 1 + 2 + 1 + 2 + 11;
const MOUNT_TAG = 64;
const CURRENT_TARGET = -2;

/** The worker can overwrite a buffer only after its recipient has consumed
 * and transferred it back. All typed array views still have exact lengths. */
function storage(buffer: ArrayBuffer | undefined, count: number): Float64Array {
  return buffer && buffer.byteLength >= count * 8 ? new Float64Array(buffer, 0, count) : new Float64Array(count);
}

export function snapshotBuffers(s: SimSnapshot): ArrayBuffer[] {
  return [s.ships.buffer, s.weapons.buffer, s.projectiles.buffer, s.missiles.buffer, s.flashes.buffer, s.details.buffer, s.streams.buffer] as ArrayBuffer[];
}
const STREAM_STRIDE = 20;
export const PROJECTILE_STRIDE = 15;
export const MISSILE_STRIDE = 17;
export const FLASH_STRIDE = 8;

const MODES = [undefined, 'approach', 'hold', 'reposition'] as const;
/** Optional numbers and flags travel as NaN when they are not set. */
const optional = (value: number | boolean | undefined): number => value === undefined ? NaN : Number(value);
const number = (value: number): number | undefined => Number.isNaN(value) ? undefined : value;
const flag = (value: number): boolean | undefined => Number.isNaN(value) ? undefined : value !== 0;

// Omit only groups that match this game's freshly deployed state. Returning
// to that state is sent once as a real row, not guessed by the receiver.
function shipBlocks(s: ShipState): number {
  const stats = s.stats;
  let blocks = 0;
  if (s.hull !== s.maxHull || s.armour !== s.maxArmour ||
      s.lastHitAt !== -100 || s.destroyedAt !== undefined ||
      s.subsystems.engines !== 1 || s.subsystems.weapons !== 1 || s.subsystems.sensors !== 1) blocks |= HEALTH;
  // Intact ships powering the travel drive or recharging need just one value.
  else if (s.barriers !== s.maxBarriers) blocks |= BARRIER;
  if (s.firstShotAt !== undefined || !Object.is(stats.damageDealt, 0) || !Object.is(stats.damageTaken, 0) ||
      !Object.is(stats.shotsFired, 0) || !Object.is(stats.hits, 0) || !Object.is(stats.kills, 0)) blocks |= STATS;
  if (s.firingOffset || s.firingTargetId !== undefined) blocks |= AIM;
  if (s.forcedTargetId !== undefined || s.escortId !== undefined) blocks |= OVERRIDE;
  if (s.rearming !== undefined || s.rearmTimer !== undefined || s.stationTimer !== undefined) blocks |= REARM;
  return blocks;
}

// Expired beams can retain a hit and recovery timers may go negative.
// Preserve both instead of deriving state from whether an effect is visible.
function activeMask(weapon: WeaponState): number {
  let mask = weapon.beamHit ? HIT : 0;
  if (!Object.is(weapon.beamRemaining, 0)) mask |= BEAM;
  if (!Object.is(weapon.burstRecover, 0)) mask |= BURST;
  if (weapon.beamTargetId !== undefined || weapon.beamStart || weapon.beamEnd || weapon.beamLocalHit || weapon.beamGlance !== undefined) mask |= CONTACT;
  return mask;
}

/** Packs the state of a simulation after a tick. One encoder per simulation: it remembers what it has already sent. */
export class SnapshotEncoder {
  private sentShips = 0;
  private sentEvents = 0;
  // Per-mount scalar history, separate from any recycled/detached frame.
  private readonly active: number[] = [];
  private readonly lastFacing: number[] = [];
  private readonly lastAmmo: (number | undefined)[] = [];
  private readonly lastBurst: (number | undefined)[] = [];
  private readonly lastTarget: (string | undefined)[] = [];
  private readonly lastLock: (number | undefined)[] = [];
  private readonly lastBlocks: number[] = [];
  private readonly commands: ShipState['command'][] = [];
  private readonly squadStatus: ShipState['squadStatus'][] = [];
  private readonly openingSlots: (Vec3 | undefined)[] = [];
  private readonly shipIndex = new Map<string, number>();
  private readonly definitionIndex = new Map<EffectiveWeapon, number>();

  constructor(private readonly sim: BattleSimulation) {}

  private ref(id: string | undefined): number {
    if (id === undefined) return -1;
    const index = this.shipIndex.get(id);
    if (index === undefined) throw new Error(`snapshot: ${id} is not a ship of this battle`);
    return index;
  }

  /** Ships are append-only, with a fixed set of mounts for each class. */
  private register(): void {
    const ships = this.sim.ships;
    if (this.sentShips === ships.length) return;
    for (let i = this.sentShips; i < ships.length; i++) {
      const s = ships[i];
      this.shipIndex.set(s.id, i);
      for (const weapon of s.weapons) {
        // New mounts arrive whole. Save the scalar fields for the next
        // frame, including -0. Beam vectors may change in place.
        this.lastFacing.push(weapon.facing);
        this.lastAmmo.push(weapon.ammo);
        this.lastBurst.push(weapon.burstLeft);
        this.active.push(activeMask(weapon));
      }
      this.lastTarget.push(s.targetId);
      this.lastLock.push(s.targetLockUntil);
      this.lastBlocks.push(shipBlocks(s));
      this.commands.push(s.command);
      if (s.squadStatus) this.squadStatus[i] = s.squadStatus;
      this.openingSlots.push(s.openingSlot);
    }
    this.sentShips = ships.length;
  }

  private packMounts(recycled?: ArrayBuffer[]): Float64Array {
    const { lastFacing, lastAmmo, lastBurst } = this;
    const count = lastFacing.length;
    const initial = count + Math.ceil(count / 4) + MAX_MOUNT;
    let weapons = storage(recycled?.[1], Math.max(initial, (recycled?.[1]?.byteLength ?? 0) / 8));
    // Restoring state may replace an entire mount list or just one item.
    // The order is stable, but the objects behind those slots can change.
    let w = count, next = 0;
    for (const ship of this.sim.ships) {
      const list = ship.weapons;
      for (let i = 0; i < list.length; i++) {
        const weapon = list[i], ordinal = next++;
        weapons[ordinal] = weapon.cooldown;
        const ammo = weapon.ammo, burst = weapon.burstLeft;
        // Send active vectors even if rewritten in place and one final
        // row for a cleared beam or recovery timer.
        const active = activeMask(weapon);
        let mask = active;
        if (!Object.is(weapon.facing, lastFacing[ordinal])) { mask |= TURN; lastFacing[ordinal] = weapon.facing; }
        if (!Object.is(ammo, lastAmmo[ordinal])) { mask |= AMMO; lastAmmo[ordinal] = ammo; }
        if (!Object.is(burst, lastBurst[ordinal])) { mask |= BURST; lastBurst[ordinal] = burst; }
        const prior = this.active[ordinal];
        if (!mask && !prior) continue;
        this.active[ordinal] = active;
        mask |= prior & BURST;
        if (w + MAX_MOUNT > weapons.length) {
          const grown = new Float64Array(weapons.length * 2);
          grown.set(weapons);
          weapons = grown;
        }
        weapons[w++] = ordinal * MOUNT_TAG + mask;
        if (mask & TURN) weapons[w++] = weapon.facing;
        if (mask & BEAM) weapons[w++] = weapon.beamRemaining;
        if (mask & AMMO) weapons[w++] = optional(ammo);
        if (mask & BURST) { weapons[w++] = optional(weapon.burstLeft); weapons[w++] = weapon.burstRecover; }
        if (mask & CONTACT) {
          weapons[w++] = this.ref(weapon.beamTargetId);
          const hit = weapon.beamLocalHit, end = weapon.beamEnd, start = weapon.beamStart;
          weapons[w++] = hit?.x ?? NaN; weapons[w++] = hit?.y ?? NaN; weapons[w++] = hit?.z ?? NaN;
          weapons[w++] = optional(weapon.beamGlance);
          weapons[w++] = end?.x ?? NaN; weapons[w++] = end?.y ?? NaN; weapons[w++] = end?.z ?? NaN;
          weapons[w++] = start?.x ?? NaN; weapons[w++] = start?.y ?? NaN; weapons[w++] = start?.z ?? NaN;
        }
      }
    }
    return weapons.subarray(0, w);
  }

  /** The drawing thread deployed an identical battle. No arrays cross the wire at tick zero. */
  skipDeployment(): void {
    this.register();
    this.sentEvents = this.sim.events.length;
  }

  encode(recycled?: ArrayBuffer[]): SimSnapshot {
    const sim = this.sim;
    const spawned = sim.ships.slice(this.sentShips);
    this.register();
    const orders: SimSnapshot['orders'] = [];
    const ships = storage(recycled?.[0], sim.ships.length * SHIP_STRIDE);
    // Initial reserves based on the four-fleet opening. The views below
    // are trimmed to the actual payload and grow if a big volley needs it.
    let details = storage(recycled?.[5], Math.max(sim.ships.length * 7 + MAX_DETAILS, (recycled?.[5]?.byteLength ?? 0) / 8));
    let d = 0;
    let o = 0;
    for (let index = 0; index < sim.ships.length; index++) {
      const s = sim.ships[index];
      if (this.commands[index] !== s.command || this.openingSlots[index] !== s.openingSlot ||
          (s.squadStatus && this.squadStatus[index] !== s.squadStatus)) {
        this.commands[index] = s.command;
        this.openingSlots[index] = s.openingSlot;
        if (s.squadStatus) this.squadStatus[index] = s.squadStatus;
        orders.push({ index, command: s.command, openingSlot: s.openingSlot, squadStatus: s.squadStatus });
      }
      ships[o++] = s.pos.x; ships[o++] = s.pos.y; ships[o++] = s.pos.z;
      ships[o++] = s.prevPos.x; ships[o++] = s.prevPos.y; ships[o++] = s.prevPos.z;
      ships[o++] = s.vel.x; ships[o++] = s.vel.y; ships[o++] = s.vel.z;
      ships[o++] = s.heading.x; ships[o++] = s.heading.y; ships[o++] = s.heading.z;
      ships[o++] = s.prevHeading.x; ships[o++] = s.prevHeading.y; ships[o++] = s.prevHeading.z;
      ships[o++] = s.slot.x; ships[o++] = s.slot.y; ships[o++] = s.slot.z;
      ships[o++] = optional(s.engineThrust);
      ships[o++] = s.heat;
      ships[o++] = s.aiTimer;

      const stats = s.stats;
      const blocks = shipBlocks(s);
      // Each encoder has exactly one in-order consumer, even when several ticks elapse between snapshots.
      let send = blocks | this.lastBlocks[index];
      if (s.targetId !== this.lastTarget[index] || !Object.is(s.targetLockUntil, this.lastLock[index])) {
        this.lastTarget[index] = s.targetId;
        this.lastLock[index] = s.targetLockUntil;
        send |= LOCK;
      }
      this.lastBlocks[index] = blocks;
      ships[o++] = send | (s.travelApproach ? APPROACH : 0) | (s.travel ? TRAVEL : 0) | (s.braking ? BRAKING : 0) | MODES.indexOf(s.engagementMode) | (s.hangar ? HANGAR : 0)
        | (s.inertialCoast === undefined ? 0 : s.inertialCoast ? DRIFT_SET | DRIFT : DRIFT_SET)
        | (s.overheated ? HOT : 0) | (s.alive ? 0 : DEAD) | (s.withdrawing ? LEAVING : 0) | (s.escaped ? GONE : 0);

      if (d + MAX_DETAILS > details.length) {
        const grown = new Float64Array(details.length * 2);
        grown.set(details);
        details = grown;
      }
      // A transition can set both flags. HEALTH already carries the barrier
      // and must also reset the other fields on the first intact tick.
      if (send & HEALTH) {
        details[d++] = s.hull; details[d++] = s.armour; details[d++] = s.barriers;
        details[d++] = s.subsystems.engines; details[d++] = s.subsystems.weapons; details[d++] = s.subsystems.sensors;
        details[d++] = s.lastHitAt; details[d++] = optional(s.destroyedAt);
      } else if (send & BARRIER) details[d++] = s.barriers;
      if (send & STATS) {
        details[d++] = stats.damageDealt; details[d++] = stats.damageTaken; details[d++] = stats.shotsFired;
        details[d++] = stats.hits; details[d++] = stats.kills; details[d++] = optional(s.firstShotAt);
      }
      if (send & LOCK) { details[d++] = this.ref(s.targetId); details[d++] = optional(s.targetLockUntil); }
      if (send & AIM) {
        details[d++] = s.firingTargetId === s.targetId ? CURRENT_TARGET : this.ref(s.firingTargetId);
        details[d++] = s.firingOffset?.x ?? NaN; details[d++] = s.firingOffset?.y ?? NaN; details[d++] = s.firingOffset?.z ?? NaN;
      }
      if (send & OVERRIDE) { details[d++] = this.ref(s.forcedTargetId); details[d++] = this.ref(s.escortId); }
      if (send & REARM) {
        details[d++] = optional(s.rearming); details[d++] = optional(s.rearmTimer); details[d++] = optional(s.stationTimer);
      }
      if (s.hangar) { details[d++] = s.hangar.remaining; details[d++] = s.hangar.launchTimer; }
    }
    const weapons = this.packMounts(recycled);
    const definitions: EffectiveWeapon[] = [];
    const definition = (weapon: EffectiveWeapon): number => {
      let index = this.definitionIndex.get(weapon);
      if (index === undefined) { index = this.definitionIndex.size; this.definitionIndex.set(weapon, index); definitions.push(weapon); }
      return index;
    };
    const streams = storage(recycled?.[6], sim.streams.length * STREAM_STRIDE);
    o = 0;
    for (const row of sim.streams) {
      streams[o++] = this.ref(row.shooterId); streams[o++] = this.ref(row.targetId); streams[o++] = row.weaponIndex;
      streams[o++] = (row.hit ? 1 : 0) | (row.detached ? 2 : 0) | (row.barriersCollapsed ? 4 : 0) | (row.continuous ? 8 : 0);
      streams[o++] = row.barrierDamage; streams[o++] = row.hullDamage;
      streams[o++] = row.age; streams[o++] = row.offset;
      streams[o++] = row.start.x; streams[o++] = row.start.y; streams[o++] = row.start.z;
      streams[o++] = row.end.x; streams[o++] = row.end.y; streams[o++] = row.end.z;
      streams[o++] = row.prevStart.x; streams[o++] = row.prevStart.y; streams[o++] = row.prevStart.z;
      streams[o++] = row.prevEnd.x; streams[o++] = row.prevEnd.y; streams[o++] = row.prevEnd.z;
    }
    const projectiles = storage(recycled?.[2], sim.projectiles.length * PROJECTILE_STRIDE);
    o = 0;
    const piercing: SimSnapshot['piercing'] = [];
    for (const p of sim.projectiles) {
      if (p.struck || p.power !== undefined) piercing.push({ index: o / PROJECTILE_STRIDE, struck: p.struck, power: p.power });
      projectiles[o++] = p.id; projectiles[o++] = this.ref(p.shooterId); projectiles[o++] = p.side === 'A' ? 0 : 1; projectiles[o++] = definition(p.weapon);
      projectiles[o++] = p.pos.x; projectiles[o++] = p.pos.y; projectiles[o++] = p.pos.z;
      projectiles[o++] = p.prevPos.x; projectiles[o++] = p.prevPos.y; projectiles[o++] = p.prevPos.z;
      projectiles[o++] = p.vel.x; projectiles[o++] = p.vel.y; projectiles[o++] = p.vel.z;
      projectiles[o++] = p.ttl; projectiles[o++] = this.ref(p.intendedTargetId);
    }
    const missiles = storage(recycled?.[3], sim.missiles.length * MISSILE_STRIDE);
    o = 0;
    for (const m of sim.missiles) {
      missiles[o++] = m.id; missiles[o++] = this.ref(m.shooterId); missiles[o++] = m.side === 'A' ? 0 : 1; missiles[o++] = definition(m.weapon);
      missiles[o++] = m.pos.x; missiles[o++] = m.pos.y; missiles[o++] = m.pos.z;
      missiles[o++] = m.prevPos.x; missiles[o++] = m.prevPos.y; missiles[o++] = m.prevPos.z;
      missiles[o++] = m.vel.x; missiles[o++] = m.vel.y; missiles[o++] = m.vel.z;
      missiles[o++] = this.ref(m.targetId); missiles[o++] = m.hp; missiles[o++] = m.ttl; missiles[o++] = Number(m.alive);
    }
    const flashes = storage(recycled?.[4], sim.flashes.length * FLASH_STRIDE);
    o = 0;
    for (const f of sim.flashes) {
      flashes[o++] = f.from.x; flashes[o++] = f.from.y; flashes[o++] = f.from.z;
      flashes[o++] = f.to.x; flashes[o++] = f.to.y; flashes[o++] = f.to.z;
      // Retain the type of each flash, including interceptions whose target is gone.
      const style = f.signature === 'pulse_laser' ? 2 : f.signature === 'plasma_cannon' ? 4 : 0;
      flashes[o++] = style + (f.kind === 'gardian' ? 0 : 1); flashes[o++] = f.ttl;
    }

    details = details.subarray(0, d);
    const events = sim.events.slice(this.sentEvents);
    this.sentEvents = sim.events.length;
    return { tick: sim.tick, time: sim.time, finished: sim.finished, result: sim.result, solDefence: sim.solDefence, spawned, definitions, orders, piercing, ships, details, weapons, projectiles, streams, missiles, flashes, events, fleets: [...sim.fleets.values()] };
  }
}

/**
 * The drawing thread's copy of a battle. It has the simulation's readable shape (`ships`, `getShip`, `fleets`,
 * `projectiles`, `missiles`, `flashes`, `events`, `time`, `finished`, `result`) and is brought up to date by
 * `apply`. Ship, weapon and fleet objects keep their identity from one snapshot to the next.
 */
export class SimMirror {
  solDefence?: SimSnapshot['solDefence'];
  time = 0;
  tick = 0;
  finished = false;
  result?: BattleResult;
  ships: ShipState[] = [];
  readonly shipById = new Map<string, ShipState>();
  readonly fleets = new Map<string, FleetState>();
  projectiles: Projectile[] = [];
  streams: ReaperStreamView[] = [];
  missiles: Missile[] = [];
  flashes: BattleSimulation['flashes'] = [];
  readonly events: BattleEvent[] = [];
  /** Called for each event as its snapshot is applied, in order: what the simulation's own `onEvent` does inline. */
  onEvent?: (event: BattleEvent) => void;
  private readonly definitions: EffectiveWeapon[] = [];
  private readonly mounts: WeaponState[] = [];
  private readonly statuses: number[] = [];

  constructor(readonly config: BattleConfig) {}

  get rules(): BattleConfig['rules'] { return this.config.rules; }

  getShip(id: string): ShipState | undefined { return this.shipById.get(id); }

  private id(index: number): string | undefined { return index < 0 ? undefined : this.ships[index].id; }

  apply(snapshot: SimSnapshot): void {
    for (const ship of snapshot.spawned) {
      this.ships.push(ship); this.shipById.set(ship.id, ship);
      for (const weapon of ship.weapons) this.mounts.push(weapon);
    }
    for (const change of snapshot.orders) {
      const ship = this.ships[change.index];
      ship.command = change.command;
      ship.openingSlot = change.openingSlot;
      if (change.squadStatus) ship.squadStatus = change.squadStatus;
    }
    this.definitions.push(...snapshot.definitions);
    this.tick = snapshot.tick; this.time = snapshot.time; this.finished = snapshot.finished; this.result = snapshot.result; this.solDefence = snapshot.solDefence;

    const a = snapshot.ships, b = snapshot.weapons, details = snapshot.details;
    let d = 0;
    let o = 0;
    for (let index = 0; index < this.ships.length; index++) {
      const s = this.ships[index];
      s.pos.x = a[o++]; s.pos.y = a[o++]; s.pos.z = a[o++];
      s.prevPos.x = a[o++]; s.prevPos.y = a[o++]; s.prevPos.z = a[o++];
      s.vel.x = a[o++]; s.vel.y = a[o++]; s.vel.z = a[o++];
      s.heading.x = a[o++]; s.heading.y = a[o++]; s.heading.z = a[o++];
      s.prevHeading.x = a[o++]; s.prevHeading.y = a[o++]; s.prevHeading.z = a[o++];
      s.slot.x = a[o++]; s.slot.y = a[o++]; s.slot.z = a[o++];
      s.engineThrust = number(a[o++]); s.heat = a[o++]; s.aiTimer = a[o++];
      const row = a[o++];
      if (row !== this.statuses[index]) {
        this.statuses[index] = row;
        s.engagementMode = MODES[row & MODE];
        s.travel = !!(row & TRAVEL);
        s.braking = !!(row & BRAKING);
        s.travelApproach = !!(row & APPROACH);
        s.inertialCoast = row & DRIFT_SET ? !!(row & DRIFT) : undefined;
        s.overheated = !!(row & HOT); s.alive = !(row & DEAD); s.withdrawing = !!(row & LEAVING); s.escaped = !!(row & GONE);
      }
      if (row & HEALTH) {
        s.hull = details[d++]; s.armour = details[d++]; s.barriers = details[d++];
        s.subsystems.engines = details[d++]; s.subsystems.weapons = details[d++]; s.subsystems.sensors = details[d++];
        s.lastHitAt = details[d++]; s.destroyedAt = number(details[d++]);
      } else if (row & BARRIER) s.barriers = details[d++];
      if (row & STATS) {
        const stats = s.stats;
        stats.damageDealt = details[d++]; stats.damageTaken = details[d++]; stats.shotsFired = details[d++];
        stats.hits = details[d++]; stats.kills = details[d++]; s.firstShotAt = number(details[d++]);
      }
      if (row & LOCK) { s.targetId = this.id(details[d++]); s.targetLockUntil = number(details[d++]); }
      if (row & AIM) {
        const target = details[d++];
        s.firingTargetId = target === CURRENT_TARGET ? s.targetId : this.id(target);
        s.firingOffset = vector(s.firingOffset, details[d++], details[d++], details[d++]);
      }
      if (row & OVERRIDE) { s.forcedTargetId = this.id(details[d++]); s.escortId = this.id(details[d++]); }
      if (row & REARM) { s.rearming = flag(details[d++]); s.rearmTimer = number(details[d++]); s.stationTimer = number(details[d++]); }
      if (row & HANGAR) {
        const remaining = details[d++], timer = details[d++];
        if (s.hangar) { s.hangar.remaining = remaining; s.hangar.launchTimer = timer; }
      }
    }
    const mounts = this.mounts;
    for (let i = 0; i < mounts.length; i++) mounts[i].cooldown = b[i];
    let w = mounts.length;
    while (w < b.length) {
      const header = b[w++];
      w = this.applyWeapon(mounts[Math.floor(header / MOUNT_TAG)], b, w, header & (MOUNT_TAG - 1));
    }

    const stream = snapshot.streams;
    this.streams = resize(this.streams, stream.length / STREAM_STRIDE, newStream);
    o = 0;
    for (const row of this.streams) {
      row.shooterId = this.id(stream[o++])!; row.targetId = this.id(stream[o++])!; row.weaponIndex = stream[o++];
      const flags = stream[o++];
      row.hit = !!(flags & 1); row.detached = !!(flags & 2); row.barriersCollapsed = !!(flags & 4); row.continuous = !!(flags & 8);
      row.barrierDamage = stream[o++]; row.hullDamage = stream[o++];
      row.age = stream[o++]; row.offset = stream[o++];
      row.start.x = stream[o++]; row.start.y = stream[o++]; row.start.z = stream[o++];
      row.end.x = stream[o++]; row.end.y = stream[o++]; row.end.z = stream[o++];
      row.prevStart.x = stream[o++]; row.prevStart.y = stream[o++]; row.prevStart.z = stream[o++];
      row.prevEnd.x = stream[o++]; row.prevEnd.y = stream[o++]; row.prevEnd.z = stream[o++];
    }
    this.projectiles = resize(this.projectiles, snapshot.projectiles.length / PROJECTILE_STRIDE, newProjectile);
    const p = snapshot.projectiles;
    o = 0;
    for (const item of this.projectiles) {
      item.id = p[o++]; item.shooterId = this.id(p[o++])!; item.side = p[o++] === 0 ? 'A' : 'B'; item.weapon = this.definitions[p[o++]];
      item.pos.x = p[o++]; item.pos.y = p[o++]; item.pos.z = p[o++];
      item.prevPos.x = p[o++]; item.prevPos.y = p[o++]; item.prevPos.z = p[o++];
      item.vel.x = p[o++]; item.vel.y = p[o++]; item.vel.z = p[o++];
      item.ttl = p[o++]; item.intendedTargetId = this.id(p[o++])!;
      if (item.struck !== undefined || item.power !== undefined) { item.struck = undefined; item.power = undefined; }
    }
    for (const row of snapshot.piercing) {
      const item = this.projectiles[row.index];
      item.struck = row.struck;
      item.power = row.power;
    }
    this.missiles = resize(this.missiles, snapshot.missiles.length / MISSILE_STRIDE, newMissile);
    const m = snapshot.missiles;
    o = 0;
    for (const item of this.missiles) {
      item.id = m[o++]; item.shooterId = this.id(m[o++])!; item.side = m[o++] === 0 ? 'A' : 'B'; item.weapon = this.definitions[m[o++]];
      item.pos.x = m[o++]; item.pos.y = m[o++]; item.pos.z = m[o++];
      item.prevPos.x = m[o++]; item.prevPos.y = m[o++]; item.prevPos.z = m[o++];
      item.vel.x = m[o++]; item.vel.y = m[o++]; item.vel.z = m[o++];
      item.targetId = this.id(m[o++])!; item.hp = m[o++]; item.ttl = m[o++]; item.alive = m[o++] !== 0;
    }
    this.flashes = resize(this.flashes, snapshot.flashes.length / FLASH_STRIDE, newFlash);
    const f = snapshot.flashes;
    o = 0;
    for (const item of this.flashes) {
      item.from.x = f[o++]; item.from.y = f[o++]; item.from.z = f[o++];
      item.to.x = f[o++]; item.to.y = f[o++]; item.to.z = f[o++];
      const style = f[o++];
      item.kind = style & 1 ? 'reaper_pd' : 'gardian';
      item.signature = style & 2 ? 'pulse_laser' : style & 4 ? 'plasma_cannon' : undefined;
      item.ttl = f[o++];
    }

    for (const incoming of snapshot.fleets) {
      const existing = this.fleets.get(incoming.spec.id);
      // Keep the object the interface already holds; its contents are replaced.
      if (existing) Object.assign(existing, incoming, { spec: existing.spec });
      else this.fleets.set(incoming.spec.id, incoming);
    }
    for (const event of snapshot.events) { this.events.push(event); this.onEvent?.(event); }
  }

  private applyWeapon(weapon: WeaponState, b: Float64Array, w: number, mask: number): number {
    if (mask & TURN) weapon.facing = b[w++];
    weapon.beamRemaining = mask & BEAM ? b[w++] : 0;
    weapon.beamHit = !!(mask & HIT);
    if (mask & AMMO) weapon.ammo = number(b[w++]);
    if (mask & BURST) { weapon.burstLeft = number(b[w++]); weapon.burstRecover = b[w++]; }
    if (mask & CONTACT) {
      weapon.beamTargetId = this.id(b[w++]);
      weapon.beamLocalHit = vector(weapon.beamLocalHit, b[w++], b[w++], b[w++]);
      weapon.beamGlance = number(b[w++]);
      weapon.beamEnd = vector(weapon.beamEnd, b[w++], b[w++], b[w++]);
      weapon.beamStart = vector(weapon.beamStart, b[w++], b[w++], b[w++]);
    } else if (weapon.beamTargetId !== undefined || weapon.beamStart || weapon.beamEnd || weapon.beamLocalHit || weapon.beamGlance !== undefined) {
      weapon.beamTargetId = undefined;
      weapon.beamLocalHit = weapon.beamEnd = weapon.beamStart = undefined;
      weapon.beamGlance = undefined;
    }
    return w;
  }
}

/** Write an optional vector in place: NaN means it is not set; an existing object is reused. */
function vector(current: Vec3 | undefined, x: number, y: number, z: number): Vec3 | undefined {
  if (Number.isNaN(x)) return undefined;
  if (!current) return { x, y, z };
  current.x = x; current.y = y; current.z = z;
  return current;
}

/** Grow or shrink a pooled list to `length`, keeping the objects it already has. */
function resize<T>(list: T[], length: number, create: () => T): T[] {
  if (list.length > length) list.length = length;
  while (list.length < length) list.push(create());
  return list;
}

const zero = (): Vec3 => ({ x: 0, y: 0, z: 0 });
const newStream = (): ReaperStreamView => ({
  shooterId: '', targetId: '', weaponIndex: 0, hit: false, detached: false, continuous: false,
  barrierDamage: 0, hullDamage: 0, barriersCollapsed: false, age: 0, offset: 0,
  start: zero(), end: zero(), prevStart: zero(), prevEnd: zero(),
});
const newProjectile = (): Projectile => ({ id: 0, shooterId: '', side: 'A', weapon: undefined as unknown as EffectiveWeapon, pos: zero(), prevPos: zero(), vel: zero(), ttl: 0, intendedTargetId: '' });
const newMissile = (): Missile => ({ id: 0, shooterId: '', side: 'A', weapon: undefined as unknown as EffectiveWeapon, pos: zero(), prevPos: zero(), vel: zero(), targetId: '', hp: 0, ttl: 0, alive: true });
const newFlash = (): SimMirror['flashes'][number] => ({ from: zero(), to: zero(), kind: 'gardian', ttl: 0 });
