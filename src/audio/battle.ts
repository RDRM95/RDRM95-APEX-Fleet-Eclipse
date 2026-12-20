import { KM } from '@/rendering/geometry';
import type { Vec3 } from '@/core/vec3';
import type { MetalStream } from './stream';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { panOf, type AudioEngine, type SoundId } from './engine';

type Listener = { position: Vec3; matrixWorld: { elements: ArrayLike<number> } };
type Traffic = Pick<ShipState, 'id' | 'role' | 'alive' | 'escaped' | 'vel' | 'pos'>;

/** A complete beam or volley can report hundreds of contacts between two
 * frames. Keep only the strongest audible one for each surface. An impact on
 * the listener's own cockpit takes precedence over any exterior hit. */
class Contact {
  private priority = 0;
  private level = 0;
  private pan = 0;
  private range = 0;
  private aboard = false;
  private accent?: SoundId;

  constructor(private readonly exterior: SoundId, private readonly interior: SoundId) {}

  offer(camera: Listener, position: Vec3, worldUnits: number, strength: number, aboard: boolean, accent?: SoundId) {
    if (!(strength > 0)) return;
    const x = position.x / worldUnits - camera.position.x / KM;
    const y = position.y / worldUnits - camera.position.y / KM;
    const z = position.z / worldUnits - camera.position.z / KM;
    const d2 = x * x + y * y + z * z;
    const score = aboard ? 2 + strength : strength * (accent ? 1.18 : 1) / (1 + d2 / 144);
    if (score <= this.priority || score < 0.02) return;
    this.priority = score;
    this.level = strength;
    this.aboard = aboard;
    this.accent = accent;
    this.range = Math.sqrt(d2);
    const right = camera.matrixWorld.elements;
    this.pan = panOf(x * right[0] + y * right[1] + z * right[2], this.range);
  }

  flush(audio: Pick<AudioEngine, 'play'>) {
    if (!this.priority) return;
    if (this.aboard) audio.play(this.interior, 0, this.level, this.pan * 0.35);
    else audio.play(this.accent ?? this.exterior, this.range, this.level, this.pan);
    this.priority = 0;
  }
}

type ListenerMix = Pick<AudioEngine, 'play'> & Partial<Pick<AudioEngine, 'startReaperStream'>>;
type Emission = { ship: ShipState; index: number; aboard: boolean; range: number; pan: number };

/** Compare the nearest simultaneous starts before touching Web Audio. Keep
 * the chosen ship and slot, never a stale copy of weapon state from a
 * snapshot. Simulations dispatch a firing event before setting beamRemaining. */
class StreamChannel {
  private pending?: Emission;
  private live?: Emission;
  private voice?: MetalStream;
  private attacked = false;

  offer(ship: ShipState, index: number, aboard: boolean, camera: Listener) {
    const dx = ship.pos.x - camera.position.x / KM;
    const dy = ship.pos.y - camera.position.y / KM;
    const dz = ship.pos.z - camera.position.z / KM;
    const d2 = dx * dx + dy * dy + dz * dz;
    if (this.pending && (this.pending.aboard || (!aboard && this.pending.range ** 2 <= d2))) return;
    const r = camera.matrixWorld.elements;
    const range = Math.sqrt(d2);
    this.pending = { ship, index, aboard, range, pan: panOf(dx * r[0] + dy * r[1] + dz * r[2], range) };
  }

  update(audio: ListenerMix, speed: number) {
    const active = this.live;
    if (active && (!active.ship.alive || active.ship.escaped || !(active.ship.weapons[active.index]?.beamRemaining > 0))) {
      this.voice?.stop();
      this.live = this.voice = undefined;
    }
    if (this.pending && (!this.live || this.pending.aboard && !this.live.aboard)) {
      this.voice?.stop(false);
      this.voice = undefined;
      this.live = this.pending;
      this.attacked = false;
    }
    this.pending = undefined;
    if (!this.live) return;
    if (speed <= 0) {
      this.voice?.stop(false);
      this.voice = undefined;
      return;
    }
    const { ship, index, range, pan, aboard } = this.live;
    const w = ship.weapons[index];
    if (!w) { this.stop(); return; }
    const kind = w.def.id === 'ascendant_main_beam' ? 'ascendant' : w.def.id === 'reaper_destroyer_beam' ? 'destroyer' : 'capital';
    this.voice ??= audio.startReaperStream?.(kind, range, pan, aboard, !this.attacked);
    this.attacked = true;
    // An accelerated frame can contain both the launch and the end of a burst.
    if (!ship.alive || ship.escaped || !(w.beamRemaining > 0)) {
      this.stop();
      return;
    }
    this.voice?.sustain(w.beamRemaining / speed);
  }

  stop() {
    this.voice?.stop(false);
    this.pending = this.live = this.voice = undefined;
  }
}

export class BattleAcoustics {
  private readonly field = new Contact('impact_barrier', 'deck_field');
  private readonly plate = new Contact('impact_hull', 'deck_strike');
  private readonly collapse = new Contact('barrier_down', 'deck_collapse');
  private lastCheck = -Infinity;
  private lastX = 0;
  private lastY = 0;
  private lastZ = 0;
  private lastPass = -Infinity;
  private lastFighter?: string;

  private readonly largeStream = new StreamChannel();
  private readonly smallStream = new StreamChannel();

  constructor(private readonly audio: ListenerMix, private readonly camera: Listener) {}

  reaperStream(ship: ShipState, index: number, aboard: boolean) {
    const channel = ship.weapons[index]?.def.id === 'reaper_destroyer_beam' ? this.smallStream : this.largeStream;
    channel.offer(ship, index, aboard, this.camera);
  }

  stopStreams() {
    this.largeStream.stop();
    this.smallStream.stop();
  }

  /** Projectile contacts use simulation coordinates. Beam contacts come from
   * the rendered field and are in scene units. A penetrating hit can sound
   * both the barrier response and the plating it reached underneath. */
  impact(position: Vec3, field: number, hull: number, aboard: boolean, sceneUnits = false) {
    const scale = sceneUnits ? KM : 1;
    if (field > 0) this.field.offer(this.camera, position, scale, Math.min(1, Math.sqrt(field / 800)), aboard);
    if (hull > 0) this.plate.offer(this.camera, position, scale, Math.min(1, Math.sqrt(hull / 600)), aboard);
  }

  /** Use the state at this hit. By the next render the target may have
   * taken an entire salvo. A reserved charge alone never implies entry. */
  projectile(e: Extract<BattleEvent, { type: 'projectile_impact' }>, aboard: boolean) {
    if (e.barriersCollapsed) {
      const energy = Math.max(e.damage, e.barrierDamage);
      this.overload(e.pos, aboard ? 1 : Math.min(1, Math.sqrt(energy / 1800)), aboard, energy);
    } else if (e.barrierDamage > 0) {
      this.impact(e.pos, e.barrierDamage, 0, aboard);
    }
    // Klendagon already has a dedicated exterior impact at the strike point.
    if (!(e.hullDamage > 0) || (!aboard && e.weaponId === 'klendagon_rift')) return;
    const accent = e.internalDamage !== undefined ? 'hades_entry'
      : e.hullDamage >= 1600 ? 'hull_rupture' : undefined;
    this.plate.offer(this.camera, e.pos, 1, Math.min(1, Math.sqrt(e.hullDamage / 600)), aboard, accent);
  }

  overload(position: Vec3, strength: number, aboard: boolean, damage = 0) {
    this.collapse.offer(this.camera, position, 1, strength, aboard, damage >= 1200 ? 'field_rupture' : undefined);
  }

  flush(speed = 1) {
    this.largeStream.update(this.audio, speed);
    this.smallStream.update(this.audio, speed);
    this.collapse.flush(this.audio);
    this.plate.flush(this.audio);
    this.field.flush(this.audio);
  }

  /** Observe at most ten times a simulated second. Predict the closest
   * approach using relative velocity. A distant squadron, camera cut or
   * squadmate matching our speed must not keep retriggering a flyby. */
  flyby(ships: readonly Traffic[], time: number, followedId?: string) {
    const elapsed = time - this.lastCheck;
    if (elapsed < 0.099) return;
    const eye = this.camera.position;
    const x = eye.x / KM, y = eye.y / KM, z = eye.z / KM;
    const vx = (x - this.lastX) / elapsed, vy = (y - this.lastY) / elapsed, vz = (z - this.lastZ) / elapsed;
    this.lastX = x; this.lastY = y; this.lastZ = z;
    this.lastCheck = time;
    if (elapsed > 0.45 || time - this.lastPass < 0.68 || vx * vx + vy * vy + vz * vz > 12) return;
    const right = this.camera.matrixWorld.elements;
    let level = 0, from = 0, to = 0, chosen: string | undefined;
    for (const s of ships) {
      if (s.role !== 'fighter' || !s.alive || s.escaped || s.id === followedId) continue;
      const dx = s.pos.x - x, dy = s.pos.y - y, dz = s.pos.z - z;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 > 2.56 || (this.lastFighter === s.id && time - this.lastPass < 3)) continue;
      const u = s.vel.x - vx, v = s.vel.y - vy, w = s.vel.z - vz;
      const speed2 = u * u + v * v + w * w;
      if (speed2 < 0.25) continue;
      const seconds = -(u * dx + v * dy + w * dz) / speed2;
      if (seconds < 0 || seconds > 0.28) continue;
      const miss2 = Math.max(0, d2 - seconds * seconds * speed2);
      if (miss2 >= 0.64) continue;
      const strength = Math.min(1, Math.sqrt(speed2) / 1.4) * (1 - Math.sqrt(miss2) / 0.8);
      if (strength <= level || strength < 0.09) continue;
      level = strength;
      chosen = s.id;
      const across = dx * right[0] + dy * right[1] + dz * right[2];
      const drift = u * right[0] + v * right[1] + w * right[2];
      const middle = across + seconds * drift;
      const width = Math.sqrt(miss2 + 0.09 * speed2);
      from = panOf(middle - 0.3 * drift, width);
      to = panOf(middle + 0.3 * drift, width);
    }
    if (chosen !== undefined) {
      this.lastPass = time;
      this.lastFighter = chosen;
      this.audio.play('fighter_pass', 0, level, from, to);
    }
  }
}
