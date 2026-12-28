import { isFixedDefence } from '@/simulation/defence';
import { isSurfaceGun } from '@/simulation/surface';
import { isUniqueHull } from '@/simulation/uniqueHulls';
import { portrait } from '../portraits';
import type { App } from '../app';
import { el, fmtNum, provenanceBadge, setChildren } from '../dom';
import { createShipyard } from '../shipyard';
import { SHIP_CLASS_LIST } from '@/data/ships';
import { WEAPONS, getWeapon } from '@/data/weapons';
import { FACTIONS } from '@/data/factions';
import { applyRulesToShip, applyRulesToWeapon } from '@/timelines/rules';
import type { ShipClassDef } from '@/data/types';

const roleName = (c:ShipClassDef) => isSurfaceGun(c.id) ? 'Surface defence'
  : isFixedDefence(c.id) ? 'Orbital defence' : c.role.replaceAll('_',' ');

export function renderDatabase(app: App, preview?: { ship: string; pose: string | null; expand: boolean }): HTMLElement {
  const rules = app.currentRules();
  const strictLore = 'strictLore' in rules && rules.strictLore === true;
  const requested = preview && SHIP_CLASS_LIST.find(ship => ship.id === preview.ship);
  let current: ShipClassDef = requested ?? SHIP_CLASS_LIST[0];
  const nav = el('nav', { class: 'codex-nav scroll', 'aria-label': 'Unit types' });
  const bodyPane = el('div', { class: 'codex-body scroll' });
  const yard = createShipyard(requested ? preview : undefined);
  const seconds = (value: number): string => `${fmtNum(value, 2)} s`;
  const mountFacing = (degrees: number, arc: number): string => {
    if (arc >= 360) return 'all-round';
    const facing = ((degrees + 180) % 360 + 360) % 360 - 180;
    const name = Math.abs(facing) < 45 ? 'forward' : Math.abs(facing) > 135 ? 'aft' : facing > 0 ? 'starboard' : 'port';
    return `${name} (${fmtNum(degrees)}°)`;
  };

  const statRow = (label: string, base: { value: number; provenance: string; note?: string }, effective: number, unit = '') => {
    const changed = Math.abs(effective - base.value) > 1e-6;
    return el('tr', {}, [
      el('td', {}, [label, ' ', provenanceBadge(base.provenance), base.note ? el('div', { class: 'dim', style: { fontSize: '10px' } }, base.note) : null]),
      el('td', { class: 'num' }, fmtNum(base.value, 2) + unit),
      el('td', { class: `num ${changed ? 'better' : ''}`, style: changed ? { color: 'var(--orange)' } : {} }, [fmtNum(effective, 2) + unit, changed ? el('span', { class: 'badge au', style: { marginLeft: '6px' } }, 'AU') : null]),
    ]);
  };

  const renderEntry = () => {
    const c = current;
    const eff = applyRulesToShip(c, rules);
    const f = FACTIONS[c.faction];
    const identity = c.id === 'normandy_sr2' ? ' · UNIQUE CREW ON FIRST SR-2'
      : isUniqueHull(c.id) ? ' · UNIQUE · MULTIPLE ALLOWED' : '';
    setChildren(bodyPane,
      el('header', { class: 'yard-heading' }, [
        el('h2', { 'aria-live': 'polite' }, c.name),
        el('div', { class: 'dim mono', 'data-crew-rule': c.id === 'normandy_sr2' ? 'first' : undefined },
          `${f.name.toUpperCase()} · ${roleName(c).toUpperCase()}${identity}`),
      ]),
      yard.host,
      el('p', {}, [provenanceBadge(c.designProvenance.provenance), ' ', c.designProvenance.value]),
      el('p', {}, c.description),
      el('table', {}, [
        el('thead', {}, el('tr', {}, [el('th', {}, 'Statistic'), el('th', {}, 'Catalogue baseline'), el('th', {}, `${rules.name}`)])),
        el('tbody', {}, [
          statRow('Length', c.lengthM, c.lengthM.value, ' m'),
          statRow(isFixedDefence(c.id) ? 'Structural integrity' : 'Hull integrity', c.hull, eff.hull),
          statRow('Armour', c.armour, eff.armour),
          statRow('Kinetic barriers', c.barriers, eff.barriers),
          statRow('Barrier regen /s', c.barrierRegen, eff.barrierRegen),
          statRow('Max combat speed', c.maxSpeed, eff.maxSpeed, ' km/s'),
          statRow('Acceleration', c.acceleration, eff.acceleration, ' km/s²'),
          statRow('Turn rate', c.turnRate, eff.turnRate, ' °/s'),
          statRow('Sensor range', c.sensorRange, eff.sensorRange, ' km'),
        ]),
      ]),
      el('p', { class: 'dim', style: { fontSize: '12px' } }, 'The catalogue baseline includes simulation estimates and AU designs. Provenance describes each listed value; it does not make every performance number canonical.'),
      el('h3', { style: { marginTop: '16px' } }, 'Armament'),
      el('p', { class: 'dim', 'data-cadence-help': 'independent-mounts', style: { fontSize: '12px' } }, 'Each row is a hardpoint group; its count is independently reloading mounts. Broadside guns and point defence fire separately from the spinal cannon, so several shots can appear between main-gun reloads. All timings below are simulated seconds: 4× speed plays a four-second reload in about one real second when the machine keeps up.'),
      el('p', { class: 'dim', 'data-cadence-help': 'provenance', style: { fontSize: '12px' } }, 'Weapon badges identify the weapon concept. Mount counts, exact firing rates and beam timings are simulation estimates unless a separate Codex anchor is shown. Heat, weapon damage, alignment, ammunition and coordinated salvo timing can delay a shot.'),
      el('table', { 'data-table': 'weapon-cadence' }, [
        el('thead', {}, el('tr', {}, [el('th', {}, 'Weapon / concept'), el('th', {}, 'Mounts / facing'), el('th', {}, 'Damage'), el('th', {}, 'Nominal cycle / mount'), el('th', {}, 'Range'), el('th', {}, 'Penetration')])),
        el('tbody', {}, c.hardpoints.map((hp) => {
          const base = getWeapon(hp.weaponId);
          const w = applyRulesToWeapon(base, c.faction, c, rules, WEAPONS);
          const changed = w.substitutedFrom || Math.abs(w.damage - base.damage) > 1e-6;
          const beam = (w.kind === 'reaper_beam' || w.kind === 'thanix') && (w.beamDuration ?? 0) > 0;
          const codexAnchor = strictLore && base.id === 'alliance_dn_main' && w.id === base.id;
          const cycle = el('td', { 'data-stat': 'mount-cycle', style: { minWidth: '150px' } }, [
            el('div', {}, beam ? `${seconds(w.beamDuration!)} burst + ${seconds(w.cooldown)} recharge` : `${seconds(w.cooldown)} ${w.burst ? 'shot interval' : 'reload'}`),
            beam ? el('div', { class: 'dim', style: { fontSize: '11px' } }, `≈ ${seconds(w.beamDuration! + w.cooldown)} between burst starts`) : null,
            w.burst ? el('div', { class: 'dim', style: { fontSize: '11px' } }, `${w.burst.shots}-shot burst; ${seconds(w.burst.recovery)} recovery`) : null,
            el('div', { style: { fontSize: '10px', marginTop: '4px' } }, codexAnchor
              ? [el('span', { class: 'badge canon' }, 'Codex anchor'), ' Everest base: 2 s; effective reload follows this timeline.']
              : el('span', { class: 'badge estimate' }, 'rate estimate')),
            Math.abs(w.cooldown - base.cooldown) > 1e-6 || w.substitutedFrom
              ? el('div', { class: 'dim', style: { fontSize: '10px' } }, `Original catalogue reload: ${seconds(base.cooldown)}`) : null,
          ]);
          return el('tr', { 'data-weapon': w.id, 'data-facing': hp.facing }, [
            el('td', {}, [w.name, ' ', el('span', { title: 'Provenance of the weapon concept; numerical cadence is identified separately.' }, provenanceBadge(w.provenance.provenance)), w.substitutedFrom ? el('div', { class: 'dim', style: { fontSize: '10px' } }, `replaces ${base.name} in this timeline`) : null]),
            el('td', { title: `${w.arc}° firing arc; mount count is a simulation estimate.` }, `${hp.count} × ${mountFacing(hp.facing, w.arc)}`),
            el('td', { class: 'num', style: changed ? { color: 'var(--orange)' } : {} }, `${fmtNum(w.damage)}${w.beamDuration ? ` /s × ${w.beamDuration}s` : ''}`),
            cycle,
            el('td', { class: 'num' }, w.id === 'alliance_teraton_driver' ? 'Map-wide · Luna' : `${fmtNum(w.range)} km`),
            el('td', { class: 'num' }, w.penetration.toFixed(2) + (w.armourBypass ? ` (+${fmtNum(w.armourBypass * 100)}% bypass)` : '')),
          ]);
        })),
      ]),
      c.hardpoints.some(hp => hp.weaponId === 'alliance_dn_main')
        ? el('p', { class: 'dim', 'data-cadence-help': 'everest-anchor', style: { fontSize: '12px' } }, strictLore
          ? 'Strict lore uses the Everest Codex reference of one main-gun round every two seconds as its base cadence. Other performance figures remain inferred or estimated; readiness can extend the interval.'
          : 'The Everest Codex reference is one main-gun round every two seconds. The balanced catalogue uses a four-second Alliance dreadnought reload; Strict Lore selects the two-second reference cadence.') : null,
      c.fighterComplement ? el('p', { class: 'dim' }, `Carries ${c.fighterComplement.count} fighters.`) : null,
      el('p', { class: 'dim', style: { fontSize: '12px' } }, `Point value ${c.pointValue}. All hull/armour/barrier figures are simulation estimates on a scale where one Everest-class dreadnought round ≈ 1,000 points.`),
    );
    for (const table of bodyPane.querySelectorAll('table')) {
      const wrap = el('div', { class: 'yard-table scroll', tabIndex: 0 });
      table.replaceWith(wrap);
      wrap.append(table);
    }
    bodyPane.scrollTop = 0;
    yard.select(c);
    for (const b of nav.querySelectorAll<HTMLButtonElement>('[data-class]')) {
      b.classList.toggle('active', b.dataset.class === c.id);
      b.setAttribute('aria-current', String(b.dataset.class === c.id));
    }
  };

  const factions = [...new Set(SHIP_CLASS_LIST.map((c) => c.faction))];
  const search = el('input', { type: 'search', placeholder: 'Find a unit or role', 'aria-label': 'Search units', 'data-yard-search': '' });
  const faction = el('select', { 'aria-label': 'Filter by faction', 'data-yard-faction': '' }, [
    el('option', { value: '' }, 'All factions'),
    factions.map(fid => el('option', { value: fid }, FACTIONS[fid].name)),
  ]);
  const count = el('span', { class: 'yard-count', 'aria-live': 'polite' });
  const empty = el('p', { hidden: true }, 'No units match these filters.');
  const entries: { ship: ShipClassDef; button: HTMLButtonElement; terms: string }[] = [];
  const headings = new Map<string, HTMLElement>();
  for (const fid of factions) {
    const heading = el('div', { class: 'cat' }, FACTIONS[fid].name.toUpperCase());
    headings.set(fid, heading);
    nav.append(heading);
    for (const c of SHIP_CLASS_LIST.filter((x) => x.faction === fid)) {
      const button = el('button', { class: 'btn', 'data-class': c.id, onclick: () => {
        current = c;
        app.playUi('ui_click');
        renderEntry();
      } }, [portrait(c.id),el('span',{},c.name)]);
      nav.append(button);
      entries.push({ ship: c, button, terms: [c.name, c.id, c.shortName, c.name.replace(/SR-/gi, 'SR'), c.id === 'normandy_sr2' ? 'Shepard Joker hero' : c.id === 'utah_sr4' ? 'Garrus calibrations' : '', roleName(c), FACTIONS[fid].name, isUniqueHull(c.id) ? 'unique named' : ''].join(' ').toLowerCase() });
    }
  }
  nav.append(empty);
  function filter() {
    const words = search.value.toLowerCase().trim().split(/\s+/);
    const shown = entries.filter(({ ship, button, terms }) => {
      const match = (!faction.value || faction.value === ship.faction) && words.every(word => terms.includes(word));
      button.hidden = !match;
      return match;
    });
    for (const [id, heading] of headings) heading.hidden = !shown.some(({ship}) => ship.faction === id);
    count.textContent = shown.length + ' / ' + entries.length;
    empty.hidden = shown.length > 0;
    nav.scrollTop = 0;
    // Sovereign shares its name with a class. Prefer a direct match.
    const query = words.join(' ');
    const exact = shown.find(({ship}) => ship.id === query || ship.name.toLowerCase() === query)
      ?? shown.find(({ship}) => ship.shortName?.toLowerCase() === query);
    if (shown.length && (exact ? exact.ship !== current : !shown.some(({ ship }) => ship === current))) {
      current = (exact ?? shown[0]).ship;
      renderEntry();
    }
  }
  search.addEventListener('input', filter);
  faction.addEventListener('change', filter);
  const clear = el('button', { type: 'button', 'data-yard-clear': '', onclick: () => {
    search.value = '';
    faction.value = '';
    filter();
    search.focus();
  } }, 'Clear');
  const catalogue = el('div', { class: 'yard-catalogue' }, [
    el('div', { class: 'yard-filters' }, [
      el('div', { class: 'yard-total' }, [el('strong', {}, 'Classes'), count, clear]),
      search, faction,
    ]),
    nav,
  ]);
  if (requested) search.value = requested.id;
  filter();
  renderEntry();

  return el('div', { class: 'screen yard-database' }, [
    el('div', { class: 'screen-header' }, [el('h1', {}, 'FLEET DATABASE'), el('span', { class: 'sub' }, `EFFECTIVE STATS UNDER: ${rules.name.toUpperCase()}`)]),
    el('div', { class: 'screen-body' }, [el('div', { class: 'codex' }, [catalogue, bodyPane])]),
    el('div', { class: 'screen-footer' }, [el('button', { class: 'btn', onclick: () => app.show('menu') }, '← Main menu'), el('button', { class: 'btn', onclick: () => app.show('timelines') }, 'Change timeline')]),
  ]);
}
