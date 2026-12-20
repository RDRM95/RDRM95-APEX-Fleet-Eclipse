import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { describe, expect, it } from 'vitest'
import { MathUtils, ShaderMaterial, Vector3 } from 'three'
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment'
import { earthFrame, globeMapsReady, lunarFrame, moonPosition, secondaryMoonPosition } from '@/rendering/orbit/globe'

describe('orbital charts', () => {
  it('ships the NASA mosaics as published, including their original projections', () => {
    const digest = (name: string) => createHash('sha256')
      .update(readFileSync('src/rendering/orbit/' + name)).digest('hex')
    expect(digest('earth.jpg')).toBe('3dd0e487d9cc0fe5fd85c3912c3782473bd50efd9ac1b5b7edf74b3733ca18b1')
    expect(digest('luna.jpg')).toBe('f7130a1822681fa7512d7dcfd40db8c10b9ba4f06777910348698260ed7a2170')
  })

  it('places the Mediterranean under both opening bearings without mirroring the surface', () => {
    for (const portrait of [true, false]) {
      const anchor = portrait ? new Vector3(-.75345,.65427,-.06518) : new Vector3(.36995,.89874,-.23539)
      const frame = earthFrame(portrait)
      const n = anchor.normalize().applyMatrix3(frame)
      expect(frame.determinant()).toBeCloseTo(1, 8)
      expect(MathUtils.radToDeg(Math.atan2(n.x,n.z))).toBeCloseTo(15, 5)
      expect(MathUtils.radToDeg(Math.asin(n.y))).toBeCloseTo(37, 5)
    }
  })

  it('locks the lunar near side to Earth and separates the two Palaven moons', () => {
    const earth = new Vector3(-7000, -22900, 10400)
    const luna = moonPosition(0)
    const near = earth.clone().sub(luna).normalize().applyMatrix3(lunarFrame(earth,luna))
    expect(near.z).toBeCloseTo(1, 8)
    expect(moonPosition(1).angleTo(secondaryMoonPosition())).toBeGreaterThan(.15)
  })

  it('builds each scene without a DOM, frees atlas textures once and skips them outside Sol', async () => {
    await globeMapsReady()
    const first = buildEnvironment('earth_orbit', false, 'low')
    const second = buildEnvironment('earth_orbit', true, 'medium')
    const other = buildEnvironment('palaven_orbit')
    const uniforms = (env: typeof first) => (env.planet!.material as ShaderMaterial).uniforms
    const released: string[] = []
    for (const key of ['earthMap', 'moonMap']) {
      const own = uniforms(first)[key].value
      expect(own.isTexture).toBe(true)
      expect(uniforms(second)[key].value).not.toBe(own)
      expect(uniforms(other)[key].value).toBeNull()
      own.addEventListener('dispose', () => released.push(key))
    }
    disposeEnvironment(other)
    disposeEnvironment(second)
    expect(released).toEqual([])
    disposeEnvironment(first)
    expect(released.sort()).toEqual(['earthMap', 'moonMap'])
  })
})
