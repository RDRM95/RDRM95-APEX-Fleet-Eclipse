import { v3, type Vec3 } from '@/core/vec3';
import type { ShipRole } from '@/data/types';
import { FORMATION_SPACING, type FormationType, type FormationSpacing } from './types';
import { SlotClearance, hullRadius, HULL_CLEARANCE } from './slotClearance';
import { BATTLESPACE_SCALE } from './constants';
import { DEFENCE_GAP_KM, isFixedDefence } from './defence';

/**
 * Formation slot assignment. Slots are expressed in fleet-local space: +z is
 * the fleet's facing, +x to the right, +y up. Distances in km. Capital ships
 * are spaced so that a two-kilometre Reaper or a kilometre-long dreadnought
 * does not overlap its neighbours.
 */

export interface SlotShip {
  id: string;
  classId?: string;
  role: ShipRole;
  lengthKm: number;
}

const tier = (role: ShipRole): number => {
  switch (role) {
    case 'reaper_capital':
    case 'dreadnought':
    case 'carrier':
      return 0;
    case 'cruiser':
    case 'reaper_destroyer':
      return 1;
    case 'frigate':
      return 2;
    case 'fighter':
      return 3;
  }
};

/** Symmetric spread of n items along an axis with spacing s: 0, +s, -s, +2s, ... */
function spreadIndex(i: number): number {
  if (i === 0) return 0;
  const k = Math.ceil(i / 2);
  return i % 2 === 1 ? k : -k;
}

const CHUNK_LIMITS = [8, 12, 16, 24];
export const SLOT_SCALE = Math.max(BATTLESPACE_SCALE, 0.55);
/** Stable per-fleet layout identity. Do not consume combat RNG or hash user
 * account data: only the battle seed and authored anonymous fleet ID. */
export function fleetSlotSeed(seed: number, fleetId: string): number {
  let h = (seed | 0) ^ 0x811c9dc5;
  for (let i = 0; i < fleetId.length; i++)
    h = Math.imul(h ^ fleetId.charCodeAt(i), 16777619);
  return h | 0;
}

/** Half-height of a large fleet's altitude bands as a share of its frontage. */
export const ALTITUDE_BAND_SHARE = 0.07;
/** The most a battle group stands above or below its fleet's level, in slot units after scaling. */
export const ALTITUDE_BAND_LIMIT = 6;

export function assignSlots(ships: SlotShip[], formation: FormationType, seed = 0, spacing: FormationSpacing = 'standard'): Map<string, Vec3> {
  const fixed = ships.filter(s => s.classId && isFixedDefence(s.classId));
  if (!fixed.length) return mobileSlots(ships, formation, seed, spacing);

  // A station can carry fighters, but it cannot follow a carrier into the rear
  // ranks. Form the mobile fleet independently, then screen its foremost hull.
  const mobile = ships.filter(s => !s.classId || !isFixedDefence(s.classId));
  const slots = mobileSlots(mobile, formation, seed, spacing);
  const deployedRadius = (ship: SlotShip) => hullRadius(ship.lengthKm) * HULL_CLEARANCE;
  let leadingEdge = 0;
  for (const s of mobile) leadingEdge = Math.max(leadingEdge, slots.get(s.id)!.z + deployedRadius(s));
  fixed.sort((a, b) => b.lengthKm - a.lengthKm);
  const pitch = Math.max(1.2, fixed[0].lengthKm * 1.6);
  const depth = mobile.length ? leadingEdge + DEFENCE_GAP_KM + deployedRadius(fixed[0]) : 0;
  // Centre the largest stations and stack very long lines into altitude bands.
  const columns = Math.max(9, Math.ceil(Math.sqrt(fixed.length * 3)));
  for (let i = 0; i < fixed.length; i++) {
    const row = Math.floor(i / columns);
    const count = Math.min(columns, fixed.length - row * columns);
    const x = spreadIndex(i % columns) - (count % 2 ? 0 : 0.5);
    slots.set(fixed[i].id, v3(x * pitch, spreadIndex(row) * pitch, depth));
  }
  return slots;
}

function assignRuled(ships: SlotShip[], formation: FormationType): Map<string, Vec3> {
  const slots = new Map<string, Vec3>();
  const byTier: SlotShip[][] = [[], [], [], []];
  for (const s of ships) byTier[tier(s.role)].push(s);
  const [caps, cruisers, frigates, fighters] = byTier;
  const capSpacing = caps.reduce((p, c) => Math.max(p, c.lengthKm * 1.9 / SLOT_SCALE), 3.4);
  const spacing = [capSpacing, 2.6, 1.9, 0.7];
  const centred = (i: number, n: number): number => i - (n - 1) / 2;
  switch (formation) {
    case 'wall': {
      // Each kind of ship a flat rectangle, two and a half times as wide as it is high, the kinds one behind
      // another and stepped half a place up and across so that each fires between the two ahead of it.
      [caps, cruisers, frigates, fighters].forEach((group, t) => {
        const s = spacing[t], cols = Math.max(1, Math.ceil(Math.sqrt(group.length * 5.2))), rows = Math.ceil(group.length / cols);
        const z = [-3.2, 0, 3.2, 7][t], step = t % 2 ? 0.5 : 0;
        group.forEach((ship, i) => {
          const row = Math.floor(i / cols), inRow = row === rows - 1 ? group.length - row * cols : cols;
          slots.set(ship.id, v3((centred(i % cols, inRow) + step * (inRow > 1 ? 1 : 0)) * s, (centred(row, rows) + step) * s * 0.9, z));
        });
      });
      break;
    }
    case 'echelon': {
      // Each kind a slanted line, its left forward and its right refused; a long line is stacked in ranks above
      // and below so that it stays a line and not a diagonal across the whole battle.
      [caps, cruisers, frigates, fighters].forEach((group, t) => {
        const s = spacing[t], perRank = Math.max([8, 12, 16, 24][t], Math.ceil(Math.sqrt(group.length * 6.3))), ranks = Math.ceil(group.length / perRank);
        const z = [-4, 0, 4, 8][t];
        group.forEach((ship, i) => {
          const rank = Math.floor(i / perRank), inRank = rank === ranks - 1 ? group.length - rank * perRank : perRank, k = centred(i % perRank, inRank);
          slots.set(ship.id, v3(k * s, centred(rank, ranks) * s * 1.1 + k * s * .028 + (t % 2 ? 0.6 : 0), z - k * s * 0.6));
        });
      });
      break;
    }
    case 'globe': {
      // The heavy ships in a knot at the centre; cruisers, then frigates, on shells about them, flattened to
      // three fifths of their height since the battle is fought nearer level than not.
      const shell = (group: SlotShip[], radius: number): void => group.forEach((ship, i) => {
        const y = group.length === 1 ? 0 : 1 - (2 * (i + 0.5)) / group.length, ring = Math.sqrt(Math.max(0, 1 - y * y)), a = i * 2.399963;
        slots.set(ship.id, v3(Math.cos(a) * ring * radius, y * radius * 0.6, Math.sin(a) * ring * radius));
      });
      const need = (n: number, s: number): number => s * Math.sqrt(Math.max(1, n) / (4 * Math.PI)) * 1.6;
      const core = caps.length <= 1 ? 0 : Math.max(capSpacing * 0.6, need(caps.length, capSpacing));
      shell(caps, core);
      const inner = Math.max(core + 3, need(cruisers.length, spacing[1]));
      shell(cruisers, inner);
      const outer = Math.max(inner + 2.6, need(frigates.length, spacing[2]));
      shell(frigates, outer);
      shell(fighters, outer + 2.5);
      break;
    }
    case 'crescent': {
      // Each kind on an arc that opens toward the enemy: the heavy ships on a shallow one at the centre and
      // back, the cruisers outside them, the frigates on the horns, furthest forward.
      [caps, cruisers, frigates, fighters].forEach((group, t) => {
        const s = spacing[t], half = [0.5, 0.95, 1.25, 1.25][t], perRank = Math.max([10, 18, 28, 40][t], Math.ceil(Math.sqrt(group.length * 6.3))), ranks = Math.ceil(group.length / perRank);
        const back = [-5, -2, 0, 3][t];
        group.forEach((ship, i) => {
          const rank = Math.floor(i / perRank), inRank = rank === ranks - 1 ? group.length - rank * perRank : perRank;
          // The radius that gives this many ships this spacing round this much of an arc, never tighter than the kind inside it.
          const radius = Math.max([4, 8, 11, 13][t], (Math.max(1, inRank - 1) * s) / (2 * half));
          const a = inRank === 1 ? 0 : (centred(i % perRank, inRank) / ((inRank - 1) / 2)) * half;
          slots.set(ship.id, v3(Math.sin(a) * radius, centred(rank, ranks) * s * 1.1, back + (1 - Math.cos(a)) * radius));
        });
      });
      break;
    }
    default: break;
  }
  return slots;
}

/** A small squadron has staggered rows, but no separate battlegroup altitude bands. */
export function exceedsSquadronSize(ships: readonly SlotShip[]): boolean {
  const counts = [0, 0, 0, 0];
  for (const ship of ships) {
    const i = tier(ship.role);
    if (++counts[i] > CHUNK_LIMITS[i]) return true;
  }
  return false;
}

function mobileSlots(ships: SlotShip[], formation: FormationType, seed: number, spacing: FormationSpacing): Map<string, Vec3> {
  const large = exceedsSquadronSize(ships);
  // Stack long ranks vertically. The outer silhouette takes priority over random local groups.
  const ruled = formation === 'wall' || formation === 'globe' || formation === 'crescent' || (large && formation === 'echelon');
  const raw = ruled ? assignRuled(ships, formation) : large ? assignBattleGroups(ships, formation, seed) : assignSlotsNominal(ships, formation, true);
  // Physical clearance still applies to small and tightly drawn fleets.
  // Never alter the stable role order of the output map during the search.
  const scale = SLOT_SCALE * (FORMATION_SPACING[spacing] ?? 1);
  const slots = new Map<string, Vec3>();
  for (const [id, v] of raw) slots.set(id, v3(v.x * scale, v.y * scale, v.z * scale));
  // Small squadrons can slide sideways without leaving their authored
  // altitude lane. Crowded battlegroups have some vertical room to adjust.
  const radius = (ship: SlotShip) => hullRadius(ship.lengthKm) * (formation === 'dispersed' ? 1.10 : 1);
  const grid = new SlotClearance(ships.reduce((r, ship) => Math.max(r, radius(ship)), 0), large ? .35 : 0);
  const ordered = [...ships].sort((a, b) => tier(a.role) - tier(b.role) || b.lengthKm - a.lengthKm);
  for (const ship of ordered) slots.set(ship.id, grid.place(slots.get(ship.id)!, radius(ship)));
  return slots;
}

/** Stable, independent layout noise. Never use the combat RNG: layouts must be
 * reproducible without changing weapon rolls, AI decisions or replay events. */
function layoutNoise(seed: number, index: number, salt: number): number {
  let x = (seed ^ Math.imul(index + 1, 0x9e3779b9) ^ Math.imul(salt + 1, 0x85ebca6b)) | 0;
  x ^= x >>> 16;
  x = Math.imul(x, 0x7feb352d);
  x ^= x >>> 15;
  x = Math.imul(x, 0x846ca68b);
  x ^= x >>> 16;
  return (x >>> 0) / 4294967296;
}

/** Different groups may use a local tactical screen or assault wedge, while
 * the overall fleet still respects its ordered line, column or broad wedge.
 * Chosen at deployment only; no artificial random movement during combat. */
function localFormation(formation: Exclude<FormationType, 'capital_column'>, seed: number, index: number): FormationType {
  const roll = layoutNoise(seed, index, 17);
  switch (formation) {
    case 'line_abreast': return roll < 0.43 ? 'line_abreast' : roll < 0.68 ? 'defensive_screen' : roll < 0.87 ? 'strike_wedge' : 'fighter_screen';
    case 'strike_wedge': return roll < 0.55 ? 'strike_wedge' : roll < 0.78 ? 'line_abreast' : 'defensive_screen';
    case 'defensive_screen': return roll < 0.61 ? 'defensive_screen' : roll < 0.85 ? 'line_abreast' : 'fighter_screen';
    case 'fighter_screen': return roll < 0.60 ? 'fighter_screen' : roll < 0.85 ? 'defensive_screen' : 'line_abreast';
    case 'pincer': case 'carrier_shell': case 'wall': case 'crescent': case 'globe': case 'echelon': return formation;
    case 'dispersed': return roll < 0.6 ? 'dispersed' : roll < 0.85 ? 'defensive_screen' : 'line_abreast';
  }
}

/** Parallel files in a tall, narrow column. The old three files of whole
 * battlegroups multiplied the biggest ship's clearance by every rank, even
 * escort-only ranks. Here each role has its own files, and each rank uses
 * its own hull pitch. The longest capitals lead instead of starting hundreds
 * of kilometres aft just because they were added last in the builder. */
function columnSlots(members: SlotShip[][], reapers: boolean, seed: number): Map<string, Vec3> {
  const slots = new Map<string, Vec3>();
  let wing = 0;
  for (const [role, ships] of members.entries()) {
    if (!ships.length) continue;
    ships.sort((a, b) => b.lengthKm - a.lengthKm);
    // A column roughly four times as deep as it is wide. Grow in altitude
    // as well as width so depth scales with the cube root of ship count.
    const files = Math.ceil(Math.cbrt(ships.length * ships.length / 16));
    const width = Math.ceil(Math.sqrt(files));
    const minimum = [3.2, 2.2, 1.6, .6][role];
    const pitch = (ship: SlotShip) => Math.max(minimum, ship.lengthKm * 1.6 / SLOT_SCALE);
    let z = role * 2;
    let last = 0;
    for (let i = 0; i < ships.length;) {
      const step = pitch(ships[i]);
      // A much larger flagship gets a short rank of its own. Do not spread
      // ordinary dreadnoughts over the clearance of a single supercapital.
      let n = 1;
      while (n < files && i + n < ships.length && pitch(ships[i + n]) >= step * .8) n++;
      if (last) z -= (last + step) / 2;
      const across = Math.min(n, width);
      const high = Math.ceil(n / across);
      for (let j = 0; j < n; j++) {
        const row = Math.floor(j / across);
        const col = j % across;
        const stagger = ((row + col) % 2) * .22;
        const noise = reapers ? 0 : layoutNoise(seed, i + j, 67 + role) - .5;
        const x = wing ? ((i + j) % 2 ? 1 : -1) * (wing + (Math.floor(col / 2) + .5) * step)
          : (col - (Math.min(across, n - row * across) - 1) / 2) * step;
        slots.set(ships[i + j].id, v3(x + noise * step * .12, (row - (high - 1) / 2) * step,
          z - (stagger + noise * .18) * step));
      }
      last = step;
      i += n;
    }
    // Leave escort corridors to port and starboard of the typical rank.
    // SlotClearance handles the occasional projecting bow at the front.
    wing += pitch(ships[ships.length >> 1]) * Math.ceil(width / 2);
  }
  return centreAltitude(slots);
}

/** Organics should not resolve into identical rows of cloned battle groups.
 * Uneven task-group strengths, distinct local formations and broad strategic
 * salients create a different overview silhouette for each scenario seed.
 * Individual tactical clearance is maintained by SlotClearance.
 * The layout costs O(N + G log G) on assignment; nothing runs per render frame.
 * Reaper-only formations deliberately keep their ordered pressure-wave look. */
function assignBattleGroups(ships: SlotShip[], formation: FormationType, seed: number): Map<string, Vec3> {
  const members: SlotShip[][] = [[], [], [], []];
  for (const ship of ships) members[tier(ship.role)].push(ship);
  const reapers = members[0].every(s => s.role === 'reaper_capital')
    && members[1].every(s => s.role === 'reaper_destroyer')
    && members[2].length === 0 && members[0].length + members[1].length > 0;

  if (formation === 'capital_column') return columnSlots(members, reapers, seed);

  const limits = [4, 6, 8, 12];
  const count = Math.max(...members.map((group, i) => Math.ceil(group.length / limits[i])));
  const groups: SlotShip[][] = Array.from({ length: count }, () => []);
  members.forEach((roleShips, role) => {
    if (reapers) {
      roleShips.forEach((ship, i) => groups[i % count].push(ship));
      return;
    }
    // Vary cruiser, escort and capital concentrations *independently* so
    // adjacent groups are not identical 4/6/8/12 templates.
    const weights = groups.map((_, i) => 0.60 + layoutNoise(seed, i, 30 + role) * 1.20);
    const sum = weights.reduce((a, b) => a + b, 0);
    const expected = weights.map(w => roleShips.length * w / sum);
    const quotas = expected.map(Math.floor);
    const remaining = roleShips.length - quotas.reduce((a, b) => a + b, 0);
    const fractions = expected.map((n, i) => ({ i, fraction: n - quotas[i] }))
      .sort((a, b) => b.fraction - a.fraction || a.i - b.i);
    for (let i = 0; i < remaining; i++) quotas[fractions[i].i]++;
    let cursor = 0;
    for (let i = 0; i < count; i++)
      for (let k = 0; k < quotas[i]; k++) groups[i].push(roleShips[cursor++]);
  });

  const layouts = groups.map((group, i) =>
    assignSlotsNominal(group, reapers ? formation : localFormation(formation, seed, i)));
  let width = 0, depth = 0;
  for (const layout of layouts) {
    const positions = [...layout.values()];
    if (!positions.length) continue;
    width = Math.max(width, Math.max(...positions.map(p => p.x)) - Math.min(...positions.map(p => p.x)));
    depth = Math.max(depth, Math.max(...positions.map(p => p.z)) - Math.min(...positions.map(p => p.z)));
  }
  const clearance = ships.reduce((r, ship) => Math.max(r, ship.lengthKm * 2.5), 1.8) / SLOT_SCALE;
  const lateralStride = width + clearance;
  const rearStride = Math.max(depth + clearance, lateralStride * 0.42);
  const wings = Math.max(1, Math.ceil(Math.sqrt(count * 1.6)));
  // Half the height of the fleet's altitude bands: a share of its frontage, bounded so the top and bottom of a very
  // large fleet stay within reach of the same enemy.
  const bandHeight = Math.min(Math.min(wings, count) * lateralStride * ALTITUDE_BAND_SHARE, ALTITUDE_BAND_LIMIT / SLOT_SCALE);
  const slots = new Map<string, Vec3>();

  layouts.forEach((layout, index) => {
    const wave = Math.floor(index / wings);
    const waveCount = Math.min(wings, count - wave * wings);
    const column = index % wings;
    const mean = Array.from({ length: waveCount }, (_, i) => spreadIndex(i))
      .reduce((a, b) => a + b, 0) / waveCount;
    const wing = spreadIndex(column) - mean;
    const phase = index * 2.399963229728653;
    let x = wing * lateralStride;
    let z = -wave * rearStride;
    // Altitude bands. A fleet is a volume, not a sheet: the centre group of the leading wave keeps the fleet's level
    // and the groups either side of it step alternately below and above, further out the further they stand from the
    // centre. A following wave takes the opposite band, so it stands over or under the gap ahead of it and not
    // directly astern of another group.
    const rank = Math.ceil(column / 2);
    const band = column === 0 && wave === 0 ? 0
      : ((rank + wave) % 2 === 0 ? 1 : -1) * (0.45 + 0.55 * Math.min(1, Math.abs(wing) / Math.max(1, (wings - 1) / 2)));
    let y = band * bandHeight;
    switch (formation) {
      // Bend the two flanks forward, with both tips on the original line.
      case 'pincer': z -= Math.max(0, (waveCount - 1) / 2 - Math.abs(wing)) * lateralStride * 0.42; break;
      case 'carrier_shell': z -= (column % 2) * rearStride * 0.24; break;
      case 'echelon':
        // A diagonal rank split across the high and low approaches.
        z -= (wing + (waveCount - 1) / 2) * lateralStride * 0.23;
        y = bandHeight * (wing / Math.max(1, (waveCount - 1) / 2));
        break;
      case 'strike_wedge': z -= Math.abs(x) * 0.32; break;
      case 'defensive_screen': z -= wing * wing * lateralStride * 0.09; break;
      case 'fighter_screen': z -= Math.abs(x) * 0.12; break;
      case 'line_abreast': z -= wing * wing * lateralStride * 0.035; break;
      case 'dispersed': {
        const radius = Math.sqrt(index) * lateralStride * 0.74;
        x = Math.cos(phase) * radius * 1.25;
        z = Math.sin(phase) * radius * 0.65;
        break;
      }
    }
    if (reapers) {
      x += (wave % 2) * lateralStride * 0.2;
      y += (wave % 2) * clearance * 0.22;
    } else {
      // Independent salients, reserve pockets and changing frontage make the
      // *whole fleet* asymmetric in free-camera zoom, not just the hull spacing.
      const flank = layoutNoise(seed, index, 1) - 0.5;
      const advance = layoutNoise(seed, index, 2) - 0.5;
      x += flank * lateralStride * 0.74;
      z += advance * rearStride * 0.88;
      // Some battlegroups temporarily form reserves or forward assault salients.
      const commitment = layoutNoise(seed, index, 3);
      if (commitment < 0.19) z -= rearStride * 0.28;
      else if (commitment > 0.84) z += rearStride * 0.28;
      y += (layoutNoise(seed, index, 4) - 0.5) * clearance * 0.28;
    }

    const local = [...layout.values()];
    if (!local.length) return;
    const centreX = (Math.min(...local.map(p => p.x)) + Math.max(...local.map(p => p.x))) / 2;
    const centreZ = (Math.min(...local.map(p => p.z)) + Math.max(...local.map(p => p.z))) / 2;
    const yaw = reapers ? 0 : (layoutNoise(seed, index, 5) - 0.5) * 0.34;
    const cos = Math.cos(yaw), sin = Math.sin(yaw);
    const scaleX = reapers ? 1 : 0.84 + layoutNoise(seed, index, 6) * 0.32;
    const scaleZ = reapers ? 1 : 0.84 + layoutNoise(seed, index, 7) * 0.36;
    [...layout].forEach(([id, p], localIndex) => {
      const localX = (p.x - centreX) * scaleX;
      const localZ = (p.z - centreZ) * scaleZ;
      const dx = localX * cos - localZ * sin;
      const dz = localX * sin + localZ * cos;
      // Fixed per-hull station offsets prevent repeated internal diamonds,
      // without making ships wander randomly as the battle progresses.
      const trim = reapers ? 0 : layoutNoise(seed ^ Math.imul(index + 1, 0x71e2a9b7), localIndex, 8) - 0.5;
      const trimZ = reapers ? 0 : layoutNoise(seed ^ Math.imul(index + 1, 0x4cf5ad43), localIndex, 9) - 0.5;
      // Keep the fleet's overall frontage compatible with existing battlespace
      // and weapon-range assumptions. Collision clearance is resolved after.
      const boundedX = (x + dx + trim * clearance * 0.24) * (reapers ? 1 : 0.72);
      slots.set(id, v3(
        boundedX,
        y + p.y + trimZ * clearance * 0.11,
        z + centreZ + dz - Math.abs(dx) * 0.06 + trimZ * clearance * 0.26,
      ));
    });
  });
  return centreAltitude(slots);
}

function centreAltitude(slots: Map<string, Vec3>): Map<string, Vec3> {
  // The bands are measured from the fleet's own level: on average its hulls stand where its anchor is, so a fleet
  // ordered to an altitude lane is centred on that lane.
  let meanY = 0;
  for (const slot of slots.values()) meanY += slot.y;
  meanY /= Math.max(1, slots.size);
  for (const slot of slots.values()) slot.y -= meanY;
  return slots;
}

function assignSlotsNominal(ships: SlotShip[], formation: FormationType, squadron = false): Map<string, Vec3> {
  const slots = new Map<string, Vec3>();
  const byTier: SlotShip[][] = [[], [], [], []];
  for (const s of ships) byTier[tier(s.role)].push(s);
  const [caps, cruisers, frigates, fighters] = byTier;

  const capSpacing = caps.reduce((r, c) => Math.max(r, c.lengthKm * 1.7 / SLOT_SCALE), 3.2);
  const cruSpacing = 2.2;
  const friSpacing = 1.6;

  switch (formation) {
    case 'pincer': {
      // The middle stays back as two paired attack wings push ahead.
      for (const [rank, list] of byTier.entries()) {
        const pitch = [capSpacing, cruSpacing * 1.28, friSpacing * 1.45, 1.12][rank];
        list.forEach((s, i) => {
          const flank = i % 2 ? 1 : -1;
          const lane = (Math.floor(i / 2) + 0.5) * pitch;
          const x = list.length === 1 ? 0 : flank * (lane + rank * 1.35);
          slots.set(s.id, v3(x, rank ? flank * (rank % 2 ? 1.5 : -1.5) : 0, rank * 3 + lane * 0.55 - pitch * 0.5));
        });
      }
      break;
    }
    case 'carrier_shell': {
      // Carriers and the principal hulls keep the centre. Two elliptical
      // guard rings wrap them in all three axes. Fighters picket the bow.
      const core = [...caps].sort((a, b) => Number(b.role === 'carrier') - Number(a.role === 'carrier'));
      core.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * capSpacing, 0, 0)));
      const radius = Math.max(4, Math.floor(core.length / 2) * capSpacing);
      for (const [j, ring] of [cruisers, frigates].entries()) {
        ring.forEach((s, i) => {
          const a = (i + j * 0.5) * Math.PI * 2 / ring.length;
          slots.set(s.id, v3(Math.sin(a) * (radius + 3 + 3 * j), Math.cos(a * 2) * (j ? -3.6 : 2.2), Math.cos(a) * (4 + j * 3)));
        });
      }
      fighters.forEach((s, i) => {
        const a = (i + 0.5) * Math.PI * 2 / fighters.length;
        slots.set(s.id, v3(Math.sin(a) * (radius + 4), Math.cos(a) * 4.5, 10));
      });
      break;
    }
    case 'echelon': {
      // Every tier climbs across the same oblique line. Escorts occupy
      // the upper approach and fighter flights cross the lower one.
      byTier.forEach((list, rank) => {
        const pitch = [capSpacing, cruSpacing * 1.3, friSpacing * 1.5, 1.1][rank];
        list.forEach((s, i) => {
          const step = spreadIndex(i) - (list.length % 2 ? 0 : 0.5);
          const climb = step / Math.max(1, (list.length - 1) / 2);
          slots.set(s.id, v3(step * pitch, climb * 2.4 + [0, -2, 2, -3][rank], rank * 3.2 - step * pitch * 0.52));
        });
      });
      break;
    }
    case 'line_abreast': {
      caps.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * capSpacing, 0, 0)));
      cruisers.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * cruSpacing * 1.3, (i % 2 ? 1 : -1) * 1.2, 4)));
      frigates.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * friSpacing * 1.6, (i % 3) * 1.0 - 1, 9)));
      fighters.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * 0.6, 2 + (i % 4) * 0.5, 13)));
      break;
    }
    case 'defensive_screen': {
      caps.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * capSpacing * 0.9, 0, -4)));
      cruisers.forEach((s, i) => {
        const a = (i / Math.max(1, cruisers.length - 1) - 0.5) * Math.PI * 0.8;
        slots.set(s.id, v3(Math.sin(a) * (squadron ? Math.min(9, Math.max(3, cruisers.length * 1.15)) : 9), (i % 2 ? 1 : -1) * 1.5, 3 + Math.cos(a) * 4));
      });
      frigates.forEach((s, i) => {
        const a = (i / Math.max(1, frigates.length - 1) - 0.5) * Math.PI * 1.1;
        slots.set(s.id, v3(Math.sin(a) * (squadron ? Math.min(14, Math.max(6, frigates.length * 0.9)) : 14), ((i % 3) - 1) * 2.0, 7 + Math.cos(a) * 6));
      });
      fighters.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * 0.8, 3 + (i % 3) * 0.6, 12)));
      break;
    }
    case 'strike_wedge': {
      caps.forEach((s, i) => {
        const k = Math.ceil(i / 2);
        // Independent Reaper squadrons weave a high and low capital
        // wing through the opposite destroyer lanes. Larger forces already
        // have alternating altitude bands at the battle-group level.
        const y = squadron && s.role === 'reaper_capital' && i ? (i % 2 ? -1.3 : 1.3) : 0;
        slots.set(s.id, v3(spreadIndex(i) * capSpacing * 0.8, y, -k * capSpacing * 0.7));
      });
      cruisers.forEach((s, i) => {
        const k = Math.ceil(i / 2);
        slots.set(s.id, v3(spreadIndex(i) * cruSpacing * 1.4 + (i % 2 ? 2 : -2), (i % 2 ? 1 : -1) * 1.8, -2 - k * 1.2));
      });
      frigates.forEach((s, i) => {
        const k = Math.ceil(i / 2);
        slots.set(s.id, v3(spreadIndex(i) * friSpacing * 2.2, ((i % 3) - 1) * 1.5, 3 - k * 0.8));
      });
      fighters.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * 0.6, 2.5 + (i % 3) * 0.5, 6)));
      break;
    }
    case 'capital_column': {
      caps.forEach((s, i) => slots.set(s.id, v3(0, 0, -i * capSpacing)));
      cruisers.forEach((s, i) =>
        slots.set(s.id, v3((i % 2 ? 1 : -1) * (squadron && cruisers.length <= 4 ? 2.8 : cruSpacing * 2.2), (i % 4 < 2 ? 1 : -1) * 1.5, -Math.floor(i / 2) * 2.5 + 2)),
      );
      frigates.forEach((s, i) =>
        slots.set(s.id, v3((i % 2 ? 1 : -1) * (squadron && frigates.length <= 8 ? 3.5 + (i % 4) * .5 : 6 + (i % 4) * 1.2), ((i % 3) - 1) * 2.5, -Math.floor(i / 2) * 1.8 + 4)),
      );
      fighters.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * 0.6, 3 + (i % 3) * 0.5, 8)));
      break;
    }
    case 'fighter_screen': {
      caps.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * capSpacing, 0, -6)));
      cruisers.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * cruSpacing * 1.4, (i % 2 ? 1 : -1) * 1.5, -2)));
      frigates.forEach((s, i) => slots.set(s.id, v3(spreadIndex(i) * friSpacing * 1.6, ((i % 3) - 1) * 1.5, 3)));
      fighters.forEach((s, i) => {
        const a = (i / Math.max(1, fighters.length - 1) - 0.5) * Math.PI;
        slots.set(s.id, v3(Math.sin(a) * 12, ((i % 5) - 2) * 1.2, 10 + Math.cos(a) * 5));
      });
      break;
    }
    case 'dispersed': {
      // Deterministic pseudo-scatter from index.
      const scatter = (i: number, scaleX: number, scaleZ: number): Vec3 => {
        const g = (i * 0.618034) % 1;
        const h = (i * 0.754877) % 1;
        return v3((g - 0.5) * scaleX, ((i * 0.382) % 1 - 0.5) * 6, (h - 0.5) * scaleZ);
      };
      caps.forEach((s, i) => slots.set(s.id, scatter(i + 1, caps.length * capSpacing * 1.4, 14)));
      cruisers.forEach((s, i) => slots.set(s.id, scatter(i + 7, 30, 18)));
      frigates.forEach((s, i) => slots.set(s.id, scatter(i + 19, 40, 22)));
      fighters.forEach((s, i) => slots.set(s.id, scatter(i + 41, 24, 10)));
      break;
    }
  }
  return slots;
}

/** Convert a fleet-local slot to world space given anchor position and heading (unit, y≈0). */
export function slotToWorld(anchor: Vec3, heading: Vec3, slot: Vec3): Vec3 {
  // right = heading × up
  const rx = heading.z;
  const rz = -heading.x;
  return v3(
    anchor.x + rx * slot.x + heading.x * slot.z,
    anchor.y + slot.y,
    anchor.z + rz * slot.x + heading.z * slot.z,
  );
}
