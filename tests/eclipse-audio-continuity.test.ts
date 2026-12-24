import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import { AudioEngine, audio as mixOut } from '@/audio/engine';
import { v3 } from '@/core/vec3';
import { KM } from '@/rendering/geometry';
import type { ShipState } from '@/simulation/types';
import { FilmRecorder } from '@/ui/director/recorder';

afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

function rig() {
  const camera = { position: v3(), matrixWorld: { elements: [1,0,0] } };
  const voices: { sustain: ReturnType<typeof vi.fn>; stop: ReturnType<typeof vi.fn> }[] = [];
  const start = vi.fn(() => {
    const voice = { sustain: vi.fn(), stop: vi.fn() };
    voices.push(voice);
    return voice;
  });
  const mix = new BattleAcoustics({ play: vi.fn(), startReaperStream: start as unknown as AudioEngine['startReaperStream'] },camera);
  const fire = (x: number) => {
    const ship = { id: 'ship-' + x, alive:true, pos:v3(x), weapons:[{
      def:{id:'reaper_capital_beam',beamDuration:2.8},beamRemaining:2.8,
    }] } as unknown as ShipState;
    mix.reaperStream(ship,0,false);
    return ship;
  };
  return { camera, mix, fire, start, voices };
}

describe('Eclipse audio continuity', () => {
  it.each([true,false])('passes the mix to a continuing stream at its real phase (same frame %s)', together => {
    const { mix, fire, start, voices } = rig();
    const first=fire(1);
    if (!together) mix.flush();
    const next=fire(-3);
    mix.flush();
    expect(start).toHaveBeenCalledTimes(1);
    first.weapons[0].beamRemaining=0;
    next.weapons[0].beamRemaining=1.25;
    mix.flush(.5);
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenLastCalledWith('capital',3,-.8,false,false);
    expect(voices[1].sustain).toHaveBeenLastCalledWith(2.5,2.8,.5);
    expect(voices[0].stop).toHaveBeenCalledOnce();
    mix.stopStreams();
    mix.flush();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('keeps the closer existing emitter when cutting between flanks without stacking attacks', () => {
    const { camera, mix, fire, start, voices } = rig();
    fire(1); fire(130);
    mix.flush();
    camera.position.x=131*KM;
    mix.flush();
    for (let i=0;i<60;i++) mix.flush();
    expect(start).toHaveBeenCalledTimes(2);
    expect(start).toHaveBeenLastCalledWith('capital',1,-.8,false,false);
    expect(voices[0].stop).toHaveBeenCalledWith(false);
    mix.stopStreams();
    mix.flush();
    expect(start).toHaveBeenCalledTimes(2);
  });

  it('does not let a completed short pulse interrupt an active distant contact', () => {
    const {mix,fire,start,voices}=rig();
    fire(140);
    mix.flush();
    fire(1).weapons[0].beamRemaining=0;
    mix.flush();
    expect(start).toHaveBeenCalledOnce();
    expect(voices[0].stop).not.toHaveBeenCalled();
    expect(voices[0].sustain).toHaveBeenCalledTimes(2);
  });

  it('never revives an escaped, dead or completed emitter', () => {
    const { mix, fire, start }=rig();
    const first=fire(1);
    const expired=fire(2); mix.flush();
    const gone=fire(3); mix.flush();
    const dead=fire(4); mix.flush();
    first.alive=false; expired.weapons[0].beamRemaining=0; gone.escaped=true; dead.alive=false;
    mix.flush();
    expect(start).toHaveBeenCalledTimes(1);
  });

  it('recovers during unattended visible playback, with bounded retries and no retry while hidden', async () => {
    vi.useFakeTimers();
    const audio=new AudioEngine();
    const ctx={state:'running', resume:vi.fn().mockRejectedValueOnce(Error('device')).mockResolvedValue(undefined)};
    const page={hidden:false}; vi.stubGlobal('document',page);
    Object.assign(audio,{ctx});
    const frame=()=>audio.setScene({seat:'none',thrust:0,alert:0},.007);
    frame(); expect(ctx.resume).not.toHaveBeenCalled();
    ctx.state='interrupted';
    for(let i=0;i<180;i++) frame();
    expect(ctx.resume).toHaveBeenCalledTimes(1);
    await vi.advanceTimersByTimeAsync(1500);
    page.hidden=true;
    frame(); expect(ctx.resume).toHaveBeenCalledTimes(1);
    page.hidden=false;
    frame(); expect(ctx.resume).toHaveBeenCalledTimes(2);
    await vi.advanceTimersByTimeAsync(1500);
    ctx.state='running'; frame();
    ctx.state='closed'; frame();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('keeps just one outstanding auto-resume request and allows a fresh user gesture', async () => {
    vi.useFakeTimers();
    const audio=new AudioEngine();
    const ctx={state:'suspended', resume:vi.fn(() => new Promise<void>(() => {}))};
    Object.assign(audio,{ctx});
    for (let i=0;i<4;i++) {
      audio.setScene({seat:'none',thrust:0,alert:0},.016);
      await vi.advanceTimersByTimeAsync(1250);
    }
    expect(ctx.resume).toHaveBeenCalledOnce();
    audio.init();
    expect(ctx.resume).toHaveBeenCalledTimes(2);
  });

  it('a temporary capture interruption attempts recovery and a permanently ended track saves the clip', () => {
    vi.useFakeTimers();
    const sound=new EventTarget(), video=new EventTarget();
    const stream={getVideoTracks:()=>[video], addTrack:vi.fn()};
    const canvas=Object.assign(new EventTarget(),{captureStream:()=>stream,width:1280,height:720});
    const release=vi.fn(), stop=vi.fn();
    vi.stubGlobal('window', globalThis);
    vi.stubGlobal('document',new EventTarget());
    vi.stubGlobal('MediaRecorder',class {
      state='recording'; start() {} stop=stop;
    });
    vi.spyOn(mixOut,'captureMix').mockReturnValue({stream:{getAudioTracks:()=>[sound]} as unknown as MediaStream, release});
    const resume=vi.spyOn(mixOut,'resumeIfInterrupted');
    const film=new FilmRecorder(canvas as unknown as HTMLCanvasElement,vi.fn());
    expect(film.start()).toBe(true);
    sound.dispatchEvent(new Event('mute'));
    expect(resume).toHaveBeenCalledOnce();
    expect(film.recording).toBe(true);
    sound.dispatchEvent(new Event('ended'));
    expect(stop).toHaveBeenCalledOnce();
    expect(film.recording).toBe(false);
    expect(release).not.toHaveBeenCalled();
  });
});
