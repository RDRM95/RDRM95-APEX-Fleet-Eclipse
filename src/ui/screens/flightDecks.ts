import { SHIP_CLASSES } from '@/data/ships';
import { countsForFaction, type CustomBattleInput, type CustomFleetInput } from '@/scenarios';
import { OCULUS_PER_SHIP, type OculusSetting } from '@/scenarios/oculus';
import { OCULUS_FLEET_LIMIT, OCULUS_SHIP_LIMIT } from '@/simulation/battle';

/** First sortie capacity across starting and scheduled fleets. This count
 * excludes already deployed fighters and does not predict combat losses.
 * Work per class, never per hull, while the user edits a fleet. */
export function flightDecks(setup: CustomBattleInput, setting: OculusSetting, hardcore: boolean) {
  let embarked = 0, oculus = 0;
  const add = (f: Pick<CustomFleetInput,'counts'|'faction'|'oculus'>) => {
    const perShip = f.faction==='reaper' ? f.oculus ?? OCULUS_PER_SHIP[setting] : undefined;
    let drones = 0;
    for (const [id,count] of Object.entries(countsForFaction(f.counts, f.faction))) {
      const bay = SHIP_CLASSES[id]?.fighterComplement;
      if (!bay) continue;
      if (bay.classId!=='reaper_oculus') embarked += bay.count * count;
      else if (perShip!==undefined) drones += Math.max(0,Math.min(OCULUS_SHIP_LIMIT,Math.floor(perShip))) * count;
      else if (hardcore) drones += bay.count * count;
    }
    oculus += Math.min(perShip===undefined ? 24 : OCULUS_FLEET_LIMIT, drones);
  };
  for (const f of [setup.sideA, setup.sideB, ...setup.extraA??[], ...setup.extraB??[]]) add(f);
  if ((setup.reinforcementTime??0)>0) add({counts:setup.reinforcementCounts??{},faction:setup.reinforcementFaction??setup.sideB.faction});
  return {embarked, oculus, total:embarked+oculus};
}
