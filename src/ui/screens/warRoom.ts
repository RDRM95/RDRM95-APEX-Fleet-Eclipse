import { el } from '../dom';
import { portrait } from '../portraits';
import { storage } from '@/core/storage';
import { FACTIONS } from '@/data/factions';
import type { CustomBattleInput } from '@/scenarios';
import { assessment, fleetAssets, readiness, references, strength, type AssetSide } from './warAssets';
import './warRoom.css';

const sides = ['A','B'] as const;
const number = new Intl.NumberFormat('en-US', { maximumFractionDigits: 1 });
export const assetNumber = (n: number) => number.format(n);
const ratio = (n: number) => n === 0 ? '0×' : n < .01 ? '<0.01×' : n.toLocaleString('en-US',{maximumFractionDigits:2})+'×';
type Pin = { name: string; tms: number };
type Settings = Record<AssetSide,number> & { reference: string; pin?: Pin };
const key = 'warRoomV1';

function breakdown(asset: ReturnType<typeof fleetAssets>[number]) {
  return el('details', { class: 'wa-fleet' }, [
    el('summary', {}, [
      el('span', {}, [
        el('strong', {}, asset.name),
        el('small', {}, [FACTIONS[asset.faction].shortName, ' · ', assetNumber(asset.count), asset.count === 1 ? ' hull' : ' hulls',
          asset.time ? ' · T+'+asset.time+'s' : ' · At launch']),
      ]),
      el('b', {}, assetNumber(asset.tms)+' TMS'),
    ]),
    ...asset.classes.map(c => el('div', { class:'wa-ship' }, [
      portrait(c.id), el('span', {}, [c.name, el('small', {}, assetNumber(c.count)+' × '+strength(c.points/c.count).toLocaleString('en-US',{maximumFractionDigits:2})+' each')]),
      el('b', {}, assetNumber(strength(c.points))),
    ])),
  ]);
}

/** Local planning instrument. The battle JSON, seed and roster stay untouched.
 * The strip stays mounted so typing, opening the report and moving a slider
 * never steal keyboard focus or reset the fleet editors' scroll/undo state. */
export function warRoom(read: () => CustomBattleInput) {
  let settings: Settings = { A:50, B:50, reference:'1' };
  let changed = false;
  const save = () => { changed = true; void storage.set(key, structuredClone(settings)); };
  const assets: Record<AssetSide, ReturnType<typeof fleetAssets>> = { A:[], B:[] };
  const time = el('select', { 'aria-label':'Forces included', 'data-wa':'time', onchange:()=>draw(true) });
  const reference = el('select', { 'aria-label':'Compare total military strength with', 'data-wa':'reference',
    onchange:()=>{settings.reference=reference.value; save(); draw(false);} });
  const compare = () => settings.reference === 'pin' && settings.pin ? settings.pin : references[Number(settings.reference)] ?? references[1];
  const brief = el('span', { class:'wa-meter' });
  const smallMeter = el('span', { class:'wa-meter' });
  const briefing = el('div', { class:'wa-balance' });
  const meter = (node: HTMLElement, a: number, b: number) => {
    node.style.setProperty('--split', (a+b ? 100*a/(a+b) : 50)+'%');
    node.classList.toggle('wa-empty',a+b===0);
  };
  const strip = el('button', { type:'button', class:'wa-strip', 'data-action':'war-assets', 'aria-haspopup':'dialog',
    onclick:()=>{ refresh(true); dialog.showModal(); dialog.scrollTop=0; } });
  const build = (side: AssetSide) => {
    const score = el('div', { class:'wa-score', 'data-wa':'score-'+side });
    const relative = el('span', { class:'wa-ratio', 'data-wa':'ratio-'+side });
    const roster = el('div', { class:'wa-roster' });
    const pct = el('output', {}, '50%');
    const slider = el('input', { type:'range', min:50, max:100, step:1, value:50, 'data-wa':'readiness-'+side,
      'aria-label':'Galactic readiness for side '+side,
      oninput:()=>{ settings[side]=slider.valueAsNumber; changed=true; draw(false); }, onchange:save });
    const pin = el('button', { class:'btn small', 'data-wa':'pin-'+side,
      title:'Save this force’s total military strength as your comparison, even when you load another preset.',
      onclick:()=>{
        const sum = current(side);
        if (!sum.tms) return;
        const name = sum.fleets[0].name.slice(0,32)+(sum.fleets.length>1?' + allies':'');
        settings.pin={name, tms:sum.tms}; settings.reference='pin'; options(); save(); draw(false);
      } },'Pin '+side);
    const card = el('section', { class:'wa-side wa-'+side }, [
      el('div', { class:'wa-head' }, [el('h3',{},side==='A'?'A  /  Player':'B  /  Opponent'), pin]),
      score,
      el('label', { class:'wa-slider' }, ['Readiness',slider,pct]),
      relative,roster,
    ]);
    return {card,pct,slider,score,relative,roster,pin};
  };
  const cards = { A:build('A'), B:build('B') };
  const forget = el('button', {class:'btn small', 'data-wa':'forget', onclick:()=>{
    delete settings.pin; if (settings.reference==='pin') settings.reference='1'; options(); save(); draw(false);
  }},'Clear pin');
  const dialog = el('dialog', { class:'wa-room', 'aria-labelledby':'wa-title' }, [
    el('div',{class:'wa-head'},[
      el('div',{}, [el('small',{},'FLEET INTELLIGENCE   /   APEX ESTIMATES'),el('h2',{id:'wa-title'},'War assets')]),
      el('button',{class:'btn small','data-wa':'close',onclick:()=>dialog.close()},'Back to fleets  ×'),
    ]),
    el('div',{class:'wa-options'},[
      el('label',{},['Include',time]),
      el('label',{},['Compare TMS',reference]), forget,
    ]),
    el('div',{class:'wa-columns'},[cards.A.card,cards.B.card]),
    el('div',{class:'wa-comparison'},[brief,briefing]),
    el('footer',{},[
      el('strong',{},'Total Military Strength (TMS) × readiness = Effective Military Strength (EMS). '),
      'Readiness is a planning control only. Use 100% to compare full strength.',
      el('details',{},[el('summary',{},'How the estimates work'),
        el('p',{},'Original ME3 campaign values include strategic contributions. APEX scores hulls by catalogue power on one scale across universes. The Destiny Ascension sets the scale at 70 for 1,100 power. A named campaign asset can be worth much more than a single hull.'),
        el('p',{},'Launched fighters on the roster count individually. Assets include the carrying ship once, with no extra credit for future launches. Upgrades, plot armour, combat losses and tactics are outside this estimate. Values round only for display.'),
        el('p',{},'Pin a side to compare its total with another preset. The pin and your readiness settings stay on this device.'),
      ]),
    ]),
  ]);
  function options() {
    reference.replaceChildren(...references.map((r,i)=>el('option',{value:String(i)},'ME3 · '+r.name+' · '+r.tms)),
      ...(settings.pin ? [el('option',{value:'pin'},'Pinned · '+settings.pin.name+' · '+assetNumber(settings.pin.tms))] : []));
    reference.value = settings.reference;
    forget.hidden = !settings.pin;
  }
  function current(side: AssetSide) { return assessment(assets[side],settings[side], Number(time.value || Infinity)); }
  function draw(rebuild:boolean) {
    const a = current('A'), b = current('B');
    const ref = compare();
    const full = (side:AssetSide) => assessment(assets[side],settings[side]);
    const x=full('A'), y=full('B');
    const score = (s:AssetSide,n:typeof a)=>el('span',{class:'wa-'+s,'data-wa':'total-'+s},[
      s+'  ',el('b',{},assetNumber(n.ems)+' EMS'), el('small',{},'  /  '+assetNumber(n.tms)+' TMS  ·  '+n.ready+'%'),
    ]);
    strip.replaceChildren(el('strong',{},'War assets'),score('A',x),smallMeter,score('B',y),el('strong',{},'Compare  ↗'));
    strip.title='APEX estimates including scheduled fleets. Open to compare with original ME3 assets and adjust readiness.';
    meter(smallMeter,x.ems,y.ems);
    meter(brief,a.ems,b.ems);
    briefing.textContent = (a.ems===b.ems ? (a.ems ? 'Equal EMS' : 'No assets in theatre') :
      (a.ems>b.ems?'Side A':'Side B')+' leads by '+assetNumber(Math.abs(a.ems-b.ems))+' EMS')+
      '   ·   '+assetNumber(a.count+b.count)+(a.count+b.count===1?' hull':' hulls');
    for (const side of sides) {
      const n=side==='A'?a:b, card=cards[side];
      card.pct.textContent=n.ready+'%'; card.slider.value=String(n.ready); card.pin.disabled=!n.tms;
      card.score.replaceChildren(el('strong',{},assetNumber(n.ems)),el('span',{},'EMS'),el('b',{},assetNumber(n.tms)+' TMS'));
      card.relative.replaceChildren(assetNumber(n.count)+(n.count===1?' hull':' hulls')+'  ·  ', el('b',{},ratio(n.tms/ref.tms)), ' '+ref.name+' TMS');
      if (rebuild) card.roster.replaceChildren(...(n.fleets.length ? n.fleets.map(breakdown) : [el('small',{},'No arrivals in this interval.')]));
    }
  }
  function refresh(opening=false) {
    for (const s of sides) assets[s]=fleetAssets(read(),s);
    const moments = [...new Set([...assets.A,...assets.B].map(f=>f.time).filter(t=>t>0))].sort((a,b)=>a-b);
    time.replaceChildren(el('option',{value:'Infinity'},'All committed forces'),
      ...(moments.length?[el('option',{value:'0'},'At launch'),...moments.map(t=>el('option',{value:String(t)},'By T+'+t+'s'))]:[]));
    time.disabled=!moments.length;
    draw(opening || dialog.open);
  }
  dialog.addEventListener('close',()=>{ cards.A.roster.replaceChildren(); cards.B.roster.replaceChildren(); });
  dialog.addEventListener('keydown',e=>e.stopPropagation());
  dialog.addEventListener('click',e=>{
    if(e.target!==dialog)return;
    const r=dialog.getBoundingClientRect();
    if(e.clientX<r.left||e.clientX>r.right||e.clientY<r.top||e.clientY>r.bottom)dialog.close();
  });
  options();
  void storage.get<Settings|undefined>(key,undefined).then(stored=>{
    if(changed||!stored)return;
    settings={A:readiness(stored.A),B:readiness(stored.B),reference:'1'};
    if(stored.pin&&Number.isFinite(stored.pin.tms)&&stored.pin.tms>0&&typeof stored.pin.name==='string') settings.pin=stored.pin;
    if((stored.reference==='pin'&&settings.pin)||references.some((_,i)=>stored.reference===String(i)))settings.reference=stored.reference;
    options(); draw(false);
  });
  return { strip, dialog, refresh };
}
