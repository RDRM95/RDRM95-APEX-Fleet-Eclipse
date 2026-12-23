import { describe, expect, it } from 'vitest';
import { CombatClock } from '@/rendering/battleView';
import { SIM_DT } from '@/simulation/battle';
import { SPEEDS } from '@/ui/battleControls';

describe('Battle effects presentation clock', () => {
  it.each([...SPEEDS])('follows the displayed hulls at %s× without scaling twice', speed => {
    const clock = new CombatClock();
    const sim = { time: 0, finished: false };
    let elapsed = 0;
    for (let frame = 0; frame <= 60; frame++) {
      const ticks = frame / 60 * speed / SIM_DT;
      sim.time = Math.floor(ticks) * SIM_DT;
      const alpha = ticks - Math.floor(ticks);
      elapsed += clock.elapsed(sim, alpha, speed, 1 / 60);
      expect(elapsed).toBeCloseTo(Math.max(0, frame / 60 * speed - SIM_DT), 8);
    }
  });

  it('starts on the first presented frame, tolerates late worker updates and forgets old battles', () => {
    const clock = new CombatClock();
    const sim = { time: 44, finished: false };
    expect(clock.elapsed(sim, .6, 1, .1)).toBe(0);
    expect(clock.elapsed(sim, 1, 1, .1)).toBeCloseTo(.4 * SIM_DT);
    expect(clock.elapsed(sim, 1, 1, .1)).toBe(0);
    sim.time += 2 * SIM_DT;
    expect(clock.elapsed(sim, .25, 1, .01)).toBeCloseTo(1.25 * SIM_DT);
    sim.time += 10;
    expect(clock.elapsed(sim, 1, 8, .1)).toBeCloseTo(3 * SIM_DT);
    expect(clock.elapsed(sim, 1, 8, .1)).toBe(0);
    clock.reset();
    sim.time = 1;
    expect(clock.elapsed(sim, 0, 1, .1)).toBe(0);
    expect(clock.elapsed(sim, .5, 1, .01)).toBeCloseTo(.5 * SIM_DT);
  });

  it('freezes across pause and never counts the repeated fraction of a tick on resume', () => {
    const clock = new CombatClock();
    const sim = { time: 8, finished: false };
    clock.elapsed(sim, .2, 1, .01);
    expect(clock.elapsed(sim, 1, 0, .02)).toBe(0);
    expect(clock.elapsed(sim, 1, 0, 10)).toBe(0);
    expect(clock.elapsed(sim, .3, .25, .02)).toBe(0);
    expect(clock.elapsed(sim, 1, .25, .14)).toBe(0);
    sim.time += SIM_DT;
    expect(clock.elapsed(sim, .25, .25, .05)).toBeCloseTo(.25 * SIM_DT);
  });

  it('lets an unpaused final explosion decay in real time after the last worker tick', () => {
    const clock = new CombatClock();
    const sim = { time: 88, finished: true };
    expect(clock.elapsed(sim, 1, 8, .016)).toBe(.016);
    expect(clock.elapsed(sim, 1, 0, .033)).toBe(0);
    expect(clock.elapsed(sim, 1, .25, .033)).toBe(.033);
  });
});
