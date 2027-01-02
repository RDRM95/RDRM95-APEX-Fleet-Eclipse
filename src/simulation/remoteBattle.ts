import { BattleSimulation } from './battle';
import { isNovaTarget, novaStatus, type NovaStatus } from './nova';
import type { FleetBatteryStatus, PrimaryBatteryStatus } from './fireControl';
import type { FromWorker, ToWorker } from './simWorkerCore';
import { SimMirror, snapshotBuffers, SnapshotEncoder } from './snapshot';
import type { BattleConfig, FleetOrders, ShipOrder } from './types';

/**
 * A battle that is simulated somewhere else. It is the drawing thread's mirror plus the commands and queries the
 * interface uses on a simulation, so the view, the HUD and the overlay can be given one in place of a
 * `BattleSimulation`.
 *
 * Time is asked for, not taken: `advance` is called once a frame with how much simulated time has passed. The
 * simulation is kept one tick ahead of what is drawn, so the snapshot for the next tick is normally already here
 * when the frame that needs it comes, and the picture does not wait on the worker.
 */
export class RemoteBattle extends SimMirror {
  /** Simulated seconds that have passed and are not yet covered by an applied tick. */
  accumulator = 0;
  private readonly inbox: FromWorker[] = [];
  private pending = false;
  private recycle?: ArrayBuffer[];
  private readonly fleetBattery = new Map<string, FleetBatteryStatus>();
  private primaryBattery: PrimaryBatteryStatus | null = null;
  private watchShipId?: string;
  private pendingNova?: Set<string>;

  constructor(config: BattleConfig, private readonly post: (message: ToWorker, transfer?: ArrayBuffer[]) => void, private readonly tickSeconds: number) {
    super(config);
    // Deploy here as well, without ever stepping, so there are ships to draw on the first frame. Deployment is
    // deterministic, so these are the ships the worker has.
    const deployed = new BattleSimulation(this.config);
    this.apply(new SnapshotEncoder(deployed).encode());
    for (const id of deployed.fleets.keys()) this.fleetBattery.set(id, deployed.fleetBatteryStatus(id));
    post({ type: 'start', config: this.config });
  }

  /** Give an answer from the worker to the mirror. It is applied by the next `advance`. */
  receive(message: FromWorker): void {
    if (message.advanced > 0) this.pending = false;
    // A paused battle may have a future tick waiting at the head of the
    // queue. Show a squad's accepted order without displaying that tick's
    // movement, damage or events. Both snapshots still apply in sequence.
    if (!message.advanced && this.inbox.length && this.config.groundPlan) {
      for (const change of message.snapshot.orders) if (change.squadStatus) {
        const squad = this.ships[change.index];
        squad.command = change.command;
        squad.squadStatus = change.squadStatus;
      }
    }
    this.inbox.push(message);
    // A long simulation tick can finish between frames, after the last frame
    // has already asked for that time. Start the next one immediately. Keep
    // the current response attached until advance() actually displays it.
    // Never speculate past one future tick or a queued command.
    if (message.advanced > 0 && this.inbox.length === 1 && !message.snapshot.finished) {
      const remaining = this.accumulator - message.advanced * this.tickSeconds;
      if (remaining >= 0) this.request(remaining);
    }
  }

  private request(seconds: number): void {
    this.pending = true;
    const recycle = this.recycle;
    this.recycle = undefined;
    this.post({ type: 'advance', ticks: Math.max(1, Math.floor(seconds / this.tickSeconds)), watchShipId: this.watchShipId, recycle }, recycle);
  }

  /**
   * Once a frame: `seconds` of simulated time have passed (0 while paused). Applies the snapshots that are due,
   * asks for the next, and returns how far the picture is into the current tick, 0 to 1.
   */
  advance(seconds: number, spiralLimit: number): number {
    this.accumulator = Math.min(this.accumulator + seconds, spiralLimit + this.tickSeconds);
    let due = 0;
    while (due < this.inbox.length) {
      const next = this.inbox[due];
      if (next.advanced > 0 && this.accumulator < this.tickSeconds) break;
      this.accumulator = Math.max(0, this.accumulator - next.advanced * this.tickSeconds);
      due++;
    }
    // Give the worker a head start while we unpack the current frame. Only the previous frame's
    // buffers may be detached here. Never request another tick while a stepped reply is waiting.
    if (!this.pending && due === this.inbox.length && !(this.inbox[due - 1]?.snapshot.finished ?? this.finished)) {
      this.request(this.accumulator);
    }
    for (let i = 0; i < due; i++) {
      const next = this.inbox[i];
      this.recycle = this.present(next).recycle;
    }
    if (due) this.inbox.splice(0, due);
    return Math.min(1, this.accumulator / this.tickSeconds);
  }

  /** Acknowledge only once all numeric arrays have been unpacked. */
  present(next: FromWorker): { recycle: ArrayBuffer[]; watchShipId?: string } {
    if (next.novaReplies) for (const id of next.novaReplies) this.pendingNova?.delete(id);
    this.apply(next.snapshot);
    for (const status of next.fleetBattery) this.fleetBattery.set(status.fleetId, status);
    this.primaryBattery = next.primaryBattery;
    return { recycle: snapshotBuffers(next.snapshot), watchShipId: this.watchShipId };
  }

  /** A mirror is never stepped: the worker steps the simulation. */
  step(): void { throw new Error('a remote battle is advanced by its worker, not stepped'); }

  issueOrders(fleetId: string, patch: Partial<FleetOrders>): void {
    // Shown at once; the worker's answer then replaces it with what the simulation made of the order.
    const fleet = this.fleets.get(fleetId);
    if (fleet) Object.assign(fleet.orders, patch);
    this.post({ type: 'issueOrders', fleetId, patch });
  }

  novaStatus(fleetId: string): NovaStatus {
    return this.pendingNova?.has(fleetId) ? 'spent' : novaStatus(this, fleetId);
  }

  releaseNova(fleetId: string, targetId: string): boolean {
    if (this.novaStatus(fleetId) !== 'ready' || !isNovaTarget(this, fleetId, this.getShip(targetId))) return false;
    // Reserve immediately. A command acknowledgement (including a rejection)
    // hands stock back to the authoritative snapshot, never an older queued tick.
    (this.pendingNova ??= new Set()).add(fleetId);
    this.post({ type: 'releaseNova', fleetId, targetId });
    return true;
  }

  releasePrimaryVolley(fleetId: string): boolean {
    const status = this.fleetBatteryStatus(fleetId);
    if (this.finished || status.total === 0 || status.volleyRemaining > 0) return false;
    this.post({ type: 'releasePrimaryVolley', fleetId });
    return true;
  }

  orderShipsAttack(shipIds: string[], targetId: string): void { this.post({ type: 'orderShipsAttack', shipIds, targetId }); }

  orderShips(shipIds: string[], order: ShipOrder | null): void { this.post({ type: 'orderShips', shipIds, order }); }

  assignFleet(fleetId: string, to: 'command' | 'player'): void {
    // Shown at once, as an order is; the worker's answer then says what the simulation made of it.
    const fleet = this.fleets.get(fleetId);
    if (fleet?.commandedBy) { fleet.commandedBy = to; fleet.commandTask = undefined; }
    this.post({ type: 'assignFleet', fleetId, to });
  }

  /** The watched ship's main battery as of the last answer; asking for a ship makes it the watched one. */
  primaryBatteryStatus(shipId: string): PrimaryBatteryStatus | undefined {
    this.watchShipId = shipId;
    return this.primaryBattery?.shipId === shipId ? this.primaryBattery : undefined;
  }

  fleetBatteryStatus(fleetId: string): FleetBatteryStatus {
    return this.fleetBattery.get(fleetId) ?? { fleetId, ready: 0, cooling: 0, total: 0, volleyRemaining: 0, held: this.fleets.get(fleetId)?.orders.primaryFire === 'hold' };
  }
}
