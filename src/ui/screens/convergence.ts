import type { App } from '../app';
import { freshSeed } from '@/core/rng';
import { el, fmtNum, fmtTime } from '../dom';
import { portrait } from '../portraits';
import { createShipyard } from '../shipyard';
import { FACTIONS } from '@/data/factions';
import { getShipClass } from '@/data/ships';
import { buildScenario } from '@/scenarios';
import { CONVERGENCE, CONVERGENCE_RULES, convergence, operationFleets, PASSAGES, type OperationSize } from '@/scenarios/convergence';
import './convergence.css';

export function renderConvergence(app: App): HTMLElement {
  const yard = createShipyard();
  const list = el('div', { class: 'cv-list', 'aria-label': 'Arrival schedule' });
  const classes = el('div', { class: 'cv-classes', role: 'group', 'aria-label': 'Inspect a ship class' });
  const navy = el('strong');
  const summary = el('span');
  const allied = el('b'), hostile = el('b');
  const load = el('span');
  const options: Record<string, string> = { theatre_layout: 'three_dimensional' };
  const settings = convergence.worldState!.map(option => {
    options[option.id] = option.default;
    const select = el('select', { 'data-option': option.id }, option.choices.map(c =>
      el('option', { value: c.id, title: c.description }, c.label)));
    select.value = option.default;
    select.onchange = () => {
      options[option.id] = select.value;
      refresh();
    };
    return el('label', {}, [option.label, select]);
  });
  const seed = el('input', {
    type: 'number', value: freshSeed(), min: 1, max: 2147483647, step: 1, required: true, 'data-option': 'seed',
    title: 'A fresh number sets random events such as hit rolls and AI timing. Enter a previous seed to repeat those rolls under the same conditions.',
  });
  let selected = PASSAGES.findIndex(p => p.faction === 'galactic_empire');
  let model = '';
  const rows = PASSAGES.map((p, i) => {
    const count = el('b');
    const row = el('button', {
      'data-passage': p.key, class: p.faction === 'reaper' ? 'hostile' : '',
      title: FACTIONS[p.faction].name, onclick: () => {
        selected = i;
        app.playUi('ui_click');
        refresh();
      },
    }, [el('time', {}, fmtTime(p.at)), portrait(Object.keys(p.counts)[0]), el('span', {}, p.name), count]);
    list.append(row);
    return { row, count };
  });

  function refresh() {
    const fleets = operationFleets(options.operation_size as OperationSize, options.operation_threat === 'last_stand');
    const totals = { A: 0, B: 0 };
    fleets.forEach((fleet, i) => {
      const n = fleet.ships.reduce((a, s) => a + s.count, 0);
      totals[fleet.side] += n;
      rows[i].count.textContent = fmtNum(n);
      rows[i].row.setAttribute('aria-pressed', String(i === selected));
    });
    allied.textContent = fmtNum(totals.A);
    hostile.textContent = fmtNum(totals.B);
    load.textContent = options.operation_size === 'galaxy' ? 'Heavy load · plus fighter launches' : 'Before fighter launches';
    const fleet = fleets[selected];
    navy.textContent = FACTIONS[fleet.faction].name.split(' — ')[0];
    summary.textContent = fleet.formation.replaceAll('_', ' ');
    const show = (id: string) => {
      if (model !== id) yard.select(getShipClass(id));
      model = id;
      for (const b of classes.querySelectorAll('button')) b.setAttribute('aria-pressed', String(b.dataset.ship === id));
    };
    classes.replaceChildren(...fleet.ships.map(({ classId, count }) => el('button', {
      'data-ship': classId, title: getShipClass(classId).name, onclick: () => show(classId),
    }, [el('b', {}, fmtNum(count) + '×'), ' ' + getShipClass(classId).shortName])));
    show(fleet.ships.some(s => s.classId === model) ? model : fleet.ships[0].classId);
  }

  refresh();
  const launch = () => {
    if (!seed.reportValidity()) return;
    const config = buildScenario(CONVERGENCE, CONVERGENCE_RULES, seed.valueAsNumber, { ...options });
    app.playUi('ui_confirm');
    app.selectTimeline(CONVERGENCE_RULES);
    app.startBattle(config);
  };
  return el('section', { class: 'screen cv-brief yard-database' }, [
    el('header', {}, [
      el('button', { onclick: () => app.show('menu'), 'data-action': 'exit-convergence' }, '‹  Operations'),
      el('span', {}, 'Convergence  /  Multiverse AU'),
      el('span', {}, 'Sol  ·  Earth orbit'),
    ]),
    el('div', { class: 'cv-body' }, [
      el('article', {}, [
        el('h1', {}, convergence.name),
        el('p', {}, 'A damaged relay has carried our distress call across universes. Hold Earth orbit against two Reaper waves. Take command of each fleet as it arrives.'),
        el('div', { class: 'cv-focus' }, [navy, summary]),
        yard.host,
        classes,
      ]),
      el('section', { class: 'cv-schedule' }, [
        el('div', { class: 'cv-head' }, [el('strong', {}, 'Fleet arrivals'), el('span', {}, '13 allies  /  2 hostile')]),
        list,
        el('div', { class: 'cv-strength' }, [allied, ' allied', hostile, ' Reapers', load]),
      ]),
    ]),
    el('footer', {}, [
      ...settings, el('label', {}, ['Seed', seed]),
      el('button', { 'data-action': 'launch-convergence', onclick: launch }, ['Launch battle', el('span', {}, '››')]),
    ]),
  ]);
}
