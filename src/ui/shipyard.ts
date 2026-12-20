import type { ShipClassDef } from '@/data/types';
import { el, fmtNum } from './dom';
import { ShipyardScene, lighting, type Lighting } from './shipyardScene';
import type { YardPose } from './shipyardPose';
import './shipyard.css';

const poseLabels: Record<YardPose, [name: string, detail: string]> = {
  static: ['Static', 'Original model pose'],
  travel: ['Travel', 'Limbs swept forward'],
  combat: ['Combat', 'Arms spread, claws curled'],
  charge: ['Charge', 'Shutters open, aperture lit'],
};
let poseGroup = 0;

const views = {
  quarter: ['Quarter', 2.24, 0.39],
  side: ['Side', Math.PI / 2, 0],
  top: ['Top', Math.PI / 2, Math.PI / 2],
  bow: ['Bow', 0, 0],
  stern: ['Stern', Math.PI, 0],
} as const;
type View = keyof typeof views;
const clamp = (v: number, min: number, max: number): number => Math.min(max, Math.max(min, v));

/** One isolated renderer per visit. The default stationary inspection view
 * only draws on demand. An optional turntable pauses when scrolled offscreen. */
export function createShipyard(preview?: { pose: string | null; expand: boolean }) {
  const canvas = el('canvas', {
    'data-shipyard': '',
    tabIndex: 0,
    'aria-label': '3D ship view',
    'aria-description': 'Arrow keys orbit. Plus and minus zoom. Home restores the original view.',
  });
  const scale = el('span', { class: 'yard-scale' });
  const length = el('span', { class: 'yard-length' });
  const name = el('span', { class: 'yard-vessel' });
  const message = el('p', { class: 'yard-message', role: 'status' }, 'Preparing ship view…');
  const zoomReadout = el('span', { class: 'yard-zoom' });
  const element = el('section', { class: 'shipyard', 'aria-label': 'Shipyard', 'data-state': 'loading' });
  const dialog = el('dialog', { class: 'yard-dialog', 'aria-label': 'Expanded ship view' });
  const host = el('div', { class: 'yard-host' }, [element, dialog]);

  const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
  let current: ShipClassDef;
  let scene: ShipyardScene | undefined;
  let yaw = 0,
    tilt = 0,
    zoom = 1;
  let spinning = false,
    visible = true,
    disposed = false;
  let frame = 0,
    previous = 0;
  let chosen: View | 'free' = 'quarter';

  function unavailable(text: string) {
    message.textContent = text;
    element.dataset.state = 'unavailable';
    spinning = false;
    if (dialog.open) dialog.close();
    if (frame) cancelAnimationFrame(frame);
    frame = 0;
  }

  function schedule() {
    if (!disposed && scene && !frame && visible && !document.hidden && element.dataset.state !== 'unavailable') {
      frame = requestAnimationFrame(draw);
    }
  }

  function draw(time: number) {
    frame = 0;
    if (!scene || disposed || !visible || document.hidden) return;
    const seconds = Math.max(0, Math.min(.1, (time - previous) / 1000));
    if (spinning) yaw += Math.min(.05, seconds) * .3;
    previous = time;
    let moving = false;
    try {
      moving = scene.advancePose(seconds, reducedMotion.matches);
      const metresPerPixel = scene.draw(yaw, tilt, zoom);
      if (metresPerPixel > 0) {
        const target = metresPerPixel * Math.min(110, canvas.clientWidth * 0.19);
        const decade = 10 ** Math.floor(Math.log10(target));
        const interval = decade * (target >= 5 * decade ? 5 : target >= 2 * decade ? 2 : 1);
        scale.style.width = interval / metresPerPixel + 'px';
        const label = fmtNum(interval, 3) + ' m';
        if (scale.textContent !== label) scale.textContent = label;
        element.dataset.state = 'ready';
      }
    } catch {
      unavailable('The 3D view could not be drawn. Catalogue data remains available below.');
    }
    if (spinning || moving) schedule();
  }

  function markView() {
    element.dataset.view = chosen;
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.dataset.yardView === chosen));
    spin.setAttribute('aria-pressed', String(spinning));
    spin.textContent = spinning ? 'Stop' : 'Spin';
    zoomReadout.textContent = Math.round(zoom * 100) + '%';
    element.dataset.zoom = zoom.toFixed(2);
    minus.disabled = zoom <= 0.5;
    plus.disabled = zoom >= 4;
    schedule();
  }

  function preset(view: View) {
    chosen = view;
    spinning = false;
    yaw = view === 'quarter' && current.faction === 'reaper' ? 0.78 : views[view][1];
    tilt = views[view][2];
    zoom = 1;
    markView();
  }
  function orbit(x: number, y: number) {
    chosen = 'free';
    spinning = false;
    yaw -= x;
    tilt = clamp(tilt + y, -Math.PI / 2, Math.PI / 2);
    markView();
  }
  function magnify(factor: number) {
    zoom = clamp(zoom * factor, 0.5, 4);
    markView();
  }
  function reset() {
    selectPose('static');
    light.value = 'dock';
    scene?.setLight('dock');
    preset('quarter');
  }

  function action(id: string, label: string, title: string, run: () => void) {
    return el(
      'button',
      { type: 'button', 'data-yard-action': id, title, 'aria-label': title, onclick: run },
      label,
    );
  }
  const buttons = (Object.keys(views) as View[]).map((view) =>
    el(
      'button',
      {
        type: 'button',
        'data-yard-view': view,
        onclick: () => preset(view),
      },
      views[view][0],
    ),
  );
  const minus = action('zoom-out', '−', 'Zoom out', () => magnify(0.8));
  const plus = action('zoom-in', '+', 'Zoom in', () => magnify(1.25));
  const model = el('select', { 'aria-label': 'Model detail', 'data-yard-model': '' }, [
    el('option', { value: 'refit' }, 'Detailed'),
    el('option', { value: 'base' }, 'Base hull'),
  ]);
  model.addEventListener('change', () => {
    scene?.setOriginal(model.value === 'base');
    element.dataset.model = model.value;
    schedule();
  });
  element.dataset.model = 'refit';
  const spin = action('spin', 'Spin', 'Rotate automatically', () => {
    spinning = !spinning;
    chosen = 'free';
    previous = performance.now();
    markView();
  });
  const light = el(
    'select',
    { 'data-yard-light': '', 'aria-label': 'Shipyard lighting' },
    Object.entries(lighting).map(([id, option]) => el('option', { value: id }, option.label)),
  );
  light.addEventListener('change', () => {
    scene?.setLight(light.value as Lighting);
    schedule();
  });
  // Native radio controls provide a single tab stop, arrow navigation and
  // checked state. Each embedded or expanded yard owns an independent group.
  const poseName = 'yard-pose-' + ++poseGroup;
  const description = el('span', { class: 'yard-pose-detail', 'aria-live': 'polite' });
  const poses = (Object.keys(poseLabels) as YardPose[]).map(id => {
    const [name, detail] = poseLabels[id];
    const input = el('input', { name: poseName, type: 'radio', value: id, 'data-yard-pose': id,
      onchange: () => selectPose(id) });
    const label = el('label', { title: detail }, [input, el('span', {}, name)]);
    return { id, input, label };
  });
  const poseBar = el('div', { class: 'yard-poses', role: 'radiogroup', 'aria-label': 'Ship pose', hidden: true }, [
    el('span', { class: 'yard-pose-title' }, 'Pose'),
    el('div', { class: 'yard-pose-options' }, poses.map(p => p.label)),
    description,
  ]);
  function selectPose(id: YardPose) {
    for (const pose of poses) pose.input.checked = pose.id === id;
    element.dataset.pose = id;
    description.textContent = poseLabels[id][1];
    scene?.setPose(id);
    previous = performance.now();
    schedule();
  }
  const expand = action('expand', 'Expand', 'Expand ship view', () => {
    if (dialog.open) {
      dialog.close();
      return;
    }
    dialog.append(element);
    dialog.showModal();
    expand.textContent = 'Close';
    expand.setAttribute('aria-label', 'Close expanded view');
    expand.title = 'Close expanded view';
    canvas.focus({ preventScroll: true });
    schedule();
  });
  dialog.addEventListener('close', () => {
    if (disposed || dialog.open) return;
    host.prepend(element);
    expand.textContent = 'Expand';
    expand.setAttribute('aria-label', 'Expand ship view');
    expand.title = 'Expand ship view';
    expand.focus({ preventScroll: true });
    schedule();
  });
  element.append(
    el('div', { class: 'yard-stage' }, [
      el('div', { class: 'yard-banner' }, [el('span', { class: 'yard-tag' }, '3D SHIPYARD'), name, length]),
      canvas,
      message,
      el('div', { class: 'yard-legend' }, [el('span', {}, 'Drag to orbit · Scroll to zoom'), scale]),
    ]),
    poseBar,
    el('div', { class: 'yard-controls' }, [
      el('div', { class: 'yard-views', role: 'group', 'aria-label': 'Viewing angle' }, buttons),
      el('div', { class: 'yard-magnify' }, [minus, zoomReadout, plus]),
      el('div', { class: 'yard-options' }, [
        model,
        light,
        spin,
        action('reset', 'Reset', 'Reset ship view', reset),
        expand,
      ]),
    ]),
  );

  const pointers = new Map<number, { x: number; y: number }>();
  function separation(): number {
    const [a, b] = pointers.values();
    return Math.hypot(a.x - b.x, a.y - b.y);
  }
  canvas.addEventListener('pointerdown', (e) => {
    if (e.button !== 0 || pointers.size >= 2) return;
    canvas.setPointerCapture(e.pointerId);
    pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    canvas.focus({ preventScroll: true });
    if (spinning) orbit(0, 0);
  });
  canvas.addEventListener('pointermove', (e) => {
    const p = pointers.get(e.pointerId);
    if (!p) return;
    const old = pointers.size === 2 ? separation() : 0;
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (old > 0) magnify(separation() / old);
    else orbit(dx * 0.009, dy * 0.009);
  });
  for (const type of ['pointerup', 'pointercancel', 'lostpointercapture'] as const) {
    canvas.addEventListener(type, (e) => pointers.delete(e.pointerId));
  }
  canvas.addEventListener(
    'wheel',
    (e) => {
      if (e.ctrlKey) return;
      e.preventDefault();
      magnify(Math.exp(-clamp(e.deltaY * (e.deltaMode ? 16 : 1), -160, 160) * 0.002));
    },
    { passive: false },
  );
  canvas.addEventListener('dblclick', reset);
  canvas.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    switch (e.key) {
      case 'ArrowLeft':
        orbit(-0.14, 0);
        break;
      case 'ArrowRight':
        orbit(0.14, 0);
        break;
      case 'ArrowDown':
        orbit(0, -0.14);
        break;
      case 'ArrowUp':
        orbit(0, 0.14);
        break;
      case '+':
      case '=':
        magnify(1.25);
        break;
      case '-':
        magnify(0.8);
        break;
      case 'Home':
        reset();
        break;
      default:
        return;
    }
    e.preventDefault();
  });

  function select(ship: ShipClassDef) {
    current = ship;
    element.dataset.ship = ship.id;
    name.textContent = ship.name;
    length.textContent = fmtNum(ship.lengthM.value, 2) + ' m';
    canvas.setAttribute('aria-label', '3D view of ' + ship.name);
    if (!scene) return;
    try {
      scene.select(ship);
      poseBar.hidden = !scene.articulated;
      selectPose('static');
      scene.setOriginal(model.value === 'base');
      element.dataset.state = 'loading';
      preset('quarter');
    } catch {
      unavailable('This model could not be displayed. Its catalogue entry is available below.');
    }
  }

  const resize = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(schedule);
  const visibility =
    typeof IntersectionObserver === 'undefined'
      ? undefined
      : new IntersectionObserver((entries) => {
          visible = entries[entries.length - 1].isIntersecting;
          schedule();
        });
  const removed = new MutationObserver(() => {
    if (host.isConnected) return;
    disposed = true;
    removed.disconnect();
    resize?.disconnect();
    visibility?.disconnect();
    document.removeEventListener('visibilitychange', schedule);
    reducedMotion.removeEventListener('change', schedule);
    window.removeEventListener('resize', schedule);
    if (frame) cancelAnimationFrame(frame);
    scene?.dispose();
    scene = undefined;
  });
  canvas.addEventListener('webglcontextlost', (event) => {
    if (disposed) return;
    event.preventDefault();
    unavailable('Graphics context interrupted. Waiting for the display to recover.');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    if (!disposed) select(current);
  });

  // App.show replaces the screen synchronously. Watch only its container so
  // switching catalogue entries and opening the dialog keep one renderer.
  queueMicrotask(() => {
    if (!host.isConnected) return;
    const screen = host.closest('.screen');
    removed.observe(screen?.parentElement ?? document.body, { childList: true });
    resize?.observe(canvas);
    visibility?.observe(canvas);
    document.addEventListener('visibilitychange', schedule);
    reducedMotion.addEventListener('change', schedule);
    window.addEventListener('resize', schedule);
    try {
      const context = canvas.getContext('webgl2', { alpha: true, antialias: true, powerPreference: 'high-performance' });
      if (context) {
        scene = new ShipyardScene(canvas, context);
        select(current);
        if (preview && element.dataset.state === 'loading') {
          const choice = poses.find(p => p.id === preview.pose);
          if (choice && scene.articulated) selectPose(choice.id);
          if (preview.expand) expand.click();
        }
        return;
      }
    } catch {
      // A disabled GPU or denied context must never block the stat tables.
    }
    unavailable('3D inspection requires WebGL 2. The full catalogue is available below.');
  });
  return { host, select };
}
