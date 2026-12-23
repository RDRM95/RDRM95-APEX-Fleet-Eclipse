/** A crew identity and a hull class are different selectors, including when
 * the identity is typed directly into a shot or loaded from a film file. */
export const NORMANDY = 'normandy';
export const SR2 = 'normandy_sr2';

export function normandySelector(value: string): string | undefined {
  const raw = value.trim().toLowerCase();
  if (raw === SR2 || raw === 'alliance_normandy_sr1' || raw === 'normandy_sr3') return raw;
  const name = raw.replace(/[\s_–—-]+/g, ' ');
  if (/^(?:shepard|joker|(?:ssv )?normandy(?: sr ?2)?)$/.test(name)) return NORMANDY;
  if (/^sr ?2$/.test(name)) return SR2;
  if (/^(?:(?:ssv )?normandy )?sr ?1$/.test(name)) return 'alliance_normandy_sr1';
  if (/^(?:(?:ssv )?normandy )?sr ?3$/.test(name)) return 'normandy_sr3';
}
