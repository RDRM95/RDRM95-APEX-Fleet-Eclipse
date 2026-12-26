import * as T from 'three'
import { eclipseEnabled } from '../eclipse'
import { scattering, stellarBearing } from './depth'
import { cityLights } from './cityLights'
import { SCENE_COLOUR_GLSL, sceneDefines } from '../sceneColour'
import type { EnvironmentBuild, PlanetStyle } from '../environment'
import { makeField, sequence } from './field'
import { chartUniforms, earthFrame, lunarFrame, moonPosition, moonRadius, secondaryMoonPosition, secondaryRadius } from './globe'
import { globeVertex, skyVertex, skyFragment } from './sky'

export type OrbitQuality = 'low' | 'medium' | 'high' | 'ultra'
const unit = (x: number, y: number, z: number) => new T.Vector3(x, y, z).normalize()
const rgb = (v: [number, number, number]) => new T.Vector3(...v).multiplyScalar(1 / 255)

function starfield(uniforms: Record<string, T.IUniform>, count: number, hdr: boolean, eclipse: boolean) {
  const random = sequence(404)
  const outside = uniforms.region.value === 8
  if (outside) count = Math.round(.075 * count)
  const pos = new Float32Array(count * 3)
  const info = new Float32Array(count * 2)
  const tilt = new T.Quaternion().setFromUnitVectors(unit(0, 1, 0), unit(0.17, 0.976, -0.125))
  const tmp = new T.Vector3()
  const cluster = uniforms.cluster.value as T.Vector3
  const east = new T.Vector3(0,1,0).cross(cluster).normalize()
  const north = new T.Vector3().crossVectors(cluster,east)
  const knot = sequence(21974)
  const clustered = cluster.lengthSq() > 0
  for (let k = 0; k < count; ++k) {
    const theta = random() * 2 * Math.PI,
      diffuse = outside || k < count * .648
    const y = diffuse ? random() * 2 - 1 : (random() + random() + random() - 1.5) * 0.194
    const r = Math.sqrt(1 - y * y)
    tmp
      .set(r * Math.cos(theta), y, r * Math.sin(theta))
      .applyQuaternion(tilt)
      .toArray(pos, k * 3)
    info[k * 2] = Math.pow(random(), 6) * (diffuse ? 1 : 0.32)
    info[k * 2 + 1] = random()
    // A small fraction of the dim belt population belongs to the blue
    // association. Preserve the original bright stars and point budget.
    if (clustered && !diffuse && k%16===0 && info[k*2]<.14) {
      const spread = .045+.32*knot()
      const x = (knot()+knot()+knot()-1.5)*spread
      const y = (knot()+knot()+knot()-1.5)*spread*.56
      tmp.copy(cluster).addScaledVector(east,x).addScaledVector(north,y-.28*x).normalize().toArray(pos,k*3)
      info[k*2+1] *= .67
    }
  }
  const geo = new T.BufferGeometry()
  geo.setAttribute('position', new T.BufferAttribute(pos, 3))
  geo.setAttribute('luminosity', new T.BufferAttribute(info, 2))
  const material = new T.ShaderMaterial({
    uniforms,
    defines: eclipse ? { ...sceneDefines(hdr), ECLIPSE_ORBIT: '' } : sceneDefines(hdr),
    vertexShader: /* glsl */ `
      attribute vec2 luminosity;
      uniform vec3 planet, moon, sun, companion;
      uniform int region;
      uniform mat3 toSky;
      uniform float radius, moonRadius, companionRadius, screen;
      uniform vec2 shell;
      varying vec3 tint;
      varying float light;
      void main() {
        vec3 v = mat3(viewMatrix)*transpose(toSky)*position;
        if(v.z>=0. || dot(position,planet)>sqrt(max(0.,1.-radius*radius))
          || (region==1 && dot(position,companion)>sqrt(max(0.,1.-companionRadius*companionRadius)))
          || dot(position,moon)>sqrt(max(0.,1.-moonRadius*moonRadius))) {
          gl_Position = vec4(2.,2.,2.,1.);
          gl_PointSize = 1.;
          return;
        }
        vec4 clip = projectionMatrix*vec4(v,1.);
        gl_Position = clip.xyww;
        light = luminosity.x;
        float m = luminosity.y;
#ifdef ECLIPSE_ORBIT
        // Colour temperatures span a few warm red giants to blue-white
        // main sequence stars. Only the brightest show diffraction.
        tint = mix(vec3(.46,.66,1.),vec3(.92,.95,1.),smoothstep(.04,.76,m));
        tint = mix(tint,vec3(1.,.64,.34),smoothstep(.77,1.,m));
        float glare = region==8 || region==9 ? 1. : smoothstep(.025,.22,distance(position,sun));
        float edge = sqrt(max(0.,1.-radius*radius))-dot(position,planet);
        glare *= smoothstep(0.,.026*radius*shell.x+.00001,edge);
        tint *= (.162+light*1.04)*glare;
        gl_PointSize = (3.5+light*3.1+pow(max(0.,light),27.)*15.) * pow(max(0.,screen),.79);
#else
        tint = mix(vec3(.455,.661,1.),vec3(.89,.97,1.),m);
        tint = mix(tint,vec3(1.,.713,.41),smoothstep(.807,1.,m));
        tint *= (.212+light*.875)*(region==8 || region==9 ? 1. : smoothstep(.03,.21,distance(position,sun)));
        gl_PointSize = (2.6+light*3.6+pow(max(0.,light),12.)*7.)*screen;
#endif
      }`,
    fragmentShader: /* glsl */ `
      ${SCENE_COLOUR_GLSL}
      varying vec3 tint;
      varying float light;
      void main() {
        vec2 p = gl_PointCoord-.5;
        float d = length(p);
#ifdef ECLIPSE_ORBIT
        float bright = pow(max(0.,light),27.);
        float core = d * (7.6+9.*bright);
        float val = exp(-core*core)+.145*exp(-d*9.);
        vec2 axis = abs(p);
        float spike = exp(-min(axis.x,axis.y)*125.) * exp(-d*6.5);
        val += bright*(.34*spike+.064*exp(-d*5.5));
        val *= 1.-smoothstep(.39,.5,d);
#else
        float val = exp(-d*d*91.) + .18*exp(-d*8.);
        val += pow(max(0.,light),7.)*.145*exp(-abs(p.x*p.y)*230.)*(1.-smoothstep(.08,.5,d));
#endif
        gl_FragColor = additiveOut(tint*val,1.);
      }`,
    blending: T.AdditiveBlending,
    transparent: true,
    depthTest: true,
    depthWrite: false,
  })
  const points = new T.Points(geo, material)
  points.name = 'starfield'
  points.renderOrder = -100
  points.frustumCulled = false
  const screen = new T.Vector2()
  points.onBeforeRender = (renderer) => {
    renderer.getDrawingBufferSize(screen)
    uniforms.screen.value = Math.max(0.72, screen.y / 910)
  }
  return points
}

export interface Orbit {
  name: string
  terminator?: boolean
  region: number
  style: PlanetStyle
  radius: number
  position: T.Vector3
  moon?: boolean
  satellite?: { position: T.Vector3; radius: number }
}

/**
 * Attenuate the solar glare when the source is behind a body. The radius
 * uniform is the sine of the angular radius. A small residual glow remains
 * until the source is clear of the limb on the far side. This is a camera
 * effect only and does not dim ships in other parts of the battle.
 */
function sunGlare(sun: T.Vector3, centre: T.Vector3, radius: number) {
  if (radius <= 0) return 1
  const separation = Math.acos(T.MathUtils.clamp(sun.dot(centre), -1, 1))
  const angle = Math.asin(radius)
  return T.MathUtils.smoothstep(separation - angle, -Math.min(.052, angle), .001)
}

/**
 * The battle's globe is a finite depth-writing mesh. Cloud cover, sunset and
 * the sky's halo share the same angular boundary, even under free flight.
 * The optional portrait camera sets the orientation once for a menu render.
 */
export function orbitalVista(profile: Orbit, hdr: boolean, quality: OrbitQuality, portrait?: T.PerspectiveCamera): EnvironmentBuild {
  const { style, region, name } = profile
  const group = new T.Group()
  const lite = quality === 'low'
  const defines = sceneDefines(hdr)
  if (lite) defines.ORBIT_LITE = ''
  const eclipse = quality === 'ultra' && eclipseEnabled()
  if (eclipse) defines.ECLIPSE_ORBIT = ''
  if (region >= 16 && region <= 20) defines.SOL_SYSTEM = ''
  if (region === 21) defines.ARCTURUS = ''

  const toWorld = new T.Quaternion()
  const centre = profile.position.clone()
  const sun = profile.terminator ? unit(1,0,0) : region === 18 || region === 19 ? unit(-.87,.42,.34) : unit(.55, .35, -.75)
  const moonCentre = profile.satellite?.position ?? moonPosition(region)
  const moon = moonCentre.clone().normalize()
  const companionCentre = secondaryMoonPosition()
  let globeRadius = profile.radius
  if (portrait) {
    // Frame the right-hand limb relative to the supplied portrait lens.
    // No absolute camera coordinates or near/far settings are required.
    const reference = new T.Quaternion().setFromRotationMatrix(
      new T.Matrix4().lookAt(new T.Vector3(-.62, .38, 1.05), new T.Vector3(), new T.Vector3(0, 1, 0)),
    )
    portrait.getWorldQuaternion(toWorld).multiply(reference.invert())
    const distance = portrait.far * .44
    globeRadius = profile.radius === 0 ? 0 : distance * (region === 0 ? .634 : region === 1 ? .228 : .177)
    const direction = region === 0 ? unit(.764,-.613,-.201)
      : region === 1 ? unit(.79,-.096,-.59) : unit(.77,-.112,-.65)
    centre.copy(direction).applyQuaternion(toWorld).multiplyScalar(distance)
      .add(portrait.getWorldPosition(new T.Vector3()))
    sun.copy(region === 0 ? unit(.764,-.095,-.638) : region === 1 ? unit(.67,-.095,-1) : unit(.4,-.1,-.93))
    moon.copy(region === 0 ? unit(-.302,.144,-1) : unit(.28,-.037,-1))
  }
  const toSky = new T.Matrix3().setFromMatrix4(new T.Matrix4().makeRotationFromQuaternion(toWorld)).transpose()
  const sunDirection = sun.clone().applyQuaternion(toWorld)
  const planetDirection = new T.Vector3()
  const moonDirection = moon.clone()
  const drawMoon = !!profile.moon
  const air = new T.Color(style.atmosphere).convertLinearToSRGB()
  const tint = region === 0 ? new T.Vector3(.055,.346,.835)
    : region === 1 ? new T.Vector3(.84,.343,.141)
    : region === 2 ? new T.Vector3(.102,.557,.713)
    : new T.Vector3(air.r, air.g, air.b).multiplyScalar(.72)
  const uniforms = {
    ...chartUniforms(region === 0 || region === 16),
    cityMap: { value: eclipse && region === 0 ? cityLights() : null },
    terrestrial: { value: earthFrame(!!portrait) },
    lunar: { value: region === 16 ? lunarFrame(moonCentre,centre) : lunarFrame(centre,moonCentre) },
    noiseMap: { value: makeField() }, screen: { value: 1 }, spin: { value: 0 },
    shell: { value: scattering(region) }, cluster: { value: stellarBearing(region) },
    sun: { value: sun }, sunVisibility: { value: 1 }, planet: { value: planetDirection }, radius: { value: 0 },
    moon: { value: moonDirection }, companion: { value: companionCentre.clone().normalize() }, companionRadius: { value: .033 },
    moonRadius: { value: drawMoon ? .062 : 0 }, region: { value: region }, toSky: { value: toSky },
    axisOfGlobe: { value: new T.Vector3() }, air: { value: tint },
    shore: { value: rgb(style.land) }, terrain: { value: rgb(style.landHigh) },
    water: { value: rgb(style.ocean) }, ice: { value: rgb(style.ice) },
    sea: { value: style.seaLevel + .024 }, clouds: { value: Math.min(1.12, style.cloudiness / .38) },
    seed: { value: (style.seed - 7) * .0381 },
  }
  let planet: T.Mesh | undefined
  const eye = new T.Vector3()
  const update = (_r: T.WebGLRenderer, _s: T.Scene, c: T.Camera) => {
    c.getWorldPosition(eye)
    if (planet) {
      uniforms.spin.value = planet.rotation.y
      planetDirection.copy(centre).sub(eye).applyMatrix3(toSky)
      uniforms.radius.value = Math.min(.999, globeRadius / Math.max(1.e-6, planetDirection.length()))
      planetDirection.normalize()
    }
    if (drawMoon && !portrait) {
      moonDirection.copy(moonCentre).sub(eye)
      uniforms.moonRadius.value = Math.min(.99, (profile.satellite?.radius ?? moonRadius) / Math.max(1, moonDirection.length()))
      moonDirection.normalize()
      if (region === 1) {
        const other = uniforms.companion.value.copy(companionCentre).sub(eye)
        uniforms.companionRadius.value = Math.min(.99, secondaryRadius / Math.max(1, other.length()))
        other.normalize()
      }
    }
    // One visibility for both the finite globe and the infinite backdrop.
    uniforms.sunVisibility.value = Math.min(
      sunGlare(sun,planetDirection,uniforms.radius.value),
      sunGlare(sun,moonDirection,uniforms.moonRadius.value),
      region === 1 ? sunGlare(sun,uniforms.companion.value,uniforms.companionRadius.value) : 1,
    )
  }
  if (portrait) portrait.getWorldPosition(eye)
  uniforms.axisOfGlobe.value.copy(centre).sub(eye).applyMatrix3(toSky).normalize()

  const material = new T.ShaderMaterial({
    vertexShader: skyVertex, fragmentShader: skyFragment,
    uniforms, defines, side: T.BackSide, depthWrite: false, depthTest: true,
  })
  const backdrop = new T.Mesh(new T.BoxGeometry(2, 2, 2), material)
  // The solar source is integrated in the sky shader. Keep the same world
  // anchor as the old sprite for the camera-follow loop and directional key.
  backdrop.name = 'sun'
  backdrop.position.copy(sunDirection).multiplyScalar(150000)
  backdrop.frustumCulled = false
  backdrop.onBeforeRender = update
  backdrop.renderOrder = 1000
  const stars = starfield(uniforms, { low: 12500, medium: 25000, high: 42000, ultra: eclipse ? 92500 : 61000 }[quality], hdr, eclipse)
  group.add(backdrop, stars)

  if (globeRadius > 0) {
    const rings = eclipse ? 192 : { low: 48, medium: 64, high: 80, ultra: 112 }[quality]
    const sphere = new T.SphereGeometry(globeRadius, rings * 2, rings)
    planet = new T.Mesh(sphere, new T.ShaderMaterial({
      uniforms, defines: { ...defines, ORBIT_GLOBE: '' },
      vertexShader: globeVertex, fragmentShader: skyFragment,
    }))
    planet.name = 'planet'
    planet.position.copy(centre)
    planet.onBeforeRender = update
    group.add(planet)
  }
  return { group, sunDirection, skyObjects: [backdrop, stars], planet, name }
}
