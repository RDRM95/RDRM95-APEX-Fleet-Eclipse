import type { Vec3 } from '@/core/vec3';

export const VIEWS = ['auto','wide','track','chase','fighter','bridge','reverse'] as const;
export type FilmView = typeof VIEWS[number];
export const BEATS = ['open','time','action','volley','charge','rift','impact','beam','torpedo','barrier','loss','jump','arrival','launch'] as const;
export type FilmBeat = typeof BEATS[number];
export const RATES = [.25,.5,.75,1,2,4] as const;
/** When a real event occurs, watch it from a camera for a minimum time.
 * subject and watch accept a hull id, ship name, faction or role.
 * Subject chooses the camera carrier. Watch filters the event of interest. */
export interface FilmCue {
  beat: FilmBeat;
  at: number;
  view: FilmView;
  subject: string;
  watch: string;
  hold: number;
  rate: typeof RATES[number];
}
export interface FilmPlan {
  title: string;
  cues: FilmCue[];
  /** Continue observing one active fighter between cues. */
  ride: boolean;
  bars: boolean;
}
export interface FilmFrame {
  view: FilmView;
  subjectId: string;
  lookId?: string;
  point?: Vec3;
  serial: number;
  elapsed: number;
  duration: number;
}
