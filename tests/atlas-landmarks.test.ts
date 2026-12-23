import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment';
import { makeCharonRelay } from '@/rendering/orbit/relay';
import { makeCitadel } from '@/rendering/orbit/citadel';

function audit(group: T.Group) {
  let draws = 0, triangles = 0;
  group.traverse(obj => {
    if (obj instanceof T.Sprite) { ++draws; triangles += 2; return; }
    if (!(obj instanceof T.Mesh || obj instanceof T.Points)) return;
    ++draws;
    const g: T.BufferGeometry = obj.geometry;
    for (const attr of Object.values(g.attributes)) expect(attr.array.every(Number.isFinite)).toBe(true);
    if (obj instanceof T.Mesh) triangles += (g.index?.count ?? g.attributes.position.count)/3;
  });
  return { draws, triangles };
}

const occupied = (mesh: T.Mesh, x: number, y: number) =>
  new T.Raycaster(new T.Vector3(x,y,70),new T.Vector3(0,0,-1)).intersectObject(mesh,false).length > 0;

describe('orbital landmarks', () => {
  it('keeps the departure corridor open between two long rails', () => {
    const gate = makeCharonRelay();
    const fork = gate.getObjectByName('Charon fork and bearing') as T.Mesh;
    // Local geometry coordinates before the angled cradle is placed.
    for (const x of [110, 270, 390, 490]) {
      expect(occupied(fork,x,0)).toBe(false);
      expect(occupied(fork,x,20)).toBe(true);
      expect(occupied(fork,x,-20)).toBe(true);
    }
    const stats = audit(gate);
    expect(stats.draws).toBeLessThanOrEqual(7);
    expect(stats.triangles).toBeLessThan(22810);
  });

  it('drives three independent concentric bearings from simulation time and releases shared resources', () => {
    const env = buildEnvironment('relay',false,'low');
    const rings = [1,2,3].map(i => env.group.getObjectByName('Charon bearing '+i) as T.Mesh);
    const corona = env.group.getObjectByName('Charon corona') as T.Sprite;
    const core = env.group.getObjectByName('Relay field core') as T.Mesh<T.SphereGeometry,T.ShaderMaterial>;
    let outer = core.geometry.parameters.radius;
    const v = new T.Vector3();
    for (const ring of rings) {
      const positions = ring.geometry.attributes.position;
      let min = Infinity, max = 0;
      for (let i = 0; i < positions.count; ++i) {
        const r = v.fromBufferAttribute(positions,i).length();
        min = Math.min(min,r);
        max = Math.max(max,r);
      }
      expect(min).toBeGreaterThan(outer);
      outer = max;
    }
    expect(outer).toBeLessThan(67);
    const orientation = (time: number) => {
      env.animateLandmark!(time);
      return rings.map(r => r.quaternion.toArray());
    };
    const initial = orientation(0);
    const moved = orientation(1.4);
    expect(core.material.uniforms.seconds.value).toBe(1.4);
    initial.forEach((q,i) => expect(moved[i]).not.toEqual(q));
    expect(orientation(0)).toEqual(initial);
    const freed: string[] = [];
    (rings[0].material as T.Material).addEventListener('dispose', () => freed.push('material'));
    corona.material.map!.addEventListener('dispose', () => freed.push('texture'));
    disposeEnvironment(env);
    expect(freed.sort()).toEqual(['material','texture']);
  });

  it('leaves the Presidium open around one Council Tower, with five separate populated wards', () => {
    const city = makeCitadel();
    const hull = city.getObjectByName('Presidium and wards') as T.Mesh;
    const spokes = Array.from({length:60},(_,i) => occupied(hull,17*Math.cos(i*Math.PI/30),17*Math.sin(i*Math.PI/30)));
    const transitions = spokes.filter((hit,i) => hit && !spokes[(i+59)%60]);
    expect(transitions).toHaveLength(1);
    expect(spokes.filter(Boolean).length).toBeLessThan(7);
    expect(occupied(hull,0,0)).toBe(true);
    const lights = city.getObjectByName('City lights') as T.Points;
    const pos = lights.geometry.attributes.position;
    const sectors = Array<number>(60).fill(0);
    for (let i = 0; i < pos.count; ++i) {
      if (pos.getZ(i) < 240) continue;
      ++sectors[Math.round(Math.atan2(pos.getY(i),pos.getX(i))*30/Math.PI+60)%60];
    }
    expect(sectors.filter((n,i) => n && !sectors[(i+59)%60])).toHaveLength(5);
    expect(sectors.filter(n => n>0).length).toBeLessThan(sectors.length / 2);
    const stats = audit(city);
    expect(stats.draws).toBe(3);
    expect(stats.triangles).toBeLessThan(46630);
    expect(pos.count).toBeLessThan(15721);
  });
});
