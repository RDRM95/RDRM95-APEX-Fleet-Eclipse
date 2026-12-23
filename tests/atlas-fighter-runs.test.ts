import { describe, expect, it } from 'vitest';
import { distance, dot, length, normalize, sub, v3 } from '@/core/vec3';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { fighterRun, flightFor, screenSweep } from '@/simulation/fighterFlight';

function exercise() {
  const sim = new BattleSimulation(buildCustomBattle({
    seed: 3, rulesId: 'canon_me3', environment: 'deep_space', startingDistanceKm: 30,
    sideA: { faction: 'alliance', name: 'Screen', formation: 'fighter_screen', counts: { alliance_frigate: 1, alliance_fighter: 8 } },
    sideB: { faction: 'reaper', name: 'Contact', formation: 'line_abreast', counts: { reaper_destroyer: 1, reaper_oculus: 8 }, oculus: 0 },
  }));
  // Track the same pilots for the whole trial. Keep the real firing arcs,
  // targeting, steering and separation field while disabling damage.
  for (const s of sim.ships) {
    s.maxHull = s.hull = 1e12;
    for (const w of s.weapons) w.def = { ...w.def, damage: 0, range: s.role === 'frigate' ? 0 : w.def.range };
  }
  return sim;
}

describe('fighter crossing and recovery', () => {
  it('holds a distinct exit when the opposing pilot matches speed', () => {
    const sim = exercise();
    const pilot = sim.ships.find(s => s.classId === 'alliance_fighter')!;
    const other = sim.ships.find(s => s.classId === 'reaper_oculus')!;
    pilot.pos = v3();
    pilot.vel = other.vel = v3(0,0,1);
    other.pos = v3(.12,0,.31);
    const exits = [0,1,2,3].map(index => {
      const plan = flightFor(index);
      const step = (time: number) => fighterRun(pilot,other,other.pos,distance(pilot.pos,other.pos),time,plan);
      step(10);
      const exit = plan.pass?.exit;
      expect(exit?.z).toBeGreaterThan(.9);
      expect(plan.pass!.until).toBeGreaterThan(11.5);
      step(11);
      expect(plan.pass?.exit).toBe(exit);
      expect(plan.runs).toBe(1);
      return plan.pass!.until;
    });
    expect(new Set(exits).size).toBe(4);
  });

  it('does not pitch the nose across the canopy as an off-axis target passes', () => {
    const sim = exercise();
    const pilot = sim.ships.find(s => s.classId === 'alliance_fighter')!;
    const target = sim.ships.find(s => s.classId === 'reaper_destroyer')!;
    pilot.pos = v3();
    pilot.vel = v3(0,0,1);
    for (let degrees = 0; degrees <= 85; degrees += 5) {
      const a = Math.PI * degrees / 180;
      target.pos = v3(3*Math.sin(a),0,3*Math.cos(a));
      const goal = fighterRun(pilot,target,target.pos,3,12,flightFor(2));
      const direction = goal.face ? normalize(sub(goal.face,pilot.pos)) : pilot.vel;
      expect(dot(direction,pilot.vel)).toBeGreaterThan(Math.cos(19*Math.PI/180));
    }
    const patrol = (time: number) => screenSweep(pilot,v3(-2,1,1),v3(0,0,1),time,flightFor(0));
    expect(patrol(12)).toEqual(patrol(20));
  });

  it('separates after the merge and brings both wings back through firing range', () => {
    const sim = exercise();
    const pilots = sim.ships.filter(s => s.role === 'fighter');
    const passes = pilots.map(() => ({ close: false, cleared: false, returned: false }));
    let total = 0, flying = 0;
    while (!sim.finished && sim.time < 60) {
      sim.step();
      if (sim.time < 6) continue;
      pilots.forEach((pilot,i) => {
        const target = pilot.targetId && sim.getShip(pilot.targetId);
        if (!target || target.role !== 'fighter') return;
        const d = distance(pilot.pos,target.pos);
        const pass = passes[i];
        if (d < 1.5) {
          pass.close = true;
          if (pass.cleared) pass.returned = true;
        } else if (pass.close && d > 3) pass.cleared = true;
        ++total;
        if (length(pilot.vel) > .37 * pilot.maxSpeed && dot(normalize(pilot.vel),pilot.heading) > .9) ++flying;
      });
    }
    expect(passes.filter(p => p.returned).length).toBeGreaterThanOrEqual(pilots.length / 2);
    expect(total).toBeGreaterThan(1000);
    expect(flying / total).toBeGreaterThan(.92);
  });
});
