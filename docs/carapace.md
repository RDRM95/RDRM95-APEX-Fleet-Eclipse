# Carapace

**APEX Fleet · Eclipse · Build 12**

Follow the red stream down to the ship. When the barrier holds, look for a blue ripple just above the hull. When it fails, the stream meets the plating. After the glow fades, the mark stays where the ship was struck.

## Flight and rules

- **Cockpit.** The Alliance fighter has a new canopy frame. Heading, pitch, speed, protection and ammunition sit around the sight so the pilot can keep the formation in view.
- **Main modes.** Prime APEX, Reaper Annihilation and Mass Effect 3 lead the rules list. War variants, Earth, Cerberus and other worlds remain available. Catalogue entries use design names and provenance in place of repeated AU tags.
- **Accuracy.** Prime APEX and Reaper Annihilation have fewer random misses against large targets holding a steady course. A moving target can still evade a shot.
- **Stores.** Standalone Reaper Annihilation battles replenish regular ammunition. One-use and story items stay limited. Campaigns and persistent theatres keep finite supplies.

**Opening aim rolls.** In 100 paired in-game duels per mode at 72 km, an Alliance dreadnought faced a capital Reaper. The first Alliance aim roll succeeded 76 → 89 times in Prime APEX and 68 → 76 times in Reaper Annihilation. These counts track the opening roll only. The shot can still miss in flight.

## Where the stream lands

The game could draw a scorch mark on the hull, then put the glowing tip back in empty space when it redrew the same hit. In this controlled view the two were **358.752 m apart**. The corrected view reuses the contact point on the plating.

| Before the fix | Corrected contact |
| --- | --- |
| ![The red tip floats above the dreadnought](carapace/contact-old.png) | ![The tip meets the upper hull](carapace/contact-fixed.png) |

### A moving target

Both frames show the same in-game moment in a Prime APEX duel between a capital Reaper and an Alliance dreadnought. At seed 1, tick 100, the old tip missed the visible hull by **143.667 m**. The measured gap after the fix was **0.000 m**.

| Before the fix | Corrected contact |
| --- | --- |
| ![A gap along the lower edge of the ship](carapace/rake-old.png) | ![The same pass with the tip on the armour](carapace/rake-fixed.png) |

### Repeating the check

The stock simulation produced **108 hull contact samples** across three duels, 36 each for seeds 1, 2 and 4. These are samples of sustained hits. The earlier comparison covers seed 1 only.

| Measurement | Earlier render | Build 12 |
| --- | --- | --- |
| Hull samples | 36 | 108 |
| Gap on first draw | 29 of 36 | 0 of 108 |
| Gap on redraw | 36 of 36 | 0 of 108 |
| Largest tip jump on redraw | 182.618 m | 0.000 m |
| Extra surface casts on redraw | 0 | 0 |

The first draw used 77 surface casts across the 108 corrected samples. Redrawing them needed no further casts. Distances are rounded to a millimetre. These checks measure placement. Fleet performance needs a separate benchmark. [Download the contact measurements](carapace/contacts.csv).

![A blue barrier ripple catches the stream just above the hull.](carapace/contact-field.png)

Each duel also recorded one barrier contact. Those three tips stopped about 14 to 15 metres outside the plating and held position on redraw. They are excluded from the hull counts.

## Heat and armour

These matched captures use a **synthetic stress test**. Each ship has 1% hull remaining and receives the strongest interior flash. Look for the silhouette, the gaps between the plates and the narrow rim of the wound.

### Capital Reaper

| Build 11 | Build 12 |
| --- | --- |
| ![Flash obscuring the midsection](carapace/capital-11.png) | ![A narrow wound in the side plating](carapace/capital-12.png) |

### Destroyer

| Build 11 | Build 12 |
| --- | --- |
| ![Destroyer hidden by the flash](carapace/destroyer-11.png) | ![The shell remains visible around the hit](carapace/destroyer-12.png) |

### What changed in the frame

We compared the pulse frame with a clean view of the same ship. A pixel counts as changed if any colour channel differs by more than 12 on a 0–255 scale inside the same ship mask. The clean references matched at that threshold.

| Ship | Pixels in mask | Changed in Build 11 | Changed in Build 12 |
| --- | --- | --- | --- |
| Capital | 38,722 | 36.370% | 4.951% |
| Destroyer | 46,294 | 99.911% | 3.238% |

These percentages describe how much of the ship’s image changed, including the white flash. They measure neither physical damage nor the share of armour that turned red.

### Cooling and collapse

| Fresh hit | Cooled scar |
| --- | --- |
| ![Fresh light in the breach](carapace/capital-12.png) | ![Dark scar left in the same panel](carapace/cooled.png) |

At the cooled stage, **zero new bright red pixels** remained in either ship mask. The test counts pixels where red exceeds 90 and is more than 1.3 times both green and blue, excluding pixels already that red in the clean frame. A dark scar remains. [Read the full image measurements](carapace/comparison.txt).

![A separate destruction frame shows several glowing breaches during core collapse.](carapace/collapse.png)

The collapse frame is a separate destruction test. Several breaches light up as the core fails. This stage is outside the surviving-hull comparison.

## Visual references

The community transcripts of the in-game Codex describe the [Reaper stream and Thanix](https://www.masseffectlore.com/mass-effect-2-codex/#normandy-weapon-upgrade-thanix-cannon), [Reaper capabilities](https://www.masseffectlore.com/mass-effect-3-codex/#reaper-capabilities), [solid projectiles](https://www.masseffectlore.com/mass-effect-3-codex/#mass-accelerators) and [kinetic barriers](https://www.masseffectlore.com/mass-effect-3-codex/#kinetic-barriers-shields). APEX uses a continuous-looking red stream for hot material in flight and a brief ripple for a barrier catch. The colours, cooling and scar sizes are art decisions for APEX.

## Next steps

Try the [Godot Vancouver replay](../native/vancouver/README.md), review the [Windows engine plan](engine-route.md) or explore the proposed [Systems Alliance and Earth Home Guard designs](alliance-designs.md).
