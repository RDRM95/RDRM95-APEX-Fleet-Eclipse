import { expect, it } from 'vitest';
import { WorkerPacer } from '@/ui/workerPacer';

it('accounts for interleaved rendering, timers and worker replies exactly once', () => {
  const clock = new WorkerPacer();
  const frames = [0, 16, 32, 80, 180, 375, 600, 800, 1000];
  const timers = Array.from({length: 40}, (_, i) => (i + 1) * 25);
  const replies = Array.from({length: 20}, (_, i) => i * 50 + 29);
  const times = [...frames, ...timers, ...replies].sort((a, b) => a - b);
  expect(times.reduce((sum, t) => sum + clock.elapsed(t, true), 0)).toBeCloseTo(1, 10);
});

it('never catches up time spent hidden or paused and bounds a stalled task', () => {
  const clock = new WorkerPacer();
  expect(clock.elapsed(10, true)).toBe(0);
  expect(clock.elapsed(110, true)).toBe(.1);
  clock.reset(140, false);
  expect(clock.elapsed(210, false)).toBe(0);
  expect(clock.elapsed(1e6, true)).toBe(0);
  expect(clock.elapsed(1e6 + 1e4, true)).toBe(.2);
});
