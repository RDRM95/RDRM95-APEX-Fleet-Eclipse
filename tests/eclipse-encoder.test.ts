import { afterEach, describe, expect, it, vi } from 'vitest';
import { FilmRecorder } from '@/ui/director/recorder';
import { captureSize } from '@/ui/director/captureSurface';
import { audio } from '@/audio/engine';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function device(w = 5758, h = 3241) {
  vi.useFakeTimers();
  const tracks: (EventTarget & { stop: ReturnType<typeof vi.fn> })[] = [];
  const captures: number[][] = [];
  const encoders: Encoder[] = [];
  const release = vi.fn(), notify = vi.fn(), drawImage = vi.fn(), fillRect = vi.fn();
  const click = vi.fn(), link = { href:'', download:'', click };
  const context = { drawImage, fillRect };
  function surface(width: number, height: number) {
    return Object.assign(new EventTarget(), {
      width, height, getContext: () => context,
      captureStream(this:{width:number;height:number}, fps:number) {
        captures.push([this.width,this.height,fps]);
        const video = Object.assign(new EventTarget(), {stop:vi.fn()});
        tracks.push(video);
        return { getVideoTracks: () => [video], addTrack:vi.fn() };
      },
    });
  }
  class Encoder {
    static isTypeSupported() {return true;}
    state = 'inactive';
    ondataavailable?: (e:{data:Blob}) => void;
    onstop?: () => void;
    onerror?: () => void;
    constructor(_stream:MediaStream,readonly options:MediaRecorderOptions) {encoders.push(this);}
    start() {this.state='recording';}
    stop() {this.state='inactive';}
    flush(size=12) {
      this.state='inactive';
      this.ondataavailable?.({data:new Blob([new Uint8Array(size)],{type:this.options.mimeType})});
      this.onstop?.();
    }
  }
  const page = Object.assign(new EventTarget(), {hidden:false, createElement:(kind:string)=>kind==='canvas'?surface(0,0):link});
  vi.stubGlobal('window', globalThis);
  vi.stubGlobal('document', page);
  vi.stubGlobal('MediaRecorder', Encoder);
  const create = vi.spyOn(URL,'createObjectURL').mockReturnValue('blob:test');
  vi.spyOn(audio,'captureMix').mockImplementation(()=>({
    stream:{getAudioTracks:()=>[new EventTarget()]} as unknown as MediaStream,release,
  }));
  const canvas = surface(w,h);
  const recorder = new FilmRecorder(canvas as unknown as HTMLCanvasElement, notify);
  return {recorder,canvas,tracks,captures,encoders,release,notify,drawImage,fillRect,click,create,link};
}

describe('film encoder compatibility',()=>{
  it.each([
    [5758,3241,3840,2160], [1921,1081,1920,1080], [3241,5758,2160,3840],
    [5120,1440,3840,1080], [1920,1080,1920,1080], [3840,2160,3840,2160],
  ])('fits %i by %i into even dimensions',(w,h,width,height)=>{
    expect(captureSize(w,h)).toEqual({width,height});
  });

  it('budgets long chapters for the 512 MiB limit, including audio',()=>{
    const {recorder,encoders}=device();
    recorder.start('second-earth',148);
    const video = encoders[0].options.videoBitsPerSecond!;
    expect(video).toBeGreaterThan(24e6);
    expect((video + 192000)*148/8).toBeLessThan(512*1024*1024*.9);
    recorder.stop();
    encoders[0].flush();
  });

  it('records native even 4K without staging a single extra frame',()=>{
    const {recorder,canvas,captures,drawImage}=device(3840,2160);
    recorder.start();
    recorder.present();
    expect(captures).toEqual([[3840,2160,60]]);
    expect(canvas.width).toBe(3840);
    expect(drawImage).not.toHaveBeenCalled();
  });

  it('copies only presented frames, preserves the game resolution and letterboxes after a resize',()=>{
    const {recorder,canvas,captures,drawImage,fillRect}=device();
    recorder.start();
    expect(captures).toEqual([[3840,2160,60]]);
    expect(drawImage).not.toHaveBeenCalled();
    recorder.present();
    recorder.present();
    expect(drawImage).toHaveBeenCalledOnce();
    expect([canvas.width,canvas.height]).toEqual([5758,3241]);
    canvas.width=canvas.height=1600;
    vi.advanceTimersByTime(17);
    recorder.present();
    expect(drawImage).toHaveBeenLastCalledWith(canvas,840,0,2160,2160);
    expect(fillRect).toHaveBeenCalledTimes(2);
    recorder.stop();
    vi.advanceTimersByTime(17);
    recorder.present();
    expect(drawImage).toHaveBeenCalledTimes(2);
  });

  it('does not download a header when a track ends immediately or the tab is hidden',()=>{
    const {recorder,encoders,tracks,click,release}=device();
    recorder.start();
    tracks[0].dispatchEvent(new Event('ended'));
    encoders[0].flush(876);
    expect(recorder.recording).toBe(true);
    expect(encoders.length).toBe(2);
    Object.assign(document,{hidden:true});
    document.dispatchEvent(new Event('visibilitychange'));
    encoders[1].flush(876);
    expect(recorder.recording).toBe(false);
    expect(release).toHaveBeenCalledTimes(2);
    expect(click).not.toHaveBeenCalled();
  });

  it('retries an asynchronous encoder error and silent early stop without downloading a false start',async()=>{
    const {recorder,encoders,release,captures,tracks,click,link,create}=device();
    expect(recorder.start('Act 01 / Sol : Red line')).toBe(true);
    expect(encoders[0].options.mimeType).toContain('avc1');
    encoders[0].state='inactive';
    encoders[0].onerror?.();
    encoders[0].flush();
    expect(encoders[1].options.mimeType).toContain('vp9');
    encoders[1].flush();
    expect(encoders[2].options.mimeType).toContain('vp8');
    expect(captures).toEqual([[3840,2160,60],[3840,2160,30],[1920,1080,30]]);
    expect(release).toHaveBeenCalledTimes(2);
    expect(click).not.toHaveBeenCalled();
    expect(recorder.recording).toBe(true);
    // Duplicate events from failed attempts cannot interact with retries.
    encoders[0].onerror?.();
    encoders[0].flush(4096);
    await vi.advanceTimersByTimeAsync(400);
    recorder.present();
    recorder.stop();
    encoders[2].flush(41);
    await vi.advanceTimersByTimeAsync(1);
    expect(link.download).toMatch(/^APEX-Fleet-Act-01-Sol-Red-line-.*\.webm$/);
    expect((create.mock.calls[0][0] as Blob).size).toBe(41);
    expect(click).toHaveBeenCalledOnce();
    expect(release).toHaveBeenCalledTimes(3);
    for (const track of tracks) expect(track.stop).toHaveBeenCalledOnce();
  });

  it('bounds retries when a browser never sends stop, and reports a failed take',async()=>{
    const {recorder,encoders,release,click,notify}=device();
    recorder.start();
    for (let i=0;i<3;i++) {
      encoders[i].onerror?.();
      await vi.advanceTimersByTimeAsync(800);
    }
    expect(encoders).toHaveLength(3);
    expect(release).toHaveBeenCalledTimes(3);
    expect(recorder.recording).toBe(false);
    expect(click).not.toHaveBeenCalled();
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('No film saved'));
  });

  it('never restarts when the director stopped manually during failure',()=>{
    const {recorder,encoders,click}=device();
    recorder.start();
    encoders[0].onerror?.();
    recorder.stop();
    encoders[0].flush();
    expect(encoders).toHaveLength(1);
    expect(recorder.recording).toBe(false);
    expect(click).not.toHaveBeenCalled();
  });

  it('rejects a lone header fragment, retaining it when the rest of the film arrives',async()=>{
    const {recorder,encoders,click,create}=device();
    recorder.start();
    recorder.stop();
    encoders[0].flush(1);
    expect(click).not.toHaveBeenCalled();
    recorder.start();
    encoders[1].ondataavailable?.({data:new Blob([new Uint8Array([0x1a])])});
    recorder.stop();
    encoders[1].flush(10240);
    expect(click).toHaveBeenCalledOnce();
    expect((create.mock.calls[0][0] as Blob).size).toBe(10241);
  });

  it('preserves usable data on a later encoder interruption',async()=>{
    const {recorder,encoders,click,notify}=device();
    recorder.start();
    await vi.advanceTimersByTimeAsync(5200);
    encoders[0].onerror?.();
    encoders[0].flush(10000);
    expect(click).toHaveBeenCalledOnce();
    expect(encoders).toHaveLength(1);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining('Partial film'));
  });
});
