import { describe, expect, it } from 'vitest';
import { Vector3, type Group } from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import { getShipTemplate, instantiateShip } from '@/rendering/ships';
import { shipyardPose } from '@/ui/shipyardPose';

function snapshot(group: Group) {
  const state: unknown[] = [];
  group.traverse(node => {
    state.push([node.visible, node.position.toArray(), node.quaternion.toArray(), node.scale.toArray(),
      node.userData.open]);
  });
  return state;
}

describe('Shipyard articulation', () => {
  it('only exposes controls for ships with actual hinged limbs and an aperture', () => {
    for (const id of ['collector_cruiser', 'reaper_transport', 'reaper_processor', 'reaper_oculus', 'alliance_frigate']) {
      expect(shipyardPose(instantiateShip(id).group, SHIP_CLASSES[id]), id).toBeUndefined();
    }
  });

  it.each(['reaper_capital', 'reaper_destroyer', 'harbinger', 'reaper_ascendant', 'axiom_warden', 'axiom_ancient'])(
    '%s keeps static portraits intact and animates only the selected instance', id => {
      const template = getShipTemplate(id).group;
      const source = snapshot(template);
      const root = instantiateShip(id).group;
      const rest = snapshot(root);
      const pose = shipyardPose(root, SHIP_CLASSES[id])!;
      expect(pose.advance(.1, false)).toBe(false);
      expect(pose.envelope).toBeUndefined();
      expect(snapshot(root)).toEqual(rest);
      pose.set('travel');
      expect(pose.advance(.1, true)).toBe(false);
      const travel = snapshot(root);
      expect(travel).not.toEqual(rest);
      const hinges = pose.rig.shoulders.map(j => j.quaternion.clone());
      pose.set('combat');
      expect(pose.advance(.1, true)).toBe(false);
      pose.rig.shoulders.forEach((part, i) => expect(part.quaternion.angleTo(hinges[i])).toBeGreaterThan(.16));
      expect(pose.charge).toBe(0);
      pose.set('charge');
      expect(pose.advance(.1, true)).toBe(false);
      expect(pose.charge).toBe(1);
      expect(pose.rig.shutters.every(part => part.userData.open === .78)).toBe(true);
      const charged = snapshot(root);
      expect(pose.advance(10, true)).toBe(false);
      expect(snapshot(root)).toEqual(charged);
      expect(pose.envelope!.length).toBeGreaterThan(0);
      expect(pose.envelope!.every(Number.isFinite)).toBe(true);
      pose.set('static');
      expect(pose.advance(0, true)).toBe(false);
      expect(pose.charge).toBe(0);
      expect(pose.framing).toBe(0);
      expect(snapshot(root)).toEqual(rest);
      expect(snapshot(template)).toEqual(source);
    },
  );

  it('allows a transition to reverse smoothly and settles exactly at rest', () => {
    const id = 'reaper_capital', root = instantiateShip(id).group;
    const rest = snapshot(root);
    const pose = shipyardPose(root, SHIP_CLASSES[id])!;
    const joint = pose.rig.shoulders[0], origin = joint.quaternion.clone();
    pose.set('charge');
    expect(joint.quaternion.angleTo(origin)).toBeLessThan(1e-6);
    for (let i = 0; i < 10; i++) expect(pose.advance(.08, false)).toBe(true);
    expect(pose.charge).toBeGreaterThan(0);
    expect(pose.charge).toBeLessThan(1);
    const intermediate = joint.quaternion.clone();
    expect(intermediate.angleTo(origin)).toBeGreaterThan(.02);
    pose.set('travel');
    expect(joint.quaternion.angleTo(intermediate)).toBeLessThan(1e-6);
    for (let i = 0; i < 22; i++) pose.advance(.1, false);
    expect(pose.charge).toBe(0);
    const active = joint.quaternion.clone();
    for (let i = 0; i < 10; i++) pose.advance(.1, false);
    expect(active.angleTo(joint.quaternion)).toBeGreaterThan(.0001);
    expect(root.position).toEqual(new Vector3());
    pose.set('static');
    for (let i = 0; i < 22; i++) pose.advance(.1, false);
    expect(pose.advance(.1, false)).toBe(false);
    expect(snapshot(root)).toEqual(rest);
  });
});
