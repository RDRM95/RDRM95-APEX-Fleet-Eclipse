import { audio } from '@/audio/engine';
import { captureSurface, type CaptureSurface } from './captureSurface';

// The threshold applies to complete chunks. Always retain the encoder's
// closing data so the last second and container trailer survive the limit.
const MAX_BYTES = 512 * 1024 * 1024;
const MAX_MS = 5 * 60 * 1000;

interface Take {
  profile: number;
  label: string;
  maxRate: number;
  surface: CaptureSurface;
  stream: MediaStream;
  mix: ReturnType<typeof audio.captureMix>;
  writer: MediaRecorder;
  started: number;
  stopped?: number;
  reason?: string;
  failed?: boolean;
  finalising?: boolean;
  watchdog?: number;
  chunks: Blob[];
  bytes: number;
  timer?: number;
  events: AbortController;
}

/** Prefer editor-friendly H.264 + AAC when the browser offers that exact
 * pair. A generic MP4 request on some systems gives H.264 + Opus instead. */
function codecs(sound: boolean, profile = 0): string[] {
  const choices = [
    'video/mp4;codecs=avc1' + (sound ? ',mp4a.40.2' : ''),
    'video/webm;codecs=vp9' + (sound ? ',opus' : ''),
    'video/webm;codecs=vp8' + (sound ? ',opus' : ''),
    'video/webm', 'video/mp4',
  ];
  // Some Windows encoders reject the profile only when the first frame
  // arrives, despite passing isTypeSupported, construction and start().
  const order = profile === 0 ? [0, 1, 2, 3, 4] : profile === 1 ? [1, 2, 3, 0, 4] : [2, 1, 3, 0, 4];
  return typeof MediaRecorder.isTypeSupported === 'function'
    ? order.map(i => choices[i]).filter(type => MediaRecorder.isTypeSupported(type)) : [''];
}

/** Chromium writes a live, unknown-length WebM segment. Add the missing
 * duration only for that exact streaming layout with a 1 ms timestamp scale.
 * Already indexed or unfamiliar files pass through byte-for-byte. Read only
 * the header, never copy a multi-minute take into an ArrayBuffer. */
async function timedWebM(blob: Blob, ms: number): Promise<Blob> {
  const b = new Uint8Array(await blob.slice(0, 192).arrayBuffer());
  const match = (at: number, ...pattern: number[]) => pattern.every((n, i) => b[at + i] === n);
  if (!match(0, 0x1a, 0x45, 0xdf, 0xa3) || b[4] < 0x80) return blob;
  const segment = 5 + (b[4] & 0x7f);
  if (!match(segment, 0x18, 0x53, 0x80, 0x67, 1, 255, 255, 255, 255, 255, 255, 255)) return blob;
  const info = segment + 12;
  if (!match(info, 0x15, 0x49, 0xa9, 0x66) || b[info + 4] < 0x80) return blob;
  const size = b[info + 4] & 0x7f, end = info + 5 + size;
  if (size + 11 >= 127 || !match(end, 0x16, 0x54, 0xae, 0x6b) ||
      !match(info + 5, 0x2a, 0xd7, 0xb1, 0x83, 0x0f, 0x42, 0x40)) return blob;
  for (let i = info + 5; i < end; i++) if (match(i, 0x44, 0x89)) return blob;
  b[info + 4] += 11;
  const duration = new Uint8Array(11);
  duration.set([0x44, 0x89, 0x88]);
  new DataView(duration.buffer).setFloat64(3, ms);
  return new Blob([b.subarray(0, end), duration, blob.slice(end)], { type: blob.type });
}

/** Capture only the live render surface and game mix. There is no desktop
 * capture, microphone access, upload or CPU pixel readback. */
export class FilmRecorder {
  private take?: Take;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement, private readonly notify: (message: string) => void) {}

  get supported(): boolean {
    return typeof this.canvas.captureStream === 'function' && typeof MediaRecorder !== 'undefined' &&
      typeof URL.createObjectURL === 'function' && (codecs(true).length > 0 || codecs(false).length > 0);
  }

  get recording(): boolean { return !!this.take && this.take.stopped === undefined; }

  get elapsed(): number {
    return this.take ? ((this.take.stopped ?? performance.now()) - this.take.started) / 1000 : 0;
  }

  start(label = '', seconds = 0): boolean {
    if (this.disposed || this.recording) return false;
    if (this.take) { this.notify('Finishing the previous film'); return false; }
    if (!this.supported || !this.canvas.width || !this.canvas.height) {
      this.notify('Recording unavailable here. Try a current Chrome or Edge window.');
      return false;
    }
    const clean = label.normalize('NFKC').replace(/[^\p{L}\p{N}]+/gu, '-').slice(0, 60).replace(/^-+|-+$/g, '');
    // Keep automatic chapter exports below the memory limit at 1×. Leave
    // room for audio, slow frames and the variable-rate encoder's final GOP.
    const maxRate = seconds > 0 ? Math.floor(MAX_BYTES * 8 * .89 / (seconds + 2)) - 192000 : 60e6;
    return this.open(clean, 0, maxRate);
  }

  /** Called after the final composite in the renderer's animation frame. */
  present(): void {
    const take = this.take;
    if (!take?.surface.present || take.stopped !== undefined || take.failed) return;
    try { take.surface.present(); }
    catch { this.failure(take); }
  }

  private open(label: string, first: number, maxRate: number): boolean {
    for (let profile = first; profile <= 2; profile++) {
      const fps = profile === 0 ? 60 : 30;
      let surface: CaptureSurface | undefined, stream: MediaStream | undefined, mix: Take['mix'];
      try {
        surface = captureSurface(this.canvas, fps, profile === 2);
        const { width, height } = surface.canvas;
        stream = surface.canvas.captureStream(fps);
        const video = stream.getVideoTracks()[0];
        if (!video || video.readyState === 'ended') throw Error('No canvas track');
        try { mix = audio.captureMix(); } catch { /* Video is available without Web Audio. */ }
        const sound = mix?.stream.getAudioTracks()[0];
        if (sound) stream.addTrack(sound);
        const videoBitsPerSecond = Math.round(Math.max(5e6, Math.min(maxRate, 60e6, width * height * (profile ? 6 : 8))));
        for (const mimeType of codecs(!!sound, profile)) {
          let writer: MediaRecorder;
          try {
            writer = new MediaRecorder(stream, { mimeType, videoBitsPerSecond, audioBitsPerSecond: 192000 });
            writer.start(1000);
          } catch { continue; }
          const take: Take = this.take = {
            stream, mix, writer, label, maxRate, surface, profile, started: performance.now(),
            bytes: 0, chunks: [], events: new AbortController(),
          };
          writer.ondataavailable = ({ data }) => {
            if (this.take !== take || take.finalising || !data.size) return;
            take.chunks.push(data);
            take.bytes += data.size;
            if (take.bytes >= MAX_BYTES) this.end('Size limit');
          };
          writer.onerror = () => this.failure(take);
          writer.onstop = () => { void this.finish(take); };
          const options = { signal: take.events.signal };
          video.addEventListener('ended', () => this.end('Video ended'), options);
          // A muted capture track signals a browser interruption. Changing
          // the game's own mute switch adjusts gain and never ends a track.
          sound?.addEventListener?.('mute', () => audio.resumeIfInterrupted(), options);
          sound?.addEventListener?.('ended', () => this.end('Audio ended'), options);
          this.canvas.addEventListener('webglcontextlost', () => this.end('Renderer interrupted'), options);
          document.addEventListener('visibilitychange', () => {
            if (document.hidden) this.end('Tab hidden');
          }, options);
          take.timer = window.setTimeout(() => this.end('Time limit'), MAX_MS);
          const mixLabel = !sound ? 'No game audio available' : audio.settings.muted || !audio.settings.master ? 'Game muted' : 'Game audio';
          this.notify((profile ? 'Recording restarted' : 'Recording') + ' · ' + width + '×' + height + ' / ' + fps + ' · ' + mixLabel);
          return true;
        }
      } catch { /* Try the next capture profile. */ }
      mix?.release();
      stream?.getVideoTracks().forEach(track => track.stop());
      surface?.release?.();
    }
    this.notify('Encoder unavailable. No film saved. Try a smaller game window or another browser.');
    return false;
  }

  private failure(take: Take): void {
    if (this.take !== take || take.failed || take.finalising) return;
    take.failed = true;
    // A normal asynchronous failure queues final data and then stop. A
    // broken encoder may omit stop, so do not leave the button stuck on REC.
    take.watchdog = window.setTimeout(() => { void this.finish(take); }, 750);
    if (take.writer.state !== 'inactive') {
      try { take.writer.stop(); } catch { /* Already shutting down. */ }
    }
  }

  stop(): void { this.end(); }

  dispose(): void {
    this.disposed = true;
    this.end();
  }

  private end(reason?: string): void {
    const take = this.take;
    if (!take || take.stopped !== undefined) return;
    take.stopped = performance.now();
    take.reason = reason;
    // Even an encoder stopped by the browser will still dispatch its final
    // dataavailable followed by stop. Do not close tracks before that event.
    if (take.writer.state !== 'inactive') {
      try { take.writer.stop(); } catch { this.failure(take); }
    }
  }

  private async finish(take: Take): Promise<void> {
    if (this.take !== take || take.finalising) return;
    take.finalising = true;
    const duration = (take.stopped ?? performance.now()) - take.started;
    const unexpected = take.stopped === undefined;
    window.clearTimeout(take.timer);
    window.clearTimeout(take.watchdog);
    take.events.abort();
    take.mix?.release();
    take.stream.getVideoTracks().forEach(track => track.stop());
    take.surface.release?.();
    // Do not publish a header-only file when the browser rejects its first
    // frame. Retry only an unsolicited stop, never a user's short take.
    const trackEnded = take.reason === 'Video ended' || take.reason === 'Audio ended';
    const interrupted = trackEnded || take.reason === 'Tab hidden' || take.reason === 'Renderer interrupted';
    const falseStart = (unexpected || take.failed) && (duration < 2500 || take.bytes < 4096);
    if (falseStart || (interrupted && take.bytes < 4096 && duration < 2500)) {
      take.chunks.length = 0;
      this.take = undefined;
      if ((unexpected || trackEnded) && !this.disposed && !document.hidden) this.open(take.label, take.profile + 1, take.maxRate);
      else if (!this.disposed) this.notify('Encoder interrupted before the film started. No film saved.');
      return;
    }
    if (unexpected) {
      take.stopped = performance.now();
      take.failed = true;
      take.reason = 'Encoder interrupted';
    }
    try {
      // Chromium may emit the first byte of an EBML header in a
      // separate chunk. Keep it with a real trailer, never by itself.
      if (take.bytes < 4) throw Error('Missing media header');
      const type = take.chunks.find(chunk => chunk.type)?.type || take.writer.mimeType || 'video/webm';
      const mp4 = type.startsWith('video/mp4');
      const raw = new Blob(take.chunks, { type });
      take.chunks.length = 0;
      const film = mp4 ? raw : await timedWebM(raw, duration).catch(() => raw);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
      link.download = 'APEX-Fleet-' + (take.label ? take.label + '-' : '') + stamp + (mp4 ? '.mp4' : '.webm');
      const url = URL.createObjectURL(film);
      // Let the browser take ownership of the download before revocation.
      window.setTimeout(() => URL.revokeObjectURL(url), 30_000);
      link.href = url;
      link.click();
      const prefix = take.reason ? take.reason + ' · ' : '';
      if (!this.disposed) this.notify(prefix + (take.failed ? 'Partial film' : 'Film') + ' downloading · ' + (mp4 ? 'MP4' : 'WebM'));
    } catch {
      if (!this.disposed) this.notify('No film saved. Try a longer take or smaller game window.');
    } finally {
      this.take = undefined;
    }
  }
}
