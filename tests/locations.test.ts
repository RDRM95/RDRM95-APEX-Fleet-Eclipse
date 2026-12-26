import { Mesh, Quaternion, Vector3, type ShaderMaterial, type SphereGeometry } from 'three';
import { describe, expect, it } from 'vitest';
import { battleLocation, isLocation, LOCATIONS, locationIds } from '@/rendering/locations';
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment';
import { buildCustomBattle } from '@/scenarios';

describe('orbital location routing', () => {
  it('renders the chosen setting after cloning the configuration to a worker', () => {
    const config = buildCustomBattle({
      environment: 'deep_space', rulesId: 'canon_me3', seed: 43, startingDistanceKm: 70,
      sideA: { name: 'Survey group', faction: 'alliance', formation: 'line_abreast', counts: { alliance_cruiser: 3 } },
      sideB: { name: 'Picket', faction: 'reaper', formation: 'strike_wedge', counts: { collector_cruiser: 2 } },
    });
    expect(locationIds).toHaveLength(20);
    for (const id of locationIds) {
      const clone = structuredClone(config);
      clone.environment = LOCATIONS[id].environment;
      clone.worldState = { ...clone.worldState, orbitalLocation: id };
      const which = battleLocation(clone);
      expect(which).toBe(id);
      const env = buildEnvironment(which, false, 'low');
      expect(env.group.getObjectByName('starfield')).toBeTruthy();
      if (which === 'relay') expect(env.group.getObjectByName('charon-mass-relay')).toBeTruthy();
      if (which === 'citadel') expect(env.group.getObjectByName('citadel')).toBeTruthy();
      if (which === 'collector_base') expect(env.group.getObjectByName('collector-hive')).toBeTruthy();
      if (which === 'dark_space') expect(env.planet).toBeUndefined();
      disposeEnvironment(env);
    }
  });
  it('resolves campaign identifiers, invalid and pre-atlas saves, without changing the scenario', () => {
    for (const [campaignSystem, expected] of [
      ['exodus','eden_prime'], ['horizon','horizon'], ['krogan_dmz','tuchanka'],
      ['tasale','illium'], ['kite_nest','kharshan'], ['pax','noveria'], ['omega','deep_space'],
    ]) {
      expect(battleLocation({ scenarioId: 'campaign', environment: 'deep_space', worldState: { campaignSystem } })).toBe(expected);
    }
    expect(battleLocation({ scenarioId: 'apex_horizon_guard', environment: 'deep_space' })).toBe('horizon');
    expect(battleLocation({ scenarioId: 'custom', environment: 'relay' })).toBe('relay');
    expect(battleLocation({ scenarioId: 'custom', environment: 'relay', worldState: {orbitalLocation:'dark_space'} })).toBe('relay');
    expect(battleLocation({ scenarioId: 'custom', environment: 'deep_space', worldState: {orbitalLocation:'prototype'} })).toBe('deep_space');
    for (const bad of [null, undefined, {}, 'toString', 'constructor','__proto__']) expect(isLocation(bad)).toBe(false);
  });
});

describe('Refuse orbital theatres', () => {
  it.each(['mars_orbit','menae_orbit','arcturus'] as const)('retains %s when launched as a filmed operation', id => {
    expect(battleLocation({scenarioId:'apex-refuse', environment:'deep_space', worldState:{orbitalLocation:id}})).toBe(id);
    expect(battleLocation({scenarioId:'apex-refuse', environment:'relay', worldState:{orbitalLocation:id}})).toBe('relay');
  });

  it('keeps the secondary bodies in world space, with one shared noise texture per system', () => {
    for(const [id,names] of [['mars_orbit',['planet','Phobos']],['menae_orbit',['Menae','Palaven']]] as const){
      const env = buildEnvironment(id,true,'high');
      const [a,b]=names.map(name=>env.group.getObjectByName(name) as Mesh<SphereGeometry,ShaderMaterial>);
      expect(a).toBe(env.planet);
      expect(a.position.distanceTo(b.position)).toBeGreaterThan(a.geometry.parameters.radius+b.geometry.parameters.radius);
      expect(env.skyObjects).not.toContain(a);
      expect(env.skyObjects).not.toContain(b);
      const field=(m:typeof a)=>m.material.uniforms.field?.value ?? m.material.uniforms.noiseMap.value;
      const texture=field(a);
      expect(texture).toBe(field(b));
      let releases=0;
      texture.addEventListener('dispose',()=>releases++);
      if(id==='mars_orbit') {
        b.geometry.computeBoundingBox();
        const size=b.geometry.boundingBox!.getSize(new Vector3());
        expect(size.x).toBeGreaterThan(size.y);
        expect(size.y).toBeGreaterThan(size.z);
      }
      disposeEnvironment(env);
      expect(releases).toBe(1);
    }
  });

  it('keeps the Arcturus spindle fixed and the habitat locked to simulation time in four draws',()=>{
    const env=buildEnvironment('arcturus',true,'ultra');
    try {
      const station=env.group.getObjectByName('Arcturus Station')!;
      const rotor=station.getObjectByName('Habitation torus')!;
      const hub=station.getObjectByName('Fleet command spindle')!;
      const fixed=hub.getWorldQuaternion(new Quaternion());
      const start=rotor.getWorldQuaternion(new Quaternion());
      env.animateLandmark!(22);
      const next=rotor.getWorldQuaternion(new Quaternion());
      expect(next).not.toEqual(start);
      env.animateLandmark!(22);
      expect(rotor.getWorldQuaternion(new Quaternion())).toEqual(next);
      env.animateLandmark!(0);
      expect(rotor.getWorldQuaternion(new Quaternion())).toEqual(start);
      expect(hub.getWorldQuaternion(new Quaternion())).toEqual(fixed);
      let calls=0;
      station.traverse(node=>{ if(node instanceof Mesh) calls++; });
      expect(calls).toBe(4);
    } finally { disposeEnvironment(env); }
  });
});
