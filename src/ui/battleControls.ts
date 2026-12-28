import { RATES } from '../director/types';
import type { ShipState, Side } from '@/simulation/types';
import { el } from './dom';
import type { BattleController } from './app';

/** All cinematic rates, plus fast-forward for manual playback. */
export const SPEEDS: readonly number[] = [...RATES, 8];

type Subject = Pick<ShipState, 'id' | 'alive' | 'escaped' | 'rearming' | 'role' | 'side'>;

/** Follow deployment order. Scan only on input, skipping destroyed ships,
 * departed ships and fighters currently back in their hangars. */
export function cycleSubject<T extends Subject>(
  ships: readonly T[], current: string | undefined, side: Side, fighter: boolean, step: 1 | -1,
): T | undefined {
  const n = ships.length;
  let i = current ? ships.findIndex(s => s.id === current) : -1;
  if (i < 0) i = step === 1 ? -1 : 0;
  for (let seen = 0; seen < n; seen++) {
    i = (i + step + n) % n;
    const s = ships[i];
    if (s.side === side && s.alive && !s.escaped && !s.rearming && (s.role === 'fighter') === fighter) return s;
  }
  return undefined;
}

type Section = { name: string; entries: [string, string][] };
const sections: Section[] = [
  { name: 'Battle', entries: [
    ['Space', 'Pause or resume'],
    ['[ / ]', 'Slower or faster · one step below 1× is 0.75×'],
    ['Y', 'Watch battle or return to command'],
    ['2', 'Cinematic camera · press again for the next shot'],
    ['/', 'Cinematic style · director, close passes, fleet scale, action'],
    ['Z', 'Cinematic · hold the angle or return to automatic cuts'],
    ['P', 'Toggle command panels'],
    ['.', 'Lens · cycle exterior field of view'],
    [',', 'Image · clean, film, sensor or ember'],
    ['U', 'Sensors plot · select a fleet, right-drag to adjust altitude, double-click to descend'],
    ['Shift + U', 'Sol system map in multi-site battles'],
    ['H', 'Cycle full, minimal and hidden HUD'],
    ['O', 'Tactical overlay · cockpit IFF or theatre labels'],
    ['T', 'Enter or leave theatre'],
    ['F8', 'Save a clean PNG at render resolution'],
    ['Esc', 'Exit theatre or open battle menu'],
    ['Ctrl Alt ↑ / ↓', 'Adjust interface scale'],
    ['Ctrl Alt 0', 'Reset interface scale'],
  ] },
  { name: 'Spectate', entries: [
    ['J / K', 'Follow previous or next allied ship'],
    ['Shift J / K', 'Follow previous or next hostile ship'],
    ['N', 'Chase next allied fighter · then 9 for its cockpit'],
    ['Shift N', 'Chase next hostile fighter'],
    ['Shift T', 'Shuffle live camera shots or reshuffle · T or Esc to leave'],
    ['I', 'Open Director studio'],
    ['Shift I', 'Start or stop recording'],
    ['G', 'Automatic gun camera'],
    ['Z', 'Zoom in gunnery view'],
  ] },
  { name: 'Cameras', entries: [
    ['1', 'Tactical map'],
    ['2', 'Automatic cinematic director'],
    ['3', 'Follow a ship'],
    ['4', 'Free flight'],
    ['5', 'Long shot · hold one long flight, then return to fleet coverage'],
    ['6', 'Reaper view'],
    ['7', 'Command view'],
    ['8', 'Gunnery view'],
    ['9', 'Cockpit or bridge, again for next fighter'],
    ['0', 'Chase, again for next angle'],
  ] },
  { name: 'Look around', entries: [
    ['Drag', 'Orbit or look around'],
    ['Wheel', 'Zoom or fly in free view'],
    ['Middle drag', 'Slide the camera'],
    ['W A S D', 'Pan the map or fly in free view'],
    ['Q / E', 'Orbit the map'],
    ['R / F', 'Rise or descend in free view'],
    ['Shift', 'Boost in free view'],
    ['Arrows', 'Look around the cockpit'],
  ] },
  { name: 'Fleet command', entries: [
    ['M', 'Open formation control or return to the battle'],
    ['1–9', 'Issue a pattern while formation control is open'],
    ['Click', 'Select a ship'],
    ['Double click', 'Focus the camera'],
    ['Shift click', 'Add or remove a ship'],
    ['Shift drag', 'Select an area, Ctrl to add'],
    ['B', 'Toggle drag selection'],
    ['Tab', 'Select allied warships'],
    ['Right click', 'Attack an enemy or follow an ally'],
    ['Right click', 'Move to open space, Alt for selection only'],
    ['Shift right drag', 'Attack enemies in an area'],
    ['L then click', 'Set long rail aim point'],
    ['X / V', 'Hold position or rejoin formation'],
  ] },
  { name: 'Helm', entries: [
    ['C', 'Take or release the helm'],
    ['W / S', 'Increase or decrease throttle'],
    ['A / D', 'Turn left or right'],
    ['R / F', 'Climb or dive'],
    ['X', 'All stop'],
  ] },
];

/** Native modal owns focus and pointer input, even when the HUD is hidden.
 * Build only when requested so routine telemetry updates never touch it. */
export function createBattleGuide(ctrl: BattleController) {
  let resume = false;
  const search = el('input', {
    type: 'search', 'aria-label': 'Filter battle controls', autocomplete: 'off', spellcheck: false,
    placeholder: 'Find a control or key', autofocus: true,
  });
  const empty = el('p', { class: 'guide-empty', role: 'status', hidden: true }, 'No controls found. Try “fighter”, “camera” or “helm”.');
  const groups = sections.map(section => {
    const rows = section.entries.map(([keys, text]) => ({
      keys, text, row: el('div', { class: 'guide-command' }, [el('kbd', {}, keys), el('span', {}, text)]),
    }));
    const box = el('section', {}, [el('h3', {}, section.name), ...rows.map(r => r.row)]);
    return { section, rows, box };
  });
  const body = el('div', { class: 'guide-body', tabIndex: 0 },
    [el('div', { class: 'guide-sections' }, groups.map(g => g.box)), empty]);
  const filter = () => {
    const query = search.value.trim().toLowerCase();
    let total = 0;
    for (const { section, rows, box } of groups) {
      let count = 0;
      for (const { row, keys, text } of rows) {
        const key = keys.toLowerCase();
        const match = query.length === 1 ? key.split(/[ /]+/).includes(query)
          : (section.name + ' ' + key + ' ' + text).toLowerCase().includes(query);
        row.hidden = !match;
        if (match) count++;
      }
      box.hidden = !count;
      total += count;
    }
    empty.hidden = total > 0;
    body.scrollTop = 0;
  };
  search.addEventListener('input', filter);
  const state = el('span');
  const dialog = el('dialog', { class: 'battle-guide', 'aria-labelledby': 'guide-heading' }, [
    el('header', {}, [
      el('div', {}, [el('h2', { id: 'guide-heading' }, 'Battle controls'), state]),
      search,
      el('button', { class: 'btn', 'data-action': 'close-shortcuts', onclick: () => close() }, ['Close ', el('kbd', {}, 'Esc')]),
    ]), body,
  ]);
  const close = () => {
    if (!dialog.open) return;
    dialog.close();
    if (resume && ctrl.paused && !ctrl.sim.finished) ctrl.togglePause();
    resume = false;
  };
  dialog.addEventListener('cancel', e => { e.preventDefault(); close(); });
  dialog.addEventListener('click', e => {
    if (e.target !== dialog) return;
    const r = dialog.getBoundingClientRect();
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) close();
  });
  return {
    dialog,
    toggle() {
      if (dialog.open) return close();
      resume = !ctrl.paused && !ctrl.sim.finished;
      if (resume) ctrl.togglePause();
      state.textContent = ctrl.sim.finished ? 'Battle complete' : resume ? 'Paused while viewing' : 'Battle paused';
      search.value = '';
      filter();
      dialog.showModal();
      search.focus();
    },
  };
}
