import { canon, estimate, inferred } from '@/core/provenance';
import type { HardpointDef, ShipClassDef } from './types';

const apex = (value: number) => ({ value, provenance: 'AU_MODIFIED' as const, note: 'APEX alternate timeline. Simulator design value.' });
const wing = (weaponId: string, count: number, span: number): HardpointDef[] => ([-1,1] as const).map(side => ({
  weaponId, offset: [side * span, 0, 0], facing: side * 90, count,
}));

// Multiple ships can use the same design. The first deployed SR-2 alone
// carries the Normandy crew. The Thanix frigate remains a separate class.
export const NORMANDY_SHIPS: Record<string, ShipClassDef> = {
  normandy_sr2: {
    id: 'normandy_sr2', name: 'SSV Normandy SR-2', shortName: 'Normandy', faction: 'alliance', role: 'frigate',
    designProvenance: canon('Alliance-refitted Normandy SR-2. The last-ship rule is an APEX gameplay choice.'),
    lengthM: inferred(216, 'Common SR-2 length estimate.'), hull: estimate(700), armour: estimate(14),
    barriers: estimate(520), barrierRegen: estimate(16), maxSpeed: estimate(1.6), acceleration: estimate(.4),
    turnRate: estimate(26), sensorRange: estimate(80), signature: .3, ecm: .6, crewQuality: 1.3,
    hardpoints: [
      { weaponId: 'alliance_thanix', offset: [0,-3,60], facing: 0, count: 1 },
      { weaponId: 'disruptor_torpedo', offset: [0,-4,20], facing: 0, count: 2 },
      { weaponId: 'gardian', offset: [0,8,0], facing: 0, count: 2 },
    ],
    pointValue: 32,
    description: 'The first SR-2 to deploy is Shepard’s Normandy. With plot armour on, Joker turns fatal hits into glancing blows while another friendly ship is in the fight. Once alone, he may try an emergency FTL escape. Additional SR-2s have regular crews and count as escorts, as do fighters and fixed defences.',
  },
  normandy_sr3: {
    id: 'normandy_sr3', name: 'SSV Normandy SR-3 — APEX', shortName: 'Normandy SR-3', faction: 'alliance', role: 'cruiser',
    designProvenance: { value: 'APEX stealth command cruiser, an original successor to the SR-2.', provenance: 'AU_MODIFIED' },
    lengthM: apex(640), hull: apex(5700), armour: apex(84), barriers: apex(4100), barrierRegen: apex(76),
    maxSpeed: apex(1.6), acceleration: apex(.4), turnRate: apex(26), sensorRange: apex(125),
    signature: .38, ecm: .61, crewQuality: 1.37,
    hardpoints: [
      { weaponId: 'alliance_cruiser_main', offset: [0,0,276], facing: 0, count: 1 },
      { weaponId: 'alliance_thanix', offset: [0,-12,212], facing: 0, count: 2 },
      { weaponId: 'disruptor_torpedo', offset: [0,-5,66], facing: 0, count: 4 },
      ...wing('alliance_broadside', 2, 42),
      { weaponId: 'gardian', offset: [0,16,0], facing: 0, count: 6 },
    ], pointValue: 285,
    description: 'The APEX fleet’s long-range scout and command cruiser. A split heat reservoir keeps emissions low through a high-speed pass. Nearly three times the length of the SR-2, she still turns with the frigates.',
  },
  utah_sr4: {
    id: 'utah_sr4', name: 'SSV Utah SR-4 — APEX', shortName: 'Utah SR-4', faction: 'alliance', role: 'dreadnought',
    designProvenance: { value: 'Original APEX dreadnought of the Normandy lineage, named for Utah Beach.', provenance: 'AU_MODIFIED' },
    lengthM: apex(1040), hull: apex(12600), armour: apex(158), barriers: apex(8800), barrierRegen: apex(96),
    maxSpeed: apex(1.6), acceleration: apex(.4), turnRate: apex(26), sensorRange: apex(146),
    signature: .3, ecm: .6, crewQuality: 1.45,
    hardpoints: [
      { weaponId: 'alliance_dn_main', offset: [0,0,476], facing: 0, count: 1 },
      { weaponId: 'alliance_thanix', offset: [0,-14,335], facing: 0, count: 2 },
      { weaponId: 'disruptor_torpedo', offset: [0,-3,85], facing: 0, count: 4 },
      ...wing('alliance_broadside', 4, 56),
      { weaponId: 'gardian', offset: [0,16,0], facing: 0, count: 12 },
    ], pointValue: 1120,
    description: 'A dreadnought with Normandy’s stealth profile and flight envelope. Four coupled drive banks keep the ship nimble. Garrus’s calibrations progressively improve main-battery accuracy while Utah holds the same target.',
  },
};
