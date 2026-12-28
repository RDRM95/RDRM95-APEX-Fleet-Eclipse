import { v3 } from '@/core/vec3';
import type { ScenarioDef } from './index';
import type { FleetSpec } from '@/simulation/types';
import { LAST_LIFT } from '@/simulation/vancouver';

const objective = 'Keep the harbour open until the last evacuation flight clears at 01:30. Stop the walkers before they reach the terminal.';
export const vancouver: ScenarioDef = {
  id:'vancouver', name:'Vancouver • Last flight', subtitle:'Earth  /  Burrard Inlet  /  Surface battle',
  environment:'earth_orbit', recommendedRules:['canon_me3','prime_apex'], objective, maxDuration:LAST_LIFT,
  description:'The last three flights are lifting out of the harbour. The Alliance screen is all that remains between the evacuation terminal and the machines coming through the inlet.',
  briefing:[
    'Hold the waterfront for 90 seconds. Your fleet starts under orders to engage. Select a walker and focus your fleet on it to stop the advance.',
    'Switch between Harbour, Street and Air to see the three departures. Open Panels for fleet orders. Select an alternate timeline for the optional SSV Omaha escort.',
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
    if(ws.assault!=='air') fleets.push({
      id:'van-ground', techOverride:{fireRate:.47}, name:'Harbour walkers', faction:'reaper', side:'B', oculus:0, formation:'line_abreast',
      position:v3(0,1,4.5),heading:v3(0,0,-1),
      ships:[{classId:'reaper_capital',count:1},{classId:'reaper_destroyer',count:ws.assault==='ground'?8:6}],
    });
    if(ws.assault!=='ground') fleets.push({
      id:'van-sky', techOverride:{fireRate:.66}, name:'Inlet descent', faction:'reaper', side:'B', oculus:0, formation:'strike_wedge',
      position:v3(0,8,14),heading:v3(0,0,-1),
      ships:[{classId:'reaper_capital',count:ws.assault==='air'?2:1},{classId:'reaper_destroyer',count:ws.assault==='air'?10:5}],
    });
    return {id:'vancouver-'+rules.id+'-'+seed, name:'Vancouver • Last flight',scenarioId:'vancouver',seed,rules,
      fleets,environment:'earth_orbit',maxDuration:LAST_LIFT,objective,perspectiveSide:'A',
      worldState:{...ws, surface_site:'vancouver',theatre_layout:'legacy_plane',timeLimit:'on'}};
  },
};
