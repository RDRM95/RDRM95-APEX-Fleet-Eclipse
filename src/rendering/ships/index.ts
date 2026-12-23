import { EMPIRE_BUILDERS } from './empire';
import { SUPER_EARTH_BUILDERS } from './superEarth';
import { EXPLORER_BUILDERS } from './alliedExplorers';
import * as THREE from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import { buildNormandyHero, buildNormandySR3, buildUtahSR4 } from './normandyLineage';
import { buildNormandySR1 } from './normandySR1';
import { buildAxiomAncient, buildAxiomWarden, buildExileArk, buildExileRaider, buildCompactSiege, buildCompactGunship } from './expansion';
import { buildAllianceAegis, buildAllianceAgincourt, buildAllianceCruiser, buildAllianceDreadnought, buildAllianceOmaha, buildAllianceTitan, buildAllianceValkyrie, buildCerberusCruiser, buildCerberusDreadnought, buildCerberusOmaha } from './humanLine';
import { buildAllianceCarrier, buildAllianceFighter, buildAllianceFrigate } from './alliance';
import { buildAsariCruiser, buildAsariDreadnought, buildAsariFighter, buildAsariFrigate, buildDestinyAscension } from './asari';
import { buildCerberusFighter, buildCerberusFrigate, buildCerberusPhantom } from './cerberus';
import { buildGethCruiser, buildGethDreadnought, buildGethFighter, buildGethFrigate } from './geth';
import { buildQuarianCruiser, buildQuarianFighter, buildQuarianFrigate, buildQuarianHeavy, buildQuarianLiveship } from './quarian';
import { buildKlendagon } from './klendagon';
import { buildSovereign, buildHarbinger, buildReaperAscendant, buildReaperCapital, buildReaperDestroyer } from './reaper';
import { buildReaperOculus } from './oculus';
import { buildCollectorCruiser, buildReaperProcessor, buildReaperTransport } from './reaperAuxiliary';
import { buildSalarianCruiser, buildSalarianDreadnought, buildSalarianFighter, buildStgFrigate } from './salarian';
import { buildTurianCruiser, buildTurianDreadnought, buildTurianFighter, buildTurianFrigate, buildTurianImperator, buildTurianPraetor } from './turian';
import type { BuiltShip } from './types';
import { plateHull } from '../plating';
import { healNormals } from '../geometry';
import { buildChaosDesolator, buildChaosMurder, buildImperiumLunar, buildImperiumRetribution } from './crossover';
import { buildCovenantCas, buildCovenantCcs, buildUnscInfinity, buildUnscMarathon } from './halo';
import { ALLIANCE_EXPANSION_BUILDERS } from './allianceExpansion';
import { CERBERUS_EXPANSION_BUILDERS } from './cerberusExpansion';
import { UNSC_EXPANSION_BUILDERS } from './haloUnsc';
import { buildCrucible } from './crucible';
import { COVENANT_EXPANSION_BUILDERS } from './haloCovenant';
import { buildPastCycleCruiser, buildPastCycleDreadnought, buildPlayerCivCruiser, buildPlayerCivDreadnought, buildProtheanCruiser, buildProtheanDreadnought, buildSkynetHarvester, buildSkynetHunter } from './auHumanity';

export type { BuiltShip } from './types';

const BUILDERS: Record<string, () => BuiltShip> = {
  alliance_normandy_sr1: buildNormandySR1,
  normandy_sr2: buildNormandyHero,
  normandy_sr3: buildNormandySR3,
  utah_sr4: buildUtahSR4,
  axiom_ancient: buildAxiomAncient,
  axiom_warden: buildAxiomWarden,
  exile_ark: buildExileArk,
  exile_raider: buildExileRaider,
  compact_siege: buildCompactSiege,
  compact_gunship: buildCompactGunship,
  alliance_dreadnought: buildAllianceDreadnought,
  alliance_omaha: buildAllianceOmaha,
  alliance_valkyrie: buildAllianceValkyrie,
  alliance_aegis_command: buildAllianceAegis,
  alliance_titan: buildAllianceTitan,
  alliance_agincourt: buildAllianceAgincourt,
  alliance_carrier: buildAllianceCarrier,
  alliance_cruiser: buildAllianceCruiser,
  alliance_frigate: () => buildAllianceFrigate(false),
  alliance_frigate_thanix: () => buildAllianceFrigate(true),
  alliance_fighter: buildAllianceFighter,
  turian_dreadnought: buildTurianDreadnought,
  turian_imperator: buildTurianImperator,
  turian_praetor: buildTurianPraetor,
  turian_cruiser: buildTurianCruiser,
  turian_frigate: buildTurianFrigate,
  turian_fighter: buildTurianFighter,
  asari_dreadnought: buildAsariDreadnought,
  asari_cruiser: buildAsariCruiser,
  asari_frigate: buildAsariFrigate,
  asari_fighter: buildAsariFighter,
  destiny_ascension: buildDestinyAscension,
  salarian_dreadnought: buildSalarianDreadnought,
  salarian_cruiser: buildSalarianCruiser,
  salarian_frigate: buildStgFrigate,
  salarian_fighter: buildSalarianFighter,
  cerberus_klendagon: buildKlendagon,
  cerberus_omaha: buildCerberusOmaha,
  cerberus_dreadnought: buildCerberusDreadnought,
  cerberus_cruiser: buildCerberusCruiser,
  cerberus_frigate: buildCerberusFrigate,
  cerberus_phantom: buildCerberusPhantom,
  cerberus_fighter: buildCerberusFighter,
  geth_dreadnought: buildGethDreadnought,
  geth_cruiser: buildGethCruiser,
  geth_frigate: buildGethFrigate,
  geth_fighter: buildGethFighter,
  quarian_liveship: buildQuarianLiveship,
  quarian_heavy: buildQuarianHeavy,
  quarian_cruiser: buildQuarianCruiser,
  quarian_frigate: buildQuarianFrigate,
  quarian_fighter: buildQuarianFighter,
  reaper_oculus: buildReaperOculus,
  reaper_capital: buildReaperCapital,
  reaper_ascendant: buildReaperAscendant,
  reaper_destroyer: buildReaperDestroyer,
  collector_cruiser: buildCollectorCruiser,
  reaper_transport: buildReaperTransport,
  reaper_processor: buildReaperProcessor,
  sovereign: buildSovereign,
  crucible: buildCrucible,
  harbinger: buildHarbinger,
  unsc_marathon: buildUnscMarathon,
  unsc_infinity: buildUnscInfinity,
  covenant_ccs: buildCovenantCcs,
  covenant_cas: buildCovenantCas,
  imperium_lunar: buildImperiumLunar,
  imperium_retribution: buildImperiumRetribution,
  chaos_murder: buildChaosMurder,
  chaos_desolator: buildChaosDesolator,
  prothean_cruiser: buildProtheanCruiser,
  prothean_dreadnought: buildProtheanDreadnought,
  past_cycle_cruiser: buildPastCycleCruiser,
  past_cycle_dreadnought: buildPastCycleDreadnought,
  player_civ_cruiser: buildPlayerCivCruiser,
  player_civ_dreadnought: buildPlayerCivDreadnought,
  skynet_hunter: buildSkynetHunter,
  skynet_harvester: buildSkynetHarvester,
  ...ALLIANCE_EXPANSION_BUILDERS,
  ...CERBERUS_EXPANSION_BUILDERS,
  ...UNSC_EXPANSION_BUILDERS,
  ...COVENANT_EXPANSION_BUILDERS,
  ...EMPIRE_BUILDERS,
  ...SUPER_EARTH_BUILDERS,
  ...EXPLORER_BUILDERS,
};

/** A model is drawn at its stated length to within this share of it. */
export const LENGTH_TOLERANCE = 0.005;

/**
 * Hold a model to the length it states. A builder lays a hull out in proportions of a length L and says the ship
 * is L long, but a bow, a drive block or a fin can run past the ends: twelve hulls were drawn 3 to 7 % longer than
 * their catalogue length, and the Destiny Ascension (a fan broader than most hulls are long) 14 % shorter. Every
 * part is scaled about the model's origin by the same factor, so proportions, markers and materials are as built.
 */
export function fitToLength(built: BuiltShip): BuiltShip {
  built.group.updateMatrixWorld(true);
  const drawn = new THREE.Box3().setFromObject(built.group).getSize(new THREE.Vector3()).z;
  if (!(drawn > 0) || Math.abs(drawn - built.lengthUnits) <= built.lengthUnits * LENGTH_TOLERANCE) return built;
  const k = built.lengthUnits / drawn;
  const scaled = new Set<THREE.BufferGeometry>();
  built.group.traverse((o) => {
    if (o !== built.group) o.position.multiplyScalar(k);
    const mesh = o as THREE.Mesh;
    if (mesh.isMesh && mesh.geometry && !scaled.has(mesh.geometry)) {
      // A builder may hand out a geometry it keeps for another class: scale a copy.
      mesh.geometry = mesh.geometry.clone().scale(k, k, k);
      scaled.add(mesh.geometry);
    }
  });
  for (const node of built.engineNodes) node.multiplyScalar(k);
  built.muzzle?.multiplyScalar(k);
  built.group.updateMatrixWorld(true);
  return built;
}

/** Cache of template groups per class; instances are cloned (sharing geometry). */
const templates = new Map<string, BuiltShip>();

export function getShipTemplate(classId: string): BuiltShip {
  let t = templates.get(classId);
  if (!t) {
    const builder = BUILDERS[classId];
    if (!builder) throw new Error(`No ship model builder for ${classId}`);
    // A piloted fighter's exhaust discs stand a metre proud of a thirty-metre craft, and its own tests hold it to that.
    const cls = SHIP_CLASSES[classId];
    t = cls?.role === 'fighter' && cls.faction !== 'reaper' ? builder() : fitToLength(builder());
    // Armour is laid in plates (plating.ts). A Reaper's carapace is not plating, nor is a Covenant hull's smooth
    // shell: they keep their own surfaces.
    if (cls?.faction !== 'reaper' && cls?.faction !== 'covenant' && cls?.faction !== 'sangheili') plateHull(t.group);
    // No vertex is left without a normal (see healNormals): instances, wrecks and damaged copies share these geometries.
    t.group.traverse((o) => { const mesh = o as THREE.Mesh; if (mesh.isMesh && mesh.geometry) healNormals(mesh.geometry); });
    templates.set(classId, t);
  }
  return t;
}

export function instantiateShip(classId: string): BuiltShip {
  const t = getShipTemplate(classId);
  const group = t.group.clone(true);
  group.traverse((o) => {
    if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).matrixAutoUpdate = true;
  });
  return { ...t, group, engineNodes: t.engineNodes.map((v) => v.clone()), muzzle: t.muzzle?.clone() };
}

export const hasModel = (classId: string): boolean => classId in BUILDERS;
export const MODELLED_CLASS_IDS = Object.keys(BUILDERS);
