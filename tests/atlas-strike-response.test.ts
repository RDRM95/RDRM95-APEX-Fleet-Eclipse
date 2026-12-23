import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { HullBarriers } from '@/rendering/barriers';
import { EffectsSystem } from '@/rendering/effects';
import { MoltenStreams } from '@/rendering/moltenStream';

const point = (x=0,y=0,z=0) => new THREE.Vector3(x,y,z);
function fixture() {
  const context = { createRadialGradient: () => ({ addColorStop() {} }), fillRect() {} };
  vi.stubGlobal('document', { createElement: () => ({ getContext: () => context }) });
  return new EffectsSystem();
}
afterEach(() => { vi.unstubAllGlobals(); });

describe('Localised strike response', () => {
  it('separates shield contacts from bare metal, free fronts and pooled afterglow', () => {
    const stream = new MoltenStreams();
    const a = point(), b = point(16,0,0);
    stream.begin(32,.4);
    for (const [hit,held] of [[true,true],[true,false],[false,true]]) {
      stream.add(a,b,.9,false,hit,.4,1050,2,180,0,held);
    }
    stream.end();
    const travel = stream.mesh.geometry.getAttribute('travel');
    expect([0,1,2].map(i => travel.getZ(i))).toEqual([1,0,0]);
    stream.begin(1,.6);
    stream.cool(a,b,.9,.04);
    stream.end();
    expect(travel.getZ(0)).toBe(0);
    stream.begin(1,.8);
    stream.gather(a,18,.72);
    stream.end();
    expect(travel.getZ(0)).toBe(0);
    stream.dispose();
  });

  it('keeps both strike bearings local through a turn and preserves the last footprint on collapse', () => {
    const field = new HullBarriers(), scene = new THREE.Scene();
    const group = new THREE.Group();
    scene.add(group,field.group);
    group.position.set(6,3,-4);
    group.rotation.set(.2,1,1);
    const hit = (origin: THREE.Vector3, damage: number) =>
      field.hit('a','alliance_dreadnought',group,group.position,damage,false,group.localToWorld(origin.clone()));
    const first = point(8,1,4), second = point(1,12,-4);
    hit(first,1400);
    field.update(.14);
    const mesh = field.group.children[0] as THREE.Mesh<THREE.BufferGeometry,THREE.ShaderMaterial>;
    const u = mesh.material.uniforms;
    expect(u.incident.value.distanceTo(first.normalize().negate())).toBeLessThan(1e-6);
    group.rotation.y += .8;
    hit(second,40000);
    expect(u.priorIncident.value.distanceTo(first)).toBeLessThan(1e-6);
    expect(u.incident.value.distanceTo(second.normalize().negate())).toBeLessThan(1e-6);
    const width = u.spread.value;
    field.hit('a','alliance_dreadnought',group,group.position,0,true);
    expect(u.spread.value).toBe(width);
    expect(u.incident.value.distanceTo(second)).toBeLessThan(1e-6);
    expect(u.priorOpacity.value).toBe(0);
    field.update(.3);
    field.hit('b','alliance_dreadnought',group,group.position,200);
    expect(u.incident.value.lengthSq()).toBe(0);
    field.dispose();
  });

  it('advects the flash and each chip with hull velocity but draws each trail in the hull frame', () => {
    const one = fixture(), two = fixture();
    const position = point(1,2,3), origin = point(-10,5,-1), drift = point(9,6,-13);
    for (const system of [one,two]) {
      system.impact(position,80,1700,5,() => point(),'kinetic',false,origin,system === one ? undefined : drift);
      system.update(.016);
    }
    const a = one['sparks'], b = two['sparks'];
    expect(a.some(s => s.splinter)).toBe(true);
    const delta = drift.clone().multiplyScalar(.016);
    for (let i = 0; i<a.length; i++) {
      expect(b[i].splinter).toEqual(a[i].splinter);
      expect(b[i].pos.clone().sub(a[i].pos).distanceTo(delta)).toBeLessThan(1e-6);
    }
    const chip = b.find(s => s.splinter)!;
    const batch = two['sparkBatches'][chip.batch];
    const wake = batch.mesh.geometry.getAttribute('motion') as THREE.InstancedBufferAttribute;
    expect(point().fromBufferAttribute(wake,1).distanceTo(chip.splinter!.clone().multiplyScalar(.016))).toBeLessThan(1e-6);
    expect(wake.updateRanges).toEqual([{ start:0,count:batch.count*wake.itemSize }]);
    two.clear();
    two.impact(position,0,6,1,() => point(),'kinetic');
    two.update(.021);
    expect(point().fromBufferAttribute(wake,0).lengthSq()).toBe(0);
    one.dispose(); two.dispose();
  });

  it('never boils off armour at a held barrier or fabricates a flash on a zero-damage glance', () => {
    const fx = fixture();
    fx.impact(point(),0,0,1,() => point(),'kinetic',true);
    expect(fx['sparks']).toHaveLength(0);
    fx.impact(point(),9100,0,1,() => point(),'kinetic');
    expect(fx['sparks']).toHaveLength(1);
    expect(fx['sparks'][0].splinter).toBeUndefined();
    expect(fx['fragments']).toHaveLength(0);
    fx.clear();
    fx.impact(point(),0,2500,.2,() => point(),'kinetic',true,point(1,0,0));
    expect(fx['sparks']).toHaveLength(1);
    expect(fx['sparks'][0].startScale).toBeLessThan(.2);
    fx.dispose();
  });
});

it('keeps the contact tint, miss state and interceptor age correct on pooled reuse', () => {
  const fx = fixture(), start = point(), end = point(8,5,3);
  const first = fx.group.children.length;
  const beam = {start,end,intensity:1};
  fx.setBeams([{...beam,kind:'collector'}]);
  const contact = fx.group.children[first+2] as THREE.Sprite;
  expect(contact.material.color.getHex()).toBe(0xffce54);
  const amber = contact.material.map;
  fx.setBeams([{...beam,kind:'thanix',miss:true}]);
  expect(contact.visible).toBe(false);
  expect(contact.material.color.getHex()).toBe(0xffffff);
  expect(contact.material.map).not.toBe(amber);
  const line = { from:start, to:end };
  fx.setPointDefence([{...line,ttl:.11},{...line,ttl:.02}]);
  const colour = fx['pdGeometry'].getAttribute('color') as THREE.BufferAttribute;
  expect(colour.getY(0)).toBeGreaterThan(colour.getY(1));
  expect(colour.getY(0)).toBeGreaterThan(colour.getY(2));
  expect(colour.updateRanges).toEqual([{start:0,count:12}]);
  fx.setPointDefence([]);
  expect(fx['pdGeometry'].drawRange.count).toBe(0);
  fx.dispose();
});
