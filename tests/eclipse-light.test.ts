import {describe,it,expect} from 'vitest';
import * as T from 'three';
import {battleDensity} from '@/rendering/eclipse';
import {orbitalLight, solarHull} from '@/rendering/eclipseLight';
import {hdrSamples} from '@/rendering/eclipseDepth';

describe('Eclipse optics', () => {
  it('keeps 4K native by default, and caps only the requested increase',()=>{
    expect(battleDensity(1,undefined,3840,2160,16384)).toBe(1);
    expect(battleDensity(2,1.5,1920,1080,16384)).toBe(3);
    expect(battleDensity(1,1.5,3840,2160,16384)).toBe(1.5);
    expect(battleDensity(1,1.5,7680,4320,16384)).toBe(1);
    expect(battleDensity(1,Infinity,1920,1080,8192)).toBe(1);
    expect(battleDensity(1,1.25,3840,2160,4096)).toBeCloseTo(4096/3840);
  });
  it('selects an MSAA count supported by both depth and HDR buffers',()=>{
    const device=(colour:number[],depth:number[])=>({getContext:()=>({
      RGBA16F:1,DEPTH_COMPONENT24:2,getInternalformatParameter:(_:unknown,f:number)=>f===1?colour:depth
    })}) as unknown as T.WebGLRenderer;
    expect(hdrSamples(device([8,4,2],[4,2]),8)).toBe(4);
    expect(hdrSamples(device([8,4,2],[4,2]),2)).toBe(2);
    expect(hdrSamples(device([4],[2]),4)).toBe(0);
  });
  it('dims the sun inside the apparent disk and lights the hemisphere facing a bright world',()=>{
    expect(orbitalLight(1,2,1)).toEqual({sunlight:1,bounce:.25});
    expect(orbitalLight(1,2,-1).sunlight).toBe(0);
    expect(orbitalLight(1,2,-1).bounce).toBeCloseTo(0);
    expect(orbitalLight(1,2,-Math.sqrt(.75)).sunlight).toBeCloseTo(.5);
    expect(orbitalLight(1,4,1).bounce).toBeCloseTo(.0625);
    expect(orbitalLight(0,0,0)).toEqual({sunlight:1,bounce:0});
  });
  it('only opaque ship geometry can cast a shadow',()=>{
    const hull = new T.Group();
    const plate = new T.Mesh(new T.BoxGeometry(),new T.MeshStandardMaterial());
    const glass = new T.Mesh(plate.geometry,new T.MeshStandardMaterial({transparent:true}));
    const flare = new T.Sprite();
    hull.add(plate,glass,flare);
    solarHull(hull);
    expect([plate.castShadow,plate.receiveShadow,glass.castShadow,flare.castShadow]).toEqual([true,true,false,false]);
  });
});
