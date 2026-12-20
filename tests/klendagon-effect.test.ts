import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { audio } from '@/audio/engine';
import { KlendagonEffect } from '@/rendering/klendagonEffect';
import type { BattleLike } from '@/simulation/battleLike';

function setup(reduced = false) {
  const play = vi.spyOn(audio, 'play').mockImplementation(() => undefined);
  const source = new THREE.Vector3(4, 1, 22);
  const effect = new KlendagonEffect(new THREE.PerspectiveCamera(), reduced, () => source.clone());
  const geometry = (effect.group.children[0] as THREE.Mesh<THREE.InstancedBufferGeometry>).geometry;
  const slot = { def: { id: 'klendagon_rift' }, cooldown: 90, ammo: 3 };
  const ship = {
    id: 'au', classId: 'cerberus_klendagon', alive: true, weapons: [slot],
    prevHeading: { x: 0, y: 0, z: 1 }, heading: { x: 0, y: 0, z: 1 },
  };
  const sim = { ships: [ship], time: 0, projectiles: [] } as unknown as BattleLike;
  return { effect, geometry, play, source, ship, slot, sim };
}

afterEach(() => { vi.restoreAllMocks(); });

describe('Project Klendagon field effects', () => {
  it('uses the real muzzle and cooldown, idles on hold and stays dark once empty', () => {
    const { effect, geometry, sim, play, source, slot } = setup();
    effect.update(sim, 1);
    expect(effect.group.visible).toBe(false);
    slot.cooldown = 3;
    sim.time = 5;
    effect.update(sim, 1);
    effect.update(sim, 1);
    expect(geometry.instanceCount).toBeGreaterThan(1);
    expect(geometry.getAttribute('centerSize').getZ(0)).toBe(source.z);
    expect(play).toHaveBeenCalledTimes(1);
    expect(play.mock.calls[0][0]).toBe('klendagon_charge');
    slot.cooldown = 0;
    effect.update(sim, 1);
    expect(geometry.instanceCount).toBe(1);
    expect(play).toHaveBeenCalledTimes(1);
    slot.ammo = 0;
    effect.update(sim, 1);
    expect(effect.group.visible).toBe(false);
    effect.dispose();
  });

  it('uses the actual interpolated round and emits a contact cue only on impact', () => {
    const { effect, geometry, sim, play, source, ship } = setup();
    effect.fire(ship.id, source, undefined, 0);
    sim.projectiles.push({
      shooterId: ship.id, weapon: { id: 'klendagon_rift' }, pos: { x: 0, y: 0, z: 5 }, prevPos: { x: 0, y: 0, z: 3 },
    } as BattleLike['projectiles'][number]);
    sim.time = .05;
    effect.update(sim, .5);
    expect(geometry.instanceCount).toBe(3);
    expect(geometry.getAttribute('axisStyle').getZ(2)).toBe(40 - source.z);
    expect(play.mock.calls.map(c => c[0])).toEqual(['klendagon_release']);
    sim.projectiles.length = 0;
    sim.time = .2;
    effect.impact(new THREE.Vector3(3, 2, 90), sim.time, ship.id);
    effect.update(sim, 1);
    expect(play.mock.calls.map(c => c[0])).toEqual(['klendagon_release', 'klendagon_contact']);
    expect(geometry.getAttribute('axisStyle').getZ(4)).toBe(90 - source.z);
    sim.time = 2;
    effect.update(sim, 1);
    expect(geometry.instanceCount).toBe(0);
    effect.dispose();
  });

  it('limits light in reduced flash mode and releases missed trails without a false impact', () => {
    const { effect, geometry, sim, play, source, ship } = setup(true);
    effect.fire(ship.id, source, undefined, 0);
    effect.update(sim, 1);
    expect(geometry.getAttribute('phase').getZ(0)).toBeCloseTo(2.15 * .32);
    sim.time = 1;
    effect.update(sim, 1);
    expect(effect.group.visible).toBe(false);
    expect(play.mock.calls.map(c => c[0])).toEqual(['klendagon_release']);
    effect.dispose();
  });
});
