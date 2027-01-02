import { modeName } from '../battleModes';
import { battleCamera } from './battleCamera';
import { novaDock } from './novaDock';
import { solDock } from './solDock';
import { squadState } from './groundOrders';
import { CONTACT, postKind, solTheatre } from '../sol';
import { groundUnit } from '@/simulation/homeGuard';
import { createCommandStrip } from './commandStrip';
import { getSite } from '@/system/sol';
import { CONVERGENCE } from '@/scenarios/convergence';
import { ConvergenceSignal } from '../convergenceSignal';
import type { App, BattleController } from '../app';
import { OVERLAY_DETAIL_LABELS, resolveOverlayDetail, type OverlayDetail, type ResolvedOverlayDetail } from '../fleetLabels';
import { createBattleGuide } from '../battleControls';
import { SPEEDS } from '../app';
import { el, fmtNum, fmtTime, setChildren } from '../dom';
import { applyTheme, panelTitle, themeFor } from '../factionTheme';
import { COLUMN_FLOOR, NOTICE_FLOOR, NOTICE_HALF_WIDTH, startBelow } from '../hudLayout';
import { FACTIONS } from '@/data/factions';
import { getShipClass } from '@/data/ships';
import type { BattleEvent, BattleResult, FormationSpacing, FormationType, OrderType, ShipState, TargetPriority } from '@/simulation/types';
import { FORMATION_LABELS } from '@/simulation/types';
import { createRadioPanel } from './radioPanel';
import { createFormationBoard } from './liveFormation';
import { FORMATION_GUIDE } from './formationPreview';
import { assessReapers } from '@/simulation/reaperIntel';
import { CAMERA_MODE_LABELS, type CameraMode } from '@/rendering/cameras';
import { CHASE_VIEWS } from '@/rendering/cockpit';
import { battleLocation, LOCATIONS } from '@/rendering/locations';
import './battle-console.css';
import type { ComparisonReport } from '@/scenarios/comparison';
import { engagementBand, shipEngagementRange } from '@/simulation/ai';
import { displayScale } from '@/simulation/constants';
import { flightsClear, LIFTS, landingPhase, grounded, cityGun, PIER } from '@/simulation/vancouver';
import { createApproachPanel } from './approachPanel';
import { isFixedDefence } from '@/simulation/defence';
import { distance } from '@/core/vec3';
import { ShipKillScoreboard } from '@/simulation/killScoreboard';
import { createLossPanel } from './lossPanel';

export interface Hud {
  root: HTMLElement;
  refresh(): void;
  tick(dt: number, events: BattleEvent[]): void;
  toast(text: string): void;
  showEnd(result: BattleResult): void;
  readonly groundOrders?: {readonly open:boolean;refresh():void};
  readonly menuOpen: boolean;
  readonly shortcutsOpen: boolean;
  toggleShortcuts(): void;
  togglePanels(): void;
  toggleMenu(): void;
  formationKey(e: KeyboardEvent): boolean;
  closeFormation(): void;
  setComparison(report?: ComparisonReport, side?: 'a' | 'b'): void;
}

/**
 * The fleet orders a player can give. Each does one thing that shows on the battlefield and leaves every hull free
 * to shoot at what comes within its guns. Measured on one battle (order given at 30 s, the next two minutes):
 * Attack, 95 % of hulls firing; Hold position, 65 %, the fleet staying where it is; Withdraw, 49 %, falling back
 * 39 km behind its line; Retreat, the fleet leaves. Advance appears separately when the fleet guards fixed
 * defences and can send its mobile ships ahead. Defend position was Hold, Flank no longer differed
 * from Attack once hulls fight what is in range, and Break through, Screen and Regroup took hulls out of the fight.
 */
const ORDERS: { id: OrderType; label: string }[] = [
  { id: 'attack', label: 'Attack' },
  { id: 'hold_formation', label: 'Hold position' },
  { id: 'withdraw', label: 'Withdraw' },
  { id: 'retreat', label: 'Retreat' },
];
const PRIORITIES: { id: TargetPriority; label: string }[] = [
  { id: 'default', label: 'Threat-based' },
  { id: 'reaper_capitals', label: 'Reaper capitals' },
  { id: 'reaper_destroyers', label: 'Reaper destroyers' },
  { id: 'capitals', label: 'Capital ships' },
  { id: 'escorts', label: 'Escorts' },
];

export function createHud(app: App, ctrl: BattleController): Hud {
  const sim = () => ctrl.sim;
  const rules = ctrl.config.rules;
  // The console of the fleet in command: its colours, panel shapes, banner and words (factionTheme.ts).
  const commandFleet = ctrl.playerFleetIds[0] ? ctrl.sim.fleets.get(ctrl.playerFleetIds[0]) : undefined;
  const theme = themeFor(commandFleet?.spec.faction);
  const title = (key: Parameters<typeof panelTitle>[1]): string => panelTitle(theme, key);
  let comparison: ComparisonReport | undefined;
  let comparisonSide: 'a' | 'b' | undefined;
  let menuOpen = false;
  let guide: ReturnType<typeof createBattleGuide> | undefined;
  let resumeAfterMenu = false;
  let endShown = false;
  const killLedger = new ShipKillScoreboard();
  let killVisible = true;
  let killRendered = -1;
  const own = ctrl.config.perspectiveSide;
  const reports = createLossPanel(own, sim);
  reports.panel.classList.toggle('loss-quiet', !!app.prefs.graphics.reducedFlash);
  const columns = ([own, own === 'A' ? 'B' : 'A'] as const).map(side => {
    const list = el('div', {class:'kill-type-list','data-kills':side}, 'No losses');
    const total = el('b', {}, '0');
    const heading = el('strong', {}, [side === own ? 'ALLIED' : 'HOSTILE', total]);
    return {side, list, total, column:el('div',{},[heading, list])};
  });
  const scoreTitle = el('div',{class:'panel-title'},title('losses'));
  const killBody = el('div',{class:'kill-score-columns'}, columns.map(c => c.column));
  const killTools = el('div',{class:'kill-score-tools'},reports.toggle);
  const killToggle = el('button',{class:'btn small','data-action':'toggle-kill-score','aria-expanded':'true',onclick:()=>{
    killVisible = !killVisible;
    killBody.hidden = killTools.hidden = !killVisible;
    killToggle.setAttribute('aria-expanded',String(killVisible));
    killToggle.textContent = killVisible ? 'Hide' : 'Show';
    if (killVisible) syncKillScores();
  }},'Hide');
  scoreTitle.append(killToggle);
  const killScorePanel = el('div',{class:'panel kill-scoreboard'},[scoreTitle,killBody,killTools]);
  const syncKillScores = () => {
    // Keep the cursor current during filming without rebuilding hidden rows.
    const updated = killLedger.sync(sim().events);
    if (!killVisible || !panelsVisible() || !radio.panel.hidden) return;
    if (!updated && killRendered === killLedger.totalDestroyed) return;
    killRendered = killLedger.totalDestroyed;
    for (const {side,list,total} of columns) {
      const count = killLedger.total(side);
      if (list.dataset.count === String(count)) continue;
      list.dataset.count = String(count);
      total.textContent = fmtNum(count);
      const rows = killLedger.rows(side);
      list.replaceChildren(...(rows.length ? rows.map(row =>
        el('div',{class:'kill-type-row'},[
          el('span',{title:row.faction+' / '+row.classId},row.className),
          el('b',{},fmtNum(row.destroyed))
        ])
      ): [el('span',{class:'dim'},'No losses')]));
    }
  };

  const clock = el('div', { class: 'hud-clock' });
  const speedRow = el('div', { class: 'row hud-speed' });
  const cameraRow = el('div', { class: 'camera-keys' });
  const cameraCue = el('span', { class: 'camera-cue' });
  const browse = el('div', { class: 'browse-cameras', role: 'group', 'aria-label': 'Switch ships without changing orders' }, [
    ...([-1, 1] as const).map(step => el('button', { class: 'btn', 'data-action': step < 0 ? 'prev-ship' : 'next-ship',
      title: (step < 0 ? 'Previous allied ship (J)' : 'Next allied ship (K)') + ' · Shift for hostiles',
      'aria-label': step < 0 ? 'Follow previous ship' : 'Follow next ship',
      onclick: (e: MouseEvent) => ctrl.browseShip(step, false, e.shiftKey),
    }, step < 0 ? '‹' : '›')),
    el('button', { class: 'btn', 'data-action': 'chase-fighter', title: 'Chase next fighter (N) · Shift for hostiles',
      onclick: (e: MouseEvent) => ctrl.browseShip(1, true, e.shiftKey) }, 'Fighter'),
  ]);
  const chaseFighter = browse.querySelector<HTMLButtonElement>('[data-action="chase-fighter"]')!;
  const watchBtn = el('button', { class: 'btn small', 'data-action': 'watch-battle', title: 'Watch battle or return to command (Y)', onclick: () => ctrl.toggleWatch() }, 'Watch battle');
  const gunCamBtn = el('button', { class: 'btn small', 'data-action': 'auto-gun-cam', title: 'While with one ship (follow, chase or cockpit), cut to its main gun for each shot and back. Main cannons only. Key G', onclick: () => ctrl.toggleAutoGunCam() }, 'Gun cam (G)');
  const theatreBtn = el('button', { class: 'btn small', 'data-action': 'theatre', title: 'Theatre (T) · Auto camera (2) · Tactical overlay (O)', onclick: () => ctrl.setTheatre(true) }, 'Theatre (T)');
  const overlayBtn = el('button', { class: 'btn small', 'data-action': 'toggle-overlay', title: 'Toggle tactical overlay (O)', onclick: () => ctrl.toggleOverlay() }, 'Overlay: on (O)');
  const shipList = el('div', { class: 'ship-list scroll' });
  const commandStrip = createCommandStrip({
    sim: () => ctrl.sim, side: ctrl.config.perspectiveSide, playerFleetIds: () => ctrl.playerFleetIds,
    locked: () => ctrl.isReplay || ctrl.sim.finished,
    select: (fleetId, additive) => { ctrl.selectBattleFleet(fleetId, additive); app.playUi('ui_click'); },
    assign: (fleetId, to) => { ctrl.assignFleet(fleetId, to); app.playUi('ui_click'); },
  });
  const enemyList = el('div', { class: 'ship-list scroll' });
  const shipActions = el('div', { class: 'row ship-actions' });
  const targetPanel = el('div', { class: 'target-panel' });
  const detailsBtn = el('button', { class: 'btn small', 'data-action': 'target-details', 'aria-expanded': 'false',
    onclick: () => {
      const expanded = targetPanel.classList.toggle('show-details');
      detailsBtn.setAttribute('aria-expanded', String(expanded));
      detailsBtn.textContent = expanded ? 'Less −' : 'Details +';
    } }, 'Details +');
  let actionsKey = '';
  const ordersPanel = el('div', { class: 'orders' });
  const approach = ctrl.config.ftlApproach && ctrl.config.ftlApproach !== 'off' ? createApproachPanel(ctrl) : undefined;
  const formationSel = el('select', { 'data-action': 'formation' });
  const spacingSel = el('select', { 'data-action': 'formation-spacing', title: 'Hull spacing, with collision clearance' },
    [el('option', { value: 'close' }, 'Close'), el('option', { value: 'standard' }, 'Standard'), el('option', { value: 'wide' }, 'Wide')]);
  const prioritySel = el('select');
  const radio = createRadioPanel(sim(), title('comms'), app.prefs.subtitles);
  const director = el('button', { class: 'btn small', 'data-action': 'director-studio', title: 'Director studio (I) · Record (Shift+I)',
    onclick: () => ctrl.studio.open() }, ['Director', el('span', {}, ' studio'), ' (I)']);
  const intelBox = el('div', { class: 'intel' });
  const intelLevel = el('span', { class: 'threat-level' });
  const toastHost = el('div');
  const friendlyCount = el('b');
  const enemyCount = el('b');
  const pace = el('span', { class: 'sim-pace', title: 'Measured battle seconds per real second. The speed buttons set the requested rate.' });
  let paceSample: { wall: number; battle: number; speed: number } | undefined;
  const statusLine = el('div', { class: 'force-strength' }, [
    el('span', {}, [friendlyCount, ' Allied']), el('span', {}, [enemyCount, ' Hostile']),
  ]);
  const fireScope = el('select', { 'data-action': 'fire-control-scope', 'aria-label': 'Spinal fire command scope' }, [
    el('option', { value: 'all' }, 'All commanded fleets'),
  ]);
  const batteryReadiness = el('div', { class: 'battery-readiness mono', 'data-action': 'fleet-battery-status', 'aria-live': 'polite' });
  const fireFleetId = () => fireScope.value === 'all' ? undefined : fireScope.value;
  const scopedFireFleets = () => ctrl.fireControlFleetIds.filter((id) => fireScope.value === 'all' || id === fireScope.value);
  const holdPrimaryBtn = el('button', { class: 'btn', 'data-action': 'hold-primary-fire', onclick: () => {
    const statuses = scopedFireFleets().map((id) => sim().fleetBatteryStatus(id)).filter((s) => s && s.total > 0);
    ctrl.setPrimaryFire(!statuses.length || !statuses.every((s) => s!.held), fireFleetId());
  } }, 'Hold spinal fire');
  const releasePrimaryBtn = el('button', { class: 'btn', 'data-action': 'release-primary-volley', onclick: () => ctrl.releasePrimaryVolley(fireFleetId()) }, 'Release volley');
  fireScope.addEventListener('change', () => ctrl.hud.refresh());

  const formations: Record<FormationType, string> = {
    defensive_screen: 'Screen', line_abreast: 'Line', strike_wedge: 'Wedge',
    capital_column: 'Column', fighter_screen: 'Fighters', dispersed: 'Scatter',
    pincer: 'Pincer', carrier_shell: 'Shell', echelon: 'Echelon', wall: 'Wall', globe: 'Globe', crescent: 'Crescent',
  };
  for (const f of Object.keys(FORMATION_LABELS) as FormationType[]) {
    formationSel.append(el('option', { value: f, title: FORMATION_LABELS[f] }, formations[f]));
  }
  for (const p of PRIORITIES) prioritySel.append(el('option', { value: p.id, title:p.label }, p.label));
  formationSel.addEventListener('change', () => ctrl.order({ formation: formationSel.value as FormationType }));
  spacingSel.addEventListener('change', () => ctrl.order({ spacing: spacingSel.value as FormationSpacing }));
  prioritySel.addEventListener('change', () => ctrl.order({ priority: prioritySel.value as TargetPriority }));

  const fightersBtn = el('button', { class: 'btn', onclick: () => {
    const f = playerFleet();
    ctrl.order({ fightersDeployed: !(f?.orders.fightersDeployed ?? true) });
  } }, 'Fighters');
  const focusBtn = el('button', { class: 'btn', onclick: () => {
    const f = playerFleet();
    ctrl.order({ focusFire: !(f?.orders.focusFire ?? true) });
  } }, 'Focus fire');
  const protectBtn = el('button', { class: 'btn', onclick: () => {
    const f = playerFleet();
    ctrl.order({ protectCapitals: !(f?.orders.protectCapitals ?? false) });
  } }, 'Protect capitals');
  const pdBtn = el('button', { class: 'btn', onclick: () => {
    const f = playerFleet();
    ctrl.order({ pointDefenceMissiles: !(f?.orders.pointDefenceMissiles ?? false) });
  } }, 'PD: missiles');

  for (const o of ORDERS) ordersPanel.append(el('button', { class: 'btn', 'data-order': o.id, onclick: () => ctrl.order({ order: o.id }) }, o.label));
  const advanceBtn = el('button', {
    class: 'btn', 'data-order': 'advance', hidden: true, style: { gridColumn: '1 / -1' },
    title: 'Send mobile ships ahead. Platforms and stations stay on the defence line.',
    onclick: () => ctrl.order({ order: 'advance' }),
  }, 'Advance past defences');
  ordersPanel.append(advanceBtn, fightersBtn, focusBtn, protectBtn, pdBtn);

  const playerFleet = () => {
    const id = ctrl.playerFleetIds[0];
    return id ? sim().fleets.get(id) : undefined;
  };

  // Opening the command panels in a fighter should not change the layout back on the map.
  const panelPrefs = new Map<string, boolean>();
  if(solTheatre(ctrl.config)) panelPrefs.set('map',false);
  let compact = false;
  const panelContext = () => ctrl.view.rig.mode === 'cockpit' ? 'seat' : compact ? 'compact' : 'map';
  const panelsVisible = () => ctrl.hudLevel === 'full' && ctrl.view.rig.mode !== 'gunnery'
    && (panelPrefs.get(panelContext()) ?? panelContext() === 'map');
  const togglePanels = () => {
    if (ctrl.view.rig.mode === 'gunnery') return;
    radio.dismiss();
    panelPrefs.set(panelContext(), !panelsVisible());
    while (ctrl.hudLevel !== 'full') ctrl.toggleHud();
    ctrl.hud.refresh();
  };
  const panelsBtn = el('button', { class: 'btn small hud-panels-toggle', 'data-action': 'toggle-panels',
    title: 'Show or hide command panels (P) · H cycles the entire display', onclick: togglePanels }, 'Panels');
  const shortcutsBtn = el('button', { class: 'btn small', 'data-action': 'shortcuts', 'aria-label': 'Battle controls and shortcuts',
    'aria-haspopup': 'dialog', title: 'Battle controls and shortcuts (?)', onclick: () => ctrl.toggleShortcuts() }, '?');
  const railTabs = el('div', { class: 'rail-tabs', role: 'group', 'aria-label': 'Command panels' });
  const showRail = (rail: 'ships' | 'orders') => {
    root.dataset.rail = rail;
    for (const btn of railTabs.querySelectorAll('button')) {
      const active = btn.dataset.rail === rail;
      btn.classList.toggle('active', active);
      btn.setAttribute('aria-pressed', String(active));
    }
  };
  for (const rail of ['ships', 'orders'] as const) {
    railTabs.append(el('button', { class: 'btn', 'data-rail': rail, onclick: () => showRail(rail) },
      rail === 'ships' ? 'Fleet lists' : 'Selection & orders'));
  }

  const city = ctrl.config.worldState?.surface_site === 'vancouver';
  const site = city ? {name:'Vancouver',system:'Earth',cluster:'Burrard Inlet'} : ctrl.system ? { name:getSite(ctrl.system.site).name, system:'Sol', cluster:'Local Cluster' } : LOCATIONS[battleLocation(ctrl.config)];
  const plotBtn = el('button', { class:'btn small', 'data-action':'sensors', onclick:()=>ctrl.sensors.active?ctrl.sensors.close():ctrl.sensors.open() }, 'Sensors (U)');
  const systemBtn = ctrl.system ? el('button',{class:'btn small primary','data-action':'system-map',onclick:()=>app.toggleSystemMap(true)},'Sol (Shift U)') : null;
  const cameraStrip = battleCamera(ctrl);
  let consoleExpanded = false;
  const stationToggle = () => { consoleExpanded = !consoleExpanded; refresh(); };
  const collapse = el('button',{class:'btn small', onclick:stationToggle,hidden:true},'Compact');
  const stationButton = (text:string, onclick:()=>void)=>el('button',{type:'button',onclick},text);
  const switchSeat = stationButton('',()=>ctrl.setCamera(ctrl.cameraMode === 'gunnery'?'cockpit':'gunnery'));
  const autoShot = stationButton('Auto gun',()=>ctrl.toggleAutoGunCam());
  const stationPause = stationButton('Pause',()=>ctrl.togglePause());
  const station = el('div',{class:'station-strip',role:'group','aria-label':'Station controls',hidden:true},[
    stationButton('Command',()=>ctrl.setCamera('tactical')), switchSeat, autoShot, stationPause,
    stationButton('Full controls',stationToggle)
  ]);
  const header = el('div', { class: 'hud-top' }, [
    cameraStrip.bar, station,
    el('div', { class: 'panel mission', title: `${ctrl.config.name} · Seed ${ctrl.config.seed}` }, [
      el('div', { class: 'panel-title' }, [el('span', {}, ctrl.config.name), el('span', { class: `badge ${rules.category}` }, modeName(rules))]),
      clock, statusLine,
    ]),
    el('div', { class: 'panel sim-rate' }, [el('div', { class: 'panel-title' }, [el('span', {}, title('simulation')), pace]), speedRow]),
    el('div', { class: 'panel camera-bank' }, [el('div', { class: 'panel-title' }, [title('camera'), cameraCue, browse]), cameraRow]),
    el('div', { class: 'panel orange hud-timeline', title: `${site.name} · ${site.system} · ${site.cluster}\n${rules.name}\n${rules.tagline}` }, [
      el('div', { class: 'panel-title' }, title('timeline')), el('div', {}, modeName(rules)),
      el('strong', {}, site.name), el('small', {}, `${site.system} · ${site.cluster}`),
    ]),
    el('div', { class: 'panel display-tools' }, [
      watchBtn, theatreBtn, director,
      el('button',{class:'btn small', 'data-action':'shuffle',
        title:'Shuffle cinematic shots (Shift + T) · T or Esc to leave', onclick:()=>ctrl.studio.shuffle()}, 'Shuffle'),
      overlayBtn, plotBtn, systemBtn, gunCamBtn, panelsBtn, radio.toggle,
      el('button', { class: 'btn small', title: 'Battle menu (Esc)', 'data-action': 'menu', onclick: () => toggleMenu() }, 'Menu'),
      shortcutsBtn, collapse,
    ]),
    railTabs,
  ]);

  const banner = el('div', { class: 'faction-banner', 'data-hud': 'faction-banner' }, [el('b', {}, theme.name), el('small', {}, theme.net)]);
  const left = el('div', { class: 'hud-left' }, [
    banner,
    el('div', { class: 'panel', style: { flex: '1', display: 'flex', flexDirection: 'column', minHeight: '0' } }, [el('div', { class: 'panel-title' }, [title('allied'), el('button', { class: 'btn small', onclick: () => ctrl.selectFleet() }, 'Select all')]), commandStrip.root, shipList]),
    el('div', { class: 'panel red', style: { flex: '1', display: 'flex', flexDirection: 'column', minHeight: '0' } }, [el('div', { class: 'panel-title' }, title('hostile')), enemyList]),
    killScorePanel,
  ]);

  const root = el('div', { class: 'hud' });
  const formationBoard = createFormationBoard(ctrl, root);
  const right = el('div', { class: 'hud-right' }, [
    approach?.panel,
    el('div', { class: 'panel target-card' }, [el('div', { class: 'panel-title' }, [title('target'), detailsBtn]), shipActions, targetPanel]),
    el('div', { class: 'panel orange' }, [
      el('div', { class: 'panel-title' }, [title('orders'), formationBoard.openButton]),
      el('div', { class: 'row', style: { marginBottom: '8px', gap: '5px' } }, [
        el('label', { class: 'field', style: { flex: '1' } }, ['Formation', formationSel]),
        el('label', { class: 'field', style: { flex: '1.25' } }, ['Priority', prioritySel]),
      ]),
      el('label', { class: 'row field', style: { display: 'grid', gridTemplateColumns: '1fr 1.25fr', gap: '5px', alignItems: 'center', marginBottom: '8px' } },
        ['Spacing', spacingSel]),
      ordersPanel,
      el('div', { class: 'spinal-fire-controls' }, [
        el('label', { class: 'field' }, [rules.special.hadesRounds ? 'HADES battery scope' : 'Spinal fire scope', fireScope]),
        el('div', { class: 'orders', style: { marginTop: '6px' } }, [holdPrimaryBtn, releasePrimaryBtn]),
        batteryReadiness,
        el('details', { class: 'fire-notes' }, [
          el('summary', {}, rules.special.hadesRounds ? 'Battery & HADES notes' : 'Battery notes'),
          rules.special.hadesRounds ? el('p', { 'data-action': 'hades-payload-note' }, 'HADES penetrators carry internal nuclear warheads that detonate after penetration.') : null,
          el('p', {}, 'This setting affects spinal fire only. Secondary weapons and point defence remain active. Use Formations (M) for a single fleet.'),
        ]),
      ]),
    ]),
    el('details', { class: 'panel red intel-panel' }, [
      el('summary', { class: 'panel-title' }, [title('intel'), intelLevel]),
      intelBox,
    ]),
  ]);

  const glassButton = (text: string, onclick: () => void) => el('button', { class:'btn small', onclick }, text);
  const glassIFF = glassButton('IFF · O', () => ctrl.toggleOverlay());
  const glassPause = glassButton('Pause', () => ctrl.togglePause());
  const flightBar = el('div', { class: 'flight-bar', 'data-hud':'flight', role:'group', 'aria-label':'Fighter view' }, [
    glassButton('Command · 1', () => ctrl.setCamera('tactical')),
    glassButton('Next · 9', () => ctrl.setCamera('cockpit')),
    glassIFF, glassPause, glassButton('Theatre · T', () => ctrl.setTheatre(true)),
  ]);
  root.append(header, flightBar, left, right, radio.caption, radio.panel, reports.panel, toastHost, formationBoard.board);
  const nova = novaDock(ctrl);
  if (nova) root.append(nova.ring, nova.panel);
  showRail('orders');
  applyTheme(root, theme);
  const signal = ctrl.config.scenarioId === CONVERGENCE ? new ConvergenceSignal(ctrl.config, app.prefs.subtitles) : undefined;
  if (signal) root.append(signal.root);
  const defence=ctrl.config.scenarioId==='apex-second-earth'?el('div',{class:'aw-sol',hidden:true}):null;
  if(defence)root.append(defence);
  const liftCount = el('strong');
  const liftStatus = el('span');
  const posts = city ? sim().ships.filter(cityGun) : [];
  const towers = posts.map(post => el('i',{title:post.name}));
  const grid = posts.length ? el('div',{class:'van-grid'},[
    el('strong',{},'Defence'), el('div',{},towers)
  ]) : null;
  const views = (['harbour','street','district','battery','air'] as const).filter(view =>
    city && (view!=='battery' || posts.length>0) && (view!=='district' || sim().ships.some(grounded)));
  const harbour = city ? el('div',{class:'van-strip'},[
    el('div',{class:'van-count'},[liftCount,liftStatus]),
    grid,
    ...views.map(view=>el('button',{
      title:view==='battery'?'Cycle defence towers':view==='district'?'Track a walker through downtown':view==='air'?'Aerial overview':view==='street'?'Waterfront promenade':'Harbour overview',
      class:'btn small', 'data-city-view':view,
      onclick:()=>{ctrl.setCamera('tactical');ctrl.view.cityView(view);}
    },view)),
  ]) : null;
  if(harbour)root.append(harbour);
  const dock=solDock(ctrl);
  if (dock) root.append(dock.panel);

  let toastEl: HTMLElement | undefined;
  // The side columns and the centre notice start below whatever part of the top bar is above them (see hudLayout).
  const layout = () => {
    const host = root.getBoundingClientRect();
    if (host.width <= 0) return;
    const wasCompact = compact;
    compact = root.clientWidth < 960;
    if (compact !== wasCompact) refresh();
    // Rectangles are in screen pixels. The CSS offsets are in the player's scaled interface.
    const scale = root.clientWidth / host.width;
    const within = (r: DOMRect) => ({ left: (r.left - host.left) * scale, right: (r.right - host.left) * scale,
      top: (r.top - host.top) * scale, bottom: (r.bottom - host.top) * scale });
    const panels = [...header.children].filter((c) => !c.classList.contains('spacer')).map((c) => within(c.getBoundingClientRect()));
    const l = within(left.getBoundingClientRect()), r = within(right.getBoundingClientRect());
    // Folded panels have zero width. Reserve the full bar then, so reopening them
    // on a narrow viewport never covers the second row of camera controls.
    root.style.setProperty('--hud-left-top', `${startBelow(panels, l.left, l.right || root.clientWidth, COLUMN_FLOOR)}px`);
    root.style.setProperty('--hud-right-top', `${startBelow(panels, r.left, r.right || root.clientWidth, COLUMN_FLOOR)}px`);
    // The notice is centred; one showing now is measured, so a long order text clears what a short one would not.
    const centre = root.clientWidth / 2, half = Math.max(NOTICE_HALF_WIDTH, (toastEl?.offsetWidth ?? 0) / 2);
    root.style.setProperty('--hud-notice-top', `${startBelow(panels, centre - half, centre + half, NOTICE_FLOOR)}px`);
  };
  if (typeof ResizeObserver !== 'undefined') {
    const watch = new ResizeObserver(layout);
    watch.observe(root);
    for (const child of header.children) watch.observe(child);
  }

  // --------------------------------------------------------- menu overlay
  const menuOverlay = el('div', { class: 'screen transparent hud-menu', style: { display: 'none', background: 'rgba(6,9,15,0.75)', alignItems: 'center', justifyContent: 'center', cursor: 'default' } });
  root.append(menuOverlay);
  const buildMenu = () => {
    menuOverlay.replaceChildren(
      el('div', { class: 'panel', style: { width: '420px' } }, [
        el('div', { class: 'panel-title' }, 'PAUSED'),
        el('div', { class: 'col' }, [
          el('button', { class: 'btn primary', onclick: () => toggleMenu() }, 'Resume'),
          el('button', { class: 'btn', 'aria-haspopup': 'dialog', onclick: () => ctrl.toggleShortcuts() }, 'Controls & shortcuts (?)'),
          el('button', { class: 'btn', onclick: () => {
            app.startBattle(ctrl.config, { replay: true, comparison, comparisonSide });
          } }, 'Restart (same seed)'),
          el('button', { class: 'btn', onclick: () => {
            ctrl.toggleHud();
            toggleMenu();
          } }, ctrl.hudLevel === 'full' ? 'HUD: minimal (H)' : ctrl.hudLevel === 'minimal' ? 'HUD: none for recording (H)' : 'HUD: full (H)'),
          el('button', { class: 'btn', 'data-action': 'menu-toggle-overlay', onclick: () => {
            ctrl.toggleOverlay();
            buildMenu();
          } }, `Tactical overlay: ${ctrl.overlay.visible ? 'ON' : 'OFF'} (O)`),
          el('button', { class: 'btn', 'data-action': 'keep-overlay-hidden-hud', 'aria-pressed': String(app.prefs.overlayIndependent), onclick: () => {
            ctrl.setOverlayIndependent(!app.prefs.overlayIndependent);
            buildMenu();
          } }, `Keep overlay with hidden HUD: ${app.prefs.overlayIndependent ? 'ON' : 'OFF'}`),
          el('label', { class: 'field' }, ['Tactical label detail', el('select', { 'data-action': 'overlay-detail-menu', onchange: (e: Event) => {
            ctrl.setOverlayDetail((e.target as HTMLSelectElement).value as OverlayDetail);
          } }, (Object.keys(OVERLAY_DETAIL_LABELS) as OverlayDetail[]).map(detail => el('option', { value: detail, selected: app.prefs.overlayDetail === detail }, OVERLAY_DETAIL_LABELS[detail])))]),
          el('button', { class: 'btn', onclick: () => {
            app.prefs.audio.muted = !app.prefs.audio.muted;
            void app.savePrefs();
            buildMenu();
          } }, `Audio: ${app.prefs.audio.muted ? 'MUTED' : 'ON'}`),
          el('button', { class: 'btn', onclick: () => {
            if (sim().finished) app.finishBattle(comparison, comparisonSide);
            else app.show('menu');
          } }, sim().finished ? 'View results' : 'Abandon battle'),
          ctrl.config.scenarioId.startsWith('apex-') ? el('button',{class:'btn',onclick:()=>app.show('apex_war',ctrl.config.scenarioId.slice(5))},'War record') : null,
          el('button', { class: 'btn danger', onclick: () => app.show('menu') }, 'Main menu'),
        ]),
      ]),
    );
  };
  function toggleShortcuts(): void {
    if (!guide) {
      guide = createBattleGuide(ctrl);
      root.append(guide.dialog);
    }
    guide.toggle();
  }

  function toggleMenu(): void {
    formationBoard.close();
    radio.dismiss();
    menuOpen = !menuOpen;
    if (menuOpen) {
      resumeAfterMenu = !ctrl.paused;
      buildMenu();
      menuOverlay.style.display = 'flex';
      if (resumeAfterMenu) ctrl.togglePause();
    } else {
      menuOverlay.style.display = 'none';
      if (resumeAfterMenu && ctrl.paused && !sim().finished) ctrl.togglePause();
      resumeAfterMenu = false;
    }
  }

  // ------------------------------------------------------------ renderers
  const crew = (s: ShipState) => s.isNormandy ? 'normandy' : s.classId === 'normandy_sr2' ? 'standard' : undefined;
  const travelHelp = 'Sublight travel draws power from barriers. Normal recharge resumes when travel ends.';
  interface RowRefs { row: HTMLElement; name: HTMLElement; barrier: HTMLElement; hull: HTMLElement; travelling: boolean }
  const rowCache = new Map<string, RowRefs>();
  const shipRow = (s: ShipState): RowRefs => {
    let r = rowCache.get(s.id);
    if (!r) {
      const name = el('div', { class: 'name', title: s.name }, s.name);
      const barrier = el('i');
      const hull = el('i');
      const kind=postKind(s);
      const title = kind ? CONTACT[kind].name : s.isNormandy ? 'SSV Normandy SR-2 · Shepard and Joker'
        : s.classId === 'normandy_sr2' ? 'SR-2 frigate · Regular crew' : getShipClass(s.classId).name;
      const row = el('div', { class: 'ship-row', 'data-ship': s.id, 'data-role': s.role, 'data-crew': crew(s), title, onclick: (e: MouseEvent) => {
        ctrl.select(s.id, e.shiftKey);
        app.playUi('ui_click');
      }, ondblclick: () => ctrl.focusOn(s.id), oncontextmenu: (e: MouseEvent) => {
        e.preventDefault();
        if (s.side !== ctrl.config.perspectiveSide) ctrl.attackWithSelection(s.id);
      } }, [name, el('div', { class: 'bars' }, [el('div', { class: 'bar barrier' }, [barrier]), el('div', { class: 'bar hull' }, [hull])])]);
      r = { row, name, barrier, hull, travelling: false };
      rowCache.set(s.id, r);
    }
    r.row.classList.toggle('selected', ctrl.view.selectedIds.has(s.id));
    r.row.classList.toggle('dead', !s.alive);
    const travelling = !!s.travel && s.alive && !s.escaped;
    if (r.travelling !== travelling) {
      r.travelling = travelling;
      r.row.toggleAttribute('data-travel', travelling);
      r.name.title = travelling ? `${s.name} · ${travelHelp}` : s.name;
    }
    const caption = `${travelling ? '» ' : ''}${s.name}${s.withdrawing ? ' ↩' : ''}${s.overheated ? ' ♨' : ''}`;
    if (r.name.textContent !== caption) r.name.textContent = caption;
    r.barrier.style.width = `${(100 * s.barriers) / Math.max(1, s.maxBarriers)}%`;
    r.hull.style.width = `${(100 * s.hull) / s.maxHull}%`;
    return r;
  };

  const fighterLine = el('div', { class: 'dim mono', style: { padding: '4px 6px', fontSize: '10px' } });
  const syncNodes = (container: HTMLElement, rows: Node[], extra?: HTMLElement) => {
    const wanted: Node[] = extra ? [...rows, extra] : rows;
    // Only touch the DOM when the order/membership changed.
    let same = container.childNodes.length === wanted.length;
    if (same) for (let i = 0; i < wanted.length; i++) if (container.childNodes[i] !== wanted[i]) { same = false; break; }
    if (!same) container.replaceChildren(...wanted);
  };

  const pageSize = 100;
  const fleetPager = (fleetId: string) => {
    let page = 0, lastCount = -1;
    const jump = (index: number) => { page = index; ctrl.hud.refresh(); };
    const previous = el('button', { class: 'btn small', 'aria-label': 'Previous units', 'data-action': 'fleet-page-prev', onclick: () => jump(page - 1) }, '‹');
    const ranges = el('select', { 'aria-label': 'Unit range', 'data-action': 'fleet-page', onchange: () => jump(ranges.selectedIndex) });
    const next = el('button', { class: 'btn small', 'aria-label': 'Next units', 'data-action': 'fleet-page-next', onclick: () => jump(page + 1) }, '›');
    const node = el('div', { class: 'fleet-pages', 'data-fleet': fleetId }, [previous, ranges, next]);
    const windowRows = (ships: ShipState[]) => {
      const count = ships.length;
      if (count <= pageSize) { page = 0; return ships; }
      const pages = Math.ceil(count / pageSize);
      page = Math.max(0, Math.min(page, pages - 1));
      if (lastCount !== count) {
        // Losses only change the last range, preserve the dropdown while it is in use.
        while (ranges.length > pages) ranges.remove(ranges.length - 1);
        for (let i = Math.max(0, ranges.length - 1); i < pages; i++) {
          if (!ranges.options[i]) ranges.add(el('option'));
          ranges.options[i].text = `${fmtNum(i * pageSize + 1)}–${fmtNum(Math.min((i + 1) * pageSize, count))}`;
        }
        lastCount = count;
      }
      previous.disabled = page === 0;
      next.disabled = page === pages - 1;
      ranges.selectedIndex = page;
      return ships.slice(page * pageSize, (page + 1) * pageSize);
    };
    return { node, windowRows };
  };
  interface FleetRowRefs { watch: HTMLButtonElement; pager: ReturnType<typeof fleetPager>; container: HTMLElement; row: HTMLElement; name: HTMLElement; count: HTMLElement; barrier: HTMLElement; hull: HTMLElement; expand: HTMLButtonElement }
  const fleetRowCache = new Map<string, FleetRowRefs>();
  const expandedFleets = new Set<string>();
  let listDetail: ResolvedOverlayDetail = 'ships';
  let currentFleetMembers = new Map<string, ShipState[]>();
  const fleetRows = (fleetId: string, members: ShipState[]): Node[] => {
    const fleet = sim().fleets.get(fleetId)!;
    let refs = fleetRowCache.get(fleetId);
    if (!refs) {
      const name = el('div', { class: 'name' });
      const count = el('div', { class: 'dim mono', style: { fontSize: '10px' } });
      const barrier = el('i'), hull = el('i');
      const select = (additive: boolean) => { ctrl.selectBattleFleet(fleetId, additive); app.playUi('ui_click'); };
      const row = el('div', { class: 'fleet-row', role: 'button', tabindex: 0, 'data-fleet-select': fleetId,
        onclick: (e: MouseEvent) => select(e.shiftKey),
        onkeydown: (e: KeyboardEvent) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); e.stopPropagation(); if (!e.repeat) select(e.shiftKey); } },
        oncontextmenu: (e: MouseEvent) => {
          e.preventDefault();
          if (fleet.spec.side === ctrl.config.perspectiveSide) return;
          const targets = (currentFleetMembers.get(fleetId) ?? []).filter(s => s.alive && !s.escaped && s.role !== 'fighter');
          const lead = targets.reduce<ShipState | undefined>((best, s) => !best || s.pointValue > best.pointValue ? s : best, undefined);
          if (lead) ctrl.attackWithSelection(lead.id);
        },
      }, [el('div', {}, [name, count]), el('div', { class: 'bars' }, [el('div', { class: 'bar barrier' }, barrier), el('div', { class: 'bar hull' }, hull)])]);
      const expand = el('button', { class: 'btn small', 'data-action': 'expand-fleet', 'data-fleet': fleetId, style: { margin: '2px 6px 6px' }, onclick: () => {
        if (expandedFleets.has(fleetId)) expandedFleets.delete(fleetId); else expandedFleets.add(fleetId);
        ctrl.hud.refresh();
      } }, 'Show units');
      const watch = el('button', { class: 'btn small', 'data-action': 'watch-flagship', 'data-fleet': fleetId,
        title: 'Follow the lead unit without changing your selection. Press 1 to return to the map.',
        onclick: () => ctrl.watchFlagship(fleetId) }, 'Flagship');
      const container = el('div', { class: 'fleet-summary', 'data-fleet-summary': fleetId }, [row, expand, watch]);
      refs = { watch, container, row, name, count, barrier, hull, expand, pager: fleetPager(fleetId) }; fleetRowCache.set(fleetId, refs);
    }
    const capitalMembers = members.filter(s => s.role !== 'fighter');
    const selected = capitalMembers.length > 0 && capitalMembers.every(s => ctrl.view.selectedIds.has(s.id));
    refs.row.classList.toggle('selected', selected); refs.row.setAttribute('aria-pressed', String(selected));
    refs.name.textContent = fleet.spec.name || FACTIONS[fleet.spec.faction].shortName;
    refs.name.title = refs.name.textContent;
    const viewing = ctrl.view.rig.mode === 'follow' && ctrl.view.rig.flagshipId === ctrl.view.followId && ctrl.view.followId &&
      ctrl.view.followId === members.reduce((best, ship) => ship.pointValue > best.pointValue ? ship : best).id;
    const postsOnly=members.every(s=>isFixedDefence(s.classId));
    refs.watch.textContent = viewing ? 'Back to map' : postsOnly ? 'View unit' : 'Flagship';
    refs.watch.classList.toggle('active', !!viewing);
    refs.count.textContent = members.length + (members.length===1 ? ' unit' : ' units');
    refs.row.title = fleet.spec.side === ctrl.config.perspectiveSide ? 'Select this deployed fleet. Shift adds or removes the group.' : 'Select this fleet. Right-click to attack its lead unit.';
    let barriers = 0, maxBarriers = 0, hull = 0, maxHull = 0;
    for (const ship of members) { barriers += ship.barriers; maxBarriers += ship.maxBarriers; hull += ship.hull; maxHull += ship.maxHull; }
    refs.barrier.style.width = `${100 * Math.max(0, barriers) / Math.max(1, maxBarriers)}%`;
    refs.hull.style.width = `${100 * Math.max(0, hull) / Math.max(1, maxHull)}%`;
    const expanded = expandedFleets.has(fleetId);
    refs.expand.textContent = expanded ? 'Hide units' : 'Show units'; refs.expand.setAttribute('aria-expanded', String(expanded));
    const rows: Node[] = [refs.container];
    if (expanded) {
      if (capitalMembers.length > pageSize) rows.push(refs.pager.node);
      for (const ship of refs.pager.windowRows(capitalMembers.sort((a, b) => b.pointValue - a.pointValue))) {
        rows.push(shipRow(ship).row);
      }
    }
    return rows;
  };

  const renderLists = () => {
    const s = sim();
    currentFleetMembers = new Map();
    let liveCount = 0;
    for (const ship of s.ships) if (ship.alive && !ship.escaped) {
      liveCount++;
      const members = currentFleetMembers.get(ship.fleetId) ?? []; members.push(ship); currentFleetMembers.set(ship.fleetId, members);
    }
    listDetail = resolveOverlayDetail(app.prefs.overlayDetail, listDetail, liveCount);
    commandStrip.refresh(new Set(currentFleetMembers.keys()));
    if (listDetail === 'fleets') {
      const mine: Node[] = [], theirs: Node[] = [];
      for (const [id, members] of currentFleetMembers) {
        const fleet = s.fleets.get(id);
        if (fleet) (fleet.spec.side === ctrl.config.perspectiveSide ? mine : theirs).push(...fleetRows(id, members));
      }
      syncNodes(shipList, mine); syncNodes(enemyList, theirs);
      return;
    }
    const mine = s.ships.filter((x) => x.side === ctrl.config.perspectiveSide && x.role !== 'fighter' && !x.escaped).sort((a, b) => b.pointValue - a.pointValue).slice(0, 80);
    const theirs = s.ships.filter((x) => x.side !== ctrl.config.perspectiveSide && x.role !== 'fighter' && !x.escaped).sort((a, b) => b.pointValue - a.pointValue).slice(0, 80);
    const fighters = s.ships.filter((x) => x.side === ctrl.config.perspectiveSide && x.role === 'fighter' && x.alive && !x.escaped).length;
    fighterLine.textContent = `${fmtNum(fighters)} ${fighters === 1 ? 'fighter' : 'fighters'} deployed`;
    syncNodes(shipList, mine.map(ship => shipRow(ship).row), fighters > 0 ? fighterLine : undefined);
    syncNodes(enemyList, theirs.map(ship => shipRow(ship).row));
  };

  const renderTarget = (allies: number, enemies: number) => {
    const ids = [...ctrl.view.selectedIds];
    shipActions.hidden = detailsBtn.hidden = ids.length !== 1;
    targetPanel.parentElement!.classList.toggle('no-selection', ids.length === 0);
    if (ids.length === 0) return;
    if (ids.length > 1) {
      const ships = ids.map((id) => sim().getShip(id)).filter((x): x is ShipState => !!x && x.alive);
      targetPanel.replaceChildren(
        el('div', {}, [el('b', {}, `${ships.length} units selected`)]),
        el('div', { class: 'dim', style: { fontSize: '12px' } }, 'Right-click a hostile to order the selection to attack it.'),
      );
      return;
    }
    const s = sim().getShip(ids[0]);
    if (!s) return;
    // Keep buttons focused and clickable across the 4 Hz telemetry refresh.
    const key = JSON.stringify([s.id, ctrl.helm?.shipId, ctrl.shipOrders.has(s.id), ctrl.railLineArmed]);
    if (key !== actionsKey) {
      actionsKey = key;
      shipActions.replaceChildren(...[
        el('button', { class: 'btn small', onclick: () => {
          if(postKind(s)) return ctrl.watchPost(s.id);
          ctrl.view.followId = s.id;
          ctrl.setCamera('follow');
        } }, 'Follow'),
        s.side !== ctrl.config.perspectiveSide ? el('button', { class: 'btn small primary', onclick: () => ctrl.order({ order: 'attack_target', targetId: s.id }) }, 'Fleet: attack this') : null,
        // The player's own orders to this ship: the helm, hold, back to its fleet, and (a long rail) its line.
        s.side === ctrl.config.perspectiveSide && !isFixedDefence(s.classId) ? el('button', { class: `btn small${ctrl.helm?.shipId === s.id ? ' primary' : ''}`, 'data-action': 'take-helm', title: 'Take this ship’s helm (C): W/S throttle, A/D turn, R/F climb, X all stop',
          onclick: () => { if (ctrl.helm?.shipId !== s.id) { ctrl.select(s.id); } ctrl.toggleHelm(); } }, ctrl.helm?.shipId === s.id ? 'Give back helm' : 'Take helm') : null,
        s.side === ctrl.config.perspectiveSide && !isFixedDefence(s.classId) ? el('button', { class: 'btn small', 'data-action': 'hold-ship', title: 'Hold this position (X)', onclick: () => ctrl.holdSelection() }, 'Hold') : null,
        s.side === ctrl.config.perspectiveSide && ctrl.shipOrders.has(s.id) ? el('button', { class: 'btn small', 'data-action': 'rejoin-ship', title: 'Back to its place in its fleet (V)', onclick: () => ctrl.rejoinSelection() }, 'Rejoin') : null,
        s.side === ctrl.config.perspectiveSide && s.weapons.some((w) => !!w.def.pierce) ? el('button', { class: `btn small${ctrl.railLineArmed ? ' primary' : ''}`, 'data-action': 'rail-line', title: 'Fire the long rail down a line (L): then click a point',
          onclick: () => ctrl.armRailLine() }, 'Rail line') : null,
        s.faction === 'reaper' ? el('button', { class: 'btn small', onclick: () => {
          ctrl.view.followId = s.id;
          ctrl.setCamera('reaper');
        } }, 'Reaper view') : null,
      ].filter((button): button is HTMLButtonElement => button !== null));
    }
    const cls = getShipClass(s.classId);
    const fixed=isFixedDefence(s.classId);
    const primary = fixed ? s.weapons[0] : s.weapons.find(w => w.def.antiCapital && !w.def.antiSmall && Math.cos(w.facing) > 0.999);
    const broadsides = s.weapons.filter(w => w.def.kind === 'mass_accelerator' && Math.abs(Math.sin(w.facing)) > 0.9).length;
    const cadence = primary ? `${primary.def.cooldown.toFixed(1)}s reload${primary.def.beamDuration ? ` + ${primary.def.beamDuration.toFixed(1)}s burst` : ''} / mount` : 'Independent weapon mounts';
    const battery = sim().primaryBatteryStatus(s.id);
    const targetId = battery?.targetId ?? s.targetId;
    const target = targetId ? sim().getShip(targetId) : undefined;
    const band = engagementBand(s);
    const reasons: Record<string, string> = {
      ready: 'Ready', held: 'Fire held', cooling: 'Reloading', coordinating: 'Coordinating salvo',
      out_of_range: 'Out of range', aligning: 'Aligning spinal gun', overheated: 'Overheated',
      out_of_ammo: 'Out of ammunition', no_target: 'No target', retreating: 'Retreating',
      destroyed: 'Destroyed', escaped: 'Escaped',
    };
    let batteryText = battery && battery.total > 0 ? reasons[battery.reason] ?? battery.reason.replaceAll('_', ' ') : 'No spinal battery';
    if(fixed && primary && !battery?.total) {
      batteryText=primary.ammo===0?'Depleted':primary.cooldown>0?'Recharging · '+primary.cooldown.toFixed(1)+'s':'Ready';
    }
    if (battery?.reason === 'cooling') batteryText += ` ${battery.cooldownRemaining.toFixed(1)}s`;
    if (battery && battery.total > 0) batteryText += ` · ${battery.ready}/${battery.total} ready`;
    if (battery && battery.volleyRemaining > 0) batteryText += ` · RELEASE ${battery.volleyRemaining.toFixed(1)}s`;
    const fleet = sim().fleets.get(s.fleetId);
    const movement = !s.alive ? 'Destroyed' : s.escaped ? 'Escaped'
      : s.travel ? (s.maxBarriers > 0 ? 'TRAVEL · Barrier drain' : 'TRAVEL · Sublight')
      : s.rearming ? 'Rearming' : s.withdrawing ? 'Recovering'
      : landingPhase(s) ?? (grounded(s) ? 'Advancing on foot' : groundUnit(s)==='infantry' ? squadState(s) : groundUnit(s)==='rover' ? ctrl.config.groundPlan?'Deployed':'Surface patrol' : isFixedDefence(s.classId) ? 'Fixed defence'
      : fleet?.guarding && !s.command ? 'Guarding defence line'
      : fleet?.orders.order === 'retreat' ? 'Retreating' : fleet?.orders.order === 'withdraw' ? 'Withdrawing'
      : fleet?.orders.order === 'escort' || s.escortId ? 'Escorting'
      : fleet?.orders.order === 'hold_formation' || fleet?.orders.order === 'defend_position' ? 'Holding'
      : !target?.alive || target.escaped ? 'Seeking target'
      : s.engagementMode === 'approach' ? 'Closing' : s.engagementMode === 'reposition' ? 'Repositioning' : 'On station');
    const nominalKm = (value: number) => (value / displayScale(s)).toFixed(1);
    const targetDistance = battery?.distance ?? (target?.alive && !target.escaped ? distance(s.pos, target.pos) : undefined);
    const rangeText = `${targetDistance === undefined ? '—' : nominalKm(targetDistance)} / ${nominalKm(battery?.range ?? shipEngagementRange(s))} km · band ${nominalKm(band.min)}–${nominalKm(band.max)} km`;
    const stat = (k: string, v: string) => el('div', { class: 'stat' }, [el('b', {}, k), el('span', { class: 'mono' }, v)]);
    const gauge = (label: string, value: number, max: number, text = `${fmtNum(value)} / ${fmtNum(max)}`) => {
      const row = stat(label, text);
      row.dataset.gauge = label;
      row.style.setProperty('--fill', `${Math.min(100, Math.max(0, 100 * value / Math.max(max, 1)))}%`);
      return row;
    };
    const feedbackStat = (k: string, v: string, action: string) => {
      const row = stat(k, v);
      row.dataset.action = action;
      return row;
    };
    const status = feedbackStat('Status', movement, 'ship-motion-state');
    if (s.travel && s.alive && !s.escaped) status.title = travelHelp;
    // Reuse the deployed totals from the top bar. A support SR-2 can
    // provide cover but never inherits the crew or the evasion ability.
    const covered = (s.side === ctrl.config.perspectiveSide ? allies : enemies) > 1;
    const cover = !s.alive || s.escaped ? '' : ctrl.config.normandyPlotArmour === false ? ' · Plot armour off' : covered ? ' · Escort cover' : ' · No cover';
    const kind=postKind(s);
    const identity = kind ? CONTACT[kind].name+' · '+(groundUnit(s)==='rover'?'Surface vehicle':groundUnit(s)==='infantry'?'Ground squad':'Surface defence') : s.isNormandy ? 'Shepard & Joker' + cover
      : s.classId === 'normandy_sr2' ? 'SR-2 frigate · Regular crew' : `${cls.name} · ${FACTIONS[s.faction].name}`;
    targetPanel.replaceChildren(
      el('strong', { class: 'target-name', style: { color: FACTIONS[s.faction].colour } }, s.name),
      el('div', { class: 'target-class dim', 'data-crew': crew(s),
        title: s.isNormandy && ctrl.config.normandyPlotArmour !== false ? 'Joker can evade fatal hits while another friendly vessel remains in battle.' : undefined }, identity),
      el('div', { class: 'condition-grid' }, [
        gauge(isFixedDefence(s.classId)?'Integrity':'Hull', s.hull, s.maxHull),
        gauge('Barriers', s.barriers, s.maxBarriers),
        gauge('Armour', s.armour, s.maxArmour),
        gauge('Heat', s.heat, s.heatCapacity, s.heatCapacity > 0 ? `${fmtNum((100 * s.heat) / s.heatCapacity)}%${s.overheated ? ' OVERHEAT' : ''}` : 'n/a'),
      ]),
      status,
      fixed && groundUnit(s)!=='rover' && groundUnit(s)!=='infantry' ? stat('Mount', 'Fixed') : stat('Speed', `${(Math.hypot(s.vel.x, s.vel.y, s.vel.z) * 1000 / displayScale(s)).toFixed(0)} m/s`),
      feedbackStat('Main battery', batteryText, 'ship-battery-status'),
      el('div', { class: 'target-extra' }, [
        ...(s.weapons.some(w => w.ammo !== undefined)
          ? [stat('Ammunition', `${s.weapons.reduce((a,w)=>a+(w.ammo ?? 0),0)} / ${s.weapons.reduce((a,w)=>a+(w.ammo === undefined ? 0 : w.def.magazine ?? 0),0)}${s.rearming ? ' · REARMING' : ''}`)] : []),
        ...(s.weapons.some(w => w.def.magazine !== undefined && w.ammo === undefined)
          ? [stat('Regular stores','∞ Unlimited')] : []),
        ...(s.weapons.some((w) => w.def.burst)
          ? [stat('Point defence', s.weapons.filter((w) => w.def.burst).every((w) => (w.burstLeft ?? 1) <= 0) ? 'RECOVERING' : `${s.weapons.filter((w) => w.def.burst && (w.burstLeft ?? 1) > 0).length} / ${s.weapons.filter((w) => w.def.burst).length} mounts ready`)]
          : []),
        fixed ? stat('Deployment',kind==='rover'?'Mobile armour':kind?'Surface':'Orbital') : stat('Propulsion', s.inertialCoast ? 'INERTIAL COAST / NO MAIN BURN' :
          (s.engineThrust??0)>.09 ?
            'POWERED THRUST '+Math.round((s.engineThrust??0)*100)+'%' :
            'RCS / STATION KEEPING'),
        stat('Subsystems', `ENG ${fmtNum(s.subsystems.engines * 100)}% · WPN ${fmtNum(s.subsystems.weapons * 100)}% · SNS ${fmtNum(s.subsystems.sensors * 100)}%`),
        stat('Target', target ? target.name : '—'),
        feedbackStat('Base cycle', cadence, 'ship-firing-cadence'),
        ...(broadsides > 0 ? [stat('Broadsides', `${broadsides} independent mounts`)] : []),
        feedbackStat('Range / max', rangeText, 'ship-engagement-range'),
        stat('Record', `${s.stats.shotsFired} fired · ${s.stats.hits} hits · ${s.stats.kills} kills`),
      ]),
    );
  };

  // Controls are built once and only their state is updated, so buttons stay
  // stable in the DOM (hover states, automation and screen readers rely on it).
  const pauseBtn = el('button', { class: 'btn small', 'data-action': 'pause', onclick: () => ctrl.togglePause() }, '❚❚');
  const speedBtns = SPEEDS.map((sp, i) => el('button', { class: 'btn small', 'data-speed': sp, onclick: () => {
    if (ctrl.paused) ctrl.togglePause();
    ctrl.setSpeed(i);
  } }, `${sp}×`));
  speedRow.append(pauseBtn, ...speedBtns);
  const cameraBtns = (Object.keys(CAMERA_MODE_LABELS) as CameraMode[]).map((m, i) => el('button', { class: 'btn small', 'data-camera': m, 'data-key': (i + 1) % 10, 'aria-label': CAMERA_MODE_LABELS[m],
    title: m === 'cockpit' ? 'Key 9. From the seat of the followed ship (a warship: its bridge), or of a fighter in flight; again for the next fighter. Arrow keys look around'
      : m === 'projectile' ? 'Key 5. Film long flights with at least 1.4 seconds to watch. Show the fleet in between.'
      : m === 'chase' ? 'Key 0. A fixed place behind the followed ship; again for the next position' : `Key ${i + 1}`, onclick: () => ctrl.setCamera(m) }, m === 'gunnery' ? 'Gunnery' : m === 'follow' ? 'Follow' : CAMERA_MODE_LABELS[m]));
  cameraRow.append(...cameraBtns);

  const renderControls = () => {
    overlayBtn.textContent = `Overlay: ${ctrl.overlay.visible ? 'on' : 'off'} (O)`;
    glassIFF.setAttribute('aria-pressed',String(ctrl.overlay.visible));
    glassPause.textContent = ctrl.paused ? 'Resume' : 'Pause';
    plotBtn.classList.toggle('active',ctrl.sensors.active);
    if(dock) {
      dock.orders?.refresh();
      dock.panel.hidden=ctrl.hudLevel!=='full'||ctrl.theatre?.active||menuOpen||ctrl.sensors.active||
        ctrl.view.rig.mode==='cockpit'||ctrl.view.rig.mode==='gunnery'||!radio.panel.hidden||!formationBoard.board.hidden;
      if(!dock.panel.hidden) dock.refresh();
    }
    if(harbour){
      harbour.hidden=ctrl.hudLevel!=='full'||ctrl.theatre?.active||menuOpen||ctrl.view.rig.mode==='cockpit'||ctrl.view.rig.mode==='gunnery';
      if (grid) {
        let live=0;
        posts.forEach((p,i)=>{
          const state = !p.alive ? 'lost' : p.hull<p.maxHull*.5 ? 'damaged' : 'active';
          if (towers[i].dataset.state!==state) {
            towers[i].dataset.state=state;
            towers[i].title=p.name+' · '+state;
          }
          if (p.alive) live++;
        });
        grid.title=live+' of '+posts.length+' defence towers online';
      }
      const t=ctrl.sim.time, clear=flightsClear(t);
      const next=LIFTS[clear];
      const hold=ctrl.config.groundPlan?.objective==='hold';
      liftCount.textContent=hold?'Hold terminal  '+Math.max(0,Math.ceil(ctrl.config.maxDuration-t))+'s':'Evacuation  '+clear+' / 3';
      let gap=Infinity;
      for(const s of ctrl.sim.ships) if(grounded(s)&&s.alive)gap=Math.min(gap,s.pos.z-PIER);
      liftStatus.textContent=(hold?clear+' / 3 flights':next?'Next '+Math.ceil(next-t)+'s':'Flights clear')+
        (gap<Infinity?'   ·   Gate '+Math.max(0,Math.round(1000*gap))+' m':'   ·   Inlet clear');
    }
    if(defence){
      const d=ctrl.sim.solDefence;
      defence.hidden=!d || ctrl.hudLevel!=='full' || ctrl.theatre.active || ctrl.view.rig.mode==='cockpit';
      if(d && !defence.hidden) {
        const status=d.breachSeconds>0?'Breach '+Math.floor(d.breachSeconds)+'/20 s':
          d.reaperReserves?'Reserve '+d.reaperReserves.toLocaleString('en-US'):d.harbingerCommitted?'Harbinger committed':'Reserve spent';
        defence.textContent='SOL   /   Line '+Math.ceil(d.line*100)+'%   ·   Mobile '+Math.ceil(d.fleet*100)+'%   ·   Reapers '+Math.ceil(d.reapers*100)+'%   /   '+status;
      }
    }
    overlayBtn.classList.toggle('active', ctrl.overlay.visible);
    overlayBtn.setAttribute('aria-pressed', String(ctrl.overlay.visible));
    cameraStrip.update();
    const atStation = ctrl.cameraMode === 'gunnery' || (ctrl.cameraMode === 'cockpit' && !root.classList.contains('fighter-seat'));
    if (!atStation) consoleExpanded = false;
    const compactStation = atStation && !consoleExpanded && !panelsVisible();
    station.hidden = !compactStation;
    collapse.hidden = !consoleExpanded;
    header.classList.toggle('at-station', compactStation);
    if (compactStation) {
      switchSeat.textContent = ctrl.cameraMode === 'gunnery' ? 'Cockpit' : 'Gunnery';
      stationPause.textContent = ctrl.paused ? 'Resume' : 'Pause';
      autoShot.setAttribute('aria-pressed', String(ctrl.autoGunCam));
    }
    header.classList.toggle('watching', !cameraStrip.bar.hidden);
    if (signal) root.classList.toggle('cv-viewing', ctrl.view.rig.mode === 'cinematic' && ctrl.hudLevel === 'minimal');
    watchBtn.textContent = ctrl.view.rig.mode === 'cinematic' && ctrl.hudLevel !== 'full' ? 'Return to command' : 'Watch battle';
    watchBtn.classList.toggle('active', ctrl.view.rig.mode === 'cinematic' && ctrl.hudLevel !== 'full');
    gunCamBtn.classList.toggle('active', ctrl.autoGunCam);
    gunCamBtn.setAttribute('aria-pressed', String(ctrl.autoGunCam));
    pauseBtn.classList.toggle('active', ctrl.paused);
    pauseBtn.title = ctrl.paused ? 'Resume (Space)' : 'Pause (Space)';
    pauseBtn.setAttribute('aria-label', pauseBtn.title);
    pauseBtn.textContent = ctrl.paused ? '▶' : '❚❚';
    speedBtns.forEach((b, i) => {
      const active = i === ctrl.speedIndex && !ctrl.paused;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const rig = ctrl.view.rig;
    cameraBtns.forEach((b) => {
      const active = rig.mode === b.dataset.camera;
      b.classList.toggle('active', active);
      b.setAttribute('aria-pressed', String(active));
    });
    const id = ctrl.view.gunneryLockedShipId ?? ctrl.view.followId;
    const tracked = id ? sim().getShip(id) : undefined;
    const ship = tracked?.alive ? tracked.name : 'Select a ship';
    const hints: Record<CameraMode, string> = {
      tactical: 'WASD pan · Q/E orbit · Wheel zoom',
      command: 'WASD pan · Q/E orbit · Wheel zoom',
      free: 'WASD fly · R/F altitude · Shift boost',
      cockpit: `${ship} · 9 fighters · O contacts · Arrows look`,
      chase: `${ship} · ${CHASE_VIEWS[rig.chaseIndex].name} · 0 angle · N fighter`,
      follow: `${ship} · J/K ships`,
      cinematic: '2 cut · / style · Z hold · Y watch',
      gunnery: `${ship} · 1 tactical`,
      projectile: ctrl.view.flightLabel+' · 1 tactical',
      reaper: 'Reaper view · 1 tactical',
    };
    cameraCue.textContent = cameraCue.title = ctrl.view.watchedGuardId ? 'Drag to orbit · Wheel to zoom' : hints[rig.mode];
    const f = playerFleet();
    if (f) {
      formationSel.value = f.orders.formation;
      spacingSel.value = f.orders.spacing ?? 'standard';
      formationSel.title = FORMATION_LABELS[f.orders.formation] + ' · ' + FORMATION_GUIDE[f.orders.formation];
      prioritySel.value = f.orders.priority;
      for (const b of ordersPanel.querySelectorAll<HTMLButtonElement>('[data-order]')) b.classList.toggle('active', b.dataset.order === f.orders.order);
      fightersBtn.classList.toggle('active', f.orders.fightersDeployed);
      fightersBtn.textContent = f.orders.fightersDeployed ? 'Recall fighters' : 'Deploy fighters';
      focusBtn.classList.toggle('active', f.orders.focusFire);
      protectBtn.classList.toggle('active', f.orders.protectCapitals);
      pdBtn.classList.toggle('active', f.orders.pointDefenceMissiles);
    }
    approach?.refresh(toast);
    advanceBtn.hidden = !ctrl.playerFleetIds.some(id => {
      const fleet = sim().fleets.get(id);
      return fleet?.guarding || fleet?.orders.order === 'advance';
    });
    const fleetIds = ctrl.fireControlFleetIds;
    const optionIds = Array.from(fireScope.options).slice(1).map((o) => o.value);
    if (fleetIds.length !== optionIds.length || fleetIds.some((id, i) => id !== optionIds[i])) {
      const previous = fireScope.value;
      fireScope.replaceChildren(
        el('option', { value: 'all' }, 'All commanded fleets'),
        ...fleetIds.map((id) => el('option', { value: id }, sim().fleets.get(id)!.spec.name)),
      );
      fireScope.value = fleetIds.includes(previous) ? previous : 'all';
    }
    const statuses = scopedFireFleets().map((id) => sim().fleetBatteryStatus(id)).filter((s) => s && s.total > 0);
    const ready = statuses.reduce((n, s) => n + s!.ready, 0);
    const total = statuses.reduce((n, s) => n + s!.total, 0);
    const cooling = statuses.reduce((n, s) => n + s!.cooling, 0);
    const held = statuses.length > 0 && statuses.every((s) => s!.held);
    const anyHeld = statuses.some((s) => s!.held);
    const releaseRemaining = statuses.reduce((n, s) => Math.max(n, s!.volleyRemaining), 0);
    const disabled = sim().finished || total === 0;
    fireScope.disabled = fleetIds.length === 0 || sim().finished;
    holdPrimaryBtn.disabled = disabled;
    holdPrimaryBtn.classList.toggle('active', held);
    holdPrimaryBtn.setAttribute('aria-pressed', String(held));
    holdPrimaryBtn.textContent = held ? 'Resume spinal fire' : 'Hold spinal fire';
    releasePrimaryBtn.disabled = disabled || ready === 0 || releaseRemaining > 0;
    releasePrimaryBtn.classList.toggle('active', releaseRemaining > 0);
    batteryReadiness.textContent = total > 0
      ? `${ready}/${total} guns ready · ${cooling} reloading · ${held ? 'FIRE HELD' : anyHeld ? 'MIXED FIRE' : 'FREE FIRE'}${releaseRemaining > 0 ? ` · RELEASE ${releaseRemaining.toFixed(1)}s` : ''}`
      : 'No commanded spinal batteries available.';
  };

  const renderIntel = () => {
    const a = assessReapers(sim());
    if (intelLevel.textContent !== a.threatLevel) intelLevel.textContent = a.threatLevel;
    if (!intelBox.closest('details')?.open) return;
    setChildren(intelBox,
      el('div', { class: 'headline' }, a.headline),
      ...a.lines.map((l) => el('div', {}, l)),
      el('div', { style: { marginTop: '6px', color: 'var(--text-dim)' } }, a.projectedResistance),
      el('div', { style: { color: 'var(--text-dim)' } }, a.harvestCompletionEstimate),
      a.unexpectedTechnologies.length > 0 ? el('div', { style: { marginTop: '6px', color: 'var(--orange)' } }, ['ANOMALIES: ', ...a.unexpectedTechnologies.map((t) => el('div', {}, `· ${t}`))]) : null,
    );
  };

  const refresh = () => {
    const s = sim();
    const visible = panelsVisible();
    root.classList.toggle('panels-open', visible);
    root.classList.toggle('gunnery-mode', ctrl.view.rig.mode === 'gunnery');
    root.classList.toggle('at-helm', !!ctrl.helm);
    panelsBtn.classList.toggle('active', visible);
    panelsBtn.setAttribute('aria-expanded', String(visible));
    panelsBtn.disabled = ctrl.view.rig.mode === 'gunnery';
    syncKillScores();
    clock.replaceChildren(fmtTime(s.time), el('small', {}, `${ctrl.isReplay ? 'REPLAY · ' : ''}${ctrl.paused ? 'PAUSED' : `${ctrl.speed}× SPEED`}`));
    clock.title = `Seed ${s.config.seed} · ${ctrl.view.drawCalls} draw calls`;
    let allies = 0, enemies = 0, friendlyFighters = 0, hostileFighters = 0;
    for (const x of s.ships) if (x.alive && !x.escaped) {
      if (x.side === ctrl.config.perspectiveSide) { allies++; if (x.role === 'fighter') friendlyFighters++; }
      else { enemies++; if (x.role === 'fighter') hostileFighters++; }
    }
    chaseFighter.disabled = !friendlyFighters && !hostileFighters;
    friendlyCount.textContent = fmtNum(allies);
    enemyCount.textContent = fmtNum(enemies);
    statusLine.title = `Active units including ${fmtNum(friendlyFighters)} allied and ${fmtNum(hostileFighters)} hostile fighters. Reserves and escaped units excluded.`;
    // Use elapsed wall time, including long frames. The animation dt is clamped.
    const wall = performance.now();
    if (ctrl.paused || document.hidden || allies + enemies < 256 || paceSample?.speed !== ctrl.speed || s.time < paceSample.battle) {
      paceSample = ctrl.paused || document.hidden || allies + enemies < 256 ? undefined : { wall, battle: s.time, speed: ctrl.speed };
      pace.textContent = '';
    } else if (wall - paceSample.wall >= 2000) {
      const actual = (s.time - paceSample.battle) * 1000 / (wall - paceSample.wall);
      pace.textContent = `${actual.toFixed(2)}×`;
      paceSample = { wall, battle: s.time, speed: ctrl.speed };
    }
    renderControls();
    formationBoard.refresh();
    nova?.refresh();
    if (!formationBoard.board.hidden || ctrl.hudLevel === 'none') radio.dismiss();
    if (visible) {
      if (radio.panel.hidden) renderLists();
      // Release detached views when paging instead of retaining a DOM tree for every hull.
      if (rowCache.size > pageSize * 2) for (const [id, refs] of rowCache) {
        if (!refs.row.parentNode) rowCache.delete(id);
      }
      renderTarget(allies, enemies);
      renderIntel();
    }
  };

  const tick = (dt: number, events: BattleEvent[]) => {
    if (nova) nova.frame(ctrl.hudLevel==='full' && !menuOpen && !endShown && !ctrl.sim.finished &&
      !ctrl.sensors.active && !ctrl.inTheatre && !ctrl.studio.active && !ctrl.studio.isOpen &&
      ctrl.cameraMode!=='cockpit' && ctrl.cameraMode!=='gunnery' && !guide?.dialog.open &&
      formationBoard.board.hidden && radio.panel.hidden);
    let friendlyJump = false, hostileJump = false, reinforcements = false;
    for (const e of events) {
      if (e.type === 'nova_burst') {
        toast(`NOVA · ${e.destroyed-e.friendly} hostile lost · ${e.friendly} allied lost`);
        nova?.refresh();
      }
      if (e.type === 'reinforcement_arrival') reinforcements = true;
      if (e.type === 'ftl_arrival') {
        if (e.side === ctrl.config.perspectiveSide) friendlyJump = true;
        else hostileJump = true;
      }
      if (signal && e.type === 'reinforcement_arrival') signal.arrive(e.fleetId, e.t);
      if (e.type === 'ship_destroyed') {
        const mode = ctrl.view.rig.mode;
        const seat = mode === 'cockpit' || mode === 'gunnery';
        const watched = ctrl.helm?.shipId ?? (mode === 'gunnery' ? ctrl.view.gunneryLockedShipId : undefined)
          ?? (seat || mode === 'follow' || mode === 'chase' ? ctrl.view.followId : undefined);
        reports.receive(e, reports.filter, watched, seat);
      }
      radio.receive(e, ctrl.sim);
    }
    // A simultaneous approach needs one notice. Keep the dedicated
    // reinforcement warning if a scheduled wave also arrived this frame.
    if (!reinforcements && (friendlyJump || hostileJump)) {
      toast(friendlyJump ? (hostileJump ? 'BOTH SIDES EXIT FTL' : 'FTL COMPLETE · SUBLIGHT') : 'HOSTILE FTL ARRIVAL');
    }
    const reserved = !!signal?.update(sim().time) || ctrl.hudLevel === 'none' || endShown;
    radio.advance(ctrl.paused ? 0 : dt, reserved);
    const showReports = !reserved && ctrl.hudLevel === 'full' && !menuOpen && !ctrl.inTheatre &&
      !ctrl.studio.active && !ctrl.studio.recording && !ctrl.studio.isOpen && !ctrl.sensors.active &&
      formationBoard.board.hidden && radio.panel.hidden && !guide?.dialog.open && !document.hidden;
    reports.advance(ctrl.paused ? 0 : dt, showReports);
  };

  let toastTimer = 0;
  const toast = (text: string) => {
    toastEl?.remove();
    toastEl = el('div', { class: 'toast' }, text);
    toastHost.append(toastEl);
    layout();
    window.clearTimeout(toastTimer);
    toastTimer = window.setTimeout(() => toastEl?.remove(), 2000);
  };

  const showEnd = (result: BattleResult) => {
    dock?.orders?.close();
    formationBoard.close();
    radio.dismiss();
    if (endShown) return;
    endShown = true;
    if (signal) signal.root.hidden = true;
    app.playUi(result.outcome === 'victory' ? 'ui_confirm' : 'alert');
    const banner = el('div', { class: 'screen transparent', style: { background: 'rgba(6,9,15,0.55)', alignItems: 'center', justifyContent: 'center' } }, [
      el('div', { class: 'panel', style: { width: '520px', textAlign: 'center' } }, [
        el('div', { class: `result-banner ${result.outcome}` }, result.outcome.toUpperCase()),
        el('p', { class: 'dim' }, result.reason),
        el('p', {}, `Duration ${fmtTime(result.duration)} · Allied losses ${result.sides[result.perspectiveSide].destroyed}/${result.sides[result.perspectiveSide].deployed} · Enemy losses ${result.sides[result.perspectiveSide === 'A' ? 'B' : 'A'].destroyed}/${result.sides[result.perspectiveSide === 'A' ? 'B' : 'A'].deployed}`),
        el('div', { class: 'row', style: { justifyContent: 'center' } }, [
          el('button', { class: 'btn primary', 'data-action': 'results', onclick: () => app.finishBattle(comparison, comparisonSide) }, 'Battle results'),
          el('button', { class: 'btn', onclick: () => banner.remove() }, 'Keep watching'),
        ]),
      ]),
    ]);
    root.append(banner);
  };

  refresh();
  return {
    root,
    refresh,
    tick,
    toast,
    showEnd,
    toggleMenu,
    formationKey: e => {
      if (e.key === 'Escape' && nova?.close()) { e.preventDefault(); return true; }
      return formationBoard.key(e);
    },
    closeFormation: formationBoard.close,
    toggleShortcuts,
    togglePanels,
    groundOrders:dock?.orders,
    get menuOpen() { return menuOpen; },
    get shortcutsOpen() { return guide?.dialog.open ?? false; },
    setComparison: (r, side) => {
      comparison = r;
      comparisonSide = side;
    },
  };
}
