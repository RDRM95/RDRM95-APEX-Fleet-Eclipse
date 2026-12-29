import { describe, expect, it } from 'vitest';
import { InstancedMesh, Matrix4, PerspectiveCamera } from 'three';
import type { ShipState } from '@/simulation/types';
import { SectorTroops } from '@/rendering/sectorTroops';

function team(i:number,unsc=true):ShipState{
  return {id:'team-'+i,fleetId:'van-infantry',groundVariant:unsc?'unsc':undefined,
    pos:{x:0,y:.00125,z:.02*i},heading:{x:0,y:0,z:1},vel:{x:0,y:0,z:0},
    squadStatus:'cover',alive:true,escaped:false} as ShipState;
}
const view=()=>{
  const camera=new PerspectiveCamera(55,16/9,.001,1000);
  camera.position.set(0,.018,-.23);
  camera.lookAt(0,.013,1);
  return camera;
};
function batch(troops:SectorTroops,name:string){
  return troops.group.getObjectByName(name) as InstancedMesh;
}

describe('Vancouver UNSC Marine uniforms',()=>{
  it('builds four armoured figures and a single distant batch without allocating the Alliance uniform',()=>{
    const squad=team(0);
    const troops=new SectorTroops([squad]);
    troops.update(0,view(),[squad]);
    expect(troops.group.children).toHaveLength(3);
    const close=batch(troops,'UNSC Fireteams');
    const distant=batch(troops,'UNSC Marching column');
    expect(close.count).toBe(1);
    expect(distant.count).toBe(0);
    expect(close.geometry.index!.count/3).toBeLessThan(26000);
    expect(distant.geometry.index!.count/3).toBeLessThan(1000);
    const coat=close.geometry.getAttribute('coat'),joint=close.geometry.getAttribute('joint');
    const position=close.geometry.getAttribute('position');
    const heights=new Map<number,number>();
    const glass=new Set<number>();
    for(let i=0;i<position.count;i++){
      const id=joint.getY(i);
      const y=position.getY(i)-(joint.getX(i)>1.5?joint.getW(i):0);
      heights.set(id,Math.max(heights.get(id)??0,y));
      if(Math.round(255*coat.getW(i))===128)glass.add(id);
    }
    expect(glass.size).toBe(4);
    expect(heights.size).toBe(4);
    expect(Math.max(...heights.values())).toBeCloseTo(1.85,2);
    expect(Math.min(...heights.values())).toBeLessThan(1.5);
    troops.dispose();
    expect(troops.group.children).toHaveLength(0);
  });

  it('keeps all 48 teams visible at district scale with four shared detail slots and one shield batch',()=>{
    const ships=Array.from({length:48},(_,i)=>{
      const s=team(i,i%2===0);
      s.pos.x=i%2?.01:-.01;
      s.pos.z=.02*Math.floor(i/2);
      return s;
    });
    const troops=new SectorTroops(ships);
    const camera=view();
    const high=batch(troops,'UNSC Fireteams'),other=batch(troops,'Fireteams');
    const low=batch(troops,'UNSC Marching column'),column=batch(troops,'Marching column');
    const shields=batch(troops,'Portable shields');
    const matrix=new Matrix4();
    const watched=ships[6];
    troops.update(.2,camera,ships,1,watched.id);
    expect(troops.group.children).toHaveLength(5);
    expect(shields.count).toBe(48);
    expect(high.count+other.count).toBe(4);
    expect(low.count+high.count).toBe(24);
    expect(column.count+other.count).toBe(24);
    const active=Array.from({length:high.count},(_,i)=>{
      high.getMatrixAt(i,matrix);
      return matrix.elements[14];
    });
    expect(active).toContainEqual(expect.closeTo(10*watched.pos.z,5));
    expect(troops.maxContacts).toBe(16);
    troops.update(1,camera,ships.map(s=>s.groundVariant?{...s,alive:false}:s));
    expect(high.visible||low.visible).toBe(false);
    expect(other.count).toBe(4);
    expect(shields.count).toBe(48);
    troops.dispose();
  });

  it('uses layout order when a worker mirror lacks the variant and follows deployment heading into motion',()=>{
    const ship=team(0,false),camera=view();
    const troops=new SectorTroops([ship],true,{units:[
      {kind:'rover',variant:'covenant',yaw:0,x:1.35,z:.22,group:1},
      {kind:'infantry',variant:'unsc',yaw:Math.PI/2,x:0,z:0,group:1},
    ]});
    const close=batch(troops,'UNSC Fireteams'),walls=batch(troops,'Portable shields');
    troops.update(0,camera,[ship]);
    expect(troops.bearing(ship.id)).toBeCloseTo(Math.PI/2);
    expect(close.count).toBe(1);
    expect(walls.visible).toBe(true);
    const moving={...ship,squadStatus:'moving' as const,vel:{x:0,y:0,z:.006},pos:{...ship.pos,z:.006}};
    troops.update(1,camera,[moving]);
    const motion=close.geometry.getAttribute('motion');
    expect(motion.getX(0)).toBe(1);
    expect(walls.visible).toBe(false);
    troops.update(1.55,camera,[{...moving,squadStatus:'cover'}]);
    expect(motion.getY(0)).toBe(1);
    expect(walls.visible).toBe(true);
    troops.dispose();
  });
});
