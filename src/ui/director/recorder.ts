import { audio } from '@/audio/engine';

// The threshold applies to complete chunks. Always retain the encoder's
// closing data so the last second and container trailer survive the limit.
const MAX_BYTES = 512 * 1024 * 1024;
const MAX_MS = 5 * 60 * 1000;

interface Take {
  stream: MediaStream;
  mix: ReturnType<typeof audio.captureMix>;
  writer: MediaRecorder;
  started: number;
  stopped?: number;
  reason?: string;
  failed?: boolean;
  chunks: Blob[];
  bytes: number;
  timer?: number;
  events: AbortController;
}

/** Prefer editor-friendly H.264 + AAC when the browser offers that exact
 * pair. A generic MP4 request on some systems gives H.264 + Opus instead. */
function codecs(sound: boolean): string[] {
  const choices = [
    'video/mp4;codecs=avc1' + (sound ? ',mp4a.40.2' : ''),
    'video/webm;codecs=vp9' + (sound ? ',opus' : ''),
    'video/webm;codecs=vp8' + (sound ? ',opus' : ''),
    'video/webm', 'video/mp4',
  ];
  return typeof MediaRecorder.isTypeSupported === 'function'
    ? choices.filter(type => MediaRecorder.isTypeSupported(type)) : [''];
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
 * capture, microphone access, upload or second per-frame canvas copy. */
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

  start(): boolean {
    if (this.disposed || this.recording) return false;
    if (this.take) { this.notify('Finishing the previous film'); return false; }
    if (!this.supported || !this.canvas.width || !this.canvas.height) {
      this.notify('Recording unavailable here. Try a current Chrome or Edge window.');
      return false;
    }
    let stream: MediaStream | undefined, mix: Take['mix'];
    try {
      stream = this.canvas.captureStream(60);
      if (!stream.getVideoTracks().length) throw Error('No canvas track');
      try { mix = audio.captureMix(); } catch { /* Video can still be captured without Web Audio. */ }
      const sound = mix?.stream.getAudioTracks()[0];
      if (sound) stream.addTrack(sound);
      // About 16 Mbps at 1080p. Preserve native 4K without reading pixels back.
      const videoBitsPerSecond = Math.round(Math.max(5e6, Math.min(60e6, this.canvas.width * this.canvas.height * 8)));
      for (const mimeType of codecs(!!sound)) {
        let writer: MediaRecorder;
        try {
          writer = new MediaRecorder(stream, { mimeType, videoBitsPerSecond, audioBitsPerSecond: 192000 });
          writer.start(1000);
        } catch { continue; } // The hardware encoder can reject this resolution.
        const take: Take = this.take = {
          stream, mix, writer, started: performance.now(), bytes: 0, chunks: [], events: new AbortController(),
        };
        writer.ondataavailable = ({ data }) => {
          if (!data.size) return;
          take.chunks.push(data);
          take.bytes += data.size;
          if (take.bytes >= MAX_BYTES) this.end('Size limit');
        };
        writer.onerror = () => { take.failed = true; this.end('Encoder interrupted'); };
        writer.onstop = () => { void this.finish(take); };
        const options = { signal: take.events.signal };
        stream.getVideoTracks()[0].addEventListener('ended', () => this.end('Video ended'), options);
        this.canvas.addEventListener('webglcontextlost', () => this.end('Renderer interrupted'), options);
        document.addEventListener('visibilitychange', () => {
          if (document.hidden) this.end('Tab hidden');
        }, options);
        take.timer = window.setTimeout(() => this.end('Time limit'), MAX_MS);
        const mixLabel = !sound ? 'No game audio available' : audio.settings.muted || !audio.settings.master ? 'Game muted' : 'Game audio';
        this.notify('Recording · ' + mixLabel);
        return true;
      }
    } catch { /* A tainted or unavailable canvas cannot supply a track. */ }
    mix?.release();
    stream?.getVideoTracks().forEach(track => track.stop());
    this.notify('Recording failed to start. Try a smaller game window.');
    return false;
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
    if (take.writer.state !== 'inactive') take.writer.stop();
  }

  private async finish(take: Take): Promise<void> {
    const duration = (take.stopped ?? performance.now()) - take.started;
    window.clearTimeout(take.timer);
    take.events.abort();
    take.mix?.release();
    take.stream.getVideoTracks().forEach(track => track.stop());
    try {
      if (!take.bytes) throw Error('Empty recording');
      const type = take.chunks[0].type || take.writer.mimeType;
      const mp4 = type.startsWith('video/mp4');
      const raw = new Blob(take.chunks, { type });
      take.chunks.length = 0;
      const film = mp4 ? raw : await timedWebM(raw, duration).catch(() => raw);
      const link = document.createElement('a');
      const stamp = new Date().toISOString().slice(0, 19).replace(/[T:]/g, '-');
      link.download = 'APEX-Fleet-' + stamp + (mp4 ? '.mp4' : '.webm');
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
