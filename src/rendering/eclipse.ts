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
