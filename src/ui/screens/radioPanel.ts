import { FACTIONS } from '@/data/factions';
import type { BattleLike } from '@/simulation/battleLike';
import { BattleRadio, type RadioChannel, type Transmission } from '../battleRadio';
import { el, fmtTime } from '../dom';

export function createRadioPanel(sim: BattleLike, title: string, subtitles: boolean) {
  const radio = new BattleRadio(sim.config.perspectiveSide, sim.config.seed, subtitles);
  // Initial deployment takes place before the UI subscribes to events.
  for (const event of sim.events) if (event.type === 'comms') radio.receive(event, sim);

  const caption = el('aside', { class: 'subtitle radio-caption', hidden: true, role: 'status', 'aria-atomic': 'true' });
  const log = el('div', { class: 'comms', tabindex: 0, 'aria-label': 'Last 48 transmissions' });
  const toggle = el('button', {
    class: 'btn small', 'data-action': 'radio-log', 'aria-expanded': 'false',
    title: 'Recent transmissions and caption settings', onclick: () => show(panel.hidden),
  }, 'Radio log');
  let last: Transmission | undefined, latestLog: Transmission | undefined;
  const modes = el('div', { class: 'radio-modes', role: 'group', 'aria-label': 'Live radio captions' });
  const buttons: [RadioChannel, string][] = [['all', 'All'], ['friendly', 'Allied'], ['off', 'Off']];
  const modeButtons = buttons.map(([value, label]) => el('button', {
    class: 'btn small', 'data-caption': value, 'aria-pressed': String(value === radio.channel),
    onclick: () => {
      radio.channel = value;
      for (const btn of modeButtons) btn.setAttribute('aria-pressed', String(btn.dataset.caption === value));
    },
  }, label));
  modes.append(...modeButtons);
  const close = el('button', { class: 'btn small', 'data-action': 'close-radio', onclick: () => show(false) }, 'Close');
  const panel = el('aside', { class: 'panel signal-panel', hidden: true, 'aria-label': title }, [
    el('div', { class: 'panel-title' }, [title, close]),
    el('div', { class: 'caption-settings' }, ['Live captions', modes]),
    log,
  ]);

  function show(open: boolean) {
    panel.hidden = !open;
    toggle.classList.toggle('active', open);
    toggle.setAttribute('aria-expanded', String(open));
    if (open) {
      renderLog(true);
      close.focus({ preventScroll: true });
    } else toggle.focus({ preventScroll: true });
  }

  function content(line: Transmission) {
    const label = FACTIONS[line.faction].shortName;
    return [
      el('header', {}, [
        el('span', { class: 'radio-signal', 'aria-hidden': 'true' }),
        el('b', {}, label + ' / ' + line.station),
        el('time', {}, fmtTime(line.t)),
      ]),
      el('div', {}, line.text),
    ];
  }

  function renderLog(force = false) {
    const latest = radio.log.at(-1);
    if (!force && latest === latestLog) return;
    // Scrolling back to read an older exchange must not jump to new messages.
    if (!force && log.scrollTop > 6) return;
    latestLog = latest;
    log.replaceChildren(...radio.log.slice().reverse().map(line => el('article', {
      class: 'radio-entry', 'data-net': line.allied ? 'ally' : 'hostile',
    }, content(line))));
    log.scrollTop = 0;
  }
  log.addEventListener('scroll', () => { if (!panel.hidden && log.scrollTop <= 6) renderLog(); });

  function advance(dt: number, reserved: boolean) {
    if (!panel.hidden) renderLog();
    const line = radio.advance(dt, reserved);
    if (line === last) return;
    last = line;
    caption.hidden = !line;
    if (line) {
      caption.dataset.net = line.allied ? 'ally' : 'hostile';
      caption.replaceChildren(...content(line));
    }
  }
  function dismiss() {
    if (!panel.hidden) show(false);
  }
  return { receive: radio.receive.bind(radio), caption, panel, toggle, advance, dismiss };
}
