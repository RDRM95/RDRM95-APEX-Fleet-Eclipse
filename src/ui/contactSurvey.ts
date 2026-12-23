import type { PerspectiveCamera } from 'three';
import type { Vec3 } from '@/core/vec3';
import type { ShipState } from '@/simulation/types';
import { KM } from '@/rendering/geometry';

/**
 * Sample visible contacts in the same pass as fleet centroids. Only nearby
 * contenders need perspective division. Distant wings still supply a fallback
 * anchor when their fleet centre is out of shot. Budget in CSS pixels, never
 * drawing-buffer pixels, so changing render resolution doesn't add HUD ink.
 */
export class ContactSurvey {
  readonly visible = new Map<string, ShipState>();
  readonly local = new Map<string, ShipState>();
  readonly budget: number;
  readonly font: number;
  readonly focal: number;
  private readonly columns: number;
  private readonly rows: number;
  private readonly best = new Map<string, number>();
  private readonly winners: ShipState[] = [];
  private readonly occupied: number[] = [];
  private readonly scores: Float32Array;
  private readonly depthLimit: number;

  constructor(private readonly camera: PerspectiveCamera, w: number, h: number, command: boolean, dense: boolean,
    private readonly previous: ReadonlyMap<string, ShipState>) {
    this.font = Math.max(10, Math.min(15, Math.round(9 + h / 360)));
    this.budget = Math.max(4, Math.min(command ? 44 : 30, Math.round(w * h / (command ? 41000 : 60000))));
    this.columns = Math.max(2, Math.min(18, Math.floor(w / (command ? 115 : 155))));
    this.rows = Math.max(2, Math.min(12, Math.floor(h / (command ? 72 : 94))));
    this.scores = new Float32Array(this.columns * this.rows);
    this.focal = h * .5 * camera.projectionMatrix.elements[5] * KM;
    // Require more angular separation in an armada. Use optical scale (which
    // responds to zoom and FOV changes), not the camera's orbit setting.
    this.depthLimit = this.focal / (dense ? Math.max(15, h * .020) : Math.max(6, h * .009));
  }

  visit = (ship: ShipState, point: Vec3): void => {
    const m = this.camera.matrixWorldInverse.elements, p = this.camera.projectionMatrix.elements;
    const x = point.x * KM, y = point.y * KM, z = point.z * KM;
    const depth = -(m[2] * x + m[6] * y + m[10] * z + m[14]);
    if (depth < this.camera.near || depth > this.camera.far) return;
    const near = depth <= this.depthLimit * 1.13;
    if (!near && this.visible.has(ship.fleetId)) return;
    const u = (m[0] * x + m[4] * y + m[8] * z + m[12]) * p[0] - depth * p[8];
    if (Math.abs(u) >= depth) return;
    const v = (m[1] * x + m[5] * y + m[9] * z + m[13]) * p[5] - depth * p[9];
    if (Math.abs(v) >= depth) return;
    if (!this.visible.has(ship.fleetId)) this.visible.set(ship.fleetId, ship);
    // Keep a wing in focus across small camera oscillations at the transition.
    if (!near || (depth > this.depthLimit && !this.previous.has(ship.fleetId))) return;

    const nx = u / depth, ny = v / depth;
    const key = Math.floor((nx + 1) * .5 * this.columns)
      + this.columns * Math.floor((1 - ny) * .5 * this.rows);
    // Prefer a large silhouette clear of the frame edge. A small retention
    // bonus avoids exchanging names each frame in equidistant formations.
    const previous = this.previous.get(ship.fleetId)?.id === ship.id;
    const prominence = 1 - .35 * Math.max(nx * nx, ny * ny) + (previous ? .08 : 0);
    const score = (ship.lengthKm + .15) * prominence / depth;
    if (score > (this.best.get(ship.fleetId) ?? 0)) {
      this.best.set(ship.fleetId, score);
      this.local.set(ship.fleetId, ship);
    }
    if (score <= this.scores[key]) return;
    if (!this.winners[key]) this.occupied.push(key);
    this.scores[key] = score;
    this.winners[key] = ship;
  };

  /** One representative per visible wing, then one per spatial cell.
   * Dense flights cannot fill the label budget with adjacent wingmen. */
  contacts(): ShipState[] {
    const selected = new Set(this.local.values());
    const ranked = this.occupied.sort((a, b) => this.scores[b] - this.scores[a]);
    for (const key of ranked) {
      if (selected.size >= this.budget * 2) break;
      selected.add(this.winners[key]);
    }
    return [...selected];
  }
}
