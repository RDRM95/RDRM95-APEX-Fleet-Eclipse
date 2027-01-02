import { district } from './sectorDefence';
import { grounded, walkingRig, cityGun, march, placeVancouver, surfaceBeat, overCity, flightFloor, PIER, flightsClear } from './vancouver';
import { HomeGuard, fitGuard, groundUnit, guardMount } from './homeGuard';
import { SquadMovement } from './squadMovement';
import { spendTravelPower } from './travel';
import { assertShipCounts, type CarriedShip } from './types';
import { disembark, embark } from './fleetTransfer';
import { deploymentName } from './uniqueHulls';
import { TargetBlocks } from './targetBlocks';
import { bayInBattle } from './carrierBays';
import { SquadronRoster } from './squadrons';
import { SECOND_EARTH, SOL_BREACH_SECONDS, SolObjective, solFalls, type SolDefence } from './apexObjectives';
import { Rng } from '@/core/rng';
import {
  add,
  addScaled,
  clone,
  copy,
  cross,
  distance,
  dot,
  interceptPoint,
  length,
  lengthSq,
  normalize,
  rotateY,
  scale,
  sub,
  v3,
  type Vec3,
} from '@/core/vec3';
import { FACTIONS, type CommsEvent } from '@/data/factions';
import { getShipClass } from '@/data/ships';
import type { FactionId } from '@/data/types';
import { WEAPONS, getWeapon, isReaperStream } from '@/data/weapons';
import { applyRulesToShip, applyRulesToWeapon, cloneRules, codexDestroyers, CODEX_DESTROYER, type EffectiveWeapon, type RuleSet } from '@/timelines/rules';
import { assertLoreCompatible } from '@/timelines/lore';
import { ALTITUDE_LANE_STEP, altitudeLane, CLOSING_SPRINT, fighterController, fireOn, secondsToDestroy, fleetDecision, formationLineZ, holdsFormation, movementGoal, shipEngagementRange, openingSlot, shipDecision, type AiContext, type MovementGoal } from './ai';
import { deploymentAmmo, hardcoreReaperBeamDamage } from './reaperHardcore';
import { applyDamage, applyNovaDamage, applyProjectileDamage, hitProbability } from './damage';
import { NOVA_RADIUS, isNovaTarget, novaAffected, novaCarrier, novaStatus, type NovaStatus } from './nova';
import { assignSlots, fleetSlotSeed, slotToWorld } from './formations';
import { hullRadius, SlotClearance } from './slotClearance';
import { ApproachControl } from './approach';
import { canonHarvest } from './reaperDoctrine';
import { guardLine } from './guard';
import { formDefenceLine, isFixedDefence } from './defence';
import { battleSurface, clearOfGround, isSurfaceGun, layAboveHorizon, seatSurfaceGuns, slideOverGround, type BattleSurface } from './surface';
import { summarise } from './results';
import { BATTLESPACE_SCALE as S } from './constants';
import { SideCommand, temperamentOf, type CommandHost } from './command';

/** With no time limit, a battle in which nobody has fired for this long is judged as it stands. */
export const SILENCE_ENDS_BATTLE = 240;
import { NormandyWatch } from './normandy';
import { FireDiscipline } from './fireDiscipline';
import { advanceMotion } from './motion';
import { mobileCapital, turnFighter, usesPilotControls } from './fighterFlight';
import { engagementMultiplier, gridOptics } from './engagementRange';
import { massMissRadius } from './massSolution';
import { ReaperDischarge, type ReaperStreamView } from './reaperStreams';
import { segmentSphere, beamContactLocal, glanceMultiplier, spreadProjectileAim, worldHullContact } from './impactGeometry';
import { SeparationField } from './separation';
import { ProjectileBroadphase } from './projectileBroadphase';
import { MissileField } from './missileField';
import { WeaponTargetField } from './weaponTargetField';
import { HadesVolleyCoordinator, OpeningVolleyCoordinator, isOpeningBattery } from './volleys';
import { ShipNameGenerator } from './shipNames';
import {
  batteryIntent, inWeaponArc, isCapitalShip, isCommandedBattery, PrimaryVolleyControl,
  weaponTarget, weaponWorldOffset,
  type FleetBatteryStatus, type PrimaryBatteryReason, type PrimaryBatteryStatus,
} from './fireControl';

/** Hangar time for a fighter to reload torpedoes alongside its carrier. */
const REARM_SECONDS = 12;
/**
 * Seconds a fighter stays over its target with its guns after its last torpedo has gone, before it turns for its
 * carrier. It used to turn at once, and spent more of a battle flying to and from the hangar than fighting.
 */
export const STATION_SECONDS = 15;
/** A fleet on its way arrives this many seconds after its side's last hull on the field is lost, if that is sooner. */
export const EARLY_ARRIVAL_SECONDS = 5;
/** Seconds between rebuilds of the table of how much fire is aimed at each ship. */
const TARGET_LOAD_REFRESH = 0.5;
import type {
  BattleConfig,
  BattleEvent,
  BattleResult,
  FleetOrders,
  FleetSpec,
  FleetState,
  Missile,
  Projectile,
  ShipOrder,
  ShipState,
  Side,
  WeaponState,
} from './types';

export const SIM_DT = 0.05;
// Keep range finite for replay JSON, AI scoring and spatial queries. Beyond any playable arena.
const LUNAR_REACH = 1_000_000;
/** The most Oculus one ship can be given by its fleet's orders, and the most a fleet so ordered puts in the air. */
export const OCULUS_SHIP_LIMIT = 24, OCULUS_FLEET_LIMIT = 160;

const DEFAULT_ORDERS: FleetOrders = {
  order: 'attack',
  formation: 'line_abreast',
  focusFire: true,
  primaryFire: 'free',
  priority: 'default',
  protectCapitals: false,
  fightersDeployed: true,
  pointDefenceMissiles: false,
};

/**
 * Deterministic, headless battle simulation. Stepped at a fixed 20 Hz. All
 * randomness comes from a seeded RNG; given identical config the event log
 * is identical, which is what makes replays and canon-vs-AU comparisons valid.
 */
const NO_SHIPS: readonly ShipState[] = [];

export class BattleSimulation implements AiContext, CommandHost {
  readonly config: BattleConfig;
  readonly rng: Rng;
  readonly rules;
  time = 0;
  tick = 0;
  ships: ShipState[] = [];
  readonly shipById = new Map<string, ShipState>();
  readonly fleets = new Map<string, FleetState>();
  projectiles: Projectile[] = [];
  readonly streams: ReaperStreamView[] = [];
  private readonly discharges = new Map<WeaponState, ReaperDischarge>();
  missiles: Missile[] = [];
  readonly events: BattleEvent[] = [];
  /** Transient per-tick visual notifications (gardian shots etc.). */
  flashes: { from: Vec3; to: Vec3; kind: 'gardian' | 'reaper_pd'; ttl: number; signature?: EffectiveWeapon['signature'] }[] = [];
  finished = false;
  result?: BattleResult;
  solDefence?: SolDefence;
  /** Each side's own commander: see command.ts. worldState.command 'none' leaves every fleet on its first order,
   * 'orders' keeps reinforcements where the scenario put them, and 'enemy' gives only side B one.
   * worldState.commanderA and commanderB name a temperament in place of the faction's own. */
  readonly commanders: SideCommand[] = [];
  private lastShot = 0;
  private lastArrival = 0;
  /** See AiContext.fronts. worldState.engagement 'massed' asks for the older behaviour. */
  fronts = true;
  private readonly solObjective?: SolObjective;
  private nextId = 1;
  /** Per-ship position at issuance of an explicit fleet retreat order. */
  private readonly retreatOrigins = new Map<string, Vec3>();

  private readonly shipNames: ShipNameGenerator;
  private fleetRules = new Map<string, RuleSet>();
  private guarding = false;
  /** Ground under the battle, where there is any to hit. */
  readonly surface?: BattleSurface;
  private readonly vancouver: boolean;
  private readonly homeGuard?: HomeGuard;
  private readonly squads?: SquadMovement;
  private readonly approach?: ApproachControl;
  private pendingFleets: FleetSpec[] = [];
  /** Fleets called in ahead of their timetable (see `step`). Kept apart from the config, which is not altered. */
  private readonly broughtForward = new Map<FleetSpec, number>();
  private readonly placements = new Map<FleetSpec, { position: Vec3; heading: Vec3 }>();
  arrivalOf(f: FleetSpec): number { return this.broughtForward.get(f) ?? f.arrivalTime ?? 0; }
  private heavyLossesAnnounced = new Set<Side>();
  private engagementAnnounced = new Set<string>();
  private hadesVolleys = new HadesVolleyCoordinator();
  /** Each fleet's first volley, by kind of gun (volleys.ts). */
  readonly openingVolleys = new OpeningVolleyCoordinator();
  /** How many ships fire on one target, and when a massed volley is right (fireDiscipline.ts). */
  private readonly discipline = new FireDiscipline();
  readonly massedFire: boolean;
  private separationField?: SeparationField;
  private weaponTargetField?: WeaponTargetField;
  private projectileField?: ProjectileBroadphase;
  private capitalsOnField: { tick: number; A?: boolean; B?: boolean } = { tick: -1 };
  private readonly mountReaches: { ship: ShipState; reach: number }[] = [];
  private readonly missileField = new MissileField();
  /** Fighter references indexed by carrier: no full-fleet scan per hangar per tick. */
  private readonly carrierFighters = new Map<string, ShipState[]>();
  /** Immutable squadron lane numbers; capped Oculus deployments per fleet. */
  private readonly squadrons = new SquadronRoster();
  private readonly fighterLaunchSerial = new Map<string, number>();
  private readonly oculusLaunchCount = new Map<string, number>();
  private readonly watch: NormandyWatch;
  private primaryVolleys = new PrimaryVolleyControl();
  /** Listener for events (renderer/UI). */
  onEvent?: (e: BattleEvent) => void;

  constructor(config: BattleConfig, names?: ShipNameGenerator, private readonly shipCounter = new Map<string, number>()) {
    assertLoreCompatible(config);
    assertShipCounts(config);
    this.config = config;
    this.surface = battleSurface(config);
    this.vancouver = config.worldState?.surface_site === 'vancouver';
    this.massedFire = config.worldState?.gunnery === 'massed';
    this.watch = new NormandyWatch(this.ships, (ship, text) =>
      this.emit({ t: this.time, type: 'comms', faction: ship.faction, side: ship.side, text }), config);
    if (config.ftlApproach && config.ftlApproach !== 'off') this.approach = new ApproachControl(config);
    this.rules = config.rules;
    this.rng = new Rng(config.seed);
    // Reserve future arrivals too: an earlier generated name must not steal a
    // scenario's explicitly named vessel before its reinforcement wave lands.
    this.shipNames = names ?? new ShipNameGenerator();
    this.shipNames.reserve(config.fleets.flatMap(fleet => fleet.ships.flatMap(group => group.names ?? [])));
    this.fronts = config.worldState?.engagement !== 'massed';
    const command = config.worldState?.command;
    if (command !== 'none') for (const side of ['B', 'A'] as const) {
      if (side === 'A' && command === 'enemy') continue;
      const fleets = config.fleets.filter(f => f.side === side);
      // Its temperament is its faction's, the faction of the side's first fleet, unless the battle names one.
      if (fleets.length >= 2) this.commanders.push(new SideCommand(side, config.seed + (side === 'A' ? 7 : 0), command !== 'orders',
        temperamentOf(fleets[0].faction, config.worldState?.[side === 'A' ? 'commanderA' : 'commanderB']),
        config.worldState?.stand !== 'never'));
    }
    this.emit({ t: 0, type: 'battle_start', name: config.name });
    for (const f of config.fleets) {
      if ((f.arrivalTime ?? 0) <= 0) this.deployFleet(f);
      else this.pendingFleets.push(f);
    }
    this.formDefences(0);
    const plan = this.vancouver ? config.groundPlan : undefined;
    if (this.vancouver) placeVancouver(this.ships,plan);
    if ((this.vancouver || this.surface) && this.ships.some(s => groundUnit(s))) {
      this.homeGuard = new HomeGuard(this.ships,this.fleets,this.surface,district(this.config.worldState?.district),plan);
      if (plan?.units.some(p => p.kind === 'infantry')) this.squads = new SquadMovement(this.ships,plan);
    }
    if (config.scenarioId === 'custom') this.guarding = guardLine(this.ships, this.fleets, true, canonHarvest(this));
    this.pendingFleets.sort((a, b) => (a.arrivalTime ?? 0) - (b.arrivalTime ?? 0));
    if (config.scenarioId === SECOND_EARTH) {
      this.solObjective = new SolObjective(config);
      this.solDefence = this.solObjective.measure(this.ships, this.pendingFleets, this.time);
    }
    this.comms(undefined, 'battle_start');
  }

  // ------------------------------------------------------------------ setup

  /** Sites share fresh deployment numbering. In particular the crew of
   * the first SR-2 stays on that hull, including on the return crossing. */
  addFleet(spec: FleetSpec, carried: readonly CarriedShip[], arrival = this.time > 0): void {
    if (this.fleets.has(spec.id)) throw new Error('Duplicate fleet ' + spec.id);
    const ships = carried.map(c => ({ classId: c.classId, count: 1, names: c.name ? [c.name] : undefined }));
    const next = { ...spec, ships };
    assertLoreCompatible({ ...this.config, fleets: [next] });
    const first = this.ships.length;
    this.deployFleet(next, carried, arrival);
    this.formDefences(first);
    this.invalidateRoster();
  }

  /** The site keeps its emplacements, wrecks and ammunition in flight.
   * Active squadrons are recovered by their own surviving carriers. */
  removeFleet(fleetId: string): CarriedShip[] {
    const fleet = this.fleets.get(fleetId);
    if (!fleet) return [];
    const carried: CarriedShip[] = [];
    const gone = new Set<string>();
    const stationed = new Set<string>();
    const wakes: { pos: Vec3; lengthKm: number }[] = [];
    for (const ship of this.ships) {
      if (ship.fleetId !== fleetId || !ship.alive || ship.escaped || ship.carrierId) continue;
      if (isFixedDefence(ship.classId)) { stationed.add(ship.id); continue; }
      const recovered = this.carrierFighters.get(ship.id)?.filter(f => f.alive && !f.escaped).length ?? 0;
      carried.push(embark(ship, recovered));
      if (ship.role !== 'fighter') wakes.push({ pos: clone(ship.pos), lengthKm: ship.lengthKm });
      gone.add(ship.id);
    }
    if (!gone.size) return carried;
    for (const ship of this.ships) {
      if (ship.fleetId === fleetId && ship.alive && !ship.escaped && ship.carrierId && !stationed.has(ship.carrierId)) gone.add(ship.id);
    }
    // A round already in flight still has an owner for damage accounting.
    for (const round of [...this.projectiles, ...this.missiles]) {
      if (gone.has(round.shooterId)) this.departedOwners.set(round, this.shipById.get(round.shooterId)!);
    }
    this.missiles = this.missiles.filter(m => !gone.has(m.targetId));
    let keep = 0;
    for (const ship of this.ships) {
      if (gone.has(ship.id)) {
        ship.escaped = true;
        this.shipById.delete(ship.id);
        this.retreatOrigins.delete(ship.id);
        this.carrierFighters.delete(ship.id);
        this.fighterLaunchSerial.delete(ship.id);
        for (const mount of ship.weapons) this.discharges.delete(mount);
        continue;
      }
      if (ship.targetId && gone.has(ship.targetId)) {
        ship.targetId = ship.targetLockUntil = undefined;
        ship.aiTimer = 0;
      }
      if (ship.forcedTargetId && gone.has(ship.forcedTargetId)) ship.forcedTargetId = undefined;
      if (ship.escortId && gone.has(ship.escortId)) ship.escortId = undefined;
      this.ships[keep++] = ship;
    }
    this.ships.length = keep;
    this.mountReaches.length = 0;
    this.watch.rosterChanged();
    this.squadrons.forget(gone);
    this.approach?.remove(fleet);
    if (!stationed.size) {
      this.fleets.delete(fleetId);
      this.fleetRules.delete(fleetId);
      this.oculusLaunchCount.delete(fleetId);
    } else {
      fleet.startPoints = this.ships.reduce((sum, s) => sum + (stationed.has(s.id) ? s.pointValue : 0), 0);
      fleet.spec = { ...fleet.spec, ships: [...stationed].map(id => ({ classId: this.shipById.get(id)!.classId, count: 1 })) };
    }
    for (const { orders } of this.fleets.values()) if (orders.targetId && gone.has(orders.targetId)) {
      orders.targetId = undefined;
      orders.order = 'attack';
    }
    for (let i = this.streams.length - 1; i >= 0; i--) if (gone.has(this.streams[i].shooterId)) this.streams.splice(i, 1);
    this.invalidateRoster();
    this.emit({ t: this.time, type: 'ftl_leave', fleetId, side: fleet.spec.side, shipIds: [...gone],
      faction: fleet.spec.faction, wakes, direction: clone(fleet.heading) });
    return carried;
  }

  /** Platforms into their line or grid, and surface guns onto the ground. */
  private formDefences(first: number): void {
    if (this.surface) seatSurfaceGuns(this.ships, this.fleets, first, this.surface);
    if (this.vancouver) return; // Permanent positions in the city are set after deployment.
    formDefenceLine(this.ships, this.fleets, first, this.config.worldState?.defence_grid === 'orbital', !!this.surface);
  }

  private readonly departedOwners = new WeakMap<Projectile | Missile, ShipState>();

  /** Site traffic occurs between ticks. Orders and UI reads after a
   * transfer must see the current roster even before the next step. */
  private invalidateRoster(): void {
    this.sideCache = { tick: -1, A: [], B: [] };
    this.capitalsOnField.tick = -1;
    this.separationField = this.weaponTargetField = this.projectileField = undefined;
    this.packedLive = false;
    this.indexed.A = this.indexed.B = undefined;
    this.targetLoadsAt = -Infinity;
    this.targetLoads.clear();
    this.missileField.reset();
  }

  private deployFleet(spec: FleetSpec, carried?: readonly CarriedShip[], arrival = this.time > 0): void {
    const fleet: FleetState = {
      spec,
      orders: { ...DEFAULT_ORDERS, formation: spec.formation, ...(spec.initialOrder ?? {}), ...(spec.initialOrder?.position ? { position: scale(spec.initialOrder.position, S) } : {}) },
      anchor: scale(spec.position, S),
      heading: normalize(v3(spec.heading.x, 0, spec.heading.z)),
      decisionTimer: 0,
      arrived: true,
      startPoints: 0,
      commsCooldown: 0,
      coordinationPenalty: 0,
    };
    if (spec.faction === 'reaper') {
      if (fleet.orders.order === 'retreat' || fleet.orders.order === 'withdraw') fleet.orders.order = 'attack';
      fleet.orders.primaryFire = 'free';
    }
    this.fleets.set(spec.id, fleet);
    const created: ShipState[] = [];
    for (const group of spec.ships) {
      for (let i = 0; i < group.count; i++) {
        const name = group.names?.[i];
        const transfer = carried?.[created.length];
        const ship = this.createShip(group.classId, spec, name, undefined, transfer);
        if (transfer) disembark(ship, transfer);
        created.push(ship);
      }
    }
    this.approach?.register(fleet, created);
    fleet.startPoints = created.reduce((a, s) => a + s.pointValue, 0);
    // Slots.
    const slots = assignSlots(
      created.map((s) => ({ id: s.id, classId: s.classId, role: s.role, lengthKm: s.lengthKm })),
      fleet.orders.formation,
      fleetSlotSeed(this.config.seed, fleet.spec.id),
      fleet.orders.spacing,
    );
    for (const s of created) s.slot = slots.get(s.id) ?? v3();
    this.clearOfOtherFleets(fleet, created);
    // A conventional fleet deploys as it will advance: its screen close to its gun line.
    this.assignOpeningStations(fleet, created);
    for (const s of created) {
      const world = slotToWorld(fleet.anchor, fleet.heading, s.openingSlot ?? s.slot);
      s.pos = world;
      s.prevPos = clone(world);
      // On its own approach it comes in bow first, down it or up it. Its formation stays level.
      s.heading = spec.approach ? normalize(clone(spec.heading)) : clone(fleet.heading);
      s.prevHeading = clone(s.heading);
      this.ships.push(s);
      this.shipById.set(s.id, s);
      this.emit({
        t: this.time,
        type: 'ship_deployed',
        shipId: s.id,
        classId: s.classId,
        faction: s.faction,
        side: s.side,
        name: s.name,
      });
    }
    if (arrival) this.emit({ t: this.time, type: 'reinforcement_arrival', fleetId: spec.id, side: spec.side });
  }

  /** Keep live ships outside this assignment in the grid. Already deployed
   * installations are obstacles even when they belong to the same fleet. */
  private deploymentGrid(mine: ShipState[]): SlotClearance {
    const own = new Set(mine);
    let radius = 0;
    for (const s of mine) radius = Math.max(radius, s.radiusKm);
    for (const s of this.ships) if (s.alive && !s.escaped) radius = Math.max(radius, s.radiusKm);
    const grid = new SlotClearance(radius);
    for (const s of this.ships)
      if (s.alive && !s.escaped && !own.has(s)) grid.reserve(s.pos, s.radiusKm);
    return grid;
  }

  /** A reinforcement can arrive inside an occupied lane. Every displaced
   * hull reserves its new station before the next one is considered, so it
   * cannot steal an unblocked member's slot without that member yielding. */
  private clearOfOtherFleets(fleet: FleetState, mine: ShipState[]): void {
    if (!this.ships.length) return;
    const grid = this.deploymentGrid(mine);
    const world = (slot: Vec3) => slotToWorld(fleet.anchor, fleet.heading, slot);
    for (const ship of [...mine].sort((a, b) => b.radiusKm - a.radiusKm))
      ship.slot = grid.place(ship.slot, ship.radiusKm, world);
  }

  /** A conventional screen draws in towards its gun line during the opening
   * approach. Reserve all unchanged stations first, including fighter
   * flights. Drawn-in escorts then take the nearest clear place by size. */
  private assignOpeningStations(fleet: FleetState, mine: ShipState[]): void {
    for (const s of mine) s.openingSlot = undefined;
    if (!holdsFormation(fleet)) return;
    const lineZ = formationLineZ(mine);
    const moved: { ship: ShipState; to: Vec3 }[] = [];
    for (const ship of mine) {
      if (ship.role === 'fighter') continue;
      const to = openingSlot(ship.slot, lineZ);
      if (to !== ship.slot) moved.push({ ship, to });
    }
    if (!moved.length) return;
    const grid = this.deploymentGrid(mine);
    const world = (slot: Vec3) => slotToWorld(fleet.anchor, fleet.heading, slot);
    const moving = new Set(moved.map(m => m.ship));
    for (const ship of mine) if (!moving.has(ship)) grid.reserve(world(ship.slot), ship.radiusKm);
    moved.sort((a, b) => b.ship.radiusKm - a.ship.radiusKm);
    for (const { ship, to } of moved) ship.openingSlot = grid.place(to, ship.radiusKm, world);
  }

  private rulesFor(spec: FleetSpec): RuleSet {
    if (!spec.techOverride) return this.rules;
    let r = this.fleetRules.get(spec.id);
    if (!r) {
      r = cloneRules(this.rules);
      r.factionOverrides[spec.faction] = { ...(r.factionOverrides[spec.faction] ?? {}), ...spec.techOverride };
      this.fleetRules.set(spec.id, r);
    }
    return r;
  }

  private createShip(classId: string, spec: FleetSpec, name?: string, carrierId?: string, transfer?: CarriedShip): ShipState {
    const cls = getShipClass(classId);
    const rules = this.rulesFor(spec);
    const stats = applyRulesToShip(cls, rules);
    const n = (this.shipCounter.get(classId) ?? 0) + 1;
    this.shipCounter.set(classId, n);
    const id = `${spec.id}-${classId}-${n}`;
    const guard = (this.vancouver || this.surface) && groundUnit({fleetId:spec.id});
    const onGrid = !guard && this.config.worldState?.defence_grid === 'orbital' && isFixedDefence(classId) && !isSurfaceGun(classId);
    const weapons: WeaponState[] = [];
    let wi = 0;
    cls.hardpoints.forEach((hp, hpIndex) => {
      if (guard && hpIndex !== 0) return;
      const base = getWeapon(guard ? guardMount(guard) : hp.weaponId);
      const nominal = applyRulesToWeapon(base, cls.faction, cls, rules, WEAPONS);
      // Catalogue entries differ in optional fields and field order. Give every
      // effective definition the same layout for the per-tick mount loops.
      // Each hardpoint retains its own definition, including optional AU data.
      const def: EffectiveWeapon = Object.assign({
        kind: nominal.kind, antiSmall: nominal.antiSmall, antiCapital: nominal.antiCapital,
        range: nominal.range, arc: nominal.arc, heat: nominal.heat, cooldown: nominal.cooldown,
        damage: nominal.damage, burst: nominal.burst, magazine: nominal.magazine, id: nominal.id,
        damageType: nominal.damageType, projectileSpeed: nominal.projectileSpeed,
        accuracy: nominal.accuracy, penetration: nominal.penetration, beamDuration: nominal.beamDuration,
        missileHp: nominal.missileHp, blast: nominal.blast, warhead: nominal.warhead,
        barrierOverload: nominal.barrierOverload, pierce: nominal.pierce, barrierFactor: nominal.barrierFactor,
        signature: nominal.signature, armourBypass: nominal.armourBypass,
        barrierEfficiencyMultiplier: nominal.barrierEfficiencyMultiplier,
        internalWarheadFraction: nominal.internalWarheadFraction, substitutedFrom: nominal.substitutedFrom,
        name: nominal.name, provenance: nominal.provenance,
      }, nominal);
      def.range *= S * engagementMultiplier(this.config.engagementRange, cls.role, def);
      def.projectileSpeed *= S;
      if (onGrid) {
        const optics = gridOptics(def);
        def.range *= optics.range;
        def.projectileSpeed *= optics.speed;
        def.accuracy = Math.min(.95, def.accuracy + optics.accuracy);
      }
      if (this.vancouver && cls.role === 'reaper_capital') def.damage *= 1.18;
      if (nominal.blast) def.blast = { ...nominal.blast, radius: nominal.blast.radius * S };
      if (this.surface && def.id === 'alliance_teraton_driver') {
        def.range = LUNAR_REACH;
        if (this.config.worldState?.lunar_payload === 'nuclear') {
          def.name = 'Teraton · nuclear burst';
          def.warhead = 'nuclear';
          def.damage = Math.round(def.damage * .8);
          def.blast = { radius: 23 * S, damage: 78000, armourShred: .5 };
        }
      }
      if (nominal.pierce) def.pierce = { ...nominal.pierce, spread: nominal.pierce.spread * S };
      for (let m = 0; m < hp.count; m++) {
        weapons.push({
          index: wi++,
          hardpointIndex: hpIndex,
          mount: m,
          def,
          // Stagger initial cooldowns so batteries do not fire in lockstep.
          // The prototype always charges from cold, including on reserve arrival.
          cooldown: def.id === 'klendagon_rift' ? 8 : def.cooldown * this.rng.next() * 0.6,
          offset: v3(hp.offset[0] / 1000, hp.offset[1] / 1000, hp.offset[2] / 1000),
          facing: (hp.facing * Math.PI) / 180,
          beamRemaining: 0,
          beamHit: false,
          beamTargetId: undefined, beamLocalHit: undefined, beamGlance: undefined,
          beamEnd: undefined, beamStart: undefined,
          ammo: deploymentAmmo(this.config, def),
          burstLeft: def.burst?.shots,
          burstRecover: 0,
        });
      }
    });
    const lengthKm = cls.lengthM.value / 1000;
    const ship: ShipState = {
      id,
      isNormandy: classId === 'normandy_sr2' && (transfer?.isNormandy ?? n === 1),
      travel: false, braking: false, travelApproach: false,
      name: this.shipNames.assign({ faction: cls.faction, role: cls.role, classId: cls.id, explicitName: transfer?.isNormandy !== undefined ? name : deploymentName(classId, n, name),
        reaperFallback: `${cls.shortName ?? cls.name} ${String(n).padStart(2, '0')}` }),
      classId,
      faction: cls.faction,
      role: cls.role,
      side: spec.side,
      fleetId: spec.id,
      pos: v3(),
      prevPos: v3(),
      vel: v3(),
      heading: v3(0, 0, 1),
      prevHeading: v3(0, 0, 1),
      lengthKm,
      radiusKm: hullRadius(lengthKm),
      signature: cls.signature * (cls.id === 'reaper_destroyer' && codexDestroyers(rules) ? CODEX_DESTROYER.signature : 1),
      hull: stats.hull,
      maxHull: stats.hull,
      armour: stats.armour,
      maxArmour: stats.armour,
      barriers: stats.barriers,
      maxBarriers: stats.barriers,
      barrierRegen: stats.barrierRegen,
      maxSpeed: stats.maxSpeed * S,
      acceleration: stats.acceleration * S,
      turnRate: (stats.turnRate * Math.PI) / 180,
      sensorRange: this.surface && isSurfaceGun(classId) ? LUNAR_REACH : stats.sensorRange * S * (onGrid ? gridOptics().sensors : 1),
      ecm: stats.ecm,
      crewQuality: stats.crewQuality,
      heat: 0,
      heatCapacity: stats.heatCapacity,
      overheated: false,
      weapons,
      subsystems: { engines: 1, weapons: 1, sensors: 1 },
      alive: true,
      slot: v3(),
      withdrawing: false,
      escaped: false,
      lastHitAt: -100,
      aiTimer: this.rng.next() * 1.5,
      stats: { damageDealt: 0, damageTaken: 0, shotsFired: 0, hits: 0, kills: 0 },
      pointValue: cls.pointValue,
      carrierId, squadron: undefined,
      // Allocate the optional state in the same order on every hull. Otherwise each
      // combination of deployment, engagement, damage and commands creates its own
      // object layout, slowing down reads in all the inner loops.
      engineThrust: undefined, inertialCoast: undefined, hangar: undefined,
      targetId: undefined, targetLockUntil: undefined, engagementMode: undefined,
      openingSlot: undefined, firingOffset: undefined, firingTargetId: undefined,
      firstShotAt: undefined, destroyedAt: undefined, rearming: undefined,
      rearmTimer: undefined, stationTimer: undefined, forcedTargetId: undefined,
      escortId: undefined, command: undefined,
    };
    if (guard) fitGuard(ship,guard,!!this.surface);
    if (ship.role === 'fighter') ship.squadron = this.squadrons.enlist(ship);
    if (cls.fighterComplement) {
      const asked = cls.fighterComplement.classId === 'reaper_oculus' && spec.oculus !== undefined;
      ship.hangar = { classId: cls.fighterComplement.classId, remaining: asked ? Math.max(0, Math.min(OCULUS_SHIP_LIMIT, Math.floor(spec.oculus!))) : cls.fighterComplement.count, launchTimer: 2 };
    }
    if (carrierId) {
      let fighters = this.carrierFighters.get(carrierId);
      if (!fighters) { fighters = []; this.carrierFighters.set(carrierId, fighters); }
      fighters.push(ship);
    }
    return ship;
  }

  // -------------------------------------------------------------- AiContext

  private sideCache: { tick: number; A: ShipState[]; B: ShipState[] } = { tick: -1, A: [], B: [] };

  private refreshSideCache(): void {
    if (this.sideCache.tick === this.tick) return;
    const A: ShipState[] = [];
    const B: ShipState[] = [];
    for (const s of this.ships) {
      if (!s.alive || s.escaped) continue;
      (s.side === 'A' ? A : B).push(s);
    }
    this.sideCache = { tick: this.tick, A, B };
  }

  /** Whether the side opposing `side` has a capital ship on the field (worked out once a tick, when first asked). */
  private enemyCapitalOnField(side: Side): boolean {
    const cache = this.capitalsOnField;
    if (cache.tick !== this.tick) { cache.tick = this.tick; cache.A = undefined; cache.B = undefined; }
    let found = cache[side];
    if (found === undefined) {
      found = false;
      for (const e of this.enemiesOf(side)) if (e.alive && !e.escaped && isCapitalShip(e)) { found = true; break; }
      cache[side] = found;
    }
    return found;
  }

  /** Living, present ships on the opposing side (cached per tick). */
  enemiesOf(side: Side): ShipState[] {
    this.refreshSideCache();
    return side === 'A' ? this.sideCache.B : this.sideCache.A;
  }
  alliesOf(side: Side): ShipState[] {
    this.refreshSideCache();
    return side === 'A' ? this.sideCache.A : this.sideCache.B;
  }

  /**
   * Positions of this tick's side lists as packed numbers: x, y, z of hull k of a side at 3k, 3k+1, 3k+2. Choosing
   * a target walks every enemy hull, and at two thousand ships most of them are out of sensor range; rejecting
   * those from a packed array costs a few sequential reads where the ship object costs two memory fetches. Filled
   * when a step's ship pass starts and written through as each hull moves, so it is current only during that pass.
   */
  private packed: Record<Side, Float64Array> = { A: new Float64Array(0), B: new Float64Array(0) };
  private packedLive = false;
  private readonly blocks = { A: new TargetBlocks(), B: new TargetBlocks() };
  private readonly indexed: Record<Side, TargetBlocks | undefined> = { A: undefined, B: undefined };

  enemyBlocks(side: Side): TargetBlocks | undefined {
    return this.packedLive ? this.indexed[side === 'A' ? 'B' : 'A'] : undefined;
  }

  private packPositions(): void {
    this.refreshSideCache();
    for (const side of ['A', 'B'] as const) {
      const list = this.sideCache[side];
      const blocks = this.indexed[side] = list.length >= 512 ? this.blocks[side] : undefined;
      if (this.packed[side].length < list.length * 3) this.packed[side] = new Float64Array(list.length * 3 + 96);
      const out = this.packed[side];
      if (blocks) {
        blocks.refresh(list, out);
        continue;
      }
      for (let k = 0; k < list.length; k++) { const pos = list[k].pos; out[3 * k] = pos.x; out[3 * k + 1] = pos.y; out[3 * k + 2] = pos.z; }
    }
    this.packedLive = true;
  }

  /** Packed positions of `enemiesOf(side)`, in the same order, or undefined outside a step's ship pass. */
  enemyPositions(side: Side): Float64Array | undefined {
    return this.packedLive ? this.packed[side === 'A' ? 'B' : 'A'] : undefined;
  }
  /** The fire aimed at each ship, as the share of it destroyed each second (see `fireOn`). Rebuilt every half
   * second and kept current in between as hulls change target. */
  private readonly targetLoads = new Map<string, number>();
  private targetLoadsAt = -Infinity;

  targetLoad(id: string): number {
    if (this.time - this.targetLoadsAt >= TARGET_LOAD_REFRESH) {
      this.targetLoadsAt = this.time;
      this.targetLoads.clear();
      this.loadFrom.clear();
      for (const ship of this.ships) {
        if (!ship.alive || ship.escaped || !ship.targetId) continue;
        const weight = this.loadWeight(ship);
        this.loadFrom.set(ship.id, weight);
        this.targetLoads.set(ship.targetId, (this.targetLoads.get(ship.targetId) ?? 0) + weight);
      }
    }
    return this.targetLoads.get(id) ?? 0;
  }
  /** What each hull last added to its target's load, so the same amount is taken off when it changes target. */
  private readonly loadFrom = new Map<string, number>();
  private loadWeight(ship: ShipState): number {
    const target = ship.targetId ? this.shipById.get(ship.targetId) : undefined;
    return target ? fireOn(ship, target) : 0;
  }

  noteTarget(ship: ShipState, previous: string | undefined): void {
    if (this.time - this.targetLoadsAt >= TARGET_LOAD_REFRESH) return; // The next question rebuilds the table.
    const was = this.loadFrom.get(ship.id) ?? 0;
    if (previous) this.targetLoads.set(previous, Math.max(0, (this.targetLoads.get(previous) ?? 0) - was));
    const weight = this.loadWeight(ship);
    this.loadFrom.set(ship.id, ship.targetId ? weight : 0);
    if (ship.targetId) this.targetLoads.set(ship.targetId, (this.targetLoads.get(ship.targetId) ?? 0) + weight);
  }

  getShip(id: string): ShipState | undefined {
    return this.shipById.get(id);
  }

  // ----------------------------------------------------------------- orders

  private takeFleet(fleetId: string | undefined): void {
    const fleet = fleetId ? this.fleets.get(fleetId) : undefined;
    if (!fleet) return;
    fleet.marching = false;
    for (const commander of this.commanders) if (commander.side === fleet.spec.side) {
      commander.release(fleet.spec.id);
      fleet.commandedBy = 'player';
      fleet.commandTask = undefined;
    }
  }

  /** Take a fleet from its side's commander without changing its orders, or hand it back. Handed back, it goes at
   * the enemy until the commander's next look gives it a task. Nothing happens on a side with no commander. */
  assignFleet(fleetId: string, to: 'command' | 'player'): void {
    const fleet = this.fleets.get(fleetId);
    const commander = fleet && this.commanders.find(c => c.side === fleet.spec.side);
    if (!fleet || !commander || this.finished) return;
    if (to === 'player') { this.takeFleet(fleetId); return; }
    commander.reclaim(fleetId);
    fleet.commandedBy = 'command';
    fleet.commandTask = undefined;
    for (const ship of this.ships) if (ship.fleetId === fleetId && ship.forcedTargetId) ship.forcedTargetId = undefined;
    this.command(fleetId, { order: 'attack' });
    this.emit({ t: this.time, type: 'order_issued', fleetId, order: 'returned to fleet command' });
  }
  laneHeight(fleet: FleetState): number {
    const { lane, base } = altitudeLane(this, fleet);
    return lane === 0 ? fleet.anchor.y : base + lane * (fleet.engagementRange ?? 0) * ALTITUDE_LANE_STEP;
  }
  waiting(): readonly FleetSpec[] { return this.pendingFleets; }
  /**
   * Where a commander has chosen to bring a waiting fleet in. The fleet's own entry in the timetable is left as it
   * is, and the new place is applied when it deploys. Replacing the entry lost the fleet to everything that knows
   * a waiting fleet by its entry: the Second Defence of Earth counts its waiting fleets that way, and stopped with
   * an error the moment the Reaper commander placed Harbinger's wave.
   */
  place(spec: FleetSpec, position: Vec3, heading: Vec3): void {
    if (this.pendingFleets.includes(spec)) this.placements.set(spec, { position, heading });
  }
  command(fleetId: string, patch: Partial<FleetOrders>, march = false): void {
    const fleet = this.fleets.get(fleetId);
    if (fleet) fleet.marching = march;
    this.issueOrders(fleetId, patch, false);
  }

  /** Issue orders to a fleet (player command). */
  issueOrders(fleetId: string, patch: Partial<FleetOrders>, announced = true): void {
    const fleet = this.fleets.get(fleetId);
    if (!fleet) return;
    if (fleet.spec.faction === 'reaper') {
      if (patch.order === 'retreat' || patch.order === 'withdraw') patch = { ...patch, order: 'attack' };
      if (patch.primaryFire === 'hold') patch = { ...patch, primaryFire: 'free' };
    }
    // A formation edit preserves an alignment hold. A navigation order
    // explicitly releases it. Never immobilise an ineligible fleet.
    if (patch.ftlWait && (!fleet.ftl || !['ready', 'charging'].includes(fleet.ftl.phase))) return;
    if (patch.ftlWait) patch = { ...patch, ftl: false };
    else if (fleet.orders.ftlWait && (patch.order || patch.ftl !== undefined)) patch = { ...patch, ftlWait: false };
    const prevFormation = fleet.orders.formation, prevSpacing = fleet.orders.spacing ?? 'standard';
    const prevOrder=fleet.orders.order;
    if (patch.order && patch.order !== 'attack' && fleet.guarding) fleet.guarding = false;
    fleet.orders = { ...fleet.orders, ...patch, ...(patch.position ? { position: scale(patch.position, S) } : {}) };
    if(patch.order==='retreat' && prevOrder!=='retreat'){
      for(const ship of this.ships)if(ship.fleetId===fleetId && ship.alive && !ship.escaped)
        this.retreatOrigins.set(ship.id,clone(ship.pos));
    }else if(patch.order && patch.order!=='retreat'){
      for(const ship of this.ships)if(ship.fleetId===fleetId)
        this.retreatOrigins.delete(ship.id);
    }
    if (fleet.orders.formation !== prevFormation || (fleet.orders.spacing ?? 'standard') !== prevSpacing) this.reassignSlots(fleet);
    if (patch.order === 'attack_target' && patch.targetId) {
      fleet.focusTargetId = patch.targetId;
      for (const s of this.ships) if (s.fleetId === fleetId && s.alive && s.role !== 'fighter') {
        s.forcedTargetId = patch.targetId;
        const target = this.shipById.get(patch.targetId);
        if (target?.alive && !target.escaped && target.side !== s.side) s.targetId = target.id;
        s.aiTimer = 0;
      }
    } else if (patch.order && patch.order !== 'attack_target') {
      for (const s of this.ships) if (s.fleetId === fleetId) s.forcedTargetId = undefined;
    }
    if (patch.order === 'escort' && patch.targetId) {
      for (const s of this.ships) if (s.fleetId === fleetId && (s.role === 'frigate' || s.role === 'cruiser')) s.escortId = patch.targetId;
    } else if (patch.order && patch.order !== 'escort') {
      for (const s of this.ships) if (s.fleetId === fleetId) s.escortId = undefined;
    }
    if (patch.order === 'withdraw' || patch.order === 'retreat') {
      this.comms(fleet.spec.side, 'withdraw', undefined, fleet);
    }
    if (!announced) return;
    // A navigation order from the player takes the fleet from its side's commander for good.
    if (patch.order) this.takeFleet(fleetId);
    if (patch.focusFire === true || patch.order === 'attack_target') this.comms(fleet.spec.side, 'focus_fire', undefined, fleet);
    if (patch.fightersDeployed === true) this.comms(fleet.spec.side, 'fighters_launch', undefined, fleet);
    const label = Object.entries(patch)
      .map(([k, v]) => `${k}=${typeof v === 'object' ? JSON.stringify(v) : String(v)}`)
      .join(', ');
    this.emit({ t: this.time, type: 'order_issued', fleetId, order: label });
  }

  novaStatus(fleetId: string): NovaStatus { return novaStatus(this, fleetId); }

  /** Resolve one manually ordered pulse between simulation ticks. No AI or automatic reload. */
  releaseNova(fleetId: string, targetId: string): boolean {
    const source = novaCarrier(this, fleetId);
    const target = this.getShip(targetId);
    if (!source || !isNovaTarget(this, fleetId, target)) return false;
    this.fleets.get(fleetId)!.novaSpent = true;
    const pos = clone(target.pos);
    const caught = this.ships.filter(s => novaAffected(this, s, pos));
    // Protection is simultaneous, even if Normandy's last escort is earlier in ship order.
    const protectedShip = caught.find(s => this.watch.protected(s));
    // Track points once per side, avoiding a full roster scan on every loss in a massed formation.
    const points = { A: this.sidePoints('A'), B: this.sidePoints('B') };
    let friendly = 0, destroyed = 0;
    source.stats.shotsFired++;
    source.stats.hits++;
    source.firstShotAt ??= this.time;
    this.lastShot = this.time;
    for (const ship of caught) {
      const allied = ship.side === source.side;
      const out = applyNovaDamage(ship, this.rng, this.time, ship === protectedShip);
      this.struck(ship);
      if (!allied) source.stats.damageDealt += out.hullDamage + out.barrierDamage;
      if (!out.destroyed) {
        this.watch.evade(ship, pos, this.time, !!out.heroGraze);
        continue;
      }
      destroyed++;
      if (allied) friendly++;
      const score = points[ship.side];
      if (ship.role !== 'fighter') score.remaining -= ship.pointValue;
      this.destroyShip(ship, allied ? undefined : source, score);
    }
    this.invalidateRoster();
    this.emit({ t: this.time, type: 'nova_burst', fleetId, shipId: source.id, targetId, pos,
      radius: NOVA_RADIUS, caught: caught.length, destroyed, friendly });
    return true;
  }

  /** Release one short, non-queued salvo without changing the current fire
   * policy. Every readiness and firing-solution constraint still applies. */
  releasePrimaryVolley(fleetId: string): boolean {
    const fleet = this.fleets.get(fleetId);
    if (this.finished || !fleet || fleet.spec.faction === 'reaper') return false;
    const eligible = this.ships.some(ship => ship.fleetId === fleetId && ship.alive && !ship.escaped && ship.weapons.some(w => isCommandedBattery(ship, w)));
    if (!eligible || !this.primaryVolleys.open(this.time, fleetId)) return false;
    this.emit({ t: this.time, type: 'primary_volley_issued', fleetId, side: fleet.spec.side });
    return true;
  }

  /** Pure HUD observation: reads the same live targeting and firing geometry
   * as tryFire, without touching target commitments, RNG or salvo clocks. */
  primaryBatteryStatus(shipId: string): PrimaryBatteryStatus | undefined {
    const ship = this.shipById.get(shipId);
    if (!ship) return undefined;
    const fleet = this.fleets.get(ship.fleetId);
    if (!fleet) return undefined;
    // Avoid refreshing the simulation's side cache from a UI read.
    const enemies = this.ships.filter(s => s.side !== ship.side && s.alive && !s.escaped);
    return this.observePrimaryBattery(ship, fleet, enemies);
  }

  /**
   * `counts` asks only for how many mounts are ready and how many are reloading, which is all a fleet's readout
   * shows. A mount that is reloading, overheated, out of ammunition or leaving is not ready whatever it could hit,
   * so its firing solution is not worked out; the others search through `nearby`, the index of where the ships are
   * that the simulation's own firing uses. Without it a gun with no target in reach walked every enemy: a hundred
   * and forty-four dreadnoughts closing on a thousand hulls made that 86 % of the interface's refresh (5.7 of
   * 6.7 ms under the profiler, four times a second, and again in the simulation thread for every snapshot it sends).
   */
  private observePrimaryBattery(ship: ShipState, fleet: FleetState, enemies: readonly ShipState[], counts = false, nearby?: () => WeaponTargetField): PrimaryBatteryStatus | undefined {
    const mounts = ship.weapons.filter(w => isCommandedBattery(ship, w));
    if (!mounts.length) return undefined;
    const shipId = ship.id;
    const getShip = (id: string) => this.shipById.get(id);
    const held = fleet.orders.primaryFire === 'hold';
    const volleyRemaining = this.primaryVolleys.remaining(this.time, ship.fleetId);
    let ready = 0, cooling = 0;
    const observations = mounts.map(w => {
      const cooldown = Math.max(0, w.cooldown / (0.4 + 0.6 * ship.subsystems.weapons));
      let reason: PrimaryBatteryReason = 'ready';
      if (!ship.alive) reason = 'destroyed';
      else if (ship.escaped) reason = 'escaped';
      else if (fleet.orders.order === 'retreat') reason = 'retreating';
      else if (w.ammo !== undefined && w.ammo <= 0) reason = 'out_of_ammo';
      else if (ship.overheated && w.def.heat > 0) reason = 'overheated';
      else if (cooldown > 0) { reason = 'cooling'; cooling++; }
      if (counts && reason !== 'ready') return { reason, cooldown, range: w.def.range, distance: undefined, targetId: undefined };
      const origin = weaponWorldOffset(ship, w);
      const solution = weaponTarget(ship, fleet, w, getShip, enemies, nearby?.(), () => this.enemyCapitalOnField(ship.side));
      const intended = solution ?? (counts ? undefined : batteryIntent(ship, fleet, getShip, enemies));
      const targetDistance = intended ? distance(origin, intended.pos) : undefined;
      if (reason === 'ready' && !solution) {
        if (!intended) reason = 'no_target';
        else if (targetDistance! > w.def.range) reason = 'out_of_range';
        else reason = 'aligning';
      }
      if (reason === 'ready') {
        ready++;
        if (volleyRemaining > 1e-8) {
          if (!this.primaryVolleys.allows(this.time, ship.fleetId, ship, w)) reason = 'coordinating';
        } else if (held) reason = 'held';
        else if (this.openingVolleys.holding(this.time, ship.fleetId, ship, w)) reason = 'coordinating';
        else if (fleet.orders.focusFire && this.hadesVolleys.secondsUntilRelease(this.time, ship.fleetId, ship, w, this.salvoOrdered(fleet)) > 1e-8) reason = 'coordinating';
      }
      return { reason, cooldown, range: w.def.range, distance: targetDistance, targetId: intended?.id };
    });
    const rank: Record<PrimaryBatteryReason, number> = {
      ready: 0, held: 1, coordinating: 2, cooling: 3, overheated: 4,
      out_of_range: 5, aligning: 6, no_target: 7, out_of_ammo: 8,
      retreating: 9, escaped: 10, destroyed: 11,
    };
    observations.sort((a, b) => rank[a.reason] - rank[b.reason] || a.cooldown - b.cooldown);
    const best = observations[0];
    return { shipId, reason: best.reason, ready, cooling, total: mounts.length, volleyRemaining,
      cooldownRemaining: best.cooldown, range: best.range, distance: best.distance,
      targetId: best.targetId, held };
  }

  fleetBatteryStatus(fleetId: string): FleetBatteryStatus {
    const fleet = this.fleets.get(fleetId);
    const result: FleetBatteryStatus = { fleetId, ready: 0, cooling: 0, total: 0,
      volleyRemaining: this.primaryVolleys.remaining(this.time, fleetId), held: fleet?.orders.primaryFire === 'hold' };
    if (!fleet) return result;
    // The index the last step fired from: its snapshot allows for a step's travel, the guns check each hull where it
    // is now, and nothing moves between steps, so a search through it finds what that step's firing would. Before
    // the first step there is none, and one of where the ships are now is built when the first gun needs it.
    let field = this.weaponTargetField;
    const nearby = () => (field ??= new WeaponTargetField(this.ships, 0));
    for (const ship of this.ships) {
      // Only an organic dreadnought carries a commanded battery (isCommandedBattery).
      if (ship.fleetId !== fleetId || ship.role !== 'dreadnought' || !ship.alive || ship.escaped) continue;
      // The search goes through the index, so the list of every enemy is not drawn up.
      const status = this.observePrimaryBattery(ship, fleet, NO_SHIPS, true, nearby);
      if (!status) continue;
      result.ready += status.ready;
      result.cooling += status.cooling;
      result.total += status.total;
    }
    return result;
  }

  /** Order a single ship (or selection) to attack a target. */
  orderShipsAttack(shipIds: string[], targetId: string): void {
    const target = this.shipById.get(targetId);
    if (!target || !target.alive || target.escaped) return;
    for (const id of shipIds) this.takeFleet(this.shipById.get(id)?.fleetId);
    for (const id of shipIds) {
      const s = this.shipById.get(id);
      if (s && s.alive && !s.escaped && target.side !== s.side) {
        s.forcedTargetId = targetId;
        s.targetId = targetId;
      }
    }
    const first = this.shipById.get(shipIds[0]);
    if (first) this.emit({ t: this.time, type: 'order_issued', fleetId: first.fleetId, order: `ships ${shipIds.length} attack ${targetId}` });
  }

  /**
   * The player's own order to one ship or several: go to a place, hold, take the helm, or fire down a line (see
   * `ShipCommand`). `null` gives the ships back to their fleets. Each ship's order stands until another replaces it
   * or it is cleared; a fleet's orders do not clear it. Dead and departed ships are passed over.
   */
  orderShips(shipIds: string[], order: ShipOrder | null): void {
    if (order) for (const id of shipIds) this.takeFleet(this.shipById.get(id)?.fleetId);
    let ordered = 0;
    let fleetId: string | undefined;
    for (const id of shipIds) {
      const s = this.shipById.get(id);
      if (!s || !s.alive || s.escaped) continue;
      const had = s.command?.kind;
      if (!order) s.command = undefined;
      else if (order.kind === 'move') s.command = { kind: 'move', position: scale(order.position, S) };
      else if (order.kind === 'hold') s.command = { kind: 'hold', position: clone(s.pos) };
      else if (order.kind === 'helm') {
        const heading = lengthSq(order.heading) > 1e-12 ? normalize(order.heading) : clone(s.heading);
        s.command = { kind: 'helm', heading, throttle: Math.max(0, Math.min(1, Number.isFinite(order.throttle) ? order.throttle : 0)) };
      } else {
        // Only a ship with a piercing gun can be given a line; any other is told to hold.
        const point = scale(order.point, S);
        s.command = s.weapons.some((w) => w.def.pierce) && lengthSq(sub(point, s.pos)) > 1e-9
          ? { kind: 'line', position: clone(s.pos), point } : { kind: 'hold', position: clone(s.pos) };
      }
      if (this.squads && s.squadStatus) this.squads.order(s,shipIds.length);
      // The helm is steered many times a second: only taking it is reported, not every touch of it.
      if (order?.kind !== 'helm' || had !== 'helm') { ordered++; fleetId ??= s.fleetId; }
      s.aiTimer = 0;
    }
    if (ordered && fleetId) this.emit({ t: this.time, type: 'order_issued', fleetId, order: `ships ${ordered} ${order ? order.kind : 'rejoin'}` });
  }

  private reassignSlots(fleet: FleetState): void {
    // A command changes destinations, never live positions, flight commands
    // or the station of an immobile gun platform.
    const mine = this.ships.filter(s => s.fleetId === fleet.spec.id && s.alive && !s.escaped && s.maxSpeed > 0);
    const slots = assignSlots(
      mine.map((s) => ({ id: s.id, classId: s.classId, role: s.role, lengthKm: s.lengthKm })),
      fleet.orders.formation,
      fleetSlotSeed(this.config.seed, fleet.spec.id),
      fleet.orders.spacing,
    );
    for (const s of mine) s.slot = slots.get(s.id) ?? s.slot;
    this.clearOfOtherFleets(fleet, mine);
    this.assignOpeningStations(fleet, mine);
  }

  // ------------------------------------------------------------------- loop

  /** Advance the simulation by one fixed step. */
  step(): void {
    if (this.finished) return;
    const dt = SIM_DT;
    this.time += dt;
    this.tick++;
    if (this.vancouver) surfaceBeat(this.ships, this.tick, this.time, dt, e => this.emit(e));

    // Reinforcements. A fleet on its way comes early when its side has fought and has no hull left on the field:
    // the battle no longer ends there (see checkEnd), and waiting out the timetable left the victors of the first
    // wave with nothing to shoot at, for 12 to 29 s in the Final Battle of Earth under prime_apex.
    if (this.pendingFleets.length > 0) {
      for (const side of ['A', 'B'] as const) {
        const next = this.pendingFleets.find((f) => f.side === side);
        if (!next || this.arrivalOf(next) <= this.time + EARLY_ARRIVAL_SECONDS) continue;
        let deployed = false;
        for (const fleet of this.fleets.values()) if (fleet.spec.side === side) { deployed = true; break; }
        if (!deployed || this.ships.some((s) => s.side === side && s.alive && !s.escaped && s.role !== 'fighter')) continue;
        this.broughtForward.set(next, this.time + EARLY_ARRIVAL_SECONDS);
        this.pendingFleets.sort((a, b) => this.arrivalOf(a) - this.arrivalOf(b));
      }
    }
    for (const commander of this.commanders) commander.step(this);
    const firstArrival = this.ships.length;
    while (this.pendingFleets.length > 0 && this.arrivalOf(this.pendingFleets[0]) <= this.time) {
      const due = this.pendingFleets.shift()!, at = this.placements.get(due);
      const f = at ? { ...due, ...at } : due;
      this.deployFleet(f);
      this.comms(f.side, 'battle_start', undefined, this.fleets.get(f.id));
    }

    const wave = this.ships.length > firstArrival;
    if (wave) this.formDefences(firstArrival);
    if (this.guarding || (wave && this.config.scenarioId === 'custom')) this.guarding = guardLine(this.ships, this.fleets, wave, canonHarvest(this));
    this.approach?.step(this, dt, event => this.emit(event));

    for (const fleet of this.fleets.values()) {
      fleet.commsCooldown = Math.max(0, fleet.commsCooldown - dt);
      fleet.coordinationPenalty = Math.max(0, fleet.coordinationPenalty - dt / 30);
      if (fleet.ftl?.phase === 'transit' || fleet.orders.ftlWait) fleet.advanceSpeed = 0;
      else fleetDecision(this, fleet, dt);
    }

    this.separationField = this.separationField
      ? this.separationField.refresh(this.ships, this.shipById)
      : new SeparationField(this.ships, this.shipById);
    // Snapshot targets before the per-ship move/fire loop, with a movement
    // allowance so targets entering range mid-tick remain eligible.
    this.missileField.reset();
    this.weaponTargetField = this.weaponTargetField
      ? this.weaponTargetField.refresh(this.ships, dt, CLOSING_SPRINT)
      : new WeaponTargetField(this.ships, dt, CLOSING_SPRINT);
    this.packPositions();
    // The side lists are this.ships in order, less the hulls that were gone when the tick began, so one cursor a
    // side finds each hull's place in its list as the pass reaches it.
    const listA = this.sideCache.A, listB = this.sideCache.B;
    let cursorA = 0, cursorB = 0;
    // Read length on each step so craft launched during this pass still act.
    for (let row = 0; row < this.ships.length; row++) {
      const ship = this.ships[row];
      let place = -1;
      if (ship.side === 'A') { if (listA[cursorA] === ship) place = cursorA++; }
      else if (listB[cursorB] === ship) place = cursorB++;
      if (!ship.alive || ship.escaped) continue;
      const fleet = this.fleets.get(ship.fleetId)!;
      // ApproachControl owns interpolation and the whole group's motion
      // in transit. No thrust, fighter launches or fire until the exit.
      if (fleet.ftl?.phase === 'transit') { ship.travel = false; continue; }
      // advanceMotion replaces position every fixed tick. Retain the old
      // position for interpolation, even during coast or stationary arrival.
      ship.prevPos = ship.pos;
      // The ship owns a dedicated interpolation vector. Keep it distinct
      // from the live heading without allocating a vector per ship per tick.
      copy(ship.prevHeading, ship.heading);
      ship.aiTimer -= dt;
      // A hull whose target has just died or left decides again now. It used to wait for its next turn, up to
      // three seconds, and spent them flying back toward its place in the formation.
      const lost = ship.targetId !== undefined && !this.isLive(this.shipById.get(ship.targetId));
      if (ship.aiTimer <= 0 || lost) {
        if (ship.aiTimer <= 0) ship.aiTimer = FACTIONS[ship.faction].doctrine.decisionInterval * (0.7 + 0.6 * this.rng.next());
        const wasWithdrawing = ship.withdrawing;
        shipDecision(this, ship, fleet);
        if (this.homeGuard && groundUnit(ship)) ship.withdrawing = false;
        if (ship.withdrawing && !wasWithdrawing) this.emit({ t: this.time, type: 'ship_withdrawing', shipId: ship.id });
      }
      this.updateMovement(ship, fleet, dt);
      if (place >= 0) {
        const out = this.packed[ship.side];
        out[3 * place] = ship.pos.x; out[3 * place + 1] = ship.pos.y; out[3 * place + 2] = ship.pos.z;
        this.indexed[ship.side]?.include(place, ship.pos);
      }
      this.updateHousekeeping(ship, dt);
      if (ship.hangar) this.updateCarrier(ship, fleet, dt);
      this.updateWeapons(ship, fleet, dt, row);
    }
    this.packedLive = false;

    // Build after ship movement: every projectile sees current target positions.
    if (this.vancouver && this.homeGuard) this.homeGuard.crush(this.time,(unit,walker) => this.destroyShip(unit,walker));
    if (this.projectiles.length || this.discharges.size) {
      const field = this.projectileField = this.projectileField?.refresh(this.ships) ?? new ProjectileBroadphase(this.ships);
      if (this.discharges.size) {
        let count = 0;
        for (const [mount, stream] of this.discharges) {
          if (stream.step(dt, field, this.beamDamage)) this.streams[count++] = stream.view;
          else this.discharges.delete(mount);
        }
        this.streams.length = count;
      }
      if (this.projectiles.length) this.updateProjectiles(dt, field);
    }
    this.updateMissiles(dt);
    for (const f of this.flashes) f.ttl -= dt;
    this.flashes = this.flashes.filter((f) => f.ttl > 0);

    this.checkEscapes();
    this.checkEnd();
  }

  private isLive(ship: ShipState | undefined): boolean {
    return !!ship && ship.alive && !ship.escaped;
  }

  /** Run to completion (headless). Returns the result. */
  run(maxSteps = 200_000): BattleResult {
    let n = 0;
    while (!this.finished && n++ < maxSteps) this.step();
    if (!this.finished) this.end('draw', 'Simulation step limit reached');
    return this.result!;
  }

  // --------------------------------------------------------------- movement

  private updateMovement(ship: ShipState, fleet: FleetState, dt: number): void {
    if (this.vancouver && walkingRig(ship)) return march(ship, dt, this.time);
    if (this.homeGuard && groundUnit(ship)) {
      if (this.squads && ship.squadStatus) this.squads.move(ship,dt);
      else this.homeGuard.move(ship,this.time,dt);
      const target = ship.targetId && this.shipById.get(ship.targetId);
      if (target) this.turnTo(ship,sub(target.pos,ship.pos),dt);
      return;
    }
    const goal: MovementGoal = fleet.orders.ftlWait && !ship.command
      ? { position: slotToWorld(fleet.anchor, fleet.heading, ship.openingSlot ?? ship.slot), speedFraction: 1 }
      : movementGoal(this, ship, fleet);
    if (goal.travelSpeed && this.weaponTargetField?.inContact(ship, shipEngagementRange(ship) + ship.lengthKm * .5)) {
      goal.travelSpeed = undefined;
      goal.sprint = 1;
    }
    goal.avoidanceAcceleration = this.separationField?.acceleration(ship, goal.openLanes);
    if (ship.isNormandy) {
      const freeToJump = !this.config.openEnded && !fleet.orders.ftlWait && fleet.ftl?.phase !== 'charging' &&
        (fleet.orders.order === 'attack' || fleet.orders.order === 'retreat') &&
        this.enemiesOf(ship.side).length > 0 && !this.pendingFleets.some(f => f.side === ship.side);
      this.watch.steer(ship, goal, this.time, freeToJump);
    }
    if (ship.classId === 'utah_sr4') this.watch.trackTarget(ship, this.time);
    const engineFactor = 0.25 + 0.75 * ship.subsystems.engines;
    const maxSpeed = ship.maxSpeed * engineFactor;
    const pilot = ship.isNormandy ? this.watch.controller(ship)
      : usesPilotControls(ship) && !ship.command ? fighterController(ship) : undefined;
    const before = ship.vel;
    // Aim for a place over the ground, then hold the hull off it whatever it did on the way.
    const ground = ship.maxSpeed > 0 ? this.surface : undefined;
    if (ground) goal.position = clearOfGround(goal.position, ship.radiusKm, ground);
    if (this.vancouver) {
      goal.position = {...goal.position, y:Math.max(goal.position.y,flightFloor(ship))};
      goal.travelSpeed = undefined;
      goal.sprint = 1;
    }
    advanceMotion(ship, goal, dt, pilot);
    if (this.vancouver) overCity(ship);
    if (ground) {
      const clear = clearOfGround(ship.pos, ship.radiusKm, ground);
      if (clear !== ship.pos) { ship.pos = clear; ship.vel = slideOverGround(ship.vel, clear, ground); }
    }
    ship.travel = !!goal.travelSpeed;
    ship.travelApproach = ship.travel || (!!ship.travelApproach && !ship.stats.shotsFired);
    const speed = length(ship.vel);
    if (pilot) return turnFighter(ship, pilot, goal.face, before, speed, dt);

    // Heading.
    let faceDir: Vec3 | undefined;
    if (goal.face) faceDir = sub(goal.face, ship.pos);
    else if (speed > maxSpeed * 0.15) faceDir = ship.vel;
    else if (ship.role !== 'fighter') faceDir = fleet.heading;
    this.turnTo(ship,faceDir,dt);
  }

  private turnTo(ship: ShipState, faceDir:Vec3|undefined, dt:number):void {
    if (faceDir && lengthSq(faceDir) > 1e-8) {
      const target = this.surface && isSurfaceGun(ship.classId) ? layAboveHorizon(normalize(faceDir)) : normalize(faceDir);
      const cur = ship.heading;
      const cosA = Math.max(-1, Math.min(1, dot(cur, target)));
      const angle = Math.acos(cosA);
      // Combat-mass Reapers rotate deliberately; their high-speed turn relies on
      // mass-lightening not available while firing a capital main beam.
      const combatMass = ship.faction === 'reaper' && ship.role === 'reaper_capital' ? 0.72 : 1;
      const maxTurn = ship.turnRate * combatMass * (0.3 + 0.7 * ship.subsystems.engines) * dt;
      if (angle <= maxTurn || angle < 1e-4) ship.heading = target;
      else {
        // Rotate cur towards target around their common normal.
        let axis = cross(cur, target);
        if (lengthSq(axis) < 1e-8) axis = v3(0, 1, 0);
        axis = normalize(axis);
        const c = Math.cos(maxTurn);
        const s = Math.sin(maxTurn);
        // Rodrigues rotation. Form the three sums directly, in the same
        // order as the vector expression, without six temporary vectors.
        const k = dot(axis, cur) * (1 - c);
        const x = cur.x * c + (axis.y * cur.z - axis.z * cur.y) * s + axis.x * k;
        const y = cur.y * c + (axis.z * cur.x - axis.x * cur.z) * s + axis.y * k;
        const z = cur.z * c + (axis.x * cur.y - axis.y * cur.x) * s + axis.z * k;
        ship.heading = normalize(v3(x, y, z));
      }
    }
  }

  private updateHousekeeping(ship: ShipState, dt: number): void {
    // Barrier regeneration after a pause in incoming fire.
    if (ship.travel) spendTravelPower(ship, dt);
    else if (ship.barriers < ship.maxBarriers && this.time - ship.lastHitAt > 3) {
      ship.barriers = Math.min(ship.maxBarriers, ship.barriers + ship.barrierRegen * dt);
    }
    // Heat.
    ship.heat = Math.max(0, ship.heat - ship.heatCapacity * 0.08 * dt);
    if (ship.overheated && ship.heat < ship.heatCapacity * 0.55) ship.overheated = false;
    if (!ship.overheated && ship.heat > ship.heatCapacity) ship.overheated = true;
  }

  private updateCarrier(ship: ShipState, fleet: FleetState, dt: number): void {
    if (!ship.hangar) return;
    const h = ship.hangar;
    const oculus = h.classId === 'reaper_oculus';
    // A fleet that was given its Oculus by its orders (FleetSpec.oculus) launches them under any rules.
    const asked = fleet.spec.oculus !== undefined;
    const oculusRoom = oculus ? Math.max(0, (asked ? OCULUS_FLEET_LIMIT : 24) - (this.oculusLaunchCount.get(fleet.spec.id) ?? 0)) : Infinity;
    // Generic canon scenarios preserve their existing fleet roster. Oculus
    // wings auto-deploy only in explicit Reaper Hardcore engagements; scenario
    // designers may still place Oculus fighters directly in any battle.
    if (fleet.orders.fightersDeployed && h.remaining > 0 && oculusRoom > 0 &&
        (!oculus || asked || !!this.rules.special.reaperHardcore)) {
      h.launchTimer -= dt;
      if (h.launchTimer <= 0) {
        h.launchTimer = 0.4;
        const n = Math.min(2, h.remaining, oculusRoom);
        for (let i = 0; i < n; i++) {
          const f = this.createShip(h.classId, fleet.spec, undefined, ship.id);
          const number = this.fighterLaunchSerial.get(ship.id) ?? 0;
          this.fighterLaunchSerial.set(ship.id, number + 1);
          const lane = number % 4 - 1.5;
          const wing = Math.floor(number / 4);
          // It leaves by a bay (carrierBays.ts): the one on its side of the wing, thrown the way that bay faces
          // with the carrier's own way on it. (It used to appear in the space ahead of the bow.)
          if (oculus) {
            // A Reaper has no bays: its Oculus form ahead of it, as they always did.
            f.pos = add(ship.pos, rotateY(v3(lane * 0.30, -0.06, 0.18 + wing * 0.11), Math.atan2(ship.heading.x, ship.heading.z)));
            f.heading = clone(ship.heading);
            f.vel = scale(ship.heading, 0.6);
          } else {
            const bay = bayInBattle(ship, lane >= 0 ? 0 : 1);
            // Two leave a bay together: side by side across its mouth, never from one point. (Two craft in one
            // place have no way to give way to each other.)
            const across = rotateY(v3(Math.sign(lane) * (Math.abs(lane) - 1) * 0.14, 0, 0), Math.atan2(ship.heading.x, ship.heading.z));
            f.pos = add(add(bay.at, across), scale(bay.out, 0.03));
            f.heading = clone(bay.out);
            f.vel = add(scale(bay.out, 0.6), ship.vel);
          }
          f.prevPos = clone(f.pos);
          f.prevHeading = clone(f.heading);
          // Repeatable four-craft wing structure, with spacing across wings.
          f.slot = v3(lane * 1.45 * S, (1.1 + wing * 0.65 + (number % 2) * 0.25) * S,
            (2.5 + wing * 1.30) * S);
          this.ships.push(f);
          this.shipById.set(f.id, f);
          this.emit({ t: this.time, type: 'ship_deployed', shipId: f.id, classId: f.classId, faction: f.faction, side: f.side, name: f.name });
        }
        h.remaining -= n;
        if (oculus) this.oculusLaunchCount.set(fleet.spec.id,
          (this.oculusLaunchCount.get(fleet.spec.id) ?? 0) + n);
        if (h.remaining === 0 || h.remaining % 8 === 0) this.emit({ t: this.time, type: 'fighters_launched', carrierId: ship.id, count: n });
      }
    }
    // Recall: fighters near the carrier return to the hangar.
    if (!fleet.orders.fightersDeployed) {
      for (const f of this.carrierFighters.get(ship.id) ?? []) {
        if (f.carrierId === ship.id && f.alive && !f.escaped && distance(f.pos, ship.pos) < ship.lengthKm) {
          f.escaped = true; // Treated as recovered: not a loss, no longer in battle.
          f.alive = true;
          h.remaining++;
        }
      }
    }
    // Rearming: fighters that have spent their torpedoes reload alongside the carrier.
    for (const f of this.carrierFighters.get(ship.id) ?? []) {
      if (f.carrierId !== ship.id || !f.alive || f.escaped) continue;
      if (f.stationTimer !== undefined && !f.rearming) {
        // Out of torpedoes but not of ammunition: it strafes until its time on station is up.
        f.stationTimer -= dt;
        if (f.stationTimer > 0) continue;
        f.stationTimer = undefined;
        f.rearming = true;
      }
      if (!f.rearming) continue;
      if (distance(f.pos, ship.pos) > ship.lengthKm * 1.5) continue;
      f.rearmTimer = (f.rearmTimer ?? REARM_SECONDS) - dt;
      if (f.rearmTimer > 0) continue;
      for (const w of f.weapons) if (w.def.magazine !== undefined) w.ammo = deploymentAmmo(this.config, w.def);
      f.rearming = false;
      f.rearmTimer = undefined;
      this.emit({ t: this.time, type: 'fighter_rearmed', shipId: f.id, carrierId: ship.id });
    }
  }

  // ---------------------------------------------------------------- weapons

  private weaponWorldOffset(ship: ShipState, w: WeaponState): Vec3 {
    return weaponWorldOffset(ship, w);
  }

  private inArc(ship: ShipState, w: WeaponState, target: Vec3): boolean {
    return inWeaponArc(ship, w, target);
  }

  private readonly beamDamage = (ship: ShipState, target: ShipState, w: WeaponState, dmg: number,
                                 pos = w.beamEnd, from = w.beamStart) => {
    const impact = hardcoreReaperBeamDamage(this.rules, ship, target, w.def, dmg);
    const out = applyDamage(target, impact, w.def, this.rng, this.time, this.watch.protected(target));
    if (target.isNormandy) this.watch.evade(target, from ?? ship.pos, this.time, !!out.heroGraze);
    this.struck(target);
    ship.stats.damageDealt += out.hullDamage + out.barrierDamage;
    // A stream can end before the next displayed frame. Keep only its
    // rupture contact, independently of the pooled live stream geometry.
    if (out.barriersCollapsed) this.discipline.exposed(target, this.time);
    if (out.barriersCollapsed) this.emit({ t: this.time, type: 'barriers_down', shipId: target.id,
      pos: pos && clone(pos), from: from && clone(from), damage: out.barrierDamage });
    if (out.subsystem) this.emit({ t: this.time, type: 'subsystem_disabled', shipId: target.id, subsystem: out.subsystem.name, level: out.subsystem.level });
    if (out.destroyed) this.destroyShip(target, ship);
    return out;
  };

  private updateWeapons(ship: ShipState, fleet: FleetState, dt: number, row: number): void {
    const wpnFactor = 0.4 + 0.6 * ship.subsystems.weapons;
    // All mounts act at the same hull position. A negative broad-phase query
    // covers every shorter range on this ship. Missiles are tested separately.
    let emptyRange = -1, envelope = -1;
    const field = this.weaponTargetField;
    let noSolution: WeaponState | undefined;
    for (const w of ship.weapons) {
      // Stream contact is resolved after all movement, alongside projectiles.
      if (w.beamRemaining > 0 && ship.faction === 'reaper' && isReaperStream(w.def.id)) {
        if (!this.discharges.has(w)) {
          // A restored active mount can start mid-discharge.
          const target = w.beamTargetId ? this.shipById.get(w.beamTargetId) : undefined;
          w.beamRemaining = Math.max(0, w.beamRemaining - dt);
          if (target && w.beamRemaining > 0) {
            this.discharges.set(w, new ReaperDischarge(ship, w, target, this.weaponWorldOffset(ship, w), w.beamHit));
          } else w.beamRemaining = 0;
        }
        continue;
      }
      if (w.beamRemaining > 0) {
        w.beamRemaining -= dt;
        const target = w.beamTargetId ? this.shipById.get(w.beamTargetId) : undefined;
        w.beamStart = this.weaponWorldOffset(ship, w);
        if (target && target.alive && !target.escaped && distance(w.beamStart, target.pos) <= w.def.range && w.beamHit && inWeaponArc(ship, w, target.pos, w.beamStart)) {
          w.beamEnd = w.beamLocalHit ? worldHullContact(target, w.beamLocalHit) : clone(target.pos);
          const dmg = w.def.damage * dt * (w.beamGlance ?? 1);
          this.beamDamage(ship, target, w, dmg);
        } else if (!w.beamHit && target?.alive && !target.escaped && w.beamEnd) {
          // Missed beam keeps pointing at its miss point.
        } else {
          w.beamRemaining = 0;
        }
        if (w.beamRemaining <= 0) {
          w.beamTargetId = undefined;
          w.beamEnd = undefined;
          w.beamStart = undefined;
          w.beamLocalHit = undefined;
          w.beamGlance = undefined;
        }
        continue;
      }
      w.cooldown -= dt * wpnFactor;
      // Heat-limited point-defence bursts recover while the mount is silent.
      if (w.def.burst && w.burstLeft !== undefined && w.burstLeft <= 0) {
        w.burstRecover -= dt;
        if (w.burstRecover > 0) continue;
        w.burstLeft = w.def.burst.shots;
      }
      if (w.cooldown > 0) continue;
      if (w.ammo !== undefined && w.ammo <= 0) continue;
      if (ship.overheated && w.def.heat > 0) continue;
      if (fleet.orders.order === 'retreat' && ship.role !== 'fighter' && w.def.arc < 180) continue;
      // Under the player's order to fire down a line, a piercing gun fires down that line and at nothing else.
      if (ship.command?.kind === 'line' && w.def.pierce) { this.fireDownLine(ship, fleet, w, ship.command.point); continue; }
      // Mounts grouped on the same hardpoint share firing geometry. Reuse
      // only an empty target search, never a hit, roll, cooldown or salvo decision.
      if (noSolution && noSolution.def === w.def && noSolution.facing === w.facing &&
          noSolution.offset.x === w.offset.x && noSolution.offset.y === w.offset.y && noSolution.offset.z === w.offset.z) continue;
      if (field) {
        if (envelope < 0) envelope = this.mountReach(ship, row);
        const range = w.def.range;
        const guard = range + envelope + 1e-6;
        if (range <= emptyRange || !field.hasCandidates(ship.side, ship.pos, guard)) {
          emptyRange = Math.max(emptyRange, range);
          if (!this.missiles.length || !w.def.antiSmall || w.def.kind !== 'gardian' ||
              !this.missileField.nearby(this.missiles, ship.side, ship.pos, guard).length) {
            noSolution = w;
            continue;
          }
        }
      }
      noSolution = this.tryFire(ship, fleet, w);
    }
  }

  /** A warship has been hit: its fleet is in the battle and does not hold its fire. A fighter's loss is not the fleet's. */
  private struck(target: ShipState): void {
    if (target.role === 'fighter') return;
    const fleet = this.fleets.get(target.fleetId);
    if (!fleet) return;
    fleet.underFire = true;
    this.open(fleet);
  }

  /** The fleet has joined the battle: its hulls leave the order of the approach for their own stations. */
  private open(fleet: FleetState): void {
    if (fleet.opened) return;
    fleet.opened = true;
    fleet.openedAt = this.time;
  }

  /** The guns of one kind in a fleet's opening battery: loaded spinal mounts on hulls still fighting. */
  private openingGuns(fleetId: string, weaponId: string): number {
    let guns = 0;
    for (const ship of this.ships) {
      if (ship.fleetId !== fleetId || !ship.alive || ship.escaped || ship.withdrawing) continue;
      for (const w of ship.weapons) if (w.def.id === weaponId && (w.ammo === undefined || w.ammo > 0) && isOpeningBattery(ship, w)) guns++;
    }
    return guns;
  }

  /** Mount offsets are fixed for the life of a hull. System transfers
   * can compact the roster, so a row is only valid for the same ship. */
  private mountReach(ship: ShipState, row: number): number {
    const saved = this.mountReaches[row];
    if (saved?.ship === ship) return saved.reach;
    let reach = 0;
    for (const weapon of ship.weapons) reach = Math.max(reach, length(weapon.offset));
    this.mountReaches[row] = { ship, reach };
    return reach;
  }

  /**
   * A piercing gun under the player's order to fire down a line: when the mount bears on the point given, a round
   * is sent at it, aimed true (there is no target to miss), and flies on past it to the end of its reach. The gun
   * is loaded, cooled and supplied as for any shot. What the round strikes on the way is the battle's affair.
   */
  private fireDownLine(ship: ShipState, fleet: FleetState, w: WeaponState, point: Vec3): void {
    const def = w.def;
    if (!this.inArc(ship, w, point)) return;
    const origin = this.weaponWorldOffset(ship, w);
    const way = sub(point, origin);
    if (lengthSq(way) < 1e-9) return;
    this.open(fleet);
    w.cooldown = def.cooldown * (0.95 + 0.1 * this.rng.next());
    ship.heat += def.heat;
    ship.stats.shotsFired++;
    if (w.ammo !== undefined) {
      w.ammo--;
      if (w.ammo <= 0 && !ship.weapons.some((o) => o.def.id === def.id && (o.ammo ?? 1) > 0)) this.emit({ t: this.time, type: 'ammunition_depleted', shipId: ship.id, weaponId: def.id });
    }
    ship.firstShotAt ??= this.time;
    this.emit({ t: this.time, type: 'weapon_fired', shipId: ship.id, weaponId: def.id, targetId: ship.targetId ?? '', weaponIndex: w.index, kind: def.kind });
    this.projectiles.push({
      id: this.nextId++, shooterId: ship.id, side: ship.side, weapon: def, pos: clone(origin), prevPos: clone(origin),
      vel: scale(normalize(way), def.projectileSpeed), ttl: (def.range * 1.6) / def.projectileSpeed + 0.5, intendedTargetId: ship.targetId ?? '',
    });
  }

  /** The fleet's heaviest guns go on firing as one only at a target the player has named (volleys.ts). */
  private salvoOrdered(fleet: FleetState): boolean {
    return this.massedFire || fleet.orders.order === 'attack_target';
  }

  /** Whether this gun should leave this target to those already on it. */
  private hasEnough(ship: ShipState, fleet: FleetState, w: WeaponState, target: ShipState): boolean {
    if (this.massedFire || ship.forcedTargetId === target.id || (fleet.orders.order === 'attack_target' && fleet.orders.targetId === target.id)) return false;
    if (!target.isNormandy && this.openingVolleys.opening(this.time, fleet.spec.id, ship, w)) return false;
    if (isCommandedBattery(ship, w) && this.primaryVolleys.remaining(this.time, fleet.spec.id) > 1e-8) return false;
    return this.discipline.full(ship, target, this.time);
  }

  /** Returns the mount only when no target was available for its geometry. */
  private tryFire(ship: ShipState, fleet: FleetState, w: WeaponState): WeaponState | undefined {
    const def = w.def;
    const origin = this.weaponWorldOffset(ship, w);
    let target: ShipState | undefined;
    let missile: Missile | undefined;

    if (def.antiSmall) {
      // Point defence: missiles threatening our side first, then fighters, then (lasers) anything close.
      let best = Infinity;
      if (def.kind === 'gardian' && this.missiles.length) {
        for (const i of this.missileField.nearby(this.missiles, ship.side, origin, def.range)) {
          const m = this.missiles[i];
          const d = distance(origin, m.pos);
          const tgt = this.shipById.get(m.targetId);
          const threatBonus = tgt && tgt.id === ship.id ? 0.5 : fleet.orders.pointDefenceMissiles ? 0.6 : 1;
          if (d * threatBonus < best) {
            best = d * threatBonus;
            missile = m;
          }
        }
      }
      if (!missile) {
        // Fighters always take precedence, even over a nearer hull. One
        // traversal also finds the fallback for GARDIAN and strafing craft.
        const strafe = def.kind === 'gardian' || def.id === 'oculus_beam' || ship.role === 'fighter';
        let bestIndex = Infinity, fighterFound = false;
        const consider = (e: ShipState, index: number) => {
          if (!e.alive || e.escaped) return;
          const fighter = e.role === 'fighter';
          if (!fighter && (!strafe || fighterFound)) return;
          const d = distance(origin, e.pos);
          if (d > def.range) return;
          if (fighter === fighterFound && (d > best || (d === best && index >= bestIndex))) return;
          if (!inWeaponArc(ship, w, e.pos, origin)) return;
          fighterFound = fighter;
          best = d;
          bestIndex = index;
          target = e;
        };
        if (this.weaponTargetField) this.weaponTargetField.forRange(ship.side, origin, def.range, consider);
        else this.enemiesOf(ship.side).forEach(consider);
      }
      if (!missile && !target) return w;
    } else {
      target = weaponTarget(ship, fleet, w, id => this.shipById.get(id), this.enemiesOf(ship.side), this.weaponTargetField, () => this.enemyCapitalOnField(ship.side), origin,
        enemy => this.hasEnough(ship, fleet, w, enemy));
      // Other mounts of this kind may still have a target of their own.
      if (!target) return w;
    }

    if (this.approach && target && this.fleets.get(target.fleetId)?.ftl?.phase === 'transit') return;
    const emplaced = isSurfaceGun(ship.classId) || (this.homeGuard && groundUnit(ship));
    const commanded = isCommandedBattery(ship, w);
    const manualWindow = commanded && this.primaryVolleys.remaining(this.time, fleet.spec.id) > 1e-8;
    if (commanded) {
      if (manualWindow && !this.primaryVolleys.allows(this.time, fleet.spec.id, ship, w)) return;
      if (!manualWindow && fleet.orders.primaryFire === 'hold') return;
    }
    // A manual command releases ready spinal mounts immediately. It never
    // resets a cooldown, creates a firing solution, or moves the HADES clock.
    // The fleet's first volley: its spinal guns of one kind hold until most of them bear, then fire together. A
    // gun reaches this line only when it is loaded with a target in range and in its arc, so one that cannot bear
    // holds nobody; the player's own release opens the battery at once.
    if (manualWindow) this.openingVolleys.open(this.time, fleet.spec.id, w);
    // A gun on the ground is laid by itself, over a reload longer than most volleys: it waits for nobody.
    else if (!emplaced && !this.openingVolleys.canFire(this.time, fleet.spec.id, ship, w, !!fleet.underFire, () => this.openingGuns(fleet.spec.id, def.id))) return;
    if (!manualWindow && !emplaced && fleet.orders.focusFire && !this.hadesVolleys.canFire(this.time, fleet.spec.id, ship, w, this.salvoOrdered(fleet))) return;
    if (manualWindow) this.primaryVolleys.fired(fleet.spec.id, ship, w);

    // Fire.
    if (!def.antiSmall && ship.role !== 'fighter') this.open(fleet);
    const reloadJitter = 0.95 + 0.1 * this.rng.next();
    const fixedReload = def.id === 'klendagon_rift' || (this.rules.strictLore && def.id === 'alliance_dn_main');
    w.cooldown = def.cooldown * (fixedReload ? 1 : reloadJitter);
    ship.heat += def.heat;
    ship.stats.shotsFired++;
    if (w.burstLeft !== undefined && def.burst) {
      w.burstLeft--;
      if (w.burstLeft <= 0) w.burstRecover = def.burst.recovery;
    }
    if (w.ammo !== undefined) {
      w.ammo--;
      if (w.ammo <= 0 && !ship.weapons.some((o) => o.def.id === def.id && (o.ammo ?? 1) > 0)) {
        this.emit({ t: this.time, type: 'ammunition_depleted', shipId: ship.id, weaponId: def.id });
        if (ship.role === 'fighter' && ship.carrierId) {
          // Empty fighters can still strafe escorts. On a capital run
          // clear the hull and return for a fresh rack without loitering.
          ship.stationTimer = target && mobileCapital(target) ? 5 : STATION_SECONDS;
        }
      }
    }
    if (ship.firstShotAt === undefined) {
      ship.firstShotAt = this.time;
      if (!this.engagementAnnounced.has(fleet.spec.id) && ship.role !== 'fighter') {
        this.engagementAnnounced.add(fleet.spec.id);
        this.comms(ship.side, 'engage', undefined, fleet);
      }
    }
    const targetId = target?.id ?? `missile-${missile!.id}`;
    this.emit({ t: this.time, type: 'weapon_fired', shipId: ship.id, weaponId: def.id, targetId, weaponIndex: w.index, kind: def.kind });

    const coordination = 1 - fleet.coordinationPenalty * 0.5;

    if (missile) {
      const p = Math.min(0.95, def.accuracy * (0.5 + 0.5 * ship.subsystems.sensors) * coordination);
      this.flashes.push({ from: origin, to: clone(missile.pos), kind: ship.faction === 'reaper' ? 'reaper_pd' : 'gardian', signature: def.signature, ttl: 0.12 });
      if (this.rng.chance(p)) {
        missile.hp -= def.damage;
        ship.stats.hits++;
        if (missile.hp <= 0) {
          missile.alive = false;
          this.emit({ t: this.time, type: 'missile_intercepted', missileId: missile.id, interceptorId: ship.id, pos: clone(missile.pos) });
        }
      }
      return;
    }
    if (!target) return;

    const dist = distance(origin, target.pos);
    const closing = length(sub(target.vel, ship.vel));
    const baseChance = hitProbability(ship, target, def, dist, closing, this.rules.id);
    const calibrated = ship.classId === 'utah_sr4' && def.kind === 'mass_accelerator' && def.arc <= 20;
    const p = (calibrated ? Math.min(.98, baseChance * this.watch.accuracy(ship, target.id, this.time)) : baseChance) * coordination;
    if (!def.antiSmall && target.role !== 'fighter')
      this.discipline.fired(ship, target, w, p, ship.targetId === target.id ? fireOn(ship, target) : 1 / secondsToDestroy(ship, target, w.facing), dist, this.time);

    switch (def.kind) {
      case 'mass_accelerator': {
        const aim = interceptPoint(origin, target.pos, target.vel, def.projectileSpeed);
        const hit = this.rng.chance(p);
        let aimPoint = hit ? spreadProjectileAim(aim, origin, target, ship.stats.shotsFired, w.index) : aim;
        if (!hit) {
          // Deliberate miss offset larger than the target's bounding sphere.
          const dir = normalize(sub(aim, origin));
          let perp = cross(dir, v3(0, 1, 0));
          if (lengthSq(perp) < 1e-6) perp = v3(1, 0, 0);
          perp = normalize(perp);
          const up = cross(perp, dir);
          const ang = this.rng.next() * Math.PI * 2;
          const mag = massMissRadius(ship, target, def, this.rng.next());
          aimPoint = add(aim, add(scale(perp, Math.cos(ang) * mag), scale(up, Math.sin(ang) * mag)));
        }
        const dir = normalize(sub(aimPoint, origin));
        this.projectiles.push({
          id: this.nextId++,
          shooterId: ship.id,
          side: ship.side,
          weapon: def,
          pos: clone(origin),
          prevPos: clone(origin),
          vel: scale(dir, def.projectileSpeed),
          ttl: (def.range * 1.6) / def.projectileSpeed + 0.5,
          intendedTargetId: target.id,
        });
        break;
      }
      case 'thanix':
      case 'reaper_beam': {
        const hit = this.rng.chance(p);
        w.beamRemaining = def.beamDuration ?? 1.5;
        w.beamTargetId = target.id;
        if (ship.faction === 'reaper' && isReaperStream(def.id)) {
          // Paired capital emitters sweep in their own mount patterns. The
          // destroyer's single tight rake can graze either side of a hull.
          const missAngle = !hit && ship.role === 'reaper_destroyer' ? this.rng.next() * Math.PI * 2 : undefined;
          this.discharges.set(w, new ReaperDischarge(ship, w, target, origin, hit, missAngle));
          break;
        }
        w.beamHit = hit;
        if (hit) ship.stats.hits++;
        w.beamStart = origin;
        w.beamLocalHit = hit ? beamContactLocal(ship, target, ship.stats.shotsFired, w.index) : undefined;
        if (hit && w.beamLocalHit) {
          w.beamEnd = worldHullContact(target, w.beamLocalHit);
          w.beamGlance = glanceMultiplier(sub(w.beamEnd, origin), w.beamEnd, target);
        } else {
          w.beamGlance = undefined;
          const dir = normalize(sub(target.pos, origin));
          let perp = cross(dir, v3(0, 1, 0));
          if (lengthSq(perp) < 1e-6) perp = v3(1, 0, 0);
          perp = normalize(perp);
          const mag = target.radiusKm * 2.5 + 0.3;
          const ang = this.rng.next() * Math.PI * 2;
          const up = cross(perp, dir);
          w.beamEnd = add(addScaled(target.pos, dir, 6), add(scale(perp, Math.cos(ang) * mag), scale(up, Math.sin(ang) * mag)));
        }
        break;
      }
      case 'gardian': {
        this.flashes.push({ from: origin, to: clone(target.pos), kind: ship.faction === 'reaper' ? 'reaper_pd' : 'gardian', signature: def.signature, ttl: 0.1 });
        if (this.rng.chance(p)) {
          this.applyHit(ship, target, def, def.damage, clone(target.pos));
        }
        break;
      }
      case 'disruptor_torpedo':
      case 'missile': {
        const dir = normalize(sub(target.pos, origin));
        this.missiles.push({
          id: this.nextId++,
          shooterId: ship.id,
          side: ship.side,
          weapon: def,
          pos: clone(origin),
          prevPos: clone(origin),
          vel: scale(dir, def.projectileSpeed),
          targetId: target.id,
          hp: def.missileHp ?? 10,
          ttl: (def.range * 2.5) / def.projectileSpeed + 4,
          alive: true,
        });
        break;
      }
    }
  }

  private applyHit(shooter: ShipState, target: ShipState, weapon: EffectiveWeapon, damage: number, pos: Vec3, glancing = false, through?: number, trailOrigin?: Vec3): void {
    const out = applyProjectileDamage(target, damage, weapon, this.rng, this.time, this.watch.protected(target));
    if (target.isNormandy) {
      this.watch.evade(target, shooter.pos, this.time, !!out.heroGraze);
      glancing ||= !!out.heroGraze;
    }
    if (weapon.id === 'alliance_teraton_driver' && target.faction === 'reaper' && target.maxSpeed > 0 && out.hullDamage > 0) {
      // Carry the impact through to the wreck, with less displacement for a capital.
      const push = target.role === 'reaper_capital' ? .38 : .95;
      target.vel = addScaled(target.vel, normalize(sub(target.pos, trailOrigin ?? shooter.pos)), push * (glancing ? .35 : 1));
    }
    this.struck(target);
    shooter.stats.hits++;
    shooter.stats.damageDealt += out.hullDamage + out.barrierDamage;
    this.emit({
      t: this.time,
      type: 'projectile_impact',
      shipId: shooter.id,
      targetId: target.id,
      damage,
      damageType: weapon.damageType,
      barrierDamage: out.barrierDamage,
      hullDamage: out.hullDamage,
      barriersAfter: target.barriers,
      barriersCollapsed: out.barriersCollapsed,
      ...(out.payloadDamage === undefined ? {} : { payloadDamage: out.payloadDamage }),
      ...(out.internalDetonated ? { internalDamage: out.internalWarheadDamage ?? 0 } : {}),
      pos,
      glancing,
      weaponId: weapon.id,
      ...(through === undefined ? {} : { through }),
      ...(trailOrigin ? { trailOrigin } : {}),
    });
    if (out.internalDetonated) this.emit({ t: this.time, type: 'hades_detonation', shipId: shooter.id, targetId: target.id, weaponId: weapon.id,
      internalDamage: out.internalWarheadDamage ?? 0, payloadDamage: out.payloadDamage ?? 0, pos: clone(target.pos), entry: clone(pos) });
    if (out.barriersCollapsed) this.discipline.exposed(target, this.time);
    if (out.barriersCollapsed) this.emit({ t: this.time, type: 'barriers_down', shipId: target.id, located: true });
    if (out.subsystem) this.emit({ t: this.time, type: 'subsystem_disabled', shipId: target.id, subsystem: out.subsystem.name, level: out.subsystem.level });
    if (out.destroyed) this.destroyShip(target, shooter);
    if (weapon.blast && weapon.damage > 0) this.detonate(shooter, target, weapon, damage / weapon.damage, pos);
  }

  /**
   * A round with a `blast` has struck `struck` at `pos`. Every other enemy hull whose plating is within the blast
   * radius of that point takes the blast's damage, falling with the square of the distance to nothing at the edge,
   * and loses armour in the same proportion; the hull struck, if it is still there, loses the full share of its
   * armour. `share` is how much of the round arrived (a glancing hit delivers part of it). Only the enemy is
   * caught: the round is fired into their formation, and a fleet does not fire it where its own ships are.
   * Hulls are taken in ship order, so a seeded battle resolves the same way every time.
   */
  private detonate(shooter: ShipState, struck: ShipState, weapon: EffectiveWeapon, share: number, pos: Vec3): void {
    const blast = weapon.blast!;
    if (struck.alive) struck.armour = Math.max(0, struck.armour * (1 - blast.armourShred * share));
    const caught: { ship: ShipState; index: number; gap: number }[] = [];
    const consider = (ship: ShipState, index: number) => {
      if (ship === struck || !ship.alive || ship.escaped) return;
      const gap = Math.max(0, distance(pos, ship.pos) - ship.radiusKm);
      if (gap < blast.radius) caught.push({ ship, index, gap });
    };
    // The index is by hull centres; the largest hull is thirty kilometres long.
    if (this.weaponTargetField) this.weaponTargetField.forRange(shooter.side, pos, blast.radius + 16, consider);
    else this.enemiesOf(shooter.side).forEach(consider);
    caught.sort((a, b) => a.index - b.index);
    let destroyed = 0;
    for (const { ship, gap } of caught) {
      const reach = (1 - gap / blast.radius) ** 2 * share;
      ship.armour = Math.max(0, ship.armour * (1 - blast.armourShred * reach));
      const out = applyDamage(ship, blast.damage * reach, weapon, this.rng, this.time, this.watch.protected(ship));
      if (ship.isNormandy) this.watch.evade(ship, pos, this.time, !!out.heroGraze);
      shooter.stats.damageDealt += out.hullDamage + out.barrierDamage;
      if (out.barriersCollapsed) {
        const surface = addScaled(ship.pos, normalize(sub(pos, ship.pos)), ship.radiusKm);
        this.emit({ t: this.time, type: 'barriers_down', shipId: ship.id, pos: surface, from: clone(pos), damage: out.barrierDamage });
      }
      if (out.destroyed) { destroyed++; this.destroyShip(ship, shooter); }
    }
    this.emit({ t: this.time, type: 'blast', shipId: shooter.id, weaponId: weapon.id, pos: clone(pos), radius: blast.radius, caught: caught.length, destroyed });
  }

  // ------------------------------------------------------------ projectiles

  private updateProjectiles(dt: number, broadphase?: ProjectileBroadphase): void {
    const survivors: Projectile[] = [];
    for (const p of this.projectiles) {
      p.prevPos = clone(p.pos);
      p.pos = addScaled(p.pos, p.vel, dt);
      p.ttl -= dt;
      // A round is stopped by the first hull on its way. A piercing round (`pierce`) is not: it goes on from where
      // it struck, along the same step, to the next hull, until it has struck as many as it can or the step ends.
      let from = p.prevPos, spent = false;
      for (;;) {
        let hitShip: ShipState | undefined;
        let bestT = Infinity;
        let bestIndex = Infinity;
        // Candidate enumeration is spatial, but equal-time hits still resolve in
        // original ship order to keep seeded battles deterministic.
        broadphase?.forSegment(p.side, from, p.pos, (s, index) => {
          if (!s.alive || s.escaped) return; // Earlier projectile may have killed it.
          if (s.role === 'fighter' && !p.weapon.antiSmall) return;
          if (p.struck?.includes(s.id)) return; // A piercing round is through this one already.
          // Through its first hull a piercing round is a spray about its line.
          const r = s.radiusKm * (s.role === 'fighter' ? 2.5 : 1) + (p.struck?.length ? p.weapon.pierce?.spread ?? 0 : 0);
          // The spray may already be about a hull close behind the one just struck: that hull is struck at once.
          // (An ordinary round is tested exactly as it always was.)
          const within = p.struck?.length ? (from.x - s.pos.x) ** 2 + (from.y - s.pos.y) ** 2 + (from.z - s.pos.z) ** 2 <= r * r : false;
          const t = within ? 0 : segmentSphere(from, p.pos, s.pos, r);
          if (t !== undefined && (t < bestT || (t === bestT && index < bestIndex))) {
            bestT = t;
            bestIndex = index;
            hitShip = s;
          }
        });
        if (!hitShip) break;
        const struck: ShipState = hitShip, hitPoint = addScaled(from, sub(p.pos, from), bestT);
        const shooter = this.shipById.get(p.shooterId) ?? this.departedOwners.get(p), pierce = p.weapon.pierce, through = p.struck?.length ?? 0;
        if (shooter) {
          const fraction = glanceMultiplier(p.vel, hitPoint, struck);
          // Only stopped main rounds need a final visible track. Reconstruct
          // the origin from the launch lifetime and constant velocity, so the
          // normal projectile and snapshot arrays don't grow. The contact
          // point already includes the fraction flown during this last tick.
          let trailOrigin: Vec3 | undefined;
          if (!pierce && p.weapon.kind === 'mass_accelerator' && p.weapon.damage >= 600 && p.weapon.projectileSpeed > 0) {
            const launchLife = p.weapon.range * 1.6 / p.weapon.projectileSpeed + 0.5;
            trailOrigin = addScaled(p.prevPos, p.vel, -Math.max(0, launchLife - (p.ttl + dt)));
          }
          this.applyHit(shooter, struck, p.weapon, p.weapon.damage * (p.power ?? 1) * fraction, hitPoint, fraction < 0.999, pierce ? through : undefined, trailOrigin);
        }
        if (!pierce || through + 1 >= pierce.hulls) { spent = true; break; }
        (p.struck ??= []).push(struck.id);
        p.power = (p.power ?? 1) * pierce.keep;
        from = hitPoint;
      }
      if (spent) continue;
      // Retire missed corridor rounds once well past the encounter, even with no time limit.
      if (p.weapon.id === 'alliance_teraton_driver' && lengthSq(p.pos) > 1500 ** 2 && dot(p.pos, p.vel) > 0) {
        const target = this.getShip(p.intendedTargetId);
        if (!target?.alive || dot(sub(target.pos, p.pos), p.vel) < 0) continue;
      }
      if (p.ttl > 0) survivors.push(p);
    }
    this.projectiles = survivors;
  }

  private updateMissiles(dt: number): void {
    const survivors: Missile[] = [];
    for (const m of this.missiles) {
      if (!m.alive) continue;
      m.prevPos = clone(m.pos);
      m.ttl -= dt;
      const target = this.shipById.get(m.targetId);
      if (!target || !target.alive || target.escaped || m.ttl <= 0) {
        m.alive = false;
        continue;
      }
      const toT = sub(target.pos, m.pos);
      const d = length(toT);
      const speed = m.weapon.projectileSpeed;
      // Homing: blend current velocity direction toward the target.
      const desired = scale(toT, speed / Math.max(d, 1e-6));
      const turn = Math.min(1, 2.5 * dt);
      m.vel = scale(normalize(add(scale(m.vel, 1 - turn), scale(desired, turn))), speed);
      m.pos = addScaled(m.pos, m.vel, dt);
      if (distance(m.pos, target.pos) <= target.radiusKm + speed * dt) {
        const shooter = this.shipById.get(m.shooterId) ?? this.departedOwners.get(m);
        const pHit = Math.min(0.97, m.weapon.accuracy * (1 - target.ecm * 0.4));
        if (shooter && this.rng.chance(pHit)) {
          this.applyHit(shooter, target, m.weapon, m.weapon.damage, clone(m.pos));
        }
        m.alive = false;
        continue;
      }
      survivors.push(m);
    }
    this.missiles = survivors;
  }

  // ------------------------------------------------------------- lifecycle

  private destroyShip(ship: ShipState, killer?: ShipState, points?: { start: number; remaining: number }): void {
    if (killer) killer.stats.kills++;
    this.discipline.forget(ship.id);
    ship.alive = false;
    ship.destroyedAt = this.time;
    for (const w of ship.weapons) {
      w.beamRemaining = 0;
      w.beamTargetId = undefined;
      w.beamEnd = undefined;
      w.beamStart = undefined;
      w.beamLocalHit = undefined;
      w.beamGlance = undefined;
    }
    this.emit({
      t: this.time,
      type: 'ship_destroyed',
      ...(cityGun(ship) ? {installation:'aurora' as const} : groundUnit(ship) ? {installation:groundUnit(ship)} : {}),
      shipId: ship.id,
      killerId: killer?.id,
      classId: ship.classId,
      faction: ship.faction,
      side: ship.side,
      name: ship.name,
      pos: clone(ship.pos),
      role: ship.role,
    });
    const fleet = this.fleets.get(ship.fleetId);
    const enemySide: Side = ship.side === 'A' ? 'B' : 'A';
    const isCapital = ship.role === 'dreadnought' || ship.role === 'carrier' || ship.role === 'reaper_capital';
    if (ship.role !== 'fighter') {
      if (isCapital) {
        this.comms(ship.side, 'capital_lost', ship.name, fleet);
        this.comms(enemySide, 'enemy_capital_lost', ship.name);
      } else if (this.rng.chance(0.35)) {
        this.comms(ship.side, 'ally_lost', ship.name, fleet);
        if (this.rng.chance(0.4)) this.comms(enemySide, 'enemy_destroyed', ship.name);
      }
    }
    // Reaper command vulnerability (AU rule): losing a capital Reaper degrades coordination.
    if (ship.role === 'reaper_capital' && this.rules.special.reaperCommandVulnerability) {
      for (const f of this.fleets.values()) if (f.spec.faction === 'reaper') f.coordinationPenalty = Math.min(1, f.coordinationPenalty + 0.6);
    }
    // Heavy losses announcement.
    if (this.heavyLossesAnnounced.has(ship.side)) return;
    const sidePoints = points ?? this.sidePoints(ship.side);
    if (sidePoints.remaining < sidePoints.start * 0.5) {
      this.heavyLossesAnnounced.add(ship.side);
      this.comms(ship.side, 'heavy_losses', undefined, fleet);
    }
  }

  private sidePoints(side: Side): { start: number; remaining: number } {
    let start = 0;
    let remaining = 0;
    for (const f of this.fleets.values()) if (f.spec.side === side) start += f.startPoints;
    for (const s of this.ships) if (s.side === side && s.alive && !s.escaped && s.role !== 'fighter') remaining += s.pointValue;
    return { start, remaining };
  }

  private checkEscapes(): void {
    // Damaged ships no longer leave the battlespace on their own: a tactical withdrawal falls back
    // behind the line and re-engages. Joker’s last-ship escape is handled in checkEnd.
    for (const f of this.fleets.values()) {
      if (f.spec.faction === 'reaper') continue;
      if (f.orders.order !== 'retreat') continue;
      for (const s of this.ships) {
        if (s.fleetId !== f.spec.id || !s.alive || s.escaped) continue;
        const enemies = this.enemiesOf(s.side);
        let nearest = Infinity;
        for (const e of enemies) nearest = Math.min(nearest, distance(e.pos, s.pos));
        // Crossing the physical rear disengagement corridor also counts as
        // exiting the arena. A pursuer cannot hold a withdrawing fleet in the
        // simulation forever simply by matching its speed at close range.
        // Requires *travel*: no instant despawn or teleport.
        const origin=this.retreatOrigins.get(s.id);
        const travelled=origin?distance(s.pos,origin):0;
        // Formed task forces can disengage after actually moving beyond the
        // rear staging corridor. Track position at the *order* instead of the
        // fleet's initial deployment, since a battle may have changed course.
        // An isolated ship still needs to lose a fast pursuing Reaper screen.
        const formedRetreat=f.startPoints>s.pointValue*1.01;
        if(nearest>80*S || (formedRetreat && travelled>35*S)){
          s.escaped=true;
          this.retreatOrigins.delete(s.id);
        }
      }
    }
  }

  private checkEnd(): void {
    if (this.config.openEnded) return;
    // A side with a fleet still on its way is still in the battle. Without this a side that destroyed the first
    // wave before the second was due had won: the Final Battle of Earth under prime_apex ended at 60 to 78 s in
    // every seed, and its Reaper reinforcement, due at 90 s, never arrived.
    const toArrive = (side: Side): boolean => this.pendingFleets.some((f) => f.side === side);
    const aAlive = toArrive('A') || this.ships.some((s) => s.side === 'A' && s.alive && !s.escaped && s.role !== 'fighter');
    const bAlive = toArrive('B') || this.ships.some((s) => s.side === 'B' && s.alive && !s.escaped && s.role !== 'fighter');
    if (this.vancouver) {
      const lost = this.ships.some(s => grounded(s) && s.alive && !s.escaped && s.pos.z <= PIER);
      const hold = this.config.groundPlan?.objective === 'hold';
      const defended = hold ? aAlive : this.ships.some(s => s.side === 'A' && !cityGun(s) && !groundUnit(s) && s.alive && !s.escaped && s.role !== 'fighter');
      if (lost || !defended) {
        const reason = lost ? 'The terminal was overrun. ' : hold ? 'The last defenders fell. ' : 'The harbour guard fell. ';
        return this.end('B', reason + flightsClear(this.time) + ' of 3 flights escaped.');
      }
      if (!bAlive) return this.end('A', 'The approach is clear. All three flights have safe passage.');
      if (this.time + 1e-8 >= this.config.maxDuration) return this.end('A','Vancouver held. All three flights cleared the harbour.');
      return;
    }
    if (this.solObjective) {
      const previous = this.solDefence!;
      const defence = this.solDefence = this.solObjective.measure(this.ships, this.pendingFleets, this.time);
      if (!previous.harbingerCommitted && defence.harbingerCommitted)
        this.emit({ t: this.time, type: 'comms', side: 'A', faction: 'alliance',
          text: 'Harbinger has committed the last reserve. No further Reaper formations on approach.' });
      if (!previous.breachSeconds && defence.breachSeconds)
        this.emit({ t: this.time, type: 'comms', side: 'A', faction: 'alliance',
          text: 'Both defence lines are failing. Twenty seconds to loss of Sol.' });
      if (!aAlive && !bAlive) return this.end('draw', 'Both fleets were destroyed over Sol.');
      if (!bAlive) return this.end('A', 'Sol held. The last Reaper wave was destroyed.');
      if (!aAlive || defence.breachSeconds >= SOL_BREACH_SECONDS) return this.end('B', solFalls(defence));
      if (this.time + 1e-8 >= this.config.maxDuration) return this.end('A', 'Sol held. Harbinger ran out of time to break the defence.');
    }
    if (!aAlive && !bAlive) return this.end('draw', 'Mutual annihilation');
    if (!aAlive) return this.end('B', this.sidePoints('A').remaining === 0 ? 'Side A fleet destroyed' : 'Side A fleet withdrew from the battlespace');
    if (!bAlive) return this.end('A', this.sidePoints('B').remaining === 0 ? 'Side B fleet destroyed' : 'Side B fleet withdrew from the battlespace');

    // Only the unescorted Normandy can make a last-ship emergency jump.
    // She leaves the field to the enemy, alive in the after-action report.
    const escape = this.watch.jumpReady(this.time);
    if (escape) {
      escape.escaped = true;
      this.emit({ type: 'normandy_jump', t: this.time, shipId: escape.id, side: escape.side,
        origin: { ...escape.pos }, direction: { ...escape.heading }, lengthKm: escape.lengthKm });
      return this.end(escape.side === 'A' ? 'B' : 'A', 'Normandy escaped by FTL. Side ' + escape.side + ' withdrew.');
    }

    // A battle with no time limit still ends when it has stopped being one: four minutes without a shot.
    const unlimited = this.config.worldState?.timeLimit === 'none';
    const silent = unlimited && this.time - Math.max(this.lastShot, this.lastArrival) >= SILENCE_ENDS_BATTLE;
    if (silent || (!unlimited && this.time >= this.config.maxDuration)) {
      const a = this.sidePoints('A'), b = this.sidePoints('B');
      const fa = a.remaining / Math.max(1, a.start);
      const fb = b.remaining / Math.max(1, b.start);
      const why = silent ? 'No shot fired for four minutes' : 'Time limit';
      if (Math.abs(fa - fb) < 0.08) return this.end('draw', why + ': forces remain evenly matched');
      return this.end(fa > fb ? 'A' : 'B', why + ': attrition judgement');
    }
  }

  private end(winner: Side | 'draw', reason: string): void {
    if (this.finished) return;
    this.finished = true;
    this.emit({ t: this.time, type: 'battle_end', winner, reason });
    if (winner !== 'draw') {
      this.comms(winner, 'victory');
      this.comms(winner === 'A' ? 'B' : 'A', 'defeat');
      this.emit({ t: this.time, type: 'objective_completed', side: winner, text: this.solDefence || this.vancouver ? reason : this.config.objective });
    }
    this.result = summarise(this);
  }

  // ------------------------------------------------------------------ comms

  private comms(side: Side | undefined, kind: CommsEvent, shipName?: string, fleet?: FleetState): void {
    const fleets = [...this.fleets.values()].filter((f) => (side ? f.spec.side === side : true) && (!fleet || f === fleet));
    const seenFactions = new Set<FactionId>();
    for (const f of fleets) {
      if (seenFactions.has(f.spec.faction)) continue;
      seenFactions.add(f.spec.faction);
      if (kind !== 'battle_start' && kind !== 'victory' && kind !== 'defeat' && f.commsCooldown > 0) continue;
      const lines = FACTIONS[f.spec.faction].comms[kind];
      if (!lines || lines.length === 0) continue;
      const text = this.rng.pick(lines).replace('{ship}', shipName ?? 'ship');
      f.commsCooldown = 4 + this.rng.next() * 4;
      this.emit({ t: this.time, type: 'comms', faction: f.spec.faction, side: f.spec.side, text });
    }
  }

  emit(e: BattleEvent): void {
    if (e.type === 'weapon_fired') this.lastShot = e.t;
    else if (e.type === 'reinforcement_arrival') this.lastArrival = e.t;
    this.events.push(e);
    this.onEvent?.(e);
  }
}

export { segmentSphere };
