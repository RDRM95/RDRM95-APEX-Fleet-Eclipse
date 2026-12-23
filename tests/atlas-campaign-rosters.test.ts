import { describe, expect, it } from 'vitest';
import { APEX_CAMPAIGN, buildApexOperation } from '@/scenarios/apexCampaign';
import { SOL_OBJECTIVE } from '@/simulation/apexObjectives';
import { assertShipCounts } from '@/simulation/types';

describe('Prime / APEX campaign deployment', () => {
  it('presents the Alpha Relay trap as an evacuation and timed strike', () => {
    const index = APEX_CAMPAIGN.findIndex(op=>op.id==='bahak');
    const op = APEX_CAMPAIGN[index];
    expect(APEX_CAMPAIGN[index+1].id).toBe('kharshan');
    expect([...op.allies,...op.enemies]).toHaveLength(0);
    expect(op.briefing).toMatch(/Aratoht/);
    expect(() => buildApexOperation('bahak', 1)).toThrow(/timed asteroid/);
  });
  it('all battles remain playable at each deployment scale, with their featured ships', () => {
    const ids = APEX_CAMPAIGN.map(op=>op.id);
    expect(new Set(ids).size).toBe(ids.length);
    for(const op of APEX_CAMPAIGN) {
      if(op.id==='bahak') continue;
      for(const scale of [1,.5,.25]) {
        const config = buildApexOperation(op.id, 9800, scale);
        expect(config.scenarioId).toBe('apex-'+op.id);
        expect(config.worldState?.orbitalLocation).toBe(op.location);
        assertShipCounts(config);
        const classes = config.fleets.flatMap(f=>f.ships.map(s=>s.classId));
        for(const id of op.spotlight) expect(classes,op.id).toContain(id);
        expect(classes).not.toContain('crucible');
      }
    }
  });
  it('restores both historical force sizes and commits the last wave after relief', () => {
    function roster(id:string){
      return buildApexOperation(id,77).fleets.map(f=>f.ships.reduce((n,s)=>n+s.count,0));
    }
    expect(roster('first-sol')).toEqual([300,91]);
    expect(roster('second-earth')).toEqual([5694,1601,3551,1505]);
    const op = buildApexOperation('second-earth',77,.25);
    expect(op.objective).toBe(SOL_OBJECTIVE);
    expect(op.fleets.slice(2).map(f=>f.arrivalTime)).toEqual([70,115]);
    expect(op.fleets[3].ships).toContainEqual({classId:'harbinger',count:1,names:['Harbinger']});
  });
});
