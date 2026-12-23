import './cockpit.css';
import { canopyFrame } from './flightGlass';
import { el } from '../dom';
import { cockpitStyle, type CockpitStyle } from '@/rendering/cockpit';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import type { ShipState } from '@/simulation/types';

/**
 * What is drawn over the first-person view (the Cockpit camera): a canopy with its struts and instruments for a
 * piloted fighter, a red optic for an Oculus or any other Reaper, a bridge window for a warship. Text only; it
 * takes no pointer events and is rewritten ten times a second, not every frame.
 */
export interface CockpitHost {
  getShip(id: string): ShipState | undefined;
  /** Screen position of a point of the battle (simulation units), or undefined when it is behind the camera. */
  project(pos: { x: number; y: number; z: number }, width: number, height: number): { x: number; y: number; depth: number } | undefined;
}

export interface CockpitReadout { style: CockpitStyle; title: string; left: string[]; right: string[]; target: string[] }

const gaugeRounds = (shots: number, capacity: number) => 100 * shots / Math.max(1,capacity) + '%';
const primaryGun = (ship: ShipState) => ship.weapons.find((w) => !w.def.antiSmall && w.def.kind !== 'disruptor_torpedo' && w.def.kind !== 'missile') ?? ship.weapons[0];
const km = (units: number): string => (units / BATTLESPACE_SCALE).toFixed(units / BATTLESPACE_SCALE >= 100 ? 0 : 1);
const pct = (now: number, full: number): string => `${full > 0 ? Math.round(100 * Math.max(0, now) / full) : 0} %`;

/** The words on the instruments, from the ship's own state. Pure, so it can be tested. */
export function cockpitReadout(ship: ShipState, target: ShipState | undefined): CockpitReadout {
  const style = cockpitStyle(ship.role, ship.faction);
  const speed = Math.hypot(ship.vel.x, ship.vel.y, ship.vel.z) / BATTLESPACE_SCALE;
  const travel = ship.travel && ship.alive && !ship.escaped;
  const field = (travel ? '↓ ' : '') + pct(ship.barriers, ship.maxBarriers);
  const range = target ? Math.hypot(target.pos.x - ship.pos.x, target.pos.y - ship.pos.y, target.pos.z - ship.pos.z) : 0;
  const torpedoes = ship.weapons.filter((w) => w.def.kind === 'disruptor_torpedo' || w.def.kind === 'missile');
  const rounds = torpedoes.reduce((n, w) => n + (w.ammo ?? 0), 0);
  const gun = primaryGun(ship);
  const gunLine = gun ? (gun.beamRemaining > 0 ? 'FIRING' : gun.cooldown <= 0 ? 'READY' : `${Math.max(0, gun.cooldown).toFixed(1)} s`) : '—';
  if (style === 'optic') {
    // An Oculus does not read gauges. Three terse lines, as a machine would mark them.
    return { style, title: ship.name.toUpperCase(),
      left: [`${travel ? 'TRAVEL' : 'VELOCITY'} ${speed.toFixed(2)}`, `INTEGRITY ${pct(ship.hull, ship.maxHull)}`],
      right: [`EMITTER ${gunLine}`, ship.barriers > 0 ? `FIELD ${field}` : 'FIELD DOWN'],
      target: target ? [`HARVEST ${target.name.toUpperCase()}`, `${km(range)} KM`] : ['SEEKING'] };
  }
  const crew = ship.isNormandy ? ' · SHEPARD / JOKER' : ship.classId === 'normandy_sr2' ? ' · SR-2' : '';
  return { style, title: ship.name.toUpperCase() + crew,
    left: [`${travel ? 'TRAVEL' : 'SPD'} ${speed.toFixed(2)} km/s`, `HULL ${pct(ship.hull, ship.maxHull)}`, ship.maxBarriers > 0 ? `BARRIER ${field}` : 'NO BARRIER'],
    right: [`GUN ${gunLine}`, ...(torpedoes.length ? [`TORPEDOES ${rounds}`] : []), ship.rearming ? 'RETURNING TO REARM' : ''].filter(Boolean),
    target: target ? [`TARGET ${target.name.toUpperCase()}`, `RANGE ${km(range)} km`, target.maxBarriers > 0 && target.barriers > 0 ? `BARRIER ${pct(target.barriers, target.maxBarriers)}` : `HULL ${pct(target.hull, target.maxHull)}`] : ['NO TARGET'] };
}

export class CockpitOverlay {
  readonly root: HTMLElement;
  private readonly frame = el('div', { class: 'cockpit-frame' });
  private readonly vector = el('div', { class: 'flight-vector', 'aria-hidden': 'true' });
  private readonly ahead = { x: 0, y: 0, z: 0 };
  private frameClass = '';
  private readonly title = el('div', { class: 'cockpit-title' });
  private readonly left = el('div', { class: 'cockpit-read left' });
  private readonly right = el('div', { class: 'cockpit-read right' });
  private readonly target = el('div', { class: 'cockpit-read target' });
  private readonly bracket = el('div', { class: 'cockpit-bracket' });
  private nextAt = 0;
  private lastShipId?: string;

  constructor(parent: HTMLElement) {
    this.root = el('div', { class: 'cockpit', 'data-style': 'canopy' }, [
      this.frame, this.vector, el('div', { class: 'cockpit-reticle' }), this.bracket, this.title, this.left, this.right, this.target,
    ]);
    this.root.style.display = 'none';
    parent.appendChild(this.root);
  }

  show(on: boolean): void {
    this.root.style.display = on ? 'block' : 'none';
    if (on) this.nextAt = 0;
  }

  /**
   * Keep the words at the top of the picture clear of the command interface: `top` is where the picture is free
   * below its panels (a CSS length), or nothing when the interface is hidden and the words go where they belong.
   * Without this the ship's name and its target's range were written across the camera buttons.
   */
  clearOf(top: string): void {
    if (top) this.root.style.setProperty('--cockpit-top', top);
    else this.root.style.removeProperty('--cockpit-top');
  }

  /** `now` is in milliseconds. The bracket follows its target every frame; the words change ten times a second. */
  update(host: CockpitHost, shipId: string | undefined, now: number): void {
    const ship = shipId ? host.getShip(shipId) : undefined;
    if (!ship || !ship.alive || ship.escaped) {
      // The followed ship may disappear during auto-succession or after the last allied loss.
      // Do not leave the previous ship's name, health or target bracket on screen.
      this.vector.hidden = true;
      this.bracket.style.display = 'none';
      this.title.textContent = '';
      this.left.textContent = '';
      this.right.textContent = '';
      this.target.textContent = '';
      this.nextAt = 0;
      return;
    }
    const target = ship.targetId ? host.getShip(ship.targetId) : undefined;
    const live = target?.alive && !target.escaped ? target : undefined;
    const w = this.root.clientWidth, h = this.root.clientHeight;
    const at = live ? host.project(live.pos, w, h) : undefined;
    const inFrame = !!at && at.x > 0 && at.y > 0 && at.x < w && at.y < h;
    this.bracket.style.display = inFrame ? 'block' : 'none';
    if (inFrame) { this.bracket.style.left = `${at!.x}px`; this.bracket.style.top = `${at!.y}px`; }
    let showVector = false;
    if (ship.role === 'fighter' && ship.faction !== 'reaper') {
      // A hollow velocity cue shows drift during a bank. It belongs to the
      // direction of motion even when the pilot looks to either side.
      const { x, y, z } = ship.vel;
      const speed = Math.hypot(x,y,z);
      if (speed > .025) {
        const d = 120 / speed;
        this.ahead.x = ship.pos.x + d*x;
        this.ahead.y = ship.pos.y + d*y;
        this.ahead.z = ship.pos.z + d*z;
        const cue = host.project(this.ahead,w,h);
        if (cue && cue.x > .12*w && cue.x < .88*w && cue.y > .14*h && cue.y < .79*h &&
            Math.hypot(cue.x-w/2,cue.y-h/2) > Math.max(23,.035*h)) {
          showVector = true;
          this.vector.style.transform = `translate3d(${cue.x}px,${cue.y}px,0)`;
        }
      }
    }
    if (this.vector.hidden === showVector) this.vector.hidden = !showVector;
    if (now < this.nextAt && ship.id === this.lastShipId) return;
    this.lastShipId = ship.id;
    this.nextAt = now + 100;
    const read = cockpitReadout(ship, live);
    this.root.dataset.style = read.style;
    this.root.dataset.faction = ship.faction;
    const frameClass = read.style === 'canopy' ? ship.classId : '';
    if (this.frameClass !== frameClass) {
      this.frameClass = frameClass;
      this.frame.innerHTML = frameClass ? canopyFrame(ship.faction, ship.classId === 'alliance_interceptor') : '';
    }
    if (read.style !== 'bridge') {
      const gun = primaryGun(ship);
      const charge = !gun ? 0 : gun.def.cooldown > 0 ? 1 - gun.cooldown / gun.def.cooldown : 1;
      const gauge = (ratio: number) => `${Math.round(Math.min(1, Math.max(0, ratio)) * 100)}%`;
      this.root.style.setProperty('--hull-pct', gauge(ship.hull / Math.max(1, ship.maxHull)));
      this.root.style.setProperty('--charge-pct', gauge(charge));
    }
    const wing = ship.squadron;
    this.title.textContent = wing && read.style === 'canopy'
      ? (wing.callsign + ' / ' + wing.seat + '    ·    ' + wing.shape).toUpperCase() + '    ·    ' + read.title : read.title;
    if (read.style === 'canopy') {
      let shots = 0, capacity = 0;
      for (const w of ship.weapons) if (w.def.kind === 'disruptor_torpedo' || w.def.kind === 'missile') {
        shots += w.ammo ?? 0;
        capacity += w.def.magazine ?? 0;
      }
      this.right.classList.toggle('rack', !!capacity);
      this.right.style.setProperty('--stores', String(Math.max(1,capacity)));
      this.right.style.setProperty('--rounds', gaugeRounds(shots, capacity));
    }
    this.left.textContent = read.left.join('\n');
    this.right.textContent = read.right.join('\n');
    this.target.textContent = read.target.join('\n');
  }
}
