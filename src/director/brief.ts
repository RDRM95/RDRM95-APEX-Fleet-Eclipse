import { NORMANDY, normandySelector, SR2 } from './subjects';
import { FACTIONS } from '@/data/factions';
import { SHIP_CLASSES } from '@/data/ships';
import { BEATS, RATES, VIEWS, type FilmBeat, type FilmCue, type FilmPlan, type FilmView } from './types';

const MAX_CUES = 64;
const MAX_TEXT = 12_000;
const KLENDAGON = 'cerberus_klendagon';

function shot(beat: FilmBeat, view: FilmView, hold: number, subject = '', watch = '', rate: FilmCue['rate'] = 1, at = 0): FilmCue {
  return { beat, at, view, subject, watch, hold, rate };
}

export const FILM_PRESETS: FilmPlan[] = [
  {
    title: 'Fighter patrol', ride: true, bars: false,
    cues: [shot('open', 'fighter', 8, 'fighter')],
  },
  {
    title: 'Witness Klendagon', ride: true, bars: true,
    cues: [
      shot('open', 'wide', 4.5, KLENDAGON),
      shot('charge', 'fighter', 5, 'cerberus_fighter', KLENDAGON, .5),
      shot('rift', 'fighter', 4, 'cerberus_fighter', KLENDAGON, .25),
      shot('impact', 'reverse', 5, 'event', KLENDAGON, .5),
    ],
  },
  {
    title: 'Fleet chronicle', ride: false, bars: true,
    cues: [
      shot('open', 'wide', 4),
      shot('jump', 'chase', 3, 'event'),
      shot('arrival', 'wide', 3),
      shot('launch', 'fighter', 4),
      shot('volley', 'bridge', 3, 'event'),
      shot('beam', 'reverse', 3, 'target', 'reaper', .5),
      shot('action', 'auto', 4),
      shot('loss', 'wide', 4, '', '', .5),
    ],
  },
  {
    title: 'Normandy', ride: false, bars: true,
    cues: [
      shot('open', 'track', 5, NORMANDY),
      shot('time', 'chase', 6, NORMANDY, '', 1, 5),
      shot('volley', 'bridge', 4, NORMANDY, NORMANDY, .5),
      shot('beam', 'track', 5, NORMANDY, 'reaper'),
    ],
  },
];

export const EXAMPLE_BRIEF = [
  'Open wide on Klendagon for 4.5 seconds',
  'When Klendagon charges, show it from a Cerberus fighter for 5s at half speed',
  'When Klendagon fires, stay in a Cerberus fighter cockpit for 4s at quarter speed',
  'Reverse from the shooter when Klendagon hits for 5s at half speed',
].join('\n');

function record(value: unknown, label: string): Record<string, unknown> {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error(`${label} must be an object.`);
  return value as Record<string, unknown>;
}
function words(value: unknown, label: string, max: number) {
  if (typeof value !== 'string' || value.length > max || /[\x00-\x1f\x7f<>]/.test(value)) {
    throw new Error(`${label} must be plain text up to ${max} characters.`);
  }
  return value.trim();
}
function choice<T extends string | number>(value: unknown, allowed: readonly T[], label: string): T {
  if (!allowed.includes(value as T)) throw new Error(`${label} must be one of ${allowed.join(', ')}.`);
  return value as T;
}
function seconds(value: unknown, min: number, max: number, label: string) {
  if (typeof value !== 'number' || !Number.isFinite(value) || value < min || value > max) {
    throw new Error(`${label} must be ${min}–${max} seconds.`);
  }
  return value;
}

/** Imported data is never merged into live objects. Rebuild only the portable fields. */
export function validatePlan(value: unknown): FilmPlan {
  const input = record(value, 'Film');
  const title = words(input.title, 'Film title', 120);
  if (!title) throw new Error('Give the film a title.');
  if (typeof input.ride !== 'boolean' || typeof input.bars !== 'boolean') throw new Error('Ride and bars must be true or false.');
  if (!Array.isArray(input.cues) || input.cues.length > MAX_CUES) throw new Error(`Expected a list of up to ${MAX_CUES} shots.`);
  const cues = Array.from(input.cues, (raw: unknown, i) => {
    const line = 'Shot ' + (i + 1);
    const cue = record(raw, line);
    return shot(
      choice(cue.beat, BEATS, line + ' trigger'),
      choice(cue.view, VIEWS, line + ' view'),
      seconds(cue.hold, 1, 120, line + ' hold'),
      words(cue.subject, line + ' subject', 80),
      words(cue.watch, line + ' event filter', 80),
      choice(cue.rate, RATES, line + ' speed'),
      seconds(cue.at, 0, 86400, line + ' start'),
    );
  });
  // The original stock film predated multiple SR-2 crews. Only migrate
  // an exact copy. A custom film's class filters remain class filters.
  const stock = FILM_PRESETS.find(p => p.title === 'Normandy')!;
  if (title === stock.title && input.ride === stock.ride && input.bars === stock.bars &&
      cues.length === stock.cues.length && cues.every((c, i) => {
        const expected = stock.cues[i];
        return c.subject === SR2 && c.watch === (expected.watch === NORMANDY ? SR2 : expected.watch) &&
          c.beat === expected.beat && c.view === expected.view && c.at === expected.at &&
          c.hold === expected.hold && c.rate === expected.rate;
      })) return structuredClone(stock);
  return { title, cues, ride: input.ride, bars: input.bars };
}

// Match whole roster names. Unknown words are never guessed by substring.
const key = (s: string) => s.toLowerCase().replace(/[_–—-]+/g, ' ').replace(/\bsr (\d)/g, 'sr$1').replace(/\s+/g, ' ').trim();
const names = new Map<string, string>();
for (const hull of Object.values(SHIP_CLASSES)) {
  names.set(key(hull.name), hull.id);
  names.set(key(hull.name.replace(/ — APEX$/, '')), hull.id);
  if (hull.shortName) names.set(key(hull.shortName), hull.id);
}
for (const id of Object.keys(SHIP_CLASSES)) names.set(key(id), id);
for (const f of Object.values(FACTIONS)) {
  for (const name of [f.id, f.name, f.shortName]) names.set(key(name), f.id);
}
for (const role of ['fighter', 'frigate', 'cruiser', 'dreadnought', 'carrier', 'reaper_destroyer', 'reaper_capital']) {
  names.set(key(role), role);
}
for (const [name, id] of Object.entries({
  '': '', any: '', ship: '', fleet: '', battle: '', battlefield: '', action: '', fleets: '',
  event: 'event', shooter: 'event', source: 'event', emitter: 'event', it: 'event',
  target: 'target', victim: 'target', selected: 'selected', 'selected ship': 'selected', 'my ship': 'selected',
  'systems alliance': 'alliance', empire: 'galactic_empire',
  sr4: 'utah_sr4', utah: 'utah_sr4', 'ssv utah': 'utah_sr4', titan: 'alliance_titan',
})) names.set(name, id);

function identify(raw: string) {
  const text = raw.trim().replace(/^(?:(?:the|a|an|any|first|next)\s+)+/i, '');
  const identity = normandySelector(text.replace(/'s$/i, ''));
  if (identity) return identity;
  const quoted = text.match(/^"([^"]+)"$/);
  if (quoted) return words(quoted[1], 'Ship name', 80);
  const name = key(text).replace(/(?:'s|s')$/, '');
  const id = names.get(name) ?? names.get(name.replace(/s$/, ''));
  if (id === undefined) throw new Error(`Unknown subject “${text.slice(0, 55)}”. Use a hull, faction, role or quoted ship name.`);
  return id;
}

const events: [FilmBeat, RegExp][] = [
  ['impact', /(?:strikes?|hits?|impacts?|rift impact)$/],
  ['charge', /(?:(?:starts?|begins?) charging|charges?(?: up)?|charging)$/],
  ['rift', /(?:fires? (?:the |its )?rift|rift(?: shot| fires?)?)$/],
  ['torpedo', /(?:(?:launch(?:es)?|fires?) )?(?:a |the |its )?torpedo(?:es)?(?: launch)?$/],
  ['beam', /(?:fires? )?(?:a |the |its )?(?:beam|beams|stream)(?: fires?)?$/],
  ['volley', /(?:opens? fire|fires?|firing|salvo|volleys?)$/],
  ['barrier', /(?:loses? (?:its )?|drops? (?:its )?)?(?:barriers?|shields?)(?: fails?| drops?| breaks?| collapses?| down)?$/],
  ['loss', /(?:is destroyed|are destroyed|explodes?|dies?|goes down|loss|destruction)$/],
  ['arrival', /(?:arrivals?|arrives?|reinforcements(?: arrive)?|drops? out of ftl|exits? ftl)$/],
  ['jump', /(?:(?:(?:enters?|goes? to) )?ftl(?: jump)?|jumps?)$/],
  ['launch', /(?:launch(?:es)? fighters?|fighters? launch|launch(?:es)?)$/],
  ['action', /(?:action|combat|battle starts?)$/],
];
function trigger(text: string): Pick<FilmCue, 'beat' | 'watch'> {
  const phrase = text.trim().toLowerCase().replace(/^(?:(?:the|a|an|first|next) )+/, '');
  for (const [beat, pattern] of events) {
    const match = pattern.exec(phrase);
    if (!match || match.index && phrase[match.index - 1] !== ' ') continue;
    const watch = identify(phrase.slice(0, match.index));
    // Map generic fire to the actual event emitted by this hull.
    if (beat === 'volley' && !/salvo|volley/.test(match[0])) {
      if (watch === KLENDAGON) return { beat: 'rift', watch };
      if (watch === 'reaper' || SHIP_CLASSES[watch]?.hardpoints.some(p => p.weaponId.includes('beam'))) {
        return { beat: 'beam', watch };
      }
    }
    return { beat, watch };
  }
  throw new Error('Unknown trigger. Try “when the Reapers fire” or “at 12s”.');
}

function camera(raw: string): Pick<FilmCue, 'view' | 'subject'> {
  let text = raw.trim().toLowerCase().replace(/^(?:please )?(?:(?:open|start|begin|stay|cut|switch|go|move|put me|take me)(?: (?:to|with|on|in|inside))? )?/, '');
  text = text.replace(/ and (?:follow|watch) the (?:battle|action)$/, '')
    .replace(/^(?:show|watch|see|view|film)(?: (?:it|this|the battle|the action))? from /, '')
    .replace(/^show (?:me )?(?=(?:the |a |an )?(?:bridge|cockpit|wide|reverse|fighter)\b)/, '')
    .replace(/^(?:from|inside|in) /, '').replace(/^(?:a|an|the) /, '');
  const view = (view: FilmView, phrase = '') => {
    const quoted = raw.match(/"[^"]+"/)?.[0];
    const subject = identify(quoted && phrase.toLowerCase() === quoted.toLowerCase() ? quoted : phrase);
    const ship = SHIP_CLASSES[subject];
    if (view === 'fighter' && ship?.faction === 'reaper') throw new Error('Choose a crewed fighter cockpit.');
    return { view, subject };
  };
  const wide = text.match(/^(?:wide(?: shot| view)?|establishing(?: shot)?|overview)(?: (?:on |of |over |from )?(.+))?$/);
  if (wide) {
    // A location describes the current scene. A brief cannot change the battlefield.
    return view('wide', /^(?:the )?(earth|moon|mars|sun|galaxy|relay|citadel)$/.test(wide[1] ?? '') ? '' : wide[1]);
  }
  const bridge = text.match(/^bridge(?: (?:of |on |aboard |from )?(.+))?$/) ?? text.match(/^(.+?) bridge$/);
  if (bridge) return view('bridge', bridge[1]);
  const fighter = text.match(/^(?:cockpit (?:of |in |on )?)?((?:[\w -]+ )?fighter)(?: cockpit| cam| view| pov)?$/);
  if (fighter && !/^(?:track|follow|show|watch|chase) /.test(text)) return view('fighter', fighter[1]);
  if (/^(?:fighter )?cockpit$/.test(text)) return view('fighter', 'fighter');
  const reverse = text.match(/^reverse(?: shot| view)?(?: (?:on |from |to )?(.+))?$/);
  if (reverse) return view('reverse', reverse[1] ?? 'target');
  if (/^(?:auto|automatic|action|battle|follow the battle|follow the action)$/.test(text)) return view('auto');
  const track = text.match(/^(track|follow|watch|show|focus on|chase|trail|behind|chase cam(?: on)?) (.+)$/);
  if (track) return view(/^(?:chase|trail|behind)/.test(track[1]) ? 'chase' : 'track', track[2]);
  if (text === 'chase' || text === 'track') return view(text);
  if (text !== raw.trim().toLowerCase()) return view('track', text);
  throw new Error('Expected a camera direction. Try “Track Normandy” or “Open wide”.');
}

const speedWords: Record<string, FilmCue['rate']> = {
  'quarter speed': .25, 'half speed': .5, 'three quarter speed': .75, 'three quarters speed': .75,
  'slow motion': .5, 'slow mo': .5,
  'normal speed': 1, 'real time': 1, 'double speed': 2, 'quadruple speed': 4,
};
const trim = (s: string) => s.replace(/^[\s,:.]+|[\s,:.]+$/g, '').replace(/\s+/g, ' ');

function parseShot(line: string, previous?: FilmCue): FilmCue {
  let hold = 5, at: number | undefined, rate: FilmCue['rate'] = 1;
  let hasHold = false, hasRate = false;
  let text = trim(line.replace(/[“”]/g, '"').replace(/’/g, "'"));
  text = text.replace(/\b(?:at |in )?(three[ -]quarters? speed|quarter speed|half speed|normal speed|double speed|quadruple speed|slow[ -](?:motion|mo)|real[ -]time|(?:\d*\.)?\d+\s*[x×](?: speed)?)(?=[\s,.:]|$)/gi, (_, speed: string) => {
    if (hasRate) throw new Error('Use one speed per shot.');
    hasRate = true;
    rate = choice(speedWords[key(speed)] ?? parseFloat(speed), RATES, 'Speed');
    return '';
  });
  text = text.replace(/\b(for|at)\s+(-?(?:\d*\.)?\d+)\s*(?:seconds?|secs?|s)?\b/gi, (_, mode: string, number: string) => {
    if (mode.toLowerCase() === 'for') {
      if (hasHold) throw new Error('Use one hold per shot.');
      hasHold = true;
      hold = seconds(Number(number), 1, 120, 'Hold');
    } else {
      if (at !== undefined) throw new Error('Use one start per shot.');
      at = seconds(Number(number), 0, 86400, 'Start');
    }
    return '';
  });
  text = trim(text);
  let event: ReturnType<typeof trigger> | undefined;
  const before = text.match(/^(?:when|as|once|after|on) (.+?)(?:[,:] | (?=cut |show |track |follow |watch |go |stay |switch |chase |take me |put me ))(.+)$/i);
  const after = text.match(/^(.+?),? (?:when|as|once|after) (.+)$/i);
  if (before) {
    event = trigger(trim(before[1]));
    text = trim(before[2]);
  } else if (after) {
    event = trigger(trim(after[2]));
    text = trim(after[1]);
  }
  if (event && at !== undefined) throw new Error('Choose either a time or an event for this shot.');
  if (!event && previous && at === undefined) {
    if (previous.beat !== 'open' && previous.beat !== 'time') throw new Error('After an event, give the next shot a “when” or “at” trigger.');
    at = seconds(previous.at + previous.hold * previous.rate, 0, 86400, 'Start');
  }
  const { view, subject } = camera(text);
  if (!event && (subject === 'event' || subject === 'target')) throw new Error('To frame a shooter or target, specify a “when” trigger.');
  return shot(event?.beat ?? (at === undefined ? 'open' : 'time'), view, hold, subject, event?.watch, rate, at);
}

/**
 * Offline shot grammar, one line, semicolon or "then" per shot.
 * [When SOURCE EVENT,] VIEW [SUBJECT] [when SOURCE EVENT | at Ns] [for Ns] [at RATE].
 * At is the simulation clock. For is viewer time. An unscheduled cut follows
 * the prior timed hold, but never assumes when an actual event will happen.
 * The caller chooses the map, fleets, ride mode and whether to apply errors.
 */
export function parseBrief(text: string): { cues: FilmCue[]; errors: string[] } {
  const cues: FilmCue[] = [], errors: string[] = [];
  if (text.length > MAX_TEXT) return { cues, errors: [`Use up to ${MAX_TEXT} characters.`] };
  let shots = 0;
  for (const [index, line] of text.split(/\r\n?|\n/).entries()) {
    for (const part of line.split(/;|\b(?:and )?then\b|\.\s+(?=[A-Za-z])/i)) {
      const clause = trim(part.replace(/^\s*(?:[-•*]|\d+[.)])\s+/, ''));
      if (!clause) continue;
      if (++shots > MAX_CUES) return { cues: [], errors: [`Use up to ${MAX_CUES} shots.`] };
      try {
        cues.push(parseShot(clause, cues.at(-1)));
      } catch (e) {
        errors.push(`Line ${index + 1} · ${e instanceof Error ? e.message : 'Invalid shot.'}`);
      }
    }
  }
  if (!shots) errors.push('Describe a shot, for example “Open wide for 5s”.');
  return { cues, errors };
}
