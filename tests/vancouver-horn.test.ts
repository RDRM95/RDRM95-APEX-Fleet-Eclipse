import { describe, expect, it, vi } from 'vitest';
import { AudioEngine } from '@/audio/engine';
import type { HarbourAir } from '@/audio/surface';
import { VancouverHorn } from '@/audio/vancouverHorn';

function harness() {
  const camera = { position: { x: 0, y: 0, z: 0 }, matrixWorld: { elements: [1, 0, 0] } };
  const walker = { fleetId: 'van-ground', role: 'reaper_capital' as const, alive: true, escaped: false, pos: { x: 1, y: 0, z: 0 } };
  const sky = { ...walker, fleetId: 'van-sky', pos: { x: -2, y: 0, z: 0 } };
  const small = { ...walker, role: 'reaper_destroyer' as const };
  const ships = [{ ...walker, fleetId: 'orbital' }, small, sky, walker];
  const load = vi.fn(async () => ({} as AudioBuffer));
  const horn = new VancouverHorn(camera, { ships }, load);
  const param = () => ({ value: 0, setTargetAtTime: vi.fn() });
  const connect = vi.fn((to: AudioNode) => to), disconnect = vi.fn();
  const node = () => ({ connect, disconnect, gain: param(), frequency: param(), Q: param() });
  const air = { dry: node(), reflect: vi.fn(), disturb: vi.fn() } as unknown as HarbourAir;
  const pan = param();
  const ctx = {
    currentTime: 0, state: 'running', createGain: node, createBiquadFilter: node,
    createStereoPanner: () => ({ ...node(), pan }),
    createBufferSource: vi.fn(() => ({
      ...node(), context: ctx, playbackRate: param(), start: vi.fn(), stop: vi.fn(), onended: () => {},
    })),
  };
  const tick = (sim: number, now = sim) => {
    ctx.currentTime = now;
    horn.update(sim, ctx as unknown as AudioContext, air);
  };
  return { tick, ctx, load, air, connect, disconnect, camera, horn, walker, sky, small, pan };
}

describe('Vancouver horn', () => {
  it('waits for unlock, follows the walker through a camera cut and releases both paths', async () => {
    const { tick, ctx, load, air, connect, disconnect, camera, pan, walker } = harness();
    ctx.state = 'suspended';
    tick(0);
    expect(load).not.toHaveBeenCalled();
    ctx.state = 'running';
    tick(.1);
    await Promise.resolve();
    tick(.29);
    expect(ctx.createBufferSource).not.toHaveBeenCalled();
    tick(.3);
    const source = ctx.createBufferSource.mock.results[0].value;
    expect(source.start).toHaveBeenCalledOnce();
    expect(connect).toHaveBeenCalledWith(air.dry);
    expect(air.reflect).toHaveBeenCalledOnce();
    expect(pan.setTargetAtTime).toHaveBeenCalledWith(.8, .3, .05);
    camera.position.x = 30;
    tick(.31);
    expect(pan.setTargetAtTime).toHaveBeenCalledOnce();
    tick(.4);
    expect(pan.setTargetAtTime).toHaveBeenLastCalledWith(-.8, .4, .05);
    walker.alive = false;
    tick(.5);
    expect(source.stop).toHaveBeenCalledOnce();
    source.onended();
    expect(disconnect).toHaveBeenCalledTimes(5);
    expect(ctx.createBufferSource).toHaveBeenCalledOnce();
    expect(load).toHaveBeenCalledOnce();
  });

  it('prefers a descending capital to a destroyer and excludes dead, escaped and orbital callers', async () => {
    const { ctx, tick, walker, sky, small, pan } = harness();
    walker.escaped = true;
    tick(0);
    await Promise.resolve();
    tick(.4);
    expect(pan.setTargetAtTime).toHaveBeenCalledWith(-.8, .4, .05);
    sky.alive = false;
    for (let i = 1; i <= 30; i++) tick(i);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(2);
    expect(ctx.createBufferSource.mock.results[1].value.playbackRate.value).toBeGreaterThan(1);
    small.alive = false;
    for (let i = 31; i <= 90; i++) tick(i);
    expect(ctx.createBufferSource).toHaveBeenCalledTimes(2);
  });

  it('does not start asynchronously, catch up after seeking or stack calls at high speed', async () => {
    const { tick, horn, ctx } = harness();
    tick(.3);
    horn.stop();
    await Promise.resolve();
    expect(ctx.createBufferSource).not.toHaveBeenCalled();
    tick(.4);
    horn.stop();
    tick(.4, 2);
    for (let i = 1; i <= 35; i++) tick(i, 2 + i / 4);
    tick(72, 17);
    tick(.3, 18);
    expect(ctx.createBufferSource).toHaveBeenCalledOnce();
    expect(ctx.createBufferSource.mock.results[0].value.stop).toHaveBeenCalledOnce();
  });

  it('closes the city bus on mute, zero gains, vacuum or leaving the battle', () => {
    const { ctx, horn } = harness();
    const engine = new AudioEngine();
    Object.assign(engine, { ctx, exterior: { dry: {}, wet: {} }, noiseBuffer: {} });
    const update = vi.spyOn(horn, 'update').mockImplementation(() => {});
    const stop = vi.spyOn(horn, 'stop');
    for (const settings of [{ muted: true }, { master: 0 }, { sfx: 0 }, { vacuum: true }, {}]) {
      Object.assign(engine.settings, { muted: false, master: 1, sfx: 1, vacuum: false });
      expect(engine.setHarbour(0, 0, horn)).toBe(true);
      Object.assign(engine.settings, settings);
      expect(engine.setHarbour(Object.keys(settings).length ? .5 : undefined, 0, horn)).toBe(false);
    }
    expect(update).toHaveBeenCalledTimes(5);
    expect(stop).toHaveBeenCalledTimes(5);
  });
});
