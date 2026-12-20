import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { BarrierEnvelope } from '@/rendering/barrierEnvelope';
import { HullBarriers } from '@/rendering/barriers';
import { captureReaperRig, applyReaperPose } from '@/rendering/reaperMotion';
import { getShipTemplate, instantiateShip } from '@/rendering/ships';

describe('kinetic field envelope', () => {
  it.each(['alliance_dreadnought', 'alliance_fighter', 'alliance_titan', 'reaper_capital', 'sovereign', 'cerberus_klendagon', 'harbinger', 'reaper_destroyer', 'reaper_ascendant'])(
    'encloses %s fittings and deployed claws with one bounded mesh', id => {
      const built = getShipTemplate(id);
      const envelope = new BarrierEnvelope(built);
      const geometry = envelope.geometry;
      expect(geometry.index!.count / 3).toBeLessThan(3000);
      const { group } = instantiateShip(id);
      const rig = captureReaperRig(group, id);
      const vertex = new THREE.Vector3(), boundary = new THREE.Vector3();
      const origin = geometry.boundingBox!.getCenter(new THREE.Vector3());
      // Aim radially through each actual vertex, including the cut-in angles
      // at the back of a human drive block and the articulated fingertips.
      for (const stance of rig.shoulders.length ? [0, .5, 1] : [0]) {
        rig.stance = rig.shoulders.map(() => stance);
        if (rig.shoulders.length) applyReaperPose(rig, { small: id === 'reaper_destroyer', drive: 1.15,
          engaged: stance > 0, charging: false, fire: stance === 1 }, 3.6 * stance, .1);
        group.updateWorldMatrix(true, true);
        const inverse = group.matrixWorld.clone().invert();
        let max = 0;
        group.traverse(o => {
          const mesh = o as THREE.Mesh;
          if (!mesh.isMesh) return;
          const transform = new THREE.Matrix4().multiplyMatrices(inverse, mesh.matrixWorld);
          const a = mesh.geometry.getAttribute('position');
          for (let i = 0; i < a.count; i++) {
            vertex.fromBufferAttribute(a, i).applyMatrix4(transform);
            envelope.project(boundary.copy(vertex));
            max = Math.max(max, vertex.distanceTo(origin) / boundary.distanceTo(origin));
          }
        });
        expect(max).toBeLessThan(.995);
        expect(max).toBeGreaterThan(.5);
      }
      geometry.dispose();
    });

  it('follows an inset waist between two broad sections and covers long unsplit faces', () => {
    const group = new THREE.Group();
    const bridge = new THREE.BoxGeometry(.32, .2, 8), bank = new THREE.BoxGeometry(2, .6, .8);
    const material = new THREE.MeshBasicMaterial();
    group.add(new THREE.Mesh(bridge, material));
    for (const z of [-3.5, 3.5]) {
      const m = new THREE.Mesh(bank, material);
      m.position.z = z;
      group.add(m);
    }
    // There are no authored vertices in the middle six units. A single
    // convex envelope bridges both banks and misses this recess entirely.
    const shell = new BarrierEnvelope({ ...getShipTemplate('alliance_dreadnought'), group });
    const flank = (z: number) => shell.project(new THREE.Vector3(0, 0, z), new THREE.Vector3(5, 0, z)).x;
    expect(flank(0)).toBeGreaterThan(.16);
    expect(flank(0)).toBeLessThan(.23);
    for (const z of [-3.5, 3.5]) {
      expect(flank(z)).toBeGreaterThan(1);
      expect(flank(z)).toBeLessThan(1.1);
    }
    // A shallow incoming path crosses the forward bank before the waist.
    const surface = new THREE.Mesh(shell.geometry, material);
    const start = new THREE.Vector3(1.3, 0, 6), point = new THREE.Vector3();
    const ray = new THREE.Raycaster(start, point.clone().sub(start).normalize());
    const first = ray.intersectObject(surface)[0];
    const hit = shell.project(point, start);
    expect(hit.z).toBeGreaterThan(3);
    expect(hit.distanceTo(first.point)).toBeLessThan(1e-5);
    shell.geometry.dispose(); bank.dispose(); bridge.dispose(); material.dispose();
  });

  it('terminates a beam on the near surface of a moving ship and keeps its world-space aim', () => {
    const field = new HullBarriers();
    const scene = new THREE.Scene();
    const id = 'alliance_dreadnought', root = instantiateShip(id).group;
    scene.add(field.group, root);
    root.position.set(10, 2, 8); root.rotation.set(.6, -1, 2);
    const emitter = root.localToWorld(new THREE.Vector3(30, 4, 1));
    const contact = root.localToWorld(new THREE.Vector3(0, 0, 1.4));
    const first = field.surface(id, root, contact, emitter);
    expect(field.activeCount).toBe(0);
    const result = field.hit('A', id, root, contact, 300, false, emitter)!;
    expect(result).toEqual(first);
    const ray = new THREE.Raycaster(emitter, contact.clone().sub(emitter).normalize());
    scene.updateMatrixWorld(true);
    const hits = ray.intersectObject(field.group);
    expect(hits.length).toBeGreaterThan(0);
    expect(result.distanceTo(hits[0].point)).toBeLessThan(.02);
    root.position.x = -4; root.rotation.y = 1;
    const next = root.localToWorld(new THREE.Vector3(0, 0, 1.4));
    const expected = field.surface(id, root, next, emitter);
    expect(field.surface(id, root, next, emitter, next)).toEqual(expected);
    field.dispose();
  });

  it('keeps overlapping fronts on the same moving field and tears from the final hit', () => {
    const field = new HullBarriers(), scene = new THREE.Scene();
    const id = 'reaper_destroyer', root = instantiateShip(id).group;
    scene.add(field.group, root);
    const hit = (x: number, down = false) => field.hit('A', id, root, new THREE.Vector3(x, 0, 0), down ? 0 : 30, down);
    hit(-1);
    field.update(.2);
    const mesh = field.group.children[0] as THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
    const u = mesh.material.uniforms;
    // A normal depth shader rendered in the battle's logarithmic scene can
    // show the field against space but lose the entire ripple over the hull.
    expect(mesh.material.vertexShader).toContain('#include <logdepthbuf_vertex>');
    expect(mesh.material.fragmentShader).toContain('#include <logdepthbuf_fragment>');
    expect(mesh.material.depthWrite).toBe(false);
    const initial = u.impact.value.clone();
    const last = hit(1);
    expect(u.priorOpacity.value).toBeGreaterThan(0);
    expect(u.priorImpact.value).toEqual(initial);
    expect(u.impact.value).not.toEqual(initial);
    expect(hit(0, true)).toEqual(last);
    expect(u.collapse.value).toBe(1);
    expect(field.activeCount).toBe(1);
    root.visible = false;
    field.update(.01);
    expect(field.activeCount).toBe(0);
    root.visible = true;
    hit(-1);
    expect(u.priorOpacity.value).toBe(0);
    expect(u.collapse.value).toBe(0);
    field.dispose();
  });

  it('caches one geometry per class, ignores bare hull hits and bounds draw count under saturation', () => {
    const field = new HullBarriers(), scene = new THREE.Scene();
    const id = 'alliance_frigate', root = instantiateShip(id).group;
    scene.add(field.group, root);
    field.prewarm(id);
    expect(field.hit('empty', id, root, root.position, 0)).toBeUndefined();
    expect(field.activeCount).toBe(0);
    for (let i = 0; i < 400; i++) field.hit(String(i), id, root, root.position, 2);
    expect(field.cachedClasses).toBe(1);
    expect(field.activeCount).toBe(40);
    field.update(1);
    expect(field.group.children.length).toBe(0);
    field.dispose();
  });
});
