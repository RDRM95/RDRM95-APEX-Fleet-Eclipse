import { describe, expect, it } from 'vitest';
import { CHAPTERS, FEATURES, buildChapter, findChapter, nextChapter, numberOf } from '@/films/chronicle';
import { ChronicleDirector } from '@/films/direction';
import { BattleSimulation } from '@/simulation/battle';
import { worth } from '@/simulation/command';
import { assertShipCounts, type BattleEvent } from '@/simulation/types';
import { LOCATIONS } from '@/rendering/locations';

/**
 * Both Wings at Sur'Kesh: the film of the commanders' plan. Eight allied fleets against seven, with only the
 * opening sectors set. Everything after that is each side's commander.
 */
const film = () => findChapter('surkesh');

/** Play the film over the live battle, a film frame every three ticks, and keep what it showed. */
function screen(seconds: number, seed = 52) {
  const c = film(), sim = new BattleSimulation(buildChapter(c, seed)), run = new ChronicleDirector(c, sim);
  const banners: { t: number; heading: string; line: string }[] = [], fired = new Set<string>();
  let seen = 0, frames = 0, last: unknown;
  sim.onEvent = e => { if (e.type === 'weapon_fired') fired.add(e.shipId); };
  while (sim.time < seconds && !sim.finished) {
    sim.step();
    if (++frames % 3) continue;
    const events: BattleEvent[] = sim.events.slice(seen);
    seen = sim.events.length;
    run.update(sim, events);
    if (run.banner && run.banner !== last) { last = run.banner; banners.push({ t: sim.time, heading: run.banner.heading, line: run.banner.line }); }
  }
  return { sim, run, banners, fired };
}

describe('Both Wings at Sur’Kesh', () => {
  it('is a long film of its own, outside the nineteen chapters', () => {
    const c = film();
    expect(FEATURES).toContain(c);
    expect(CHAPTERS).not.toContain(c);
    expect(numberOf('surkesh')).toBe('F2');
    expect(nextChapter('surkesh')).toBeUndefined();
    // One recording holds all of it: the recorder ends a take at five minutes.
    expect(c.seconds).toBe(295);
    expect(c.seconds).toBeLessThan(300);
    expect(c.manoeuvres).toBe(true);
    expect(LOCATIONS[c.place].name).toBe('Sur’Kesh');
    const config = buildChapter(c, 52);
    assertShipCounts(config);
    expect(new Set(config.fleets.map(f => f.id)).size).toBe(config.fleets.length);
    expect(config.fleets.filter(f => f.side === 'A')).toHaveLength(8);
    expect(config.fleets.filter(f => f.side === 'B')).toHaveLength(7);
    // Five allied fleets and four of the enemy's are on the field when it opens.
    expect(config.fleets.filter(f => f.side === 'A' && !f.arrivalTime)).toHaveLength(5);
    expect(config.fleets.filter(f => f.side === 'B' && !f.arrivalTime)).toHaveLength(4);
    for (const f of config.fleets) expect(f.arrivalTime ?? 0, f.id).toBeLessThan(c.seconds);
    const hulls = config.fleets.flatMap(f => f.ships.map(s => s.classId));
    for (const id of c.focus) expect(hulls, id).toContain(id);
    expect(hulls).not.toContain('crucible');
    // The opening sectors are set, and the commanders still place every later wave themselves.
    expect(config.worldState?.command).toBeUndefined();
    expect(buildChapter(findChapter('armada'), 52).worldState?.command).toBe('orders');
  });

  it('weighs one side against the other by what hulls are worth in a fight, not by what they cost', () => {
    const sim = new BattleSimulation(buildChapter(film(), 52));
    const one = (id: string) => sim.ships.find(s => s.classId === id)!;
    const reaper = one('reaper_capital'), dreadnought = one('salarian_dreadnought'), frigate = one('salarian_frigate');
    // By point value a Reaper capital outweighs nearly eight dreadnoughts. In a fight it is worth fewer than two.
    expect(reaper.pointValue / dreadnought.pointValue).toBeGreaterThan(7);
    expect(worth(reaper) / worth(dreadnought)).toBeGreaterThan(1);
    expect(worth(reaper) / worth(dreadnought)).toBeLessThan(2);
    expect(worth(dreadnought)).toBeGreaterThan(worth(frigate) * 5);
    expect(worth(reaper)).toBe(worth(reaper));
  });

  it('opens with the whole plan: both wings wide, a fleet held back, and each turned loose in its time', () => {
    const { sim, banners } = screen(72);
    const log = (side: 'A' | 'B') => sim.commanders.find(c => c.side === side)!.log.map(m => m.kind + ' ' + m.fleetId);
    expect(sim.commanders.map(c => [c.side, c.temperament])).toEqual([['B', 'relentless'], ['A', 'cunning']]);
    // The Union's commander: two frigate groups round the ends, the Republic squadron kept back.
    expect(log('A').slice(0, 3).sort()).toEqual(['flank huntress', 'flank stg', 'reserve republics']);
    expect(log('A')).toContain('turn_in stg');
    expect(log('A')).toContain('turn_in huntress');
    expect(log('A')).toContain('commit republics');
    // The Reapers never go round. They hold a second line and send it in early.
    expect(log('B')).toEqual(['reserve harvest-rear', 'commit harvest-rear']);
    // The flanks arrive as formations: neither wing has lost a third of its hulls before it turns in.
    const turned = sim.commanders.find(c => c.side === 'A')!.log.filter(m => m.kind === 'turn_in');
    expect(Math.min(...turned.map(m => m.t))).toBeGreaterThan(30);
    // Each move is named on screen, in the order it was shown, and the first waits for the opening shot.
    const staff = banners.filter(b => /^(FLEET COMMAND|HOSTILE MOVEMENT)/.test(b.heading));
    expect(staff[0].t).toBeGreaterThanOrEqual(5.5);
    expect(staff.slice(0, 2).map(b => b.heading)).toEqual(['FLEET COMMAND  /  Going wide', 'FLEET COMMAND  /  Going wide']);
    expect(staff.slice(0, 2).map(b => b.line).sort()).toEqual(['Huntress wing', 'Special Tasks Group']);
    const said = staff.map(b => b.heading + ' · ' + b.line);
    expect(said).toContain('FLEET COMMAND  /  Held in reserve · Republic guard squadron');
    expect(said).toContain('HOSTILE MOVEMENT  /  Second line committed · Harvest fleet · second line');
    expect(said).toContain('FLEET COMMAND  /  Reserve committed · Republic guard squadron');
    expect(said.filter(line => line.startsWith('FLEET COMMAND  /  Turning in'))).not.toHaveLength(0);
    // An order's shot runs its length before the next order takes the screen.
    for (let i = 1; i < staff.length; i++) expect(staff[i].t - staff[i - 1].t, said[i]).toBeGreaterThanOrEqual(3.2);
  }, 120000);

  it('is still a battle at the last frame, with every fleet in the fight and the allies ahead', () => {
    const { sim, run, banners, fired } = screen(295);
    expect(sim.finished).toBe(false);
    expect(sim.time).toBeGreaterThanOrEqual(295);
    const hulls = (side: string) => sim.ships.filter(s => s.side === side && s.role !== 'fighter');
    const alive = (side: string) => hulls(side).filter(s => s.alive && !s.escaped).length;
    expect(alive('A')).toBeGreaterThan(alive('B'));
    expect(alive('B')).toBeGreaterThan(0);
    for (const f of sim.config.fleets) {
      const own = sim.ships.filter(s => s.fleetId === f.id && s.role !== 'fighter');
      expect(own.length, f.id).toBeGreaterThan(0);
      expect(own.filter(s => fired.has(s.id)).length / own.length, f.id).toBeGreaterThanOrEqual(0.8);
    }
    // All six later waves come in on screen, each named.
    const arrivals = banners.filter(b => b.heading.startsWith('FTL')).map(b => b.line);
    expect(arrivals).toEqual(['Second harvest wave', 'Eighth Fleet · Alliance', 'Third harvest wave', 'Consensus', 'Last harvest wave', 'Patrol Fleet']);
    // The Reapers' commander brought each of its waves out of FTL where it wanted it. Allied waves are the player's
    // side's, and arrive behind their own line where the plan put them.
    const placed = (side: string) => sim.commanders.find(c => c.side === side)!.log.filter(m => m.kind === 'arrival').map(m => m.fleetId);
    expect(placed('B')).toEqual(['second-wave', 'third-wave', 'fourth-wave']);
    expect(placed('A')).toEqual([]);
    // The allied commander pulled spent fleets out to re-form and sent them back. The Reapers never fell back.
    const moves = (side: string) => sim.commanders.find(c => c.side === side)!.log.map(m => m.kind);
    expect(moves('A').filter(k => k === 'regroup').length).toBeGreaterThanOrEqual(3);
    expect(moves('A').filter(k => k === 'return').length).toBeGreaterThanOrEqual(3);
    expect(moves('B')).not.toContain('regroup');
    // A film, not a slideshow or a blur: shots of a few seconds, and the enemy on screen for a real share of them.
    const cuts = run.cuts, mean = 295 / cuts.length;
    expect(mean).toBeGreaterThan(3);
    expect(mean).toBeLessThan(6);
    const hostile = cuts.filter(c => sim.getShip(c.id)?.side === 'B').length / cuts.length;
    expect(hostile).toBeGreaterThan(0.25);
    expect(hostile).toBeLessThan(0.6);
  }, 240000);

  it('names commanders’ moves only in a film about them', () => {
    const c = findChapter('citadel'), sim = new BattleSimulation(buildChapter(c, 52)), run = new ChronicleDirector(c, sim);
    const headings = new Set<string>();
    let seen = 0, frames = 0;
    while (sim.time < c.seconds && !sim.finished) {
      sim.step();
      if (++frames % 3) continue;
      const events = sim.events.slice(seen);
      seen = sim.events.length;
      run.update(sim, events);
      if (run.banner) headings.add(run.banner.heading);
    }
    expect(sim.commanders.flatMap(k => k.log).length).toBeGreaterThan(0);
    expect([...headings].filter(h => /^(FLEET COMMAND|HOSTILE MOVEMENT)/.test(h))).toEqual([]);
  }, 120000);
});
