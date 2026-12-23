/** Shared clock for the simulated surge, the sound envelope and the moving
 * incandescent crest. These times are art direction, in simulation seconds. */
export const STREAM_PEAK = .1;
export const STREAM_PERIOD = .55;

/** Near the inlet. Travel to the contact point delays this by distance / speed. */
export function streamPressure(age: number, duration: number): number {
  if (age < 0 || age >= duration) return 0;
  const u = age / duration;
  const beat = .5 + .5 * Math.cos((age - STREAM_PEAK) * (2 * Math.PI / STREAM_PERIOD));
  const fall = Math.min(1, (1 - u) * 5);
  return (.36 + .64 * beat * beat * beat) * (1 - .52 * u) * fall;
}
export const STREAM_FADE_RANGE = 2;

// Precompute the relative mass in each fixed step. Never renormalise the
// remainder if the target escapes or the shot is interrupted mid-sweep.
export function streamWeights(duration: number, dt: number): Float64Array {
  const weights = new Float64Array(Math.ceil(duration / dt - 1e-8));
  let sum = 0;
  for (let i = 0; i < weights.length; i++) {
    const span = Math.min(dt, duration - i * dt);
    sum += weights[i] = span * streamPressure(i * dt + .5 * span, duration);
  }
  for (let i = 0; i < weights.length; i++) weights[i] *= duration / sum;
  return weights;
}
