import { describe, expect, it } from 'vitest'
import { Mesh, PerspectiveCamera, Scene, ShaderMaterial, SphereGeometry, Vector3 } from 'three'
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment'
import { moonPosition, moonRadius, secondaryMoonPosition, secondaryRadius } from '@/rendering/orbit/globe'

/** Run the real camera hook, which updates uniforms before either draw call. */
function glare(env: ReturnType<typeof buildEnvironment>, eye: Vector3) {
  const camera = new PerspectiveCamera()
  camera.position.copy(eye)
  const body = env.planet as Mesh<SphereGeometry, ShaderMaterial>
  const sky = env.group.getObjectByName('sun') as Mesh
  body.onBeforeRender(null!, new Scene(), camera, body.geometry, body.material, null!)
  const { sunVisibility } = body.material.uniforms
  expect((sky.material as ShaderMaterial).uniforms.sunVisibility).toBe(sunVisibility)
  return sunVisibility.value as number
}

describe('orbital eclipse and glare', () => {
  for (const quality of ['low', 'ultra'] as const) {
    it('dims solar glare progressively behind the limb on ' + quality, () => {
      const world = buildEnvironment('earth_orbit', quality === 'ultra', quality)
      try {
        const globe = world.planet as Mesh<SphereGeometry>
        const sun = world.sunDirection.clone()
        const axis = new Vector3(0, 1, 0).cross(sun).normalize()
        const distance = 3 * globe.geometry.parameters.radius
        const limb = Math.asin(1 / 3)
        const at = (offset: number) => glare(world, globe.position.clone().addScaledVector(
          sun.clone().applyAxisAngle(axis, limb + offset), -distance,
        ))
        expect(at(-limb)).toBe(0)
        const penumbra = at(-.026)
        expect(penumbra).toBeGreaterThan(.2)
        expect(penumbra).toBeLessThan(.8)
        expect(at(.01)).toBe(1)
        expect(world.sunDirection.equals(sun)).toBe(true)
      } finally {
        disposeEnvironment(world)
      }
    })
  }

  it('includes Luna and each of Palaven’s moons when the camera moves', () => {
    for (const [id, centre, radius] of [
      ['earth_orbit', moonPosition(0), moonRadius],
      ['palaven_orbit', moonPosition(1), moonRadius],
      ['palaven_orbit', secondaryMoonPosition(), secondaryRadius],
    ] as const) {
      const world = buildEnvironment(id)
      try {
        const eye = centre.clone().addScaledVector(world.sunDirection, -5 * radius)
        expect(glare(world, eye)).toBe(0)
        eye.addScaledVector(new Vector3(0, 1, 0).cross(world.sunDirection).normalize(), 2 * radius)
        expect(glare(world, eye)).toBe(1)
      } finally {
        disposeEnvironment(world)
      }
    }
  })
})
