import * as THREE from 'three';
import { getBody, SOL_SITES, type Site } from '@/system/sol';
import { saturnRings } from './orbit/sol';
import { orbitalVista, type Orbit, type OrbitQuality } from './orbit/vista';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';
import { makeCharonRelay } from './orbit/relay';
import { LUNA_CENTRE, LUNA_RADIUS, makeLuna } from './orbit/luna';
import { makeCitadel } from './orbit/citadel';
import { makeCollectorBase } from './orbit/collectorBase';
import { makePhobos, makeMenae } from './orbit/moons';
import { makeArcturus } from './orbit/arcturus';
import type { LocationId } from './locations';
import { Rng } from '@/core/rng';

/**
 * Starfields, planetary atmospheres, moons and orbital landmarks. The live
 * renderer uses geographic maps for Earth and Luna and seeded fields elsewhere.
 */

function noiseCanvas(size: number, seed: number, paint: (ctx: CanvasRenderingContext2D, rng: Rng, size: number) => void): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size / 2;
  const ctx = canvas.getContext('2d')!;
  paint(ctx, new Rng(seed), size);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Value-noise helper for the planet painter. */
function makeNoise(rng: Rng, n = 64): (x: number, y: number) => number {
  const grid = new Float32Array(n * n);
  for (let i = 0; i < grid.length; i++) grid[i] = rng.next();
  const g = (x: number, y: number) => grid[((y % n) + n) % n * n + (((x % n) + n) % n)];
  return (x: number, y: number) => {
    const xi = Math.floor(x);
    const yi = Math.floor(y);
    const fx = x - xi;
    const fy = y - yi;
    const sx = fx * fx * (3 - 2 * fx);
    const sy = fy * fy * (3 - 2 * fy);
    const a = g(xi, yi);
    const b = g(xi + 1, yi);
    const c = g(xi, yi + 1);
    const d = g(xi + 1, yi + 1);
    return a + (b - a) * sx + (c - a) * sy + (a - b - c + d) * sx * sy;
  };
}

function fbm(noise: (x: number, y: number) => number, x: number, y: number, octaves = 5): number {
  let v = 0;
  let amp = 0.5;
  let f = 1;
  for (let i = 0; i < octaves; i++) {
    v += amp * noise(x * f, y * f);
    amp *= 0.5;
    f *= 2.03;
  }
  return v;
}

export interface PlanetStyle {
  ocean: [number, number, number];
  land: [number, number, number];
  landHigh: [number, number, number];
  ice: [number, number, number];
  atmosphere: number;
  cloudiness: number;
  seaLevel: number;
  seed: number;
}

export const PLANET_STYLES: Record<string, PlanetStyle> = {
  tuchanka: { ocean: [66,42,35], land: [142,61,27], landHigh: [225,154,74], ice: [186,156,123], atmosphere: 0xff9144, cloudiness: .112, seaLevel: .23, seed: 132 },
  eden_prime: { ocean: [7,42,61], land: [66,91,30], landHigh: [167,174,104], ice: [213,235,246], atmosphere: 0x58ddcb, cloudiness: .26, seaLevel: .475, seed: 96 },
  horizon: { ocean: [23,48,86], land: [124,72,96], landHigh: [206,151,122], ice: [226,213,211], atmosphere: 0xef93cf, cloudiness: .31, seaLevel: .445, seed: 114 },
  illium: { ocean: [46,28,86], land: [130,69,65], landHigh: [228,150,73], ice: [243,195,144], atmosphere: 0xff9c63, cloudiness: .34, seaLevel: .40, seed: 147 },
  kharshan: { ocean: [13,45,67], land: [76,70,47], landHigh: [160,123,95], ice: [218,208,191], atmosphere: 0xd08157, cloudiness: .31, seaLevel: .48, seed: 183 },
  noveria: { ocean: [17,61,102], land: [113,143,175], landHigh: [231,241,244], ice: [252,252,251], atmosphere: 0x8dd3ff, cloudiness: .24, seaLevel: .31, seed: 162 },
  earth: { ocean: [12, 38, 92], land: [52, 82, 40], landHigh: [128, 110, 78], ice: [225, 232, 240], atmosphere: 0x5aa4ff, cloudiness: 0.38, seaLevel: 0.5, seed: 7 },
  palaven: { ocean: [40, 70, 95], land: [150, 135, 100], landHigh: [200, 190, 160], ice: [230, 230, 220], atmosphere: 0xa0c8ff, cloudiness: 0.35, seaLevel: 0.46, seed: 19 },
  thessia: { ocean: [30, 60, 120], land: [90, 110, 120], landHigh: [170, 170, 190], ice: [235, 235, 245], atmosphere: 0x9fb0ff, cloudiness: 0.5, seaLevel: 0.52, seed: 31 },
  rannoch: { ocean: [60, 70, 80], land: [160, 120, 80], landHigh: [210, 180, 130], ice: [220, 215, 200], atmosphere: 0xffc890, cloudiness: 0.2, seaLevel: 0.3, seed: 43 },
  pluto: { ocean: [40, 45, 52], land: [95, 102, 115], landHigh: [160, 162, 170], ice: [195, 204, 218], atmosphere: 0x6688aa, cloudiness: 0, seaLevel: 0.2, seed: 71 },
  // Sur'Kesh: humid jungle world — shallow green seas, dense dark-green lowlands, misty highlands.
  surkesh: { ocean: [18, 70, 80], land: [40, 90, 44], landHigh: [120, 140, 90], ice: [225, 235, 225], atmosphere: 0x6fc0a8, cloudiness: 0.4, seaLevel: 0.44, seed: 57 },
};

export function makePlanetTexture(style: PlanetStyle, size = 1024): THREE.CanvasTexture {
  return noiseCanvas(size, style.seed, (ctx, rng, w) => {
    const h = w / 2;
    const noise = makeNoise(rng, 96);
    const noise2 = makeNoise(rng.fork('clouds'), 64);
    const img = ctx.createImageData(w, h);
    const d = img.data;
    for (let y = 0; y < h; y++) {
      const lat = (y / Math.max(1, h - 1) - 0.5) * 2; // -1..1
      const polar = Math.pow(Math.abs(lat), 6);
      for (let x = 0; x < w; x++) {
        // Wrap horizontally by sampling in a cylinder.
        const u = x / w;
        const ring = Math.cos(lat * Math.PI / 2);
        const nx = Math.cos(u * Math.PI * 2) * 3 * ring + 10;
        const ny = Math.sin(u * Math.PI * 2) * 3 * ring + 10;
        const e = fbm(noise, nx + lat * 4, ny + lat * 7, 6) + 0.1 * fbm(noise, nx * 4, ny * 4, 3);
        const i = (y * w + x) * 4;
        let r: number, g: number, b: number;
        if (e < style.seaLevel) {
          const depth = (style.seaLevel - e) / style.seaLevel;
          r = style.ocean[0] * (1 - depth * 0.5);
          g = style.ocean[1] * (1 - depth * 0.4);
          b = style.ocean[2] * (1 - depth * 0.25);
        } else {
          const t = Math.min(1, (e - style.seaLevel) / (1 - style.seaLevel) * 2.2);
          r = style.land[0] + (style.landHigh[0] - style.land[0]) * t;
          g = style.land[1] + (style.landHigh[1] - style.land[1]) * t;
          b = style.land[2] + (style.landHigh[2] - style.land[2]) * t;
          // Coastal brightening.
          if (t < 0.08) {
            r = r * 0.7 + 150 * 0.3;
            g = g * 0.7 + 140 * 0.3;
            b = b * 0.7 + 100 * 0.3;
          }
        }
        // Ice caps.
        const iceMix = Math.min(1, Math.max(0, (polar - 0.25) * 3 + (e - 0.5) * 0.5));
        r = r + (style.ice[0] - r) * iceMix;
        g = g + (style.ice[1] - g) * iceMix;
        b = b + (style.ice[2] - b) * iceMix;
        // Clouds.
        const c = fbm(noise2, nx * 1.7 + 3, ny * 1.7 + lat * 5, 5);
        const cloud = Math.max(0, (c - (1 - style.cloudiness)) / style.cloudiness);
        const cm = Math.min(0.85, cloud * 1.2);
        r = r + (225 - r) * cm;
        g = g + (228 - g) * cm;
        b = b + (234 - b) * cm;
        d[i] = r;
        d[i + 1] = g;
        d[i + 2] = b;
        d[i + 3] = 255;
      }
    }
    ctx.putImageData(img, 0, 0);
  });
}

const ATMOSPHERE_VERT = `
uniform vec3 sunDirection;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vSun;
void main(){
  vec4 mv = modelViewMatrix * vec4(position, 1.0);
  vNormal = normalize(normalMatrix * normal);
  vView = normalize(-mv.xyz);
  vSun = normalize((viewMatrix * vec4(sunDirection, 0.0)).xyz);
  gl_Position = projectionMatrix * mv;
}`;
const ATMOSPHERE_FRAG = `
${SCENE_COLOUR_GLSL}
uniform vec3 color;
uniform float strength;
varying vec3 vNormal;
varying vec3 vView;
varying vec3 vSun;
void main(){
  float horizon = clamp(1.0 - dot(normalize(vNormal), normalize(vView)), 0.0, 1.0);
  float limb = pow(max(horizon, 0.0), 2.6);
  float day = smoothstep(-0.25, 0.48, dot(normalize(vNormal), normalize(vSun)));
  float forward = pow(max(0.0, dot(normalize(vSun), normalize(vView))), 12.0);
  // No wide veil over the planet: scattering stays confined to its sunlit limb.
  float density = limb * (0.025 + 0.46 * day + 0.055 * forward) * strength;
  vec3 scattering = color * vec3(0.72, 0.86, 1.12) * (0.75 + 0.25 * forward);
  gl_FragColor = additiveOut(scattering, clamp(density, 0.0, 0.75));
}`;

export function makeAtmosphere(radius: number, color: number, sunDirection = new THREE.Vector3(0.55, 0.35, -0.75), strength = 1, hdr = false): THREE.Mesh {
  const mat = new THREE.ShaderMaterial({
    uniforms: { color: { value: new THREE.Color(color) }, sunDirection: { value: sunDirection.clone().normalize() }, strength: { value: strength } },
    vertexShader: ATMOSPHERE_VERT,
    fragmentShader: ATMOSPHERE_FRAG,
    defines: sceneDefines(hdr),
    transparent: true,
    side: THREE.BackSide,
    blending: THREE.AdditiveBlending,
    depthWrite: false,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius * 1.012, 96, 64), mat);
  m.renderOrder = -1;
  return m;
}

export function makeStarfield(count = 6000, radius = 180_000, hdr = false): THREE.Points {
  const rng = new Rng('stars');
  const pos = new Float32Array(count * 3);
  const col = new Float32Array(count * 3);
  const sizes = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    const u = rng.next() * 2 - 1;
    const th = rng.next() * Math.PI * 2;
    const r = Math.sqrt(1 - u * u);
    // Concentrate some stars along a galactic band.
    const band = rng.chance(0.35);
    let y = u;
    if (band) y = u * 0.25 + rng.gaussian(0, 0.08);
    pos[i * 3] = r * Math.cos(th) * radius;
    pos[i * 3 + 1] = y * radius;
    pos[i * 3 + 2] = r * Math.sin(th) * radius;
    const t = rng.next();
    const warm = t < 0.3;
    const c = new THREE.Color().setHSL(warm ? 0.08 : 0.6, warm ? 0.5 : 0.25, 0.75 + rng.next() * 0.25);
    col[i * 3] = c.r;
    col[i * 3 + 1] = c.g;
    col[i * 3 + 2] = c.b;
    sizes[i] = rng.chance(0.03) ? 3.5 : rng.chance(0.2) ? 2.0 : 1.2;
  }
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  g.setAttribute('size', new THREE.BufferAttribute(sizes, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { pixelRatio: { value: 1 } },
    vertexShader: `
      attribute float size; attribute vec3 color; varying vec3 vColor; uniform float pixelRatio;
      void main(){ vColor = color; vec4 mv = modelViewMatrix * vec4(position,1.0); gl_PointSize = size * pixelRatio; gl_Position = projectionMatrix * mv; }`,
    fragmentShader: `${SCENE_COLOUR_GLSL}
      varying vec3 vColor;
      void main(){ vec2 c = gl_PointCoord - 0.5; float d = length(c); float a = smoothstep(0.5, 0.1, d); gl_FragColor = blendedOut(vColor, a); }`,
    defines: sceneDefines(hdr),
    transparent: true,
    depthWrite: false,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  pts.name = 'starfield';
  return pts;
}

/**
 * The sky behind everything: the galaxy's band with its dust lanes and its bright core, and two faint clouds of
 * gas, on a huge sphere.
 *
 * The noise is read by the way each point of the sky faces, not by its place on the map the sphere is wrapped
 * in. (Read by the map, the picture was stretched toward the sphere's poles and showed as long streaks down the
 * sky; and it had a seam.)
 */
export function makeGalaxyBand(radius = 170_000): THREE.Mesh {
  const W = 1024, H = 512;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d')!;
  const rng = new Rng('galaxy');
  const noise = makeNoise(rng, 48);
  const img = ctx.createImageData(W, H);
  const d = img.data;
  const sky = paintSky(noise);
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * Math.PI, cl = Math.cos(lat), sl = Math.sin(lat);
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * Math.PI * 2;
      const [r, g, b] = sky(cl * Math.cos(lon), sl, cl * Math.sin(lon));
      const i = (y * W + x) * 4;
      d[i] = r; d[i + 1] = g; d[i + 2] = b; d[i + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  const mat = new THREE.MeshBasicMaterial({ map: tex, side: THREE.BackSide, transparent: true, opacity: 0.6, depthWrite: false, blending: THREE.AdditiveBlending });
  const m = new THREE.Mesh(new THREE.SphereGeometry(radius, 48, 24), mat);
  m.rotation.z = 0.5;
  m.rotation.x = 0.2;
  m.renderOrder = -10;
  return m;
}

/**
 * The colour of the sky (0 to 255 a channel) in the direction (x, y, z), of length one, with the galaxy's band
 * round the sphere's own equator. Pure, given the noise, so that it can be tested without a canvas.
 */
export function paintSky(noise: (x: number, y: number) => number): (x: number, y: number, z: number) => [number, number, number] {
  // Three readings of flat noise, one for each pair of axes: a cloud with no grain toward any pole.
  const cloud = (x: number, y: number, z: number, scale: number, shift: number, octaves: number): number =>
    (fbm(noise, x * scale + shift, y * scale + shift * 0.7, octaves) + fbm(noise, y * scale + shift * 1.3, z * scale + shift * 0.4, octaves) + fbm(noise, z * scale + shift * 0.9, x * scale + shift * 1.7, octaves)) / 3;
  const step = (a: number, b: number, v: number): number => { const t = Math.min(1, Math.max(0, (v - a) / (b - a))); return t * t * (3 - 2 * t); };
  // Where the galaxy's core lies along the band.
  const coreX = Math.cos(1.1), coreZ = Math.sin(1.1);
  return (x, y, z) => {
    const lon = Math.atan2(z, x);
    const fine = Math.min(1, Math.max(0, (cloud(x, y, z, 3.4, 5, 5) - 0.48) * 3.2 + 0.5));
    const band = Math.exp(-((y * 4.4 + 0.14 * Math.sin(lon * 2)) ** 2));
    const lanes = step(0.49, 0.6, cloud(x, y, z, 6.2, 31, 4)) * band;
    const core = band * Math.exp(-(1 - (x * coreX + z * coreZ)) / 0.3);
    const lum = band * (0.22 + 0.78 * fine) * (1 - 0.8 * lanes);
    const warm = core * (0.45 + 0.55 * fine) * (1 - 0.6 * lanes);
    // Two clouds of gas off the band: one blue-green, one red-violet, both faint.
    const teal = step(0.5, 0.62, cloud(x, y, z, 1.4, 57, 3)) * (0.35 + 0.65 * fine) * (1 - 0.6 * band);
    const rose = step(0.51, 0.64, cloud(x, y, z, 1.7, 83, 3)) * (0.35 + 0.65 * fine) * (1 - 0.6 * band);
    return [
      Math.min(255, 62 * lum + 96 * warm + 5 * teal + 36 * rose),
      Math.min(255, 66 * lum + 80 * warm + 24 * teal + 9 * rose),
      Math.min(255, 104 * lum + 62 * warm + 32 * teal + 30 * rose),
    ];
  };
}

export { makeCharonRelay, makeCitadel };

export interface EnvironmentBuild {
  group: THREE.Group;
  sunDirection: THREE.Vector3;
  /** Camera-relative objects that must follow the camera (skybox etc.). */
  skyObjects: THREE.Object3D[];
  planet?: THREE.Mesh;
  /** The simulation drives moving landmarks with its own clock, including pauses. */
  animateLandmark?: (seconds: number) => void;
  /** The world stands still under the battle: there are guns on it. Its centre and radius are where hulls stop. */
  ground?: { centre: THREE.Vector3; radius: number };
  name: string;
}

// Keep the original compressed world radii. An oblique orbital plane
// lets the fleet and the limb share a frame at the tactical starting yaw.
function world(name: string, region: number, key: string, x: number, z: number): Orbit {
  return { name, region, style: PLANET_STYLES[key], radius: 18_000, position: new THREE.Vector3(x, -21_000, z) };
}

const theatres: Record<LocationId, Orbit> = {
  mars_orbit: { name: 'Mars orbit', region: 17, style: { ...PLANET_STYLES.pluto, atmosphere:0xc48369, seed:17 },
    radius: 15000, position: new THREE.Vector3(-2600,-17500,-1200) },
  // The vista supplies the sky, Earth and the lunar chart. The ground itself is makeLuna's.
  luna_orbit: { name: 'Luna orbit', region: 16, style: { ...PLANET_STYLES.pluto, atmosphere: 0, seed: 16 },
    radius: LUNA_RADIUS, position: LUNA_CENTRE.clone(), moon: true,
    satellite: { radius: 14500, position: new THREE.Vector3(-.95, .12, -.18).setLength(230_000) } },
  // The moon is a separate, nearer, depth-writing body. Preserve the same
  // Palaven terrain, cloud deck, fires and secondary satellite as in Trebia.
  menae_orbit: { name: 'Menae orbit', region: 1, style: PLANET_STYLES.palaven,
    radius: 31000, position: new THREE.Vector3(-46000,-3400,-78000) },
  arcturus: { name:'Arcturus Station', region:21, style:PLANET_STYLES.earth, radius:0, position:new THREE.Vector3() },
  dark_space: { name: 'Dark Space', region: 8, style: PLANET_STYLES.earth, radius: 0, position: new THREE.Vector3() },
  collector_base: { name: 'Collector Base', region: 9, style: PLANET_STYLES.earth, radius: 0, position: new THREE.Vector3() },
  tuchanka: world('Tuchanka orbit', 10, 'tuchanka', -9200, 8900),
  eden_prime: world('Eden Prime orbit', 11, 'eden_prime', 9170, 7200),
  horizon: world('Horizon orbit', 12, 'horizon', 10500, 8800),
  illium: world('Illium orbit', 13, 'illium', 6800, -1430),
  kharshan: world('Khar’shan orbit', 14, 'kharshan', -4880, 10500),
  noveria: world('Noveria orbit', 15, 'noveria', 9250, 11500),
  earth_orbit: { name: 'Earth orbit', region: 0, style: PLANET_STYLES.earth, radius: 21000,
    position: new THREE.Vector3(-7000, -22900, 10400), moon: true },
  palaven_orbit: { name: 'Palaven orbit', region: 1, style: PLANET_STYLES.palaven, radius: 19000,
    position: new THREE.Vector3(11400, -20600, -4000), moon: true },
  thessia_orbit: { name: 'Thessia orbit', region: 2, style: PLANET_STYLES.thessia, radius: 20000,
    position: new THREE.Vector3(-8600, -21400, 11400) },
  relay: { name: 'Charon Relay / Pluto', region: 3, style: PLANET_STYLES.pluto, radius: 2300,
    position: new THREE.Vector3(7200, -3400, -9800) },
  rannoch_orbit: { name: 'Rannoch orbit', region: 4, style: PLANET_STYLES.rannoch, radius: 18000,
    position: new THREE.Vector3(2500, -21900, 3100) },
  surkesh_orbit: { name: 'Sur’Kesh orbit', region: 5, style: PLANET_STYLES.surkesh, radius: 19500,
    position: new THREE.Vector3(-4500, -22700, 8500), moon: true },
  deep_space: { name: 'Deep space', region: 6, style: PLANET_STYLES.earth, radius: 0,
    position: new THREE.Vector3() },
  citadel: { name: 'The Citadel, Serpent Nebula', region: 7, style: PLANET_STYLES.earth, radius: 0,
    position: new THREE.Vector3() },
};

/** The far plane limits depth, not apparent angular diameter. */
export const SKY_REACH = 380_000;
export function apparent(radiusKm: number, distanceKm: number) {
  const distance = Math.min(SKY_REACH, distanceKm * 10);
  return { radius: radiusKm * (distance / distanceKm), distance };
}

function systemOrbit(site: Site): Orbit {
  const body = getBody(site.body);
  const { radius, distance } = apparent(body.radiusKm, body.radiusKm + site.altitudeKm);
  const worlds: Record<string, [number,number]> = {
    luna: [16,0x000000], mars: [17,0xc48369], jupiter: [18,0xffd299],
    saturn: [19,0xf6d9a5], charon: [20,0x000000],
  };
  const [region,atmosphere] = worlds[site.id] ?? [0,0x5aa4ff];
  const style = region === 0 ? PLANET_STYLES.earth : { ...PLANET_STYLES.pluto, atmosphere, seed: region };
  const giant = region === 18 || region === 19;
  const position = (giant ? new THREE.Vector3(.46,-.13,-.87) : new THREE.Vector3(-.27,-.9,.41))
    .setLength(distance);
  const orbit: Orbit = { name: site.name, radius, position, style, region };
  const other = site.id === 'earth' ? 'luna' : site.id === 'luna' || site.id === 'charon' ? body.orbits : undefined;
  if (other) {
    const secondary = getBody(other);
    const size = apparent(secondary.radiusKm, site.id === 'earth' ? secondary.orbitKm : body.orbitKm);
    orbit.moon = true;
    orbit.satellite = { radius: size.radius, position: new THREE.Vector3(-.24,.12,-.96).setLength(size.distance) };
  }
  return orbit;
}

/** The sky, landmarks and visible sun share a single illumination direction. */
export function buildEnvironment(env: LocationId, hdr = false, quality: OrbitQuality = 'high',
  worldState?: Readonly<Record<string,string>>): EnvironmentBuild {
  const site = SOL_SITES.find(s => s.id === worldState?.system_site);
  const profile = site ? systemOrbit(site) : theatres[env];
  const corridor = !site && env === 'luna_orbit' && worldState?.luna_layout !== 'compact';
  const result = orbitalVista(corridor ? { ...profile, terminator: true } : profile, hdr, quality);
  if (site?.id === 'saturn') result.group.add(saturnRings(profile.position, profile.radius, result.sunDirection, hdr));
  if (site && worldState?.system_feature === 'citadel') {
    const station = makeCitadel(.5);
    station.position.set(-380,640,-900);
    station.lookAt(520,-260,240);
    result.group.add(station);
  } else if (!site && env === 'mars_orbit') {
    result.group.add(makePhobos(quality, hdr, result.sunDirection, result.planet!));
  } else if (!site && env === 'luna_orbit') {
    const chart = result.planet!;
    const { globe, patch } = makeLuna(quality, hdr, result.sunDirection, chart);
    // Its material goes on feeding the ground the map and Earth's bearing, so it stays, unseen.
    chart.visible = false;
    result.group.add(globe, patch);
    result.planet = globe;
    result.ground = { centre: LUNA_CENTRE.clone(), radius: LUNA_RADIUS };
  } else if (!site && env === 'menae_orbit') {
    const home = result.planet!;
    home.name = 'Palaven';
    const moon = makeMenae(quality, hdr, result.sunDirection, home);
    result.group.add(moon);
    result.planet = moon;
  } else if (!site && env === 'arcturus') {
    const yard = makeArcturus(quality);
    result.group.add(yard.group);
    result.animateLandmark = yard.setTime;
  } else if (env === 'collector_base') {
    result.group.add(makeCollectorBase(quality));
  } else if (env === 'citadel') {
    const citadel = makeCitadel();
    citadel.position.set(-520, -120, 260);
    citadel.rotation.set(0.5, 0.9, 0.2);
    result.group.add(citadel);
  } else if (env === 'relay' || site?.id === 'charon') {
    const relay = makeCharonRelay();
    relay.position.set(1250, 220, -1650);
    relay.rotation.set(0.16, 0.42, -0.1);
    result.group.add(relay);
    result.animateLandmark = relay.setTime;
  }
  return result;
}

/** For a separately composed still. Aim the camera before constructing the vista. */
export function buildHeroEnvironment(camera: THREE.PerspectiveCamera, hdr = false,
  region: 'earth' | 'palaven' | 'thessia' | 'surkesh' | 'rannoch' | 'citadel' | 'deep_space' | 'horizon' = 'earth'): EnvironmentBuild {
  const env = ({
    earth: 'earth_orbit', palaven: 'palaven_orbit', thessia: 'thessia_orbit',
    surkesh: 'surkesh_orbit', rannoch: 'rannoch_orbit', horizon: 'horizon',
    citadel: 'citadel', deep_space: 'deep_space',
  } as const)[region];
  return orbitalVista(theatres[env], hdr, 'ultra', camera);
}

/** Release all procedural landmark/sky GPU resources between redeployments.
 * Materials/geometries are often shared by dozens of relay/Citadel meshes,
 * so every distinct resource is disposed exactly once.
 */
export function disposeEnvironment(env: EnvironmentBuild): void {
  const geometries = new Set<THREE.BufferGeometry>();
  const materials = new Set<THREE.Material>();
  const textures = new Set<THREE.Texture>();
  env.group.traverse((node) => {
    const renderable = node as THREE.Object3D & {
      geometry?: THREE.BufferGeometry;
      material?: THREE.Material | THREE.Material[];
    };
    // Three.js sprites may share the engine's global quad geometry.
    // Only dispose the geometries this environment created itself.
    if (!(node as THREE.Sprite).isSprite && renderable.geometry) geometries.add(renderable.geometry);
    const candidates = renderable.material === undefined ? []
      : Array.isArray(renderable.material) ? renderable.material : [renderable.material];
    for (const material of candidates) {
      if (materials.has(material)) continue;
      materials.add(material);
      if ((material as THREE.ShaderMaterial).isShaderMaterial) {
        for (const uniform of Object.values((material as THREE.ShaderMaterial).uniforms)) {
          const texture = uniform.value as THREE.Texture | null;
          if (texture?.isTexture) textures.add(texture);
        }
      }
      for (const property of Object.values(material)) {
        const texture = property as THREE.Texture | null;
        if (texture && texture.isTexture) textures.add(texture);
      }
    }
  });
  for (const geometry of geometries) geometry.dispose();
  for (const material of materials) material.dispose();
  for (const texture of textures) texture.dispose();
}
