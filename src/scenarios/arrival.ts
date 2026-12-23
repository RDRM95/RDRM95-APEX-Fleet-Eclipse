/** Relative seconds in the closing phase at Bahak. Times are authored for
 * APEX, not measurements of a relay or of the original mission. */
export const FINAL_BURN = 5;
export const WAVE_CLEAR = 1.5;
export const FIRST_TRANSIT = 3.5;
export const LAST_COMMAND = 1;
export type ArrivalResult = 'early'|'hit'|'late';
export interface ArrivalFrame {
  time:number;
  burn:number|null;
  impact:number|null;
  sinceImpact:number|null;
  outcome:ArrivalResult|null;
}
export function arrivalAt(time:number, burn:number|null):ArrivalFrame {
  if (burn!==null && (burn>time || burn>LAST_COMMAND || !Number.isFinite(burn))) burn=null;
  const impact=burn===null ? null : burn+FINAL_BURN;
  const sinceImpact=impact===null || time<impact ? null : time-impact;
  const outcome=impact===null ? (time>=FIRST_TRANSIT ? 'late' : null) :
    sinceImpact===null ? null : impact<WAVE_CLEAR ? 'early' : impact>FIRST_TRANSIT ? 'late' : 'hit';
  return {time,burn,impact,sinceImpact,outcome};
}
