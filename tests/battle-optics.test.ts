import { describe, it, expect } from 'vitest';
import { PerspectiveCamera, Texture, Vector3 } from 'three';
import { BattleOptics } from '@/rendering/battleOptics';
import { CinematicClearance } from '@/rendering/cinematicClearance';

describe('battle camera',()=>{
  it('catches a fast reversal including the frame where the damped eye meets the subject',()=>{
    const guard = new CinematicClearance();
    const cam = new PerspectiveCamera(40,16/9,.001,500);
    const subject = {role:'fighter' as const,id:'eye',heading:new Vector3(0,0,-1),size:.16,position:new Vector3(1,0,0),velocity:new Vector3()};
    const focus = subject.position.clone();
    for (const z of [1,.01,0,-.01,-1]) {
      cam.position.set(1,0,z);
      cam.lookAt(focus);
      guard.protect(cam,focus,subject);
      cam.updateMatrixWorld();
      expect(cam.position.distanceTo(focus)).toBeGreaterThan(.65*subject.size + cam.near);
      expect(Math.abs(focus.clone().project(cam).x)).toBeLessThan(1e-6);
      if (Math.abs(z)===1) expect(cam.position.z).toBe(z);
    }
  });

  it('leaves existing tracks untouched and spends a fixed budget only on the featured shooter',()=>{
    const fx = new BattleOptics(new Texture());
    fx.select('lead',1);
    const origin=new Vector3(), dir=new Vector3(0,1,0);
    const round={id:42,shooterId:'wing',pos:new Vector3(0,1,0),prevPos:origin,vel:new Vector3(0,20,0),
      weapon:{damage:800,range:30,projectileSpeed:20},ttl:2.85};
    fx.begin(origin,.025);
    fx.trace(round,0,5,0,dir,200,.5,.05);
    expect(fx.sparks.count).toBe(0);
    round.shooterId='lead';
    for(let i=0;i<12000;i++) fx.trace(round,0,5,0,dir,200,.5,.05);
    fx.end();
    expect(fx.sparks.count).toBe(144);
    expect(fx.sparks.mesh.visible).toBe(true);
    const at=fx.sparks.mesh.geometry.getAttribute('centre');
    for(let i=0;i<fx.sparks.count;i++){
      expect(at.getY(i)).toBeGreaterThan(0);
      expect(at.getY(i)).toBeLessThan(5);
    }
    expect(dir.toArray()).toEqual([0,1,0]);
    fx.select();
    expect(fx.sparks.mesh.visible).toBe(false);
    fx.dispose();
  });

  it('anchors fragments to battle time, clears history on a cut and leaves shake-off cameras steady',()=>{
    const fx = new BattleOptics(new Texture());
    fx.select('A',1);
    const cam = new PerspectiveCamera();
    const read = (time:number)=>{
      fx.begin(cam.position,time);
      fx.end();
      return fx.sparks.mesh.geometry.getAttribute('centre').array.slice(0,4*fx.sparks.count);
    };
    fx.impact(4,new Vector3(0,0,-5),cam.position,{x:.1,y:0,z:0},850,false);
    fx.kick(4,2000);
    fx.pose(cam,4.05,0);
    expect(cam.rotation.x).toBe(0);
    fx.pose(cam,4.05,1);
    expect(cam.rotation.x).toBeGreaterThan(0);
    expect(read(3.99)).toHaveLength(0);
    const a=read(4.05);
    expect(a).toHaveLength(60);
    expect(read(4.05)).toEqual(a);
    expect(read(4.08)).not.toEqual(a);
    fx.select('A',2);
    expect(read(4.09)).toHaveLength(0);
    fx.impact(5,new Vector3(0,0,-3),cam.position,{x:0,y:0,z:0},100,true);
    expect(read(5.1)).toHaveLength(72);
    expect(read(5.3)).toHaveLength(0);
    fx.dispose();
  });
});
