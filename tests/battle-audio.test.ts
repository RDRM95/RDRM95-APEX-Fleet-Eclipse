import { describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import type { AudioEngine } from '@/audio/engine';
import { v3 } from '@/core/vec3';

function rig() {
  const camera = { position: v3(), matrixWorld: { elements: [1, 0, 0] } };
  const play = vi.fn<AudioEngine['play']>();
  return { mix: new BattleAcoustics({ play }, camera), camera, play };
}
function wing(x = -0.2, vx = 1.5, z = 0.04) {
  return { id: 'wing', role: 'fighter' as const, alive: true, escaped: false, pos: v3(x, 0, z), vel: v3(vx, 0, 0) };
}

describe('battle sound perspective', () => {
  it('groups a volley into one voice per surface and selects nearby impacts over distant ones', () => {
    const { mix, play } = rig();
    for (let i = 0; i < 5000; i++) mix.impact(v3(35, 0, 0), 9000, 9000, false);
    mix.impact(v3(-2, 0, 0), 200, 150, false);
    mix.flush();
    mix.flush();
    expect(play.mock.calls).toEqual([
      ['impact_hull', 2, 0.5, -0.8],
      ['impact_barrier', 2, 0.5, -0.8],
    ]);
  });

  it('locates real beam contacts in scene units, independently from barrier loss', () => {
    const { mix, camera, play } = rig();
    camera.position = v3(100, 0, 0);
    mix.impact(v3(110, 0, 0), 800, 0, false, true);
    mix.overload(v3(8, 0, 0), 0.8, false);
    mix.flush();
    expect(play.mock.calls).toEqual([
      ['barrier_down', 2, 0.8, -0.8],
      ['impact_barrier', 1, 1, 0.8],
    ]);
  });

  it('prioritises structure-borne responses at the occupied seat without a second exterior cue', () => {
    const { mix, play } = rig();
    mix.impact(v3(), 900, 650, false);
    mix.overload(v3(), 1, false);
    mix.impact(v3(), 8, 6, true);
    mix.overload(v3(), 0.5, true);
    mix.flush();
    expect(play.mock.calls).toEqual([
      ['deck_collapse', 0, 0.5, 0],
      ['deck_strike', 0, 0.1, 0],
      ['deck_field', 0, 0.1, 0],
    ]);
  });

  it('sweeps from the incoming side of the closest fighter and limits a group to one pass', () => {
    const { mix, play } = rig();
    const ships = [wing(-0.2, 1.5, 0.6), wing(0.2, -1.5, 0.02)];
    for (let i = 0; i < 22; i++) mix.flyby(ships, i * 0.05);
    expect(play).toHaveBeenCalledTimes(1);
    const [kind, , gain, from, to] = play.mock.calls[0];
    expect(kind).toBe('fighter_pass');
    expect(gain).toBeGreaterThan(0.9);
    expect(from).toBeGreaterThan(0.7);
    expect(to).toBeLessThan(-0.7);
  });

  it('ignores a matching wingman, stationary or retreating fighter, camera cut and distant traffic', () => {
    const { mix, camera, play } = rig();
    const ships = [wing(0.1), wing(-0.3, 0.1), wing(-0.2, 1.5, 1.2), { ...wing(), alive: false }, { ...wing(), escaped: true }];
    mix.flyby(ships, 0);
    mix.flyby(ships, 0.1);
    mix.flyby([wing()], 0.2, 'wing');
    camera.position.x = 1.5;
    mix.flyby([wing()], 0.3);
    camera.position.x = 100;
    mix.flyby([wing(9.8)], 0.4);
    expect(play).not.toHaveBeenCalled();
  });
});

describe('molten stream sound', () => {
  function fixture() {
    const sustain = vi.fn(), stop = vi.fn();
    const startReaperStream = vi.fn(() => ({ sustain, stop })) as unknown as AudioEngine['startReaperStream'];
    const mix = new BattleAcoustics({ play: vi.fn(), startReaperStream },
      { position: v3(), matrixWorld: { elements: [1, 0, 0] } });
    const emitter = (id: string, x: number) => ({
      alive: true, escaped: false, pos: v3(x, 0, 0),
      weapons: [{ def: { id }, beamRemaining: 0 }],
    }) as unknown as Parameters<typeof mix.reaperStream>[0];
    return { startReaperStream, mix, sustain, stop, emitter };
  }

  it('follows the mount after the firing event and cuts the wash when it stops emitting', () => {
    const { mix, emitter, startReaperStream, sustain, stop } = fixture();
    const s = emitter('reaper_capital_beam', -2);
    mix.reaperStream(s, 0, false);
    s.weapons[0].beamRemaining = 1.6;
    mix.flush(2);
    expect(startReaperStream).toHaveBeenCalledWith('capital', 2, -.8, false, true);
    expect(sustain).toHaveBeenLastCalledWith(.8);
    s.weapons[0].beamRemaining = 0;
    mix.flush();
    mix.flush();
    expect(stop).toHaveBeenCalledTimes(1);
    expect(startReaperStream).toHaveBeenCalledTimes(1);
  });

  it('bounds a simultaneous fleet to the closest two size classes and does not retrigger the attack on resume', () => {
    const { mix, emitter, startReaperStream, stop } = fixture();
    for (let i = 1000; i > 0; i--) {
      const s = emitter(i % 2 ? 'reaper_destroyer_beam' : 'reaper_capital_beam', i);
      s.weapons[0].beamRemaining = 1.2;
      mix.reaperStream(s, 0, false);
    }
    mix.flush();
    expect(startReaperStream).toHaveBeenCalledTimes(2);
    expect(startReaperStream).toHaveBeenCalledWith('destroyer', 1, .8, false, true);
    expect(startReaperStream).toHaveBeenCalledWith('capital', 2, .8, false, true);
    mix.flush(0);
    expect(stop).toHaveBeenCalledTimes(2);
    mix.flush(1);
    expect(startReaperStream).toHaveBeenCalledWith('destroyer', 1, .8, false, false);
    mix.stopStreams();
    expect(stop).toHaveBeenCalledTimes(4);
  });

  it('prioritises the occupied emitter and stops even when a killed ship retains a mount timer', () => {
    const { mix, emitter, startReaperStream, stop } = fixture();
    const s = emitter('ascendant_main_beam', -5);
    s.weapons[0].beamRemaining = 2;
    mix.reaperStream(emitter('reaper_capital_beam', 1), 0, false);
    mix.reaperStream(s, 0, true);
    mix.flush();
    expect(startReaperStream).toHaveBeenCalledWith('ascendant', 5, -.8, true, true);
    s.alive = false;
    mix.flush();
    expect(stop).toHaveBeenCalledTimes(1);
  });
});

describe('field rupture and internal impacts', () => {
  type Hit = Parameters<BattleAcoustics['projectile']>[0];
  const hit: Hit = {
    type: 'projectile_impact', t: 0, pos: v3(2, 0, 0), shipId: 'a', targetId: 'b',
    damageType: 'kinetic', damage: 2000, barrierDamage: 2000, hullDamage: 0, barriersAfter: 20,
  };

  it('never sounds a reserved HADES charge that failed to enter', () => {
    const { mix, play } = rig();
    mix.projectile({ ...hit, payloadDamage: 5000 }, false);
    mix.flush();
    expect(play.mock.calls).toEqual([['impact_barrier', 2, 1, 0.8]]);
  });

  it('replaces a generic impact with a single rupture and a confirmed entry at the contact', () => {
    const { mix, play } = rig();
    const split = { ...hit, barriersCollapsed: true, barriersAfter: 0, hullDamage: 3200, internalDamage: 3000 };
    mix.projectile({ ...hit, barrierDamage: 0, hullDamage: 900 }, false);
    for (let i = 0; i < 1000; i++) mix.projectile(split, false);
    mix.flush();
    mix.projectile({ ...hit, barrierDamage: 0, hullDamage: 4000, barriersAfter: 0 }, false);
    mix.flush();
    mix.projectile({ ...hit, barrierDamage: 0, hullDamage: 600, barriersAfter: 0 }, false);
    mix.flush();
    expect(play.mock.calls).toEqual([
      ['field_rupture', 2, 1, 0.8],
      ['hades_entry', 2, 1, 0.8],
      ['hull_rupture', 2, 1, 0.8],
      ['impact_hull', 2, 1, 0.8],
    ]);
  });

  it('sounds a light collapse without inventing any hull contact', () => {
    const { mix, play } = rig();
    mix.projectile({ ...hit, damage: 72, barrierDamage: 72, barriersCollapsed: true, barriersAfter: 0 }, false);
    mix.flush();
    expect(play.mock.calls).toEqual([['barrier_down', 2, 0.2, 0.8]]);
  });

  it('keeps an occupied hull audible and avoids doubling the dedicated Klendagon strike', () => {
    const { mix, play } = rig();
    const direct = { ...hit, weaponId: 'klendagon_rift', barrierDamage: 0, hullDamage: 20000, barriersAfter: 0 };
    mix.projectile(direct, false);
    mix.flush();
    expect(play).not.toHaveBeenCalled();
    mix.projectile({ ...direct, barrierDamage: 18, barriersCollapsed: true }, true);
    mix.flush();
    mix.overload(v3(-1, 0, 0), 1, false, 2400);
    mix.flush();
    expect(play.mock.calls.map(([kind]) => kind)).toEqual(['deck_collapse', 'deck_strike', 'field_rupture']);
  });
});
