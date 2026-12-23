/** The bow frames leave the central glass clear. Paths use independent
 * horizontal and vertical scales so the opening also works on ultrawide
 * displays. Geometry is static between changes of fighter. */
const rails: Record<string,string> = {
  alliance: 'M188 -24 L132 32 L82 187 L73 312 L37 412 L85 524',
  cerberus: 'M228 -27 L134 26 L80 124 L80 306 L31 390 L62 516',
  turian: 'M112 -22 L134 38 L54 221 L87 349 L24 442 L68 521',
  salarian: 'M205 -26 Q67 60 64 226 L80 325 Q88 400 24 470 L46 517',
  asari: 'M244 -24 C74 24 44 189 71 269 S78 424 7 456 L40 518',
  geth: 'M158 -24 L158 12 L65 133 L45 255 L95 367 L33 458 L33 513',
  quarian: 'M234 -25 Q121 28 83 130 Q33 267 50 351 L83 399 L28 528',
  covenant: 'M262 -24 C132 26 45 94 55 212 S113 370 22 439 Q10 467 78 524',
  unsc: 'M114 -24 L114 52 L55 217 L55 350 L28 422 L81 520',
};

export function canopyFrame(faction: string, interceptor: boolean): string {
  // Only predefined paths are inserted. No ship names or external markup.
  const rail = interceptor ? 'M165 -24 L93 88 L51 307 L84 383 L22 510' : rails[faction] ?? rails.alliance;
  const curved = faction === 'asari' || faction === 'salarian';
  const seraph = faction === 'covenant';
  const brow = seraph ? 'M-30 404 C146 476 260 422 374 461 Q426 480 500 462' : curved ? 'M-25 408 Q97 475 336 458 L500 488' :
    'M-21 389 L98 423 L248 434 L305 455 L424 456 L500 470';
  const seals = seraph ? '13 2 5 2 41 5' : faction === 'quarian' ? '3 3' : faction === 'geth' ? '21 4 3 4' : curved ? '111 4' : '64 3 24 3';
  const railSkin = seraph ? '#987cba' : faction === 'cerberus' ? '#a09988' : curved ? '#516482' : '#46596a';
  const half = `
    <g fill="none" stroke-linejoin="bevel">
      <path d="${rail}" stroke="#01050b" stroke-width="27"/>
      <path d="${rail}" stroke="${railSkin}" stroke-width="24"/>
      <path d="${rail}" stroke="#101d2b" stroke-width="22" stroke-dasharray="${seals}"/>
      <path d="${rail}" stroke="#020810" stroke-width="11"/>
      <path d="${rail}" stroke="#263c50" stroke-width="7"/>
      <path d="${rail}" stroke="#09111c" stroke-width="5"/>
      <path d="${rail}" stroke="currentColor" stroke-width="1.6" stroke-dasharray="20 3 4 3 2 84"/>
      <path d="${rail}" transform="translate(16 0)" stroke="currentColor" opacity=".55" stroke-width=".8"/>
      <path d="${brow} V540 H-25 Z" fill="#050b13"/>
      <path d="${brow}" stroke="#050912" stroke-width="21"/>
      <path d="${brow}" stroke="${railSkin}" stroke-width="16"/>
      <path d="${brow}" stroke="#1b2a3c" stroke-width="13" stroke-dasharray="74 3"/>
      <path d="${brow}" stroke="#050e19" stroke-width="6"/>
      <path d="${brow}" stroke="currentColor" stroke-width="1.3" stroke-dasharray="58 3 6 3 5 21"/>
      <path d="M0 452 L230 472 L262 499 L435 499" stroke="#203140" stroke-width="8"/>
      <path d="M17 476 L207 488" stroke="#3d5265" stroke-width="7" stroke-dasharray="3 5"/>
      <path d="M274 480 H326" stroke="currentColor" opacity=".65" stroke-width="3" stroke-dasharray="6 2"/>
      <path d="M0 18 L81 17 L122 -3" stroke="#0a1623" stroke-width="28"/>
      <path d="M0 31 L84 30 L139 0" stroke="#546477" stroke-width="2"/>
      <path d="M4 19 L76 18" stroke="currentColor" opacity=".72" stroke-width="2" stroke-dasharray="9 3"/>
    </g>`;
  return `<svg aria-hidden="true" width="100%" height="100%" viewBox="0 0 1000 500" preserveAspectRatio="none">
    ${half}<g transform="translate(1000 0) scale(-1 1)">${half}</g></svg>`;
}
