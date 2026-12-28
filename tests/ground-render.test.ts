import { describe, expect, it } from 'vitest';
import * as T from 'three';
import { Aurora } from '@/rendering/aurora';
import { CameraRig } from '@/rendering/cameras';
import { HomeGuard } from '@/rendering/homeGuard';
import { SectorTroops } from '@/rendering/sectorTroops';
import { VancouverCity } from '@/rendering/vancouverCity';
import { groundBattle } from '@/scenarios/groundBattle';
import { BattleSimulation } from '@/simulation/battle';
import type { GroundKind, GroundPost } from '@/simulation/groundPlan';
import { GUARD_LABEL } from '@/simulation/homeGuard';

const site=(kind:GroundKind,x:number,z:number,yaw=0):GroundPost=>({kind,x,z,yaw,group:1});
function deploy(units:GroundPost[]){
  const config=groundBattle({version:1,name:'Rendering',seed:42,forces:[0,0,0,0,0,0,1,0],plan:{units,objective:'hold'}});
  const sim=new BattleSimulation(config);
  return {ships:sim.ships,plan:config.groundPlan!};
}

const viewpoint=()=>{
  const camera=new T.PerspectiveCamera(55,16/9,.001,2000);
  camera.position.set(-12.375,.018,.7);
  camera.lookAt(-12.375,.016,.9);
  return camera;
};

describe('Vancouver custom deployment rendering',()=>{
  it('sizes model batches from the roster and preserves the facing of parked armour as weapons train',()=>{
    const rovers=Array.from({length:32},(_,i)=>site('rover',-2.51+.08*(i%16),1+.15*Math.floor(i/16),.97));
    const guns=Array.from({length:12},(_,i)=>site('tower',-2.43+.36*(i%5),-1.68+.38*Math.floor(i/5)));
    const {ships,plan}=deploy([...rovers,...guns]);
    const armour=new HomeGuard('low',false,false,ships,plan);
    const towers=new Aurora(ships);
    const camera=viewpoint();
    const m=new T.Matrix4();
    const rover=ships.find(s=>s.fleetId==='sol-rover')!;
    rover.heading={x:0,y:0,z:1};
    armour.update(1,camera,ships);
    const vehicles=armour.group.getObjectByName(GUARD_LABEL.rover) as T.InstancedMesh;
    const shadow=armour.group.getObjectByName('Ground contact') as T.InstancedMesh;
    expect(vehicles.count).toBe(rovers.length);
    expect(shadow.count).toBe(rovers.length);
    vehicles.getMatrixAt(0,m);
    expect(Math.atan2(m.elements[8],m.elements[10])).toBeCloseTo(.97,5);
    expect(vehicles.geometry.getAttribute('pose').getX(0)).toBeCloseTo(-.97,5);
    expect(towers.group.children).toHaveLength(2);
    for(const mesh of towers.group.children as T.InstancedMesh[]){
      expect(mesh.count).toBe(guns.length);
      mesh.getMatrixAt(11,m);
      expect(m.elements[12]).toBeCloseTo(10*guns[11].x);
      expect(m.elements[14]).toBeCloseTo(10*guns[11].z);
    }
    towers.dispose();
    armour.dispose();
  });

  it('clears custom batteries and the initial infantry parcel while keeping the camera outside installations',()=>{
    const posts=[site('tower',-2.37,1.45),site('hades',2.31,1.32),site('infantry',-1.155,-1.155)];
    const {ships,plan}=deploy(posts);
    const camera=new T.Vector3(-23.7,.018,14.5);
    const city=new VancouverCity('low',false,ships,plan);
    const ray=new T.Raycaster(new T.Vector3(),new T.Vector3(0,-1,0));
    const buildings=city.group.children.filter(m=>m.name==='Downtown buildings');
    expect(buildings.length).toBeGreaterThan(0);
    for(const post of posts){
      ray.ray.origin.set(post.x*10,12,post.z*10);
      expect(ray.intersectObjects(buildings,false)).toHaveLength(0);
    }
    expect(city.clearSight(camera,new T.Vector3(-23.7,6,14.5))).toBe(false);
    expect(city.clearSight(new T.Vector3(-11.55,.018,-11.55),new T.Vector3(-12.375,.018,-11.55))).toBe(true);
    city.dispose();
  });

  it('keeps a painted column visible with four detailed squads and one lower-cost batch',()=>{
    const {ships,plan}=deploy(Array.from({length:48},(_,i)=>site('infantry',-1.2375,.0825+.02*i)));
    const troops=new SectorTroops(ships,false,plan);
    const camera=viewpoint();
    troops.update(0,camera,ships);
    const [walls,detail,column]=troops.group.children as T.InstancedMesh[];
    expect(detail.count).toBe(4);
    expect(column.count).toBeGreaterThan(30);
    expect(column.count+detail.count).toBe(walls.count);
    expect(column.geometry.index!.count/3).toBeLessThan(1000);
    const watched=ships.filter(s=>s.fleetId==='van-infantry')[7];
    troops.update(.5,camera,ships,1,watched.id);
    const m=new T.Matrix4();
    const detailed=Array.from({length:detail.count},(_,i)=>{
      detail.getMatrixAt(i,m);
      return m.elements[14];
    });
    expect(detailed).toHaveLength(4);
    expect(detailed).toContainEqual(expect.closeTo(watched.pos.z*10,5));
    camera.position.y=12;
    troops.update(1,camera,ships);
    expect(troops.group.visible).toBe(false);
    troops.dispose();
  });

  it('tracks interpolated movement through snapshot replacement, packs up and takes cover on simulation time',()=>{
    const {ships,plan}=deploy([site('infantry',-1.2375,.0825,Math.PI/2)]);
    const s=ships.find(s=>s.fleetId==='van-infantry')!;
    const camera=viewpoint();
    const troops=new SectorTroops(ships,false,plan);
    const armour=new HomeGuard('low',false,false,ships,plan,troops);
    const [walls,detail]=troops.group.children as T.InstancedMesh[];
    const motion=detail.geometry.getAttribute('motion');
    const shadows=armour.group.getObjectByName('Ground contact') as T.InstancedMesh;
    troops.update(0,camera,ships);
    expect(troops.bearing(s.id)).toBeCloseTo(Math.PI/2);
    expect(walls.count).toBe(1);
    const shot=troops.fire(s,0)!;
    expect(shot.x).toBeGreaterThan(10*s.pos.x);
    expect(shot.z).toBeGreaterThan(10*s.pos.z+.014);
    const moving={...s,squadStatus:'moving' as const,vel:{x:0,y:0,z:.006},pos:{...s.pos,z:.0885}};
    troops.update(1,camera,[moving],.5);
    armour.update(1,camera,[moving],.5);
    const m=new T.Matrix4();
    detail.getMatrixAt(0,m);
    expect(m.elements[14]).toBeCloseTo(.855,5);
    expect(troops.bearing(s.id)).toBeCloseTo(0);
    expect(walls.count).toBe(0);
    expect(shadows.count).toBe(4);
    expect(motion.getX(0)).toBe(1);
    const phase=motion.getZ(0);
    troops.update(1,camera,[moving],.5);
    expect(motion.getZ(0)).toBe(phase);
    troops.update(1.05,camera,[moving],1);
    expect(motion.getZ(0)).not.toBe(phase);
    const arrived={...moving,squadStatus:'seeking' as const,vel:{x:0,y:0,z:0}};
    troops.update(1.3,camera,[arrived]);
    expect(motion.getY(0)).toBeCloseTo(.5);
    troops.update(1.55,camera,[{...arrived,squadStatus:'cover'}]);
    expect(walls.count).toBe(1);
    expect(motion.getY(0)).toBe(1);
    expect(motion.getX(0)).toBe(0);
    walls.getMatrixAt(0,m);
    expect(m.elements[14]).toBeCloseTo(.885,5);
    troops.update(2,camera,[{...arrived,squadStatus:'exposed'}]);
    expect(detail.count).toBe(1);
    expect(walls.count).toBe(0);
    armour.dispose();
    troops.dispose();
  });

  it('uses a near plane that keeps shoulders and shields in view at minimum squad orbit',()=>{
    const rig=new CameraRig(16/9);
    rig.frameSurface(new T.Vector3(-12,.02,1),new T.Vector3(-12,.014,1.11),.0364);
    rig.zoom(-10000);
    rig.update(.02,{fleetCentre:rig.focus});
    expect(rig.camera.near).toBeLessThan(.003);
  });
});
