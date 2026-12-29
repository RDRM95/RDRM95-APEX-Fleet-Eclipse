import * as T from 'three';
import { describe, expect, it } from 'vitest';
import { AllianceCanopy } from '@/rendering/interior/canopy';
import { canopyPitch } from '@/rendering/cockpit';
import { modeBrief, modeGroups, modeName } from '@/ui/battleModes';
import { makeCustom, PRESETS, REAPER_HARDCORE } from '@/timelines/presets';

describe('Alliance fighter seat',()=>{
  it('keeps a clear forward view across aspects, in two static batches',()=>{
    const seat = new AllianceCanopy(null), camera = new T.PerspectiveCamera(66);
    const ray = new T.Raycaster();
    expect(seat.shell.children).toHaveLength(2);
    const initial = seat.shell.children.slice();
    for(const aspect of [1, 4/3, 16/9, 21/9]){
      camera.aspect=aspect;
      seat.update(camera,0,0,new T.Vector3(1,0,0));
      seat.scene.updateMatrixWorld(true);
      seat.camera.updateMatrixWorld();
      for(const x of [-.42,0,.42]) for(const y of [-.38,0,.38]){
        ray.setFromCamera(new T.Vector2(x,y),seat.camera);
        expect(ray.intersectObject(seat.shell)).toHaveLength(0);
      }
    }
    const pitch = canopyPitch(.9,-.5);
    expect(pitch).toBeGreaterThan(-.5);
    seat.update(camera,.9,pitch,new T.Vector3(1,0,0));
    expect(seat.camera.rotation.y).toBeCloseTo(-.9);
    expect(seat.camera.rotation.x).toBeCloseTo(pitch);
    expect(seat.shell.children[0]).toBe(initial[0]);
    expect(seat.shell.children[1]).toBe(initial[1]);
    seat.dispose();
  });
});

describe('Battle rules',()=>{
  it('keeps all preset IDs selectable once and keeps saved names intact',()=>{
    const custom=makeCustom();
    custom.name='Fleet test';
    const all=[...PRESETS,custom];
    const groups=modeGroups(all);
    expect(groups[0].rules.map(modeName)).toEqual(['Prime APEX','Reaper Annihilation','Mass Effect 3']);
    expect(groups.flatMap(g=>g.rules.map(r=>r.id)).sort()).toEqual(all.map(r=>r.id).sort());
    expect(modeName(custom)).toBe('Fleet test');
    for (const r of all) expect(modeName(r)+' '+modeBrief(r)).not.toMatch(/\bAU\b/);
    expect(modeBrief(REAPER_HARDCORE,true)).toContain('finite');
    expect(modeBrief(REAPER_HARDCORE)).toContain('replenish');
  });
});
