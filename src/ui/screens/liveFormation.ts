import { FACTIONS } from '@/data/factions';
import { fleetTactic } from '@/simulation/combatCourse';
import {
  FORMATION_LABELS,
  type FleetOrders,
  type FleetState,
  type FormationSpacing,
  type FormationType,
  type ShipState,
} from '@/simulation/types';
import type { BattleController } from '../app';
import { el, fmtNum } from '../dom';
import { FORMATION_GUIDE } from './formationPreview';
import { previewStations, type PlanRequest } from './formationPlan';
import { plotFormation, PLOT_H, PLOT_W, type Projection } from './formationPlot';
import './liveFormation.css';

// The same stable numbering appears on the board and in its keyboard handler.
const formations: [FormationType, string][] = [
  ['line_abreast', 'Line'],
  ['defensive_screen', 'Screen'],
  ['strike_wedge', 'Wedge'],
  ['capital_column', 'Column'],
  ['fighter_screen', 'Fighters'],
  ['dispersed', 'Scatter'],
  ['pincer', 'Pincer'],
  ['carrier_shell', 'Shell'],
  ['echelon', 'Echelon'], ['wall', 'Wall'], ['globe', 'Globe'], ['crescent', 'Crescent'],
];
type Patch = Pick<Partial<FleetOrders>, 'formation' | 'spacing' | 'order'>;
const spacings: FormationSpacing[] = ['close', 'standard', 'wide'];
const ALL_FLEETS = 'all';

export function createFormationBoard(ctrl: BattleController, host: HTMLElement) {
  let fleets = new Map<string, FleetState>();
  let roster: ShipState[] = [];
  let plane: Projection = 'oblique';
  let blips: ReturnType<typeof plotFormation> = [];
  let revision = 0;
  let timer = 0;
  let draft: Patch | undefined;
  let planned: ReturnType<typeof previewStations> | undefined;
  let worker: Worker | undefined;
  const openButton = el(
    'button',
    {
      class: 'btn small',
      type: 'button',
      'data-action': 'formations',
      'aria-expanded': 'false',
      title: 'Open formation control (M)',
      onclick: () => toggle(),
    },
    'Formations · M',
  );
  const closeButton = el(
    'button',
    {
      class: 'btn small',
      type: 'button',
      title: 'Return to fleet orders (Esc)',
      'data-action': 'close-formations',
      onclick: () => close(),
    },
    'Close · Esc',
  );
  const scope = el('select', {
    'aria-label': 'Formation command scope',
    'data-action': 'formation-scope',
    onchange: () => {
      clearDraft();
      refresh();
      scope.blur();
    },
  });
  const summary = el('span', { class: 'fc-strength' });
  const canvas = el('canvas', {
    class: 'fc-plot',
    width: PLOT_W * 2,
    height: PLOT_H * 2,
    role: 'img',
    title: 'Click a ship to select it. Shift-click to add to your selection.',
  });
  const heading = el('span', {
    class: 'fc-stations',
    title: 'Previews show assigned patterns. The approach screen and local traffic can shift the final stations.',
  });
  const axis = el('div', { class: 'fc-switch', role: 'group', 'aria-label': 'Formation view' });
  const note = el('p', { class: 'fc-caption' });
  const doctrine = el('p', { class: 'fc-doctrine' });
  const scopeHint = el('span', { class: 'fc-count' });
  const controls: { button: HTMLButtonElement; patch: Patch }[] = [];
  const projections = (['oblique', 'plan', 'aft'] as const).map((view, i) => {
    const button = el(
      'button',
      {
        class: 'btn small',
        type: 'button',
        'data-projection': view,
        onclick: () => {
          plane = view;
          draw();
        },
      },
      ['3D', 'Plan', 'Aft'][i],
    );
    axis.append(button);
    return { button, view };
  });
  const board = el('section', {
    class: 'formation-board',
    hidden: true,
    'aria-label': 'Formation control',
    'data-hud': 'formation-board',
  });

  function pick(e: MouseEvent) {
    const rect = canvas.getBoundingClientRect();
    const u = ((e.clientX - rect.left) * PLOT_W) / rect.width,
      v = ((e.clientY - rect.top) * PLOT_H) / rect.height;
    let nearest: ShipState | undefined;
    let best = 10 * 10;
    for (const p of blips) {
      const score = (p.x - u) ** 2 + (p.y - v) ** 2;
      if (score < best) {
        nearest = p.ship;
        best = score;
      }
    }
    return nearest;
  }
  canvas.onpointermove = (e) => {
    const ship = pick(e);
    canvas.title = ship ? ship.name + ' · Select ship' : 'Click a ship to select it. Shift-click to add to your selection.';
    canvas.style.cursor = ship ? 'pointer' : 'crosshair';
  };
  canvas.onclick = (e) => {
    const ship = pick(e);
    if (ship) ctrl.select(ship.id, e.shiftKey);
  };

  function draw() {
    if (board.hidden) return;
    const preview = planned?.slots;
    blips = plotFormation(canvas, roster, fleets, ctrl.view.selectedIds, plane, preview);
    for (const { button, view } of projections) button.setAttribute('aria-pressed', String(view === plane));
    heading.textContent = preview ? 'Preview' : draft ? 'Plotting…' : 'Stations';
    board.classList.toggle('fc-preview', !!preview);
    const current = fleets.values().next().value?.orders.formation;
    const shared = current && [...fleets.values()].every((f) => f.orders.formation === current);
    const shape = draft?.formation ?? (shared ? current : undefined);
    note.textContent = shape ? FORMATION_GUIDE[shape] : 'Mixed formations. Choose a pattern to apply it to each fleet.';
    canvas.setAttribute(
      'aria-label',
      fmtNum(roster.length) + ' active ships and ' + heading.textContent.toLowerCase() + ' · ' + plane + ' view',
    );
  }

  function clearDraft() {
    ++revision;
    window.clearTimeout(timer);
    draft = planned = undefined;
  }
  const accept = (result: ReturnType<typeof previewStations>) => {
    if (result.revision !== revision || board.hidden) return;
    planned = result;
    draw();
  };
  function preview(patch: Patch) {
    if (board.hidden) return;
    clearDraft();
    draft = patch;
    draw();
    const ticket = revision;
    timer = window.setTimeout(() => {
      if (ticket !== revision || board.hidden) return;
      const groups: PlanRequest['groups'] = [...fleets].map(([fleetId, f]) => ({
        fleetId,
        ships: [],
        formation: patch.formation ?? f.orders.formation,
        spacing: patch.spacing ?? f.orders.spacing ?? 'standard',
      }));
      const byFleet = new Map(groups.map((g) => [g.fleetId, g]));
      for (const ship of roster)
        if (ship.maxSpeed > 0)
          byFleet.get(ship.fleetId)?.ships.push({
            id: ship.id,
            role: ship.role,
            lengthKm: ship.lengthKm,
            classId: ship.classId,
          });
      const request = { revision: ticket, seed: ctrl.config.seed, groups };
      // Keep high-count previews off the draw thread. A stale answer is
      // ignored when the pointer moves, a command is sent or the board closes.
      if (roster.length > 512 && typeof Worker !== 'undefined') {
        try {
          if (!worker) {
            worker = new Worker(new URL('./formationPlanWorker.ts', import.meta.url), { type: 'module' });
            worker.onmessage = (event) => accept(event.data);
          }
          worker.onerror = () => {
            worker?.terminate();
            worker = undefined;
            if (ticket === revision) accept(previewStations(request));
          };
          worker.postMessage(request);
          return;
        } catch {
          worker?.terminate();
          worker = undefined;
        }
      }
      accept(previewStations(request));
    }, 90);
  }
  const cancel = () => {
    if (draft) {
      clearDraft();
      draw();
    }
  };
  const send = (patch: Patch) => {
    clearDraft();
    if (!fleets.size || ctrl.sim.finished) return;
    ctrl.order(patch, scope.value === ALL_FLEETS ? undefined : scope.value);
    if (patch.spacing) ctrl.hud.toast('SPACING · ' + patch.spacing.toUpperCase());
    refresh();
  };
  const orderButton = (patch: Patch, label: string, hint: string, n?: number) => {
    const value = patch.formation ?? patch.spacing ?? patch.order;
    const button = el(
      'button',
      { class: 'btn', type: 'button', title: hint, 'data-formation-order': value, onclick: () => send(patch) },
      [n ? el('kbd', {}, String(n)) : null, label],
    );
    if (!patch.order) {
      button.onpointerenter = (e) => {
        if (e.pointerType === 'mouse' && button.getAttribute('aria-pressed') !== 'true') preview(patch);
      };
      button.onpointerleave = cancel;
      button.onfocus = () => {
        if (button.matches(':focus-visible')) preview(patch);
      };
      button.onblur = cancel;
    }
    controls.push({ button, patch });
    return button;
  };
  const shapeButtons = formations.map(([id, label], i) =>
    orderButton({ formation: id }, label, FORMATION_LABELS[id] + ' · ' + FORMATION_GUIDE[id], i + 1),
  );
  const distanceButtons = spacings.map((id, i) =>
    orderButton(
      { spacing: id },
      ['Close', 'Standard', 'Wide'][i],
      ['75% spacing', '100% spacing', '140% spacing'][i] + ' · Hull clearance still applies',
    ),
  );
  const selectedFleetButton = el(
    'button',
    {
      class: 'btn',
      type: 'button',
      'data-action': 'formation-from-selection',
      title: 'Command the fleet of the selected ship',
      onclick: () => {
        const id = selectedFleet();
        if (id) {
          scope.value = id;
          clearDraft();
          refresh();
        }
      },
    },
    'Use selection',
  );
  const groups = (label: string, buttons: HTMLButtonElement[], extra = '') =>
    el(
      'div',
      {
        class: 'fc-grid ' + extra,
        role: 'group',
        'aria-label': label,
      },
      buttons,
    );
  board.append(
    el('header', {}, [el('h2', {}, 'Formation control'), closeButton]),
    el('div', { class: 'fc-scope' }, [scope, selectedFleetButton]),
    el('div', { class: 'fc-bar' }, [summary, axis]),
    canvas,
    el('div', { class: 'fc-legend' }, [el('span', {}, 'Ships'), heading, scopeHint]),
    groups('Formation · keys 1 through 9', shapeButtons, 'fc-shapes'),
    note,
    el('div', { class: 'fc-spacing' }, [el('span', {}, 'Spacing'), groups('Formation spacing', distanceButtons)]),
    groups(
      'Movement orders',
      [
        orderButton({ order: 'hold_formation' }, 'Hold formation', 'Take up assigned stations and hold the fleet anchor'),
        orderButton({ order: 'attack' }, 'Attack', 'Advance into combat. Ships can leave their stations to engage.'),
      ],
      'fc-move',
    ),
    doctrine,
  );

  function selectedFleet() {
    let id: string | undefined;
    const allowed = new Set(ctrl.playerFleetIds);
    for (const shipId of ctrl.view.selectedIds) {
      const ship = ctrl.sim.getShip(shipId);
      if (!ship?.alive || ship.escaped || !allowed.has(ship.fleetId)) continue;
      if (id && id !== ship.fleetId) return;
      id = ship.fleetId;
    }
    return id;
  }

  let optionsKey = '';
  function refresh() {
    if (board.hidden) return;
    if (ctrl.hudLevel !== 'full' || ctrl.sim.finished || ctrl.view.rig.mode === 'gunnery') {
      close();
      return;
    }
    const active = ctrl.playerFleetIds.map((id) => ctrl.sim.fleets.get(id)).filter((f): f is FleetState => !!f);
    const key = active.map((f) => f.spec.id).join('/');
    if (key !== optionsKey || !scope.options.length) {
      const old = scope.value;
      scope.replaceChildren(
        el('option', { value: ALL_FLEETS }, active.length === 1 ? active[0].spec.name : 'All deployed fleets'),
        ...active.map((f) => el('option', { value: f.spec.id }, f.spec.name)),
      );
      if (active.some((f) => f.spec.id === old)) scope.value = old;
      scope.disabled = active.length <= 1;
      selectedFleetButton.hidden = active.length <= 1;
      optionsKey = key;
      clearDraft();
    }
    fleets = new Map(
      active.filter((f) => scope.value === ALL_FLEETS || scope.value === f.spec.id).map((f) => [f.spec.id, f]),
    );
    roster = ctrl.sim.ships.filter((s) => s.alive && !s.escaped && fleets.has(s.fleetId));
    if (!selectedFleetButton.hidden) selectedFleetButton.disabled = !selectedFleet();
    let count = 0,
      detached = 0;
    for (const ship of roster) {
      if (ship.maxSpeed > 0) count++;
      if (ship.command) detached++;
    }
    summary.textContent =
      fmtNum(count) + ' mobile' + (count !== roster.length ? ' · ' + fmtNum(roster.length - count) + ' fixed' : '');
    scopeHint.textContent = detached ? fmtNum(detached) + ' direct orders' : '1–9 to order';
    for (const { button, patch } of controls) {
      const matches =
        roster.length > 0 &&
        [...fleets.values()].every((f) =>
          patch.formation
            ? f.orders.formation === patch.formation
            : patch.spacing
              ? (f.orders.spacing ?? 'standard') === patch.spacing
              : f.orders.order === patch.order,
        );
      button.setAttribute('aria-pressed', String(matches));
      button.disabled = count === 0;
    }
    const first = fleets.values().next().value;
    if (first) {
      const faction = first.spec.faction;
      const mixed = [...fleets.values()].some((f) => f.spec.faction !== faction);
      doctrine.textContent = FACTIONS[faction].name + (mixed ? ' · Lead fleet' : '') + ' — ' + fleetTactic(faction);
    } else doctrine.textContent = 'Waiting for the selected fleet to arrive.';
    draw();
  }

  function close() {
    if (board.hidden) return;
    clearDraft();
    worker?.terminate();
    worker = undefined;
    blips = [];
    roster = [];
    fleets.clear();
    board.hidden = true;
    host.classList.remove('fc-open');
    openButton.setAttribute('aria-expanded', 'false');
  }
  function toggle() {
    if (!board.hidden) {
      close();
      return;
    }
    if (ctrl.sim.finished || ctrl.view.rig.mode === 'gunnery') return;
    while (ctrl.hudLevel !== 'full') ctrl.toggleHud();
    board.hidden = false;
    host.classList.add('fc-open');
    openButton.setAttribute('aria-expanded', 'true');
    refresh();
  }
  function key(e: KeyboardEvent) {
    if (e.ctrlKey || e.metaKey || e.altKey || e.defaultPrevented) return false;
    const target = e.target as HTMLElement | null;
    const k = e.key.toLowerCase();
    const editing = target?.matches?.('input,textarea,select,[contenteditable=true]');
    if (editing && (board.hidden || k !== 'escape')) return false;
    if (k === 'm') {
      e.preventDefault();
      if (!e.repeat) toggle();
      return true;
    }
    if (board.hidden) return false;
    if (k === 'tab') return true;
    if (target instanceof Node && board.contains(target) && (k === 'enter' || k === ' ')) return true;
    if (k === 'escape') {
      e.preventDefault();
      if (!e.repeat) close();
      return true;
    }
    if (/^[1-9]$/.test(k)) {
      e.preventDefault();
      const button = shapeButtons[Number(k) - 1];
      if (!e.repeat && !button.disabled) button.click();
      return true;
    }
    return false;
  }
  return { board, openButton, refresh, close, key };
}
