import { describe,expect,it } from 'vitest';
import { BoxGeometry, DoubleSide, Group, Mesh, MeshStandardMaterial, Raycaster, Vector3 } from 'three';
import { attachScar, farPlate, plateAt, trackScars } from '@/rendering/armourContact';
import { destructionPlan } from '@/rendering/destruction';
import { addWound, createHullDamage } from '@/rendering/hullDamage';

describe('Articulated armour',()=>{
  it('tracks the actual sloped plate, without joining a claw to the mantle across empty space',()=>{
    const g=new Group(), leg=new Group();
    const plate=new Mesh(new BoxGeometry(.3,1,2),new MeshStandardMaterial({side:DoubleSide}));
    leg.userData.reaperRig='elbow';
    leg.position.x=1;
    leg.rotation.y=.31;
    leg.add(plate);
    g.add(leg,plate.clone());
    g.scale.setScalar(2);
    g.updateMatrixWorld(true);
    const ray=new Raycaster(new Vector3(5,0,0),new Vector3(-1,0,0));
    const hits=ray.intersectObject(g,true);
    const a=hits[0],b=farPlate(hits,a,true);
    expect(b.object).toBe(plate);
    expect(b.point.x).toBeGreaterThan(1);
    const {normal,joint}=plateAt(a,g,ray.ray.direction);
    expect(normal.z).toBeCloseTo(-Math.sin(.31));
    const damage=createHullDamage(10,true);
    const slot=addWound(damage,a.point,.5,1,ray.ray.direction,0,normal);
    attachScar(damage,slot,g,joint);
    leg.position.y+=.5;
    leg.rotation.y=0;
    trackScars(damage,g);
    const at=damage.uniforms.uWounds.value[slot];
    expect(at.y).toBeCloseTo(1);
    expect(damage.uniforms.uWoundFace.value[slot].x).toBeCloseTo(1);
    attachScar(damage,slot,g);
    leg.position.y+=.5;
    trackScars(damage,g);
    expect(at.y).toBeCloseTo(1);
  });
  it('reserves the broad discharge for a confirmed fatal internal detonation',()=>{
    for (const role of ['reaper_capital','reaper_destroyer']) {
      const outside=destructionPlan(role,'test',{cause:'nuclear'});
      const internal=destructionPlan(role,'test',{cause:'nuclear',internalKill:true});
      expect(outside.core).toBe(false);
      expect(internal.core).toBe(true);
      expect(outside.burn!.radius).toBeLessThan(internal.burn!.radius);
      expect(destructionPlan(role,'test',{cause:'beam'}).core).toBe(false);
    }
  });
});
