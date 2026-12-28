import { describe, expect, it, vi } from 'vitest';
import { Raycaster, Vector3 } from 'three';
import { BattleView } from '@/rendering/battleView';
import { CameraRig } from '@/rendering/cameras';
import { KM } from '@/rendering/geometry';
import { VancouverCity } from '@/rendering/vancouverCity';
import { GUARD_SITES, GUARD_SPECS, type GuardKind } from '@/simulation/homeGuard';

function scene(kind: GuardKind, lunar = false) {
  const rig = new CameraRig(16/9);
  const spec = GUARD_SPECS[kind];
  const pos = { x: -.84, y: spec.pivotKm - (lunar ? 42 : 0), z: -.24 };
  const ship = {
    id: 'watched', fleetId: 'sol-' + kind, classId: 'alliance_defence_platform',
    alive: true, escaped: false, pos, prevPos: {...pos}, lengthKm: spec.lengthKm,
    heading:{x: .3, y: .5, z: 1}, weapons: [{}],
  };
  const guard = { fire: vi.fn(() => new Vector3().copy(ship.pos).multiplyScalar(KM)) };
  const effects = { muzzleFlash:vi.fn(), lanceDischarge:vi.fn(), explosion:vi.fn() };
  const view = Object.assign(Object.create(BattleView.prototype), {
    sim: {ships:[ship], getShip: (id:string) => id === ship.id ? ship : undefined, rules:{special:{}}},
    rig, alpha:.5, guard, env:lunar ? {ground:{}} : {}, aurora:!lunar, effects,
    tmpA:new Vector3(), tmpC:new Vector3(), visuals:new Map(), settings:{}, selectedIds:new Set(),
  });
  return { view, rig, ship, effects, guard };
}

describe('surface unit closeups', () => {
  it('keeps the inlet beneath the harbour and clear of every guard site', () => {
    const city = new VancouverCity('low');
    const inlet = city.group.getObjectByName('Burrard Inlet')!;
    const ray = new Raycaster(new Vector3(0,1,0), new Vector3(0,-1,0));
    expect(ray.intersectObject(inlet)[0].point.y).toBeCloseTo(-.045);
    for (const site of Object.values(GUARD_SITES).flat()) {
      ray.ray.origin.set(site.x * KM, 1, site.z * KM);
      expect(ray.intersectObject(inlet)).toHaveLength(0);
    }
    city.dispose();
  });

  it.each([false,true])('follows interpolation with manual orbit and zoom on lunar = %s', lunar => {
    const { view, rig, ship } = scene('rover',lunar);
    view.watchGuard(ship.id);
    const start = rig.camera.position.clone(), distance = rig.distance;
    rig.update(.05,{fleetCentre:rig.focus});
    expect(rig.camera.near).toBeLessThan(ship.lengthKm * KM * .1);
    expect(rig.camera.position.y).toBeGreaterThan(lunar ? -420 : .16);
    ship.pos.z += .06;
    view.followStreet(.5);
    expect(view.watchedGuardId).toBe(ship.id);
    expect(rig.camera.position.z - start.z).toBeCloseTo(.03 * KM);
    expect(rig.focus.z - ship.prevPos.z * KM).toBeCloseTo(.03 * KM);
    rig.zoom(-100);
    expect(rig.distance).toBeLessThan(distance);
    rig.yaw += .33;
    view.followStreet(.75);
    expect(view.watchedGuardId).toBe(ship.id);
    rig.pan(3,0);
    view.followStreet(.8);
    expect(view.watchedGuardId).toBeUndefined();
    expect(rig.surfaceOrbitMin).toBeUndefined();
  });

  it('allows both existing tiers and releases the subject on camera change, loss or retreat', () => {
    for (const lunar of [false,true]) {
      const { view, rig, ship } = scene('artillery',lunar);
      ship.fleetId = lunar ? 'terra' : 'van-grid';
      ship.classId = lunar ? 'alliance_teraton_gun' : 'alliance_defence_platform';
      ship.lengthKm = lunar ? 8.4 : .42;
      view.watchGuard(ship.id);
      expect(view.watchedGuardId).toBe(ship.id);
      rig.setMode('free');
      expect(view.watchedGuardId).toBeUndefined();
      view.watchGuard(ship.id);
      ship.escaped = true;
      expect(view.watchedGuardId).toBeUndefined();
      ship.escaped = false;
      ship.alive = false;
      view.followStreet(1);
      view.watchGuard(ship.id);
      expect(view.watchedGuardId).toBeUndefined();
    }
  });

  it.each(Object.keys(GUARD_SPECS) as GuardKind[])('uses real %s dimensions for closeups, releases and destruction', kind => {
    const { view, rig, ship, effects, guard } = scene(kind);
    view.watchGuard(ship.id);
    const length = ship.lengthKm * KM;
    expect(rig.distance).toBeGreaterThan(length);
    expect(rig.distance).toBeLessThan(length * 2);
    expect(view.renderedLength(ship)).toBeCloseTo(length);
    view.eventQueue = [{type:'weapon_fired',t:1,shipId:ship.id,weaponIndex:0}];
    view.processEvents();
    expect(guard.fire).toHaveBeenCalledWith(ship,1);
    expect(effects.muzzleFlash.mock.calls.length + effects.lanceDischarge.mock.calls.length).toBe(1);
    view.selectedIds.add(ship.id);
    ship.alive = false;
    view.eventQueue = [{type:'ship_destroyed',t:2,shipId:ship.id}];
    view.processEvents();
    expect(effects.explosion.mock.calls[0][1]).toBeCloseTo(length);
    expect(view.watchedGuardId).toBeUndefined();
    expect(view.selectedIds.has(ship.id)).toBe(false);
  });
});
