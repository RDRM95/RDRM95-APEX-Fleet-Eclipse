import { describe,expect,it } from 'vitest';
import { buildScenario } from '@/scenarios';
import { BattleSimulation } from '@/simulation/battle';
import { groundUnit } from '@/simulation/homeGuard';
import { squadSites, type District } from '@/simulation/sectorDefence';
import { contactRole } from '@/ui/sol';

function deploy(district:District,timeline='prime_apex'){
  const sim=new BattleSimulation(buildScenario('vancouver',timeline,42,{garrison:'apex',district}));
  return {sim,teams:sim.ships.filter(s=>groundUnit(s)==='infantry')};
}

describe('Fortifying a Vancouver sector',()=>{
  it.each(['east','west','harbour'] as const)('puts six squad weapons in %s, keeping combat at squad scale',district=>{
    const {sim,teams}=deploy(district);
    expect(teams).toHaveLength(6);
    expect(new Set(teams.map(s=>s.name)).size).toBe(6);
    teams.forEach((s,i)=>{
      expect(s.pos).toMatchObject(squadSites(district)[i]);
      expect(s.lengthKm).toBe(.014);
      expect(s.maxSpeed).toBe(0);
      expect(s.weapons).toHaveLength(1);
      expect(s.weapons[0].def.range).toBe(2.4);
      expect(contactRole(s,'A',false)).toBe('infantry');
      expect(contactRole(s,'B',false)).toBe('hostile');
    });
    for(let i=0;i<170;i++) sim.step();
    expect(teams.some(s=>s.stats.shotsFired>0)).toBe(true);
    expect(teams.some(s=>s.stats.damageDealt>0)).toBe(true);
    teams.forEach((s,i)=>expect(s.pos).toMatchObject(squadSites(district)[i]));
  });
  it('leaves the original deployment and strict lore untouched',()=>{
    expect(deploy('off').teams).toHaveLength(0);
    expect(deploy('west','strict_lore').teams).toHaveLength(0);
  });
});
