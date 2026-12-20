import * as T from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { createRefit } from '@/rendering/refit';
import { finishHull } from '@/rendering/finish';
import { buildPlume, plumeMaterial } from '@/rendering/plumes';
import { instantiateShip } from '@/rendering/ships';
import { globeMapsReady } from '@/rendering/orbit/globe';
import { buildEnvironment, buildHeroEnvironment, disposeEnvironment, makeCitadel } from '@/rendering/environment';
import { shipyardPose } from '@/ui/shipyardPose';
import { SHIP_CLASSES } from '@/data/ships';
import { configureEclipse } from '@/rendering/eclipse';

const renderer = new T.WebGLRenderer({ antialias: true, alpha: false });
renderer.setSize(innerWidth, innerHeight);
renderer.toneMapping = T.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.06;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = T.PCFShadowMap;
const camera = new T.PerspectiveCamera(40, 16 / 9, 0.001, 5000);
camera.position.set(-0.74, 0.45, 1.27);
camera.lookAt(0, 0, 0);
camera.updateMatrixWorld();
const pmrem = new T.PMREMGenerator(renderer);
const lightmap = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
const sprite = document.createElement('canvas');
sprite.width = sprite.height = 128;
const ctx = sprite.getContext('2d')!,
  g = ctx.createRadialGradient(64, 64, 0, 64, 64, 64);
for (const [stop, col] of [
  [0, '#ffffff'],
  [0.09, '#ffffffee'],
  [0.21, '#ffffff72'],
  [0.46, '#ffffff26'],
  [1, '#ffffff00'],
] as const)
  g.addColorStop(stop, col);
ctx.fillStyle = g;
ctx.fillRect(0, 0, 128, 128);
const tex = new T.CanvasTexture(sprite);
type Region = NonNullable<Parameters<typeof buildHeroEnvironment>[2]>;
const draw = async (region: Region) => {
  const eclipse = region === 'earth';
  configureEclipse(eclipse);
  const scene = new T.Scene();
  scene.environment = lightmap;
  scene.environmentIntensity = eclipse ? .119 : .41;
  const group = new T.Group();
  group.quaternion.copy(camera.quaternion);
  group.position.copy(camera.position);
  scene.add(group);
  const sky = buildHeroEnvironment(camera, false, region);
  scene.add(sky.group);
  const key = new T.DirectionalLight(0xffedd8, 3.25);
  key.position.set(1.5, 1.85, -2.7);
  key.target.position.set(0.3, 0.04, -1.5);
  key.castShadow = true;
  key.shadow.mapSize.set(2048, 2048);
  Object.assign(key.shadow.camera, { near: 0.07, far: 5, left: -0.7, right: 0.7, top: 0.7, bottom: -0.7 });
  key.shadow.camera.updateProjectionMatrix();
  key.shadow.normalBias = 0.00068;
  key.shadow.bias = -0.00008;
  if (eclipse) {
    key.position.set(1.2, 1.36, -3.56);
    key.target.position.set(.32, -.03, -1.42);
    key.color.setHex(0xffc389);
    key.intensity = 8;
    key.shadow.mapSize.set(4096, 4096);
    Object.assign(key.shadow.camera, { near: .1, far: 5, left: -.75, right: .75, top: .75, bottom: -.75 });
    key.shadow.camera.updateProjectionMatrix();
    key.shadow.normalBias = .00023;
    key.shadow.bias = -.000014;
    const metallic = new T.DirectionalLight(0xffe5ca, 1.48);
    metallic.position.set(.09, .86, -1.15);
    group.add(metallic, metallic.target);
    const earthshine = new T.DirectionalLight(0x328dff, 2.14);
    earthshine.position.set(.82, -1.14, .19);
    group.add(earthshine, earthshine.target);
  }
  const fill = new T.DirectionalLight(0xb4ccff, eclipse ? .47 : .84);
  fill.position.set(-0.95, 0.82, 0.45);
  group.add(key, key.target, fill, fill.target, new T.HemisphereLight(0x99c2ff, 0x2a2235, 0.7));
  const team = ({
    earth: 'alliance', palaven: 'turian', thessia: 'asari', horizon: 'alliance',
    surkesh: 'salarian', rannoch: 'quarian', deep_space: 'alliance', citadel: 'asari',
  } as const)[region];
  function ship(
    kind: string,
    x: number,
    y: number,
    z: number,
    length: number,
    angle: number,
    elevation: number,
    bank: number,
  ) {
    const built = instantiateShip(kind);
    built.group.add(createRefit(kind));
    finishHull(built.group);
    if (length > 0.74)
      built.group.traverse((o) => {
        if (o instanceof T.Mesh && !/lights|windows|engine|optic/.test(o.name))
          o.castShadow = o.receiveShadow = true;
      });
    const mount = new T.Group();
    mount.rotation.set(elevation, angle, bank, 'YXZ');
    mount.position.set(x, y, -z);
    mount.scale.setScalar(length / built.lengthUnits);
    group.add(mount);
    mount.add(built.group);
    if (kind === 'reaper_capital') {
      const pose = shipyardPose(built.group, SHIP_CLASSES[kind])!;
      pose.set('charge');
      pose.advance(0, true);
      const optic = pose.rig.emitter!;
      const glow = new T.Sprite(new T.SpriteMaterial({
        map: tex, color: 0xff1706, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
      }));
      glow.scale.setScalar(.22 * built.lengthUnits);
      glow.position.z = .027 * built.lengthUnits;
      const lens = new T.Sprite(new T.SpriteMaterial({
        map: tex, color: 0xffba6b, blending: T.AdditiveBlending, transparent: true, depthWrite: false, toneMapped: false,
      }));
      lens.scale.setScalar(.048 * built.lengthUnits);
      lens.position.z = .034 * built.lengthUnits;
      const light = new T.PointLight(0xff1802, .054, .39, 2);
      light.position.z = .064 * built.lengthUnits;
      optic.add(lens, glow, light);
      return;
    }
    if (built.engineNodes.length) {
      const sizes = built.engineNodes.map((_, i) => built.lengthUnits * 0.099 * (built.glowScales?.[i] ?? 1));
      const plume = buildPlume(built.engineNodes, sizes, plumeMaterial(built.glowColor, false), { seconds: 4 });
      plume.userData.thrust = 0.85;
      mount.add(plume);
    }
    for (const [index, pt] of built.engineNodes.entries()) {
      const scale = (built.glowScales?.[index] ?? 1) * built.lengthUnits;
      for (const [size, tint, opacity] of [
        [0.24, built.glowColor, 0.68],
        [0.082, 0x86e8ff, 0.92],
        [0.038, 0xffffff, 0.99],
      ] as const) {
        const halo = new T.Sprite(
          new T.SpriteMaterial({
            map: tex,
            color: tint,
            opacity,
            blending: T.AdditiveBlending,
            depthWrite: false,
            toneMapped: false,
            transparent: true,
          }),
        );
        halo.position.copy(pt);
        halo.position.z -= 0.007 * built.lengthUnits;
        halo.scale.setScalar(size * scale);
        mount.add(halo);
      }
    }
  }
  const hero = ({
    earth: 'alliance_dreadnought', palaven: 'turian_cruiser', thessia: 'asari_cruiser',
    rannoch: 'quarian_liveship', surkesh: 'salarian_cruiser', horizon: 'alliance_aegis_command',
    deep_space: 'alliance_frigate_thanix', citadel: 'destiny_ascension',
  } as const)[region];
  if (region === 'citadel') {
    const city = makeCitadel();
    city.position.set(2.43, .87, -5.4);
    city.rotation.set(.61, -1.14, -.28);
    city.scale.setScalar(.006);
    group.add(city);
  }
  if (eclipse) {
    // Frame both sides of the approaching line clear of the mission text.
    // The poses use the same shoulder and shutter solver as the shipyard.
    ship('reaper_capital', .292, .448, 2.61, 1.24, .771, .145, .025);
    ship('reaper_capital', -.057, .529, 3.94, .365, .82, .19, -.39);
    ship('reaper_capital', 2.075, .52, 3.93, .415, -.79, .14, .41);
    ship('reaper_capital', .173, .361, 5.91, .29, .77, .29, -.13);
    ship('reaper_capital', 2.249, .406, 5.43, .306, -.78, .24, .06);
    ship(hero, .286, -.078, 1.45, .930, -2.317, -.135, -.49);
    ship('alliance_cruiser', .955, .043, 2.27, .382, -2.32, -.087, -.26);
    ship('alliance_frigate', .343, -.427, 2.74, .221, -2.38, -.21, -.15);
    ship('alliance_fighter', -.046, -.127, 1.15, .084, -2.38, -.26, -.22);
    ship('alliance_fighter', .055, -.183, 1.32, .077, -2.39, -.23, -.27);
  } else {
    ship(hero, 0.338, region === 'citadel' ? -.092 : 0.058, 1.51,
      region === 'citadel' ? .5 : .88, -2.27, -0.305, -0.4);
    ship(team + '_frigate', 0.675, 0.403, 2.52, 0.36, -2.31, -0.22, -0.25);
    ship(team + '_cruiser', 0.21, 0.684, 3.19, 0.58, -2.36, -0.235, -0.25);
    ship(team + '_frigate', -0.205, 0.52, 3.34, 0.29, -2.32, -0.19, -0.34);
    ship(team + '_frigate', 0.174, -0.334, 2.77, 0.36, -2.42, -0.17, -0.25);
    ship(team + '_fighter', 0.097, -0.106, 1.21, 0.067, -2.44, -0.195, -0.25);
    ship(team + '_fighter', 0.201, -0.138, 1.36, 0.068, -2.35, -0.16, -0.27);
  }
  await globeMapsReady();
  renderer.render(scene, camera);
  const img = renderer.domElement.toDataURL('image/webp', eclipse ? .965 : .94);
  key.shadow.dispose();
  disposeEnvironment(sky);
  return img;
};
async function planetBadge(id: 'earth_orbit' | 'palaven_orbit' | 'thessia_orbit') {
  const env = buildEnvironment(id, false, 'ultra');
  const planet = env.planet!;
  const radius = (planet.geometry as T.SphereGeometry).parameters.radius;
  const normal = planet.position.clone().normalize().negate().lerp(env.sunDirection,.31).normalize();
  const view = new T.PerspectiveCamera(38.7,1,.1,400000);
  view.position.copy(normal).multiplyScalar(radius*3.02).add(planet.position);
  view.lookAt(planet.position);
  const scene = new T.Scene();
  scene.add(env.group);
  renderer.setSize(256,256);
  await globeMapsReady();
  renderer.render(scene,view);
  const data = renderer.domElement.toDataURL('image/webp',.97);
  disposeEnvironment(env);
  return data;
}
Object.assign(window, { renderShot: draw, planetBadge });
