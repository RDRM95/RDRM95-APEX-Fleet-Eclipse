import * as THREE from 'three';
import { describe, expect, it } from 'vitest';
import { SHIP_CLASSES } from '@/data/ships';
import { getShipTemplate } from '@/rendering/ships';
import { buildEnvironment, disposeEnvironment } from '@/rendering/environment';
import { makeCitadel } from '@/rendering/orbit/citadel';
import { SOL_SITES, getBody } from '@/system/sol';
import { CRUCIBLE_DOCKING_SECONDS, SOL_PRIORITY_EARTH_ID, SOL_SCENARIOS, buildPriorityEarth } from '@/system/solScenario';
import { SystemBattle, type SystemConfig, type SystemGoal } from '@/system/systemBattle';
import { isShipAllowedInRules } from '@/timelines/lore';
import { getPreset } from '@/timelines/presets';

/**
 * The owner, 20 Dec 2026: "what else can we add, plan and add". The plan carried out here: the war's last battle
 * as a second battle for Sol (the Crucible brought to the Citadel at Earth), Reapers that garrison and hunt,
 * orders that survive a crossing, losses totalled across the system, and worlds that look like themselves.
 */
const run = (b: SystemBattle, seconds: number): void => { const until = b.time + seconds; while (b.time < until - 1e-9 && !b.result) b.step(); };
const GOAL: SystemGoal = { side: 'A', classId: 'crucible', site: 'earth', seconds: 20, doing: 'Docking', done: 'Docked.', lost: 'Destroyed.' };
const config = (overrides: Partial<SystemConfig> = {}): SystemConfig => ({
  id: 'test', name: 'Test', description: 'A test', seed: 5, rules: getPreset('canon_me3'), year: 2186.95, objectiveSite: 'earth', perspectiveSide: 'A', goal: GOAL,
  fleets: [
    { id: 'shield', name: 'Shield', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'crucible', count: 1 }, { classId: 'alliance_cruiser', count: 2 }], site: 'luna', playerControlled: true },
    // Far away and due late: an enemy that keeps the battle open and takes no part in it.
    { id: 'late', name: 'Late', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_destroyer', count: 1 }], site: 'charon', arrivalTime: 5000, garrison: true },
  ],
  ...overrides,
});

describe('a battle that turns on one ship', () => {
  it('is won when the ship has been at its place for the time, counted only while it is there', () => {
    const b = new SystemBattle(config());
    expect(b.goalShipAt()).toBe('luna');
    run(b, 10);
    expect(b.goalSeconds).toBe(0);
    expect(b.orderJump('shield', 'earth')).toBe(true);
    while (b.goalShipAt() !== 'earth' && b.time < 200) { expect(['luna', 'crossing']).toContain(b.goalShipAt()); b.step(); }
    const arrived = b.time;
    run(b, 10);
    expect(b.goalSeconds).toBeGreaterThan(9.8);
    expect(b.result).toBeUndefined();
    run(b, 30);
    expect(b.result).toMatchObject({ winner: 'A', reason: 'Docked.' });
    expect(b.result!.time - arrived).toBeCloseTo(20, 0);
  });

  it('is lost with the ship, but not before the ship has come', () => {
    // The Crucible alone, due at Earth at 30 s, where four Reaper capital ships wait.
    const b = new SystemBattle(config({ goal: { ...GOAL, seconds: 5000 }, fleets: [
      { id: 'picket', name: 'Picket', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_frigate', count: 2 }], site: 'charon', playerControlled: true },
      { id: 'shield', name: 'Shield', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'crucible', count: 1 }], site: 'earth', arrivalTime: 30, playerControlled: true },
      { id: 'holders', name: 'Holders', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_capital', count: 4 }], site: 'earth', garrison: true },
    ] }));
    expect(b.goalShipAt()).toBe('awaited');
    run(b, 29);
    expect(b.result).toBeUndefined();
    run(b, 900);
    expect(b.result).toMatchObject({ winner: 'B', reason: 'Destroyed.' });
    expect(b.goalShipAt()).toBe('lost');
    // The picket never fought: the battle ended with the ship, not with the side.
    expect(b.losses('A')).toMatchObject({ ships: 1, byClass: { crucible: 1 }, byPlace: { earth: 1 }, left: 2 });
    expect(b.losses('B').ships).toBe(0);
  });
});

describe('Reapers that hold and Reapers that hunt', () => {
  const fleets = (garrison: boolean): SystemConfig['fleets'] => [
    { id: 'us', name: 'Us', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_frigate', count: 3 }], site: 'mars', playerControlled: true },
    { id: 'them', name: 'Them', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_destroyer', count: 2 }], site: 'earth', ...(garrison ? { garrison } : {}) },
  ];
  it('a garrison stays where it is while an enemy is elsewhere; a fleet that is not goes to it', () => {
    const held = new SystemBattle(config({ goal: undefined, fleets: fleets(true) })), hunt = new SystemBattle(config({ goal: undefined, fleets: fleets(false) }));
    run(held, 40); run(hunt, 40);
    expect(held.fleets.get('them')!.where).toMatchObject({ state: 'present', site: 'earth' });
    expect(held.fleets.get('them')!.where).not.toHaveProperty('leaveAt', expect.any(Number));
    const w = hunt.fleets.get('them')!.where;
    expect(w.state === 'crossing' ? w.to : w.state === 'present' ? w.site : '').toBe('mars');
  });

  it('the ship the battle turns on draws the hunters past a nearer enemy', () => {
    // From Earth, Luna is far nearer than the relay; the Crucible is at the relay.
    const b = new SystemBattle(config({ fleets: [
      { id: 'near', name: 'Near', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_frigate', count: 3 }], site: 'luna', playerControlled: true },
      { id: 'shield', name: 'Shield', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'crucible', count: 1 }], site: 'charon', playerControlled: true },
      { id: 'hunters', name: 'Hunters', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_destroyer', count: 2 }], site: 'earth' },
    ] }));
    run(b, 20);
    const w = b.fleets.get('hunters')!.where;
    expect(w.state === 'crossing' ? w.to : w.state === 'present' ? w.to ?? w.site : '').toBe('charon');
  });
});

describe('orders that survive a crossing, and losses across the system', () => {
  it('a fleet arrives under the formation, priority and fire orders it left under', () => {
    const b = new SystemBattle(config({ goal: undefined }));
    const before = b.fleets.get('shield')!.where;
    if (before.state !== 'present') throw new Error('not present');
    const orders = b.simAt('luna')!.fleets.get(before.simFleetId)!.orders;
    orders.formation = 'strike_wedge'; orders.priority = 'capitals'; orders.focusFire = !orders.focusFire; orders.primaryFire = 'hold'; orders.order = 'defend_position'; orders.position = { x: 1, y: 2, z: 3 };
    const focus = orders.focusFire;
    b.orderJump('shield', 'earth');
    run(b, 60);
    const after = b.fleets.get('shield')!.where;
    if (after.state !== 'present') throw new Error('not arrived');
    expect(after.site).toBe('earth');
    const there = b.simAt('earth')!.fleets.get(after.simFleetId)!.orders;
    expect(there).toMatchObject({ formation: 'strike_wedge', priority: 'capitals', focusFire: focus, primaryFire: 'hold' });
    // What was about the place it left does not come with it.
    expect(there.order).not.toBe('defend_position');
    expect(there.position).toBeUndefined();
  });

  it('counts each side\'s lost warships by class and by the place they were lost at', () => {
    const b = new SystemBattle(config({ goal: undefined, fleets: [
      { id: 'a', name: 'A', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_frigate', count: 3 }], site: 'mars', playerControlled: true },
      { id: 'b', name: 'B', faction: 'alliance', side: 'A', formation: 'line_abreast', ships: [{ classId: 'alliance_cruiser', count: 2 }], site: 'luna', playerControlled: true },
      { id: 'r', name: 'R', faction: 'reaper', side: 'B', formation: 'strike_wedge', ships: [{ classId: 'reaper_capital', count: 2 }], site: 'earth' },
    ] }));
    expect(b.losses('A')).toEqual({ byClass: {}, byPlace: {}, ships: 0, craft: 0, left: 5 });
    run(b, 1500);
    expect(b.result?.winner).toBe('B');
    const l = b.losses('A');
    expect(l).toMatchObject({ ships: 5, left: 0, byClass: { alliance_frigate: 3, alliance_cruiser: 2 }, byPlace: { mars: 3, luna: 2 } });
    expect(Object.values(l.byPlace).reduce((s, n) => s + n, 0)).toBe(l.ships);
  });
});

describe('SOL — Priority: Earth', () => {
  it('is offered beside the first battle for Sol, and builds under the canon rules and Strict Lore', () => {
    expect(SOL_SCENARIOS.map((s) => s.id)).toEqual(['sol_system', SOL_PRIORITY_EARTH_ID]);
    for (const rulesId of ['canon_me3', 'strict_lore', 'prime_apex']) {
      const c = buildPriorityEarth(getPreset(rulesId), 3);
      expect(c.goal).toMatchObject({ side: 'A', classId: 'crucible', site: 'earth', seconds: CRUCIBLE_DOCKING_SECONDS });
      expect(c.features).toEqual({ earth: 'citadel' });
      expect(c.startSite).toBe('charon');
      // Every allied fleet comes in at the relay and is the player's; the Crucible comes last, with Shield.
      const ours = c.fleets.filter((f) => f.side === 'A');
      expect(ours.every((f) => f.site === 'charon' && f.playerControlled)).toBe(true);
      expect(new Set(ours.map((f) => f.faction))).toEqual(new Set(['alliance', 'turian', 'asari', 'salarian', 'quarian', 'geth']));
      const shield = ours.find((f) => f.ships.some((g) => g.classId === 'crucible'))!;
      expect(shield.arrivalTime).toBe(Math.max(...ours.map((f) => f.arrivalTime ?? 0)));
      // The Reapers hold Earth with a garrison that includes Harbinger; the others are free to go.
      const theirs = c.fleets.filter((f) => f.side === 'B');
      const garrison = theirs.filter((f) => f.garrison);
      expect(garrison.map((f) => f.site)).toEqual(['earth']);
      expect(garrison[0].ships.some((g) => g.classId === 'harbinger')).toBe(true);
      expect(theirs.filter((f) => !f.garrison && !f.arrivalTime).map((f) => f.site).sort()).toEqual(['luna', 'mars']);
      const b = new SystemBattle(c);
      expect(b.goalShipAt()).toBe('awaited');
      expect(b.simAt('earth')!.config.worldState).toMatchObject({ system_site: 'earth', system_feature: 'citadel' });
      expect(b.simAt('charon')!.config.worldState).not.toHaveProperty('system_feature');
    }
  });

  it('the Crucible is canon, unarmed but for point defence, and the largest and slowest thing the allies bring', () => {
    const c = SHIP_CLASSES.crucible;
    expect(c.designProvenance.provenance).toBe('CANON_CONFIRMED');
    expect(c.designProvenance.value).toContain('adaptation');
    expect(isShipAllowedInRules(c, getPreset('strict_lore'))).toBe(true);
    expect(c.hardpoints.every((h) => h.weaponId === 'gardian')).toBe(true);
    expect(c.fighterComplement).toBeUndefined();
    for (const id of ['alliance_dreadnought', 'turian_dreadnought', 'asari_dreadnought', 'alliance_carrier']) {
      expect(c.lengthM.value).toBeGreaterThan(SHIP_CLASSES[id].lengthM.value);
      expect(c.maxSpeed.value).toBeLessThan(SHIP_CLASSES[id].maxSpeed.value);
    }
    const built = getShipTemplate('crucible');
    const box = new THREE.Box3().setFromObject(built.group), size = box.getSize(new THREE.Vector3());
    // A sphere on a stem: far longer than it is wide, and its widest part forward of the middle.
    expect(size.z / Math.max(size.x, size.y)).toBeGreaterThan(2.4);
    expect(built.group.name).toContain('adaptation');
  });

  it('under the canon rules the Crucible never docks if nothing is done, and docks if the fleets go to Earth with it', () => {
    const play = (plan: boolean): SystemBattle => {
      const b = new SystemBattle(buildPriorityEarth(getPreset('canon_me3'), 11, 8));
      while (!b.result && b.time < 900) {
        if (plan && b.tick % 20 === 0) for (const f of b.fleets.values()) if (f.spec.side === 'A' && f.where.state === 'present' && f.where.site !== 'earth' && f.where.leaveAt === undefined) b.orderJump(f.spec.id, 'earth');
        b.step();
      }
      return b;
    };
    const idle = play(false), led = play(true);
    // Left at the relay, the Crucible never docks: it is destroyed there, or the Reapers that came for it are and
    // the garrison over Earth waits. Either way the war is not won.
    expect(idle.result?.winner).not.toBe('A');
    expect(idle.goalSeconds).toBe(0);
    expect(led.result).toMatchObject({ winner: 'A', reason: 'The Crucible has docked with the Citadel and fired.' });
    // It is not cheap: a quarter of the fleet at least, and the Reapers are not beaten.
    const ours = led.losses('A'), theirs = led.losses('B');
    expect(ours.ships / (ours.ships + ours.left)).toBeGreaterThan(0.25);
    expect(theirs.left).toBeGreaterThan(0);
  }, 240_000);
});

describe('worlds that look like themselves', () => {
  it('each site has a depth-writing globe at its true angular size and its own landmarks', () => {
    for (const site of SOL_SITES) {
      const { id, body, environment, altitudeKm } = site;
      const view = buildEnvironment(environment, false, 'low', {
        system_site: id, ...(id === 'earth' ? { system_feature: 'citadel' } : {}),
      });
      const planet = view.planet!;
      const radius = getBody(body).radiusKm;
      const actual = (planet.geometry as THREE.SphereGeometry).parameters.radius;
      expect(actual/planet.position.length()).toBeCloseTo(radius/(radius+altitudeKm),9);
      const shader = planet.material as THREE.ShaderMaterial;
      expect(shader.depthWrite).toBe(true);
      expect(shader.uniforms.region.value).toBe(({earth:0,luna:16,mars:17,jupiter:18,saturn:19,charon:20} as Record<string,number>)[id]);
      expect(!!view.group.getObjectByName('Saturn rings')).toBe(id==='saturn');
      expect(!!view.group.getObjectByName('citadel')).toBe(id==='earth');
      expect(!!view.animateLandmark).toBe(id==='charon');
      disposeEnvironment(view);
    }
  });

  it('all five wards spread away from the ring in the batched Citadel geometry', () => {
    function tips(opening: number) {
      const station = makeCitadel(opening);
      const mesh = station.getObjectByName('Presidium and wards') as THREE.Mesh;
      const p = mesh.geometry.getAttribute('position');
      const heads: THREE.Vector3[] = [];
      // Cluster the farthest deck vertices, independently of mesh ordering.
      for (let i=0;i<p.count;i++) {
        const tip = new THREE.Vector3().fromBufferAttribute(p,i);
        if (tip.length() < 428) continue;
        const head = heads.find(h => h.distanceTo(tip)<42);
        if (!head) heads.push(tip);
        else if (tip.lengthSq()>head.lengthSq()) head.copy(tip);
      }
      expect(heads).toHaveLength(5);
      const angles = heads.map(v=>Math.atan2(v.y,v.x)).sort((a,b)=>a-b);
      for(let i=1;i<5;i++) expect(angles[i]-angles[i-1]).toBeCloseTo(2*Math.PI/5,1);
      return heads.reduce((s,h)=>s+Math.hypot(h.x,h.y),0)/heads.length;
    }
    const shut=tips(.05), part=tips(.18), open=tips(.5);
    expect(part).toBeGreaterThan(shut+40);
    expect(open).toBeGreaterThan(part+100);
  });
});
