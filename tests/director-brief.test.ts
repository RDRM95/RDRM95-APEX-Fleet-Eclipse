import { describe, expect, it } from 'vitest';
import { EXAMPLE_BRIEF, FILM_PRESETS, parseBrief, validatePlan } from '@/director/brief';
import { BEATS, VIEWS } from '@/director/types';

describe('offline shot directions', () => {
  it('separates viewer holds, real simulation deadlines and relative cuts', () => {
    const plan = parseBrief('Open wide on Earth for 5 seconds at half speed, then chase Utah for 6s at 2x. Track Normandy at 12s.');
    expect(plan.errors).toEqual([]);
    expect(plan.cues).toMatchObject([
      { beat: 'open', view: 'wide', subject: '', hold: 5, rate: .5 },
      { beat: 'time', view: 'chase', subject: 'utah_sr4', at: 2.5, hold: 6, rate: 2 },
      { beat: 'time', view: 'track', subject: 'normandy', at: 12 },
    ]);
    expect(parseBrief('Track Earth').errors).toHaveLength(1);
  });

  it.each(['three-quarter speed', 'three quarters speed', '0.75x', '0.75×'])('uses %s for a shot without moving later cues', speed => {
    const plan = parseBrief('Open wide for 4s at ' + speed + ', then track Normandy for 5s at normal speed');
    expect(plan.errors).toEqual([]);
    expect(plan.cues).toMatchObject([{ rate: .75, hold: 4 }, { rate: 1, at: 3 }]);
    expect(validatePlan({ ...FILM_PRESETS[0], cues: plan.cues }).cues).toEqual(plan.cues);
  });

  it('separates the person watching an event from the ship causing it', () => {
    const plan = parseBrief([
      'Stay in a fighter cockpit and follow the battle',
      'When Klendagon charges, show it from a Cerberus fighter for 6s at half speed',
      'Cut to the bridge when the Reapers fire',
      'When Sovereign fires a beam, reverse on the target',
    ].join('\n'));
    expect(plan.errors).toEqual([]);
    expect(plan.cues).toMatchObject([
      { beat: 'open', view: 'fighter', subject: 'fighter' },
      { beat: 'charge', view: 'fighter', subject: 'cerberus_fighter', watch: 'cerberus_klendagon', hold: 6, rate: .5 },
      { beat: 'beam', view: 'bridge', watch: 'reaper' },
      { beat: 'beam', view: 'reverse', subject: 'target', watch: 'sovereign' },
    ]);
  });

  it('supports hull ids, roles, factions, possessives, ship names and explicit selection', () => {
    const plan = parseBrief([
      'At 0s, track SSV Normandy SR-3',
      'At 4s, chase alliance_titan',
      'At 10s, track “SSV Juno”',
      'Go to Normandy’s bridge at 16 seconds',
      'At 20s, follow my ship',
      'At 24s, track a cruiser',
      'At 28s, follow Systems Alliance',
    ].join('; '));
    expect(plan.errors).toEqual([]);
    expect(plan.cues.map(c => c.subject)).toEqual(['normandy_sr3', 'alliance_titan', 'SSV Juno', 'normandy', 'selected', 'cruiser', 'alliance']);
  });

  it('gives each supported event a usable phrase and every camera a shot', () => {
    const plan = parseBrief([
      'Open wide', 'At 8s, chase Harbinger', 'On action, auto', 'When the Alliance fires, show the bridge',
      'When Project Klendagon begins charging, fighter cockpit',
      'When Klendagon fires, track the shooter', 'After impact, cut wide',
      'When Harbinger fires a beam, reverse on the target',
      'When Normandy launches torpedoes, follow the target',
      'When Normandy’s barriers fail, track Normandy', 'When a ship explodes, cut wide',
      'When Cerberus enters FTL, chase the shooter', 'When reinforcements arrive, cut wide',
      'When fighters launch, fighter cockpit',
    ].join('\n'));
    expect(plan.errors).toEqual([]);
    expect(plan.cues.map(c => c.beat)).toEqual(BEATS);
    expect(new Set(plan.cues.map(c => c.view))).toEqual(new Set(VIEWS));
  });

  it('reports the original line instead of inventing a trigger or assigning a made-up hull', () => {
    const plan = parseBrief('Open wide\n\nTrack Xylophone\nWhen rain falls, cut wide\nShow cookies for 1s');
    expect(plan.cues).toHaveLength(1);
    expect(plan.errors.map(e => e.split(' · ')[0])).toEqual(['Line 3', 'Line 4', 'Line 5']);
    expect(parseBrief('When Reapers fire, cut wide then chase Normandy').errors[0]).toContain('After an event');
  });

  it.each(['', 'Cut wide at -8s', 'Track Normandy at 1.5x', 'Open wide for 0s', 'Open wide for 3s for 6s',
    'When Normandy fires, cut wide at 5s', 'Chase the target', 'Open wide at 5s at 7s', 'Open wide at 0x',
    'Open wide at 90000s', 'x'.repeat(12001), 'Open wide\n'.repeat(65)])('rejects malformed or oversized text %#', text => {
      const result = parseBrief(text);
      expect(result.errors.length).toBeGreaterThan(0);
      expect(result.cues).toEqual([]);
    });
});

describe('portable shot list', () => {
  const base = FILM_PRESETS[0];
  it('round trips presets without sharing objects and accepts an unscripted plan', () => {
    for (const preset of FILM_PRESETS) {
      const plan = validatePlan(preset);
      expect(plan).toEqual(preset);
      expect(plan.cues[0]).not.toBe(preset.cues[0]);
    }
    expect(validatePlan({ ...base, cues: [], other: true })).toEqual({ ...base, cues: [] });
    expect(base).toMatchObject({ ride: true, title: 'Fighter patrol', cues: [{ view: 'fighter', beat: 'open' }] });
    expect(FILM_PRESETS[1].title).toBe('Witness Klendagon');
    const example = parseBrief(EXAMPLE_BRIEF);
    expect(example.errors).toEqual([]);
    expect(example.cues).toEqual(FILM_PRESETS[1].cues);
  });

  it('fails closed on wrong types, sparse arrays, non-finite values and oversize fields', () => {
    for (const bad of [null, {}, { ...base, title: ' ' }, { ...base, title: 'a'.repeat(121) },
      { ...base, ride: 1 }, { ...base, bars: null }, { ...base, cues: Array(1) },
      { ...base, cues: Array(65).fill(base.cues[0]) }]) expect(() => validatePlan(bad)).toThrow();
    for (const bad of [{ beat: 'anything' }, { view: null }, { rate: '1' }, { at: NaN }, { at: -1 },
      { hold: 121 }, { hold: Infinity }, { hold: 0 }, { subject: 'x'.repeat(81) }, { watch: '<tag>' }]) {
      expect(() => validatePlan({ ...base, cues: [{ ...base.cues[0], ...bad }] })).toThrow('Shot 1');
    }
  });
});
