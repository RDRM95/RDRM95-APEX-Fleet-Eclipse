// Joint Relief is simulated once. Both views consume the same fixed-tick state.
// Load runtime.mjs before importing this module in a plain Node process.
import { unit, sample } from '../engineReplay.ts';
import { groundBattle, haloPreset } from '../../src/scenarios/groundBattle.ts';
import { BattleSimulation, SIM_DT } from '../../src/simulation/battle.ts';
import { BATTLESPACE_SCALE } from '../../src/simulation/constants.ts';
import { SquadRoutePreview } from '../../src/simulation/squadMovement.ts';
import { groundLand } from '../../src/simulation/groundPlan.ts';
import { flightsClear, LIFTS, PIER } from '../../src/simulation/vancouver.ts';

export const HZ = Math.round(1 / SIM_DT);
const FORMAT = 'apex.harbour.1';
const SEED = 42;
const MAX_ORDERS = 256;
const xyz = p => [p.x, p.y, p.z].map(x => Math.round(x * 1000));
const fixed = x => Math.round(x * 1000);
const point = p => [fixed(p.x), fixed(p.z)];
const present = s => s.alive && !s.escaped;
const check = (ok, message = 'Invalid checkpoint') => { if (!ok) throw Error(message); };
const actions = ['move', 'cover', 'stop'];

export class Harbour {
  constructor() {
    this.sim = new BattleSimulation(groundBattle(haloPreset(SEED)));
    this.preview = new SquadRoutePreview(this.sim.config.groundPlan);
    this.roster = this.sim.ships.map(unit);
    this.teams = this.sim.ships.flatMap((s,i) => s.squadStatus ? [i] : []);
    this.limit = Math.round(this.sim.config.maxDuration * HZ);
    this.orders = [];
    this.playback = null;
    this.focus = [this.teams[1]];
    this.running = false;
    this.speed = 1;
    this.log = [];
    this.effects = [];
    this.eventIndex = 0;
    this.last = null;
    this.note('Joint Relief on station', 'ally');
  }
  note(text, kind) {
    this.log.unshift({t: this.sim.tick, text, kind});
    if (this.log.length > 20) this.log.pop();
  }
  select(ids) {
    check(Array.isArray(ids) && ids.length > 0 && ids.length <= this.teams.length &&
      ids.every(i => this.teams.includes(i)) && new Set(ids).size === ids.length, 'Choose a squad');
    this.focus = [...ids];
  }
  issue({action, ids, x, z}) {
    check(!this.sim.finished, 'The battle has ended');
    check(this.orders.length < MAX_ORDERS, 'Order limit reached');
    check(actions.includes(action), 'Unknown order');
    const move = action === 'move';
    if (move) check(Number.isSafeInteger(x) && Number.isSafeInteger(z) &&
      groundLand(x/1000,z/1000), 'Choose open land inside the district');
    const old = this.focus;
    this.select(ids);
    const selected = this.focus.map(i => this.sim.ships[i]);
    if (!selected.every(present) || (move && selected.some(s => s.pos.x * x <= 0))) {
      this.focus = old;
      throw Error(!selected.every(present) ? 'Select surviving squads' : 'Keep squads on their own bank');
    }
    // orderShips accepts nominal km. The street solver runs in city km.
    const order = move ? {kind:'move', position:{x:x/(1000*BATTLESPACE_SCALE), y:0, z:z/(1000*BATTLESPACE_SCALE)}}
                       : action === 'stop' ? {kind:'hold'} : null;
    this.sim.orderShips(selected.map(s => s.id), order);
    this.orders.push({tick:this.sim.tick, action, ids:[...ids], ...(move ? {x,z} : {})});
    const blocked = selected.filter(s => s.squadStatus === 'blocked').length;
    const who = selected.length === 1 ? selected[0].name : selected.length + ' squads';
    const what = {stop:'hold position', cover:'seek cover', move:'move to cover'}[action];
    this.note(who + ' · ' + what + (blocked ? ' · ' + blocked + ' blocked' : ''), blocked ? 'warn' : 'order');
  }
  review() {
    check(this.sim.finished, 'Finish this battle first');
    const replay = new Harbour();
    replay.playback = this.save().orders;
    replay.speed = this.speed;
    replay.applyTape();
    replay.running = true;
    return replay;
  }
  applyTape() {
    // The cursor is the length of the validated, already-applied prefix.
    // Orders entered in a pause at tick n must all precede step n+1.
    if (!this.playback) return;
    while (this.playback[this.orders.length]?.tick === this.sim.tick) {
      this.issue(this.playback[this.orders.length]);
    }
    if (this.sim.finished) {
      check(this.orders.length === this.playback.length, 'Replay ended before the last order');
      this.playback = null;
    }
  }
  takeOver() {
    check(this.playback, 'No replay in progress');
    this.running = false;
    this.playback = null;
  }
  step() {
    const sim = this.sim;
    if (sim.finished) return;
    sim.step();
    if (sim.ships.length !== this.roster.length) throw Error('Joint Relief roster changed');
    for (; this.eventIndex < sim.events.length; this.eventIndex++) {
      const e = sim.events[this.eventIndex];
      if (e.type === 'projectile_impact' && e.trailOrigin) {
        this.effects.push([sim.tick, 'trail', ...xyz(e.trailOrigin), ...xyz(e.pos), Number(e.hullDamage>0)]);
      } else if (e.type === 'surface_impact') {
        this.effects.push([sim.tick, 'dust', ...xyz(e.pos), e.strength]);
      } else if (e.type === 'ship_destroyed') {
        this.effects.push([sim.tick, 'loss', ...xyz(e.pos), e.side === 'A' ? 0 : 1]);
        this.note(e.name + ' lost', e.side === 'A' ? 'loss' : 'enemy');
      } else if (e.type === 'battle_end') {
        this.running = false;
        this.last = {winner:e.winner, reason:e.reason};
        this.note(e.reason, 'order');
      } else if (e.type === 'objective_completed' && !sim.finished) this.note(e.text, 'order');
    }
    this.applyTape();
    this.effects = this.effects.filter(e => sim.tick - e[0] <= (e[1] === 'trail' ? 4 : 18)).slice(-64);
  }
  state() {
    const {sim} = this;
    const teams = this.teams.map(i => {
      const s = sim.ships[i], live = present(s);
      // Ask the APEX solver for the paused estimate only. Always show the reserved kerb.
      const route = this.running ? undefined : this.preview.get(s);
      const goal = live && s.command?.kind === 'move' ? point(s.command.position) : null;
      return { i, status:live ? s.squadStatus : 'lost', goal,
        ...(route && {path:route.path.map(point), metres:Math.ceil(route.metres), eta:Math.ceil(route.seconds)}) };
    });
    const frame = sim.ships.map(s => {
      const row = sample(s);
      row[6] = Number(present(s));
      return row;
    });
    const streams = sim.streams.map(s => [...xyz(s.start),...xyz(s.end),Number(s.hit)]);
    const flights = this.last?.winner === 'A' ? LIFTS.length : flightsClear(sim.time);
    return {format:FORMAT, rosterId:'joint-relief-42-v1', tick:sim.tick, hz:HZ, limit:this.limit, seed:SEED, lifts:LIFTS, gate:fixed(PIER),
      running:this.running, replay:!!this.playback, speed:this.speed, flights, result:this.last, focus:this.focus, orders:this.orders.length,
      teams, frame, streams, effects:this.effects, log:this.log.slice(0,6)};
  }
  save() {
    return {format:FORMAT, seed:SEED, tick:this.sim.tick, focus:[...this.focus], orders:structuredClone(this.orders)};
  }
  static restore(record) {
    const fresh = new Harbour();
    check(record?.format === FORMAT && record.seed === SEED && Number.isInteger(record.tick) &&
      record.tick >= 0 && record.tick <= fresh.limit && Array.isArray(record.orders) && record.orders.length <= MAX_ORDERS);
    function advance(tick) {
      check(Number.isInteger(tick) && tick >= fresh.sim.tick && tick <= record.tick);
      while (fresh.sim.tick < tick && !fresh.sim.finished) fresh.step();
      check(fresh.sim.tick === tick);
    }
    for (const entry of record.orders) {
      advance(entry?.tick);
      fresh.issue(entry);
    }
    advance(record.tick);
    fresh.select(record.focus);
    return fresh; // Always paused. Only swap the live session after the entire log validates.
  }
}
