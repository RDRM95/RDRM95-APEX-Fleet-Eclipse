import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { fieldReach, HullBarriers } from '@/rendering/barriers';
import { instantiateShip } from '@/rendering/ships';

function fixture() {
  const f = new HullBarriers(), scene = new T.Scene(), id = 'reaper_capital';
  const root = instantiateShip(id).group;
  scene.add(root, f.group);
  const contact = (x: number, drain: number, broken = false) =>
    f.hit('test', id, root, new T.Vector3(x,0,0), drain, broken, new T.Vector3(10*x,0,0));
  const uniforms = () => (f.group.children[0] as T.Mesh<T.BufferGeometry, T.ShaderMaterial>).material.uniforms;
  return {f,contact,uniforms};
}

describe('local kinetic barrier response', () => {
  it('reserves a wider patch for large strikes, with a hard spatial limit even for AU yields', () => {
    const widths = [15,450,1500,4700,15000].map(damage => fieldReach(damage,false));
    for (let i = 1; i < widths.length; i++) expect(widths[i]).toBeGreaterThan(widths[i-1]);
    expect(fieldReach(42000,true)).toBeGreaterThan(fieldReach(42000,false));
    expect(fieldReach(1e12,true)).toBeLessThan(.4);
  });

  it('places a rupture at the final strike in a bundled volley and drops the previous front', () => {
    const {f,contact,uniforms} = fixture();
    f.prewarm('reaper_capital');
    expect(f.group.children).toHaveLength(0);
    const held = contact(-1,350)!;
    f.update(.085);
    const cut = contact(1,3500,true)!;
    expect(cut.x).toBeGreaterThan(held.x);
    const u = uniforms();
    expect(u.impact.value.distanceTo(cut)).toBeCloseTo(0,5);
    expect(u.priorOpacity.value).toBe(0);
    expect(u.collapse.value).toBe(1);
    f.update(.08);
    f.exposed('test');
    expect(f.activeCount).toBe(1);
    f.update(.16);
    expect(f.activeCount).toBe(0);
    expect(f.group.children).toHaveLength(0);
    f.dispose();
  });

  it('returns to zero between volleys, and a bare hull hit cancels a stale intact field', () => {
    const {f,contact,uniforms} = fixture();
    contact(1,120);
    f.update(.42);
    expect(f.activeCount).toBe(0);
    contact(-1,500);
    expect(uniforms().priorOpacity.value).toBe(0);
    f.exposed('test');
    expect(f.activeCount).toBe(0);
    expect(contact(1,0)).toBeUndefined();
    f.dispose();
  });
});
