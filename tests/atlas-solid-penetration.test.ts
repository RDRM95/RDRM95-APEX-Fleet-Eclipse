import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { BattleView, type ShipVisual } from '@/rendering/battleView';
import { BreachEffects } from '@/rendering/breach';
import { copyHullDamage, createHullDamage, crossesCore, damageHull, woundCount } from '@/rendering/hullDamage';
import { buildRuptureFace, traceTears } from '@/rendering/ruptureFace';

interface DamageView {
  sim: { time: number; tick: number };
  surfaceCasts: number;
  processEvents(): void;
  woundAt(v: ShipVisual, at: T.Vector3, loss: number, heat: number, way: T.Vector3, reach: number, penetratingLoss: number): boolean;
  streamScar(v: ShipVisual, from: T.Vector3, at: T.Vector3, source: string, age: number, amount: number, loss: number): void;
}

// Deliberately narrower than a wound. Both faces used to receive the
// same mark even on a routine impact. Use a scaled mesh like Ascendant.
function setup() {
  const group = new T.Group(), lengthUnits = 10, damage = createHullDamage(lengthUnits);
  group.add(new T.Mesh(new T.BoxGeometry(.3,1,5), new T.MeshStandardMaterial()));
  group.scale.setScalar(2);
  group.updateMatrixWorld();
  damageHull(group,damage);
  const ship = { id:'test', maxHull:1000, barriers:0, alive:true, role:'cruiser', lengthKm:1,
    pos:{x:0,y:0,z:0}, vel:{x:0,y:0,z:0} };
  const visual = { ship, built:{ group, lengthUnits }, damage } as unknown as ShipVisual;
  const breaches = new BreachEffects();
  const view: DamageView = Object.assign(Object.create(BattleView.prototype), {
    sim:{time:.1,tick:2}, surfaceCasts:0, surfaceHits:[], surfaceRay:new T.Raycaster(),
    tmpA:new T.Vector3(), tmpC:new T.Vector3(), tmpD:new T.Vector3(), tmpQ:new T.Quaternion(),
    effects:{barriers:{exposed() {}}}, nextBeamWoundAt:new Map(), breaches,
  });
  return { visual, damage, view, breaches, group };
}

describe('solid damage on thin plating', () => {
  const axis = new T.Vector3(-1,0,0);
  it.each([[.05,0], [.5,4.1]] as const)('keeps a loss of %s at station %s on the struck side', (frac,z) => {
    const { visual, damage, view, breaches } = setup();
    expect(view.woundAt(visual,new T.Vector3(2,0,z),frac*1000,1,axis,2,frac*1000)).toBe(false);
    expect(woundCount(damage)).toBe(1);
    expect(damage.uniforms.uWoundFace.value[0].x).toBeCloseTo(1);
    expect(damage.uniforms.uWoundFace.value[0].w).toBe(0);
    expect(view.surfaceCasts).toBe(1);
    breaches.update(.1,new T.PerspectiveCamera());
    expect(breaches.mesh.visible).toBe(false);
    breaches.dispose();
  });

  it('places two proper faces with one cast and a delayed, outward moving exit', () => {
    const { visual, damage, view, breaches } = setup();
    const point = new T.Vector3(2,0,0);
    expect(view.woundAt(visual,point,540,1,axis,2,540)).toBe(true);
    expect(view.surfaceCasts).toBe(1);
    expect(point.x).toBeCloseTo(.3);
    expect(woundCount(damage)).toBe(2);
    const copy = createHullDamage(10);
    copyHullDamage(damage,copy);
    const [front,back] = copy.uniforms.uWoundFace.value;
    expect([front.w,back.w]).toEqual([-1,1]);
    expect(front.x).toBeCloseTo(1);
    expect(back.x).toBeCloseTo(-1);
    expect(copy.uniforms.uWounds.value[1].x).toBeCloseTo(-.3);
    const camera = new T.PerspectiveCamera();
    breaches.update(.06,camera);
    expect(breaches.mesh.visible).toBe(false);
    breaches.update(.03,camera);
    const geometry = breaches.mesh.geometry;
    expect(geometry.instanceCount).toBe(1);
    expect(geometry.getAttribute('contact').getX(0)).toBeCloseTo(-.3);
    expect(geometry.getAttribute('normalAge').getX(0)).toBeCloseTo(-1);
    breaches.dispose();
  });

  it('needs actual hull loss from one discharge and cannot count the same simulation packet twice', () => {
    const { visual, damage, view, breaches } = setup();
    const hit = () => view.streamScar(visual,new T.Vector3(14,0,0),new T.Vector3(2,0,0),'reaper',view.sim.time,3500,150);
    hit(); hit();
    expect(woundCount(damage)).toBe(1);
    expect(visual.scour?.total).toBe(150);
    view.sim.time += .05;
    view.sim.tick++;
    hit();
    expect(woundCount(damage)).toBe(2);
    expect(visual.blow?.cause).toBe('beam');
    expect(visual.scour?.total).toBe(300);
    breaches.dispose();
  });

  it('captures a fatal first pulse before the death animation chooses its break', () => {
    const { visual, damage, view, breaches } = setup();
    visual.ship.alive = false;
    const pulse = { hit:true, targetId:'test', shooterId:'reaper', age:.1, hullDamage:1200,
      start:{ x:4,y:0,z:0 }, end:{ x:.12,y:0,z:0 } };
    Object.assign(view.sim,{ streams:[pulse] });
    Object.assign(view, { visuals:new Map([['test',visual]]), rig:{ mode:'follow' },
      eventQueue:[{ type:'ship_destroyed', shipId:'test', killerId:'reaper' }] });
    view.processEvents();
    expect(visual.blow?.cause).toBe('beam');
    expect(visual.blow?.dir).toEqual([-1,0,0]);
    expect(woundCount(damage)).toBe(2);
    expect(view.surfaceCasts).toBe(1);
    breaches.dispose();
  });

  it('rejects open skins, same-side hits and rays that miss the core', () => {
    const a = new T.Vector3(1,0,0);
    expect(crossesCore(a,a,10)).toBe(false);
    expect(crossesCore(a,new T.Vector3(.4,0,0),10)).toBe(false);
    expect(crossesCore(new T.Vector3(1,2,0),new T.Vector3(-1,2,0),10)).toBe(false);
  });

  it('writes the torn bulkhead to the same logarithmic depth as the plated shell', () => {
    const { group, damage, breaches } = setup();
    const cut = { normal:[0,0,1] as [number,number,number], offset:0 };
    const face = buildRuptureFace(traceTears(group,[cut],10),[cut],10,damage,false,new Rng(5))!;
    expect(face.mesh.material.vertexShader).toContain('#include <logdepthbuf_vertex>');
    expect(face.mesh.material.fragmentShader).toContain('#include <logdepthbuf_fragment>');
    expect(face.mesh.material.depthWrite).toBe(true);
    face.mesh.geometry.dispose();
    face.mesh.material.dispose();
    breaches.dispose();
  });
});
