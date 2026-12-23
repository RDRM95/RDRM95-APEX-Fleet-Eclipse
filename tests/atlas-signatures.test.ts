import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { BattleAcoustics } from '@/audio/battle';
import { SIGNATURE_SOUNDS, signatureCues } from '@/audio/signatures';
import { WEAPONS, WEAPON_LIST } from '@/data/weapons';
import type { WeaponSignature } from '@/data/types';
import { EffectsSystem } from '@/rendering/effects';
import { SIGNATURE_BARS, SIGNATURE_PULSES, SIGNATURE_SPRITES } from '@/rendering/signatures';
import { CHARGE_LEAD, chargeShare, colourDistance, projectorProfile, shieldStyle, SIGNATURE_LOOKS } from '@/rendering/visualWeight';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { SimMirror, SnapshotEncoder } from '@/simulation/snapshot';

const point = (x: number) => new THREE.Vector3(x,0,0);
const shot = (signature: WeaponSignature, id = 1) => ({
  id, pos: point(2), prevPos: point(1), vel: point(20), ttl: 1,
  weapon: { ...WEAPON_LIST.find(w => w.signature === signature)!, armourBypass: 0, barrierEfficiencyMultiplier: 1 },
});
function fixture() {
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document',{createElement: () => ({ getContext: () => context })});
  return new EffectsSystem();
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('Atlas faction signatures', () => {
  it('all eight families have distinct profiles, charge windows and shield responses', () => {
    const catalogue = WEAPON_LIST.filter(w => w.signature);
    expect(new Set(catalogue.map(w => w.signature))).toEqual(new Set(Object.keys(SIGNATURE_LOOKS)));
    expect(catalogue.every(w => SIGNATURE_SOUNDS.includes(signatureCues(w)!.fire))).toBe(true);
    expect(signatureCues(WEAPONS.unsc_mac)?.fire).toBe('mac_fire');
    expect(signatureCues(WEAPONS.unsc_super_mac)?.fire).toBe('mac_fire_heavy');
    expect(signatureCues(WEAPONS.covenant_plasma_lance)?.hold).toBe(2);
    expect(SIGNATURE_SOUNDS).toHaveLength(16);
    expect(shieldStyle('alliance')).toBe('kinetic');
    expect(shieldStyle('covenant')).toBe('energy');
    expect(chargeShare(.4, CHARGE_LEAD.mac!)).toBeCloseTo(.5);
    expect(chargeShare(-1.6, CHARGE_LEAD.mac!)).toBe(0);
    expect(projectorProfile(.04,1,0)).toBeLessThan(.2);
    expect(projectorProfile(.26,1,0)).toBeGreaterThan(1);
    expect(projectorProfile(2,0,0)).toBe(0);
    expect(colourDistance(SIGNATURE_LOOKS.mac.colour, SIGNATURE_LOOKS.plasma_cannon.colour)).toBeGreaterThan(60);
  });

  it('clips a MAC to the travelled distance at the interpolated nose and suppresses ordinary tracers', () => {
    const fx = fixture(), mac = shot('mac');
    mac.ttl = mac.weapon.range * 1.6 / mac.weapon.projectileSpeed + .5 - .05;
    fx.setTracers([mac,shot('plasma_cannon')],.25,.05);
    fx.update(.01);
    const g = fx.signatures.ribbons.geometry;
    expect(g.instanceCount).toBe(3);
    for (let i = 0; i < 3; i++) {
      const start = g.getAttribute('tail').getX(i);
      expect(start).toBeGreaterThanOrEqual(10 - .0001);
      expect(start + g.getAttribute('axis').getX(i)).toBeCloseTo(12.5);
    }
    expect((fx.group.getObjectByName('Mass accelerator trails') as THREE.InstancedMesh).count).toBe(0);
    expect(fx.signatures.lights.mesh.geometry.instanceCount).toBeGreaterThan(2);
    fx.dispose();
  });

  it('trails stay on their world path without duplicating the native torpedo channel', () => {
    const fx = fixture();
    const missiles = [shot('archer'),shot('plasma_torpedo',2),shot('overload',3)];
    for (let i = 0; i < 3; i++) {
      fx.setMissiles(missiles,1,.05,point(80),i*.1);
      fx.update(.1);
      for (const m of missiles) { m.pos.x++; m.ttl -= .1; }
    }
    expect(fx.torpedoes.trails.geometry.instanceCount).toBe(0);
    expect(fx.signatures.ribbons.geometry.instanceCount).toBeGreaterThan(3);
    expect(fx.torpedoes.hasTrack(2)).toBe(true);
    fx.setMissiles([shot('javelin',4)],1,.05,point(80),.4);
    fx.update(0);
    expect(fx.torpedoes.trails.geometry.instanceCount).toBe(1);
    expect(fx.torpedoes.trails.geometry.getAttribute('state').getZ(0)).toBe(2);
    expect(fx.signatures.ribbons.geometry.instanceCount).toBeGreaterThan(0);
    fx.update(2);
    fx.update(0);
    expect(fx.signatures.ribbons.visible).toBe(false);
    fx.dispose();
  });

  it('drops over-budget launches without new geometry, NaNs or generic fallbacks', () => {
    const fx = fixture(), batch = fx.signatures, children = fx.group.children.length;
    fx.setTracers(Array(12000).fill(shot('mac')),1,.05);
    fx.setMissiles(Array(12000).fill(shot('plasma_torpedo')),1,.05);
    fx.update(.05);
    expect(batch.ribbons.geometry.instanceCount).toBe(SIGNATURE_BARS);
    expect(batch.lights.mesh.geometry.instanceCount).toBe(SIGNATURE_SPRITES);
    expect(fx.torpedoes.trails.geometry.instanceCount).toBe(0);
    for (const g of [batch.ribbons.geometry,batch.lights.mesh.geometry])
      for (const attr of Object.values(g.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
    fx.setPointDefence(Array(512).fill({ from:point(0), to:point(5), signature:'pulse_laser', ttl:.07 }));
    fx.update(0);
    expect(batch.lights.mesh.geometry.instanceCount).toBe(SIGNATURE_PULSES);
    expect(fx.group.children).toHaveLength(children);
    fx.clear();
    expect(batch.ribbons.geometry.instanceCount).toBe(0);
    expect(batch.lights.mesh.geometry.instanceCount).toBe(0);
    fx.dispose();
  });

  it('misses have a runout and no contact, while an actual strike lights the terminal point', () => {
    const fx = fixture(), sig = fx.signatures;
    for (const miss of [true,false]) {
      sig.beam(point(0),point(100),1,miss,.6,1.4,false,0);
      fx.update(.05);
      expect(sig.ribbons.geometry.instanceCount).toBe(3);
      expect(sig.ribbons.geometry.getAttribute('axis').getW(0)).toBe(miss ? 2 : 1);
      expect(sig.lights.mesh.geometry.instanceCount).toBe(miss ? 2 : 4);
      if (!miss) expect(sig.lights.mesh.geometry.getAttribute('centre').getX(2)).toBe(100);
    }
    fx.dispose();
  });

  it('a stopped MAC excites the shield once and cannot ring untouched plating', () => {
    const play = vi.fn(), mix = new BattleAcoustics({play},new THREE.PerspectiveCamera());
    const hit = {
      type: 'projectile_impact' as const, t: 0, pos: point(2), shipId:'a', targetId:'b', weaponId:'unsc_mac',
      damageType: 'kinetic' as const, damage: 2000, barrierDamage: 2000, hullDamage: 0, barriersAfter: 20,
    };
    mix.projectile(hit,false,'covenant');
    mix.flush();
    expect(play.mock.calls.map(c => c[0])).toEqual(['shield_hit']);
    mix.projectile({...hit, barriersCollapsed:true, hullDamage:1800, barrierDamage:200},false,'covenant');
    mix.flush();
    expect(play.mock.calls.map(c => c[0])).toEqual(['shield_hit','shield_down','mac_impact']);
  });

  it('preserves PD style across worker reuse and selects one directional exterior sound per volley', () => {
    const sim = new BattleSimulation(buildCustomBattle({
      seed:11, rulesId:'multiverse_crossover', environment:'deep_space', startingDistanceKm:30,
      sideA:{faction:'unsc',name:'A',formation:'line_abreast',counts:{unsc_marathon:1}},
      sideB:{faction:'covenant',name:'B',formation:'line_abreast',counts:{covenant_ccs:1}},
    }));
    const encoder = new SnapshotEncoder(sim), mirror = new SimMirror(sim.config);
    sim.flashes.push({from:point(0),to:point(1),ttl:.1,kind:'gardian',signature:'pulse_laser'});
    mirror.apply(encoder.encode());
    expect(mirror.flashes[0].signature).toBe('pulse_laser');
    sim.flashes[0].signature = undefined;
    mirror.apply(encoder.encode());
    expect(mirror.flashes[0].signature).toBeUndefined();
    const play = vi.fn(), mix = new BattleAcoustics({play},new THREE.PerspectiveCamera());
    const vessel = mirror.ships.find(s => s.classId === 'unsc_marathon')!;
    const i = vessel.weapons.findIndex(w => w.def.signature === 'mac');
    vessel.pos = point(50);
    expect(mix.signature(vessel,i)).toBe(true);
    vessel.pos = point(-3);
    mix.signature(vessel,i);
    mix.impact(point(1),900,0,false,false,'covenant');
    mix.flush();
    expect(play.mock.calls.map(c => c[0])).toEqual(['shield_hit','mac_fire']);
    expect(play.mock.calls[1][3]).toBeLessThan(0);
    expect(play.mock.calls[1][1]).toBeCloseTo(3);
  });
});
