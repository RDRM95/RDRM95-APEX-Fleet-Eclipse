import { modeGroups, modeName, modeBrief } from '../battleModes';
import type { App } from '../app';
import { freshSeed } from '@/core/rng';
import { el } from '../dom';
import { FACTION_DEFAULTS } from './custom';
import { isCrossoverFaction, type FactionId } from '@/data/types';
import type { CustomBattleInput } from '@/scenarios';
import { techFor, type RuleSet } from '@/timelines/rules';

export function auBattleTemplate(rules: RuleSet, faction: FactionId = rules.preferredFaction ?? 'alliance'): CustomBattleInput {
  const fleet = FACTION_DEFAULTS[faction];
  return {
    seed: freshSeed(), rulesId: rules.id, rosterMode: isCrossoverFaction(faction) ? 'multiverse' : 'mass_effect',
    environment: 'deep_space', startingDistanceKm: 90, maxDuration: 420,
    sideA: { faction, name: rules.family === 'human_au' || rules.family === 'hfy' ? rules.name : fleet.name, formation: fleet.formation, counts: { ...fleet.counts } },
    sideB: { faction: 'reaper', name: 'Reaper harvest force', formation: 'strike_wedge', counts: { reaper_capital: 4, reaper_destroyer: 8 } },
    extraA: rules.id === 'aligned_humanity' ? [{ faction: 'cerberus', name: 'Concordant Earth intelligence fleet', formation: 'strike_wedge', counts: { cerberus_cruiser: 6, cerberus_frigate: 8 } }] : [],
    extraB: [], reinforcementTime: 0, reinforcementCounts: {}, reinforcementFaction: 'reaper',
  };
}

export function renderAuHub(app: App): HTMLElement {
  const rules = app.allTimelines().filter(r => r.category !== 'canon');
  const openFleet = (r: RuleSet, faction?: FactionId) => {
    app.selectTimeline(r.id); app.show('custom', { template: auBattleTemplate(r, faction) });
  };
  const card = (r: RuleSet) => {
    const t = techFor(r, r.preferredFaction ?? 'alliance');
    return el('article', { class: 'panel', 'data-au-profile': r.id }, [
      el('div', { class: 'panel-title' }, [modeName(r), el('span', { class: `badge ${r.family === 'hfy' ? 'au' : 'estimate'}` }, r.campaignCompatible === false ? 'Sandbox' : 'Campaign')]),
      el('p', {}, modeBrief(r)),
      el('div', { class: 'mono dim', style: { fontSize: '11px' } }, `Kinetic ×${t.massAcceleratorDamage.toFixed(2)} · armour ×${t.armourStrength.toFixed(2)} · barriers ×${t.kineticBarrierStrength.toFixed(2)} · coordination ${(r.strategic.alliedCoordination * 100).toFixed(0)}%`),
      el('details', { style: { marginTop: '10px' } }, [el('summary', {}, 'History and mechanics'), el('p',{},r.description), el('ul', {}, r.historyChanges.map(h => el('li', {}, h)))]),
      el('div', { class: 'row', style: { marginTop: '12px', flexWrap: 'wrap' } }, [
        el('button', { class: 'btn small primary', 'data-au-action': `fleet-${r.id}`, onclick: () => openFleet(r) }, 'Build a fleet →'),
        el('button', { class: 'btn small', onclick: () => { app.selectTimeline(r.id); app.toast(modeName(r) + ' selected'); } }, 'Select timeline'),
        r.campaignCompatible !== false ? el('button', { class: 'btn small', 'data-au-action': `campaign-${r.id}`, onclick: () => { app.selectTimeline(r.id); app.show('campaign_setup'); } }, 'Galactic campaign') : null,
        r.id === 'past_cycles' ? el('button', { class: 'btn small', 'data-action': 'generate-past-cycle', onclick: () => app.show('civilization', { found: true, origin: 'past_cycle' }) }, 'Generate a civilization') : null,
      ]),
    ]);
  };
  const section = (title: string, note: string, entries: RuleSet[]) => el('section', { style: { marginBottom: '26px' } }, [
    el('h2', {}, title), el('p', { class: 'dim' }, note), el('div', { class: 'grid2' }, entries.map(card)),
  ]);
  return el('div', { class: 'screen' }, [
    el('div', { class: 'screen-header' }, [el('h1', {}, 'WORLDS & CIVILIZATIONS'), el('span', { class: 'sub' }, 'HISTORY & FLEET DOCTRINE')]),
    el('div', { class: 'screen-body' }, [
      el('p', {}, 'Start a fleet or play through an alternate history. Sandbox profiles are available for individual battles.'),
      el('div', { class: 'panel orange', style: { marginBottom: '24px' } }, [
        el('h2', {}, 'Convergence  /  Every Earth Answers'),
        el('p', {}, 'Hold Earth orbit with thirteen allied fleets. The Swords of Sanghelios follow the UNSC through the breach. Starfleet, the Galactic Empire and Super Earth are answering too.'),
        el('button', { class: 'btn primary', onclick: () => app.show('convergence') }, 'Review the coalition →'),
      ]),
      el('div', { class: 'panel', style: { marginBottom: '24px' } }, [
        el('h2', {}, 'Found your own civilization'),
        el('p', {}, 'Choose an origin, ethics, government and fleet doctrine. Manage monthly resources, political decisions, research and ship construction. Deploy the inventory you built; casualties and political consequences persist when the fleet returns.'),
        el('div', { class: 'row', style: { flexWrap: 'wrap' } }, [
          el('button', { class: 'btn primary', 'data-action': 'open-civilization', onclick: () => app.show('civilization') }, app.civilization ? 'Continue civilization →' : 'Create player civilization →'),
          el('button', { class: 'btn', 'data-action': 'open-past-cycle', onclick: () => app.show('civilization', { found: true, origin: 'past_cycle' }) }, 'Seeded past-cycle generator'),
        ]),
      ]),
      ...modeGroups(rules).map(({label,rules:entries})=>section(label,'',entries)),
      el('div', { class: 'panel', style: { marginBottom: '22px' } }, [
        el('div', { class: 'panel-title' }, 'EARTHS FROM OTHER SETTINGS'),
        el('p', { class: 'dim' }, 'UNSC, Imperial Terra and a Skynet orbital extrapolation can face Reapers or any other roster. These are original stand-in hulls, not assertions that the settings share canonical physics.'),
        el('div', { class: 'row', style: { flexWrap: 'wrap' } }, (['unsc', 'imperium', 'skynet'] as const).map(f => el('button', { class: 'btn', 'data-action': `earth-${f}`, onclick: () => openFleet(app.getTimeline('multiverse_crossover'), f) }, `${f === 'unsc' ? 'UNSC Earth' : f === 'imperium' ? 'Imperial Terra' : 'Skynet Earth'} vs Reapers →`))),
      ]),
    ]),
    el('div', { class: 'screen-footer' }, [el('button', { class: 'btn', onclick: () => app.show('menu') }, '← Main menu'), el('div', { class: 'spacer' }), el('button', { class: 'btn', onclick: () => app.show('timelines') }, 'Timeline editor')]),
  ]);
}
