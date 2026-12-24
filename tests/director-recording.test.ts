import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilmRecorder } from '@/ui/director/recorder';
import { audio } from '@/audio/engine';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function studio() {
  vi.useFakeTimers();
  const source = Object.assign(new EventTarget(), { stop: vi.fn() });
  const track = { kind: 'audio' }, addTrack = vi.fn(), release = vi.fn();
  const stream = { getVideoTracks: () => [source], addTrack };
  const canvas = Object.assign(new EventTarget(), {
    width: 3840, height: 2160, captureStream: vi.fn(() => stream),
  });
  const click = vi.fn(), link = { href: '', download: '', click };
  const page = Object.assign(new EventTarget(), { hidden: false, createElement: () => link });
  const notify = vi.fn();
  const create = vi.spyOn(URL, 'createObjectURL').mockReturnValue('blob:film');
  const revoke = vi.spyOn(URL, 'revokeObjectURL').mockImplementation(() => {});
  vi.spyOn(audio, 'captureMix').mockReturnValue({
    stream: { getAudioTracks: () => [track] } as unknown as MediaStream, release,
  });
  const attempts: MediaRecorderOptions[] = [];
  class Encoder {
    static isTypeSupported(type: string) { return type.includes('codecs='); }
    state = 'inactive';
    ondataavailable?: (e: { data: Blob }) => void;
    onstop?: () => void;
    constructor(_input: MediaStream, readonly options: MediaRecorderOptions) {
      attempts.push(options);
      if (options.mimeType?.startsWith('video/mp4')) throw Error('Unsupported hardware profile');
      current = this;
    }
    start() { this.state = 'recording'; }
    stop() { this.state = 'inactive'; }
    flush() {
      this.ondataavailable?.({ data: new Blob(['trailer'], { type: 'video/webm' }) });
      this.onstop?.();
    }
  }
  let current: Encoder;
  vi.stubGlobal('document', page);
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('MediaRecorder', Encoder);
  const film = new FilmRecorder(canvas as unknown as HTMLCanvasElement, notify);
  return { film, source, canvas, page, attempts, notify, create, revoke, link, release, addTrack, track, writer: () => current };
}

describe('local battle film', () => {
  it('degrades cleanly when recording APIs are unavailable', () => {
    const { film, canvas } = studio();
    vi.stubGlobal('MediaRecorder', undefined);
    expect(film.supported).toBe(false);
    expect(film.start()).toBe(false);
    expect(canvas.captureStream).not.toHaveBeenCalled();
    expect(audio.captureMix).not.toHaveBeenCalled();
  });

  it('uses the native canvas and game mix, then waits for the final chunk before downloading', async () => {
    const { film, canvas, source, attempts, create, revoke, link, release, addTrack, track, writer } = studio();
    expect(film.start()).toBe(true);
    expect(film.start()).toBe(false);
    expect(canvas.captureStream).toHaveBeenCalledExactlyOnceWith(60);
    expect(attempts.map(a => a.mimeType)).toEqual(['video/mp4;codecs=avc1,mp4a.40.2', 'video/webm;codecs=vp9,opus']);
    expect(addTrack).toHaveBeenCalledExactlyOnceWith(track);
    expect(film.recording).toBe(true);
    await vi.advanceTimersByTimeAsync(1250);
    expect(film.elapsed).toBeCloseTo(1.25);
    writer().ondataavailable?.({ data: new Blob(['frames'], { type: 'video/webm' }) });
    film.stop();
    film.stop();
    expect(film.recording).toBe(false);
    expect(link.click).not.toHaveBeenCalled();
    expect(release).not.toHaveBeenCalled();
    writer().flush();
    await vi.advanceTimersByTimeAsync(1);
    expect(release).toHaveBeenCalledOnce();
    expect(source.stop).toHaveBeenCalledOnce();
    expect(link.click).toHaveBeenCalledOnce();
    expect(link.download).toMatch(/^APEX-Fleet-.*\.webm$/);
    expect(await (create.mock.calls[0][0] as Blob).text()).toBe('framestrailer');
    await vi.advanceTimersByTimeAsync(30_000);
    expect(revoke).toHaveBeenCalledExactlyOnceWith('blob:film');
  });

  it.each(['hidden', 'loss', 'ended', 'timeout', 'size', 'dispose'])('saves on %s and releases the tap', async boundary => {
    const { film, canvas, page, writer, link, source, release } = studio();
    expect(film.start()).toBe(true);
    // Exercise preservation of a started take, distinct from a failed first frame.
    writer().ondataavailable?.({data:new Blob([new Uint8Array(8192)], {type:'video/webm'})});
    if (boundary === 'hidden') { page.hidden = true; page.dispatchEvent(new Event('visibilitychange')); }
    if (boundary === 'loss') canvas.dispatchEvent(new Event('webglcontextlost'));
    if (boundary === 'ended') source.dispatchEvent(new Event('ended'));
    if (boundary === 'timeout') await vi.advanceTimersByTimeAsync(300_000);
    if (boundary === 'size') {
      // Exercise the accounting without allocating half a gigabyte.
      const chunk = new Blob(['large'], { type: 'video/webm' });
      Object.defineProperty(chunk, 'size', { value: 512 * 1024 * 1024 });
      writer().ondataavailable?.({ data: chunk });
    }
    if (boundary === 'dispose') film.dispose();
    expect(film.recording).toBe(false);
    expect(writer().state).toBe('inactive');
    writer().flush();
    await vi.advanceTimersByTimeAsync(1);
    expect(link.click).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledOnce();
    if (boundary === 'dispose') expect(film.start()).toBe(false);
    else expect(film.start()).toBe(true);
  });
});
