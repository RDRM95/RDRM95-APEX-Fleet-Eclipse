import type { BattleLike } from '@/simulation/battleLike';
import type { Side } from '@/simulation/types';
import { el, fmtTime } from '../dom';
import { LossReports, otherLosses, type LossReport, type ReportFilter } from '../lossReports';
import './lossPanel.css';

// Recognition marks for the four contact sizes. Static, authored paths only.
const icons = {
  fighter:'M17 3 30 29 17 23 4 29Z M17 10V19',
  line:'M17 2 24 10 24 17 28 21 28 29 20 27 17 31 14 27 6 29 6 21 10 17 10 10Z M17 9V24',
  capital:'M17 2 22 6 23 27 17 31 11 27 12 6Z M8 10 4 15 4 28 8 25Z M26 10 30 15 30 28 26 25Z M17 10V22',
  station:'M17 4 28 10 28 23 17 30 6 23 6 10Z M17 0V10 M17 23V34 M1 17H11 M23 17H33 M17 12 22 17 17 22 12 17Z',
};

export function createLossPanel(side: Side, sim: () => BattleLike) {
  const reports = new LossReports(side);
  const lookup = (id: string) => sim().getShip(id);
  let filter: ReportFilter = 'all';
  let shown: LossReport | undefined;
  const caption = el('span');
  const name = el('b');
  const role = el('span');
  const source = el('span');
  const credit = el('div', {class:'loss-source'}, [role, source]);
  const additional = el('small');
  const time = el('time');
  const mark = document.createElementNS('http://www.w3.org/2000/svg','svg');
  mark.setAttribute('viewBox','0 0 34 34');
  mark.setAttribute('aria-hidden','true');
  const path = document.createElementNS(mark.namespaceURI,'path');
  mark.append(path);
  const body = el('div',{class:'loss-copy'},[el('header',{},[caption,time]),name,credit,additional]);
  const panel = el('aside', {class:'loss-report',hidden:true,role:'status','aria-atomic':'true','data-hud':'loss-report'},[mark,body]);
  const toggle = el('button', {
    class:'btn small', 'data-action':'loss-feed', 'data-filter':'all',
    title:'Cycle confirmation reports between all losses, capitals and the followed ship, or off. Totals remain available.',
    onclick: () => {
      filter = filter === 'all' ? 'major' : filter === 'major' ? 'off' : 'all';
      toggle.textContent = 'Reports · '+(filter === 'major' ? 'Major' : filter === 'all' ? 'All' : 'Off');
      toggle.dataset.filter = filter;
      advance(0,false);
    },
  }, 'Reports · All');

  function advance(dt: number, enabled: boolean) {
    const next = reports.advance(dt, enabled && filter !== 'off', lookup);
    if (shown === next) return;
    shown = next;
    panel.hidden = !next;
    if (!next) return;
    panel.dataset.size = next.tier;
    panel.dataset.side = next.ownLoss ? 'ally' : 'hostile';
    path.setAttribute('d',icons[next.tier]);
    caption.textContent = next.ownLoss ? 'Allied loss' : 'Hostile destroyed';
    time.textContent = fmtTime(next.event.t);
    name.textContent = next.event.name;
    const repeatsRole = next.event.name.toLowerCase().includes(next.role.toLowerCase());
    role.textContent = repeatsRole && next.source ? '' : next.role;
    source.textContent = next.source ? 'By ' + next.source : '';
    const others = otherLosses(next);
    additional.hidden = !others;
    additional.textContent = others;
    // Alternate keyframes without forcing a layout read to restart a transition.
    panel.classList.toggle('loss-alt');
  }
  return { panel, toggle, receive: reports.receive.bind(reports), get filter() { return filter; }, advance };
}
