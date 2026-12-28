import type { App } from '../app';
import { el } from '../dom';
import { missionLocation, LOCATIONS } from '@/rendering/locations';
import { openAtlas } from '../orbitalAtlas';
import { witnessFlight, WITNESS_SEED } from '@/scenarios/witness';
import { buildCustomBattle, SCENARIOS, type ScenarioDef } from '@/scenarios';

const paths = {
  gear: 'M10 3h4l.6 2.4 2 .9 2.2-1.2 2.2 3.6-2 1.7v3.2l2 1.7-2.2 3.6-2.2-1.2-2 .9L14 21h-4l-.6-2.4-2-.9-2.2 1.2L3 15.3l2-1.7v-3.2L3 8.7l2.2-3.6 2.2 1.2 2-.9L10 3 M15 12a3 3 0 1 1-6 0 3 3 0 0 1 6 0',
  fullscreen: 'M3 9V3h6m6 0h6v6m0 6v6h-6m-6 0H3v-6',
  folder: 'M2 6h7l2 2h11v11H2zM2 11h20',
  arrow: 'M6 5l7 7-7 7m6-14 7 7-7 7',
  compass: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M16 8l-2 6-6 2 2-6z',
  globe: 'M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M3 12h18M12 3c5 5 5 13 0 18-5-5-5-13 0-18Z',
  timeline: 'M3 6h5l8 12h5M3 18h5l2-3m4-6 2-3h5m-3-3 3 3-3 3m0 6 3 3-3 3',
  compare: 'M4 5h6v14H4z M14 5h6v14h-6z',
  edit: 'M4 20l1-5L17 3l4 4L9 19zM14 6l4 4M13 20h8',
  browse: 'M3 4h7v7H3zM14 4h7v7h-7zM3 15h7v6H3zM14 15h7v6h-7z',
};
function symbol(key: keyof typeof paths) {
  const svg = document.createElementNS('http://www.w3.org/2000/svg', 'svg');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  const path = document.createElementNS(svg.namespaceURI, 'path');
  path.setAttribute('d', paths[key]);
  svg.appendChild(path);
  return svg;
}
const features = SCENARIOS.slice(0, 3);
const names = ['Earth', 'Palaven', 'Thessia'];
const zones = ['Sol system', 'Trebia system', 'Parnitha system'];
const dispatch = [
  'The Reapers have broken through at Arcturus. Hold Earth orbit long enough for the evacuation.',
  'Palaven burns below the turian line. Reinforce the defenders and hold the approaches to Menae.',
  'The Reapers have reached the asari homeworld. Protect the evacuation as the fleet falls back from Thessia.',
];
export function renderMenu(app: App): HTMLElement {
  const playable = SCENARIOS.filter((s) => s.id !== 'custom');
  let rules = app.currentRules();
  const initial = playable.find((s) => s.id === app.prefs.lastScenarioId) ?? features[0];
  let chosen = rules.strictLore && initial.auOnly ? features[0] : initial;
  const shell = el('div', { class: 'screen ops-shell' });
  const menuButton = (
    label: string,
    action: () => void,
    cls: string,
    icon?: keyof typeof paths,
    caption = label,
  ) =>
    el(
      'button',
      {
        class: cls,
        'aria-label': caption && caption !== label ? caption + ' · ' + label : label,
        title: label,
        'data-action': label==='Director studio' ? 'director-studio' : undefined,
        'data-menu': label.toLowerCase().replace(/[^a-z]+/g, '-'),
        onclick: () => {
          app.playUi('ui_click');
          action();
        },
        onmouseenter: () => app.playUi('ui_hover'),
      },
      [icon ? symbol(icon) : null, caption],
    );
  const build = document.querySelector<HTMLMetaElement>('meta[name="apex-build"]')?.content;
  const preview = document.querySelector('meta[name="eclipse-preview"]') ? '  ·  Preview' : '';
  const header = el('header', { class: 'ops-head' }, [
    el('div', { class: 'ops-edition' }, [
      el('div', { class: 'ops-brand' }, [el('i'), el('b', {}, 'APEX'), ' FLEET']),
      el('span', { 'data-atlas-edition': '' }, build ? 'Eclipse  /  Build ' + build + preview : 'Eclipse  /  Source'),
    ]),
    el('nav', { 'aria-label': 'Operations' }, [
      menuButton('Operations', () => choose(features[0]), 'current'),
      menuButton('Custom Battle', () => app.show('custom'), '', 'browse', 'Fleet builder'),
      menuButton('Fleet Database', () => app.show('database'), '', 'compass', 'Shipyard'),
      menuButton('Orbital Atlas', () => openAtlas(app, missionLocation(chosen),
        location => app.show('custom', { location })), '', 'globe', 'Star map'),
      menuButton('Codex', () => app.show('codex'), ''),
    ]),
    el('aside', {}, [
      menuButton(
        'Load Game',
        () => app.show('saves'),
        'load',
        'folder',
        app.campaign ? 'Load / Resume' : 'Load game',
      ),
      menuButton(
        'Fullscreen',
        () => {
          (document.fullscreenElement
            ? document.exitFullscreen()
            : document.documentElement.requestFullscreen()
          ).catch(() => app.toast('Fullscreen unavailable'));
        },
        'icon',
        'fullscreen',
        '',
      ),
      menuButton('Settings', () => app.show('settings'), 'icon', 'gear', ''),
    ]),
  ]);
  const title = el('h1');
  const intro = el('p');
  const location = el('span');
  const mission = el('span');
  const sheet = el('section', { class: 'ops-mission' }, [
    el('div', { class: 'menu-title ops-kicker' }, ['MASS EFFECT 3', el('i'), mission]),
    title,
    intro,
    el('div', { class: 'ops-actions' }, [
      menuButton('Sol defence', () => app.show('sol'), 'campaign ops-surface', 'globe'),
      menuButton('Vancouver', () => app.show('briefing', { scenarioId: 'vancouver' }), 'campaign', 'globe', 'Vancouver · Surface'),
      menuButton('Quick Battle', () => app.show('briefing', { scenarioId: chosen.id }), 'gold', 'arrow'),
      menuButton(
        'New Galactic Campaign',
        () => app.show('campaign_setup'),
        'campaign',
        'globe',
        'Galactic campaign',
      ),
      menuButton('Director studio', () => {
        const config=buildCustomBattle(witnessFlight(WITNESS_SEED));
        config.worldState={...config.worldState,orbitalLocation:'earth_orbit'};
        app.startBattle(config,{replay:true});
        app.battle?.studio.open(1);
      },'campaign ops-studio','edit'),
      menuButton('War films',()=>app.show('war_films'),'campaign ops-films','timeline'),
    ]),
    el('div', { class: 'menu-info ops-rule' }, [
      el('span', {}, 'Timeline'),
      el(
        'select',
        {
          'aria-label': 'Active timeline',
          title: rules.tagline,
          onchange: (e: Event) => {
            app.prefs.lastScenarioId = chosen.id;
            app.selectTimeline((e.target as HTMLSelectElement).value);
            app.show('menu');
          },
        },
        app.allTimelines().map((r) => el('option', { value: r.id, selected: r.id === rules.id }, r.name)),
      ),
    ]),
  ]);
  const timeline = sheet.querySelector('select')!;
  const tiles = features.map((f, j) =>
    el(
      'button',
      {
        class: 'ops-tile',
        'data-world': j,
        title: f.name,
        onclick: () => {
          app.playUi('ui_click');
          choose(f);
        },
      },
      [el('i'), el('div', {}, [el('small', {}, zones[j]), el('b', {}, names[j])])],
    ),
  );
  function choose(s: ScenarioDef) {
    chosen = s;
    const idx = features.indexOf(chosen);
    const site = missionLocation(s);
    shell.dataset.orbit = site;
    title.textContent = s.name;
    title.classList.toggle('wide', s.name.length > 20);
    title.classList.toggle('long', s.name.length > 36);
    intro.textContent = dispatch[idx] ?? s.subtitle;
    location.textContent = LOCATIONS[site].name + (site.endsWith('_orbit') ? ' orbit' : '');
    mission.textContent = 'Operation ' + String(playable.indexOf(s) + 1).padStart(2, '0');
    tiles.forEach((tile, i) => tile.setAttribute('aria-pressed', String(i === idx)));
  }
  function browse() {
    const dialog = el('dialog', { class: 'ops-all', 'aria-label': 'Select operation' });
    const list = el('div', { class: 'scroll' });
    const search = el('input', {
      type: 'search',
      'aria-label': 'Search operations',
      placeholder: 'Search names and locations',
      oninput: paint,
    });
    function paint() {
      list.replaceChildren();
      const text = search.value.trim().toLowerCase();
      playable.forEach((s, i) => {
        const site = LOCATIONS[missionLocation(s)];
        if (![s.name, s.subtitle, site.system, site.cluster, site.name, s.environment.replaceAll('_', ' ')].join(' ').toLowerCase().includes(text))
          return;
        const disabled = !!(rules.strictLore && s.auOnly);
        list.append(
          el(
            'button',
            {
              disabled,
              title: disabled ? 'Choose a timeline that supports AU chapters' : s.subtitle,
              onclick: () => {
                if (s.auOnly && s.recommendedRules.length && !s.recommendedRules.includes(rules.id)) {
                  rules = app.getTimeline(s.recommendedRules[0]);
                  app.selectTimeline(rules.id);
                  timeline.value = rules.id;
                  timeline.title = rules.tagline;
                }
                choose(s);
                dialog.close();
              },
            },
            [
              el('span', {}, String(i + 1).padStart(2, '0')),
              s.name,
              el('small', {}, s.auOnly ? 'AU' : s.environment.replaceAll('_', ' ')),
            ],
          ),
        );
      });
      if (!list.childElementCount) list.append(el('p', {}, 'No matching operations.'));
    }
    paint();
    dialog.append(
      el('div', { class: 'row' }, [
        el('h2', {}, 'Operations'),
        el('button', { onclick: () => dialog.close(), 'aria-label': 'Close' }, '×'),
      ]),
      search,
      list,
    );
    dialog.onclose = () => dialog.remove();
    shell.append(dialog);
    dialog.showModal();
    search.focus();
  }
  const selector = el('section', { class: 'ops-zones' }, [
    el('div', { class: 'ops-tiles' }, [
      ...tiles,
      menuButton('Convergence', () => app.show('convergence'), 'cv-entry', 'timeline'),
      menuButton('All operations', browse, 'ops-more', 'browse', 'All ' + playable.length),
    ]),
    el('div', { class: 'ops-position' }, [symbol('compass'), location]),
  ]);
  const tools = el('footer', {}, [
    menuButton('APEX War', () => app.show('apex_war'), 'aw-open', 'timeline'),
    menuButton('AU Worlds & Civilizations', () => app.show('au_hub'), '', 'globe'),
    menuButton('Alternate Timelines', () => app.show('timelines'), '', 'timeline'),
    menuButton('Canon vs AU Comparison', () => app.show('comparison'), '', 'compare'),
    menuButton('Scenario Editor', () => app.show('custom'), '', 'edit'),
    el(
      'small',
      { title: 'Unofficial fan project. Mass Effect belongs to Electronic Arts and BioWare.' },
      'Eclipse · v' + __APP_VERSION__,
    ),
  ]);
  choose(chosen);
  shell.append(header, sheet, selector, tools);
  return shell;
}
