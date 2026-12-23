import { describe, expect, it } from 'vitest';
import { deploymentRoster } from '@/rendering/battleView';

describe('entering a front already in progress', () => {
  const ally = {side:'A', role:'cruiser', alive:true, escaped:false} as const;
  const enemy = {...ally, side:'B'} as const;
  const fighter = {...ally, role:'fighter'} as const;
  const destroyed = {...ally, alive:false};
  const departed = {...ally, escaped:true};

  it('instantiates living ships only, with the camera on friendly warships first', () => {
    expect(deploymentRoster([destroyed, ally, enemy, departed, fighter], 'A'))
      .toEqual({ live:[ally,enemy,fighter], frame:[ally] });
  });

  it('frames occupying ships after friendly losses and small craft on an otherwise empty front', () => {
    expect(deploymentRoster([destroyed, departed, enemy, fighter], 'A').frame).toEqual([enemy]);
    expect(deploymentRoster([destroyed, fighter], 'A').frame).toEqual([fighter]);
    expect(deploymentRoster([destroyed, departed], 'A')).toEqual({live:[], frame:[]});
  });
});
