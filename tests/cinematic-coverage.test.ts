import { describe, expect, it } from 'vitest';
import { Matrix4, Mesh, Vector3 } from 'three';
import { Rng } from '@/core/rng';
import { CameraRig, type CameraSubject, type CinematicFrame } from '@/rendering/cameras';
import { cinematicWing, planCoverage, DirectorRoster, type CoverageStyle, type Staging } from '@/rendering/director';
import { getShipTemplate } from '@/rendering/ships';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';

const origin = new Vector3();
function subject(size:number, z=0):CameraSubject {
  return {id:'hero', role:size<1 ? 'fighter' : 'cruiser', size,
    position:new Vector3(0,0,z), heading:new Vector3(0,0,1), velocity:new Vector3(), up:new Vector3(0,1,0)};
}
const move = (staging:Staging) => ({staging, hold:8, side:1 as const, kind:'arc' as const});
function frame(rig:CameraRig, cinematic:CinematicFrame) {
  rig.update(.05, {cinematic, fleetCentre:origin});
  rig.camera.updateMatrixWorld();
}

describe('external director coverage', () => {
  it('cycles all six close rigs, selects fighter leads and alternates fleet scale shots independently of the battle', () => {
    const sim = new BattleSimulation(buildCustomBattle({
      seed:12,rulesId:'prime_apex',environment:'earth_orbit',startingDistanceKm:35,
      sideA:{faction:'alliance',name:'Escort',formation:'strike_wedge',counts:{alliance_cruiser:14}},
      sideB:{faction:'reaper',name:'Vanguard',formation:'strike_wedge',counts:{reaper_capital:10,reaper_oculus:3}},
    }));
    for (let i=0; i<40; i++) sim.step();
    const state = sim.rng.getState(), before = JSON.stringify(sim.ships);
    function sequence(style:CoverageStyle) {
      const rng = new Rng('cuts');
      return Array.from({length:12},(_,count)=>planCoverage(sim.ships,rng,{count},1,style)!);
    }
    const close = sequence('close');
    expect(new Set(close.map(p=>p.staging)).size).toBe(6);
    expect(sim.getShip(close[3].fromId)?.role).toBe('fighter');
    expect(sequence('fleet').every((p,i)=>p.wide && p.staging===(i%2 ? 'panorama' : 'reveal'))).toBe(true);
    expect(sequence('action').some(p=>p.staging==='crossfire' && p.toId)).toBe(true);
    const sparse = [sim.ships[0], ...sim.ships.filter(s=>s.role==='fighter').slice(0,3)];
    const leader=planCoverage(sparse,new Rng('squadron'),{count:0},1,'fleet')!;
    expect(cinematicWing(sparse,leader.fromId)).toHaveLength(3);
    expect(sequence('auto')).toEqual(sequence('auto'));
    const roster=new DirectorRoster(id=>sim.getShip(id));
    for (const style of ['auto','action','fleet','close'] as const) {
      const rng=new Rng('cuts');
      expect(Array.from({length:12},(_,count)=>planCoverage(sim.ships,rng,{count},1,style,roster))).toEqual(sequence(style));
    }
    expect(JSON.stringify(sim.ships)).toBe(before);
    expect(sim.rng.getState()).toBe(state);
  });

  it('cuts back to a live wing shot after leaving for the map',()=>{
    const rig = new CameraRig(16/9);
    const from = subject(.16);
    from.role = 'fighter';
    const shot = { from, shot:7, age:2, move:move('wing') };
    rig.setMode('cinematic');
    frame(rig,shot);
    const expected = rig.camera.position.clone();
    rig.setMode('tactical');
    rig.update(1,{fleetCentre:origin});
    rig.setMode('cinematic');
    frame(rig,shot);
    expect(rig.camera.position.distanceTo(expected)).toBeLessThan(1e-6);
  });

  it('keeps the actual Oculus shell in frame on every close path, including narrow lenses and portrait screens', () => {
    const {group,lengthUnits}=getShipTemplate('reaper_oculus');
    const from=subject(lengthUnits);
    const points:Vector3[]=[];
    group.updateMatrixWorld(true);
    group.traverse(o=>{
      if (!(o instanceof Mesh)) return;
      const vertices = o.geometry.getAttribute('position');
      for(let i=0; i<vertices.count; i++) points.push(new Vector3().fromBufferAttribute(vertices,i).applyMatrix4(o.matrixWorld));
    });
    expect(points.length).toBeGreaterThan(100);
    const projected=new Vector3(), vp=new Matrix4();
    for(const aspect of [16/9,9/16]) for(const lens of ['wide','close'] as const){
      const rig = new CameraRig(aspect);
      rig.setMode('cinematic'); rig.lens=lens;
      let shot=0;
      for(const stage of ['wing','keel','reverse','overflight','broadside','pursuit'] as const) {
        let worst=0, minDepth=1;
        for(let tick=0;tick<=16;tick++){
          // Independent cuts probe the actual ends of a move without easing.
          frame(rig,{from,shot:++shot,age:tick*.5,move:move(stage)});
          expect(rig.camera.near).toBeLessThan(.01*rig.camera.position.distanceTo(from.position));
          vp.multiplyMatrices(rig.camera.projectionMatrix,rig.camera.matrixWorldInverse);
          for(const p of points){
            projected.copy(p).applyMatrix4(vp);
            worst=Math.max(worst,Math.abs(projected.x),Math.abs(projected.y));
            minDepth=Math.min(minDepth,projected.z);
          }
        }
        expect(worst,stage+' '+lens+' '+aspect).toBeLessThan(.99);
        expect(minDepth).toBeGreaterThan(-1);
      }
    }
  });

  it('keeps both sides visible in level, steep and vertical crossfire, even with a tight lens', () => {
    const rig=new CameraRig(9/16);
    rig.setMode('cinematic'); rig.lens='close';
    const from=subject(8), to=subject(20);
    for(const [shot,pos] of [[1,2,20],[0,400,0],[10,-80,2],[0,0,200]].entries()) {
      to.position.fromArray(pos);
      for (let i=0;i<=160;i++){
        frame(rig,{from,to,shot,age:i*.05,move:move('crossfire')});
        for (const point of [from.position,to.position]){
          const p=point.clone().project(rig.camera);
          expect(Math.max(Math.abs(p.x),Math.abs(p.y))).toBeLessThan(.92);
        }
      }
    }
  });

  it('establishes the lead before revealing a dispersed formation and keeps the crane clear of surface level', () => {
    const rig=new CameraRig(16/9);
    rig.setMode('cinematic');
    const from=subject(10);
    from.surface=true;
    const group={centre:new Vector3(440,0,-300),radius:600,heading:from.heading};
    let last=0;
    for(let i=0;i<=160;i++){
      frame(rig,{from,group,age:i*.05,shot:1,move:move('reveal')});
      const d=rig.camera.position.distanceTo(rig.cinematicFocus);
      if(i===0) expect(d).toBeLessThan(2*from.size);
      if(i>0) expect(d/last).toBeLessThan(1.06);
      expect(rig.camera.position.y).toBeGreaterThan(0);
      const p=from.position.clone().project(rig.camera);
      expect(Math.max(Math.abs(p.x),Math.abs(p.y))).toBeLessThan(.98);
      last=d;
    }
    expect(last).toBeGreaterThan(group.radius*2.4);
  });
});
