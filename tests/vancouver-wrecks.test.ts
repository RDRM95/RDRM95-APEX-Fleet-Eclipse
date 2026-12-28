import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { Wrecks } from '@/rendering/wrecks';
import { createHullDamage } from '@/rendering/hullDamage';
import { destructionPlan } from '@/rendering/destruction';

const quiet = { busy:()=>1, ember:()=>{}, shard:()=>{}, blast:()=>{}, fireball:()=>{} };
const v = (x=0,y=0,z=0) => new T.Vector3(x,y,z);
function fragment(x: number, y: number) {
  const piece = new T.Mesh(new T.BoxGeometry(.5,.6,2),new T.MeshStandardMaterial());
  piece.position.set(x,y,0);
  return piece;
}
function city() {
  const wrecks = new Wrecks(quiet);
  const hits: {point: T.Vector3; size: number}[] = [];
  wrecks.onGround = (point,size)=>hits.push({point:point.clone(),size});
  return {wrecks,hits};
}
function advance(wrecks: Wrecks, seconds:number) {
  for (let i=0; i<Math.round(seconds*20); i++) wrecks.update(.05);
}

describe('wreckage over Vancouver',()=>{
  it('falls under gravity and skids to rest after a single pavement impact',()=>{
    const {wrecks,hits} = city();
    const limb = fragment(12,1.5);
    wrecks.addPiece(limb,v(.3),v(),65,2,true,'left');
    const root = limb.parent!;
    wrecks.update(0);
    expect(root.position.y).toBe(1.5);
    advance(wrecks,2);
    expect(root.position.y).toBeCloseTo(1.5 - .5*.0981*4,6);
    expect(hits).toHaveLength(0);
    advance(wrecks,3);
    expect(hits).toHaveLength(1);
    expect(hits[0].point.y).toBe(0);
    expect(hits[0].size).toBe(2);
    expect(root.position.y).toBeCloseTo(.3,6);
    advance(wrecks,5);
    const stopped = root.position.clone();
    expect(stopped.x).toBeGreaterThan(hits[0].point.x);
    advance(wrecks,5);
    expect(root.position).toEqual(stopped);
    expect(hits).toHaveLength(1);
    wrecks.clear();
  });

  it('sinks in the inlet and omits long-lived orbital debris',()=>{
    const {wrecks,hits} = city();
    wrecks.enableDrift();
    const field = wrecks.group.children[0];
    const limb = fragment(0,.6);
    wrecks.addPiece(limb,v(0,-1),v(.2),80,2,true,'right');
    const root = limb.parent!;
    wrecks.drift(v(0,2),v(0,1),4,false,'distant');
    advance(wrecks,1);
    expect(hits).toHaveLength(1);
    expect(hits[0].point.y).toBe(-.045);
    const surface = root.position.y;
    advance(wrecks,2);
    expect(root.position.y).toBeLessThan(surface);
    advance(wrecks,5);
    expect(wrecks.count).toBe(0);
    expect(hits).toHaveLength(1);
    expect(field.visible).toBe(false);
    wrecks.clear();
  });

  it('lets both sides of a cut strike independently, even with a short orbital lifetime',()=>{
    const {wrecks,hits} = city();
    const hull = fragment(-12,2);
    const plan = destructionPlan('cruiser','surface');
    plan.sections = [-1,1].map(sign => ({
      cuts:[{normal:[0,0,sign],offset:0}], drift:[0,0,.05*sign], spin:[0,0,0], life:1, crumble:2, burning:0,
    }));
    const count = wrecks.breakUp(hull,createHullDamage(2),plan,2,
      {min:[-.25,-.3,-1],max:[.25,.3,1]},v(),false,'cruiser');
    expect(count).toBe(2);
    advance(wrecks,9);
    expect(hits).toHaveLength(2);
    expect(hits[0].point.z).toBeLessThan(0);
    expect(hits[1].point.z).toBeGreaterThan(0);
    for(const hit of hits) expect(hit.point.y).toBe(0);
    wrecks.clear();
  });

  it('preserves flat coasting through y=0 when no ground is configured',()=>{
    const wrecks = new Wrecks(quiet), limb = fragment(10,1);
    wrecks.addPiece(limb,v(1,-1,.3),v(),20,2,true,'orbit');
    advance(wrecks,4);
    expect(limb.parent!.position.distanceTo(v(14,-3,1.2))).toBeLessThan(1e-6);
    wrecks.clear();
  });
});
