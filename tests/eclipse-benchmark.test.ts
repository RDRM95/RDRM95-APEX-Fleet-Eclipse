import { describe, expect, it } from 'vitest';
import { GpuTimer } from '@/ui/gpuTimer';
import { benchmarkJson, BenchmarkRun, formatBenchmark, summariseBenchmark, type FrameSample } from '@/ui/benchmark';

const frame = (): FrameSample => ({ frame: 7, sim: 1, update: 2, render: 3, overlay: 0, hud: 0, drawCalls: 12 });

/** A result read before availability fails the test, instead of stalling for a result. */
function context() {
  const state = {
    extension: true, bits: 64, lost: false, disjoint: false, open: false, submitted: 0,
    deleted: [] as number[], results: [] as number[],
  };
  const gl = {
    QUERY_RESULT_AVAILABLE: 4,
    QUERY_RESULT: 5,
    getExtension(name: string) {
      return state.extension && name === 'EXT_disjoint_timer_query_webgl2'
        ? { TIME_ELAPSED_EXT: 1, GPU_DISJOINT_EXT: 2, QUERY_COUNTER_BITS_EXT: 3 }
        : null;
    },
    getQuery: () => state.bits,
    isContextLost: () => state.lost,
    getParameter() {
      const value = state.disjoint;
      state.disjoint = false;
      return value;
    },
    createQuery: () => ({ id: state.submitted++ }),
    beginQuery() { if (state.open) throw Error('Overlapping queries'); state.open = true; },
    endQuery() { if (!state.open) throw Error('No active query'); state.open = false; },
    deleteQuery({ id }: { id: number }) { state.deleted.push(id); },
    getQueryParameter({ id }: { id: number }, key: number) {
      if (key === 4) return id in state.results;
      if (!(id in state.results)) throw Error('Blocking query read');
      return state.results[id];
    },
  } as unknown as WebGL2RenderingContext;
  return { gl, state };
}

describe('Eclipse WebGL render timing', () => {
  it('associates late results with their original frames and retires unresolved queries without waits', () => {
    const { gl, state } = context();
    const timer = new GpuTimer(gl, false);
    const trace = [frame(), frame(), frame()];
    for (let i = 0; i < 3; ++i) { timer.begin(i); timer.end(); }
    timer.poll(trace);
    expect(state.deleted).toEqual([]);
    state.results.push(2_550_000, 1_800_000);
    timer.poll(trace);
    expect(trace.map(s => s.gpuMs)).toEqual([2.55, 1.8, undefined]);
    expect(timer.finish()).toEqual({ status: 'supported', disjoint: 0, pending: 1 });
    expect(state.deleted).toEqual([0, 1, 2]);
  });

  it('invalidates all outstanding intervals on disjoint clocks and recovers', () => {
    const { gl, state } = context();
    const timer = new GpuTimer(gl, false);
    const trace = [frame(), frame(), frame()];
    timer.begin(0); timer.end();
    timer.begin(1); timer.end();
    state.results.push(200_000);
    state.disjoint = true;
    timer.poll(trace);
    expect(state.deleted).toEqual([0, 1]);
    timer.begin(2); timer.end();
    state.results[2] = 4_000_000;
    timer.poll(trace);
    expect(timer.finish()).toEqual({ status: 'supported', disjoint: 2, pending: 0 });
    expect(trace.map(s => s.gpuMs)).toEqual([undefined, undefined, 4]);
  });

  it('bounds outstanding work and cleans up on early exit or context loss', () => {
    const { gl, state } = context();
    const timer = new GpuTimer(gl, false);
    for (let i = 0; i < 100; ++i) { timer.begin(i); timer.end(); }
    expect(state.submitted).toBeLessThan(100);
    state.lost = true;
    timer.poll([]);
    expect(timer.finish().status).toBe('context lost');
    expect(state.deleted.length).toBe(state.submitted);
    state.lost = false;
    const next = new GpuTimer(gl, false);
    next.begin(0);
    next.dispose();
    expect(state.open).toBe(false);
    expect(state.deleted.length).toBe(state.submitted);
  });

  it('issues no queries on software, a missing extension or a zero-bit timer', () => {
    const { gl, state } = context();
    const software = new GpuTimer(gl, true);
    software.begin(0); software.end();
    expect(software.finish().status).toBe('software');
    state.extension = false;
    const absent = new GpuTimer(gl, false);
    absent.begin(0); absent.end();
    expect(absent.finish().status).toBe('unsupported');
    state.extension = true; state.bits = 0;
    const zero = new GpuTimer(gl, false);
    zero.begin(0); zero.end();
    expect(zero.finish().status).toBe('unsupported');
    expect(state.submitted).toBe(0);
  });

  it('exports build, exact simulation pace, measured resolution, timing coverage and the frame trace', () => {
    const run = new BenchmarkRun('large');
    run.frame(5000, frame(), { tick: 500, time: 25, finished: false });
    const timing = run.measuredTime(35250, { tick: 1000, time: 50, finished: false });
    expect(timing).toEqual({ seconds: 30.25, simulation: { ticks: 500, seconds: 25, pace: 25 / 30.25 } });
    const trace = [frame(), { ...frame(), gpuMs: 1.5 }, { ...frame(), gpuMs: 2 }, { ...frame(), gpuMs: 3 }];
    const report = summariseBenchmark(trace, {
      scene: 'Fleet action', ...timing, ships: 2208, simulationThread: 'worker', bloom: 'auto', quality: 'ultra',
      renderer: 'mock hardware', width: 3840, height: 2160, pixelRatio: 1, triangles: 10,
      scenario: { benchmark: 'large', seed: 42, rules: 'prime_apex', environment: 'deep_space' },
      build: { version: 'test', source: 'abc123', capturedUTC: '2026-12-20T00:00:00Z' },
      gpuCoverage: { status: 'supported', disjoint: 1, pending: 0 },
    });
    expect(report.gpuMs).toEqual({ samples: 3, median: 2, p95: 3, p99: 3, worst: 3 });
    expect(formatBenchmark(report)).toContain('3/4 frames');
    expect(formatBenchmark(report)).not.toContain('Strict Lore');
    expect(JSON.parse(benchmarkJson(report, trace))).toMatchObject({ report, trace });
    expect(summariseBenchmark(trace, { ...report, renderer: 'SwiftShader' }).gpuMs).toBeUndefined();
  });
});
