# Systems Alliance Navy and Earth Home Guard

**Art proposal for a later build.** Start with one ship and one vehicle. A player looking up from a Vancouver street should recognise the long blue stripe of an Alliance cruiser overhead and the paired white bars of a Home Guard patrol crossing the road. Both should look as though the same yard built them.

## What we have today

| Reference from APEX | Detail worth keeping |
| --- | --- |
| [Alliance cruiser](atlas/alliance_cruiser.webp) | A narrow split bow, long white shoulders and blue wedges that taper forward. The open centre reads clearly from above. |
| [Kilimanjaro-class dreadnought](atlas/alliance_dreadnought.webp) | A high central hull and two lower keels with deep shadow between them. The dark gaps give the ship its scale. |
| [Titan](atlas/alliance_titan.webp) | An original APEX capital design. The open frames and repeated bays make the 5.2 km hull legible without covering it in tiny lights. |
| [Vancouver garrison](sol-guard.jpg) | Low hover pods, clipped corners, cobalt panels, dark bases and ice-blue lamps. The sheet also shows the additional equipment in the APEX preset. |
| [Luna](sol-luna.jpg) and [Vancouver](vancouver-sector.jpg) | Two very different backdrops for the same family of vehicles. Check the lit lunar rim, the unlit ground and the city against the sky. |

The existing Shipyard switches between **Base hull** and **Detailed**. This changes the fittings. The proposed **Finish** control would change the paint independently. The Home Guard is already a surface force in APEX. An Earth patrol finish for a naval ship would be a new fictional design for this game.

## One yard, two services

| Design cue | Systems Alliance Navy | Earth Home Guard |
| --- | --- | --- |
| Large shapes | Keep long, pale uninterrupted planes over a dark recessed structure. | Use broad slate side panels, a pale roof and a low dark skirt. Let the top corners catch the light. |
| Identification | One long cobalt wedge aligned with the direction of travel. Preserve a clean stretch of hull either side of it. | Two chalk bars across a cobalt shoulder, one wide and one narrow. Wrap them over the outer edge so the mark reads from street level and above. |
| Starting colours | Fleet grey `#B4B9C0`, graphite `#2C313A`, blue `#2259AD`. | Slate `#4D6176`, pearl `#9EAFC2`, chalk `#E0EDFA`, cobalt `#1753AC`. |
| Close detail | Recessed window galleries, fine deck seams and a small registry on the shoulder. | Broad replaceable access panels and a short district code beside the bars. Use ochre only on service tabs. |

Keep the existing blue illumination. The two services should remain distinguishable in a greyscale capture with the lights off. Paint stays matte. The HUD keeps its own team colours, and the damage system supplies burns and exposed metal.

## First comparison

1. **Alliance cruiser, 520 m in game.** Keep the current **Fleet service** finish as the default. Try **Earth patrol** with pearl upper plates, darker flanks and the two bars across the aft end of each blue shoulder. Leave the split bow and centre channel open. Compare both finishes at the same camera position.
2. **Vancouver hover armour.** Keep the current silhouette and lift glow. Try slate outer pods with a chalk roof and paired bars across the front third of both pods. In a street shot the mark should survive when the roof disappears behind the nearer pod. Show the same unit on Luna before considering a separate lunar finish.
3. **Optional refits after review.** Give the patrol cruiser recessed inspection panels along the shoulder and a short, flush communications fairing behind the bridge. Carry the paired bars onto two opposing facets of a Bastion base. Leave the central moving parts clear. On the Kilimanjaro, keep the fleet wedge long and add a recessed gallery under the bridge lip. Preserve the void between the keels.

## Reversible implementation

**Preview first.** Use the private copies in [ShipyardScene](../src/ui/shipyardScene.ts) and place Finish beside Model detail in [Shipyard](../src/ui/shipyard.ts). Limit the selector to supported hulls. Keep pose, zoom, lighting and detail fixed while switching. Restore the original appearance on reset. Leave fleet saves, unit names, costs and simulation data untouched.

**Battle trial.** Choose one finish per supported class when the scene opens. Keep the existing class batches. A mixture of finishes within one class can wait until the cost is measured.

- [Alliance assembly](../src/rendering/ships/alliance.ts) separates hull, dark hull, accent, engines and windows. Use the first three for paint. Split the existing accent faces in [the line hull builder](../src/rendering/ships/humanLine.ts) for flush bands. Reuse the hull paint for the bars. Avoid overlapping decals and preserve the shared [stock palette](../src/rendering/materials.ts).
- Resolve the same finish for [templates](../src/rendering/ships/index.ts), [close fittings](../src/rendering/refit/alliance.ts) and [instanced ships](../src/rendering/instancedFleet.ts) before the distant mesh bakes its colours. Cache changed templates and [refits](../src/rendering/refit/index.ts) by class and finish. Keep cosmetic fittings under the existing [close-camera limits](../src/rendering/battleView.ts).
- For [Home Guard models](../src/rendering/guardModels.ts), set the paint when building each shared shape. Preserve the fourth paint channel, joint assignments and [instanced motion](../src/rendering/homeGuard.ts). Keep the bars visible in both detail levels. Skip district lettering at distance.

## Review before release

- **Readability.** Capture bow, dorsal, underside and forward-quarter views under Inspection and Solar rim. Compare at 80 pixels and 400 pixels of hull length. At 80 pixels the palette and stripe direction should identify the service. At 400 pixels check that the bars meet cleanly across the bevel.
- **Continuity.** Follow the cruiser from fleet view into close view and back. Check for colour jumps, detached trim, flickering and marks covering damage. Switch finishes twice, then load a stock battle and confirm the original colours return.
- **Geometry.** Keep catalogue scale, attachment points, bounds and silhouettes intact. Run the [line hull](../tests/atlas-alliance19.test.ts), [refit](../tests/refit.test.ts), [Guard](../tests/guard-models.test.ts) and [instancing](../tests/instanced-template-batch.test.ts) checks. Retain the two-mesh ceiling for close fittings and six draws for the five Guard shapes and their shared shadow.
- **Cost.** Compare the same Vancouver replay and 12,351-ship benchmark with fixed settings and camera. Record draw calls, triangles, median and 99th-percentile frame time over three warmed runs per finish. Target zero extra draws for paint. If frame time moves outside normal run-to-run variation, keep the preview in Shipyard while profiling the change.
