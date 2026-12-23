import type { Environment } from '@/simulation/types';

/**
 * The Sol system at its true size, for a battle fought across it.
 *
 * The owner, 18 Dec 2026: "system wide battle with correct scale but easy navigation and zoom out ... homeworld 2".
 *
 * What is true here: each body's radius and the size of its orbit, in kilometres, and so the distances between
 * them. What is the simulator's: where on its orbit each body stands (circular orbits from mean elements, good to
 * a few degrees; see `bodyPosition`), which places are fought over (`SOL_SITES`), and how long a fleet takes to
 * cross between them (`hopSeconds`). Weapon ranges and ship speeds inside a battle remain the simulator's
 * compressed tactical scale, as everywhere in the game; hulls and planets are drawn at their true sizes.
 */
export const AU_KM = 149_597_870.7;

export interface Body {
  id: string;
  name: string;
  radiusKm: number;
  /** The body it goes round; unset for the Sun. */
  orbits?: string;
  /** Mean distance from that body, kilometres. */
  orbitKm: number;
  /** Time to go round it once, in years. */
  periodYears: number;
  /** Mean longitude at the start of the year 2000, degrees. */
  longitude2000: number;
  /** Its colour on the system map. */
  colour: string;
}

/**
 * Radii, orbit sizes and periods are the published mean values, rounded. Longitudes at 2000 are the planets'
 * mean longitudes at the J2000 epoch (Ceres's and the two moons' are nominal: a moon goes round many times in the
 * years between, so where it stands on a given day is not something this table can say).
 */
export const SOL_BODIES: readonly Body[] = [
  { id: 'sun', name: 'Sol', radiusKm: 696_340, orbitKm: 0, periodYears: 1, longitude2000: 0, colour: '#ffd98a' },
  { id: 'mercury', name: 'Mercury', radiusKm: 2_440, orbits: 'sun', orbitKm: 0.387 * AU_KM, periodYears: 0.2408, longitude2000: 252.25, colour: '#9a9088' },
  { id: 'venus', name: 'Venus', radiusKm: 6_052, orbits: 'sun', orbitKm: 0.723 * AU_KM, periodYears: 0.6152, longitude2000: 181.98, colour: '#d9c08a' },
  { id: 'earth', name: 'Earth', radiusKm: 6_371, orbits: 'sun', orbitKm: 1.0 * AU_KM, periodYears: 1.0, longitude2000: 100.46, colour: '#5b9bd8' },
  { id: 'luna', name: 'Luna', radiusKm: 1_737, orbits: 'earth', orbitKm: 384_400, periodYears: 0.0748, longitude2000: 135, colour: '#b9b9b4' },
  { id: 'mars', name: 'Mars', radiusKm: 3_390, orbits: 'sun', orbitKm: 1.524 * AU_KM, periodYears: 1.8808, longitude2000: 355.43, colour: '#c8694a' },
  { id: 'ceres', name: 'Ceres', radiusKm: 473, orbits: 'sun', orbitKm: 2.77 * AU_KM, periodYears: 4.6, longitude2000: 153.9, colour: '#8d8a84' },
  { id: 'jupiter', name: 'Jupiter', radiusKm: 69_911, orbits: 'sun', orbitKm: 5.203 * AU_KM, periodYears: 11.862, longitude2000: 34.4, colour: '#d2a679' },
  { id: 'saturn', name: 'Saturn', radiusKm: 58_232, orbits: 'sun', orbitKm: 9.537 * AU_KM, periodYears: 29.457, longitude2000: 49.94, colour: '#d8c690' },
  { id: 'uranus', name: 'Uranus', radiusKm: 25_362, orbits: 'sun', orbitKm: 19.19 * AU_KM, periodYears: 84.011, longitude2000: 313.23, colour: '#9fd6d8' },
  { id: 'neptune', name: 'Neptune', radiusKm: 24_622, orbits: 'sun', orbitKm: 30.07 * AU_KM, periodYears: 164.79, longitude2000: 304.88, colour: '#5f7fe0' },
  { id: 'pluto', name: 'Pluto', radiusKm: 1_188, orbits: 'sun', orbitKm: 39.48 * AU_KM, periodYears: 247.94, longitude2000: 238.93, colour: '#b8a48e' },
  { id: 'charon', name: 'Charon Relay', radiusKm: 606, orbits: 'pluto', orbitKm: 19_591, periodYears: 0.01749, longitude2000: 20, colour: '#7fd0ff' },
];

const BODY = new Map(SOL_BODIES.map((b) => [b.id, b]));
export const getBody = (id: string): Body => {
  const b = BODY.get(id);
  if (!b) throw new Error(`Unknown body ${id}`);
  return b;
};

export interface Flat { x: number; z: number }

/**
 * Where a body is in the year given (a year and fraction, CE), in kilometres from the Sun on the plane of the
 * planets: circular orbits, each body carried round at its mean rate from its mean longitude at 2000. Real orbits
 * are ellipses a little tilted to one another; this is right to a few degrees for the planets, and is the
 * simulator's own arrangement for the moons.
 */
export function bodyPosition(id: string, year: number): Flat {
  const b = getBody(id);
  if (!b.orbits) return { x: 0, z: 0 };
  const about = bodyPosition(b.orbits, year);
  const turns = (year - 2000) / b.periodYears;
  const angle = ((b.longitude2000 / 360 + turns) % 1) * Math.PI * 2;
  return { x: about.x + Math.cos(angle) * b.orbitKm, z: about.z - Math.sin(angle) * b.orbitKm };
}

/** A place in the system that is fought over: an orbit about one of its bodies. */
export interface Site {
  id: string;
  name: string;
  body: string;
  /** How high above the body's surface the fighting is, kilometres. */
  altitudeKm: number;
  /** The surroundings the battle there is drawn in. */
  environment: Environment;
  /** What is there, for the map. */
  note: string;
}

/**
 * The places. Earth, Luna, Mars and the Charon Relay are places the Mass Effect games name in this system; that
 * Jupiter and Saturn are held and fought over is the simulator's choice, to give the system depth between the
 * relay and Earth.
 */
export const SOL_SITES: readonly Site[] = [
  { id: 'earth', name: 'Earth orbit', body: 'earth', altitudeKm: 2_000, environment: 'earth_orbit', note: 'Homeworld. What the battle is for.' },
  { id: 'luna', name: 'Luna', body: 'luna', altitudeKm: 600, environment: 'deep_space', note: 'Alliance training grounds and yards.' },
  { id: 'mars', name: 'Mars', body: 'mars', altitudeKm: 900, environment: 'deep_space', note: 'The Prothean archives.' },
  { id: 'jupiter', name: 'Jupiter', body: 'jupiter', altitudeKm: 180_000, environment: 'deep_space', note: 'Fuel depots among the moons.' },
  { id: 'saturn', name: 'Saturn', body: 'saturn', altitudeKm: 150_000, environment: 'deep_space', note: 'Picket station at the rings.' },
  { id: 'charon', name: 'Charon Relay', body: 'charon', altitudeKm: 300, environment: 'relay', note: 'The way into the system.' },
];

const SITE = new Map(SOL_SITES.map((s) => [s.id, s]));
export const getSite = (id: string): Site => {
  const s = SITE.get(id);
  if (!s) throw new Error(`Unknown site ${id}`);
  return s;
};

/** Where a site is: its body's place (its height above the body is nothing at this scale). */
export const sitePosition = (id: string, year: number): Flat => bodyPosition(getSite(id).body, year);

/**
 * Where a site is drawn on the system map: beside its body, at its height above the surface, on the side away from
 * the map's left edge. Seen close, the body's limb is then beside the place and not under it. (Distances between
 * places are between their bodies: a planet's radius is nothing in a crossing.)
 */
export function siteOnMap(id: string, year: number): Flat {
  const site = getSite(id), body = getBody(site.body), p = bodyPosition(site.body, year);
  return { x: p.x + body.radiusKm + site.altitudeKm, z: p.z };
}

/** The straight distance between two sites in the year given, kilometres. */
export function siteDistanceKm(a: string, b: string, year: number): number {
  const p = sitePosition(a, year), q = sitePosition(b, year);
  return Math.hypot(p.x - q.x, p.z - q.z);
}

/**
 * How long a fleet's drives take to spin up before it leaves a place (it goes on fighting while they do), and how
 * long the crossing takes.
 *
 * The crossing is the simulator's, and is slow on purpose. By the Codex a Reaper covers nearly thirty light-years
 * in a day and a Citadel ship under half that: either would cross this whole system in under a second, and a
 * battle of places would have no journeys in it. Here a crossing takes seconds, growing with the logarithm of the
 * distance: about 9 s from Earth to Luna, 27 s to Mars, 35 s from the relay to Earth. A Reaper fleet crosses in
 * half the time, as the Codex has them more than twice as fast.
 */
export const SPOOL_SECONDS = 8;
export function hopSeconds(distanceKm: number, reaper = false): number {
  const seconds = 6 + 6 * Math.max(0, Math.log10(Math.max(1, distanceKm)) - 5);
  return reaper ? seconds / 2 : seconds;
}

/** A distance in words: kilometres up to a million, then millions, then astronomical units. */
export function formatDistance(km: number): string {
  if (km < 1e6) return `${Math.round(km).toLocaleString('en-GB')} km`;
  if (km < 0.1 * AU_KM) return `${(km / 1e6).toFixed(1)} million km`;
  return `${(km / AU_KM).toFixed(2)} AU`;
}
