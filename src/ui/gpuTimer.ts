/**
 * Duration of the WebGL scene submission, including postprocessing and any
 * cockpit pass. Excludes the HTML HUD, 2D overlay and browser presentation.
 * A timer result may arrive many frames later. Never wait for it or use a CPU
 * clock as a substitute. Only one instance owns the context during a benchmark.
 */
interface TimerExtension {
  readonly TIME_ELAPSED_EXT: number;
  readonly GPU_DISJOINT_EXT: number;
  readonly QUERY_COUNTER_BITS_EXT: number;
}

export interface GpuCoverage {
  status: 'supported' | 'unsupported' | 'software' | 'context lost';
  /** Outstanding intervals discarded when the GPU clock was discontinuous. */
  disjoint: number;
  /** Intervals still in flight when the measurement window closed. */
  pending: number;
}

const MAX_PENDING = 12;
type Interval = { query: WebGLQuery; frame: number };

export class GpuTimer {
  private readonly gl?: WebGL2RenderingContext;
  private readonly ext?: TimerExtension;
  private readonly coverage: GpuCoverage = { status: 'unsupported', disjoint: 0, pending: 0 };
  private readonly pending: Interval[] = [];
  private active?: Interval;

  constructor(context: WebGLRenderingContext | WebGL2RenderingContext, software: boolean) {
    if (software) {
      this.coverage.status = 'software';
      return;
    }
    if (!('createQuery' in context)) return;
    const ext: TimerExtension | null = context.getExtension('EXT_disjoint_timer_query_webgl2');
    if (!ext || !context.getQuery(ext.TIME_ELAPSED_EXT, ext.QUERY_COUNTER_BITS_EXT)) return;
    this.gl = context;
    this.ext = ext;
    this.coverage.status = 'supported';
    context.getParameter(ext.GPU_DISJOINT_EXT); // Clear any pre-benchmark discontinuity.
  }

  /** Read only completed queries, in submission order. Poll before the CPU timing laps. */
  poll(frames: { gpuMs?: number }[]): void {
    if (!this.gl || !this.ext || this.coverage.status !== 'supported') return;
    const gl = this.gl;
    if (gl.isContextLost()) {
      this.coverage.status = 'context lost';
      this.dispose();
      return;
    }
    if (!this.pending.length) return;
    let ready = 0;
    while (ready < this.pending.length && gl.getQueryParameter(this.pending[ready].query, gl.QUERY_RESULT_AVAILABLE)) ready++;
    // A disjoint flag invalidates outstanding intervals, including any that
    // were already marked ready. The flag is reset by this read.
    if (gl.getParameter(this.ext.GPU_DISJOINT_EXT)) {
      this.coverage.disjoint += this.pending.length;
      this.dispose();
      return;
    }
    for (let i = 0; i < ready; ++i) {
      const { frame, query } = this.pending[i];
      const ns: unknown = gl.getQueryParameter(query, gl.QUERY_RESULT);
      if (frames[frame] && typeof ns === 'number' && Number.isFinite(ns) && ns > 0)
        frames[frame].gpuMs = ns / 1e6;
      gl.deleteQuery(query);
    }
    if (ready) this.pending.splice(0, ready);
  }

  begin(frame: number): void {
    if (!this.gl || !this.ext || this.coverage.status !== 'supported' || this.pending.length >= MAX_PENDING) return;
    const query = this.gl.createQuery();
    if (!query) return;
    this.active = { query, frame };
    this.gl.beginQuery(this.ext.TIME_ELAPSED_EXT, query);
  }

  end(): void {
    if (!this.active || !this.gl || !this.ext) return;
    this.gl.endQuery(this.ext.TIME_ELAPSED_EXT);
    this.pending.push(this.active);
    this.active = undefined;
  }

  finish(): GpuCoverage {
    this.coverage.pending = this.pending.length;
    this.dispose();
    return { ...this.coverage };
  }

  dispose(): void {
    this.end();
    for (const { query } of this.pending) this.gl?.deleteQuery(query);
    this.pending.length = 0;
  }
}
