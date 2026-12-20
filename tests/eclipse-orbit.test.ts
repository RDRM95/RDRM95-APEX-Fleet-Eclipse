import { afterEach, describe, expect, it } from 'vitest'
import { DataTexture, Mesh, Points, RedFormat, ShaderMaterial, SphereGeometry } from 'three'
import { configureEclipse } from '@/rendering/eclipse'
import { buildEnvironment, disposeEnvironment, type EnvironmentBuild } from '@/rendering/environment'

const layers = (env: EnvironmentBuild) => {
  const sky = env.skyObjects[0] as Mesh
  const stars = env.skyObjects[1] as Points
  return {
    programs: [sky.material, stars.material, env.planet!.material] as ShaderMaterial[],
    positions: stars.geometry.getAttribute('position'),
    city: (sky.material as ShaderMaterial).uniforms.cityMap.value as DataTexture | null,
  }
}

afterEach(() => configureEclipse(false))

describe('Eclipse orbital rendering', () => {
  it('only enables the orbital shaders on Ultra while preserving the globe and sun geometry', () => {
    configureEclipse(false)
    const ordinary = buildEnvironment('earth_orbit', false, 'ultra')
    configureEclipse(true)
    const enhanced = buildEnvironment('earth_orbit', true, 'ultra')
    const lower = buildEnvironment('earth_orbit', false, 'high')
    try {
      for (const other of [lower, ordinary]) {
        expect(layers(other).city).toBeNull()
        for (const program of layers(other).programs) expect(program.defines.ECLIPSE_ORBIT).toBeUndefined()
      }
      for (const p of layers(enhanced).programs) {
        expect(p.defines.ECLIPSE_ORBIT).toBe('')
        expect(p.defines.HDR_SCENE).toBe('')
      }
      expect(layers(enhanced).positions.count).toBeGreaterThan(layers(ordinary).positions.count)
      expect(enhanced.planet!.position).toEqual(ordinary.planet!.position)
      expect((enhanced.planet!.geometry as SphereGeometry).parameters.radius).toBe((ordinary.planet!.geometry as SphereGeometry).parameters.radius)
      expect(enhanced.sunDirection).toEqual(ordinary.sunDirection)
    } finally {
      for (const env of [ordinary, enhanced, lower]) disposeEnvironment(env)
    }
  })

  it('anchors lights to signed geographic coordinates and releases Earth textures independently', () => {
    configureEclipse(true)
    const earth = buildEnvironment('earth_orbit', false, 'ultra')
    const other = buildEnvironment('palaven_orbit', false, 'ultra')
    const next = buildEnvironment('earth_orbit', false, 'ultra')
    const texture = layers(earth).city!
    const second = layers(next).city!
    expect(layers(other).city).toBeNull()
    expect(texture !== second).toBe(true)
    expect(texture.image.data === second.image.data).toBe(true)
    expect(texture.format).toBe(RedFormat)
    expect(texture.flipY).toBe(false)
    const { width, height, data } = texture.image
    const lightAt = (lon: number, lat: number) => {
      const x = Math.floor((lon + 180) / 360 * width)
      const y = Math.floor((lat + 90) / 180 * height)
      return (data as Uint8Array)[y * width + x]
    }
    expect(lightAt(12.5, 41.9)).toBeGreaterThan(0) // Rome
    expect(lightAt(-74, 40.7)).toBeGreaterThan(0) // New York
    expect(lightAt(151.2, -33.9)).toBeGreaterThan(0) // Sydney
    expect(lightAt(-145, 5)).toBe(0) // open Pacific
    let released = 0
    texture.addEventListener('dispose', () => { released++ })
    disposeEnvironment(next)
    disposeEnvironment(other)
    expect(released).toBe(0)
    disposeEnvironment(earth)
    expect(released).toBe(1)
  })
})
