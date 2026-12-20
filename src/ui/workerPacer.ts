/**
 * Accumulate interpolation time between the latest worker sample and each
 * display frame. The worker maintains the independent simulation clock.
 */
export class WorkerPacer {
  private last?: number;
  private active = false;

  reset(now: number, running: boolean): void {
    this.last = now;
    this.active = running;
  }

  elapsed(now: number, running: boolean): number {
    const delta = this.active && running && this.last !== undefined
      ? Math.min(.2, Math.max(0, now - this.last) / 1000) : 0;
    this.reset(now, running);
    return delta;
  }
}
