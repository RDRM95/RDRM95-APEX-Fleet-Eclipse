/**
 * The in-game benchmark: a fixed battle, measured on the machine it runs on.
 *
 * Frame rate cannot be measured from a cloud machine with a software renderer. This runs a known battle on the
 * player's own graphics card at their own settings and reports what the frames cost and where the main thread's
 * time went, as text that can be copied out.
 */

/** What one frame cost: the time since the previous frame, and the main thread's work in it, by part (ms). */
export interface FrameSample {
  frame: number;
  sim: number;
  update: number;
  render: number;
  overlay: number;
  hud: number;
  drawCalls: number;
}

export interface BenchmarkContext {
  scene: string;
  ships: number;
  seconds: number;
  /** Advancement actually shown by the client over this wall-clock interval. */
  simulation?: { ticks: number; seconds: number; pace: number };
  quality: string;
  bloom: string;
  simulationThread: string;
  /** Drawing-buffer size in device pixels, and the pixel ratio in use. */
  width: number;
  height: number;
  pixelRatio: number;
  /** What the browser says it is drawing with. A software renderer here means the numbers are not the GPU's. */
  renderer: string;
  triangles: number;
}

export interface BenchmarkReport extends BenchmarkContext {
  frames: number;
  fps: { average: number; onePercentLow: number; pointOnePercentLow: number };
  frameMs: { median: number; p95: number; p99: number; worst: number };
  /** Mean main-thread milliseconds a frame, by part, and their sum. */
  workMs: { sim: number; update: number; render: number; overlay: number; hud: number; total: number };
  /** Share of frames in which the main thread's own work took longer than the median frame: these are hitches. */
  longFrames: number;
  drawCalls: { mean: number; most: number };
  /** True if the renderer string names a software rasteriser. */
  software: boolean;
}

const mean = (values: readonly number[]): number => (values.length ? values.reduce((a, b) => a + b, 0) / values.length : 0);
const round = (value: number, places = 1): number => Math.round(value * 10 ** places) / 10 ** places;

/** The value below which `share` of the sorted values fall. */
function quantile(sorted: readonly number[], share: number): number {
  if (!sorted.length) return 0;
  return sorted[Math.min(sorted.length - 1, Math.floor(share * sorted.length))];
}

/** Frames a second over the slowest `share` of frames: the figure that says how bad the stutters are. */
function lowFps(sortedDescending: readonly number[], share: number): number {
  const count = Math.max(1, Math.round(sortedDescending.length * share));
  const worst = mean(sortedDescending.slice(0, count));
  return worst > 0 ? 1000 / worst : 0;
}

export const isSoftwareRenderer = (renderer: string): boolean => /swiftshader|llvmpipe|software|basic render/i.test(renderer);

export function summariseBenchmark(samples: readonly FrameSample[], context: BenchmarkContext): BenchmarkReport {
  const frameTimes = samples.map((s) => s.frame);
  const ascending = [...frameTimes].sort((a, b) => a - b);
  const descending = [...ascending].reverse();
  const part = (key: 'sim' | 'update' | 'render' | 'overlay' | 'hud'): number => mean(samples.map((s) => s[key]));
  const work = { sim: part('sim'), update: part('update'), render: part('render'), overlay: part('overlay'), hud: part('hud') };
  const median = quantile(ascending, 0.5);
  const totals = samples.map((s) => s.sim + s.update + s.render + s.overlay + s.hud);
  const calls = samples.map((s) => s.drawCalls);
  return {
    ...context,
    frames: samples.length,
    fps: {
      average: round(samples.length ? 1000 / mean(frameTimes) : 0),
      onePercentLow: round(lowFps(descending, 0.01)),
      pointOnePercentLow: round(lowFps(descending, 0.001)),
    },
    frameMs: { median: round(median, 2), p95: round(quantile(ascending, 0.95), 2), p99: round(quantile(ascending, 0.99), 2), worst: round(descending[0] ?? 0, 2) },
    workMs: {
      sim: round(work.sim, 2), update: round(work.update, 2), render: round(work.render, 2), overlay: round(work.overlay, 2), hud: round(work.hud, 2),
      total: round(work.sim + work.update + work.render + work.overlay + work.hud, 2),
    },
    longFrames: round(samples.length ? totals.filter((t) => t > median).length / samples.length : 0, 3),
    drawCalls: { mean: Math.round(mean(calls)), most: calls.length ? Math.max(...calls) : 0 },
    software: isSoftwareRenderer(context.renderer),
  };
}

/** The report as plain text, to be read on screen and pasted elsewhere. */
export function formatBenchmark(r: BenchmarkReport): string {
  const lines = [
    `REAPER WAR BENCHMARK — ${r.scene}`,
    `${r.ships} ships, ${round(r.seconds, 3)} s measured, ${r.frames} frames`,
    ...(r.simulation ? [
      'Strict Lore · Deep Space 3D · 24 km · seed 42 · 2,048 per side',
      `Simulation at 1× requested · ${r.simulation.ticks} ticks · ${round(r.simulation.seconds, 3)} simulated seconds · ${round(r.simulation.pace, 4)}× real time`,
    ] : []),
    `Renderer: ${r.renderer}${r.software ? '  (SOFTWARE RENDERER: these are not GPU figures)' : ''}`,
    `Drawing ${r.width} x ${r.height} (pixel ratio ${round(r.pixelRatio, 2)}), quality ${r.quality}, bloom ${r.bloom}, simulation on ${r.simulationThread}`,
    '',
    `Frames a second: average ${r.fps.average}, 1% low ${r.fps.onePercentLow}, 0.1% low ${r.fps.pointOnePercentLow}`,
    `Frame time, ms: median ${r.frameMs.median}, 95th ${r.frameMs.p95}, 99th ${r.frameMs.p99}, worst ${r.frameMs.worst}`,
    '',
    `Main-thread work a frame, ms: ${r.workMs.total} in all`,
    `  simulation ${r.workMs.sim}, scene update ${r.workMs.update}, draw submission ${r.workMs.render}, tactical overlay ${r.workMs.overlay}, interface ${r.workMs.hud}`,
    `Frames whose own work outlasted the median frame: ${round(r.longFrames * 100, 1)} %`,
    `Draw calls: ${r.drawCalls.mean} on average, ${r.drawCalls.most} at most; ${r.triangles.toLocaleString('en-GB')} triangles`,
  ];
  return lines.join('\n');
}

/** How long the benchmark lets the battle develop before it measures, and for how long it measures. */
export const BENCHMARK_WARM_UP_BATTLE_SECONDS = 25;
export const BENCHMARK_MEASURE_SECONDS = 30;

export const ARMADA_MEASURE_SECONDS = 60;
export type BenchmarkScene = 'standard' | 'large' | 'armada';
export const BENCHMARK_SCENES: Record<BenchmarkScene, { label: string; description: string }> = {
  standard: { label: 'Final Battle of Earth (about 300 ships)', description: 'A scripted battle of ordinary size, measured from first contact.' },
  large: { label: 'Fleet action (2,208 ships)', description: 'Two thousand ships: what large custom battles cost.' },
  armada: { label: 'Armada (4,096 ships)', description: 'Strict Lore at 24 km in 3D deep space. Measures 60 seconds from deployment at 1×.' },
};

interface BattleClock { time: number; tick: number; finished: boolean }

/** Accumulate complete frame intervals. Use the visible battle clock, never the worker's predicted next tick. */
export class BenchmarkRun {
  phase: 'prepare' | 'warm-up' | 'measure';
  startedAt = 0;
  ships = 0;
  readonly samples: FrameSample[] = [];
  private startTick = 0;
  private startTime = 0;

  constructor(readonly scene: BenchmarkScene, public workerPending = false) {
    this.phase = scene === 'armada' ? 'prepare' : 'warm-up';
  }

  frame(now: number, sample: FrameSample, sim: BattleClock): 'wait' | 'start' | 'report' {
    if (this.phase === 'prepare') {
      // Render the deployed fleets while paused. Wait for the worker's first reply and let the
      // first draw finish before choosing a frame boundary as time zero.
      if (!this.workerPending) this.phase = 'warm-up';
      return 'wait';
    }
    if (this.phase === 'warm-up') {
      if (this.scene !== 'armada' && sim.time < BENCHMARK_WARM_UP_BATTLE_SECONDS && !sim.finished) return 'wait';
      this.phase = 'measure';
      this.startedAt = now;
      this.startTick = sim.tick;
      this.startTime = sim.time;
      return 'start';
    }
    this.samples.push(sample);
    const elapsed = (now - this.startedAt) / 1000;
    const done = this.scene === 'armada' ? elapsed >= ARMADA_MEASURE_SECONDS : elapsed >= BENCHMARK_MEASURE_SECONDS || sim.finished;
    return done ? 'report' : 'wait';
  }

  timing(now: number, sim: BattleClock): Pick<BenchmarkContext, 'seconds' | 'simulation'> {
    const seconds = (now - this.startedAt) / 1000;
    if (this.scene !== 'armada') return { seconds: Math.round(seconds) };
    const simulated = sim.time - this.startTime;
    return { seconds, simulation: { ticks: sim.tick - this.startTick, seconds: simulated, pace: seconds > 0 ? simulated / seconds : 0 } };
  }
}
