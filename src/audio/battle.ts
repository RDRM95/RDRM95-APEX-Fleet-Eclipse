import { WEAPONS } from '@/data/weapons';
import { shieldStyle } from '@/rendering/visualWeight';
import { signatureCues } from './signatures';
import { KM } from '@/rendering/geometry';
import type { Vec3 } from '@/core/vec3';
import type { MetalStream } from './stream';
import type { BattleEvent, ShipState } from '@/simulation/types';
import { exteriorGain, MIN_EVENT_LEVEL } from './field';
import { panOf, type AudioEngine, type SoundId } from './engine';

export type Listener = { position: Vec3; matrixWorld: { elements: ArrayLike<number> } };
type Traffic = Pick<ShipState, 'id' | 'role' | 'alive' | 'escaped' | 'vel' | 'pos'>;

/** A complete beam or volley can report hundreds of contacts between two
 * frames. Keep only the strongest audible one for each surface. An impact on
 * the listener's own cockpit takes precedence over any exterior hit. */
class Contact {
  private priority = 0;
  private level = 0;
  private x = 0;
  private y = 0;
  private z = 0;
  get score(): number { return this.priority; }
  private aboard = false;
  private accent?: SoundId;
  private hold?: number;

  constructor(private readonly exterior: SoundId, private readonly interior: SoundId) {}

  offer(camera: Listener, position: Vec3, worldUnits: number, strength: number, aboard: boolean, accent?: SoundId, hold?: number) {
    if (!(strength > 0) || !Number.isFinite(strength)) return;
    const x = position.x / worldUnits, y = position.y / worldUnits, z = position.z / worldUnits;
    const dx = x - camera.position.x / KM, dy = y - camera.position.y / KM, dz = z - camera.position.z / KM;
    const audible = aboard ? strength : strength * exteriorGain(Math.sqrt(dx * dx + dy * dy + dz * dz));
    // Ordering is independent of audibility. The old inverse-square rank
    // also acted as a hard mute, even for hits the mixer could still hear.
    const score = aboard ? 2 + strength : audible * (accent ? 1.18 : 1);
    if (score <= this.priority || audible < MIN_EVENT_LEVEL) return;
    this.priority = score;
    this.level = strength;
    this.aboard = aboard;
    this.accent = accent;
    this.hold = hold;
    this.x = x; this.y = y; this.z = z;
  }

  flush(audio: Pick<AudioEngine, 'play'>, camera: Listener, speed = 1) {
    if (!this.priority) return;
    // The camera has moved since simulation/worker events were received.
    const x = this.x - camera.position.x / KM, y = this.y - camera.position.y / KM, z = this.z - camera.position.z / KM;
    const right = camera.matrixWorld.elements;
    const range = Math.sqrt(x * x + y * y + z * z);
    const pan = panOf(x * right[0] + y * right[1] + z * right[2], range);
    if (this.aboard) audio.play(this.interior, 0, this.level, pan * .35);
    else if (this.hold) audio.play(this.exterior, range, this.level, pan, undefined, this.hold / Math.max(.1, speed));
    else audio.play(this.accent ?? this.exterior, range, this.level, pan);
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
  private runnerUp?: Emission;
  // Keep source references only. A second start in the same salvo, or one
  // that loses to a louder stream, must still be available after a camera cut
  // or an early shutdown. Never scan the entire fleet or add a parallel voice.
  private readonly alternates: Emission[] = [];
  private live?: Emission;
  private voice?: MetalStream;
  private attacked = false;

  offer(ship: ShipState, index: number, aboard: boolean, camera: Listener) {
    const dx = ship.pos.x - camera.position.x / KM;
    const dy = ship.pos.y - camera.position.y / KM;
    const dz = ship.pos.z - camera.position.z / KM;
    const d2 = dx * dx + dy * dy + dz * dz;
    // Pan and final distance are resolved after the camera moves.
    if (!this.pending || (!this.pending.aboard && (aboard || this.pending.range ** 2 > d2))) {
      this.runnerUp = this.pending;
      this.pending = { ship, index, aboard, range: Math.sqrt(d2), pan: 0 };
    } else if (!this.runnerUp || (!this.runnerUp.aboard && (aboard || this.runnerUp.range ** 2 > d2))) {
      this.runnerUp = { ship, index, aboard, range: Math.sqrt(d2), pan: 0 };
    }
  }

  private remember(source: Emission) {
    if (this.alternates.length >= 6) this.alternates.shift();
    this.alternates.push(source);
  }

  private emitting(source: Emission) {
    return source.ship.alive && !source.ship.escaped && source.ship.weapons[source.index]?.beamRemaining > 0;
  }

  private locate(source: Emission, camera: Listener) {
    const dx = source.ship.pos.x - camera.position.x / KM;
    const dy = source.ship.pos.y - camera.position.y / KM;
    const dz = source.ship.pos.z - camera.position.z / KM;
    const r = camera.matrixWorld.elements;
    source.range = Math.sqrt(dx * dx + dy * dy + dz * dz);
    source.pan = panOf(dx * r[0] + dy * r[1] + dz * r[2], source.range);
  }

  update(audio: ListenerMix, speed: number, camera: Listener, aboardId?: string | null) {
    const active = this.live;
    if (active && !this.emitting(active)) {
      this.voice?.stop();
      this.live = this.voice = undefined;
    }
    if (this.live) {
      this.locate(this.live, camera);
      if (aboardId !== undefined && this.live.aboard !== (this.live.ship.id === aboardId)) {
        this.voice?.stop(false);
        this.voice = undefined;
        this.live.aboard = this.live.ship.id === aboardId;
      }
    }
    if (this.runnerUp) this.remember(this.runnerUp);
    this.runnerUp = undefined;
    // A newly fired pulse can also finish in this frame at accelerated
    // playback. Only that new start may keep an already completed attack.
    let best = this.pending;
    if (best) {
      this.locate(best, camera);
      if (aboardId !== undefined) best.aboard = best.ship.id === aboardId;
    }
    for (let i = this.alternates.length - 1; i >= 0; i--) {
      const other = this.alternates[i];
      if (!this.emitting(other)) {
        this.alternates.splice(i, 1);
        continue;
      }
      this.locate(other, camera);
      if (aboardId !== undefined) other.aboard = other.ship.id === aboardId;
      if (!best || !this.emitting(best) || (!best.aboard && (other.aboard || other.range < best.range))) best = other;
    }
    if (best && this.live && !this.emitting(best)) best = undefined;
    // Hysteresis keeps crossing formations from swapping every frame.
    if (best && (!this.live || (!this.live.aboard &&
        (best.aboard || exteriorGain(best.range) > 2 * exteriorGain(this.live.range))))) {
      if (best !== this.pending) this.alternates.splice(this.alternates.indexOf(best), 1);
      if (this.live) this.remember(this.live);
      this.voice?.stop(false);
      this.voice = undefined;
      this.live = best;
      // Handovers continue at the existing pressure phase without a repeat attack.
      this.attacked = best !== this.pending;
    }
    if (this.pending && this.pending !== this.live && this.emitting(this.pending)) this.remember(this.pending);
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
    if (!aboard) this.voice?.relocate?.(range, pan);
    this.attacked = true;
    // An accelerated frame can contain both the launch and the end of a burst.
    if (!ship.alive || ship.escaped || !(w.beamRemaining > 0)) {
      this.stop();
      return;
    }
    const seconds = w.beamRemaining / speed;
    if (w.def.beamDuration) this.voice?.sustain(seconds, w.def.beamDuration, speed);
    else this.voice?.sustain(seconds);
  }

  stop() {
    this.voice?.stop(false);
    this.pending = this.runnerUp = this.live = this.voice = undefined;
    this.alternates.length = 0;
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

  private readonly emissions = new Map<SoundId, Contact>();
  private readonly volley: Contact[] = [];
  private readonly largeStream = new StreamChannel();
  private readonly smallStream = new StreamChannel();

  constructor(private readonly audio: ListenerMix, private readonly camera: Listener) {}

  signature(ship: ShipState, index: number, aboard = false): boolean {
    const cue = signatureCues(ship.weapons[index]?.def);
    if (!cue) return false;
    if (aboard) this.audio.play(cue.fire, 0, cue.level * .54, 0, undefined, cue.hold, true);
    else this.emit(cue.fire, ship.pos, cue.level, cue.hold);
    return true;
  }

  charge(ship: ShipState, weapon: ShipState['weapons'][number]) {
    const cue = signatureCues(weapon.def);
    if (cue?.charge) this.emit(cue.charge, ship.pos, cue.level * .7);
  }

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
  impact(position: Vec3, field: number, hull: number, aboard: boolean, sceneUnits = false, faction = '') {
    const scale = sceneUnits ? KM : 1;
    if (field > 0) this.field.offer(this.camera, position, scale, Math.min(1, Math.sqrt(field / 800)), aboard, shieldStyle(faction) === 'energy' ? 'shield_hit' : undefined);
    if (hull > 0) this.plate.offer(this.camera, position, scale, Math.min(1, Math.sqrt(hull / 600)), aboard);
  }

  /** Use the state at this hit. By the next render the target may have
   * taken an entire salvo. A reserved charge alone never implies entry. */
  projectile(e: Extract<BattleEvent, { type: 'projectile_impact' }>, aboard: boolean, faction = '') {
    const hit = e.weaponId && signatureCues(WEAPONS[e.weaponId])?.impact;
    // A field that stops the shot gets a single response. Only genuine
    // penetration produces both a shield response and a strike on plating.
    const electrical = !aboard && hit === 'overload_impact' && shieldStyle(faction) === 'kinetic' && !e.barriersCollapsed;
    if (e.barriersCollapsed) {
      const energy = Math.max(e.damage, e.barrierDamage);
      this.overload(e.pos, aboard ? 1 : Math.min(1, Math.sqrt(energy / 1800)), aboard, energy, faction);
    } else if (e.barrierDamage > 0 && !electrical) {
      this.impact(e.pos, e.barrierDamage, 0, aboard, false, faction);
    }
    if (!aboard && hit && (e.hullDamage > 0 || (electrical && e.barrierDamage > 0))) {
      this.emit(hit, e.pos, Math.min(1, Math.sqrt((e.hullDamage || e.barrierDamage) / 600)));
      return;
    }
    // Klendagon already has a dedicated exterior impact at the strike point.
    if (!(e.hullDamage > 0) || (!aboard && e.weaponId === 'klendagon_rift')) return;
    const accent = e.internalDamage !== undefined ? 'hades_entry'
      : e.hullDamage >= 1600 ? 'hull_rupture' : undefined;
    this.plate.offer(this.camera, e.pos, 1, Math.min(1, Math.sqrt(e.hullDamage / 600)), aboard, accent);
  }

  overload(position: Vec3, strength: number, aboard: boolean, damage = 0, faction = '') {
    this.collapse.offer(this.camera, position, 1, strength, aboard, shieldStyle(faction) === 'energy' ? 'shield_down' : damage >= 1200 ? 'field_rupture' : undefined);
  }

  /** Select before applying cooldowns. A thousand distant events of one
   * kind must not take the near event's only voice in this frame. */
  emit(id: SoundId, position: Vec3, intensity: number, hold?: number, unitsPerKm = 1) {
    // Land and water footfalls compete for one voice per rendered frame.
    const key = id === 'water_step' ? 'walker_step' : id;
    let slot = this.emissions.get(key);
    if (!slot) {
      slot = new Contact(key, key);
      this.emissions.set(key, slot);
    }
    const queued = slot.score > 0;
    slot.offer(this.camera, position, unitsPerKm, intensity, false, key === 'walker_step' ? id : undefined, hold);
    if (!queued && slot.score) this.volley.push(slot);
  }

  flush(speed = 1, aboardId?: string | null) {
    this.largeStream.update(this.audio, speed, this.camera, aboardId);
    this.smallStream.update(this.audio, speed, this.camera, aboardId);
    this.collapse.flush(this.audio, this.camera);
    this.plate.flush(this.audio, this.camera);
    this.field.flush(this.audio, this.camera);
    if (this.volley.length > 1) this.volley.sort((a, b) => b.score - a.score);
    for (const slot of this.volley) slot.flush(this.audio, this.camera, speed);
    this.volley.length = 0;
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
