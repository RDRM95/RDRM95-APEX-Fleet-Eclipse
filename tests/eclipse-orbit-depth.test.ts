import {afterEach,describe,expect,it} from 'vitest'
import {Mesh,Points,ShaderMaterial,Vector3} from 'three'
import {configureEclipse} from '@/rendering/eclipse'
import {buildEnvironment,disposeEnvironment} from '@/rendering/environment'
import {scattering,stellarBearing} from '@/rendering/orbit/depth'

afterEach(()=>configureEclipse(false))

describe('orbital depth',()=>{
  it('keeps airless satellites free of luminous atmosphere and scales the remaining limbs',()=>{
    for(const region of [3,16,20]) expect(scattering(region).length()).toBe(0)
    expect(scattering(17).y).toBeLessThan(scattering(0).y)
    expect(scattering(5).x).toBeGreaterThan(scattering(4).x)
    for(const site of ['luna','charon','mars','earth','saturn','jupiter']){
      const env=buildEnvironment('earth_orbit',false,'high',{system_site:site})
      try {
        const sky=env.skyObjects[0] as Mesh
        const skyUniforms=(sky.material as ShaderMaterial).uniforms
        const surface=(env.planet!.material as ShaderMaterial).uniforms
        expect(surface.shell).toBe(skyUniforms.shell)
        expect(surface.shell.value.y===0).toBe(site==='luna'||site==='charon')
        expect(surface.cluster.value).toEqual(stellarBearing(0))
      } finally { disposeEnvironment(env) }
    }
  })

  it('keeps the young stellar population aligned with its gas cloud without adding points or passes',()=>{
    configureEclipse(true)
    for(const [tier,count] of [['low',12500],['medium',25000],['high',42000],['ultra',92500]] as const){
      const env=buildEnvironment('deep_space',false,tier)
      try {
        expect(env.group.children).toHaveLength(2)
        const sky=env.skyObjects[0] as Mesh
        const stars=env.skyObjects[1] as Points
        const cluster=(sky.material as ShaderMaterial).uniforms.cluster.value as Vector3
        expect(cluster).toEqual(stellarBearing(6))
        const attr=stars.geometry.getAttribute('position')
        expect(attr.count).toBe(count)
        const tmp=new Vector3()
        let near=0,opposite=0,unitError=0
        for(let i=0;i<count;i++){
          tmp.fromBufferAttribute(attr,i)
          unitError=Math.max(unitError,Math.abs(1-tmp.length()))
          const dot=tmp.dot(cluster)
          if(dot>.995)near++
          if(dot<-.995)opposite++
        }
        expect(unitError).toBeLessThan(1e-6)
        expect(near).toBeGreaterThan(2*opposite)
      } finally { disposeEnvironment(env) }
    }
    expect(stellarBearing(8).length()).toBe(0)
    expect(stellarBearing(9).length()).toBe(0)
    expect(stellarBearing(7)).not.toEqual(stellarBearing(6))
  })
})
