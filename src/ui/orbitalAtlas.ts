import * as T from 'three';
import { buildEnvironment, disposeEnvironment, type EnvironmentBuild } from '@/rendering/environment';
import { globeMapsReady, moonPosition, secondaryMoonPosition } from '@/rendering/orbit/globe';
import { LOCATIONS, locationIds, type LocationId } from '@/rendering/locations';
import { TONE_EXPOSURE } from '@/rendering/sceneColour';
import type { App } from './app';
import { el } from './dom';
import './orbitalAtlas.css';

// The viewer uses the actual battle scene. Camera coordinates are in render units,
// with separate foci for the two satellites of Palaven, Luna and the relay at Pluto.
interface Focus {
  label: string;
  center: T.Vector3;
  eye: T.Vector3;
  field: number;
  sky?: boolean;
  moving?: boolean;
  minAspect?: number;
}
const landmarks: Record<string, string> = {
  Phobos: 'The dark inner moon passes over Mars several times a day. The deep basin on the near slope is Stickney crater.',
  'Valles Marineris': 'A chain of canyons breaks across the equatorial plateau. The extinct shields of Tharsis rise to its west.',
  'Trebia approach': 'Fires across Palaven mark the front beyond Menae. Relief ships cross the gap here on the way down to the planet.',
  'Docking axis': 'The stationary spine carries the berths. Personnel cross a transfer collar to reach the rotating habitation ring.',
  Arcturus: 'The orange giant Arcturus lights the Alliance fleet anchorage. Docking traffic can line up on the station against the bright disc.',
  Luna: 'The Moon keeps one hemisphere turned toward Earth. From the Alliance facilities on Luna, the planet dominates the sky.',
  'Impact field': 'Old craters under younger ones. The Alliance graded the ground nearby for its surface batteries.',
  Earthrise: 'Earth stands almost still in the lunar sky. Every shot the Teraton guns fire is fired in sight of it.',
  Menae: 'Palaven fills the sky above the main turian staging ground. The Hierarchy coordinates the defence of the homeworld from this moon.',
  Nanus: 'The second moon of Palaven shares the Trebia sky with Menae. The fleet is fighting below, between the moons and the planet.',
  Pluto: 'At the edge of Sol, the discovery that Charon housed a frozen mass relay opened the route to Arcturus.',
  Presidium: 'The Presidium ring houses the embassies. The Citadel Tower reaches from the inner rim toward the axis of the station.',
  'Relay core': 'Nested rings turn around a suspended blue core. The paired rails mark the departure corridor to Arcturus.',
};
const vec = (x = 0, y = 0, z = 0) => new T.Vector3(x, y, z);
const sky = (label: string, center: T.Vector3, field: number): Focus => ({ label, center, eye: vec(), field, sky: true });

function targets(id: LocationId, env: EnvironmentBuild): Focus[] {
  const title = LOCATIONS[id].name;
  const foci: Focus[] = [];
  if (id === 'arcturus') {
    const yard = env.group.getObjectByName('Arcturus Station')!;
    foci.push({ label:title, center:yard.position, eye:yard.localToWorld(vec(290,520,462)),
      field:38, moving:true, minAspect:1.15 });
    foci.push({ label:'Docking axis', center:yard.localToWorld(vec(0,0,60)),
      eye:yard.localToWorld(vec(-68,-110,350)), field:45, moving:true, minAspect:1.18 });
    foci.push(sky('Arcturus',env.sunDirection,19));
  }
  if (id === 'menae_orbit') foci.push(sky('Trebia approach',vec(-.56,-.246,-.82),69));
  if (id === 'relay') {
    const relay = env.group.getObjectByName('charon-mass-relay')!;
    const center = relay.getWorldPosition(vec());
    foci.push({ label: title, center, eye: center.clone().add(vec(310,160,1080)), field: 34, moving: true, minAspect: 1.32 });
    const core = relay.getObjectByName('Relay field core')!.getWorldPosition(vec());
    foci.push({ label: 'Relay core', center: core, eye: core.clone().add(vec(-64,42,315)), field: 38, moving: true });
  }
  if (env.planet) {
    const center = env.planet.position;
    const radius = (env.planet.geometry as T.SphereGeometry).parameters.radius;
    const normal = id==='mars_orbit' ? vec(.23,.72,-.65).normalize() :
      center.clone().normalize().negate().lerp(env.sunDirection, id === 'relay' ? .74 : .25).normalize();
    const eye = normal.multiplyScalar(radius * 3.15).add(center);
    foci.push({ label: id === 'relay' ? 'Pluto' : title, center, eye, field: 49 });
  }
  if (id === 'luna_orbit') {
    foci.length = 0;
    const ground = env.ground!, top = ground.centre.clone().add(vec(0, ground.radius, 0));
    foci.push({ label:title, center:top.clone().add(vec(-500,0,-1500)), eye:top.clone().add(vec(700,780,1500)), field:52 },
      { label:'Impact field', center:top.clone().add(vec(900,0,-500)), eye:top.clone().add(vec(1500,360,400)), field:46 },
      sky('Earthrise', vec(-.95,.04,-.18), 34));
  }
  if (id === 'earth_orbit') foci.push(sky('Luna', moonPosition(0), 9));
  if (id === 'mars_orbit') {
    const phobos = env.group.getObjectByName('Phobos')!;
    foci.push({ label:'Phobos', center:phobos.position, eye:phobos.position.clone().add(vec(204,46,64)), field:36 });
    const center = env.planet!.position;
    const nadir = vec(.28,.95,-.18).normalize();
    const pole = vec(.14,.31,.94).normalize();
    const east = vec().crossVectors(pole,nadir).normalize();
    const valley = vec().crossVectors(east,pole).addScaledVector(pole,-.2).normalize();
    foci.push({ label:'Valles Marineris', center:center.clone().addScaledVector(valley,15000),
      eye:center.clone().addScaledVector(valley,24000).addScaledVector(pole,4600), field:37 });
  }
  if (id === 'menae_orbit') {
    const center = env.group.getObjectByName('Palaven')!.position;
    foci.push({ label:'Palaven', center, eye:center.clone().add(vec(72000,8100,45200)), field:54 });
  }
  if (id === 'palaven_orbit') foci.push(sky('Menae', moonPosition(1), 10), sky('Nanus', secondaryMoonPosition(), 6));
  if (id === 'dark_space') foci.push(sky('Milky Way', vec(.45, -.26, .85), 51));
  if (id === 'deep_space') foci.push(sky('Galactic plane', vec(.18, -.18, -.93), 64));
  if (id === 'collector_base') foci.push({ label: title, center: vec(1270,-475,690), eye: vec(), field: 46 });
  if (id === 'citadel') {
    const station = env.group.getObjectByName('citadel')!;
    const center = station.localToWorld(vec(0, 0, 260));
    foci.push({ label: title, center, eye: center.clone().add(vec(734, -197, -7)), field: 43 },
      { label: 'Presidium', center: station.localToWorld(vec(0, 0, 20)),
        eye: station.localToWorld(vec(58, -45, 171)), field: 36 });
  }
  return foci;
}

export function openAtlas(app: App, start: LocationId, choose: (id: LocationId) => void, fromBuilder = false) {
  const panel = el('dialog', { class: 'orbital-atlas', 'aria-label': 'Orbital atlas' });
  const canvas = el('canvas', { tabIndex: 0, 'aria-label': 'Drag to look around, scroll to zoom' });
  const title = el('h2', { 'aria-live': 'polite' });
  const system = el('div', { class: 'atlas-system' });
  const brief = el('p');
  const focusBar = el('div', { class: 'atlas-focus' });
  const status = el('span', { role: 'status', class: 'atlas-status' });
  const list = el('nav', { 'aria-label': 'Locations' });
  const btn = (label: string, action: () => void, title = label) =>
    el('button', { type: 'button', title, 'aria-label': title, onclick: action }, label);
  const close = btn('←  Back', () => panel.close(), 'Close orbital atlas');
  const use = btn(fromBuilder ? 'Select battlefield' : 'Plan battle', () => {
    panel.close();
    choose(id);
  });
  use.className = 'atlas-use';
  const zoom = el('output');
  const actions = el('div', { class: 'atlas-tools' }, [
    btn('−', () => scale(1.24), 'Zoom out'), zoom, btn('+', () => scale(.8), 'Zoom in'), btn('Reset', reset),
  ]);
  panel.append(el('aside', {}, [close, el('h1', {}, 'Orbital Atlas'), list]),
    el('main', {}, [
      el('div', { class: 'atlas-view' }, [canvas, status, focusBar, actions,
        el('small', {}, 'Drag to look around   /   Scroll to zoom')]),
      el('section', {}, [el('div', {}, [system, title, brief]), use]),
    ]));
  const source = document.activeElement;
  document.body.append(panel);
  panel.showModal();

  let id = start;
  let scene: T.Scene, renderer: T.WebGLRenderer | undefined;
  let environment: EnvironmentBuild | undefined;
  let focus: Focus | undefined;
  const camera = new T.PerspectiveCamera(52, 1, .05, 420000);
  const spherical = new T.Spherical();
  const offset = vec();
  let field = 0;
  let frame = 0, motionTimer = 0;
  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  const openedAt = performance.now();
  const draw = (now: number) => {
    frame = 0;
    clearTimeout(motionTimer);
    if (!renderer || !focus || !panel.open || !canvas.clientWidth) return;
    const w = canvas.clientWidth, h = Math.max(1, canvas.clientHeight);
    if (w !== size.x || h !== size.y) {
      renderer.setSize(w, h, false);
      size.set(w, h);
    }
    camera.aspect = w / h;
    // The gate is wider than the usual globe view. Keep the tips on
    // screen even in a narrow atlas window, preserving manual zoom.
    camera.fov = focus.minAspect && camera.aspect < focus.minAspect
      ? Math.min(130,T.MathUtils.radToDeg(2*Math.atan(Math.tan(T.MathUtils.degToRad(field/2))*focus.minAspect/camera.aspect)))
      : field;
    camera.updateProjectionMatrix();
    offset.setFromSpherical(spherical);
    if (focus.sky) {
      camera.position.copy(focus.eye);
      camera.lookAt(offset);
    } else {
      camera.position.copy(focus.center).add(offset);
      camera.lookAt(focus.center);
    }
    if (focus.moving && environment?.animateLandmark && !reducedMotion.matches && !app.prefs.graphics.reducedFlash) {
      environment.animateLandmark(Math.max(0, now-openedAt)*.001);
      // Keep all other views demand-driven. Do not keep a WebGL frame
      // running for Pluto, which shares this environment with the gate.
      motionTimer = window.setTimeout(invalidate, 24);
    }
    renderer.render(scene, camera);
    zoom.value = (focus.field / field).toFixed(1) + '×';
    if (canvas.dataset.ready !== id) canvas.dataset.ready = id;
  };
  const size = new T.Vector2();
  const invalidate = () => { if (!frame && panel.open) frame = requestAnimationFrame(draw); };
  function scale(factor: number) {
    if (!focus) return;
    field = T.MathUtils.clamp(field * factor, focus.field * .24, Math.min(90, focus.field * 1.85));
    invalidate();
  }
  function reset() {
    if (!focus) return;
    field = focus.field;
    spherical.setFromVector3(focus.sky ? focus.center : focus.eye.clone().sub(focus.center));
    invalidate();
  }
  function select(next: LocationId) {
    id = next;
    const info = LOCATIONS[id];
    title.textContent = info.name;
    system.textContent = info.cluster + '   /   ' + info.system;
    brief.textContent = info.note;
    list.querySelectorAll('button').forEach(node =>
      node.setAttribute('aria-pressed', String(node.dataset.location === id)));
    list.querySelector('[aria-pressed=true]')?.scrollIntoView({ block: 'nearest' });
    if (!renderer) return;
    if (environment) {
      scene.remove(environment.group);
      disposeEnvironment(environment);
    }
    delete canvas.dataset.ready;
    environment = buildEnvironment(next, false, app.prefs.graphics.quality);
    scene.add(environment.group);
    key.position.copy(environment.sunDirection).multiplyScalar(20_000);
    const views = targets(id, environment);
    canvas.setAttribute('aria-label', info.name + ' in 3D. Drag to look around, scroll to zoom.');
    focus = views[0];
    focusBar.replaceChildren();
    if (views.length > 1) {
      views.forEach((view, index) => {
        const b = btn(view.label, () => {
          focus = view;
          title.textContent = view.label;
          brief.textContent = landmarks[view.label] ?? info.note;
          system.textContent = info.cluster + '   /   ' + info.system + (index ? '   /   ' + info.name : '');
          focusBar.querySelectorAll('button').forEach(other => other.setAttribute('aria-pressed', String(other === b)));
          reset();
        });
        b.setAttribute('aria-pressed', String(index === 0));
        focusBar.append(b);
      });
    }
    reset();
  }
  const key = new T.DirectionalLight(0xffefd9, 3.5);
  for (const [n, name] of locationIds.entries()) {
    const b = btn(LOCATIONS[name].name, () => { app.playUi('ui_click'); select(name); });
    b.dataset.location = name;
    b.prepend(el('span', {}, String(n + 1).padStart(2, '0')));
    list.append(b);
  }
  panel.addEventListener('keydown', event => {
    const delta = event.key === 'ArrowUp' ? -1 : event.key === 'ArrowDown' ? 1 : 0;
    if (delta) {
      event.preventDefault();
      const index = (locationIds.indexOf(id) + delta + locationIds.length) % locationIds.length;
      select(locationIds[index]);
      list.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus({ preventScroll: true });
    }
    if (event.key === '+' || event.key === '=') scale(.8);
    if (event.key === '-') scale(1.24);
    if (event.key.toLowerCase() === 'r') reset();
  });
  let lastX = 0, lastY = 0;
  canvas.onpointerdown = event => {
    lastX = event.clientX;
    lastY = event.clientY;
    canvas.setPointerCapture(event.pointerId);
  };
  canvas.onpointermove = event => {
    if (!focus || !canvas.hasPointerCapture(event.pointerId)) return;
    const gain = T.MathUtils.degToRad(field) / Math.max(1, canvas.clientHeight);
    spherical.theta -= (event.clientX - lastX) * gain * (focus.sky ? -1 : 1);
    spherical.phi -= (event.clientY - lastY) * gain;
    spherical.makeSafe();
    lastX = event.clientX;
    lastY = event.clientY;
    invalidate();
  };
  canvas.ondblclick = reset;
  canvas.onwheel = event => {
    event.preventDefault();
    scale(Math.exp(T.MathUtils.clamp(event.deltaY * .0015, -.3, .3)));
  };
  const resize = new ResizeObserver(invalidate);
  resize.observe(canvas);
  reducedMotion.addEventListener('change', invalidate);
  panel.onclose = () => {
    resize.disconnect();
    clearTimeout(motionTimer);
    reducedMotion.removeEventListener('change', invalidate);
    cancelAnimationFrame(frame);
    if (environment) disposeEnvironment(environment);
    renderer?.dispose();
    renderer?.forceContextLoss();
    panel.remove();
    if (source instanceof HTMLElement && source.isConnected) source.focus();
  };
  try {
    renderer = new T.WebGLRenderer({ canvas, antialias: app.prefs.graphics.quality !== 'low', logarithmicDepthBuffer: true });
    renderer.setPixelRatio(Math.min(devicePixelRatio, app.prefs.graphics.pixelRatioCap));
    renderer.toneMapping = T.ACESFilmicToneMapping;
    renderer.toneMappingExposure = TONE_EXPOSURE;
    scene = new T.Scene();
    scene.add(key, new T.HemisphereLight(0xc3ddff, 0x97735e, 1.12));
    const fill = new T.DirectionalLight(0xa1bfff, 1.5);
    fill.position.set(-1, 1, 1);
    scene.add(fill);
    void globeMapsReady().then(invalidate).catch(() => {
      if (panel.open) status.textContent = 'Surface maps unavailable';
    });
  } catch {
    status.textContent = 'Preview requires WebGL 2';
  }
  select(start);
}
