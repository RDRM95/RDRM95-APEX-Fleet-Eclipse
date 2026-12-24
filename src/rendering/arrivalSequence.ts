import * as T from 'three';
import { Rng } from '@/core/rng';
import { FINAL_BURN, FIRST_TRANSIT, WAVE_CLEAR, type ArrivalFrame } from '../scenarios/arrival';
import { buildEnvironment, disposeEnvironment, makeCharonRelay } from './environment';
import { fleetSurface } from './fleetScale';
import { getShipTemplate } from './ships';

const V = T.Vector3;
const clamp = (v: number) => T.MathUtils.clamp(v, 0, 1);
const centre = new V(-76, 21, 0);
const TAU = Math.PI * 2;

/** The original capitals, with all the articulated limbs baked in for
 * the wide shot. Only the temporary transformed copies belong to us. */
function vanguardSurface() {
  const ship = getShipTemplate('reaper_capital');
  ship.group.updateMatrixWorld(true);
  const parts: T.InstancedMesh[] = [];
  ship.group.traverseVisible(node => {
    if (!(node instanceof T.Mesh)) return;
    const g = node.geometry.clone().applyMatrix4(node.matrixWorld);
    parts.push(new T.InstancedMesh(g, node.material, 1));
  });
  const geometry = fleetSurface(parts, ship.lengthUnits)!;
  for (const part of parts) { part.geometry.dispose(); part.dispose(); }
  return geometry.scale(1 / ship.lengthUnits, 1 / ship.lengthUnits, 1 / ship.lengthUnits);
}

function corona() {
  const data = new Uint8Array(128 * 128 * 4);
  for (let i = 0; i < data.length / 4; ++i) {
    const x = (i % 128 - 63.5) / 64, y = (Math.floor(i / 128) - 63.5) / 64;
    const r = Math.hypot(x, y), f = Math.max(0, 1 - r);
    const peak = Math.exp(-130 * r * r);
    data.set([65 + 190 * peak, 146 + 108 * f ** 4, 255,
      Math.min(255, 210 * f ** 3 + 200 * peak + 150 * f * Math.exp(-60 * Math.abs(y)))], i * 4);
  }
  const map = new T.DataTexture(data, 128, 128);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  return map;
}

function projectBase(map: T.Texture) {
  const root = new T.Group();
  root.name = 'Project Base';
  const geometry = new T.IcosahedronGeometry(1, 29);
  const p = geometry.getAttribute('position'), colours = new Float32Array(p.count * 3);
  const colour = new T.Color();
  // Sample in object space so duplicated vertices on faceted edges
  // land on the same seam even along the ridged fracture lines.
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), y = p.getY(i), z = p.getZ(i);
    let noise = 0;
    for (let f = 2; f < 90; f *= 2.13) {
      noise += (Math.sin(f * (1.9 * x + z)) * Math.sin(f * (y - x * .75)) *
        Math.cos(f * (z * 1.1 + y * .45))) / f;
    }
    const layer = Math.sin(19 * (y + .28 * x - z * .3) + 4 * noise);
    const m = 1 + noise * .47 + .03 * layer;
    p.setXYZ(i, x * m * 69, y * m * 55, z * m * 64);
    colour.setHSL(.062, .13 + .09 * layer, .188 + .18 * noise + .034 * layer).toArray(colours, i * 3);
  }
  geometry.setAttribute('color', new T.BufferAttribute(colours, 3));
  geometry.computeVertexNormals();
  root.add(new T.Mesh(geometry, new T.MeshStandardMaterial({ vertexColors: true, flatShading: true, roughness: .96 })));
  const alloy = new T.MeshStandardMaterial({ color: 0x84919c, metalness: .54, roughness: .45 });
  const jacket = new T.MeshStandardMaterial({ color: 0xd88937, metalness: .36 });
  const nozzle = new T.MeshStandardMaterial({ color: 0x37455c, metalness: .36 });
  const ice = new T.MeshBasicMaterial({ color: 0x70cbff });
  const plume = new T.SpriteMaterial({ map, blending: T.AdditiveBlending, depthWrite: false, toneMapped: false });
  const emitters: T.Sprite[] = [];
  const box = new T.BoxGeometry();
  function module(x: number, y: number, z: number, w: number, h: number, d: number, mat: T.Material) {
    const o = new T.Mesh(box, mat);
    o.position.set(x, y, z);
    o.scale.set(w, h, d);
    root.add(o);
    return o;
  }
  // An industrial settlement along the sunward ridge, with the thruster
  // frame anchored deep into the rock on three individual saddles.
  for (let i = 0; i < 8; i++) {
    const x = -33 + 8 * i, y = 56 + 4 * Math.sin(i * 1.22);
    module(x, y - 14, 18, 7, 28, 14, i % 4 ? alloy : jacket);
    module(x, y - 1, 25, 6, .76, 1, ice);
    if (i % 3 === 0) module(x, y, 17, .7, 19, .7, alloy);
  }
  const collar = new T.CylinderGeometry(10, 7.5, 24, 16).rotateX(Math.PI / 2);
  const rim = new T.TorusGeometry(9, 1.2, 8, 20);
  const disc = new T.CircleGeometry(8.7, 24);
  for (let i = 0; i < 3; i++) {
    const a = i * TAU / 3 + .37, x = Math.cos(a), y = Math.sin(a);
    module(25 * x, 25 * y, 47, 49, 15, 24, alloy).rotation.z = a;
    module(37 * x, 37 * y, 40, 18, 18, 40, jacket).rotation.z = a;
    const motor = new T.Mesh(collar, nozzle), lip = new T.Mesh(rim, alloy);
    const throat = new T.Mesh(disc, ice), glow = new T.Sprite(plume);
    motor.position.set(19 * x, 19 * y, 67);
    lip.position.set(19 * x, 19 * y, 79);
    throat.position.set(19 * x, 19 * y, 79.1);
    glow.position.set(19 * x, 19 * y, 83);
    root.add(motor, lip, throat, glow);
    emitters.push(glow);
  }
  return { root, burn(strength: number) {
    plume.opacity = .3 + .7 * strength;
    ice.color.setRGB(.06 + .85 * strength, .38 + .62 * strength, 1);
    emitters.forEach(s => s.scale.set(42 + 93 * strength, 34 + 68 * strength, 1));
  } };
}

function wavefront() {
  const material = new T.ShaderMaterial({
    transparent: true, depthWrite: false, blending: T.AdditiveBlending,
    uniforms: { age: { value: 0 } },
    vertexShader: `
      varying vec2 p;
      void main() {
        p = uv*2.-1.;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position,1.);
      }`,
    fragmentShader: `
      varying vec2 p;
      uniform float age;
      void main() {
        float r=length(p), a=atan(p.y,p.x), t=age;
        float radius=.022+.32*t;
        float edge=r-radius;
        float front=exp(-abs(edge)*205.)+.24*exp(-abs(edge)*48.);
        float pulse=exp(-r*(7.+10.*t))*exp(-.95*t);
        float crack=sin(23.*a+6.*sin(7.*a)+r*10.+t*4.);
        float ripple=sin(r*340.-t*7.+crack);
        float skin=exp(-abs(edge+.032)*42.)*(.28+.23*ripple);
        float rays=pow(max(0.,crack),10.)*pulse;
        float anamorphic=exp(-abs(p.y)*135.)*exp(-abs(p.x)*3.4-1.2*t);
        vec3 cold=vec3(.15,.58,1.)*(front+skin+.33*rays);
        vec3 core=vec3(.58,.87,1.)*(2.5*pulse+anamorphic);
        vec3 dust=vec3(.16,.23,.48)*exp(-r*4.)*exp(-.45*t);
        gl_FragColor=vec4((cold+core+dust)*(1.-smoothstep(.8,1.,r)),1.);
      }`,
  });
  return new T.Mesh(new T.PlaneGeometry(2650, 2650), material);
}

/** No private clock. Pausing or seeking the timed scenario also freezes
 * the lens, the relay bearings, the departure waves and blast debris. */
export function createArrivalSequence(host: HTMLElement, light=false) {
  const renderer = new T.WebGLRenderer({ antialias: !light, powerPreference: 'high-performance' });
  const canvas = renderer.domElement;
  canvas.style.cssText = 'display:block;width:100%;height:100%;pointer-events:none';
  canvas.setAttribute('aria-hidden', 'true');
  host.appendChild(canvas);
  const scene = new T.Scene(), camera = new T.PerspectiveCamera(38, 1, 1, 500_000);
  const env = buildEnvironment('deep_space', false, light?'low':'high');
  const group = env.group, map = corona();
  const rng = new Rng('Alpha Relay');
  const sun = new T.DirectionalLight(0xffe0bd, 3.5);
  sun.position.set(1, .85, .65);
  const kick = new T.DirectionalLight(0x669bff, 5);
  kick.position.set(-.7, .3, -1);
  const field = new T.PointLight(0x338aff, 33_000, 480, 2);
  field.position.copy(centre).z += 60;
  scene.add(group, new T.HemisphereLight(0xc2dcff, 0x48374e, 1.16), sun, kick, field);
  const relay = makeCharonRelay();
  relay.rotation.set(.1, -.45, .08);
  relay.scale.setScalar(.86);
  relay.position.copy(centre).sub(new V(-131, -16, 0).multiplyScalar(.86).applyEuler(relay.rotation));
  const base = projectBase(map), shock = wavefront();
  shock.position.copy(centre).z += 35;
  group.add(relay, base.root, shock);

  const fleet = Array.from({ length: 176 }, (_, i) => {
    const wave = Math.floor(i / 22), lane = i % 22;
    const phase = lane * 2.39996 + wave;
    const spread = Math.sqrt((lane + .5) / 22);
    const y = Math.sin(phase) * spread, z = Math.cos(phase) * spread;
    const entry = new V(rng.range(275, 560), y * 248 + 32, z * 222 - 136);
    const direction = centre.clone().sub(entry).normalize();
    const orient = new T.Quaternion().setFromUnitVectors(new V(0,0,1), direction);
    const at = (wave * .2 + lane * (.1 / 21)) * WAVE_CLEAR / 1.5;
    return { entry, direction, orient, at, size: rng.range(16, 39), y, z };
  });
  const hulls = new T.InstancedMesh(vanguardSurface(),
    new T.MeshStandardMaterial({ vertexColors: true, emissive: 0x151325, side: T.DoubleSide }), fleet.length);
  const flares = new T.InstancedMesh(new T.PlaneGeometry(),
    new T.MeshBasicMaterial({ map, transparent: true, depthWrite: false, blending: T.AdditiveBlending }), fleet.length);
  const splinters = new T.InstancedMesh(new T.IcosahedronGeometry(1),
    new T.MeshStandardMaterial({ color: 0x94afcc, emissive: 0x151c30, flatShading: true }), 420);
  const debris = Array.from({ length: splinters.instanceMatrix.count }, () => {
    const a = rng.range(0, TAU), speed = rng.range(28, 376);
    return { vector: new V(Math.cos(a), Math.sin(a), rng.range(-.6, .6)).multiplyScalar(speed),
      size: rng.range(.6, 4), spin: rng.range(-5, 5) };
  });
  for (const mesh of [hulls, flares, splinters]) {
    mesh.frustumCulled = false;
    mesh.instanceMatrix.setUsage(T.DynamicDrawUsage);
    group.add(mesh);
  }
  const transform = new T.Object3D();
  let width = 0, height = 0, previous = NaN;
  return {
    renderer,
    update(frame: ArrivalFrame) {
      if (frame.time === previous && host.clientWidth === width && host.clientHeight === height) return;
      previous = frame.time;
      if (host.clientWidth !== width || host.clientHeight !== height) {
        width = Math.max(1, host.clientWidth);
        height = Math.max(1, host.clientHeight);
        camera.aspect = width / height;
        camera.updateProjectionMatrix();
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, (light?1024:3840) / width, (light?576:2160) / height));
        renderer.setSize(width, height, false);
      }
      const t = frame.time, age = frame.sinceImpact;
      const burn = frame.burn == null ? 0 : clamp((t - frame.burn) / FINAL_BURN);
      const dolly = clamp((t + 20) / 24), pull = age == null ? 0 : 1 - Math.exp(-age * .75);
      const d = 1140 - dolly * 186 + pull * 270;
      camera.position.set(-94 + 202 * dolly, 125 - 94 * dolly, d * Math.max(1, 1.58 / camera.aspect));
      camera.lookAt(-12 - 36 * pull, -20, 0);
      for (const sky of env.skyObjects) sky.position.copy(camera.position);
      relay.setTime(t + 20);
      relay.visible = base.root.visible = age == null;
      base.root.position.set(-394 + 4.5 * (t + 20), -26 - 1.8 * (t + 20), 235 - 1.2 * (t + 20));
      base.root.position.lerp(centre, burn * burn);
      base.root.rotation.set(.42 - .12 * dolly, -.46 + .05 * dolly, -.24 + .009 * t);
      base.burn(clamp(burn * 12));
      shock.visible = splinters.visible = age != null;
      field.intensity = age == null ? 32000 + 16000 * burn : 3_000_000 * Math.exp(-age * 3);
      if (age != null) {
        shock.material.uniforms.age.value = age;
        shock.quaternion.copy(camera.quaternion);
        debris.forEach(({ vector, size, spin }, i) => {
          transform.position.copy(vector).multiplyScalar(.12 + age).add(centre);
          transform.rotation.set(spin, spin * age, 2 * spin * age);
          transform.scale.set(size, size * .42, size * 2.4);
          transform.updateMatrix();
          splinters.setMatrixAt(i, transform.matrix);
        });
        splinters.instanceMatrix.needsUpdate = true;
      }
      let count = 0, lights = 0;
      for (const f of fleet) {
        const elapsed = t - f.at;
        if (elapsed < 0) continue;
        const intercepted = frame.outcome === 'hit' && age !== null;
        const pass = clamp(elapsed / (FIRST_TRANSIT - f.at));
        const launch = intercepted ? 0 : clamp((t - FIRST_TRANSIT) / .35);
        const missed = frame.outcome === 'early' && age != null;
        const target = transform.position.copy(f.entry).lerp(centre, pass);
        target.y += f.y * 45 * pass;
        target.z += f.z * 42 * pass;
        if (missed) {
          // The exit corridor collapses prematurely. The surviving ships
          // break off before the wave can carry them through the relay.
          if (frame.impact != null && frame.impact >= f.at) {
            if (target.distanceTo(centre) < age * 520) continue;
          } else continue;
        } else {
          if (intercepted && target.distanceTo(centre) < age * 520) continue;
          target.x += launch * launch * 1470;
          target.y += launch * 400;
        }
        if (launch === 1 && !missed) continue;
        transform.quaternion.copy(f.orient);
        transform.scale.setScalar(f.size);
        transform.updateMatrix();
        hulls.setMatrixAt(count++, transform.matrix);
        const flash = Math.max(1 - elapsed * 2.65, launch);
        if (flash <= 0) continue;
        transform.quaternion.copy(camera.quaternion);
        transform.scale.set(f.size * flash * (4 + 9 * flash), f.size * flash * 2.45, 1);
        transform.updateMatrix();
        flares.setMatrixAt(lights++, transform.matrix);
      }
      hulls.count = count;
      flares.count = lights;
      hulls.instanceMatrix.needsUpdate = flares.instanceMatrix.needsUpdate = true;
      renderer.render(scene, camera);
    },
    dispose(holdLastFrame = false) {
      // Read the last rendered frame before the browser composites it.
      // The debrief can then stay up indefinitely without a live GL context
      // or a second full-size drawing buffer during the intercept.
      if (holdLastFrame && canvas.isConnected) {
        const still = canvas.cloneNode(false) as HTMLCanvasElement;
        const context = still.getContext('2d', { alpha: false });
        if (context) {
          context.drawImage(canvas, 0, 0);
          canvas.replaceWith(still);
        }
      }
      hulls.dispose(); flares.dispose(); splinters.dispose();
      disposeEnvironment(env);
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
