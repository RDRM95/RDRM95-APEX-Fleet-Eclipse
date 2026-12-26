import { APEX_CAMPAIGN, buildApexOperation } from '@/scenarios/apexCampaign';
import { buildCustomBattle, type CustomFleetInput } from '@/scenarios';
import { LOCATIONS, type LocationId } from '@/rendering/locations';
import type { BattleConfig } from '@/simulation/types';

export const PROLOGUE = 'Eden Prime, 1800s CE. Javik wakes alone. For three centuries he reconstructs the routes the Reapers took through his empire. In 2183 he hands the Alliance a map of the first places to go dark.';
export const PREMISE = 'An APEX alternate history. Javik survives into 2186. Each fleet keeps its own command, shipyards and rendezvous codes. The galaxy will have to win without the Crucible.';
/** A shot the film takes at a set moment whatever the battle is doing. The
 * ship is still a live one, chosen at the cut from the fleet or class named. */
export interface Cue { at:number; angle:'reveal'|'bridge'|'fighter'|'wing'|'horizon'|'crane'|'profile'|'over'; hold:number; hero?:string; fleet?:string }
export interface Chapter {
  id:string; name:string; year:string; place:LocationId; seconds:number;
  sector:string; line:string; focus:string[]; opening:'limb'|'bow'|'crane'|'trail'|'landmark';
  /** Timed shots, in order. With a score the film also holds its shots longer until the first gun fires. */
  score?:readonly Cue[];
  /** A film of the commanders' plan: each move they order is named on screen and given a shot. */
  manoeuvres?:boolean;
}
// A sector is where a formation enters, in nominal kilometres: across the
// front, above the plane and along the axis between the two sides. The last
// two numbers turn its bows when it does not come in facing down that axis.
type Sector = [x:number,y:number,z:number,headingX?:number,headingZ?:number];
type Group = CustomFleetInput & {id:string; at?:Sector};
function force(id:string, name:string, faction:Group['faction'], formation:Group['formation'], counts:Group['counts'], arrivalTime=0, at?:Sector):Group {
  return {id,name,faction,formation,counts,arrivalTime,at};
}
interface Engagement { id:string; name:string; year:string; place:LocationId; km:number; allies:Group[]; opposition:Group[]; objective:string;
  /** Allied formations close up, so a frame holds a squadron and not one hull. */ tight?:boolean;
  /** The sectors only open the battle. After that the commanders have it, later waves included. */ free?:boolean }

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
  // The long cut. Nothing fires for two minutes: seven fleets take their
  // places across a front three times as wide as the short film's, then the
  // screen leaves FTL opposite every sector at once.
  {id:'armada',name:'The Line Over Earth',year:'2195',place:'earth_orbit',km:116,tight:true,
    objective:'Hold every sector of the line over Earth. No fleet is in reserve.',
    allies:[
      force('picket','Luna watch','alliance','defensive_screen',{alliance_orbital_station:2,alliance_defence_platform:8,alliance_torpedo_platform:4,alliance_frigate:15,alliance_cruiser:4,alliance_fighter:12}),
      force('spear','Sword · vanguard','alliance','strike_wedge',{normandy_sr2:1,alliance_cruiser:10,alliance_frigate_thanix:24},12,[-34,30,-66]),
      force('hierarchy','Seventh Fleet','turian','echelon',{turian_dreadnought:10,turian_cruiser:26,turian_frigate:50},23,[84,6,-62]),
      force('union','First Fleet','salarian','dispersed',{salarian_dreadnought:3,salarian_cruiser:14,salarian_frigate:29},33,[-132,34,-60]),
      force('migrant','Heavy Fleet','quarian','defensive_screen',{quarian_heavy:10,quarian_cruiser:25,quarian_frigate:43},43,[142,-30,-62]),
      force('consensus','Consensus','geth','line_abreast',{geth_dreadnought:5,geth_cruiser:24,geth_frigate:48},52,[-84,-36,-62]),
      force('ascension','Asari Second Fleet','asari','carrier_shell',{destiny_ascension:1,asari_dreadnought:6,asari_cruiser:20,asari_frigate:36},61,[36,44,-52]),
      force('shield','Shield · Alliance line','alliance','line_abreast',{alliance_titan:1,alliance_dreadnought:11,alliance_cruiser:22,alliance_frigate:42},71,[0,-14,-78]),
      force('wings','Fifth Fleet · carrier group','alliance','carrier_shell',{alliance_carrier:4,alliance_escort_carrier:2,alliance_frigate:12},112,[-12,54,-84])],
    opposition:[
      force('probe','Invasion screen','reaper','line_abreast',{reaper_capital:8,reaper_destroyer:36},102),
      force('probe-east','Invasion screen · east','reaper','pincer',{reaper_capital:7,reaper_destroyer:32},102,[112,-24,62]),
      force('probe-west','Invasion screen · west','reaper','pincer',{reaper_capital:7,reaper_destroyer:32},102,[-108,28,62]),
      force('maw','Counterstroke · centre','reaper','capital_column',{reaper_capital:12,reaper_destroyer:36},178,[8,12,70]),
      force('claw','Counterstroke · west','reaper','capital_column',{reaper_capital:10,reaper_destroyer:38},178,[-150,42,30,1,-.6]),
      force('talon','Counterstroke · east','reaper','capital_column',{reaper_capital:10,reaper_destroyer:38},178,[152,-40,30,-1,-.6])]},
  // The manoeuvre film: eight allied fleets against seven. Only the opening sectors are set. After that each side's
  // commander fights it: wings sent wide and turned in, a fleet held back and committed, spent fleets pulled out to
  // re-form. The Reapers' commander brings each of its waves out of FTL where it wants it. Allied waves arrive
  // behind their own line, as a player's do.
  {id:'surkesh',name:'Both Wings at Sur’Kesh',year:'2189',place:'surkesh_orbit',km:130,free:true,
    objective:'Fix the harvest fleet in front of Sur’Kesh and go round both ends of it. Keep a fleet back until the Reapers have used theirs.',
    allies:[
      force('third','Third Fleet · Union line','salarian','line_abreast',{salarian_dreadnought:5,salarian_cruiser:18,salarian_frigate:20},0,[-36,0,-65]),
      force('sixth','Sixth Fleet · Hierarchy','turian','echelon',{turian_dreadnought:6,turian_cruiser:18,turian_frigate:20},0,[44,-18,-65]),
      force('stg','Special Tasks Group','salarian','strike_wedge',{salarian_frigate:30},0,[-112,26,-68]),
      force('huntress','Huntress wing','asari','strike_wedge',{asari_frigate:28},0,[118,22,-68]),
      force('republics','Republic guard squadron','asari','defensive_screen',{asari_dreadnought:4,asari_cruiser:14,asari_frigate:10},0,[4,30,-102]),
      force('eighth','Eighth Fleet · Alliance','alliance','line_abreast',{alliance_dreadnought:8,alliance_cruiser:20,alliance_frigate:26},112),
      force('consensus','Consensus','geth','line_abreast',{geth_dreadnought:5,geth_cruiser:20,geth_frigate:30},180),
      force('patrol','Patrol Fleet','quarian','strike_wedge',{quarian_heavy:6,quarian_cruiser:16,quarian_frigate:24},240)],
    opposition:[
      force('harvest','Harvest fleet · centre','reaper','line_abreast',{reaper_capital:8,reaper_destroyer:24},0,[0,0,65]),
      force('harvest-east','Harvest fleet · east','reaper','line_abreast',{reaper_capital:6,reaper_destroyer:20},0,[78,-20,67]),
      force('harvest-west','Harvest fleet · west','reaper','line_abreast',{reaper_capital:6,reaper_destroyer:20},0,[-76,22,67]),
      force('harvest-rear','Harvest fleet · second line','reaper','capital_column',{reaper_capital:7,reaper_destroyer:20},0,[6,-28,110]),
      force('second-wave','Second harvest wave','reaper','capital_column',{reaper_capital:10,reaper_destroyer:26},100),
      force('third-wave','Third harvest wave','reaper','capital_column',{reaper_capital:13,reaper_destroyer:32},170),
      force('fourth-wave','Last harvest wave','reaper','capital_column',{reaper_capital:7,reaper_destroyer:20},225)]},
];

function chapter(id:string, seconds:number, opening:Chapter['opening'], line:string, ...focus:string[]):Chapter {
  const extra=additional.find(op=>op.id===id);
  const op=APEX_CAMPAIGN.find(o=>o.id===id);
  if (!extra&&!op) throw Error('Missing chapter '+id);
  const place=extra?.place ?? (id==='arcturus'?'arcturus':op!.location);
  const sector=(id==='bahak'||place==='deep_space')?op!.sector:LOCATIONS[place].name+'  ·  '+LOCATIONS[place].system;
  return {id,sector,name:extra?.name??op!.name,year:extra?.year??op!.era.slice(0,4),place,seconds,opening,line,focus};
}

const scored=(score:readonly Cue[],...rest:Parameters<typeof chapter>):Chapter=>({...chapter(...rest),score});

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

// Long films outside the nineteen chapters. Play all never enters them.
export const FEATURES:readonly Chapter[]=[
  scored([
    {at:80,angle:'reveal',hold:13,hero:'turian_dreadnought',fleet:'hierarchy'},
    {at:93,angle:'horizon',hold:4.5,hero:'alliance_orbital_station',fleet:'picket'},
    {at:97.5,angle:'bridge',hold:4.5,hero:'destiny_ascension',fleet:'ascension'},
    {at:107.2,angle:'bridge',hold:4.6,hero:'alliance_titan',fleet:'shield'},
    {at:116.4,angle:'fighter',hold:4.2,fleet:'wings'},
    {at:255,angle:'horizon',hold:7,hero:'alliance_orbital_station',fleet:'picket'},
  ],'armada',262,'limb','No one fires for two minutes. Seven fleets take their places over Earth, sector by sector, until the line runs from one horizon to the other. Then the screen arrives opposite all of them at once.','alliance_orbital_station','normandy_sr2','destiny_ascension','alliance_titan','alliance_carrier'),
  // 4:55, so that one recording holds all of it: a take ends at five minutes.
  {...scored([],'surkesh',295,'limb','Sur’Kesh has no wall to stand behind, so the Union does not plan to stand. Three fleets hold the harvest fleet in front of the planet. Two frigate groups go wide to come round both ends of it. Each side keeps a fleet back. Neither knows when the other will send it in.','salarian_dreadnought','turian_dreadnought','asari_frigate','reaper_capital'),manoeuvres:true},
];
const featured=(id:string)=>FEATURES.findIndex(c=>c.id===id);

export const findChapter=(id:string)=>CHAPTERS.find(c=>c.id===id)??FEATURES.find(c=>c.id===id)??CHAPTERS[CHAPTERS.length-2];
export const nextChapter=(id:string)=>featured(id)<0?CHAPTERS[CHAPTERS.findIndex(c=>c.id===id)+1]:undefined;
export const numberOf=(id:string)=>featured(id)<0?String(1+CHAPTERS.findIndex(c=>c.id===id)).padStart(2,'0'):'F'+(1+featured(id));

export function buildChapter(chapter:Chapter, seed:number):BattleConfig {
  const {id,place}=chapter;
  const e=additional.find(o=>o.id===id);
  if(id==='bahak') throw Error('Use the timed Bahak event');
  let config:BattleConfig;
  if (e) {
    const allies=e.tight?e.allies.map(f=>({...f,spacing:'close' as const})):e.allies;
    const [sideA,...extraA]=allies, [sideB,...extraB]=e.opposition;
    config=buildCustomBattle({seed,startingDistanceKm:e.km,environment:LOCATIONS[place].environment,
      theatreLayout:'three_dimensional',rulesId:'prime_apex',ftlTransit:true,maxDuration:480,
      sideA,sideB,extraA,extraB});
    const list=[sideA,sideB,...extraA,...extraB];
    config.fleets.forEach((f,i)=>{
      f.id=list[i].id;
      const at=list[i].at;
      if(!at)return;
      f.position={x:at[0],y:at[1],z:at[2]};
      if(at[3]!==undefined){const n=Math.hypot(at[3],at[4]??0)||1;f.heading={x:at[3]/n,y:0,z:(at[4]??0)/n};}
    });
    Object.assign(config,{id:'apex-'+id+'-'+seed,scenarioId:'apex-'+id,alternateHistory:true,name:e.name,objective:e.objective});
  } else config=buildApexOperation(id,seed);
  config.worldState={...config.worldState,orbitalLocation:place,refuseChapter:id};
  if(['muster','arcturus','mars','second-earth','armada'].includes(id))config.worldState.defence_grid='orbital';
  // The prototype leaves its cradle: its fleet goes out to meet the pursuit and does not stand on the yard's guns.
  if(id==='klendagon')config.worldState.stand='never';
  // Cut to the battle its commanders fought: the gunnery stays as it was then.
  if(id==='surkesh')config.worldState.gunnery='massed';
  // Where a film sets every fleet's place itself, the commanders give orders but leave the arrivals alone.
  if(!e?.free&&(e?.allies.some(f=>f.at)||e?.opposition.some(f=>f.at)))config.worldState.command='orders';
  return config;
}
