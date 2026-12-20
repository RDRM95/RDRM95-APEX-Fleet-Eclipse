import * as T from 'three'

// The atlas bytes stay out of simulation workers and headless tools.
// Loading is deferred until Sol is seen or a still explicitly requests them.
type Maps = { earth: HTMLImageElement; luna: HTMLImageElement }
let maps: Maps | undefined
let pending: Promise<void> | undefined

async function load(url: string): Promise<HTMLImageElement> {
  const image = new Image()
  image.src = url
  await image.decode()
  return image
}

export async function globeMapsReady(): Promise<void> {
  if (maps || typeof Image === 'undefined') return
  pending ??= Promise.all([
    import('./earth.jpg').then(m => load(m.default)),
    import('./luna.jpg').then(m => load(m.default)),
  ]).then(([earth, luna]) => { maps = { earth, luna } }).finally(() => { pending = undefined })
  return pending
}

function texture() {
  // The fragment shader consumes display-referred albedo. Do not let the
  // sampler perform a second sRGB conversion. Clamp poles, wrap longitude.
  const t = new T.Texture()
  t.wrapS = T.RepeatWrapping
  t.minFilter = T.LinearMipmapLinearFilter
  t.magFilter = T.LinearFilter
  t.anisotropy = 4
  return t
}

/** Images are shared. Each independently disposable scene owns its two GPU maps. */
export function chartUniforms(enabled: boolean) {
  const earthMap = { value: enabled ? texture() : null }
  const moonMap = { value: enabled ? texture() : null }
  const mapped = { value: false }
  if (earthMap.value && moonMap.value) {
    const earth = earthMap.value, luna = moonMap.value
    let disposed = false
    earth.addEventListener('dispose', () => { disposed = true })
    const upload = () => {
      if (!maps || disposed) return
      earth.image = maps.earth
      luna.image = maps.luna
      earth.needsUpdate = luna.needsUpdate = true
      mapped.value = true
    }
    if (maps) upload()
    else if (typeof Image !== 'undefined') {
      void globeMapsReady().then(upload).catch(e => console.warn('Orbital atlas unavailable', e))
    }
  }
  return { earthMap, moonMap, mapped }
}

/** Body centres in compressed theatre coordinates. Palaven's larger visible
 * satellite is Menae. The relay itself represents the former Charon. */
export function moonPosition(region: number): T.Vector3 {
  const direction = region === 5 ? new T.Vector3(.74, .065, .85) : new T.Vector3(.884, -.108, .64)
  return direction.setLength(108000)
}

export function secondaryMoonPosition(): T.Vector3 {
  return new T.Vector3(.213, .15, -1).setLength(154000)
}

export const moonRadius = 5670
export const secondaryRadius = 5082

/** Rotate surface normals to IAU-style east-positive equirectangular space.
 * +Z is the zero meridian on the equator, +Y the north pole. */
function chartFrame(centre: T.Vector3, north: T.Vector3, longitude: number, latitude: number) {
  const front = centre.clone().normalize()
  const east = north.clone().cross(front).normalize()
  const tangent = front.clone().cross(east)
  const lat = T.MathUtils.degToRad(latitude), lon = T.MathUtils.degToRad(longitude)
  const pole = tangent.clone().multiplyScalar(Math.cos(lat)).addScaledVector(front, Math.sin(lat))
  const base = front.multiplyScalar(Math.cos(lat)).addScaledVector(tangent, -Math.sin(lat))
  const zero = base.clone().multiplyScalar(Math.cos(lon)).addScaledVector(east, -Math.sin(lon))
  const right = base.multiplyScalar(Math.sin(lon)).addScaledVector(east, Math.cos(lon))
  return new T.Matrix3().set(right.x, right.y, right.z, pole.x, pole.y, pole.z, zero.x, zero.y, zero.z)
}

export function earthFrame(portrait = false) {
  // Centre the Mediterranean at the opening tactical bearing, north up.
  return chartFrame(
    portrait ? new T.Vector3(-.75345,.65427,-.06518) : new T.Vector3(.36995,.89874,-.23539),
    portrait ? new T.Vector3(.61004,.65862,-.44053) : new T.Vector3(.14558,.19416,.97011),
    15, 37,
  )
}

/** The near side faces the Earth, never the camera. */
export function lunarFrame(earth: T.Vector3, moon: T.Vector3) {
  return chartFrame(earth.clone().sub(moon), new T.Vector3(0,1,0), 0, 0)
}
