/** Renderer-only switch. Initialise before creating a battle, yard or orbit.
 * The comparison flag never modifies the saved hardware preference. */
const override = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('eclipse');
let active = override === '1';
export function configureEclipse(ultra: boolean): void {
  active = override === '1' || (override !== '0' && ultra);
}
export function eclipseEnabled(): boolean {
  return active;
}

/** Super-sampling is optional. Never force it onto an imported setup or
 * shrink a native buffer in the name of extra detail. Bound additional
 * memory to roughly a 6K 16:9 target on high-DPI and ultrawide monitors. */
export function battleDensity(native: number, requested: number | undefined,
  width: number, height: number, maxTexture: number): number {
  const factor = requested === 1.25 || requested === 1.5 ? requested : 1;
  const maxDimension = maxTexture / Math.max(1, width, height);
  const budget = Math.sqrt(18_662_400 / Math.max(1, width * height));
  return Math.min(maxDimension, Math.max(native, Math.min(native * factor, budget)));
}
