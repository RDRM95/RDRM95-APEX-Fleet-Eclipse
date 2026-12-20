import { describe, expect, it } from 'vitest';
import { cycleSubject } from '@/ui/battleControls';

const ship = { id: 'ship', role: 'cruiser', side: 'A', alive: true, escaped: false } as const;
const fighter = { ...ship, role: 'fighter' } as const;

describe('camera subject cycling', () => {
  const list = [
    ship,
    { ...ship, id: 'gone', alive: false },
    { ...ship, id: 'left', escaped: true },
    { ...ship, id: 'other', side: 'B' as const },
    { ...fighter, id: 'rearming', rearming: true },
    { ...fighter, id: 'flying' },
    { ...ship, id: 'last' },
  ];
  it('wraps both ways and skips other teams, fighters and unavailable ships', () => {
    expect(cycleSubject(list, ship.id, 'A', false, 1)?.id).toBe('last');
    expect(cycleSubject(list, ship.id, 'A', false, -1)?.id).toBe('last');
    expect(cycleSubject(list, 'last', 'A', false, 1)).toBe(ship);
    expect(cycleSubject(list, 'gone', 'B', false, 1)?.id).toBe('other');
  });

  it('starts at the first or last ship if there is no current camera target', () => {
    expect(cycleSubject(list, undefined, 'A', false, 1)).toBe(ship);
    expect(cycleSubject(list, undefined, 'A', false, -1)?.id).toBe('last');
    expect(cycleSubject(list, 'unknown', 'A', false, -1)?.id).toBe('last');
  });

  it('tracks only airborne fighters and never substitutes an enemy', () => {
    expect(cycleSubject(list, undefined, 'A', true, 1)?.id).toBe('flying');
    expect(cycleSubject(list, 'flying', 'A', true, 1)?.id).toBe('flying');
    expect(cycleSubject(list, 'flying', 'B', true, 1)).toBeUndefined();
    expect(cycleSubject([], undefined, 'A', false, 1)).toBeUndefined();
  });
});
