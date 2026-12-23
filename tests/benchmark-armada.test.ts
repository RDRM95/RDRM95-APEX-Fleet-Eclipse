import { describe, expect, it } from 'vitest';
import { BENCHMARK_SCENES, BenchmarkRun, formatBenchmark, summariseBenchmark, type FrameSample } from '@/ui/benchmark';
import { armadaBenchmarkConfig, fourFleetBenchmarkConfig } from '@/ui/screens/fleetSize';

const frame: FrameSample = { frame: 1000 / 60, sim: 0, update: 1, render: 2, overlay: 1, hud: 1, drawCalls: 300 };
const deployment = { time: 0, tick: 0, finished: false };

describe('rendered Armada benchmark', () => {
  it('deploys the same 24 km Strict Lore preset as the simulation benchmark', () => {
    const config = armadaBenchmarkConfig();
    expect(config).toMatchObject({
      seed: 42, environment: 'deep_space', rules: { id: 'strict_lore' },
      worldState: { theatre_layout: 'three_dimensional' }, maxDuration: 420,
    });
    expect(config.fleets).toHaveLength(2);
    const [alliance, reapers] = config.fleets;
    expect(alliance.formation).toBe('line_abreast');
    expect(reapers.formation).toBe('strike_wedge');
    expect(reapers.oculus).toBe(0);
    expect(reapers.position.z - alliance.position.z).toBe(24);
    expect(reapers.position.y).toBeGreaterThan(alliance.position.y);
    expect(config.fleets.map(f => Object.fromEntries(f.ships.map(s => [s.classId, s.count])))).toEqual([
      { alliance_dreadnought: 256, alliance_cruiser: 704, alliance_frigate: 1088 },
      { reaper_capital: 64, reaper_destroyer: 1984 },
    ]);
  });

  it('reuses the full four-fleet deployment with a fixed complement of Oculus wings', () => {
    const config = fourFleetBenchmarkConfig();
    expect(config.seed).toBe(42);
    expect(config.rules.id).toBe('prime_apex');
    expect(config.fleets.map(f => f.ships.reduce((sum, s) => sum + s.count, 0))).toEqual([5694, 1601, 3551, 1505]);
    expect(config.fleets.filter(f => f.faction === 'reaper').map(f => f.oculus)).toEqual([8, 8]);
    expect(config.fleets.flatMap(f => f.ships).filter(s => s.classId.endsWith('_fighter'))
      .reduce((sum, s) => sum + s.count, 0)).toBe(5000);
  });

  it.each(['armada','four-fleets'] as const)('excludes loading and the first draw, then measures 60 wall seconds independently of simulation pace for %s', scene => {
    const run = new BenchmarkRun(scene, true);
    expect(run.frame(1000, frame, deployment)).toBe('wait');
    expect(run.frame(5000, frame, deployment)).toBe('wait');
    run.workerPending = false;
    expect(run.frame(6000, frame, deployment)).toBe('wait');
    expect(run.frame(6500, frame, deployment)).toBe('start');
    expect(run.samples).toHaveLength(0);

    // The display delivers 60 FPS, but the mirror only advances 850 ticks.
    const end = { time: 42.5, tick: 850, finished: false };
    for (let i = 1; i < 3600; i++) run.frame(6500 + i * frame.frame, frame, end);
    expect(run.frame(66500, frame, end)).toBe('report');
    const report = summariseBenchmark(run.samples, {
      scene: BENCHMARK_SCENES[scene].label, deployment: BENCHMARK_SCENES[scene].deployment,
      ships: scene === 'armada' ? 4096 : 12351, ...run.timing(66500, end),
      quality: 'ultra', bloom: 'on', simulationThread: 'its own thread',
      width: 3840, height: 2160, pixelRatio: 1, renderer: 'WebGL', triangles: 2_000_000,
    });
    expect(report).toMatchObject({ seconds: 60, frames: 3600, fps: { average: 60 }, frameMs: { p95: 16.67 } });
    expect(report.simulation).toEqual({ ticks: 850, seconds: 42.5, pace: 42.5 / 60 });
    expect(formatBenchmark(report)).toContain(scene === 'armada' ? '2,048 per side' : '9,245 vs 3,106');
    expect(formatBenchmark(report)).toContain('1× requested · 850 ticks · 42.5 simulated seconds · 0.7083× real time');
  });

  it('uses the final frame boundary even when a slow frame straddles 60 seconds', () => {
    const run = new BenchmarkRun('armada');
    expect(run.frame(200, frame, deployment)).toBe('wait');
    expect(run.frame(300, frame, deployment)).toBe('start');
    expect(run.frame(60299, frame, deployment)).toBe('wait');
    expect(run.frame(60350, frame, deployment)).toBe('report');
    expect(run.timing(60350, deployment)).toEqual({ seconds: 60.05, simulation: { ticks: 0, seconds: 0, pace: 0 } });
  });

  it.each(['standard', 'large'] as const)('keeps the original warm-up and duration for %s', scene => {
    const run = new BenchmarkRun(scene);
    expect(run.phase).toBe('warm-up');
    expect(run.frame(1000, frame, deployment)).toBe('wait');
    const contact = { time: 25, tick: 500, finished: false };
    expect(run.frame(4000, frame, contact)).toBe('start');
    expect(run.frame(33999, frame, contact)).toBe('wait');
    expect(run.frame(34000, frame, contact)).toBe('report');
    expect(run.timing(34000, contact)).toEqual({ seconds: 30 });
  });
});
