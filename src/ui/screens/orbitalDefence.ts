import type { FleetSetup } from './fleetSize';

/** A sandbox engagement over Earth. Every visible emplacement has a real
 * simulation slot, hull and crew. The reserve arrives through normal FTL. */
export function orbitalDefence(seed: number): FleetSetup {
  return {
    seed, rulesId:'prime_apex', rosterMode:'mass_effect', environment:'earth_orbit', location:'earth_orbit',
    theatreLayout:'three_dimensional', orbitalGrid:true, startingDistanceKm:76, maxDuration:420,
    sideA:{faction:'alliance', name:'Sol orbital guard', formation:'defensive_screen', counts:{
      alliance_orbital_station:4, alliance_defence_platform:32, alliance_torpedo_platform:22,
      alliance_dreadnought:6, alliance_carrier:2, alliance_cruiser:15, alliance_frigate:27, alliance_fighter:48,
    }},
    extraA:[{faction:'turian', name:'Hierarchy relief wing', formation:'echelon', arrivalTime:24,
      counts:{turian_dreadnought:3, turian_cruiser:10, turian_frigate:16}}],
    sideB:{faction:'reaper', name:'Reaper invasion front', formation:'strike_wedge',
      counts:{reaper_capital:10, reaper_destroyer:44}},
  };
}
