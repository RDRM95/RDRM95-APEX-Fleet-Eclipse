import type { BattleLike } from '@/simulation/battleLike';
import type { FleetState, Side } from '@/simulation/types';
import { el } from '../dom';

/**
 * Who is fighting each of your fleets: fleet command, or you.
 *
 * A side with two or more fleets has a commander of its own (simulation/command.ts). It fights every fleet you have
 * not ordered. This strip names each such fleet, says what fleet command has it doing, and lets you take it or hand
 * it back. A fleet the commander leaves alone, such as a garrison holding with its platforms, is not listed.
 */
export interface CommandBadge { by: 'command' | 'player'; label: string; hint: string }

const TASKS: Record<NonNullable<FleetState['commandTask']>, string> = {
  line: 'Line', flank: 'Flank', reserve: 'Reserve', regroup: 'Regroup', stand: 'On the defences',
};
const HINTS: Record<NonNullable<FleetState['commandTask']>, string> = {
  line: 'Fleet command has it attacking in the line.',
  flank: 'Fleet command is marching it round the enemy’s flank.',
  reserve: 'Fleet command is holding it back as the reserve.',
  regroup: 'Fleet command has pulled it back to recover.',
  stand: 'Fleet command has it standing on the platforms, to make the enemy come into their guns.',
};

/** The badge for one fleet, or none if its side's commander has nothing to do with it. */
export function commandBadge(fleet: Pick<FleetState, 'commandedBy' | 'commandTask'>): CommandBadge | undefined {
  if (fleet.commandedBy === 'player') return { by: 'player', label: 'Yours', hint: 'Under your orders. Fleet command will not move it.' };
  if (fleet.commandedBy !== 'command') return undefined;
  const task = fleet.commandTask;
  return { by: 'command', label: task ? `Command · ${TASKS[task]}` : 'Command',
    hint: `${task ? HINTS[task] : 'Fleet command is fighting it.'} Give it an order, or press Take, and it is yours.` };
}

export interface CommandStripHost {
  sim(): BattleLike;
  side: Side;
  /** Fleets the player may order. Others are shown but cannot be taken. */
  playerFleetIds(): readonly string[];
  locked(): boolean;
  select(fleetId: string, additive: boolean): void;
  assign(fleetId: string, to: 'command' | 'player'): void;
}

interface Chip { root: HTMLElement; name: HTMLButtonElement; badge: HTMLElement; toggle: HTMLButtonElement }

export function createCommandStrip(host: CommandStripHost): { root: HTMLElement; refresh(live: ReadonlySet<string>): void } {
  const chips = new Map<string, Chip>();
  const list = el('div', { class: 'command-chips' });
  const root = el('div', { class: 'command-strip', 'data-panel': 'fleet-command', hidden: true,
    title: 'Fleet command fights every fleet you have not ordered. Order a fleet, or press Take, and it is yours. Hand back returns it.' },
    [el('div', { class: 'command-strip-title mono' }, 'Fleet command'), list]);

  const chipFor = (fleetId: string): Chip => {
    let chip = chips.get(fleetId);
    if (chip) return chip;
    const name = el('button', { class: 'command-name', 'data-action': 'select-command-fleet', 'data-fleet': fleetId,
      onclick: (e: MouseEvent) => host.select(fleetId, e.shiftKey) });
    const badge = el('span', { class: 'command-badge mono' });
    const toggle = el('button', { class: 'btn small', 'data-action': 'assign-fleet', 'data-fleet': fleetId, onclick: () => {
      const fleet = host.sim().fleets.get(fleetId);
      if (fleet?.commandedBy) host.assign(fleetId, fleet.commandedBy === 'player' ? 'command' : 'player');
    } });
    chip = { root: el('div', { class: 'command-chip', 'data-fleet-command': fleetId }, [name, badge, toggle]), name, badge, toggle };
    chips.set(fleetId, chip);
    return chip;
  };

  /** `live`: fleets with a ship still in the battle. */
  const refresh = (live: ReadonlySet<string>): void => {
    const mine = new Set(host.playerFleetIds()), locked = host.locked();
    const shown: HTMLElement[] = [];
    for (const fleet of host.sim().fleets.values()) {
      const id = fleet.spec.id, badge = fleet.spec.side === host.side && live.has(id) ? commandBadge(fleet) : undefined;
      if (!badge) continue;
      const chip = chipFor(id);
      chip.root.dataset.by = badge.by;
      chip.name.textContent = fleet.spec.name || id;
      chip.name.title = 'Select this fleet. Shift adds it to the selection.';
      chip.badge.textContent = badge.label;
      chip.badge.title = badge.hint;
      chip.toggle.hidden = locked || !mine.has(id);
      chip.toggle.textContent = badge.by === 'player' ? 'Hand back' : 'Take';
      chip.toggle.title = badge.by === 'player' ? 'Give this fleet back to fleet command.' : 'Take this fleet. It keeps its present orders until you change them.';
      shown.push(chip.root);
    }
    root.hidden = shown.length === 0;
    if (shown.length !== list.childElementCount || shown.some((node, i) => list.children[i] !== node)) list.replaceChildren(...shown);
  };
  return { root, refresh };
}
