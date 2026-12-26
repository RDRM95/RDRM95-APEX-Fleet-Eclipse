import { describe, expect, it } from 'vitest';
import { SHIP_CLASS_LIST } from '@/data/ships';
import { assessment, fleetAssets, readiness, strength } from '@/ui/screens/warAssets';
import { deploymentSummary, fourFleetPreset } from '@/ui/screens/fleetSize';
import { orbitalDefence } from '@/ui/screens/orbitalDefence';
import { convergencePreset } from '@/ui/screens/custom';

describe('Fleet Builder war assets',()=>{
  it('anchors one Destiny Ascension to 70 and uses independent original ME3 readiness',()=>{
    const s=orbitalDefence(3);
    s.sideA={...s.sideA,faction:'asari',counts:{destiny_ascension:1,asari_cruiser:0}};
    s.extraA=[];
    const f=fleetAssets(s,'A');
    expect(assessment(f,50)).toMatchObject({count:1, tms:70, ems:35});
    expect(assessment(f,100)).toMatchObject({tms:70, ems:70});
    expect([0,49,70.5,101,NaN].map(readiness)).toEqual([50,50,71,100,50]);
  });

  it('separates launch, allied waves and enabled B reinforcements and excludes stale hulls',()=>{
    const s=orbitalDefence(1);
    s.reinforcementFaction='alliance'; s.reinforcementCounts={alliance_fighter:10, reaper_capital:400, obsolete:12};
    s.reinforcementTime=0;
    const a=fleetAssets(s,'A');
    expect(assessment(a,50,0).count).toBe(156);
    expect(assessment(a,50,23).count).toBe(156);
    expect(assessment(a,50,24).count).toBe(185);
    const first=assessment(fleetAssets(s,'B'),100);
    expect(first.count).toBe(86);
    s.reinforcementTime=30;
    const b=fleetAssets(s,'B');
    expect(assessment(b,100,29)).toEqual(first);
    expect(assessment(b,100).count).toBe(96);
    expect(assessment(b,100).tms-first.tms).toBeCloseTo(strength(40));
  });

  it('does not credit bay respawns, mutate a deployment or charge by future potential sorties',()=>{
    for(const s of [orbitalDefence(77),fourFleetPreset(),convergencePreset(orbitalDefence(14))]){
      const before=structuredClone(s);
      const a=fleetAssets(s,'A'),b=fleetAssets(s,'B');
      const summary=deploymentSummary(s);
      expect(assessment(a,65,0).count+assessment(b,92,0).count).toBe(summary.starting);
      expect(assessment(a,65).count+assessment(b,92).count).toBe(summary.total);
      expect(s).toEqual(before);
    }
  });

  it('preserves fractional strength across split fighter wings and handles empty sides',()=>{
    const s=orbitalDefence(8);
    s.sideA.counts={alliance_fighter:1};
    s.extraA=[{...s.sideA}];
    const pair=assessment(fleetAssets(s,'A'),50);
    expect(pair.ems).toBeGreaterThan(0);
    s.extraA=[];s.sideA.counts.alliance_fighter=2;
    expect(assessment(fleetAssets(s,'A'),50).ems).toBe(pair.ems);
    s.sideA.counts={};
    expect(assessment(fleetAssets(s,'A'),50)).toMatchObject({tms:0,ems:0,count:0});
  });

  it('uses one scale for every hull in the catalogue including visiting universes',()=>{
    const s=fourFleetPreset();
    s.extraA=[];
    for(const c of SHIP_CLASS_LIST){
      s.sideA={...s.sideA,faction:c.faction,counts:{[c.id]:2}};
      const record=assessment(fleetAssets(s,'A'),75);
      expect(record.tms,c.id).toBeGreaterThan(0);
      expect(record.ems,c.id).toBeCloseTo(strength(c.pointValue)*1.5);
    }
  });
});
