import type { BattleController } from '../app';
import { el } from '../dom';
import { FTL_SPOOL_SECONDS, FTL_TRANSIT_SECONDS } from '@/simulation/constants';
import type { Hud } from './hud';

// FTL is a movement order for all commanded fleets. Unlike spinal fire it
// never follows the battery scope or selection. Keep the abort action visible
// while any fleet is charging, even if the lead fleet has already jumped.
export function createApproachPanel(ctrl: BattleController) {
  const timer = el('span', { role: 'timer' });
  const status = el('div', { 'data-action': 'ftl-status', role: 'status' });
  const button = el('button', {
    class: 'btn', 'data-action': 'ftl-command',
    onclick: () => {
      const arm = panel.dataset.phase === 'ready';
      ctrl.order({ ftl: arm, ftlWait: false });
      if (!arm) ctrl.hud.toast('FTL ABORT ORDERED');
    },
  });
  const sublight = el('button', {
    class: 'btn', 'data-action': 'ftl-sublight', title: 'Resume the approach without using the drive',
    onclick: () => {
      ctrl.order({ ftl: false, ftlWait: false });
      ctrl.hud.toast('SUBLIGHT APPROACH');
    },
  }, 'Sublight');
  const align = el('button', {
    class: 'btn', 'data-action': 'ftl-wait', title: 'Stop advancing while ships move to formation. Hostiles keep moving.',
    onclick: () => {
      ctrl.order({ ftl: false, ftlWait: true });
      ctrl.hud.toast('HOLDING FOR FORMATION');
    },
  }, 'Wait & align');
  const actions = el('div', { class: 'ftl-actions', role: 'group', 'aria-label': 'Approach orders' }, [button, sublight, align]);
  const panel = el('div', { class: 'panel ftl-panel', hidden: true }, [
    el('div', {}, [el('div', { class: 'panel-title' }, ['FTL approach', timer]), status]), actions,
  ]);
  const refresh = (notify: Hud['toast']) => {
    const drives = ctrl.playerFleetIds.flatMap(id => {
      const fleet = ctrl.sim.fleets.get(id);
      if (!fleet?.ftl) return [];
      const drive = { name: fleet.spec.name, waiting: fleet.orders.ftlWait, ...fleet.ftl };
      // Orders are mirrored at once, but the drive updates on the next
      // simulation tick. Let a paused player queue and cancel before resume.
      if (drive.phase === 'ready' && fleet.guarding) {
        drive.phase = 'locked';
        drive.reason = 'Guarding defence line';
      } else if (drive.phase === 'ready' || drive.phase === 'charging') {
        drive.phase = fleet.orders.ftl ? 'charging' : 'ready';
      }
      return [drive];
    });
    panel.hidden = !drives.length;
    if (panel.hidden) return;
    const charging = drives.filter(d => d.phase === 'charging');
    const ready = drives.filter(d => d.phase === 'ready').length;
    const locked = drives.filter(d => d.phase === 'locked');
    const transit = drives.filter(d => d.phase === 'transit');
    const waiting = drives.filter(d => d.phase === 'ready' && d.waiting);
    const used = drives.length - ready - charging.length - locked.length - transit.length;
    const phase = charging.length ? 'charging' : ready ? 'ready' : transit.length ? 'transit' : locked.length ? 'locked' : 'used';
    const period = charging.length ? FTL_SPOOL_SECONDS : FTL_TRANSIT_SECONDS;
    const timed = charging.length ? charging : transit;
    const remaining = timed.reduce<number>((t, d) =>
      d.until === undefined ? t : Math.min(t, Math.max(0, d.until - ctrl.sim.time)), period);
    const started = phase === 'charging' && panel.dataset.phase !== phase;
    panel.dataset.phase = phase;
    if (started) notify('FTL APPROACH · ARMED');
    panel.title = drives.map(d => d.name + ' · ' + (d.reason || d.phase) +
      (d.distanceKm !== undefined ? ` · ${d.distanceKm.toFixed(1)} km` : '')).join('\n');
    const gap = drives[0].gapKm;
    timer.textContent = timed.length ? `${remaining.toFixed(1)} s` : drives.length === 1 && gap !== undefined ? `${Math.floor(gap)} km` : '';
    panel.style.setProperty('--charge', timed.length ? `${100 * (1 - remaining / period)}%` : '0%');
    actions.hidden = button.hidden = !ready && !charging.length;
    sublight.disabled = align.disabled = ctrl.sim.finished;
    sublight.setAttribute('aria-pressed', String(!waiting.length && !charging.length));
    align.setAttribute('aria-pressed', String(waiting.length > 0));
    sublight.hidden = !!charging.length;
    button.disabled = button.hidden || ctrl.sim.finished;
    button.textContent = charging.length ? 'Abort FTL' : 'Engage FTL';
    button.title = charging.length ? 'Cancel all charging fleets' : 'Order all ready fleets to jump';
    const count = waiting.reduce((n, d) => n + (d.total ?? 0), 0);
    const aligned = waiting.reduce((n, d) => n + (d.aligned ?? 0), 0);
    const summary = waiting.length && !charging.length ? `Holding · ${count ? aligned + '/' + count + ' aligned' : 'Forming up'}` : drives.length === 1 ? {
      charging: drives[0].until === undefined ? 'Armed' : 'Charging',
      ready: `Sublight · ${FTL_SPOOL_SECONDS} s to charge`,
      transit: `In transit · ${drives[0].distanceKm?.toFixed(1)} km`,
      used: `Used · ${drives[0].distanceKm?.toFixed(1) ?? '—'} km · Sublight`,
      locked: 'Locked',
    }[phase] : [
      charging.length && `${charging.length} charging`, ready && `${ready} ready`,
      transit.length && `${transit.length} in transit`, locked.length && `${locked.length} locked`, used && `${used} used`,
    ].filter(Boolean).join(' · ');
    const reasons = phase === 'locked' ? new Set(locked.map(d => d.reason).filter(Boolean)) : [];
    const text = [summary, ...reasons].join(' · ');
    if (waiting.length && !charging.length) panel.title += '\nChoose Engage FTL or Sublight to resume. Hostiles keep moving.';
    if (status.textContent !== text) status.textContent = text;
  };
  return { panel, refresh };
}
