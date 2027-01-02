import { BattleSimulation } from './battle';
import type { FleetBatteryStatus, PrimaryBatteryStatus } from './fireControl';
import { snapshotBuffers, SnapshotEncoder, type SimSnapshot } from './snapshot';
import type { BattleConfig, FleetOrders, ShipOrder } from './types';

/** Messages from the drawing thread to the simulation worker. */
export type ToWorker =
  | { type: 'start'; config: BattleConfig }
  | { type: 'advance'; ticks: number; watchShipId?: string; recycle?: ArrayBuffer[] }
  | { type: 'issueOrders'; fleetId: string; patch: Partial<FleetOrders> }
  | { type: 'releasePrimaryVolley'; fleetId: string }
  | { type: 'releaseNova'; fleetId: string; targetId: string }
  | { type: 'orderShipsAttack'; shipIds: string[]; targetId: string }
  | { type: 'orderShips'; shipIds: string[]; order: ShipOrder | null }
  | { type: 'assignFleet'; fleetId: string; to: 'command' | 'player' };

/** The worker's answer to every message after `start`: the battle's state now. */
export interface FromWorker {
  type: 'snapshot';
  /** A target may disappear between the displayed frame and the worker's tick. */
  novaReplies?: string[];
  snapshot: SimSnapshot;
  /** Ticks stepped for this answer; 0 for the answer to a command. */
  advanced: number;
  /** Every fleet's commanded-battery state. */
  fleetBattery: FleetBatteryStatus[];
  /** The watched ship's main battery, or null when it has none. */
  primaryBattery: PrimaryBatteryStatus | null;
}

/**
 * The simulation's side of the worker protocol, without the worker: it owns the real simulation, steps it when
 * asked and answers with a snapshot. Kept apart from the `self.onmessage` wrapper so tests can drive it directly.
 */
export class SimWorkerCore {
  private sim?: BattleSimulation;
  private encoder?: SnapshotEncoder;
  private watchShipId?: string;
  private novaReplies?: string[];

  get finished(): boolean { return this.sim?.finished ?? true; }

  stepOnce(): boolean {
    if (!this.sim || this.sim.finished) return false;
    this.sim.step();
    return true;
  }

  handle(message: ToWorker, deferSnapshot = false): FromWorker | undefined {
    if (message.type === 'start') {
      this.novaReplies = undefined;
      this.sim = new BattleSimulation(message.config);
      this.encoder = new SnapshotEncoder(this.sim);
      // Both threads deploy identically. Mark the initial rows known without sending them.
      this.encoder.skipDeployment();
      return undefined;
    }
    const sim = this.sim, encoder = this.encoder;
    if (!sim || !encoder) throw new Error('simulation worker: message before start');
    let advanced = 0;
    switch (message.type) {
      case 'advance':
        this.watchShipId = message.watchShipId;
        while (advanced < message.ticks && !sim.finished) { sim.step(); advanced++; }
        break;
      case 'issueOrders': sim.issueOrders(message.fleetId, message.patch); break;
      case 'releasePrimaryVolley': sim.releasePrimaryVolley(message.fleetId); break;
      case 'releaseNova':
        sim.releaseNova(message.fleetId, message.targetId);
        (this.novaReplies ??= []).push(message.fleetId);
        break;
      case 'orderShipsAttack': sim.orderShipsAttack(message.shipIds, message.targetId); break;
      case 'orderShips': sim.orderShips(message.shipIds, message.order); break;
      case 'assignFleet': sim.assignFleet(message.fleetId, message.to); break;
    }
    if (deferSnapshot) return;
    const novaReplies = this.novaReplies;
    this.novaReplies = undefined;
    return {
      ...(novaReplies && { novaReplies }),
      type: 'snapshot', snapshot: encoder.encode(message.type === 'advance' ? message.recycle : undefined), advanced,
      fleetBattery: [...sim.fleets.keys()].map(id => sim.fleetBatteryStatus(id)),
      primaryBattery: (this.watchShipId ? sim.primaryBatteryStatus(this.watchShipId) : undefined) ?? null,
    };
  }
}

/** The buffers of an answer that can be handed over instead of copied. */
export function transferables(message: FromWorker): ArrayBuffer[] {
  return snapshotBuffers(message.snapshot);
}
