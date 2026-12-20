import { SIM_DT } from './battle';
import { SimWorkerCore, type FromWorker, type ToWorker } from './simWorkerCore';

export type StreamMessage = { type: 'stream'; speed: number } |
  { type: 'consumed'; watchShipId?: string; recycle: ArrayBuffer[] };

const TICK = SIM_DT * 1000;

/**
 * The simulation clock lives with the simulation. At most one unconsumed
 * snapshot can cross to the display. If drawing stalls, every fixed step
 * still runs, and the next answer includes every intervening event.
 */
export class TickStream {
  private rate = 0;
  private previous: number;
  private credit = 0;
  private outstanding = false;
  private dirty = true;
  private advanced = 0;
  private recycle?: ArrayBuffer[];
  private watchShipId?: string;

  constructor(private readonly core: SimWorkerCore, now: number) {
    this.previous = now;
  }

  private accrue(now: number): void {
    // Bound catch-up after a suspended process. There is no accumulated
    // time debt while paused or hidden, even on a slow graphics driver.
    this.credit = Math.min(Math.max(1000, this.rate * 250), this.credit + (now - this.previous) * this.rate);
    this.previous = now;
  }

  receive(message: StreamMessage | ToWorker, now: number): void {
    this.accrue(now);
    if (message.type === 'stream') {
      this.rate = message.speed;
      if (this.rate === 0) this.credit = Math.min(this.credit, TICK);
    } else if (message.type === 'consumed') {
      this.watchShipId = message.watchShipId;
      this.recycle = message.recycle;
      this.outstanding = false;
    } else {
      if (message.type === 'advance' || message.type === 'start') throw Error('Cannot mix manual and streamed ticks');
      this.core.handle(message, true);
      this.dirty = true;
    }
  }

  /** Yield after each tick so player input can interrupt catch-up. */
  poll(now: number): FromWorker | undefined {
    this.accrue(now);
    if (this.rate && this.credit >= TICK && this.core.stepOnce()) {
      this.credit -= TICK;
      this.advanced++;
      this.dirty = true;
    }
    if (this.outstanding || !this.dirty) return;
    const reply = this.core.handle({ type: 'advance', ticks: 0, watchShipId: this.watchShipId, recycle: this.recycle })!;
    reply.advanced = this.advanced;
    this.dirty = false;
    this.advanced = 0;
    this.outstanding = true;
    this.recycle = undefined;
    return reply;
  }

  /** Include wall time spent inside the last tick and snapshot. */
  delay(now: number): number | undefined {
    this.accrue(now);
    if (!this.rate || this.core.finished) return;
    return Math.max(0, Math.ceil((TICK - this.credit) / this.rate));
  }
}
