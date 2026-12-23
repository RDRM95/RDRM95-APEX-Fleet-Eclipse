import { BELT_CALIBRE, HEAVY_CALIBRE, MAIN_CALIBRE, tracerShown } from './visualWeight';

interface Round {
  id?: number;
  big?: boolean;
  weapon?: { signature?: string; damage: number; blast?: unknown; pierce?: unknown };
}

// Use the high bits so the one-in-four fighter belt still spreads across
// the whole rank interval. Equal ranks keep simulation order (oldest first).
function rank(shot: Round, index: number): number {
  const calibre = shot.weapon?.damage ?? (shot.big ? 900 : 50);
  if (!shot.weapon?.signature && !tracerShown(calibre, shot.id ?? 0)) return -1;
  const tier = shot.weapon?.pierce || shot.weapon?.blast || calibre > HEAVY_CALIBRE ? 0 :
    calibre >= MAIN_CALIBRE ? 1 : calibre >= BELT_CALIBRE ? 2 : 3;
  return (tier << 8) + (Math.imul(shot.id ?? index, 0x9e3779b1) >>> 24);
}

/** At saturation, removing a round must not switch which half of a volley
 * is visible. Find the cutoff by permanent projectile ID in two linear
 * scans, with fixed scratch space and no per-frame sorting. */
export class TracerSelection {
  private readonly bins = new Uint32Array(4 * 256);
  readonly indices: Uint32Array;

  constructor(capacity: number) {
    this.indices = new Uint32Array(capacity);
  }

  select(items: readonly Round[], pinnedId?: number): number {
    const { bins, indices } = this;
    bins.fill(0);
    let count = 0, pinned = -1;
    for (let i = 0; i < items.length; i++) {
      const shot = items[i];
      if (pinnedId !== undefined && shot.id === pinnedId) { pinned = i; continue; }
      const slot = rank(shot, i);
      if (slot >= 0) bins[slot]++;
    }
    if (pinned >= 0) indices[count++] = pinned;
    let room = indices.length - count, cutoff = 0;
    while (cutoff < bins.length && bins[cutoff] < room) {
      room -= bins[cutoff++];
    }
    for (let i = 0; i < items.length && count < indices.length; i++) {
      if (i === pinned) continue;
      const slot = rank(items[i], i);
      if (slot < 0 || slot > cutoff) continue;
      if (slot === cutoff) {
        if (!room) continue;
        room--;
      }
      indices[count++] = i;
    }
    return count;
  }
}
