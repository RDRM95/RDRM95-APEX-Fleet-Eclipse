import { APEX_CAMPAIGN, buildApexOperation } from '@/scenarios/apexCampaign';
import { buildCustomBattle, type CustomFleetInput } from '@/scenarios';
import { LOCATIONS, type LocationId } from '@/rendering/locations';
import type { BattleConfig } from '@/simulation/types';

export const PROLOGUE = 'Eden Prime, 1800s CE. Javik wakes alone. For three centuries he reconstructs the routes the Reapers took through his empire. In 2183 he hands the Alliance a map of the first places to go dark.';
export const PREMISE = 'An APEX alternate history. Javik survives into 2186. Each fleet keeps its own command, shipyards and rendezvous codes. The galaxy will have to win without the Crucible.';
export interface Chapter {
  id:string; name:string; year:string; place:LocationId; seconds:number;
  sector:string; line:string; focus:string[]; opening:'limb'|'bow'|'crane'|'trail'|'landmark';
}
type Group = CustomFleetInput & {id:string};
function force(id:string, name:string, faction:Group['faction'], formation:Group['formation'], counts:Group['counts'], arrivalTime=0):Group {
  return {id,name,faction,formation,counts,arrivalTime};
}
interface Engagement { id:string; name:string; year:string; place:LocationId; km:number; allies:Group[]; opposition:Group[]; objective:string }

// Three new engagements between the chapters of the existing war. These are
// live deployments. No cinematic duplicates, unkillable extras or fake kills.
const additional:Engagement[]=[
  {id:'mars',name:'The Last Copy',year:'2186',place:'mars_orbit',km:98,
    objective:'Keep the archive route open until the escort can reinforce the Mars garrison.',
    allies:[
      force('archive','Polar archive guard','alliance','defensive_screen',{alliance_orbital_station:1,alliance_defence_platform:5,alliance_cruiser:5,alliance_frigate:12,alliance_fighter:12}),
      force('courier','Archive courier escort','alliance','echelon',{normandy_sr2:1,alliance_frigate_thanix:8,alliance_cruiser:5},8),
      force('red','Third Fleet · Mars','alliance','line_abreast',{alliance_dreadnought:4,alliance_cruiser:14,alliance_frigate:21},23)],
    opposition:[force('cutoff','Archive interdiction','reaper','pincer',{reaper_capital:2,reaper_destroyer:16})]},
  {id:'menae',name:'In the Shadow of Palaven',year:'2186',place:'menae_orbit',km:88,
    objective:'Hold the approach to Menae and break the pursuit with the relief squadron.',
    allies:[
      force('watch','Menae watch','turian','dispersed',{turian_dreadnought:3,turian_cruiser:11,turian_frigate:28}),
      force('wing','Emergency flight','alliance','echelon',{alliance_carrier:1,alliance_fighter:16,alliance_frigate:11},7),
      force('eclipse','Seventh Fleet · relief','turian','strike_wedge',{turian_dreadnought:9,turian_cruiser:24,turian_frigate:24},22)],
    opposition:[force('cordon','Lunar cordon','reaper','line_abreast',{reaper_capital:4,reaper_destroyer:31})]},
  {id:'muster',name:'The Fleets Arrive',year:'2195',place:'earth_orbit',km:116,
    objective:'Break the advance screen over Earth. Allied ships will cover the outbound routes before Harbinger commits the main force.',
    allies:[
      force('picket','Luna watch','alliance','defensive_screen',{alliance_orbital_station:2,alliance_defence_platform:8,alliance_torpedo_platform:4,alliance_frigate:15,alliance_cruiser:4,alliance_fighter:12}),
      force('spear','Sword · vanguard','alliance','strike_wedge',{normandy_sr2:1,alliance_cruiser:10,alliance_frigate_thanix:24},5),
      force('hierarchy','Seventh Fleet','turian','echelon',{turian_dreadnought:10,turian_cruiser:26,turian_frigate:50},11),
      force('union','First Fleet','salarian','dispersed',{salarian_dreadnought:3,salarian_cruiser:14,salarian_frigate:29},16),
      force('migrant','Heavy Fleet','quarian','defensive_screen',{quarian_heavy:10,quarian_cruiser:25,quarian_frigate:43},21),
      force('consensus','Consensus','geth','line_abreast',{geth_dreadnought:5,geth_cruiser:24,geth_frigate:48},25),
      force('ascension','Asari Second Fleet','asari','carrier_shell',{destiny_ascension:1,asari_dreadnought:6,asari_cruiser:20,asari_frigate:36},31),
      force('shield','Shield · Alliance line','alliance','line_abreast',{alliance_titan:1,alliance_dreadnought:11,alliance_carrier:2,alliance_cruiser:22,alliance_frigate:42},39)],
    opposition:[
      force('probe','Invasion screen','reaper','pincer',{reaper_capital:10,reaper_destroyer:61}),
      force('claw','Counterstroke','reaper','capital_column',{reaper_capital:9,reaper_destroyer:35},49)]},
];

function chapter(id:string, seconds:number, opening:Chapter['opening'], line:string, ...focus:string[]):Chapter {
  const extra=additional.find(op=>op.id===id);
  const op=APEX_CAMPAIGN.find(o=>o.id===id);
  if (!extra&&!op) throw Error('Missing chapter '+id);
  const place=extra?.place ?? (id==='arcturus'?'arcturus':op!.location);
  const sector=(id==='bahak'||place==='deep_space')?op!.sector:LOCATIONS[place].name+'  ·  '+LOCATIONS[place].system;
  return {id,sector,name:extra?.name??op!.name,year:extra?.year??op!.era.slice(0,4),place,seconds,opening,line,focus};
}

export const CHAPTERS:readonly Chapter[]=[
  chapter('citadel',57,'landmark','Javik warned that the first strike would take the seat of government. The Fifth Fleet has standing orders to fight even if the Council falls silent.','destiny_ascension','sovereign','alliance_normandy_sr1'),
  chapter('omega-four',49,'trail','A transponder comes back from the far side of Omega 4. Normandy follows it into the wreck field. The Black Fleet keeps a passage open behind her.','normandy_sr2','collector_cruiser','cerberus_nemesis'),
  chapter('bahak',27.5,'limb','The last ship has cleared Aratoht. Object Rho and EDI agree on a two-second window. The asteroid must hit after the vanguard leaves FTL and before it takes the relay.'),
  chapter('kharshan',58,'limb','Alpha cost the Reapers a quarter of their armada. The Batarians spent the six months it bought laying out fallback lanes. Now the survivors are here.','alliance_aegis_command','reaper_capital','cerberus_omaha'),
  chapter('arcturus',96,'landmark','Parliament has evacuated. The station is still broadcasting the coordinates of every surviving yard. The guns need to hold until the Black Fleet jumps.','alliance_orbital_station','alliance_omaha','cerberus_dreadnought'),
  chapter('first-sol',67,'limb','Ninety-one Reapers reach Earth. Three hundred ships stand between them and the evacuation lanes. The old war record lists a hundred and twenty-one survivors.','alliance_valkyrie','reaper_capital','alliance_omaha'),
  chapter('mars',51,'bow','One copy of the Prothean route archive is trapped below the polar ice. Normandy’s escort must get it off Mars before the next pass.','alliance_orbital_station','normandy_sr2','alliance_dreadnought'),
  chapter('palaven',107,'limb','The turian line is still visible from the burning cities. Sol can finally spare ships to fight beside it.','turian_dreadnought','reaper_destroyer','alliance_aegis_command'),
  chapter('menae',48,'landmark','Palaven fills the sky over Menae. A scattered watch holds the moon long enough for the carrier wing to mark a way through.','turian_cruiser','alliance_fighter','turian_dreadnought'),
  chapter('rannoch',69,'limb','The Migrant Fleet transmits its formation to the geth. For the first time in three centuries both sides are defending the same sky.','quarian_liveship','geth_dreadnought','quarian_heavy'),
  chapter('horizon',44,'bow','A Reaper transport is coming down the colony’s approach lane. Horizon Guard breaks cover before the first landing.','reaper_transport','alliance_frigate_javelin','reaper_processor'),
  chapter('thessia',130,'limb','A gap opens above the evacuation corridor. The Ascension turns into it. The salarians arrive first. The Alliance is still two jumps out.','destiny_ascension','salarian_dreadnought','alliance_aegis_command'),
  chapter('omega',76,'crane','Ships that once paid to cross the Terminus routes are holding them open for free. The Compact has one minute to hold the line alone.','compact_siege','reaper_capital','cerberus_atlas'),
  chapter('titan-line',83,'bow','The crews of the new Titans have trained for this crossing since Arcturus. Today the Reapers bring a line of capitals to meet them.','alliance_titan','turian_imperator','alliance_agincourt'),
  chapter('klendagon',81,'crane','The Black Fleet has spent years studying a scar on a distant planet. A prototype leaves its cradle for the first time. The pursuit column is already in range.','cerberus_klendagon','reaper_capital','cerberus_atlas'),
  chapter('utah',61,'trail','The first warning came from Eden Prime. Three generations of Normandy return to intercept the patrol following the signal home.','utah_sr4','normandy_sr2','normandy_sr3'),
  chapter('charon',82,'landmark','Traffic at Charon stops. The picket finds fresh drive wakes on every inbound lane. Beyond them the Reapers have abandoned entire fronts.','alliance_escort_carrier','reaper_capital','cerberus_carrier'),
  chapter('muster',66,'limb','A lone watch holds the Moon’s approach. One by one, six powers answer Sol. Together they must clear the outer screen before the main invasion reaches Earth.','alliance_orbital_station','normandy_sr2','destiny_ascension','alliance_titan'),
  chapter('second-earth',148,'limb','Harbinger’s last viable projection requires the destruction of the Alliance fleet at any cost. The allies hold the outer routes. In Earth orbit, Sol and the Black Fleet must win by conventional force.','alliance_titan','alliance_valkyrie','cerberus_klendagon','harbinger'),
];

export const findChapter=(id:string)=>CHAPTERS.find(c=>c.id===id)??CHAPTERS[CHAPTERS.length-2];
export const nextChapter=(id:string)=>CHAPTERS[CHAPTERS.findIndex(c=>c.id===id)+1];
export const numberOf=(id:string)=>String(1+CHAPTERS.findIndex(c=>c.id===id)).padStart(2,'0');

export function buildChapter(chapter:Chapter, seed:number):BattleConfig {
  const {id,place}=chapter;
  const e=additional.find(o=>o.id===id);
  if(id==='bahak') throw Error('Use the timed Bahak event');
  let config:BattleConfig;
  if (e) {
    const [sideA,...extraA]=e.allies, [sideB,...extraB]=e.opposition;
    config=buildCustomBattle({seed,startingDistanceKm:e.km,environment:LOCATIONS[place].environment,
      theatreLayout:'three_dimensional',rulesId:'prime_apex',ftlTransit:true,maxDuration:480,
      sideA,sideB,extraA,extraB});
    const list=[sideA,sideB,...extraA,...extraB];
    config.fleets.forEach((f,i)=>{ f.id=list[i].id; });
    Object.assign(config,{id:'apex-'+id+'-'+seed,scenarioId:'apex-'+id,alternateHistory:true,name:e.name,objective:e.objective});
  } else config=buildApexOperation(id,seed);
  config.worldState={...config.worldState,orbitalLocation:place,refuseChapter:id};
  if(['muster','arcturus','mars','second-earth'].includes(id))config.worldState.defence_grid='orbital';
  return config;
}
