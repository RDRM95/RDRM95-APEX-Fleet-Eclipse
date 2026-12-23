import { describe, expect, it } from 'vitest';
import { arrivalAt } from '@/scenarios/arrival';
describe('Bahak intercept clock',()=>{
  it('accepts only impact after the vanguard exits and before it transits',()=>{
    for(const burn of [-3.5,-2.5,-1.5]){
      expect(arrivalAt(burn+4.999,burn).outcome).toBeNull();
      expect(arrivalAt(burn+5,burn)).toMatchObject({sinceImpact:0,outcome:'hit'});
    }
    expect(arrivalAt(4,-3.501).outcome).toBe('early');
    expect(arrivalAt(4,-1.499).outcome).toBe('late');
  });
  it('cannot change history after missing the commit point',()=>{
    expect(arrivalAt(8,null)).toMatchObject({outcome:'late',impact:null});
    expect(arrivalAt(8,1.1)).toMatchObject({outcome:'late',burn:null});
    expect(arrivalAt(-10,-2).burn).toBeNull();
  });
});
