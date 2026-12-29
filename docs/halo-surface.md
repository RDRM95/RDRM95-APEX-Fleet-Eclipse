# Halo Relief

**Vancouver · Burrard Inlet · Build 11**

![A Longsword crosses the waterfront with the relief force. Battle Cam, Flyby.](halo/longsword.jpg)

A walking capital is already inside the city. Four Longswords arrive from the west with a Paris frigate. Across the inlet, four Seraphs fly with an SDV corvette. Both groups fight alongside the Alliance in this optional Prime APEX alternate history.

## Play Joint Relief

1. Open **Sol defence → Vancouver → Ground builder → Halo**. Choose **Load joint relief**, then **Launch battle**. The preset uses your current seed. For the seed 42 version, import [Joint Relief](Joint-Relief.ground.json) through **Layouts**.
2. In **Squad orders**, select a UNSC team, choose **Same group** and click a street on the same bank. Resume to see the five teams move into separate cover positions.
3. Watch a **Kestrel** or **Veil** from the defence panel. Press **Y** and cycle **Flyby** to go from street level to the passing wings and escorts.
4. Use **Edit layout** to try another combination. Select either faction in **Halo** to place units or paint a formation, then adjust its ship counts. **Forces** still controls the Alliance and the Reapers.

![The starting deployment. Gold chevrons mark the five UNSC teams. Lime scouts and violet skimmers occupy opposite banks.](halo/builder.jpg)

The preset adds 11 Halo ground units to a 26-unit garrison. The whole deployment costs **1,855 ground points**. The 19 friendly aircraft and ships include 10 Halo units. Ground points are optional and exclude air support. In **Last Flight**, a surviving relief escort counts towards evacuation. Fighters alone cannot keep the operation going.

## Street silhouettes

![UNSC Marine in the street view.](halo/marines.jpg)

**UNSC Marines · 4 per team · 9 points.** Olive plates over darker fabric, a separate helmet rim, webbing and pouches distinguish the team at street level. The visual reference is the layered equipment described in the [UNSC Marine Corps uniform survey](https://www.halopedia.org/UNSC_Marine_Corps_Battle_Dress_Uniform). The squads share Vancouver’s movement and cover rules.

![Kestrel model study. The wheel arches and raised cabin stay visible against the road.](halo/kestrel.jpg)

**UNSC Kestrel · 6 m · 13 points.** Four exposed tyres frame a narrow armoured tub. A cage wraps the dark glass. Look for the pale markings and vehicle number on the door. Kestrel is a local callsign for this original APEX scout, unrelated to the Halo aircraft of the same name.

![Veil model study. Open space separates the curved shells from the central body.](halo/veil.jpg)

**Covenant Veil · 8 m · 17 points.** A low floating body, swept ceramic shells and a bright centreline give the Veil a different outline even with faction colours turned down. The centre crest turns independently. The Veil is an original APEX skimmer with a barrier. Both vehicle types fight from their deployment positions in Build 11.

## Air support and scale

![A Seraph above Vancouver. The existing APEX crossover models supply both air groups.](halo/seraph.jpg)

The table compares the APEX catalogue with the linked Halopedia pages, a community reference. Lengths are rounded for the builder. The caps are gameplay choices. The fighter models keep APEX’s **2× display scale** for visibility. The frigates, corvette and cruisers use their catalogue lengths.

| Group | Class and reference | Length | Cap |
|---|---|---:|---:|
| UNSC | [C709 Longsword](https://www.halopedia.org/C709_Longsword) | 64 m | 12 |
| UNSC | [Paris heavy frigate](https://www.halopedia.org/Paris-class_heavy_frigate) | 535 m | 3 |
| UNSC | [Charon light frigate](https://www.halopedia.org/Charon-class_light_frigate) | 490 m | 2 |
| UNSC | [Marathon heavy cruiser](https://www.halopedia.org/Marathon-class_heavy_cruiser) | 1,192 m | 1 |
| Covenant | [Morsam Seraph](https://www.halopedia.org/Morsam-pattern_Seraph) | 31 m | 12 |
| Covenant | [Zanar / CRS light cruiser](https://www.halopedia.org/Zanar-pattern_light_cruiser) | 300 m | 3 |
| Covenant | [Ceudar / SDV heavy corvette](https://www.halopedia.org/Ceudar-pattern_heavy_corvette) | 956 m | 2 |
| Covenant | [Ket / CCS battlecruiser](https://www.halopedia.org/Ket-pattern_battlecruiser) | 1,782 m | 1 |

**Why the C709?** Its 64.1 m length matches the broad delta already in APEX. The [C712](https://www.halopedia.org/C712_Longsword) measures 33.5 m. Giving both designs the same model would lose that difference.

**Why stop at the CCS?** At 1,782 m it already spans a third of the 5.4 km map width. The [Siege of New Alexandria](https://www.halopedia.org/Siege_of_New_Alexandria) provides a city-scale precedent for Ceudar and Ket hulls. The [Battle of New Mombasa](https://www.halopedia.org/Battle_of_New_Mombasa) places Paris and Marathon classes in low orbit. Bringing a Marathon down over Burrard Inlet and fielding both factions together are creative choices for APEX.

## Performance and compatibility

The shared limits are **96 ground units**, **48 squads** and **32 vehicles**. The two relief groups add at most 18 aircraft and ships each. Vehicle instances share geometry by type. Both Marine variants share four high-detail team slots, with priority for the team on camera. The rest use simpler models or disappear beyond viewing distance.

A simulation check ran 400 ticks with all 96 ground positions filled, 36 Halo aircraft and ships, 168 Alliance aircraft and ships and 23 Reapers. All 323 positions remained finite. This check measures simulation stability only. For a graphics comparison, keep the seed, shot, resolution and quality fixed across runs and compare frame-time percentiles as well as averages.

Existing Vancouver layouts open with empty relief groups. Standard missions and strict lore rules stay separate. Export a copy before taking a Build 11 layout back to an older player.

## Proposed next designs

1. **Vehicle movement first.** Give the Kestrel visible steering, body roll and suspension travel. Let the Veil bank and settle smoothly at stops. Start with one street loop on each bank. Check for wheel slip, clipping and route stalls before adding orders for all 32 vehicles.
2. **Two transport silhouettes.** Use the [D77-TC Pelican](https://www.halopedia.org/D77-TC_Pelican) at 33.8 × 25.3 × 11.1 m and [Kez’katu Phantom](https://www.halopedia.org/Kez%27katu-pattern_Phantom) at 32.4 × 20.4 × 12.1 m as proportion references. They differ in length by only 1.4 m, but the Pelican is almost 5 m wider. Give the original UNSC transport a wide stance with paired lift pods and an angular ramp. Give its Covenant counterpart a deeper curved underside, tucked shoulders and a vertical arrival effect. Test the silhouettes against the same street and keep both at 1× scale beside the troops. Prototype a single four-person arrival at the terminal. Transfer the same team between transport and street so the roster, points and casualty count stay consistent.
3. **Optional rival factions.** Add a separate scenario selector for opposing teams and independent objectives. Preserve Joint Relief as a cooperative preset. Review the desired unit roster and victory rules before changing the wider sandbox.
4. **Orbital reserve.** Try Infinity, CAS and CSO hulls in an orbital layer above Earth and Luna. Compare a horizon silhouette with a full orbital camera before putting the larger models over a city.

All images show APEX models rendered for this build. The reference links document silhouette, scale and setting. The Vancouver scenario, ground vehicle designs, prices and deployment limits are original game decisions.
