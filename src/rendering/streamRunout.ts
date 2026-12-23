import { Vector3 } from 'three';
import { STREAM_FADE_RANGE } from '@/core/streamProfile';
import type { MoltenStreams } from './moltenStream';

export const CONTACT_FADE = .16;
interface ContactHeat {
  start: Vector3;
  end: Vector3;
  width: number;
  frame: number;
  last: number;
}

interface Outflow {
  axis: Vector3;
  muzzle: Vector3;
  stamp: number;
  age: number;
  width: number;
  speed: number;
  duration: number;
  range: number;
  head: number;
  tail: number;
}

/** The last simulated segment of a miss continues ballistically for one
 * more range, fading in the original draw. One recycled record per active
 * miss. No entity, hit query, particle emitter or work per passing round. */
export class StreamRunout {
  private readonly contacts = new Map<object, ContactHeat>();
  private readonly spare: ContactHeat[] = [];
  private readonly live = new Map<object, Outflow>();
  private readonly pool: Outflow[] = [];
  private readonly start = new Vector3();
  private readonly end = new Vector3();
  private frame = 0;
  private clock = 0;

  begin(time: number): number {
    this.frame++;
    this.clock = time;
    return this.live.size + this.contacts.size;
  }

  /** A kill can stop emission long before the scheduled falloff. Keep
   * only the last measured segment. Never read a moving target again.
   * A normal cutoff or continued miss already has its own tail. */
  observe(key: object, start: Vector3, end: Vector3, width: number, hit: boolean, remaining: number): void {
    let row = this.contacts.get(key);
    if (!hit || remaining <= CONTACT_FADE || start.distanceToSquared(end)<.0001) {
      if (row) { this.contacts.delete(key); this.spare.push(row); }
      return;
    }
    if (!row) {
      if (this.contacts.size >= 64) return;
      row = this.spare.pop() ?? { start:new Vector3(), end:new Vector3(), width:0, frame:0, last:0 };
      this.contacts.set(key, row);
    }
    row.start.copy(start); row.end.copy(end);
    row.width = width; row.frame = this.frame; row.last = this.clock;
  }

  /** Called only for unblocked misses which reached the range boundary. */
  extend(key: object, a: Vector3, b: Vector3, width: number, age: number, speed: number,
         duration: number, range: number, offset: number): void {
    const length = a.distanceTo(b);
    if (length < 1e-6 || length + offset < range * .97) return;
    let row = this.live.get(key);
    if (!row) {
      row = this.pool.pop() ?? { axis: new Vector3(), muzzle: new Vector3(), stamp: 0, age: 0, width: 0,
        speed: 0, duration: 0, range: 0, head: 0, tail: 0 };
      this.live.set(key, row);
    }
    row.axis.subVectors(b,a).multiplyScalar(1/length);
    row.muzzle.copy(a).addScaledVector(row.axis, -offset);
    row.stamp = this.frame;
    row.age = age;
    row.width = width;
    row.speed = speed;
    row.duration = duration;
    row.range = range;
    row.head = Math.min(range * STREAM_FADE_RANGE, Math.max(offset + length, age * speed));
    row.tail = offset;
    b.copy(row.muzzle).addScaledVector(row.axis, row.head);
  }

  /** Once the last packet has left simulation space, keep drawing just
   * the free material. Pause, slow motion and skipped ticks share one clock. */
  private previous?: number;
  finish(batch: Pick<MoltenStreams, 'add'> & Partial<Pick<MoltenStreams,'cool'>>): void {
    for (const [key,c] of this.contacts) {
      if (c.frame === this.frame) continue;
      const age = (this.clock - c.last)/CONTACT_FADE;
      if (age >= 1 || age < 0) {
        this.contacts.delete(key); this.spare.push(c);
      } else batch.cool?.(c.start, c.end, c.width, age);
    }
    const dt = Math.max(0, this.clock - (this.previous ?? this.clock));
    this.previous = this.clock;
    if (!this.live.size) return;
    for (const [key,r] of this.live) {
      if (r.stamp === this.frame) continue;
      // A subsequent packet contacted a hull. Only the material that had
      // already travelled past maximum range can be seen beyond that hull.
      r.tail = Math.max(r.range, r.tail + dt * r.speed);
      r.age += dt;
      r.head = Math.min(r.range * STREAM_FADE_RANGE, r.head + dt * r.speed);
      if (r.tail >= r.head - 1e-6) {
        this.live.delete(key);
        this.pool.push(r);
        continue;
      }
      this.start.copy(r.muzzle).addScaledVector(r.axis,r.tail);
      this.end.copy(r.muzzle).addScaledVector(r.axis,r.head);
      batch.add(this.start,this.end,r.width,true,false,r.age,r.speed,r.duration,r.range,r.tail);
    }
  }
  clear(): void { this.contacts.clear(); this.live.clear(); this.previous = undefined; }
}
