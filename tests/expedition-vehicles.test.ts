import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { BattleView } from '@/rendering/battleView';
import { CameraRig } from '@/rendering/cameras';
import { expeditionVehicle } from '@/rendering/expeditionVehicles';
import { KM } from '@/rendering/geometry';
import { HomeGuard } from '@/rendering/homeGuard';
import { groundBattle } from '@/scenarios/groundBattle';
import { BattleSimulation } from '@/simulation/battle';
import { HALO_ROVERS, type GroundPost, type GroundVariant } from '@/simulation/groundPlan';
import { GUARD_LABEL } from '@/simulation/homeGuard';

const site=(x:number,yaw:number,variant?:GroundVariant):GroundPost=>
  ({kind:'rover',variant,x,z:.0825,yaw,group:0});
function deploy(){
  const config=groundBattle({version:1,name:'Surface vehicle inspection',seed:42,
    forces:[0,0,0,0,0,0,1,0],plan:{objective:'hold',units:[
      site(-1.27,.3,'unsc'),site(-1.18,-.6),site(-1.12,1.31,'covenant'),
      site(-1.07,-1.14,'unsc'),site(-1.04,.62,'covenant'),
    ]}});
  const sim=new BattleSimulation(config);
  const guard=new HomeGuard('high',false,false,sim.ships,config.groundPlan);
  return {sim,guard,units:config.groundPlan!.units};
}

describe('Vancouver expedition vehicles',()=>{
  it.each(['unsc','covenant'] as const)('keeps the %s model within footprint, triangle and joint budgets',variant=>{
    const spec=HALO_ROVERS[variant];
    for(const low of [true,false]){
      const g=expeditionVehicle(variant,low),position=g.getAttribute('position');
      expect(g.index!.count/3).toBeLessThan(low?3500:8000);
      expect(g.getAttribute('normal').array.every(Number.isFinite)).toBe(true);
      expect(g.getAttribute('paint').count).toBe(position.count);
      expect(g.getAttribute('joint').count).toBe(position.count);
      g.computeBoundingBox();
      const bounds=g.boundingBox!,wheels=new Set<string>();
      expect(bounds.max.z-bounds.min.z).toBeCloseTo(100,0);
      let footprint=0;
      for(let i=0;i<position.count;i++){
        const x=position.getX(i),z=position.getZ(i);
        footprint=Math.max(footprint,Math.hypot(x,z));
        if(position.getY(i)<.1)wheels.add(Math.sign(x)+' '+Math.sign(z));
      }
      expect(footprint*spec.lengthKm/100).toBeLessThan(spec.radius);
      if(variant==='unsc')expect(wheels.size).toBe(4);
      else expect(bounds.min.y).toBeGreaterThan(1.25);
      g.dispose();
    }
  });

  it('batches by model, leaves hulls parked as sights turn and uses the actual size for flashes',()=>{
    const {sim,guard,units}=deploy();
    const camera=new T.PerspectiveCamera();
    camera.position.set(-12,.03,.82);
    const vehicles=sim.ships.filter(s=>s.fleetId==='sol-rover');
    for(const s of vehicles)s.heading={x:0,y:0,z:1};
    guard.update(0,camera,sim.ships);
    expect(guard.group.children).toHaveLength(4);
    const batch=(name:string)=>guard.group.getObjectByName(name) as T.InstancedMesh;
    expect(batch('Ground contact').count).toBe(5);
    expect(batch(GUARD_LABEL.rover).count).toBe(1);
    const m=new T.Matrix4();
    units.forEach(({variant,yaw},i)=>{
      if(!variant)return;
      const vehicle=vehicles[i],spec=HALO_ROVERS[variant],mesh=batch(spec.name);
      expect(mesh.count).toBe(2);
      const slot=i<3?0:1;
      mesh.getMatrixAt(slot,m);
      expect(Math.atan2(m.elements[8],m.elements[10])).toBeCloseTo(yaw);
      expect(m.getMaxScaleOnAxis()).toBeCloseTo(spec.lengthKm*KM/100,7);
      expect(m.elements[13]).toBeCloseTo(0,7);
      expect(mesh.geometry.getAttribute('pose').getX(slot)).toBeCloseTo(-yaw);
      const light=guard.fire(vehicle,1)!;
      expect(light.z-vehicle.pos.z*KM).toBeCloseTo(spec.lengthKm*KM*.44,6);
    });
    guard.update(1.06,camera,sim.ships);
    expect(batch(HALO_ROVERS.unsc.name).geometry.getAttribute('pose').getZ(0)).toBeGreaterThan(0);
    camera.position.y=1000;
    guard.update(2,camera,sim.ships);
    expect(guard.group.children.every(m=>!m.visible)).toBe(true);
    guard.dispose();
    expect(guard.group.children).toHaveLength(0);
  });

  it('frames each parked vehicle below the fleet camera floor even when no infantry are deployed',()=>{
    const {sim,guard}=deploy(),rig=new CameraRig(16/9);
    const view=Object.assign(Object.create(BattleView.prototype),{sim,rig,alpha:1,guard,env:{},aurora:true});
    for(const s of sim.ships.filter(s=>s.groundVariant)){
      view.watchGuard(s.id);
      expect(view.watchedGuardId).toBe(s.id);
      expect(view.streetSubject.streetHeight).toBe(true);
      expect(rig.camera.position.y).toBeGreaterThan(.014);
      expect(rig.camera.position.y).toBeLessThan(.17);
      expect(rig.focus.y).toBeLessThan(s.pos.y*KM);
      expect(rig.distance).toBeCloseTo(1.16*s.lengthKm*KM,5);
    }
    view.watchGuard(sim.ships.find(s=>!s.groundVariant&&s.fleetId==='sol-rover')!.id);
    expect(view.streetSubject.streetHeight).toBe(false);
    guard.dispose();
  });
});
