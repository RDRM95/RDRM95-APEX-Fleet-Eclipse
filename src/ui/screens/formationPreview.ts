import { el } from '../dom';
import { countsForFaction, type CustomFleetInput } from '@/scenarios';
import { SHIP_CLASSES } from '@/data/ships';
import { BATTLESPACE_SCALE } from '@/simulation/constants';
import { isSurfaceGun, surfaceSites, battleSurface } from '@/simulation/surface';
import { hullRadius } from '@/simulation/slotClearance';
import { gridExtent, isFixedDefence, orbitalSlots } from '@/simulation/defence';
import { assignSlots, fleetSlotSeed, type SlotShip } from '@/simulation/formations';
import { FORMATION_LABELS, FORMATION_SPACING, type FormationSpacing, type FormationType } from '@/simulation/types';
import type { Vec3 } from '@/core/vec3';
import './formationPreview.css';

export const FORMATION_GUIDE: Record<FormationType, string> = {
  line_abreast: 'Spread across a broad front, with lighter hulls ahead.',
  defensive_screen: 'Arc escorts around a sheltered capital line.',
  strike_wedge: 'Concentrate the fleet behind a leading heavy hull.',
  capital_column: 'Lead with heavy ships in file, with escorts on both sides.',
  fighter_screen: 'Send deployed fighters ahead in a wide intercept arc.',
  dispersed: 'Scatter groups in depth to spread incoming fire.',
  pincer: 'Advance both flanks and keep the centre in reserve.',
  carrier_shell: 'Keep carriers inside two rings of escorts at different heights.',
  wall: 'Stack three vertical ranks behind a flat picket line.',
  globe: 'Wrap the command ships in concentric patrol shells.',
  crescent: 'Form a continuous arc with the escorts on its leading horns.',
  echelon: 'Step up across the line, with one flank in the lead.',
};

const dots = [
  { colour: '#88b4d7', radius: 1.2 },
  { colour: '#60eaff', radius: 2.2 },
  { colour: '#ffce83', radius: 3.2 },
  { colour: '#fff', radius: 3.3 },
];

/** The ordered layout before the approach tightens the screen. Keep the
 * preview local to the card, independent of the rest of the battlefield. */
function project(fleet: CustomFleetInput, seed: number, orbital:boolean, layout:string) {
  const counts = countsForFaction(fleet.counts, fleet.faction);
  const total = Object.values(counts).reduce((a,b)=>a+b,0);
  // Editing a huge count should never allocate that many DOM nodes or
  // freeze setup. Above two full benchmark battles, show a labelled sample.
  const share = total > 25_000 ? 25_000 / total : 1;
  const ships: SlotShip[] = [];
  for (const [classId, count] of Object.entries(counts)) {
    const def = SHIP_CLASSES[classId];
    const n = Math.max(1, Math.round(count * share));
    for (let i=0; i<n; i++) ships.push({ id: String(ships.length), classId, role: def.role, lengthKm: def.lengthM.value / 1000 });
  }
  const slots = assignSlots(ships, fleet.formation, seed, fleet.spacing);
  // Match the local defence arc. Final depth can be compressed by the
  // opposing line and allied fleet clearance when the battle starts.
  if (orbital) {
    const posts=ships.filter(s=>isFixedDefence(s.classId!)&&!isSurfaceGun(s.classId!)).map(s=>({
      id:s.id, radiusKm:hullRadius(s.lengthKm), pos:slots.get(s.id)!,
    }));
    if (posts.length>1) {
      const rear=posts[0].pos.z;
      const { pitch, thickness }=gridExtent(posts.length, posts.reduce((r,p)=>Math.max(r,p.radiusKm),0)*1.1);
      const front=rear+thickness;
      for (const [s,p] of orbitalSlots(posts,{x:0,y:0,z:1},pitch,rear,front)) slots.set(s.id,p);
    }
  }
  if (layout) {
    const guns = ships.filter(s => isSurfaceGun(s.classId!));
    const surface = battleSurface({environment:'deep_space',scenarioId:'custom',worldState:{orbitalLocation:'luna_orbit',luna_layout:layout}})!;
    const sites = surfaceSites(guns.length,{x:0,y:0,z:1},surface);
    guns.forEach((s,i)=>slots.set(s.id,sites[i]));
  }
  const groups: Vec3[][] = dots.map(() => []);
  for (const ship of ships) {
    const marker = isFixedDefence(ship.classId!) ? 3 : ship.role === 'fighter' ? 0
      : ship.role === 'carrier' || ship.role === 'dreadnought' || ship.role === 'reaper_capital' ? 2 : 1;
    groups[marker].push(slots.get(ship.id)!);
  }
  return { groups, sample: share < 1, count: ships.length };
}

function draw(canvas: HTMLCanvasElement, chart: ReturnType<typeof project>, aft: boolean, spacing: FormationSpacing) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  const w=200, h=110;
  ctx.setTransform(canvas.width/w,0,0,canvas.height/h,0,0);
  ctx.clearRect(0,0,w,h);
  if (!chart.count) return 'No ships assigned';
  const vertical = aft ? 'y' : 'z';
  let l=Infinity,r=-Infinity,t=-Infinity,b=Infinity;
  for (const group of chart.groups) for (const p of group) {
    l=Math.min(l,p.x); r=Math.max(r,p.x); b=Math.min(b,p[vertical]); t=Math.max(t,p[vertical]);
  }
  const cx=(l+r)/2, cy=(t+b)/2, sx=r-l, sy=t-b;
  // Keep the same projection as the spacing changes. A wider formation
  // actually spreads on the plot instead of being scaled back to its old size.
  const zoom = Math.min((w-16)/Math.max(5,sx), (h-15)/Math.max(3,sy)) * FORMATION_SPACING[spacing]/1.4;
  const shrink = chart.count < 80 ? 1.2 : chart.count < 800 ? .84 : .48;
  chart.groups.forEach((group,j)=>{
    const size = Math.max(.72, dots[j].radius * shrink);
    ctx.fillStyle=dots[j].colour;
    ctx.beginPath();
    for(const p of group) {
      const x = w*.5 + (p.x - cx)*zoom, y = h*.5 - (p[vertical] - cy)*zoom;
      if(j===3) ctx.rect(x-size,y-size,2*size,2*size);
      else if (aft || chart.count>180) {
        ctx.moveTo(x+size,y);
        ctx.arc(x,y,size,0,2*Math.PI);
      } else {
        ctx.moveTo(x,y-size*1.45);
        ctx.lineTo(x+size,y+size);
        ctx.lineTo(x,y+size*.56);
        ctx.lineTo(x-size,y+size);
        ctx.closePath();
      }
    }
    ctx.fill();
  });
  const km=(d:number)=>(d/BATTLESPACE_SCALE).toFixed(d<40?1:0);
  return chart.sample ? 'Sampled layout' : chart.count===1 ? 'One station' : km(sx)+' × '+km(sy)+' km';
}

export function formationPreview(fleet: CustomFleetInput, key: string, readSeed: ()=>number, readOrbital=()=>false, readLayout:()=>string=()=> '') {
  const fleetId='custom-'+key.replace('side','').toLowerCase();
  const canvas=el('canvas',{width:600,height:330,'aria-hidden':'true'});
  const readout=el('span',{class:'formation-view'});
  const extent=el('span',{class:'formation-span'});
  const caption=el('span',{class:'formation-caption','aria-live':'polite'});
  let aft=false, chart:ReturnType<typeof project>|undefined;
  const display=()=>{
    readout.textContent=aft?'Aft view':'Plan ↑';
    if(chart) extent.textContent=draw(canvas,chart,aft,fleet.spacing ?? 'standard');
  };
  const chartButton=el('button',{
    type:'button',class:'formation-chart','data-view':key,
    'aria-label':'Switch between plan and aft views of assigned stations',
    title:'Switch plan / aft. Gold marks heavy hulls, cyan escorts, blue fighters and white squares fixed stations. The screen tightens on approach.',
    onclick:()=>{aft=!aft; display();},
  },[canvas,el('span',{class:'formation-line'},[readout,extent])]);
  const select=el('select',{'data-formation':key}, (Object.keys(FORMATION_LABELS) as FormationType[]).map(id=>
    el('option',{value:id,selected:id===fleet.formation,title:FORMATION_GUIDE[id]},FORMATION_LABELS[id])));
  const field=el('label',{class:'field',style:{flex:'1'}},['Formation',select]);
  const spacing=el('div',{class:'formation-spacing',role:'group','aria-label':'Formation spacing'});
  const buttons=(['close','standard','wide'] as const).map((mode,i)=> {
    const button=el('button',{class:'btn small',type:'button','data-spacing':key+'-'+mode,
      title:Math.round(FORMATION_SPACING[mode]*100)+'% station spacing. Ships always keep physical clearance.',
      onclick:()=>{fleet.spacing=mode; refresh();},
    },['Close','Standard','Wide'][i]);
    spacing.append(button);
    return {button,mode};
  });
  const panel=el('div',{class:'formation-preview','data-layout':key},[
    chartButton,el('div',{class:'formation-hint'},[caption,spacing]),
  ]);
  let pending=0, previous='';
  const refresh=()=>{
    const seed=fleetSlotSeed(readSeed(),fleetId);
    const orbital=readOrbital(), layout=readLayout();
    const signature=JSON.stringify([seed,fleet.formation,fleet.spacing,fleet.counts,orbital,layout]);
    if(signature===previous) return;
    previous=signature;
    caption.textContent=FORMATION_GUIDE[fleet.formation];
    for(const {button,mode} of buttons) button.setAttribute('aria-pressed',String((fleet.spacing??'standard')===mode));
    window.clearTimeout(pending);
    pending=window.setTimeout(()=>{
      if(!panel.isConnected) return;
      chart=project(fleet,seed,orbital,layout);
      if (orbital && chart.groups[3].length>1) caption.textContent='Defence sectors ahead of the fleet: guns ring each station, torpedoes stand forward. Switch views to see height.';
      display();
    },65);
  };
  select.onchange=()=>{fleet.formation=select.value as FormationType; refresh();};
  refresh();
  return {field,panel,refresh};
}
