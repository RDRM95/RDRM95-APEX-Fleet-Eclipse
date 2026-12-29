import { HALO_ROVERS, type GroundPlan, type GroundVariant } from './groundPlan';
import { SQUAD_POST, squadSites, type District } from './sectorDefence';
import { v3, normalize, sub } from '@/core/vec3';
import type { EffectiveShipStats, EffectiveWeapon, RuleSet } from '@/timelines/rules';
import type { FleetSpec, FleetState, ShipState } from './types';
import { onGround, type BattleSurface } from './surface';
import { walkerFoot } from './stride';
import { grounded, walkingRig } from './vancouver';
import { hullRadius } from './slotClearance';

export type GuardKind = 'rover' | 'bastion' | 'artillery' | 'silo' | 'hades';
export type Garrison = 'off' | 'guard' | 'apex';

export function guardKind(ship: Pick<ShipState,'fleetId'>): GuardKind | undefined {
  switch (ship.fleetId) {
    case 'sol-rover': return 'rover';
    case 'sol-bastion': return 'bastion';
    case 'sol-artillery': return 'artillery';
    case 'sol-silo': return 'silo';
    case 'sol-hades': return 'hades';
  }
}

export type GroundUnit = GuardKind | 'infantry';
export function groundUnit(ship: Pick<ShipState,'fleetId'>): GroundUnit | undefined {
  return ship.fleetId==='van-infantry' ? 'infantry' : guardKind(ship);
}

export const GUARD_LABEL: Record<GroundUnit, string> = {
  infantry:'Marine squad',
  rover:'Hover armour', bastion:'Bastion', artillery:'Mass field artillery',
  silo:'ME-field silo', hades:'HADES launcher',
};

export function groundLabel(kind:GroundUnit,variant?:GroundVariant){
  if(!variant)return GUARD_LABEL[kind];
  return kind==='infantry'?'UNSC Marines':HALO_ROVERS[variant].name;
}

type Site = {x:number; z:number};
const mirror = (x:number, ...zs:number[]):Site[] =>
  zs.flatMap(z => [{x:-x,z},{x,z}]);

/** Vancouver city kilometres. Keep the rover lanes clear of Canada Place. */
export const GUARD_SITES: Record<GuardKind, readonly Site[]> = {
  rover:mirror(.84,-.24,.09,.42),
  bastion:mirror(1.12,.35,-.95),
  artillery:mirror(1.48,-.22),
  silo:mirror(1.50,-1.34),
  hades:mirror(1.94,-.56),
};

const spec = (kind:GuardKind, lengthKm:number, pivotKm:number) =>
  ({count:GUARD_SITES[kind].length, lengthKm, pivotKm});
export const GUARD_SPECS = {
  rover:spec('rover',.048,.012),
  bastion:spec('bastion',.080,.029),
  artillery:spec('artillery',.114,.035),
  silo:spec('silo',.136,.014),
  hades:spec('hades',.165,.047),
};

export function allowedGarrison(mode:string|undefined, rules:RuleSet):Garrison {
  if (rules.strictLore || (mode !== 'guard' && mode !== 'apex')) return 'off';
  return mode === 'apex' && rules.category === 'canon' ? 'guard' : mode;
}

export function homeGuardFleets(mode:Garrison):FleetSpec[] {
  if (mode === 'off') return [];
  const kinds:GuardKind[] = ['rover','bastion','artillery'];
  if (mode === 'apex') kinds.push('silo','hades');
  return kinds.map(kind => {
    const count = GUARD_SPECS[kind].count;
    const names = Array.from({length:count},(_,i) => GUARD_LABEL[kind]+' '+String(i+1).padStart(2,'0'));
    return {
      id:'sol-'+kind, name:GUARD_LABEL[kind], faction:'alliance', side:'A', playerControlled:true,
      formation:'line_abreast', position:v3(), heading:v3(0,0,1),
      ships:[{classId:'alliance_defence_platform',count,names}],
      initialOrder:{order:'hold_formation',priority:'reaper_capitals'},
    };
  });
}

// Multipliers of the existing game's local, timeline-adjusted platform.
// No catalogue or rules object is mutated and every shot uses the regular
// projectile, damage, report and worker snapshot paths.
const PROFILE = {
  infantry:  {body:.042,power:.052,cycle:1.16,turn:2.55,tip:.31},
  rover:     {body:.11, power:.085, cycle:.58, turn:2.2, tip:.44},
  bastion:   {body:.26, power:.22,  cycle:.87, turn:1.4, tip:.57},
  artillery: {body:.21, power:.48,  cycle:1.5, turn:.9,  tip:.82},
  silo:      {body:.35, power:1,    cycle:1,   turn:.8,  tip:0},
  hades:     {body:.38, power:.79,  cycle:2.2, turn:.8,  tip:.53},
};

export function guardMount(kind:GroundUnit) {
  return kind === 'silo' ? 'nuclear_battery' : kind === 'hades' ? 'apex_hyper_ma' : 'alliance_platform_cannon';
}

/** Feed the same local unit values to both live combat and the aggregate estimate. */
export function groundPoints(kind:GroundUnit, points:number) {
  return Math.round(points*PROFILE[kind].body);
}

export function guardStats(kind:GroundUnit, base:Pick<EffectiveShipStats,'hull'|'barriers'|'armour'>, points:number) {
  const body = PROFILE[kind].body;
  return {
    role:kind === 'rover' ? 'frigate' as const : 'cruiser' as const,
    hull:Math.round(base.hull*body), barriers:Math.round(base.barriers*body),
    armour:Math.round(base.armour*Math.sqrt(body)), pointValue:groundPoints(kind,points),
  };
}

export function fitGuardMount(kind:GroundUnit, def:EffectiveWeapon) {
  def.name = GUARD_LABEL[kind];
  def.damage *= PROFILE[kind].power;
  def.cooldown *= PROFILE[kind].cycle;
  if (kind !== 'silo') def.arc = 60;
  if (kind==='infantry') {
    def.name='Squad accelerator';
    def.range=2.4;
    def.arc=110;
    def.projectileSpeed=2.6;
    def.heat*=.09;
  }
  if (kind === 'hades') {
    // The launcher always has the AU effect, even without a fleetwide upgrade.
    def.internalWarheadFraction = .35;
    def.barrierEfficiencyMultiplier = .6;
    def.armourBypass = .5;
  }
}

export function fitGuard(s:ShipState, kind:GroundUnit, luna:boolean) {
  const {body,cycle,turn,tip} = PROFILE[kind];
  Object.assign(s,guardStats(kind,s,s.pointValue));
  s.lengthKm = kind==='infantry' ? SQUAD_POST.lengthKm : GUARD_SPECS[kind].lengthKm;
  s.radiusKm = hullRadius(s.lengthKm);
  s.maxHull = s.hull;
  s.maxBarriers = s.barriers;
  s.maxArmour = s.armour;
  s.barrierRegen *= body;
  s.signature *= Math.sqrt(body);
  s.turnRate = turn;
  if (kind === 'rover') s.maxSpeed = .022;
  const w = s.weapons[0];
  w.offset = v3(0,0,s.lengthKm*tip);
  fitGuardMount(kind,w.def);
  w.cooldown *= cycle;
  if (luna) {
    // Lunar orbital engagements start 42 simulation km above the map.
    w.def.range = Math.max(180,w.def.range);
    w.def.projectileSpeed = Math.max(kind === 'silo' ? 8 : 22,w.def.projectileSpeed);
    s.sensorRange = Math.max(s.sensorRange,w.def.range);
  }
}

/** Share the new vehicle profiles with the aggregate estimator. */
export function vehicleStats(base:Pick<EffectiveShipStats,'hull'|'armour'|'barriers'>,variant:GroundVariant){
  const skimmer=variant==='covenant';
  return {
    hull:Math.round(base.hull*(skimmer ? .38 : .76)),
    armour:Math.round(base.armour*(skimmer ? .45 : .86)),
    barriers:skimmer ? Math.round(base.barriers*1.12) : 0,
    pointValue:HALO_ROVERS[variant].points,
    power:skimmer ? .66 : .5,
  };
}

/** Keep one simulation entry per vehicle or team, with its existing orders
 * and collision routing. These are local sandbox estimates. */
function applyDetachment(s:ShipState,kind:GroundUnit,variant:GroundVariant){
  s.groundVariant=variant;
  s.faction=variant;
  const mount=s.weapons[0];
  if(kind==='infantry'){
    mount.def.name='UNSC squad support';
    return;
  }
  const vehicle=HALO_ROVERS[variant],skimmer=variant==='covenant';
  const stats=vehicleStats(s,variant);
  s.pointValue=stats.pointValue;
  s.lengthKm=vehicle.lengthKm;
  // Use the local footprint, as the space encounter floor is 20 m.
  s.radiusKm=vehicle.radius;
  s.signature*=Math.sqrt(s.lengthKm/GUARD_SPECS.rover.lengthKm);
  s.maxHull=s.hull=stats.hull;
  s.maxArmour=s.armour=stats.armour;
  s.maxBarriers=s.barriers=stats.barriers;
  if(!skimmer)s.barrierRegen=0;
  mount.offset.z=s.lengthKm*.44;
  mount.def.name=skimmer?'Veil plasma':'Kestrel support';
  mount.def.damage*=stats.power;
  if(skimmer)mount.def.signature='plasma_cannon';
}

/** Local state lives only on maps with an active garrison. The tiny lists
 * avoid searching every ship in an orbital battle for each moving vehicle. */
export class HomeGuard {
  private readonly units:ShipState[] = [];
  private readonly walkers:ShipState[] = [];
  private readonly rovers = new Map<ShipState,Site>();
  private readonly foot = v3();

  constructor(ships:readonly ShipState[], fleets:ReadonlyMap<string,FleetState>, private readonly surface?:BattleSurface, sector:District='off', plan?:GroundPlan) {
    const sites=squadSites(sector);
    const byKind=plan?new Map<GroundUnit,typeof plan.units>():undefined;
    if(plan&&byKind)for(const post of plan.units){
      if(post.kind==='tower')continue;
      const row=byKind.get(post.kind);
      if(row)row.push(post);else byKind.set(post.kind,[post]);
    }
    const next = {infantry:0,rover:0,bastion:0,artillery:0,silo:0,hades:0};
    for (const s of ships) {
      if (walkingRig(s)) this.walkers.push(s);
      const kind = groundUnit(s);
      if (!kind) continue;
      const index = next[kind]++;
      const post = byKind?.get(kind)?.[index];
      const site = post ?? (kind==='infantry'?sites:GUARD_SITES[kind])[index];
      const {x,z} = site;
      if(post?.variant)applyDetachment(s,kind,post.variant);
      const {pivotKm} = kind==='infantry' ? SQUAD_POST : post?.variant?HALO_ROVERS[post.variant]:GUARD_SPECS[kind];
      s.pos = surface ? onGround(surface,x,z,pivotKm) : v3(x,pivotKm,z);
      s.heading = normalize(post ? v3(Math.sin(post.yaw),.2,Math.cos(post.yaw))
        : v3(-Math.sign(x)*.3,surface ? 1.8 : .5,1));
      s.prevPos = {...s.pos};
      s.prevHeading = {...s.heading};
      const fleet = fleets.get(s.fleetId)!;
      fleet.anchor = v3(0,s.pos.y,0);
      s.slot = sub(s.pos,fleet.anchor);
      s.openingSlot = undefined;
      this.units.push(s);
      if (kind === 'rover' && !post) this.rovers.set(s,site);
    }
  }

  move(s:ShipState, time:number, dt:number) {
    const site = this.rovers.get(s);
    if (!site) return;
    // Staggered, non-overlapping patrols along the two harbour roads.
    const z = site.z + Math.sign(site.x)*.06*Math.sin(time*(.31+.1*site.z));
    const y = GUARD_SPECS.rover.pivotKm;
    const p = this.surface ? onGround(this.surface,site.x,z,y) : v3(site.x,y,z);
    s.vel = v3(0,(p.y-s.pos.y)/dt,(p.z-s.pos.z)/dt);
    s.pos = p;
  }

  crush(time:number, lost:(s:ShipState,walker:ShipState)=>void) {
    for (const walker of this.walkers) {
      if (!walker.alive || walker.escaped || !grounded(walker)) continue;
      const toeRadius = walker.role === 'reaper_capital' ? .086 : .019;
      for (let i=0; i<4; i++) {
        const toe = walkerFoot(walker,time,i%2 ? -1 : 1,i>=2,this.foot);
        if (toe.y > 1) continue;
        for (const unit of this.units) {
          if (!unit.alive || unit.escaped || toe.y > 10*(unit.pos.y+toeRadius*.35)) continue;
          const x = toe.x*.1 - unit.pos.x, z = toe.z*.1 - unit.pos.z;
          if (x*x+z*z > (toeRadius+unit.radiusKm)**2) continue;
          const damage = unit.hull + unit.barriers;
          unit.stats.damageTaken += damage;
          walker.stats.damageDealt += damage;
          unit.hull = unit.barriers = 0;
          unit.lastHitAt = time;
          lost(unit,walker);
        }
      }
    }
  }
}
