import { modeOptions, modeBrief } from '../battleModes';
import { TEMPERAMENTS, type Temperament } from '@/simulation/command';
import { warRoom, assetNumber } from './warRoom';
import { strength } from './warAssets';
import { flightDecks } from './flightDecks';
import { OCULUS_DEFAULT } from '@/scenarios/oculus';
import { allowedGarrison, homeGuardFleets } from '@/simulation/homeGuard';
import { isSurfaceGun } from '@/simulation/surface';
import { lunarDefence, orbitalDefence } from './orbitalDefence';
import { groundPreset } from '@/scenarios/groundBattle';
import { freshSeed } from '@/core/rng';
import { NOVA_RADIUS } from '@/simulation/nova';
import { BATTLESPACE_SCALE, FTL_COMMAND_KM, FTL_MIN_EXIT_KM, FTL_MIN_OPENING_KM, FTL_SPOOL_SECONDS } from '@/simulation/constants';
import { fleetNumbers } from './fleetNumbers';
import { klendagonDuel, KLENDAGON_BRIEFING } from '@/scenarios/klendagon';
import { normandyFlight } from '@/scenarios/normandy';
import { witnessFlight, WITNESS_SEED } from '@/scenarios/witness';
import { isUniqueHull } from '@/simulation/uniqueHulls';
import { battleSizes, deploymentSummary, fleetPreset, fourFleetPreset, type FleetPresetRules, type FleetSetup as Setup } from './fleetSize';
import './fleetSize.css';
import './novaSetup.css';
import { scaleCounts } from '@/core/hardwareProfile';
import type { App } from '../app';
import { el } from '../dom';
import { openAtlas } from '../orbitalAtlas';
import { LOCATIONS, locationIds, isLocation, type LocationId } from '@/rendering/locations';
import { buildCustomBattle, type CustomBattleInput, type CustomFaction, type CustomFleetInput } from '@/scenarios';
import { FACTIONS } from '@/data/factions';
import { SHIP_CLASS_LIST, getShipClass } from '@/data/ships';
import { CONVERGENCE_FACTION_IDS, type ConvergenceFactionId, CROSSOVER_FACTION_IDS, MASS_EFFECT_FACTION_IDS, SANDBOX_FACTION_IDS, isCrossoverFaction } from '@/data/types';
import { isShipAllowedInRules } from '@/timelines/lore';
import type { FormationType } from '@/simulation/types';
import { formationPreview } from './formationPreview';
import { storage } from '@/core/storage';

const formatCount = (n: number) => n.toLocaleString('en-US');
const hullCount = (n: number) => formatCount(n) + (n === 1 ? ' unit' : ' units');

/** Default fleet compositions per faction (fixed, not scaled by timeline). */
export const FACTION_DEFAULTS: Record<CustomFaction, { name: string; formation: FormationType; counts: Record<string, number> }> = {
  alliance: { name: 'Alliance Task Force', formation: 'line_abreast', counts: { alliance_dreadnought: 8, alliance_carrier: 1, alliance_cruiser: 16, alliance_frigate: 30, alliance_frigate_thanix: 1 } },
  turian: { name: 'Hierarchy battle group', formation: 'line_abreast', counts: { turian_dreadnought: 8, turian_cruiser: 16, turian_frigate: 28 } },
  asari: { name: 'Republics fleet', formation: 'defensive_screen', counts: { destiny_ascension: 1, asari_dreadnought: 3, asari_cruiser: 14 } },
  salarian: { name: 'Union Third Fleet', formation: 'line_abreast', counts: { salarian_dreadnought: 2, salarian_cruiser: 10, salarian_frigate: 16 } },
  cerberus: { name: 'Cerberus strike fleet', formation: 'strike_wedge', counts: { cerberus_dreadnought: 0, cerberus_cruiser: 10, cerberus_frigate: 16 } },
  geth: { name: 'Geth Consensus fleet', formation: 'strike_wedge', counts: { geth_dreadnought: 1, geth_cruiser: 10, geth_frigate: 16 } },
  quarian: { name: 'Migrant Fleet', formation: 'defensive_screen', counts: { quarian_liveship: 1, quarian_heavy: 4, quarian_cruiser: 16 } },
  reaper: { name: 'Reaper harvest group', formation: 'strike_wedge', counts: { reaper_capital: 4, reaper_destroyer: 8, harbinger: 0 } },
  unsc: { name: 'UNSC battle group', formation: 'line_abreast', counts: { unsc_marathon: 6, unsc_infinity: 1 } },
  covenant: { name: 'Covenant battle group', formation: 'strike_wedge', counts: { covenant_ccs: 4, covenant_cas: 1 } },
  imperium: { name: 'Imperial Navy battlegroup', formation: 'line_abreast', counts: { imperium_lunar: 3, imperium_retribution: 1 } },
  chaos: { name: 'Chaos war fleet', formation: 'strike_wedge', counts: { chaos_murder: 3, chaos_desolator: 1 } },
  skynet: { name: 'Skynet orbital network', formation: 'strike_wedge', counts: { skynet_hunter: 8, skynet_harvester: 1 } },
  galactic_empire: { name: 'Imperial Truce Fleet', formation: 'line_abreast', counts: { empire_meridian: 1, empire_palisade: 3, empire_sabre: 6 } },
  super_earth: { name: 'District Expedition', formation: 'strike_wedge', counts: { se_bastion: 2, se_vanguard: 6, se_picket: 12 } },
  starfleet: { name: 'Corridor Survey Group', formation: 'defensive_screen', counts: { sf_odyssia: 1, sf_wayfarer: 4, sf_kestrel: 6 } },
  sangheili: { name: 'Swords of Sanghelios', formation: 'dispersed', counts: { sos_dawn: 1, sos_vigil: 3, sos_talon: 5 } },
  prothean: { name: 'Prothean imperial fleet', formation: 'defensive_screen', counts: { prothean_cruiser: 6, prothean_dreadnought: 2 } },
  past_cycle: { name: 'Past-cycle expedition', formation: 'defensive_screen', counts: { past_cycle_cruiser: 6, past_cycle_dreadnought: 2 } },
  player_civ: { name: 'Player civilization fleet', formation: 'line_abreast', counts: { player_civ_cruiser: 6, player_civ_dreadnought: 2 } },
  axiom_guard: { name: 'Axiom protective fleet', formation: 'defensive_screen', counts: { axiom_ancient: 1, axiom_warden: 12 } },
  exile_hegemony: { name: 'Exile Hegemony reclamation fleet', formation: 'strike_wedge', counts: { exile_ark: 3, exile_raider: 18 } },
  terminus_compact: { name: 'Terminus Compact battle group', formation: 'defensive_screen', counts: { compact_siege: 6, compact_gunship: 36 } },
};
const CUSTOM_FACTIONS: CustomFaction[] = [...MASS_EFFECT_FACTION_IDS, ...SANDBOX_FACTION_IDS, ...CROSSOVER_FACTION_IDS];

/** Warn about simulation load without capping the editable roster. */
const HEAVY_BATTLE = 1024;

const DEFAULT_INPUT: CustomBattleInput = {
  seed: 42,
  rulesId: 'canon_me3',
  rosterMode: 'mass_effect',
  environment: 'deep_space',
  theatreLayout: 'multi_axis',
  startingDistanceKm: 76,
  sideA: { faction: 'alliance', name: 'Alliance Task Force', formation: 'line_abreast', counts: { alliance_dreadnought: 8, alliance_carrier: 1, alliance_cruiser: 16, alliance_frigate: 30, alliance_frigate_thanix: 1 } },
  sideB: { faction: 'reaper', name: 'Reaper harvest group', formation: 'strike_wedge', counts: { reaper_capital: 4, reaper_destroyer: 8, harbinger: 0 } },
  extraA: [],
  extraB: [],
  reinforcementTime: 0,
  reinforcementFaction: 'reaper',
  reinforcementCounts: {},
  maxDuration: 420,
};

/** A custom battle has no clock unless one is asked for here. Not kept between visits. */
const limit = { seconds: 0 };
/** How each side's commander fights. Empty: as its faction does. Not kept between visits. */
const command: { A: string; B: string } = { A: '', B: '' };
const TEMPERAMENT_NOTES: Record<Temperament, string> = {
  methodical: 'Methodical  ·  a line, one flank, a reserve',
  bold: 'Bold  ·  everything forward, nothing held back',
  guarded: 'Guarded  ·  stays together, long reserve',
  cunning: 'Cunning  ·  wide flanks, quick follow-up',
  relentless: 'Relentless  ·  straight in, no retreat',
};
const commanderField = (label: string, side: 'A' | 'B'): HTMLElement =>
  el('label', { class: 'field' }, [label, el('select', { onchange: (e: Event) => { command[side] = (e.target as HTMLSelectElement).value; } }, [
    el('option', { value: '', selected: !command[side] }, 'As its faction fights'),
    ...TEMPERAMENTS.map(t => el('option', { value: t, selected: command[side] === t }, TEMPERAMENT_NOTES[t])),
  ])]);

const newFleet = (fac: CustomFaction): CustomFleetInput => ({ faction: fac, name: FACTION_DEFAULTS[fac].name, formation: FACTION_DEFAULTS[fac].formation, counts: { ...FACTION_DEFAULTS[fac].counts }, arrivalTime: 0 });

/** Keep two wings outside the vanguard so the opening NOVA leaves a battle to play. */
export function novaPreset(seed: number): Setup {
  return {
    seed, rulesId: 'multiverse_crossover', rosterMode: 'multiverse',
    environment: 'deep_space', location: 'deep_space', theatreLayout: 'three_dimensional',
    startingDistanceKm: 52, ftlApproach: 'off',
    sideA: { ...newFleet('unsc'), novaBomb: true, counts: { unsc_infinity: 1, unsc_marathon: 6, unsc_paris: 8 } },
    sideB: { ...newFleet('reaper'), name: 'Reaper vanguard', formation: 'line_abreast', spacing: 'close',
      counts: { reaper_capital: 3, reaper_destroyer: 9 }, oculus: 0 },
    extraB: ['Starboard wing', 'Port wing'].map(name => ({
      ...newFleet('reaper'), name, counts: { reaper_capital: 1, reaper_destroyer: 3 }, oculus: 0,
    })),
  };
}

// Practice the four arrivals individually or together, on the selected map.
// All four fleets are editable. Their temporary alliance is local to this setup.
export function convergencePreset(input: Setup, faction?: ConvergenceFactionId): Setup {
  const [lead, ...allies] = faction ? [faction] : CONVERGENCE_FACTION_IDS;
  const groups = 1 + allies.length;
  return {
    ...input, rulesId: 'multiverse_crossover', rosterMode: 'multiverse', startingDistanceKm: 54,
    sideA: newFleet(lead), extraA: allies.map(newFleet),
    sideB: { ...newFleet('reaper'), counts: { reaper_capital: groups, reaper_destroyer: 6 * groups }, oculus: 0 },
    extraB: [], reinforcementTime: 0, reinforcementCounts: {}, reinforcementFaction: 'reaper',
  };
}

// Keep the slider and mode mounted while dragging across the FTL threshold.
// This also preserves a saved mode if a short opening is chosen temporarily.
function approachControls(input: Setup) {
  const distance = el('span');
  const mode = el('select', {
    'data-action': 'ftl-approach', 'aria-describedby': 'ftl-rules',
    onchange: () => { input.ftlApproach = mode.value as Setup['ftlApproach']; },
  }, [
    el('option', { value: 'auto' }, 'Auto · Both sides jump when clear'),
    el('option', { value: 'command' }, 'Choose in battle · AI stays at sublight'),
    el('option', { value: 'manual' }, 'Manual · You command, AI auto'),
    el('option', { value: 'off' }, 'Off · Both sides stay at sublight'),
  ]);
  mode.value = input.ftlApproach ?? 'command';
  const options = el('div', {}, [
    el('label', { class: 'field' }, ['FTL approach', mode]),
    el('small', { id: 'ftl-rules' }, `Jump, fly at sublight or wait to align in the orders panel. One jump per mobile fleet. Abort within ${FTL_SPOOL_SECONDS} seconds. Fleets exit at least ${FTL_MIN_EXIT_KM} km short of the enemy screen. No jump under fire, on hold, or with fixed defences in the fleet.`),
  ]);
  const notice = el('small', { 'data-action': 'ftl-notice' });
  const shortcut = el('button', {
    class: 'btn small', 'data-action': 'ftl-range',
    onclick: () => {
      slider.value = String(FTL_MIN_OPENING_KM);
      input.ftlApproach ??= 'auto';
      mode.value = input.ftlApproach;
      updateDistance();
      mode.focus();
    },
  }, `Set ${FTL_MIN_OPENING_KM} km for automatic FTL options`);
  const slider = el('input', {
    type: 'range', min: 24, max: 600, step: 2, value: input.startingDistanceKm,
    'data-action': 'starting-distance', 'aria-label': 'Starting distance', oninput: () => updateDistance(),
  });
  const showDistance = () => {
    distance.textContent = `Starting distance: ${input.startingDistanceKm} km`;
    slider.setAttribute('aria-valuetext', `${input.startingDistanceKm} km`);
    options.hidden = input.startingDistanceKm < FTL_MIN_OPENING_KM;
    shortcut.hidden = !options.hidden;
    notice.hidden = !options.hidden || input.startingDistanceKm < FTL_COMMAND_KM;
    notice.textContent = input.ftlApproach === 'off' ? 'Sublight only · FTL disabled'
      : 'FTL available in battle · Jump, stay at sublight or wait for formation.';
  };
  const updateDistance = () => { input.startingDistanceKm = Number(slider.value); showDistance(); };
  showDistance();
  return el('div', { class: 'approach-controls' }, [
    el('label', { class: 'field' }, [distance, slider]), notice, shortcut, options,
    el('small', { 'data-action': 'travel-help' }, [el('strong', {}, 'Sublight travel'), ' · Out of range, ships can automatically divert barrier power to their drives. Normal recharge resumes when travel ends.']),
    el('small', {}, [el('strong', {}, 'Defence line'), ' · Stations and gun platforms deploy in front. Order Advance to send mobile ships ahead.']),
  ]);
}

export function renderCustom(app: App, params?: { template?: Setup; location?: LocationId }): HTMLElement {
  // Keep this override out of DEFAULT_INPUT because that object is also
  // merged into legacy saves and used by the reference engagement.
  let input: Setup = structuredClone<Setup>(params?.template ?? { ...DEFAULT_INPUT, engagementRange: 'extended' });
  // Randomise only on entry. The number on screen is the one the worker gets.
  // Keep this editor preference out of simulation configs and replay files.
  type StoredSetup = Setup & { seedLocked?: boolean };
  let seedLocked = false;
  const initialSeed = params?.template?.seed ?? freshSeed();
  input.seed = initialSeed;
  const seedControls = () => {
    const lock = el('input', { type: 'checkbox', checked: seedLocked, 'data-action': 'lock-seed',
      onchange: () => {
        seedLocked = lock.checked;
        if (!seedLocked) roll();
      } });
    const field = el('input', { type: 'number', min: 0, max: 4294967295, step: 1, value: input.seed, 'data-option': 'seed',
      oninput: () => {
        if (field.value === '') return;
        input.seed = Math.min(4294967295, Math.max(0, Math.floor(field.valueAsNumber)));
        lock.checked = seedLocked = true;
        refreshCounts.forEach(refresh => refresh());
      },
      onchange: () => {
        if (field.value === '') roll();
        else field.value = String(input.seed);
      } });
    function roll() {
      input.seed = freshSeed();
      field.value = String(input.seed);
      lock.checked = seedLocked = false;
      refreshCounts.forEach(refresh => refresh());
    }
    return el('div', { class: 'field' }, [
      el('label', { class: 'field' }, ['Battle seed', field]),
      el('div', { style: { display: 'flex', gap: '1em', alignItems: 'center', flexWrap: 'wrap' } }, [
        el('label', {}, [lock, ' Lock seed']),
        el('button', { class: 'btn small', 'data-action': 'roll-seed', onclick: roll }, 'Randomise'),
      ]),
      el('small', { class: 'dim' }, 'A fresh number each battle varies AI timing and hit rolls. Enter a number to keep it for rematches.'),
    ]);
  };
  const saveSetup = () => storage.set('customBattle', JSON.parse(JSON.stringify({ ...input, seedLocked })) as StoredSetup);
  const setLocation = (location: LocationId) => {
    input.environment = LOCATIONS[location].environment;
    input.location = location;
  };
  if (params?.location) setLocation(params.location);
  // These are optional sandbox rosters, separate from the authored scenario list.
  const loadEncounter = (location: 'collector_base' | 'dark_space') => {
    presetLoaded = true;
    const hive = location === 'collector_base';
    input = {
      ...DEFAULT_INPUT, rulesId: input.rulesId, seed: input.seed, ftlApproach: input.ftlApproach, normandyPlotArmour: input.normandyPlotArmour,
      sideA: { ...newFleet('alliance'), name: hive ? 'Omega 4 survey group' : 'Rim expedition',
        counts: hive ? { alliance_carrier: 1, alliance_cruiser: 2, alliance_frigate: 4 }
          : { alliance_dreadnought: 2, alliance_cruiser: 4, alliance_frigate: 8 } },
      sideB: { ...newFleet('reaper'), name: hive ? 'Collector picket' : 'Returning vanguard',
        counts: hive ? { collector_cruiser: 2 } : { reaper_capital: 1, reaper_destroyer: 2 } },
      extraA: [], extraB: [], reinforcementCounts: {}, startingDistanceKm: hive ? 54 : 96,
    };
    setLocation(location);
    rosterNotice = '';
    render();
  };
  let rosterNotice = '';
  let presetLoaded = false;
  if (!params?.template) input.rulesId = app.prefs.lastTimelineId;
  if (!params?.template) void storage.get<StoredSetup | undefined>('customBattle', undefined).then((saved) => {
    if (!presetLoaded && saved && saved.sideA && saved.sideB) {
      const { seedLocked: pinned, ...copy } = structuredClone(saved);
      // Old builds saved 42 automatically. Keep any other hand-entered seed.
      seedLocked = pinned ?? (Number.isFinite(copy.seed) && copy.seed !== DEFAULT_INPUT.seed);
      if (!seedLocked) copy.seed = initialSeed;
      input = { ...DEFAULT_INPUT, ...copy, sideA: { ...DEFAULT_INPUT.sideA, ...copy.sideA }, sideB: { ...DEFAULT_INPUT.sideB, ...copy.sideB }, extraA: copy.extraA ?? [], extraB: copy.extraB ?? [] };
      if (params?.location) setLocation(params.location);
      // Older saves carried a Reaper-keyed reinforcement roster regardless of side B's faction.
      if (!saved.reinforcementFaction) input.reinforcementFaction = input.sideB.faction;
      if (!saved.rosterMode) input.rosterMode = hasCrossoverFleet() ? 'multiverse' : 'mass_effect';
      render();
    }
  });

  const body = el('div', { class: 'screen-body' });
  const currentRules = () => app.getTimeline(input.rulesId);
  const allowedFactions = (): CustomFaction[] => currentRules().category === 'canon' || currentRules().strictLore ? [...MASS_EFFECT_FACTION_IDS]
    : input.rosterMode === 'multiverse' ? CUSTOM_FACTIONS : CUSTOM_FACTIONS.filter(faction => !isCrossoverFaction(faction));
  // Teraton guns are built into the Moon. Nowhere else has the ground for them.
  const standsHere = (id: string) => !isSurfaceGun(id) || input.location === 'luna_orbit';
  const allowedClass = (id: string, faction: CustomFaction) => {
    const cls = SHIP_CLASS_LIST.find(c => c.id === id && c.faction === faction);
    return cls && isShipAllowedInRules(cls, currentRules()) && standsHere(id) ? cls : undefined;
  };
  const hasCrossoverFleet = () => [input.sideA, input.sideB, ...(input.extraA ?? []), ...(input.extraB ?? [])]
    .some(f => isCrossoverFaction(f.faction)) || isCrossoverFaction(input.reinforcementFaction ?? input.sideB.faction);
  const normaliseRoster = () => {
    const rules = currentRules();
    input.rulesId = rules.id;
    input.rosterMode ??= hasCrossoverFleet() ? 'multiverse' : 'mass_effect';
    if (rules.strictLore) input.rosterMode = 'mass_effect';
    else if (input.rosterMode === 'multiverse' && rules.category === 'canon') input.rulesId = 'multiverse_crossover';
    const permitted = new Set(allowedFactions());
    let removedHulls = 0, removedFleets = 0;
    const count = (counts: Record<string, number>) => Object.values(counts).reduce((sum, n) => sum + Math.max(0, Number(n) || 0), 0);
    const cleanCounts = (counts: Record<string, number>, faction: CustomFaction) => {
      const clean: Record<string, number> = {};
      for (const [id, raw] of Object.entries(counts ?? {})) {
        const n = Math.max(0, Math.floor(Number(raw) || 0));
        if (allowedClass(id, faction)) clean[id] = n;
        else removedHulls += n;
      }
      return clean;
    };
    const cleanMain = (f: CustomFleetInput, fallback: CustomFaction) => {
      if (!permitted.has(f.faction)) {
        removedHulls += count(f.counts); removedFleets++;
        f.faction = fallback; f.name = FACTION_DEFAULTS[fallback].name; f.counts = {};
      } else f.counts = cleanCounts(f.counts, f.faction);
    };
    cleanMain(input.sideA, 'alliance'); cleanMain(input.sideB, 'reaper');
    for (const side of ['extraA', 'extraB'] as const) input[side] = (input[side] ?? []).filter(f => {
      if (!permitted.has(f.faction)) { removedHulls += count(f.counts); removedFleets++; return false; }
      f.counts = cleanCounts(f.counts, f.faction); return true;
    });
    for (const f of sideFleets('A')) if (f.faction !== 'unsc' || f.novaBomb !== true) delete f.novaBomb;
    for (const f of sideFleets('B')) delete f.novaBomb;
    const reinforcementFaction = input.reinforcementFaction ?? input.sideB.faction;
    if (!permitted.has(reinforcementFaction)) {
      removedHulls += count(input.reinforcementCounts ?? {}); removedFleets++;
      input.reinforcementFaction = input.sideB.faction; input.reinforcementCounts = {}; input.reinforcementTime = 0;
    } else input.reinforcementCounts = cleanCounts(input.reinforcementCounts ?? {}, reinforcementFaction);
    if (removedHulls || removedFleets) rosterNotice = `${currentRules().strictLore ? 'Strict lore' : 'Mass Effect roster'} removed ${removedHulls} excluded unit${removedHulls === 1 ? '' : 's'}${removedFleets ? ` from ${removedFleets} crossover fleet${removedFleets === 1 ? '' : 's'}` : ''}. Any empty side needs permitted units before launch.`;
  };
  const points = (counts: Record<string, number>, faction: CustomFaction) => Object.entries(counts).reduce((a, [id, n]) => a + ((SHIP_CLASS_LIST.find((c) => c.id === id && c.faction === faction)?.pointValue ?? 0) * n), 0);
  const power = (value: number) => `${Math.round(value).toLocaleString()} relative power`;
  const hulls = (counts: Record<string, number>, faction: CustomFaction) => Object.entries(counts).reduce((a, [id, n]) => a + (SHIP_CLASS_LIST.some((c) => c.id === id && c.faction === faction) ? n : 0), 0);
  const sideFleets = (side: 'A' | 'B'): CustomFleetInput[] => (side === 'A' ? [input.sideA, ...(input.extraA ?? [])] : [input.sideB, ...(input.extraB ?? [])]);
  const sideHulls = (side: 'A' | 'B') => sideFleets(side).reduce((a, f) => a + hulls(f.counts, f.faction), 0);
  const sidePoints = (side: 'A' | 'B') => sideFleets(side).reduce((a, f) => a + points(f.counts, f.faction), 0);

  const rangeHelp = 'Adjust both sides’ main mass accelerators, Thanix and Reaper streams. Fighters, point defence, missiles and torpedoes keep their normal range.';
  const rangeSelect = el('select', {
    'data-action': 'engagement-range', 'aria-label': 'Engagement range', 'aria-description': rangeHelp,
    onchange: () => { input.engagementRange = rangeSelect.value as Setup['engagementRange']; },
  }, [
    el('option', { value: 'standard' }, 'Standard'),
    el('option', { value: 'extended' }, 'Extended (+25%)'),
    el('option', { value: 'deep' }, 'Deep (+50%)'),
  ]);
  const subheading = el('span', { class: 'sub', 'data-action': 'fleet-summary' });
  const report = el('div', { class: 'deployment-count', 'data-action': 'deployment-count', role: 'status' });
  // A preset choice must never rewrite a custom or saved scenario on entry.
  // Once loaded, both controls edit the same timeline until a different mode takes over.
  let loadedFromBar: Setup | undefined;
  const linkedToTimeline = () => loadedFromBar === input &&
    (input.rulesId === 'strict_lore' || input.rulesId === 'canon_me3');
  const modeLabel = el('span');
  const modeSelect = el('select', {
    'data-action': 'fleet-preset-rules',
    onchange: () => {
      if (!linkedToTimeline()) return;
      input.rulesId = modeSelect.value;
      rosterNotice = '';
      render();
    },
  }, [
    el('option', { value: 'strict_lore' }, 'Strict Lore'),
    el('option', { value: 'canon_me3' }, 'Mass Effect 3 · Balanced'),
  ]);
  const presets = el('section', { class: 'fleet-scale', 'aria-label': 'Fleet size presets' }, [
    el('div', { class: 'deployment-title' }, [
      el('b', {}, 'Fleet size presets'),
      el('label', { class: 'preset-mode' }, [modeLabel, modeSelect]),
    ]),
    el('div', { class: 'deployment-buttons' }, [
      ...battleSizes.map((size) => {
        const n = formatCount(size);
        return el('button', {
          class: 'btn', 'data-action': 'fleet-size-' + size,
          title: 'Load Alliance vs Reapers with ' + n + ' ships per side. Keep the battlefield and replace all fleets and waves.',
          onclick: () => loadDeployment(fleetPreset(input, size, modeSelect.value as FleetPresetRules)),
        }, [
          el('strong', {}, n + ' vs ' + n),
          el('small', {}, formatCount(size * 2) + ' vessels'),
        ]);
      }),
      el('button', {
        class: 'btn four-fleets', 'data-action': 'preset-four-fleets',
        title: 'Load a sample mix of 9,245 human ships and 3,106 Reapers. All four fleets deploy together in deep space at 24 km. Replaces the entire setup.',
        onclick: () => loadDeployment(fourFleetPreset()),
      }, [
        el('strong', {}, 'Prime APEX'),
        el('small', {}, '12,351 · Sample mix'),
      ]),
    ]),
    report,
  ]);
  const loadDeployment = (setup: Setup, lockPresetSeed = false) => {
    presetLoaded = true;
    if (lockPresetSeed) seedLocked = true;
    else setup.seed = input.seed;
    setup.ftlApproach ??= input.ftlApproach;
    setup.normandyPlotArmour ??= input.normandyPlotArmour;
    input = setup;
    loadedFromBar = setup;
    rosterNotice = '';
    body.querySelectorAll('.grid3 > *').forEach(node => { node.scrollTop = 0; });
    body.scrollTop = 0;
    render();
  };
  const includesSR2 = () => [...sideFleets('A'), ...sideFleets('B')].some(f => f.counts.normandy_sr2 > 0)
    || (!!input.reinforcementTime && (input.reinforcementCounts?.normandy_sr2 ?? 0) > 0);
  const isNormandyFlight = () => input.rulesId === 'prime_apex' && input.environment === 'relay' &&
    input.sideB.counts.cerberus_omaha && input.sideA.counts.alliance_normandy_sr1 &&
    input.sideA.counts.normandy_sr2 && input.sideA.counts.normandy_sr3 && input.sideA.counts.utah_sr4;
  const assets = warRoom(() => input);
  const updateReport = () => {
    assets.refresh();
    const base=deploymentSummary(input);
    const extra=input.location==='luna_orbit' ? homeGuardFleets(allowedGarrison(input.garrison,currentRules())) : [];
    const ground=extra.reduce((a,f)=>a+f.ships[0].count,0);
    const {later}=base, starting=base.starting+ground, total=base.total+ground, classes=base.classes+extra.length;
    const air = flightDecks(input,app.prefs.reaperOculus ?? OCULUS_DEFAULT,!!currentRules().special.reaperHardcore);
    const heavy = total + air.total >= HEAVY_BATTLE;
    const immediate = [...sideFleets('A'), ...sideFleets('B')].filter(f => !f.arrivalTime && hulls(f.counts, f.faction) > 0);
    const fighters = immediate.reduce((sum, fleet) => sum + Object.entries(fleet.counts)
      .reduce((n, [id, count]) => n + (getShipClass(id).role === 'fighter' ? count : 0), 0), 0);
    subheading.textContent = fighters
      ? `${immediate.length+extra.length} GROUP${immediate.length+extra.length === 1 ? '' : 'S'} AT LAUNCH · ${formatCount(fighters)} FIGHTER${fighters === 1 ? '' : 'S'} DEPLOYED`
      : input.sideA.counts.cerberus_klendagon && input.sideB.counts.sovereign
        ? 'CERBERUS · DESTROY · ' + (input.rulesId === 'prime_apex' ? 'PRIME APEX' : currentRules().name.toUpperCase())
        : isNormandyFlight() ? 'NORMANDY FLIGHT · PRIME APEX' : 'SCENARIO BUILDER · UNITED FLEETS';
    // Later launches from hangars are intentionally absent from the starting count.
    const summary = formatCount(starting) + ' at launch' + (later ? ' + ' + formatCount(later) + ' scheduled' : '');
    report.replaceChildren(
      el('b', {}, formatCount(total) + (total === 1 ? ' unit' : ' units') +
        ' · ' + classes + (classes === 1 ? ' type' : ' types')),
      el('small', {}, summary + (air.total ? '' : ' · Excludes hangar craft')),
      ...(air.total ? [el('small', { 'data-action':'flight-reserves',
        title:'Potential first launches, including scheduled fleets. Already deployed fighters count as ships. Losses and orders can reduce launches.' },
        'Up to +' + formatCount(air.total) + ' from bays · ' +
        [air.embarked ? formatCount(air.embarked)+' fighters' : '', air.oculus ? formatCount(air.oculus)+' Oculus' : ''].filter(Boolean).join(' / '))] : []),
      ...(heavy ? [el('small', { class: 'heavy-warning' }, 'Heavy simulation · May run below real time')] : []),
    );
  };

  // Count edits must leave the active field, scroll positions and adjacent
  // controls mounted. Only structural changes rebuild the fleet cards.
  const refreshCounts: (() => void)[] = [];
  const syncCounts = () => {
    normaliseRoster();
    updateReport();
    const display = (key: string, n: number, value: number, suffix = '') => {
      const badge = body.querySelector<HTMLElement>('[data-power="' + key + '"]');
      if (badge) badge.textContent = hullCount(n) + ' · ' + power(value) + suffix;
      const jump = body.querySelector<HTMLElement>('[data-jump-fleet="' + key + '"] strong');
      if (jump) jump.textContent = formatCount(n);
    };
    for (const side of ['A', 'B'] as const) {
      display(side, sideHulls(side), sidePoints(side));
      sideFleets(side).forEach((fleet, i) => display(i ? side + (i + 1) : 'side' + side,
        hulls(fleet.counts, fleet.faction), points(fleet.counts, fleet.faction)));
    }
    const reserve = input.reinforcementCounts ?? {};
    const faction = input.reinforcementFaction ?? input.sideB.faction;
    display('reinforcements', hulls(reserve, faction), points(reserve, faction), input.reinforcementTime ? '' : ' · not scheduled');
    body.querySelector<HTMLElement>('.duel-note:not(.flight-note)')!.hidden = !(input.sideA.counts.cerberus_klendagon && input.sideB.counts.sovereign);
    body.querySelector<HTMLElement>('.flight-note')!.hidden = !isNormandyFlight();
    body.querySelector<HTMLElement>('.normandy-rule')!.hidden = !includesSR2();
    refreshCounts.forEach(refresh => refresh());
  };
  const rosterEditor = (key: string, faction: CustomFaction, read: () => Record<string, number>, assign: (next: Record<string, number>) => void) => {
    // Explicitly deployed fighters can be edited separately from hangar craft.
    const classes = SHIP_CLASS_LIST.filter(c => c.faction === faction &&
      (c.role !== 'fighter' || Object.hasOwn(read(), c.id)) && isShipAllowedInRules(c, currentRules()) && standsHere(c.id))
      .sort((a, b) => Number(!!read()[b.id]) - Number(!!read()[a.id]) || Number(isUniqueHull(b.id)) - Number(isUniqueHull(a.id)));
    const editor = fleetNumbers({
      key, classes, read,
      write: next => { assign(next); syncCounts(); },
      description: c => assetNumber(strength(c.pointValue)) + ' TMS · ' + (c.role === 'fighter' ? 'Deployed with fleet'
        : `${power(c.pointValue)} each · simulation estimate`),
    });
    refreshCounts.push(editor.refresh);
    return editor.node;
  };

  /** Keep data-count prefixes stable for main and allied fleets. */
  const fleetCard = (side: 'A' | 'B', f: CustomFleetInput, key: string, title: string, onRemove?: () => void) => {
    const preview = formationPreview(f, key, () => input.seed, () => !!input.orbitalGrid, () => input.location==='luna_orbit' ? input.lunaLayout ?? 'corridor' : '');
    refreshCounts.push(preview.refresh);
    return el('div', { class: 'entry-block', 'data-fleet-card': key, tabIndex: -1 }, [
      el('div', { class: 'row', style: { justifyContent: 'space-between' } }, [el('b', {}, title), el('span', { class: 'mono dim', 'data-power': key }, `${hullCount(hulls(f.counts, f.faction))} · ${power(points(f.counts, f.faction))}`)]),
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { flex: '1' } }, ['Faction', el('select', { 'data-faction': key, onchange: (e: Event) => {
          const fac = (e.target as HTMLSelectElement).value as CustomFaction;
          f.faction = fac;
          f.counts = { ...FACTION_DEFAULTS[fac].counts };
          f.name = FACTION_DEFAULTS[fac].name;
          f.formation = FACTION_DEFAULTS[fac].formation;
          delete f.oculus;
          delete f.novaBomb;
          render();
        } }, allowedFactions().map((fac) => el('option', { value: fac, selected: f.faction === fac }, FACTIONS[fac].name)))]),
        preview.field,
      ]),
      side === 'A' && f.faction === 'unsc' ? el('label', { class: 'nova-option' }, [
        el('input', { type: 'checkbox', checked: f.novaBomb === true, 'data-nova': key,
          'aria-label': 'UNSC NOVA Bomb', 'aria-describedby': 'nova-help-' + key,
          onchange: (e: Event) => {
            if ((e.target as HTMLInputElement).checked) f.novaBomb = true;
            else delete f.novaBomb;
          },
        }),
        el('strong', {}, 'UNSC NOVA Bomb'), el('span', {}, '1 use per fleet'),
        el('small', { id: 'nova-help-' + key }, `Space only. Requires a surviving UNSC warship. Select NOVA Bomb at the bottom of the battle screen. Allies within ${Math.round(NOVA_RADIUS / BATTLESPACE_SCALE)} km are at risk.`),
      ]) : null,
      preview.panel,
      el('div', { class: 'row' }, [
        el('label', { class: 'field', style: { flex: '2' } }, ['Fleet name', el('input', { type: 'text', value: f.name, onchange: (e: Event) => (f.name = (e.target as HTMLInputElement).value) })]),
        el('label', { class: 'field', style: { flex: '1' } }, ['Arrives at (s)', el('input', { type: 'number', min: 0, value: f.arrivalTime ?? 0, 'data-arrival': key, onchange: (e: Event) => { f.arrivalTime = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); updateReport(); } })]),
      ]),
      // A Reaper fleet chooses its Oculus: its own number, or whatever Settings says.
      f.faction === 'reaper' ? el('label', { class: 'field' }, ['Oculus from each capital ship and Collector cruiser', el('select', { 'data-oculus': key, onchange: (e: Event) => {
        const value = (e.target as HTMLSelectElement).value;
        if (value === 'setting') delete f.oculus; else f.oculus = Number(value);
        updateReport();
      } }, [['setting', 'As set in Settings'], ['0', 'None'], ['4', '4'], ['8', '8 (wings)'], ['16', '16 (swarm)'], ['24', '24 (the most a ship carries)']].map(([value, label]) =>
        el('option', { value, selected: value === (f.oculus === undefined ? 'setting' : String(f.oculus)) }, label)))]) : null,
      rosterEditor(key, f.faction, () => f.counts, next => { f.counts = next; }),
      onRemove ? el('button', { class: 'btn small danger', 'data-action': `remove-${key}`, onclick: onRemove }, 'Remove fleet') : null,
    ]);
  };

  const sideEditor = (side: 'A' | 'B', title: string, cls: string) => {
    const main = side === 'A' ? input.sideA : input.sideB;
    const extras = side === 'A' ? (input.extraA ??= []) : (input.extraB ??= []);
    const n = sideHulls(side);
    const nav = extras.length ? el('nav', { class: 'fleet-nav', 'aria-label': 'Jump to side ' + side + ' fleet' },
      [main, ...extras].map((fleet, index) => {
        const key = index ? side + (index + 1) : 'side' + side;
        return el('button', {
          class: 'btn small', 'data-jump-fleet': key,
          onclick: () => {
            const card = body.querySelector<HTMLElement>('[data-fleet-card="' + key + '"]')!;
            card.focus({ preventScroll: true });
            card.scrollIntoView({ block: 'start' });
          },
        }, [
          el('span', {}, FACTIONS[fleet.faction].shortName + (fleet.faction === 'reaper' ? ' ' + (index + 1) : '')),
          el('strong', {}, formatCount(hulls(fleet.counts, fleet.faction))),
        ]);
      })) : null;
    return el('div', { class: `panel ${cls}` }, [
      el('div', { class: nav ? 'panel-title fleet-heading' : 'panel-title' }, [title, el('span', { class: 'mono', 'data-power': side }, `${hullCount(n)} · ${power(sidePoints(side))}`)]),
      nav,
      fleetCard(side, main, side === 'A' ? 'sideA' : 'sideB', `${main.name} (main fleet)`),
      ...extras.map((f, i) => fleetCard(side, f, `${side}${i + 2}`, `${f.name} (allied fleet ${i + 1})`, () => {
        extras.splice(i, 1);
        render();
      })),
      el('div', { class: 'row' }, [
        el('button', { class: 'btn small', 'data-action': `add-fleet-${side}`, onclick: () => {
          const used = new Set(sideFleets(side).map((f) => f.faction));
          const next = allowedFactions().find((fac) => !used.has(fac) && fac !== 'reaper') ?? 'alliance';
          extras.push(newFleet(next));
          render();
        } }, '+ Add a fleet of another faction'),
        el('small', { class: 'dim' }, 'United fleets: every faction can fight on either side; allied fleets form up beside the main fleet.'),
      ]),
    ]);
  };

  const convergenceButton = (faction?: ConvergenceFactionId) => {
    const label = faction ? (faction === 'sangheili' ? 'Swords of Sanghelios' : faction === 'galactic_empire' ? 'Galactic Empire' : FACTIONS[faction].shortName)
      : 'All four fleets · Temporary truce';
    const action = faction ? 'preset-' + faction + '-reaper' : 'preset-convergence';
    return el('button', {
      class: 'btn small', 'data-action': action,
      title: 'Load ' + label + ' against Reapers on the selected battlefield',
      style: { whiteSpace: 'normal', textAlign: 'center', gridColumn: faction ? 'auto' : '1 / -1',
        color: faction ? FACTIONS[faction].colour : 'var(--orange)' },
      onclick: () => {
        presetLoaded = true;
        input = convergencePreset(input, faction);
        rosterNotice = '';
        body.querySelectorAll('.grid3 > *').forEach(node => { node.scrollTop = 0; });
        render();
        // Restore keyboard focus after the editor rebuilds the panels.
        body.querySelector<HTMLButtonElement>('[data-action="' + action + '"]')?.focus({ preventScroll: true });
      },
    }, label);
  };

  const render = () => {
    refreshCounts.length = 0;
    const place = isLocation(input.location) && LOCATIONS[input.location].environment === input.environment
      ? input.location : input.environment;
    const patrol = input.sideA.name === 'Rift patrol' && input.sideA.counts.cerberus_carrier;
    const positions = Array.from(body.querySelectorAll('.grid3 > *'), node => node.scrollTop);
    normaliseRoster();
    rangeSelect.value = input.engagementRange ?? 'standard';
    const linked = linkedToTimeline();
    if (linked) modeSelect.value = input.rulesId;
    modeLabel.textContent = linked ? 'Battle rules' : 'Preset rules';
    modeSelect.title = linked
      ? 'Switch the current timeline. Strict Lore removes incompatible units.'
      : 'Choose rules for even sides. Prime APEX always loads its own timeline.';
    updateReport();
    const rf = input.reinforcementFaction ?? input.sideB.faction;
    body.replaceChildren(
      ...(rosterNotice ? [el('p', { class: 'dim', role: 'status', 'data-action': 'roster-exclusions', style: { color: 'var(--orange)' } }, rosterNotice)] : []),
      el('div', { class: 'grid3' }, [
        sideEditor('A', 'SIDE A — PLAYER', ''),
        sideEditor('B', 'SIDE B — OPPONENT', 'red'),
        el('div', { class: 'col' }, [
          el('div', { class: 'panel orange' }, [
            el('div', { class: 'panel-title' }, 'CONDITIONS'),
            el('section', { class: 'duel-note', hidden: !(input.sideA.counts.cerberus_klendagon && input.sideB.counts.sovereign) }, [
              el('strong', {}, patrol ? 'RIFT PATROL · PRIME APEX' : 'PROJECT KLENDAGON'),
              el('p', {}, patrol ? 'The Centurion launches sixteen fighters behind Klendagon. Ride with a pilot as the prototype turns to face Sovereign.' : KLENDAGON_BRIEFING),
              el('small', {}, patrol ? `Open Director Studio to film this fight. With seed ${WITNESS_SEED}, look for Golden Kestrel at 3 seconds.`
                : 'After launch, select the prototype and press 3 to follow it.'),
            ]),
            el('section', { class: 'duel-note flight-note', hidden: !isNormandyFlight() }, [
              el('strong', {}, 'CHARON RELAY · BLACK FLEET'),
              el('p', {}, 'Break Omaha’s blockade. Shepard and Joker fly the first SR-2 to deploy. Additional SR-2s have regular crews.'),
              el('small', {}, 'Press J or K to follow each allied ship. Hold Shift to cycle through Cerberus instead.'),
            ]),
            el('section', { class: 'normandy-rule', hidden: !includesSR2() }, [
              el('label', {}, [
                el('input', { type: 'checkbox', 'data-option': 'normandy-plot-armour', checked: input.normandyPlotArmour !== false,
                  'aria-describedby': 'normandy-rule-description',
                  onchange: (e: Event) => { input.normandyPlotArmour = (e.target as HTMLInputElement).checked; },
                }),
                'Normandy plot armour',
              ]),
              el('small', { id: 'normandy-rule-description' },
                'With this on, the first SR-2 survives while any ally is fighting. Once alone, Joker may attempt an emergency FTL escape.'),
            ]),
            el('label', { class: 'field' }, ['Faction roster', el('select', { 'data-action': 'roster-mode', onchange: (e: Event) => {
              input.rosterMode = (e.target as HTMLSelectElement).value as 'mass_effect' | 'multiverse';
              if (input.rosterMode === 'multiverse' && (currentRules().category === 'canon' || currentRules().strictLore)) input.rulesId = 'multiverse_crossover';
              rosterNotice = ''; render();
            } }, [el('option', { value: 'mass_effect', selected: input.rosterMode !== 'multiverse' }, 'Mass Effect factions'), el('option', { value: 'multiverse', selected: input.rosterMode === 'multiverse' }, 'Multiverse crossover')])]),
            el('label', { class: 'field' }, ['Battle rules', el('select', { 'data-action': 'custom-timeline', onchange: (e: Event) => {
              input.rulesId = (e.target as HTMLSelectElement).value;
              if (currentRules().category === 'canon' || currentRules().strictLore) input.rosterMode = 'mass_effect';
              rosterNotice = ''; render();
            } }, modeOptions(app.allTimelines(), input.rulesId))]),
            el('p', {class:'dim', 'data-action':'mode-brief', style:{fontSize:'12px',margin:'0 0 8px'}}, modeBrief(currentRules())),
            input.rosterMode === 'multiverse' ? el('p', { class: 'dim', 'data-action': 'crossover-estimate-note', style: { fontSize: '11px' } }, 'Crossover ships and relative power use estimated strengths. Compare points as well as fleet size.') : null,
            currentRules().strictLore ? el('p', { class: 'dim', 'data-action': 'strict-roster-note', style: { fontSize: '11px' } }, 'Strict lore allows Mass Effect hulls only and excludes original designs. Unknown numerical specifications remain labelled simulation estimates.') : null,
            el('div', { class: 'field' }, [
              el('label', { class: 'field' }, ['Battlefield', el('select', {
                'data-action': 'battlefield',
                onchange: (e: Event) => {
                  const value = (e.target as HTMLSelectElement).value;
                  if (isLocation(value)) { setLocation(value); render(); }
                },
              }, locationIds.map(id => el('option', { value: id, selected: place === id },
                LOCATIONS[id].name + (id.endsWith('_orbit') ? ' orbit' : ''))))]),
              el('button', { class: 'btn small view-location', 'data-action': 'view-location',
                onclick: () => openAtlas(app, place, id => { setLocation(id); render(); }, true) },
                'Inspect in orbital atlas'),
              el('button', { class:'btn small view-location', 'data-action':'preset-orbital-grid',
                title:'Replace both fleets and waves with an Alliance defence of Earth. Keeps your seed.',
                onclick:()=>loadDeployment(orbitalDefence(input.seed)) }, 'Load Earth defence grid'),
              el('button', { class:'btn small view-location', 'data-action':'ground-builder',
                onclick:()=>app.show('ground',groundPreset(input.seed)) }, 'Vancouver · Ground builder'),
              el('button', { class:'btn small view-location', 'data-action':'preset-lunar-guns',
                title:'Replace both fleets and waves with an Alliance defence of Luna and its four Teraton guns. Keeps your seed.',
                onclick:()=>loadDeployment(lunarDefence(input.seed)) }, 'Load Luna · Teraton guns'),
              place === 'collector_base' || place === 'dark_space' ? el('button', {
                class: 'btn small', 'data-action': 'location-roster', onclick: () => loadEncounter(place),
                title: 'Replace both fleets and reinforcements with a custom encounter for this location',
              }, place === 'collector_base' ? 'Load Omega 4 fleets' : 'Load Rim expedition fleets') : null,
            ]),
            el('div', { class: 'entry-block', role: 'group', 'aria-label': 'Convergence against the Reapers',
              style: { margin: '1em 0', display: 'grid', gap: '.45em', gridTemplateColumns: 'repeat(2, minmax(0, 1fr))' } }, [
              el('div', { class: 'panel-title', style: { gridColumn: '1 / -1', marginBottom: '0' } }, 'Convergence · vs Reapers'),
              ...CONVERGENCE_FACTION_IDS.map(convergenceButton),
              convergenceButton(),
              el('small', { class: 'dim', style: { gridColumn: '1 / -1' } }, 'Replaces fleets and waves · 54 km · Keeps battlefield'),
            ]),
            el('label', { class: 'field' }, ['Battlespace layout', el('select', { 'data-action': 'theatre-layout', onchange: (e: Event) => {
              input.theatreLayout = (e.target as HTMLSelectElement).value as Setup['theatreLayout'];
            } }, [
              el('option', { value: 'multi_axis', selected: input.theatreLayout === 'multi_axis' }, 'MULTIPLE APPROACHES — WINGS HIGH, LOW, ABEAM'),
              el('option', { value: 'three_dimensional', selected: input.theatreLayout === 'three_dimensional' }, 'SINGLE FRONT — MULTI-LEVEL FLEETS'),
              el('option', { value: 'legacy_plane', selected: !input.theatreLayout || input.theatreLayout === 'legacy_plane' }, 'ORIGINAL — REPLAY COMPATIBLE'),
            ])]),
            el('label', { class:'field' }, ['Fixed defences', el('select', {
              'data-action':'defence-layout', onchange:(e:Event)=>{
                input.orbitalGrid=(e.target as HTMLSelectElement).value==='orbital';
                syncCounts();
              } }, [
              el('option',{ value:'line', selected:!input.orbitalGrid },'Front line'),
              el('option',{ value:'orbital', selected:!!input.orbitalGrid },'Orbital grid · linked sectors'),
            ]), el('small',{class:'dim'},'Rings each station with guns and torpedoes, ahead of the fleet. Grid defences see and shoot much further.')]),
            ...(place === 'luna_orbit' ? [
              !currentRules().strictLore ? el('label',{class:'field'},['Luna · Alliance ground forces',el('select',{
                'data-action':'luna-garrison',value:allowedGarrison(input.garrison,currentRules()),
                onchange:(e:Event)=>{input.garrison=allowedGarrison((e.target as HTMLSelectElement).value,currentRules());syncCounts();}
              },[
                el('option',{value:'off'},'No ground forces'),
                el('option',{value:'guard',selected:allowedGarrison(input.garrison,currentRules())==='guard'},'Home Guard · 12 units'),
                currentRules().category!=='canon' ? el('option',{value:'apex',selected:input.garrison==='apex'},'APEX · 16 units') : null,
              ]),el('small',{class:'dim'},'Adds armour, bastions and artillery on side A. APEX also brings ME-field silos and HADES launchers. Fleet power excludes this garrison.')]) : null,
              el('label',{class:'field'},['Luna · surface formation',el('select',{ 'data-action':'luna-layout',
                onchange:(e:Event)=>{ input.lunaLayout=(e.target as HTMLSelectElement).value as Setup['lunaLayout']; syncCounts(); }
              },[
                el('option',{value:'corridor',selected:input.lunaLayout!=='compact'},'Earth corridor · day and night wings'),
                el('option',{value:'compact',selected:input.lunaLayout==='compact'},'Compact arc · daylight')
              ]),el('small',{class:'dim'},'Teraton batteries cover the entire map. The Moon still blocks low angles.')]),
              el('label',{class:'field'},['Surface payload',el('select',{ 'data-action':'luna-payload',
                onchange:(e:Event)=>{ input.lunarNuclear=(e.target as HTMLSelectElement).value==='nuclear'; }
              },[
                el('option',{value:'kinetic',selected:!input.lunarNuclear},'Teraton · kinetic'),
                el('option',{value:'nuclear',selected:!!input.lunarNuclear},'Nuclear · wider burst')
              ])])
            ] : []),
            approachControls(input),
            seedControls(),
            el('label', { class: 'field' }, ['Time limit (s)  ·  0 for none', el('input', { type: 'number', value: limit.seconds, min: 0, onchange: (e: Event) => {
              const seconds = Number((e.target as HTMLInputElement).value) || 0;
              limit.seconds = seconds > 0 ? Math.max(60, seconds) : 0;
              (e.target as HTMLInputElement).value = String(limit.seconds);
            } })]),
            commanderField('Your commander, until you give an order', 'A'),
            commanderField('Enemy commander', 'B'),
          ]),
          el('div', { class: 'panel red' }, [
            el('div', { class: 'panel-title' }, 'SIDE B REINFORCEMENTS'),
            el('div', { class: 'mono dim', 'data-power': 'reinforcements' }, `${hullCount(hulls(input.reinforcementCounts ?? {}, rf))} · ${power(points(input.reinforcementCounts ?? {}, rf))}${input.reinforcementTime ? '' : ' · not scheduled'}`),
            el('p', { class: 'dim', style: { fontSize: '10px' } }, 'This optional wave is shown separately from the main and allied fleet totals.'),
            el('label', { class: 'field' }, ['Arrival time (s, 0 = none)', el('input', { type: 'number', 'data-action': 'reinforcement-time', value: input.reinforcementTime ?? 0, min: 0, onchange: (e: Event) => {
              input.reinforcementTime = Math.max(0, Number((e.target as HTMLInputElement).value) || 0); syncCounts();
            } })]),
            el('label', { class: 'field' }, ['Reinforcement faction', el('select', { 'data-faction': 'reinforcements', onchange: (e: Event) => {
              input.reinforcementFaction = (e.target as HTMLSelectElement).value as CustomFaction;
              input.reinforcementCounts = {};
              render();
            } }, allowedFactions().map((fac) => el('option', { value: fac, selected: rf === fac }, FACTIONS[fac].name)))]),
            rosterEditor('reinforcements', rf, () => input.reinforcementCounts!, next => { input.reinforcementCounts = next; }),
          ]),
          el('div', { class: 'panel' }, [
            el('div', { class: 'panel-title' }, 'PRESETS'),
            el('div', { class: 'col' }, [
              ...([['unsc', 'covenant', 'UNSC vs Covenant (Halo crossover)'], ['imperium', 'chaos', 'Imperium vs Chaos (Warhammer 40,000 crossover)']] as const).map(([a, b, label]) => el('button', { class: 'btn small', 'data-action': `preset-${a}-${b}`, onclick: () => {
                input.rosterMode = 'multiverse'; input.rulesId = 'multiverse_crossover';
                input.sideA = newFleet(a); input.sideB = newFleet(b); input.extraA = []; input.extraB = [];
                input.reinforcementFaction = b; input.reinforcementCounts = {}; input.reinforcementTime = 0;
                setLocation('deep_space'); input.startingDistanceKm = 120;
                rosterNotice = ''; render();
              } }, label)),
              el('button', { class: 'btn small', onclick: () => {
                input = { ...structuredClone(DEFAULT_INPUT), seed: input.seed, ftlApproach: input.ftlApproach, normandyPlotArmour: input.normandyPlotArmour };
                rosterNotice = '';
                render();
              } }, 'Reference engagement (8 DN / 16 CA / 30 FF vs 4 capitals / 8 destroyers)'),
              el('button', { class: 'btn small', onclick: () => {
                input.sideA = newFleet('alliance');
                input.sideA.counts = { alliance_dreadnought: 2, alliance_carrier: 0, alliance_cruiser: 6, alliance_frigate: 12, alliance_frigate_thanix: 1 };
                input.extraA = [];
                input.sideB = newFleet('reaper');
                input.sideB.counts = { reaper_capital: 0, reaper_destroyer: 4, harbinger: 0 };
                input.extraB = [];
                render();
              } }, 'Destroyer hunt (small engagement)'),
              // Bigger or smaller battles in one click: every fleet on both sides, reinforcements included.
              ...([[0.5, 'Halve fleets'], [2, 'Double fleets'], [4, 'Fleets ×4']] as const).map(([factor, label]) => el('button', { class: 'btn small', 'data-action': `scale-fleets-${factor}`, onclick: () => {
                for (const fleet of [input.sideA, input.sideB, ...(input.extraA ?? []), ...(input.extraB ?? [])]) fleet.counts = scaleCounts(fleet.counts, factor);
                if (input.reinforcementCounts) input.reinforcementCounts = scaleCounts(input.reinforcementCounts, factor);
                render();
              } }, label)),
              el('button', { class: 'btn small', 'data-action': 'preset-sword', onclick: () => {
                input.sideA = { faction: 'alliance', name: 'Sword Fleet (Alliance)', formation: 'line_abreast', counts: { alliance_dreadnought: 6, alliance_carrier: 2, alliance_cruiser: 16, alliance_frigate: 24, alliance_frigate_thanix: 1 }, arrivalTime: 0 };
                input.extraA = [
                  { faction: 'turian', name: 'Sword Fleet (Hierarchy)', formation: 'line_abreast', counts: { turian_dreadnought: 5, turian_cruiser: 10, turian_frigate: 16 }, arrivalTime: 0 },
                  { faction: 'asari', name: 'Sword Fleet (Republics)', formation: 'defensive_screen', counts: { destiny_ascension: 1, asari_dreadnought: 2, asari_cruiser: 8 }, arrivalTime: 0 },
                  { faction: 'salarian', name: 'Salarian First Fleet', formation: 'line_abreast', counts: { salarian_dreadnought: 2, salarian_cruiser: 8, salarian_frigate: 12 }, arrivalTime: 0 },
                  { faction: 'quarian', name: 'Migrant Fleet detachment', formation: 'defensive_screen', counts: { quarian_heavy: 3, quarian_cruiser: 10 }, arrivalTime: 0 },
                  { faction: 'geth', name: 'Geth fleet', formation: 'strike_wedge', counts: { geth_dreadnought: 1, geth_cruiser: 8, geth_frigate: 12 }, arrivalTime: 0 },
                ];
                input.sideB = { faction: 'reaper', name: 'Reaper blockade', formation: 'strike_wedge', counts: { reaper_capital: 6, reaper_destroyer: 14, harbinger: 1 }, arrivalTime: 0 };
                input.extraB = [{ faction: 'cerberus', name: 'Cerberus strike group', formation: 'strike_wedge', counts: { cerberus_cruiser: 6, cerberus_frigate: 10 }, arrivalTime: 45 }];
                input.reinforcementFaction = 'reaper';
                input.reinforcementCounts = { reaper_capital: 3, reaper_destroyer: 8 };
                input.reinforcementTime = 90;
                setLocation('earth_orbit');
                render();
              } }, 'Sword Fleet at Earth (united fleets vs Harbinger + Cerberus)'),
              el('button', { class: 'btn small', onclick: () => {
                input.sideA = newFleet('alliance');
                input.sideA.counts = { alliance_dreadnought: 12, alliance_carrier: 2, alliance_cruiser: 24, alliance_frigate: 40, alliance_frigate_thanix: 1 };
                input.extraA = [];
                input.sideB = newFleet('reaper');
                input.sideB.counts = { reaper_capital: 5, reaper_destroyer: 10, harbinger: 1 };
                input.extraB = [];
                setLocation('earth_orbit');
                render();
              } }, 'Harbinger at Earth (large engagement)'),
            ]),
          ]),
        ]),
      ]),
    );
    body.querySelectorAll('.grid3 > *').forEach((node, i) => { node.scrollTop = positions[i] ?? 0; });
  };
  render();

  function launch(direct:boolean) {
    normaliseRoster();
    if (sideHulls('A') === 0 || sideHulls('B') === 0) return app.toast('BOTH SIDES NEED AT LEAST ONE UNIT');
    void saveSetup();
    app.selectTimeline(input.rulesId);
    const config = buildCustomBattle({ ...input, ftlTransit: true, ...(limit.seconds ? { maxDuration: limit.seconds } : {}) }, app.getTimeline(input.rulesId));
    (config.worldState ??= {}).timeLimit = limit.seconds ? 'on' : 'none';
    if (command.A) config.worldState.commanderA = command.A;
    if (command.B) config.worldState.commanderB = command.B;
    if (isLocation(input.location)) config.worldState = { ...config.worldState, orbitalLocation: input.location };
    app.startBattle(config);
    if (direct) app.battle?.studio.open();
  }

  return el('div', { class: 'screen' }, [
    el('div', { class: 'screen-header custom-heading' }, [
      el('h1', {}, 'CUSTOM BATTLE'), subheading,
      el('div', { class: 'encounter-buttons' }, [
        el('button', {
          class: 'btn small launch-nova', 'data-action': 'preset-nova',
          title: 'Load one UNSC fleet with a NOVA Bomb against three Reaper groups in deep space. Keeps your seed and replaces both sides.',
          onclick: () => loadDeployment(novaPreset(input.seed)),
        }, 'UNSC NOVA Bomb'),
        el('button', {
          class: 'btn small launch-flight', 'data-action': 'preset-normandy',
          title: 'Load four Alliance ships against the Black Fleet at Charon Relay. Keeps your seed and replaces both fleets.',
          onclick: () => loadDeployment(normandyFlight(input.seed)),
        }, 'Normandy flight'),
        el('button', {
          class: 'btn small launch-flight', 'data-action': 'preset-witness',
          title: `Load the carrier patrol over Earth and lock seed ${WITNESS_SEED}. Both fleets and the seed remain editable.`,
          onclick: () => loadDeployment(witnessFlight(WITNESS_SEED), true),
        }, 'Rift patrol'),
        el('button', {
          class: 'btn small launch-duel', 'data-action': 'preset-klendagon',
          title: 'Load a Prime APEX duel at 94 km. Keeps your seed and replaces both fleets.',
          onclick: () => loadDeployment(klendagonDuel(input.seed)),
        }, 'Klendagon vs Sovereign'),
      ]),
    ]),
    presets, assets.strip, assets.dialog,
    body,
    el('div', { class: 'screen-footer' }, [
      el('button', { class: 'btn', onclick: () => app.show('menu') }, '← Main menu'),
      el('div', { class: 'spacer' }),
      el('label', { class: 'engagement-range', title: rangeHelp }, [
        el('span', {}, ['Engagement range', el('small', {}, 'Main batteries · Both sides')]), rangeSelect,
      ]),
      el('button', { class: 'btn', 'data-action': 'save-custom', onclick: () => {
        normaliseRoster();
        void saveSetup();
        app.toast('CUSTOM BATTLE SAVED');
      } }, 'Save setup'),
      el('button', { class: 'btn', 'data-action':'direct-custom', title:'Start paused in Director studio', onclick:()=>launch(true) },'Direct'),
      el('button', { class: 'btn primary', 'data-action': 'launch-custom', onclick: () => launch(false) }, 'Launch →'),
    ]),
  ]);
}

export { getShipClass };
