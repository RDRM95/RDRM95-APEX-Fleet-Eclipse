import type { FleetSetup } from './fleetSize';

/** A sandbox engagement over Earth. Every visible emplacement has a real
 * simulation slot, hull and crew. The reserve arrives through normal FTL. */
export function orbitalDefence(seed: number): FleetSetup {
  return {
    seed, rulesId:'prime_apex', rosterMode:'mass_effect', environment:'earth_orbit', location:'earth_orbit',
    theatreLayout:'multi_axis', orbitalGrid:true, startingDistanceKm:150, maxDuration:420,
    sideA:{faction:'alliance', name:'Sol orbital guard', formation:'defensive_screen', counts:{
      alliance_orbital_station:4, alliance_defence_platform:32, alliance_torpedo_platform:22,
      alliance_dreadnought:6, alliance_carrier:2, alliance_cruiser:15, alliance_frigate:27, alliance_fighter:48,
    }},
    extraA:[{faction:'turian', name:'Hierarchy relief wing', formation:'echelon', arrivalTime:24,
      counts:{turian_dreadnought:3, turian_cruiser:10, turian_frigate:16}}],
    sideB:{faction:'reaper', name:'Reaper invasion front', formation:'strike_wedge',
      counts:{reaper_capital:16, reaper_destroyer:70}},
  };
}

/** The same guard over the Moon, with four Teraton guns in the ground beneath
 * it. The enemy opens beyond the platforms' reach and inside the guns'. */
export function lunarDefence(seed: number): FleetSetup {
  return {
    seed, rulesId:'prime_apex', rosterMode:'mass_effect', environment:'deep_space', location:'luna_orbit', lunaLayout:'corridor', lunarNuclear:false,
    theatreLayout:'multi_axis', orbitalGrid:true, startingDistanceKm:200, maxDuration:480,
    sideA:{faction:'alliance', name:'Luna garrison', formation:'defensive_screen', counts:{
      alliance_teraton_gun:4, alliance_orbital_station:3, alliance_defence_platform:26, alliance_torpedo_platform:18,
      alliance_dreadnought:5, alliance_carrier:2, alliance_cruiser:14, alliance_frigate:24, alliance_fighter:36,
    }},
    extraA:[{faction:'alliance', name:'Fifth Fleet relief', formation:'echelon', arrivalTime:45,
      counts:{alliance_dreadnought:3, alliance_cruiser:10, alliance_frigate:14}}],
    sideB:{faction:'reaper', name:'Reaper invasion front', formation:'strike_wedge',
      counts:{harbinger:1, reaper_capital:20, reaper_destroyer:64}},
  };
}
