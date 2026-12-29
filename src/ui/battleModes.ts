import type { RuleSet } from '@/timelines/rules';
import { el } from './dom';

// Ordering belongs to the player interface. Never change the preset IDs or
// the sequence used by saved battles, comparators or scripted campaigns.
const sections = [
  ['Main modes', ['prime_apex','reaper_hardcore','canon_me3']],
  ['War variants', ['strict_lore','prepared_galaxy','reaper_escalation']],
  ['Earth & the Alliance', ['humanity_ascendant','aligned_humanity','iron_dawn','beacon_1800','relay_free_humanity','hfy_terran_ascendancy']],
  ['Cerberus', ['cerberus_reformed','cerberus_ascendant']],
  ['Other worlds', ['multiverse_crossover','prothean_victory','past_cycles','player_civilization']],
] as const;

const modes: Record<string,[string,string]> = {
  prime_apex: ['Prime APEX','Allied refits and fortified homeworlds. Win the war without the Crucible.'],
  reaper_hardcore: ['Reaper Annihilation','Capital strikes can destroy standard ships outright. Standalone battles replenish regular ammunition.'],
  canon_me3: ['Mass Effect 3','Original fleet balance and the race to complete the Crucible.'],
  strict_lore: ['Strict Lore','Limit fleets to setting designs and exclude speculative refits.'],
  prepared_galaxy: ['Prepared Galaxy','Larger allied fleets with improved crews and widespread Thanix refits.'],
  reaper_escalation: ['Reaper Escalation','Larger invasion forces with faster barrier recovery and greater campaign pressure.'],
  humanity_ascendant: ['Humanity Ascendant','A stronger Alliance goes to war with less help from the Council.'],
  aligned_humanity: ['Concordant Earth','Cooperative Cerberus fleets reinforce the Alliance.'],
  iron_dawn: ['Iron Dawn','Humanity wins First Contact and doubles Alliance fleet strength.'],
  beacon_1800: ['The Sealed Relay','Two centuries of warning and stronger homeworld defences.'],
  relay_free_humanity: ['The Unbound Route','Human fleets can travel without relays on the campaign map.'],
  hfy_terran_ascendancy: ['Terran Ascendancy','Overwhelming human industry and technology.'],
  cerberus_reformed: ['Cerberus Reformed','A cooperative Cerberus supports the allied war effort.'],
  cerberus_ascendant: ['Cerberus Ascendant','An expanded Cerberus fleet leads its own war.'],
  multiverse_crossover: ['Multiverse Crossover','Mix settings in the fleet builder with each fleet at its own strength.'],
  prothean_victory: ['Prothean Victory','Build a surviving Prothean fleet.'],
  past_cycles: ['Past Cycles','Generate a civilization from an earlier harvest.'],
  player_civilization: ['Player Civilization','Raise a fleet under your own charter.'],
};

export function modeName(r: RuleSet): string {
  return r.category === 'custom' ? r.name : modes[r.id]?.[0] ?? r.name;
}
export function modeBrief(r: RuleSet, campaign=false): string {
  if (r.special.reaperHardcore) {
    if (campaign) return 'Lethal capital strikes and no indoctrination. Campaign ammunition stays finite.';
    if (r.category === 'custom') return 'Annihilation rules apply. Standalone battles replenish regular ammunition.';
  }
  return r.category === 'custom' ? r.tagline : modes[r.id]?.[1] ?? r.tagline;
}
export function modeGroups(all: RuleSet[]) {
  const remaining = new Map(all.map(r=>[r.id,r]));
  const groups = sections.map(([label,ids])=>{
    const rules = ids.flatMap(id=>{
      const r = remaining.get(id);
      if (!r || r.category === 'custom') return [];
      remaining.delete(id);
      return [r];
    });
    return {label: label as string,rules};
  });
  if (remaining.size) groups.push({label:'Saved & additional rules',rules:[...remaining.values()]});
  return groups.filter(group=>group.rules.length);
}
export function modeOptions(all: RuleSet[], selected: string, campaign=false) {
  return modeGroups(all).map(({label,rules}) => el('optgroup',{label},rules.map(r=>
    el('option',{value:r.id,selected:r.id===selected,title:modeBrief(r,campaign)},modeName(r)))));
}

export function chooseMode(shell: HTMLElement, all: RuleSet[], current: string, select: (id:string)=>void) {
  const dialog = el('dialog', {class:'mode-picker','aria-label':'Choose battle rules'});
  const groups = modeGroups(all);
  function card(r: RuleSet) {
    return el('button',{'data-mode':r.id,'aria-pressed':String(r.id===current), onclick:()=>{
      dialog.close();
      if (r.id!==current) select(r.id);
    }},[el('b',{},modeName(r)),el('small',{},modeBrief(r))]);
  }
  dialog.append(el('header',{},[el('h2',{},'Battle rules'),el('button',{'aria-label':'Close',onclick:()=>dialog.close()},'×')]),
    el('div',{class:'mode-prime'},groups[0].rules.map(card)));
  for (const {label,rules} of groups.slice(1)) {
    dialog.append(el('details',{open: rules.some(r=>r.id===current)},[
      el('summary',{},[label,el('small',{},String(rules.length))]),el('div',{},rules.map(card))]));
  }
  dialog.onclose = () => dialog.remove();
  shell.append(dialog);
  dialog.showModal();
  dialog.querySelector<HTMLButtonElement>('[aria-pressed=true]')?.focus();
}
