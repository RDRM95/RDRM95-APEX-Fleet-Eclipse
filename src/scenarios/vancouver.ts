import { district, DISTRICTS, infantryFleet } from '@/simulation/sectorDefence';
import { v3 } from '@/core/vec3';
import type { ScenarioDef } from './index';
import type { FleetSpec } from '@/simulation/types';
import { CITY_SITES, LAST_LIFT } from '@/simulation/vancouver';
import { allowedGarrison, homeGuardFleets } from '@/simulation/homeGuard';

const objective = 'Keep the harbour open until the last evacuation flight clears at 01:30. Stop the walkers before they reach the terminal.';
export const vancouver: ScenarioDef = {
  id:'vancouver', name:'Vancouver • Last flight', subtitle:'Earth  /  Burrard Inlet  /  Surface battle',
  environment:'earth_orbit', recommendedRules:['canon_me3','prime_apex'], objective, maxDuration:LAST_LIFT,
  description:'The last three flights are lifting out of the harbour. Reapers have breached the perimeter. The harbour is Vancouver’s last way out.',
  briefing:[
    'Hold for 90 seconds. Keep a mobile escort alive and stop walkers before they reach the gate. The capital hits harder here. Destroyers can outrun it.',
    'Open Panels to command the fleet. District follows a walker and Battery cycles through live towers when available. Alternate timelines can bring SSV Omaha.',
  ],
  worldState:[
    {id:'assault', label:'Reaper formation', kind:'extrapolation', default:'mixed',
      description:'Choose how the Reapers enter Vancouver.', choices:[
        {id:'mixed',label:'Combined assault',description:'A walking capital and six destroyers advance beneath a second airborne formation.'},
        {id:'ground',label:'Ground Reapers',description:'A capital and eight destroyers walk the inlet. No airborne Reapers.'},
        {id:'air',label:'Air assault',description:'Two capitals and a destroyer screen over the skyline. Hold your fleet together until the last departure.'},
      ]},
    {id:'guard',label:'Alliance strength',kind:'player_dependent',default:'line', description:'Available escorts.',choices:[
      {id:'light',label:'Rear guard',description:'Two dreadnoughts and a reduced escort.'},
      {id:'line',label:'Harbour guard',description:'Five dreadnoughts and their escorts.'},
      {id:'relief',label:'Reinforced',description:'Additional cruisers and two more dreadnoughts.'},
    ]},
    {id:'batteries',label:'Planetary defence guns',kind:'extrapolation',default:'ring',description:'City defences.',choices:[
      {id:'ring',label:'Aurora network · 4 guns',description:'Four fortified towers cover the harbour and outer districts.'},
      {id:'pair',label:'Waterfront · 2 guns',description:'Only the two waterfront guns remain online.'},
      {id:'off',label:'Grid offline',description:'The Aurora towers are offline.'},
    ]},
    {id:'garrison',label:'Ground forces',kind:'extrapolation',default:'off',description:'Alliance support along the waterfront. Strict lore disables ground forces.',choices:[
      {id:'off',label:'No ground forces',description:'Leave the streets clear of Alliance units.'},
      {id:'guard',label:'Home Guard · 12 units',description:'Six hover armour units patrol the waterfront with four bastions and two mass field artillery posts.'},
      {id:'apex',label:'APEX · 16 units (AU)',description:'Add two ME-field silos and two HADES launchers to the Home Guard. Canon timelines retain the regular guard.'},
    ]},
    {id:'district',label:'Fortify sector',kind:'extrapolation',default:'off',
      description:'Six four-person teams with field cover and 2.4 km accelerators.',choices:[
        {id:'off',label:'No infantry',description:'Leave the avenues open.'},
        ...Object.entries(DISTRICTS).map(([id,d])=>({id,label:d.name+' · 6 squads',description:d.description}))
      ]},
    {id:'flagship',label:'Escort flagship',kind:'au',default:'standard',description:'Alternate timeline support.',choices:[
      {id:'standard',label:'Standard escort',description:'Keep the regular Alliance dreadnoughts.'},
      {id:'omaha',label:'SSV Omaha · Nuclear support',description:'Replace one dreadnought with the Omaha and its nuclear battery.'},
    ]},
  ],
  build(rules,seed,ws) {
    const n = ws.guard === 'light' ? 2 : ws.guard === 'relief' ? 7 : 5;
    const fleets:FleetSpec[] = [{
      id:'van-guard', name:'Pacific guard', faction:'alliance', side:'A', playerControlled:true,
      formation:'defensive_screen', position:v3(0,3.8,-11),heading:v3(0,0,1),
      ships:[{classId:'alliance_dreadnought',count:n},{classId:'alliance_cruiser',count:n+3},
        {classId:'alliance_frigate',count:n+4},{classId:'alliance_fighter',count:10}],
      initialOrder:{order:'attack', priority:'reaper_capitals'},
    }];
    if (ws.flagship === 'omaha' && rules.category !== 'canon' && !rules.strictLore) {
      fleets[0].ships[0].count--;
      fleets[0].ships.push({classId:'alliance_omaha',count:1});
    }
    const posts = rules.strictLore || ws.batteries === 'off' ? 0 : ws.batteries === 'pair' ? 2 : CITY_SITES.length;
    if (posts) fleets.push({
      id:'van-grid', name:'Aurora · City defence', faction:'alliance', side:'A', playerControlled:true,
      formation:'line_abreast', position:v3(0,0,0), heading:v3(0,0,1),
      ships:[{classId:'alliance_defence_platform',count:posts, names:CITY_SITES.slice(0,posts).map(p=>p.name)}],
      initialOrder:{order:'hold_formation',priority:'reaper_capitals'},
    });
    if(ws.assault!=='air') fleets.push({
      id:'van-ground', techOverride:{fireRate:.55}, name:'Harbour walkers', faction:'reaper', side:'B', oculus:0, formation:'line_abreast',
      position:v3(0,1,4.5),heading:v3(0,0,-1),
      ships:[{classId:'reaper_capital',count:1},{classId:'reaper_destroyer',count:ws.assault==='ground'?8:6}],
    });
    if(ws.assault!=='ground') fleets.push({
      id:'van-sky', techOverride:{fireRate:.69}, name:'Inlet descent', faction:'reaper', side:'B', oculus:0, formation:'strike_wedge',
      position:v3(0,8,14),heading:v3(0,0,-1),
      ships:[{classId:'reaper_capital',count:ws.assault==='air'?2:1},{classId:'reaper_destroyer',count:ws.assault==='air'?10:5}],
    });
    const garrison = allowedGarrison(ws.garrison, rules);
    fleets.push(...homeGuardFleets(garrison));
    const sector=rules.strictLore ? 'off' : district(ws.district);
    if (sector!=='off') fleets.push(infantryFleet(sector));
    return {id:'vancouver-'+rules.id+'-'+seed, name:'Vancouver • Last flight',scenarioId:'vancouver',seed,rules,
      fleets,environment:'earth_orbit',maxDuration:LAST_LIFT,objective,perspectiveSide:'A',
      worldState:{...ws, garrison,district:sector,surface_site:'vancouver',theatre_layout:'legacy_plane',timeLimit:'on'}};
  },
};
