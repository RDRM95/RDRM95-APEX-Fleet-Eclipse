import { Color } from 'three';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';
import { Contours, Inlay, type Face, type Patch } from './contours';
import { wingTrim } from './wings';
import { fitCoalition } from './coalition';

/** Colour is a yard choice. The families use different parts, too. Curved
 * shells carry inlaid vanes, heavy industrial hulls carry external shutter
 * banks, the flotilla has radiators and amber work lights, synthetic hulls
 * carry circuit traces instead of habitation decks. */
type Style = 'naval' | 'angular' | 'industrial' | 'organic' | 'machine' | 'bronze' | 'vault' | 'relic';
interface Yard {
  style: Style;
  frame: number;
  plate: number;
  trim: number;
  lamp: number;
}
function yard(style: Style, frame: number, plate: number, trim: number, lamp: number): Yard {
  return { style, frame, plate, trim, lamp };
}
const yards: Record<string, Yard> = {
  alliance: yard('naval', 0x34465d, 0x99aaba, 0x1958a7, 0x7bd4ff),
  cerberus: yard('naval', 0x282829, 0x9b9b99, 0xe8821f, 0xffb469),
  turian: yard('angular', 0x293547, 0x7f90a0, 0xba3928, 0xb9eeff),
  salarian: yard('angular', 0x213935, 0x94b398, 0x358353, 0xadffa9),
  asari: yard('organic', 0x342651, 0xaf9ac9, 0x7949da, 0xd9b8ff),
  destiny: yard('organic', 0x392b59, 0xc8b9e5, 0x7842cc, 0xe4baff),
  geth: yard('machine', 0x1b2534, 0x8d9eab, 0x495b72, 0xb2e7ff),
  quarian: yard('bronze', 0x3a3029, 0xbca06e, 0x8d5323, 0xffde9d),
  unsc: yard('industrial', 0x273237, 0x79868a, 0xc7d0cc, 0xace1ff),
  crucible: yard('relic', 0x182232, 0x97a7b1, 0x356592, 0x77e6ff),
  covenant: yard('organic', 0x251a40, 0x8d76bc, 0x574098, 0x71f4ef),
  imperium: yard('vault', 0x273733, 0x798775, 0xe0b872, 0xffbe67),
  chaos: yard('vault', 0x331b24, 0x97574c, 0xd78352, 0xff6233),
  prothean: yard('relic', 0x273830, 0x989656, 0xdebd69, 0xbbeb98),
  past: yard('relic', 0x103242, 0x468588, 0x86c2bf, 0x73e4c4),
  player: yard('naval', 0x253747, 0x829aac, 0x396ca3, 0xb2e6ff),
  skynet: yard('machine', 0x1a222b, 0x667885, 0x414854, 0xff4331),
  exile: yard('relic', 0x302345, 0x9287b2, 0xc0b7d5, 0xbeafff),
  empire: yard('angular', 0x303844, 0xaeb7bf, 0x637181, 0x42ffa2),
  se: yard('industrial', 0x25292d, 0x6a7881, 0xf4b230, 0xffdc94),
  sf: yard('naval', 0x253855, 0xb5c9d5, 0x538fbb, 0xb6f5ff),
  sos: yard('organic', 0x162541, 0x487383, 0x9973bd, 0x62ffe9),
  compact: yard('bronze', 0x39251f, 0x9e7354, 0xd59751, 0xffac70),
};

// Each drawing lays out a longitudinal sequence on deck, a second sequence
// on the broadside and a third under the keel. 'span' biases the deck toward
// the wingtips or the central casing, 'line' sets the occupied deck height.
// Stations crowded by authored parts are shifted or skipped by Contours.fit.
// G = glazed gallery, F = cooling fins, S = yard flash, B = bay,
// T = light path, R = stepped plate. All placements are mirrored.
type Drawing = readonly [deck: string, side: string, keel: string, span: number, line: number];
export const drawings: Record<string, Drawing> = {
  empire_meridian: ['FRRFGSTGRT', 'GGBGFGGGFG', 'FBRGBR', 0.54, 0.56],
  empire_palisade: ['BFRRSTS', 'GGTTGGR', 'FFBBT', 0.65, 0.48],
  empire_sabre: ['SGTTR', 'FGRFG', 'RTF', 0.46, 0.61],
  se_bastion: ['FBSRFBSF', 'GBBGBBRG', 'BFFBR', 0.57, 0.57],
  se_vanguard: ['RFSBFT', 'BFGBGF', 'FBBF', 0.62, 0.5],
  se_picket: ['FTSRS', 'TFBGF', 'FBR', 0.41, 0.62],
  sf_odyssia: ['GTTGSSGR', 'GTGGFGGG', 'FTGGT', 0.59, 0.66],
  sf_wayfarer: ['TGSGGT', 'GGTGGT', 'GFTT', 0.48, 0.62],
  sf_kestrel: ['SSTG', 'GGTGG', 'BFT', 0.51, 0.65],
  sos_dawn: ['TTSGTTFTS', 'TGTTGTGG', 'TBTRT', 0.6, 0.56],
  sos_vigil: ['TRSTGT', 'TGGTTG', 'STRT', 0.66, 0.53],
  sos_talon: ['RTST', 'GTGT', 'TTR', 0.47, 0.5],
  alliance_normandy_sr1: ['FSTTRS', 'FGGRGG', 'FRT', 0.44, 0.52],
  alliance_agincourt: ['TFFSRRT', 'GGBRSGT', 'RFFR', 0.55, 0.66],
  alliance_carrier: ['FBTBTBS', 'GBBGBBG', 'FBBT', 0.64, 0.48],
  alliance_frigate: ['FRSSTS', 'GFRGG', 'FRS', 0.63, 0.63],
  alliance_frigate_thanix: ['TFSTSS', 'GFGGGG', 'FRT', 0.72, 0.52],
  alliance_fighter: ['FRSS', 'TRS', 'FS', 0.62, 0.48],
  alliance_interceptor: ['TFSS', 'RFS', 'RT', 0.57, 0.43],
  alliance_frigate_javelin: ['FRSTR', 'TRGGGS', 'FTS', 0.51, 0.55],
  alliance_strike_cruiser: ['FTFRSS', 'BGRGGG', 'FFRT', 0.37, 0.66],
  alliance_escort_carrier: ['FBTRBS', 'GBBGTG', 'BFR', 0.65, 0.54],
  alliance_defence_platform: ['FRSFTS', 'GFTGFT', 'FBRR', 0.59, 0.63],
  alliance_torpedo_platform: ['RFTFRS', 'FTGGT', 'FTR', 0.71, 0.41],
  alliance_teraton_gun: ['FRFRSF', 'GRGGFG', 'BRFB', 0.6, 0.58],
  alliance_orbital_station: ['TGBGBGT', 'GBGGGBG', 'GBTBG', 0.83, 0.5],
  turian_imperator: ['RFRSTFRSS', 'GFTGGGRSGG', 'TFRFS', 0.59, 0.54],
  turian_praetor: ['FBSBTFSR', 'BBGGGBGT', 'RFBB', 0.52, 0.43],
  turian_frigate: ['FRSTS', 'RTGGR', 'RFT', 0.71, 0.65],
  turian_fighter: ['RSFS', 'FRS', 'RT', 0.69, 0.56],
  asari_fighter: ['TSTS', 'RTT', 'TS', 0.58, 0.5],
  destiny_ascension: ['TTGSSGTT', 'GSTGGTSG', 'STTGS', 0.7, 0.52],
  salarian_dreadnought: ['FTGFTSSS', 'GGTGGFG', 'TFST', 0.52, 0.58],
  salarian_cruiser: ['TFRSTS', 'FGTGGT', 'RTS', 0.67, 0.52],
  salarian_frigate: ['TFRSS', 'TGGST', 'FTT', 0.45, 0.52],
  salarian_fighter: ['TFS', 'RTS', 'FT', 0.66, 0.5],
  cerberus_frigate: ['TRSFSS', 'FGGRG', 'FRT', 0.71, 0.53],
  cerberus_phantom: ['TFTSS', 'FTGTR', 'TFS', 0.73, 0.47],
  cerberus_fighter: ['TRSS', 'RTF', 'TF', 0.6, 0.46],
  cerberus_nemesis: ['FRFTS', 'RGTGS', 'FRS', 0.56, 0.59],
  cerberus_atlas: ['FRTSFSR', 'GGBFGTG', 'FBTR', 0.46, 0.45],
  cerberus_klendagon: ['FGBRFTGRFT', 'GGBFGGTRGG', 'BTFRGRT', 0.68, 0.58],
  cerberus_carrier: ['BTBSRT', 'GBBGBG', 'BBFR', 0.7, 0.52],
  cerberus_defence_platform: ['RFFSTR', 'GGFTGS', 'BTFR', 0.44, 0.49],
  cerberus_sentry_battery: ['TFRSS', 'GTFTG', 'FTR', 0.67, 0.51],
  geth_dreadnought: ['TRSTTSTR', 'RTRTTRTT', 'RFTST', 0.65, 0.62],
  geth_cruiser: ['RTRSTTT', 'TRTTRS', 'RTFT', 0.55, 0.5],
  geth_frigate: ['RTSTT', 'TRTRT', 'FRT', 0.67, 0.45],
  geth_fighter: ['TRTT', 'TRS', 'RT', 0.52, 0.53],
  quarian_liveship: ['FBFBFBFB', 'GGGBGGGBGG', 'BFFBFR', 0.78, 0.47],
  quarian_heavy: ['FRGFFRS', 'BGTGGBG', 'RFBR', 0.55, 0.38],
  quarian_cruiser: ['RFGFS', 'GTGFBG', 'FBR', 0.58, 0.52],
  quarian_frigate: ['BFTGR', 'RTGGG', 'FRG', 0.49, 0.4],
  quarian_fighter: ['RFTS', 'FTR', 'RF', 0.51, 0.55],
  unsc_marathon: ['RFFRTFS', 'BGRGBGG', 'FFSR', 0.59, 0.5],
  unsc_infinity: ['RFFBFTSRS', 'GBBGGBBGG', 'BRBFT', 0.61, 0.47],
  unsc_charon: ['FFRSTS', 'GBRGGT', 'BFR', 0.54, 0.59],
  unsc_paris: ['TFFSRS', 'RBGTGG', 'RFB', 0.62, 0.52],
  unsc_halberd: ['RFTRFS', 'FGSGTG', 'TRF', 0.5, 0.58],
  unsc_halcyon: ['RFSRGBS', 'GBGGRGS', 'TFRB', 0.46, 0.48],
  unsc_epoch: ['FTBBSBRS', 'GBBGBBGG', 'RFBT', 0.68, 0.42],
  unsc_moncton: ['FGTFRS', 'GRFGBG', 'TRFS', 0.54, 0.72],
  unsc_longsword: ['RFRSS', 'TFR', 'FRS', 0.64, 0.5],
  unsc_stalwart: ['FSTFSS', 'FGGGBG', 'BFR', 0.71, 0.49],
  unsc_autumn: ['FRFFRSS', 'GBGGFGT', 'RFBS', 0.53, 0.48],
  unsc_vindication: ['FRSTFRSS', 'TGRGGBGG', 'RFTF', 0.43, 0.52],
  unsc_orion: ['FBRSTBFS', 'GBBGBGGB', 'BFRBS', 0.67, 0.44],
  unsc_sahara: ['TRGFTS', 'FRGTG', 'BFR', 0.64, 0.55],
  // Pressure-shell tracery runs along the long axis on the Covenant ships.
  // Reserve the bays and emitter apertures for the modelled cut-outs.
  covenant_seraph: ['TST', 'GTG', 'TST', 0.42, 0.42],
  covenant_crs: ['TTGST', 'TGGTG', 'TST', 0.52, 0.53],
  covenant_sdv: ['TSTGTS', 'GTGTGT', 'STSST', 0.60, 0.46],
  covenant_cpv: ['TGTSTTS', 'TGGTGGT', 'GTSTG', 0.44, 0.56],
  covenant_rcs: ['STTGSTTS', 'GGTGTGGT', 'TTGST', 0.62, 0.51],
  covenant_ors: ['TSSTGSTTS', 'GTGGTGGTT', 'TGTSST', 0.49, 0.55],
  covenant_ruma: ['TTGSTGTT', 'GTBGTBGT', 'TSTGTS', 0.56, 0.43],
  covenant_cso: ['STTGSTTGSTS', 'GTGGTBGTGGT', 'TGSTGST', 0.68, 0.51],
  crucible: ['TRSTRTSG', 'TSRTGSTG', 'STRSTG', 0.48, 0.51],
  covenant_ccs: ['TSSTTGS', 'TGGTGT', 'STGT', 0.54, 0.54],
  covenant_cas: ['STTGSTTS', 'GTGGTGGT', 'TGSST', 0.67, 0.53],
  imperium_lunar: ['RTSTRFRG', 'GGBGGTGG', 'BFRG', 0.53, 0.64],
  imperium_retribution: ['RFSRGGTSS', 'GTGGBGGGTG', 'FBTFR', 0.67, 0.56],
  chaos_murder: ['TFTRFRS', 'RGGTBTG', 'RFTT', 0.59, 0.49],
  chaos_desolator: ['TTFSRRTSS', 'GTRGGTBTG', 'RBTFR', 0.66, 0.61],
  prothean_cruiser: ['RTSSRTS', 'TRGTTG', 'TRTS', 0.64, 0.49],
  prothean_dreadnought: ['TRSSRTFT', 'TGRTGTGG', 'TFSRT', 0.54, 0.61],
  past_cycle_cruiser: ['TTFRTS', 'TTGGST', 'RFT', 0.69, 0.46],
  past_cycle_dreadnought: ['RTTGRSTS', 'GGTSGTGT', 'RTRFT', 0.71, 0.55],
  player_civ_cruiser: ['FSTFRSS', 'TGGGBG', 'FBRT', 0.58, 0.49],
  player_civ_dreadnought: ['FRFSGFSS', 'GBGGTGG', 'BRFT', 0.48, 0.62],
  skynet_hunter: ['TFRST', 'TTRRT', 'RFT', 0.65, 0.55],
  skynet_harvester: ['RFTTRSFT', 'TTRBTBRT', 'BRFR', 0.63, 0.47],
  exile_ark: ['TFRSSGRT', 'GTTGRGGT', 'FRTGR', 0.57, 0.48],
  exile_raider: ['RTRTS', 'TRGFTG', 'RFT', 0.59, 0.61],
  compact_siege: ['FFBRFSR', 'GFBGFGG', 'RFBF', 0.54, 0.57],
  compact_gunship: ['FRFST', 'TGFSG', 'FRS', 0.59, 0.51],
};

function detail(d: Inlay, p: Patch, palette: Yard, code: string, index: number, length: number) {
  const { frame, plate, trim, lamp, style } = palette;
  const ink = 0x09121e;
  const edge = new Color(plate).lerp(new Color(0xf6fbff), 0.37).getHex();
  const line = (
    c: number,
    h: number,
    a: number,
    b: number,
    y: number,
    v: number,
    skew = 0,
    lit = false,
    taper = 0,
    bevel = false,
  ) => d.band(p, c, h, a, b, y, v, lit, skew, taper, bevel);
  const corner = style === 'angular' ? 0.115 : style === 'naval' ? 0.063 : 0;
  const pad = (c: number, taper = 0) => line(c, 0.22, 0.07, 0.93, 0.04, 0.96, corner, false, taper, true);
  if (style === 'organic' || style === 'machine' || style === 'relic') {
    // Slender nacre ridges, forked signal traces or gold-edged stone tablets.
    const organic = style === 'organic',
      machine = style === 'machine';
    const taper = organic ? 0.91 : machine ? 0.55 : 0.34;
    pad(index % 2 === 0 ? frame : trim, taper);
    line(code === 'S' ? trim : ink, 0.34, 0.13, 0.87, 0.2, 0.8, 0, false, taper);
    line(plate, 0.42, 0.18, 0.82, 0.31, 0.69, 0, false, taper);
    line(frame, 0.49, 0.22, 0.78, 0.4, 0.6, 0, false, taper);
    const n = code === 'G' ? 9 : machine ? 3 : 1;
    if (code !== 'S')
      for (let j = 0; j < n; j++) {
        const a = 0.25 + (0.5 * j) / n;
        line(j === 1 ? edge : lamp, 0.55, a, a + 0.4 / n, 0.445, 0.555, 0, true, organic ? 0.74 : 0);
      }
    if (machine || style === 'relic') {
      for (const y of [0.09, 0.83]) {
        line(machine ? plate : trim, 0.3, 0.27, 0.72, y, y + 0.08, 0.05);
        if (machine) line(lamp, 0.44, 0.41, 0.48, y, y + 0.08, 0.04, true);
      }
    }
    return;
  }
  if (code === 'S') {
    // Broken identification flash, with a keyed leading edge.
    line(trim, 0.19, 0.085, 0.915, 0.04, 0.78, 0.14, false, 0.09, true);
    line(p.dark ? plate : frame, 0.18, 0.15, 0.79, 0.85, 0.97, 0.11);
    for (let j = 0; j < 3; j++) line(edge, 0.3, 0.55 + j * 0.074, 0.585 + j * 0.074, 0.17, 0.65, 0.093);
  } else if (code === 'G') {
    pad(frame);
    line(ink, 0.31, 0.12, 0.88, 0.17, 0.83, corner);
    line(trim, 0.42, 0.18, 0.82, 0.76, 0.8, corner);
    const n = Math.max(4, Math.min(22, Math.round(p.length * Math.min(0.6, 0.12 + length * 0.037))));
    for (let j = 0; j < n; j++) {
      const x = 0.16 + (j * 0.68) / n;
      const hot = (j + 3 * index) % 11 === 6;
      if (style === 'vault') line(trim, 0.42, x - 0.08 / n, x, 0.2, 0.8);
      if ((j + index) % 9 === 4) continue;
      const top = style === 'vault' ? 0.28 : 0.38;
      line(hot ? 0xffbd6f : lamp, 0.47, x, x + 0.36 / n, top, 0.59, 0.008, true);
      if (p.width >= 6 && length > 10) line(lamp, 0.47, x, x + 0.23 / n, 0.65, 0.71, 0, true);
    }
  } else if (code === 'F') {
    pad(frame);
    line(ink, 0.29, 0.15, 0.85, 0.13, 0.87, corner);
    const n = Math.min(14, Math.max(4, Math.round(p.length * 0.34)));
    for (let j = 0; j < n; j++) {
      const x = 0.19 + (j * 0.62) / n;
      line(plate, 0.41, x, x + 0.34 / n, 0.19, 0.81, corner * 0.6);
      line(edge, 0.5, x, x + 0.08 / n, 0.22, 0.78, corner * 0.6);
    }
    line(style === 'bronze' ? lamp : trim, 0.48, 0.19, 0.76, 0.82, 0.91, 0, style === 'bronze');
  } else if (code === 'B') {
    pad(plate);
    line(ink, 0.32, 0.13, 0.87, 0.13, 0.87);
    for (let j = 0; j < 6; j++)
      line(j === 3 ? trim : frame, 0.41, 0.19 + j * 0.105, 0.28 + j * 0.105, 0.23, 0.77);
    for (const y of [0.17, 0.77]) {
      line(lamp, 0.46, 0.21, 0.79, y, y + 0.06, 0, true);
      for (const x of [0.14, 0.83]) line(0xffaf45, 0.46, x, x + 0.03, y, y + 0.06, 0, true);
    }
  } else {
    pad(p.dark ? frame : plate);
    line(ink, 0.33, 0.15, 0.85, 0.17, 0.44, corner);
    line(code === 'T' ? lamp : trim, 0.43, 0.21, 0.77, 0.25, 0.33, corner, code === 'T');
    for (let j = 0; j < 4; j++) {
      const x = 0.17 + 0.164 * j;
      line(j === 0 ? trim : frame, 0.37, x, x + 0.12, 0.53, 0.79, corner * 0.7);
      line(edge, 0.45, x, x + 0.019, 0.54, 0.78, corner * 0.7);
    }
  }
}

export function serviceRuns(id: string, ship: BuiltShip, k: RefitKit, fighter: boolean) {
  const yard = yards[id.split('_')[0]];
  const drawing = drawings[id];
  if (!yard || !drawing) throw new Error('Missing ship finish for ' + id);
  const contours = new Contours(ship);
  const [deck, side, keel, span, line] = drawing;
  const wing = wingTrim(id, yard.trim, yard.frame, yard.plate, yard.lamp);
  const runs: [Face, string, number][] = [['side', side, line]];
  if (!wing) runs.push(['top', deck, span], ['bottom', keel, span * 0.75]);
  if (!fighter) {
    // Reserve the principal gallery first. Auxiliary deck runners carry
    // metallic ribs along the inboard seam or the flanks of a broad wing.
    runs.push(['top', yard.style === 'organic' ? 'STTS' : 'RFRTR', 0.16]);
    runs.push(['side', yard.style === 'machine' ? 'TTTR' : 'FGTG', 1 - line]);
    if (ship.lengthUnits > 6) runs.push(['bottom', 'RTRF', 0.8]);
  }
  const size = fighter ? 1.45 : ship.lengthUnits <= 4 ? 1.13 : ship.lengthUnits > 19 ? 0.84 : 1;
  if (wing) wing.write(k);
  let { triangles, pairs } = fitCoalition(id, contours, k) ?? { triangles: wing?.triangles ?? 0, pairs: wing ? 2 : 0 };
  // Interleave surfaces so even highly curved shells have a finished keel.
  for (let j = 0; j < Math.max(deck.length, side.length, keel.length); j++) {
    for (const [face, pattern, lane] of runs) {
      if (j >= pattern.length) continue;
      const code = pattern[j];
      const station = wing
        ? 0.17 + (0.38 * (j + 0.5)) / pattern.length
        : 0.09 + (0.82 * (j + 0.5)) / pattern.length;
      const breadth = (code === 'S' ? 12 : code === 'G' ? 5 : code === 'B' ? 11 : 8) * size;
      const width = face === 'side' ? breadth * 0.82 : breadth;
      const length = wing
        ? 23
        : Math.min(65, 310 / pattern.length) * (code === 'G' ? 1.23 : code === 'T' ? 1.12 : 0.86);
      const offset = face === 'top' && j % 2 === 0 ? -0.22 : 0;
      const sites = contours.fit(face, station, lane + offset, length, width, fighter);
      if (!sites.length) continue;
      const bank = new Inlay();
      for (const patch of sites) detail(bank, patch, yard, code, j, ship.lengthUnits);
      if (triangles + bank.triangles > 13800) continue;
      bank.write(k);
      triangles += bank.triangles;
      pairs++;
    }
  }
  return { pairs, triangles };
}
