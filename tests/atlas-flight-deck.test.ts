import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { Rng } from '@/core/rng';
import { CameraRig } from '@/rendering/cameras';
import { planCoverage } from '@/rendering/director';
import { VolumePlot } from '@/rendering/interior/volumePlot';
import { FlightScan, relation } from '@/ui/flightContacts';
import { buildCustomBattle } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';

function encounter() {
  const { ships } = new BattleSimulation(buildCustomBattle({
    seed: 5, rulesId: 'multiverse_crossover', environment: 'earth_orbit', startingDistanceKm: 35,
    sideA: { faction: 'alliance', name: 'Alliance', formation: 'line_abreast', counts: { alliance_fighter: 12, alliance_cruiser: 1 } },
    sideB: { faction: 'cerberus', name: 'Cerberus', formation: 'line_abreast', counts: { cerberus_fighter: 12, cerberus_cruiser: 1 } },
  }));
  return ships;
}

describe('flight deck and automatic camera', () => {
  it('reads allegiance from the cockpit and keeps each IFF channel independent in a large fight', () => {
    const ships = encounter();
    const b = ships.filter(s => s.role === 'fighter' && s.side === 'B');
    const pilot = b[0], foe = ships.find(s => s.side === 'A')!;
    expect(relation(pilot,b[1])).toBe('wing');
    expect(relation(pilot,b[9])).toBe('ally');
    expect(relation(pilot,foe)).toBe('enemy');
    const swarm = [...ships,...Array.from({length:12351},(_,i)=>({...foe,id:'far-'+i,pos:{x:20+i,y:200,z:0}}))];
    const scan = new FlightScan();
    const first = scan.sample(pilot,swarm,0);
    expect(first.wing.ids.length).toBe(3);
    expect(first.ally.ids).toHaveLength(8);
    expect(first.enemy.ids).toHaveLength(12);
    expect(first.wing.ids).not.toContain(pilot.id);
    scan.sample(pilot,swarm,40);
    expect(scan.scanned).toBe(0);
    b[1].escaped = true;
    let next=first;
    for(let i=0; i<14; ++i) {
      next = scan.sample(pilot,swarm,160+i);
      expect(scan.scanned).toBeLessThanOrEqual(1024);
    }
    expect(next.wing.ids).not.toContain(b[1].id);
    expect(scan.sample(foe,swarm,176).enemy.ids).toContain(pilot.id);
  });

  it('intercuts three close rigs, can watch fighter-only battles and ignores departed ships', () => {
    const ships = encounter(), rng = new Rng('deck');
    const before = JSON.stringify(ships);
    const picks = [1,3,5].map(count=>planCoverage(ships,rng,{count})!);
    expect(picks.map(p=>p.staging)).toEqual(['wing','keel','reverse']);
    expect(ships.find(s=>s.id===picks[0].fromId)?.role).toBe('fighter');
    expect(JSON.stringify(ships)).toBe(before);
    const fighters = ships.filter(s=>s.role==='fighter');
    for (const s of fighters.slice(1)) s.escaped = true;
    for (let count=0; count<8; count++) expect(planCoverage(fighters,rng,{count})?.fromId).toBe(fighters[0].id);
    fighters[0].rearmTimer = 4;
    expect(planCoverage(fighters,rng,{count:1})).toBeUndefined();
    const rig = new CameraRig(16/9);
    rig.setMode('cinematic');
    const v = (z=0)=>new THREE.Vector3(0,0,z);
    for(const [shot,p] of picks.entries()) {
      for (let i=0; i<=100; i++) {
        const from = {id:p.fromId,position:v(i*3),size:shot === 0 ? .33 : 12,heading:v(1),velocity:v(3)};
        rig.update(.05,{fleetCentre:v(),cinematic:{from,shot,age:p.hold*i/100,move:{kind:p.move,staging:p.staging,side:p.side,hold:p.hold}}});
        rig.camera.updateMatrixWorld(true);
        const centre = from.position.clone().project(rig.camera);
        expect(Math.abs(centre.x)+Math.abs(centre.y)).toBeLessThan(.75);
        expect(centre.z).toBeLessThan(1);
        expect(rig.camera.position.distanceTo(from.position)).toBeGreaterThan(.75*from.size);
      }
    }
  });

  it('reuses the bridge projector buffer and reserves the target when crowded', () => {
    const plot = new VolumePlot();
    const g = plot.lines.geometry;
    const point = {weight:2 as const,x:0,y:0,lift:.1,friend:true,target:false};
    const fleet = Array(220).fill(point);
    plot.paint(fleet,0x55dcee,1);
    const full=g.drawRange.count;
    plot.paint([...fleet,{...point,friend:false,target:true,lift:5}],0x55dcee,1);
    expect(g.drawRange.count).toBeGreaterThan(full);
    expect(g.drawRange.count).toBeLessThan(1024);
    expect(g).toBe(plot.lines.geometry);
    plot.dispose();
  });
});
