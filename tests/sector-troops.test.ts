import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, PerspectiveCamera, Vector3 } from 'three';
import { SectorTroops } from '@/rendering/sectorTroops';
import type { ShipState } from '@/simulation/types';

function team(n:number,z=0):ShipState{
  return {id:'squad-'+n, fleetId:'van-infantry', alive:true, escaped:false,
    pos:{x:0,y:.00125,z}, heading:{x:0,y:0,z:1}} as ShipState;
}
const camera=new PerspectiveCamera(55,16/9,.001,1000);
const aim=(z:number,direction=1)=>{
  camera.position.set(0,.018,z);
  camera.lookAt(0,.013,z+direction);
  return camera;
};

describe('Marine positions',()=>{
  it('uses real metre proportions with four equipped marines in a single instanced team',()=>{
    const squad=team(0);
    const troops=new SectorTroops([squad]);
    troops.update(0,aim(-.18),[squad]);
    const [cover,bodies]=troops.group.children as InstancedMesh[];
    expect(troops.group.children).toHaveLength(2);
    expect(bodies.count).toBe(1);
    expect(cover.count).toBe(1);
    const geometry=bodies.geometry;
    const positions=geometry.getAttribute('position');
    const joints=geometry.getAttribute('joint');
    const heights=new Map<number,number>();
    for(let i=0;i<positions.count;i++){
      const x=joints.getY(i);
      const y=positions.getY(i)-(joints.getX(i)>1.5?joints.getW(i):0);
      heights.set(x,Math.max(heights.get(x)??0,y));
    }
    expect(heights.size).toBe(4);
    expect(Math.max(...heights.values())).toBeCloseTo(1.85,2);
    expect(Math.min(...heights.values())).toBeLessThan(1.5);
    expect(geometry.index!.count/3).toBeLessThan(26000);
    const matrix=new Matrix4();
    bodies.getMatrixAt(0,matrix);
    expect(new Vector3().setFromMatrixScale(matrix).y).toBeCloseTo(.01,6);
    troops.dispose();
    expect(troops.group.children).toHaveLength(0);
  });

  it('limits the nearby budget, drops the figures at range and culls the whole position behind the eye',()=>{
    const ships=Array.from({length:6},(_,i)=>team(i,.01*i));
    const troops=new SectorTroops(ships);
    const [cover,bodies]=troops.group.children as InstancedMesh[];
    troops.update(0,aim(-.2),ships);
    expect(cover.count).toBe(6);
    expect(bodies.count).toBe(4);
    troops.update(1,aim(-2.3),ships);
    expect(cover.visible).toBe(true);
    expect(bodies.visible).toBe(false);
    troops.update(2,aim(-20),ships);
    expect(troops.group.visible).toBe(false);
    troops.update(3,aim(-.2,-1),ships);
    expect(troops.group.visible).toBe(false);
    troops.dispose();
  });

  it('traverses with the squad gun, records recoil on simulation time and leaves disabled walls after a loss',()=>{
    const squad=team(1);
    const troops=new SectorTroops([squad]);
    const idle=troops.fire(squad,1)!;
    expect(idle.y).toBeCloseTo(.0146,4);
    expect(idle.z).toBeGreaterThan(.01);
    squad.heading={x:0,y:1,z:0};
    const high=troops.fire(squad,1)!;
    expect(high.y).toBeGreaterThan(idle.y);
    troops.update(1.05,aim(-.14),[squad]);
    const [cover,bodies]=troops.group.children as InstancedMesh[];
    const command=bodies.geometry.getAttribute('command');
    expect(command.getY(0)).toBeCloseTo(1.5);
    expect(command.getZ(0)).toBeCloseTo(.05);
    troops.update(1.05,camera,[squad]);
    expect(command.getZ(0)).toBeCloseTo(.05);
    troops.update(2,camera,[team(2),{...squad,alive:false}]);
    expect(cover.geometry.getAttribute('command').getW(0)).toBe(0);
    expect(bodies.visible).toBe(false);
    expect(troops.fire(team(3),3)).toBeUndefined();
    troops.dispose();
  });

  it('does not draw the parent orbital platform or add positions without an infantry deployment',()=>{
    const other={...team(1),fleetId:'van-guard'};
    const troops=new SectorTroops([other]);
    troops.update(1,aim(-.14),[other]);
    expect(troops.group.visible).toBe(false);
    troops.dispose();
  });
});
