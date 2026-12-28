import { expect, it } from 'vitest';
import { InstancedBufferGeometry, Mesh, PerspectiveCamera, Vector3 } from 'three';
import { instantiateShip, type BuiltShip } from '@/rendering/ships';
import { collapseWalker, poseWalker } from '@/rendering/surfaceWalker';
import { SurfaceFX } from '@/rendering/surfaceFX';
import { walkerBeat, walkerBeatSeconds, walkerFoot } from '@/rendering/stride';

/** Identify contact by the actual lowest vertex of each visible claw. */
function feet(built: BuiltShip) {
  const points: Vector3[] = [];
  built.group.updateMatrixWorld();
  built.group.traverseVisible(part => {
    if (!(part instanceof Mesh) || part.name !== 'reaper-claw') return;
    const p = part.geometry.getAttribute('position');
    const v = new Vector3(), low = new Vector3(0, Infinity, 0);
    for (let i = 0; i < p.count; i++) {
      v.fromBufferAttribute(p, i).applyMatrix4(part.matrixWorld);
      if (v.y < low.y) low.copy(v);
    }
    points.push(low);
  });
  return points.slice(-4);
}

it.each(['reaper_capital', 'reaper_destroyer'] as const)('%s transfers its weight between planted pairs without sliding', role => {
  const built = instantiateShip(role);
  const heading = { x: .6, y: 0, z: -.8 };
  const speed = role === 'reaper_capital' ? .018 : .024;
  const vel = {x: heading.x * speed, y: 0, z: heading.z * speed};
  const ship = {role, id: 'ground-1', vel, heading, prevHeading: heading};
  const period = walkerBeatSeconds(ship);
  const at = (beat: number) => {
    const t = (beat - walkerBeat(ship, 0)) * period;
    built.group.position.set(-15 + t * vel.x * 10, built.lengthUnits * .44, t * vel.z * 10);
    poseWalker(ship, built, t, 1);
    return feet(built);
  };
  const strike = at(2), swing = at(2.58), opposite = at(3), returnSwing = at(3.58);
  expect(strike).toHaveLength(4);
  const pinned = (p: Vector3) => Math.abs(p.y) < .0001;
  expect(strike.every(pinned)).toBe(true);
  expect(opposite.every(pinned)).toBe(true);
  expect(swing.filter(pinned)).toHaveLength(2);
  expect(returnSwing.filter(pinned)).toHaveLength(2);
  for (let i = 0; i < 4; i++) {
    const support = pinned(swing[i]);
    expect(pinned(returnSwing[i])).toBe(!support);
    const delta = support ? strike[i].distanceTo(swing[i]) : opposite[i].distanceTo(returnSwing[i]);
    expect(delta).toBeLessThan(.0002);
    expect((support ? returnSwing[i] : swing[i]).y).toBeGreaterThan(built.lengthUnits * .03);
  }
  expect(built.group.scale.toArray()).toEqual([1, 1, 1]);
});

it.each([['reaper_capital',-1.25],['reaper_destroyer',-1.25],['reaper_destroyer',0]] as const)('%s toes at x=%s follow the city collision solver across the stride and stay stable on pause', (role,x) => {
  const built = instantiateShip(role);
  const heading = { x: 0, y: 0, z: -1 };
  const vel = { x: 0, y: 0, z: role === 'reaper_destroyer' ? -.024 : -.018 };
  const ship = { role, id:'shore', vel, heading, prevHeading:heading, pos:{x,y:0,z:0}, lengthKm:built.lengthUnits/10 };
  const period = walkerBeatSeconds(ship);
  const expected = new Vector3();
  let worst = 0;
  for(let i=0;i<=64;i++) {
    const time=i*period/32;
    ship.pos.z=1.5+time*vel.z;
    built.group.position.set(10*ship.pos.x,built.lengthUnits*.44,10*ship.pos.z);
    poseWalker(ship,built,time,1);
    const points=feet(built);
    if(x===0) expect(points.filter(p=>p.y<=-.045).length).toBeGreaterThanOrEqual(2);
    for(let j=0;j<4;j++) {
      walkerFoot(ship,time,j%2?-1:1,j>=2,expected);
      worst=Math.max(worst,points[j].distanceTo(expected)/built.lengthUnits);
    }
    const before=built.group.position.clone();
    poseWalker(ship,built,time,1);
    expect(built.group.position).toEqual(before);
  }
  expect(worst).toBeLessThan(.002);
});

it('a failing giant buckles, then topples away from the inlet without drifting on pause', () => {
  const built = instantiateShip('reaper_capital');
  const heading = { x: 0, y: 0, z: -1 };
  const ship = { role: 'reaper_capital' as const, id: 'fall', heading, prevHeading: heading, vel: { x: 0, y: 0, z: -.018 } };
  const body = built.group;
  body.position.set(-12.5, built.lengthUnits * .44, 12);
  poseWalker(ship, built, 2, 1);
  const start = body.position.clone();
  collapseWalker(built, .4);
  expect(body.position.y).toBeLessThan(start.y);
  expect(body.position.y).toBeGreaterThan(start.y * .7);
  collapseWalker(built, 1);
  expect(body.position.y).toBeLessThan(start.y * .3);
  expect(body.position.x).toBeCloseTo(start.x - .24 * built.lengthUnits);
  const hit = body.position.clone(), rotation = body.quaternion.clone();
  collapseWalker(built, 1);
  expect(body.position).toEqual(hit);
  expect(body.quaternion.equals(rotation)).toBe(true);
  expect(feet(built).every(p => Number.isFinite(p.length()))).toBe(true);
});

it.each([[-12,3],[0,4]])('collapse at x=%s throws up debris or spray without creating a beam', (x,kind) => {
  const fx = new SurfaceFX(false, false);
  const camera = new PerspectiveCamera();
  fx.collapse(new Vector3(x,0,11),1,23);
  fx.update(23.5,camera,[]);
  expect(fx.group.children).toHaveLength(2);
  const [dust,fire] = fx.group.children.map(m => (m as Mesh<InstancedBufferGeometry>).geometry);
  expect(dust.instanceCount).toBeGreaterThan(0);
  const layers = Array.from({length:fire.instanceCount}, (_,i) => fire.getAttribute('b').getW(i));
  expect(layers).toContain(kind);
  expect(layers).not.toContain(2);
  fx.update(35,camera,[]);
  expect(dust.instanceCount + fire.instanceCount).toBe(0);
  fx.dispose();
});
