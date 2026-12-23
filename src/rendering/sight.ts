import type { BattleEvent, ShipState, WeaponState } from '@/simulation/types';
import type { BattleLike } from '@/simulation/battleLike';
import { inWeaponArc, isCommandedBattery, weaponWorldOffset } from '@/simulation/fireControl';
import { primaryGunneryMount } from './gunnery';

/** One instrument selection for canopy, command glass and the external track. */
export function displayGun(ship: ShipState): WeaponState | undefined {
  const direct = primaryGunneryMount(ship);
  if (direct) return direct;
  let best: WeaponState | undefined;
  for (const w of ship.weapons) {
    if (w.def.antiSmall || w.def.kind === 'gardian') continue;
    if (!best || (isGuided(best) && !isGuided(w)) ||
      (isGuided(best) === isGuided(w) && w.def.damage > best.def.damage)) best = w;
  }
  return best ?? ship.weapons.find(w => w.def.kind !== 'gardian');
}
function isGuided(w: WeaponState) {
  return w.def.kind === 'disruptor_torpedo' || w.def.kind === 'missile';
}

export function mountLabel(w: WeaponState) {
  switch (w.def.signature) {
    case 'mac': return 'MAC';
    case 'javelin': return 'JAVELIN';
    case 'archer': return 'ARCHER';
    case 'overload': return 'OVERLOAD';
    case 'energy_projector': return 'PROJECTOR';
    case 'plasma_torpedo': case 'plasma_cannon': return 'PLASMA';
    case 'pulse_laser': return 'PULSE';
  }
  switch (w.def.kind) {
    case 'reaper_beam': return 'STREAM';
    case 'thanix': return 'THANIX';
    case 'disruptor_torpedo': return 'TORP';
    case 'missile': return 'MISSILE';
    default: return 'MASS';
  }
}

export function trackPoint(ship: ShipState, alpha = 1) {
  const a = ship.prevPos, b = ship.pos;
  const t = Math.max(0, Math.min(1, alpha));
  return { x:a.x + (b.x-a.x)*t, y:a.y + (b.y-a.y)*t, z:a.z + (b.z-a.z)*t };
}

export function reloadLabel(gun: WeaponState, ship: ShipState) {
  if (gun.beamRemaining > 0) return 'FIRING';
  if (gun.ammo !== undefined && gun.ammo <= 0) return 'EMPTY';
  if (ship.overheated && gun.def.heat > 0) return 'VENTING';
  return gun.cooldown > 0 ? (Math.ceil(gun.cooldown * 10 / (.4 + .6 * ship.subsystems.weapons))/10).toFixed(1) + ' s' : 'CHARGED';
}

type Fire = Extract<BattleEvent, { type: 'weapon_fired' }>;
type Hit = Extract<BattleEvent, { type: 'projectile_impact' }>;
interface Report { at: number; target: string; label: string; contact: boolean; family: string }

function contactText(e: Hit) {
  if (e.glancing) return 'GLANCE';
  if ('barriersCollapsed' in e && e.barriersCollapsed) return 'FIELD DOWN';
  if ('internalDamage' in e && Number(e.internalDamage) > 0) return 'BREACH';
  return e.hullDamage > 0 ? 'HULL HIT' : 'FIELD HIT';
}

/** Only the followed platform is observed. An event can prove a contact from
 * a battery family, never which individual shell won a roll. Keep no fleet
 * history and never infer a miss from an elapsed timer. */
export class TrackHistory {
  private source?: string;
  private main?: Report;
  private other?: Report;
  private launches: Fire[] = [];
  focus(id?: string) {
    if (id === this.source) return;
    this.source = id;
    this.main = this.other = undefined;
    this.launches.length = 0;
  }
  observe(e: Fire | Hit, ship: ShipState): void {
    if (e.shipId !== ship.id || !e.targetId || !e.weaponId) return;
    this.focus(ship.id);
    const fired = e.type === 'weapon_fired';
    const launch = fired ? e : this.launches.find(f => f.weaponId === e.weaponId &&
      f.targetId === e.targetId && f.t <= e.t);
    if (!launch) return;
    const gun = ship.weapons[launch.weaponIndex];
    if (!gun || gun.def.id !== e.weaponId) return;
    const primary = displayGun(ship);
    const main = !!primary && gun.def.id === primary.def.id && gun.hardpointIndex === primary.hardpointIndex;
    if (!main && !isGuided(gun) && gun.def.kind !== 'thanix') return;
    if (fired) {
      // One slot per weapon family and victim, so a rapid secondary
      // cannot evict the pending report of a slow round on this track.
      const known = this.launches.findIndex(f => f.weaponId === e.weaponId && f.targetId === e.targetId);
      if (known >= 0) this.launches.splice(known, 1);
      if (this.launches.length === 24) this.launches.shift();
      this.launches.push(launch);
    } else if (!(e.hullDamage > 0 || e.barrierDamage > 0)) return;
    const report = { at:e.t, target:e.targetId, contact:!fired, family:mountLabel(gun),
      label:fired ? gun.def.kind === 'mass_accelerator' || isGuided(gun) ? 'AWAY' : 'FIRING' : contactText(e) };
    // Do not erase a hit with the next barrel in the same simulation packet.
    const prior = main ? this.main : this.other;
    if (prior?.contact && prior.target === e.targetId && fired && e.t-prior.at < .27) return;
    if (main) this.main = report;
    else this.other = report;
  }
  read(now: number, targetId: string, onlyMain = false): Report | undefined {
    const recent = (r?: Report) => r && r.target === targetId && now >= r.at &&
      now-r.at < (r.contact ? .85 : .58) ? r : undefined;
    const a = recent(this.main);
    const b = onlyMain ? undefined : recent(this.other);
    if (!a || !b) return a ?? b;
    if (a.contact !== b.contact) return a.contact ? a : b;
    return b.at > a.at ? b : a;
  }
}

export function inspectTrack(sim: BattleLike, ship: ShipState, target: ShipState, gun: WeaponState) {
  const origin = weaponWorldOffset(ship, gun);
  const range = Math.hypot(target.pos.x-origin.x, target.pos.y-origin.y, target.pos.z-origin.z);
  const within = range <= gun.def.range;
  const aligned = within && inWeaponArc(ship, gun, target.pos, origin);
  const orders = sim.fleets.get(ship.fleetId)?.orders;
  const held = isCommandedBattery(ship, gun) && orders?.primaryFire === 'hold';
  const retreat = orders?.order === 'retreat' && ship.role !== 'fighter' && gun.def.arc < 180;
  const reload = reloadLabel(gun, ship);
  const fraction = gun.def.cooldown > 0 ? 1 - Math.min(1, Math.max(0,gun.cooldown / gun.def.cooldown)) : 1;
  const active = gun.beamRemaining > 0 && gun.beamTargetId === target.id;
  let contact = active && aligned && gun.beamHit;
  // Moving Reaper streams can detach and sweep across a different hull.
  if (contact && gun.def.kind === 'reaper_beam' && sim.streams) {
    contact = sim.streams.some(s => s.shooterId === ship.id && s.weaponIndex === gun.index &&
      s.targetId === target.id && s.hit && !s.detached);
  }
  const label = contact ? 'CONTACT' : active ? 'FIRING' :
    retreat ? 'WITHDRAW' : held ? 'HOLD' : reload === 'EMPTY' || reload === 'VENTING' ? reload :
    !within ? 'RANGE' : !aligned ? 'ALIGN' : reload === 'CHARGED' ? 'TRACK' : reload.toUpperCase();
  return { label, within, aligned, range, fraction, contact };
}
