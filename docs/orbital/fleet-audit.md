# Fleet silhouette audit

The catalogue contains 108 classes. Close views share 905,564 additional triangles across the class library. All checked refits stay inside the original three-dimensional hull bounds and preserve the drive coordinates.

Each column on the right measures the area that the new fittings add outside the old silhouette, divided by the original projected area. The rasterizer tests solid triangle coverage in three orthographic views at 384 pixels. It uses a fixed scale per ship. Small details can fall between pixels. The largest single change was 2.61% on `alliance_frigate`.

This checks fidelity to the authored models. It cannot judge resemblance to concept art, evaluate materials, detect every partially buried detail or count the triangles visible during a battle. The length column uses catalogue values. Reproduce with `node --import tsx/esm scripts/fleet-audit.ts`.

| Faction | Class | Metres | Added triangles | Top | Side | Bow |
|---|---|---:|---:|---:|---:|---:|
| Alliance | F-61 Trident fighter | 18 | 1668 | 0.26% | 0.37% | 0.91% |
| Alliance | Alliance frigate | 170 | 10354 | 0.69% | 0.57% | 2.61% |
| Alliance | SSV Normandy SR-1 — candidate reconstruction | 170 | 10572 | 0.48% | 0.21% | 0.58% |
| Alliance | Normandy SR-2 (Thanix-armed frigate) | 216 | 6560 | 0.28% | 0.00% | 0.51% |
| Alliance | Alliance cruiser | 520 | 6914 | 0.69% | 1.41% | 0.61% |
| Alliance | Kilimanjaro-class dreadnought | 888 | 12632 | 0.60% | 0.36% | 1.68% |
| Alliance | SSV Omaha — super-dreadnought (AU) | 1800 | 12654 | 0.91% | 0.47% | 0.64% |
| Alliance | Aegis-pattern command dreadnought (Apex AU) | 1650 | 10492 | 0.79% | 0.62% | 0.30% |
| Alliance | SSV Normandy Valkyrie — NOVA dreadnought (AU) | 2020 | 9916 | 0.87% | 0.38% | 0.26% |
| Alliance | Titan-class hyper-dreadnought (AU) | 5200 | 14978 | 1.80% | 0.66% | 0.65% |
| Alliance | Agincourt-class rail ship — ARTEMIS long rail (AU) | 1450 | 6116 | 0.37% | 0.31% | 1.19% |
| Alliance | Alliance carrier | 900 | 13086 | 0.16% | 0.12% | 1.39% |
| Hierarchy | Hierarchy interceptor | 17 | 1440 | 0.20% | 0.32% | 0.73% |
| Hierarchy | Hierarchy frigate | 160 | 8004 | 0.14% | 0.00% | 0.99% |
| Hierarchy | Hierarchy cruiser | 560 | 7104 | 0.04% | 0.70% | 1.11% |
| Hierarchy | Hierarchy dreadnought | 950 | 8336 | 0.06% | 0.50% | 0.46% |
| Hierarchy | Imperator-class siege hyper-dreadnought (AU) | 4400 | 9688 | 0.40% | 0.33% | 0.33% |
| Hierarchy | Praetor-class assault carrier (AU) | 1300 | 9080 | 0.25% | 0.12% | 0.56% |
| Salarian | Union interceptor | 18 | 1668 | 0.41% | 0.73% | 0.96% |
| Salarian | STG stealth frigate | 150 | 6512 | 0.07% | 0.05% | 0.42% |
| Salarian | Union cruiser | 520 | 6900 | 0.14% | 0.19% | 0.27% |
| Salarian | Union dreadnought | 860 | 10332 | 0.23% | 0.30% | 0.28% |
| Asari | Republics fighter | 17 | 1884 | 0.25% | 0.53% | 1.37% |
| Asari | Republics frigate | 170 | 7908 | 0.01% | 0.03% | 0.64% |
| Asari | Republics cruiser | 500 | 9120 | 0.01% | 0.04% | 0.43% |
| Asari | Republics dreadnought | 900 | 9264 | 0.01% | 0.02% | 0.40% |
| Asari | Destiny Ascension | 1600 | 13744 | 0.04% | 0.00% | 0.26% |
| Cerberus | Cerberus fighter | 17 | 1748 | 0.18% | 0.29% | 1.47% |
| Cerberus | Cerberus frigate | 180 | 7556 | 0.29% | 0.08% | 0.55% |
| Cerberus | Phantom-class stealth raider (AU) | 310 | 4168 | 0.01% | 0.02% | 0.30% |
| Cerberus | Cerberus cruiser | 560 | 6902 | 0.46% | 1.36% | 0.44% |
| Cerberus | SSV Omaha — Cerberus Black Fleet (APEX) | 1800 | 11548 | 0.73% | 0.77% | 0.40% |
| Cerberus | Cerberus Black Fleet dreadnought | 900 | 12436 | 0.68% | 0.38% | 0.22% |
| Geth | Geth fighter | 16 | 2080 | 0.15% | 0.22% | 0.99% |
| Geth | Geth frigate | 150 | 11268 | 0.08% | 0.14% | 1.08% |
| Geth | Geth cruiser | 520 | 13136 | 0.07% | 0.13% | 0.03% |
| Geth | Geth dreadnought | 1100 | 14308 | 0.31% | 0.28% | 0.03% |
| Quarian | Migrant Fleet fighter | 18 | 2172 | 0.23% | 0.36% | 0.62% |
| Quarian | Patrol Fleet frigate | 190 | 8892 | 0.32% | 0.15% | 0.15% |
| Quarian | Patrol Fleet cruiser | 480 | 6044 | 0.09% | 0.22% | 0.00% |
| Quarian | Heavy Fleet warship | 820 | 11628 | 0.19% | 0.23% | 1.12% |
| Quarian | Liveship | 2200 | 8388 | 0.00% | 0.00% | 0.05% |
| Reapers | Oculus Reaper interceptor | 16 | 360 | 0.14% | 0.22% | 0.00% |
| Reapers | Collector cruiser | 1100 | 8483 | 0.82% | 0.05% | 0.53% |
| Reapers | Reaper troop transport | 600 | 4504 | 0.05% | 0.44% | 0.10% |
| Reapers | Reaper processor ship | 900 | 6263 | 0.03% | 0.00% | 0.00% |
| Reapers | Reaper destroyer | 160 | 9061 | 0.13% | 0.49% | 0.03% |
| Reapers | Sovereign-class Reaper capital ship | 2000 | 9982 | 0.23% | 0.59% | 0.13% |
| Reapers | Ascendant-class extragalactic Reaper (2885 CE AU) | 30000 | 10630 | 0.17% | 0.74% | 0.03% |
| Reapers | Harbinger | 2400 | 9730 | 0.29% | 0.24% | 0.15% |
| UNSC | Marathon-class heavy cruiser | 1192 | 7472 | 0.38% | 0.08% | 0.08% |
| UNSC | Infinity-class supercarrier | 5694 | 8832 | 0.54% | 0.34% | 0.03% |
| Covenant | CCS-class battlecruiser | 1782 | 7036 | 0.04% | 0.05% | 0.21% |
| Covenant | CAS-class assault carrier | 5347 | 6584 | 0.07% | 0.27% | 0.40% |
| Imperium | Lunar-class cruiser | 5000 | 7256 | 0.32% | 0.27% | 0.00% |
| Imperium | Retribution-class battleship | 8000 | 7556 | 0.26% | 0.24% | 0.00% |
| Chaos | Murder-class cruiser | 5000 | 4336 | 0.19% | 0.42% | 0.00% |
| Chaos | Desolator-class battleship | 7500 | 6976 | 0.04% | 0.23% | 0.28% |
| Skynet | Orbital Hunter-Killer (AU) | 320 | 6160 | 0.47% | 0.33% | 0.00% |
| Skynet | Orbital Harvester capital ship (AU) | 1200 | 8460 | 0.33% | 0.40% | 0.00% |
| Empire | Meridian-class command dreadnought | 1850 | 11232 | 0.21% | 0.50% | 0.01% |
| Empire | Palisade-class line cruiser | 710 | 15564 | 0.17% | 0.35% | 0.00% |
| Empire | Sabre-class customs frigate | 320 | 7588 | 0.35% | 0.19% | 0.05% |
| Super Earth | Bastion-class district dreadnought | 930 | 10952 | 0.23% | 0.21% | 0.24% |
| Super Earth | Vanguard-class expedition cruiser | 380 | 9560 | 0.19% | 0.12% | 0.02% |
| Super Earth | Picket-class volunteer frigate | 185 | 8892 | 0.33% | 0.45% | 0.11% |
| Starfleet | Odyssia-class expedition flagship | 760 | 12928 | 0.00% | 0.30% | 0.25% |
| Starfleet | Wayfarer-class survey cruiser | 435 | 12268 | 0.04% | 0.14% | 0.13% |
| Starfleet | Kestrel-class rescue frigate | 192 | 12220 | 0.03% | 0.03% | 0.16% |
| Swords | Dawn-class keep dreadnought | 1830 | 13630 | 0.03% | 0.00% | 0.04% |
| Swords | Vigil-class oath cruiser | 720 | 9088 | 0.27% | 0.02% | 0.05% |
| Swords | Talon-class pathfinder frigate | 280 | 9568 | 0.04% | 0.11% | 0.02% |
| Axiom Guard | Axiom — Benevolent Capital Reaper (AU) | 4200 | 9982 | 0.22% | 0.56% | 0.04% |
| Axiom Guard | Axiom Guard sentinel (AU) | 280 | 9061 | 0.13% | 0.47% | 0.02% |
| The Exiles | Exile ancestral war-ark (AU) | 2600 | 10748 | 0.11% | 0.48% | 0.06% |
| The Exiles | Exile hegemon intercept cruiser (AU) | 730 | 8216 | 0.14% | 0.05% | 0.00% |
| Compact | Terminus Compact siege dreadnought (AU) | 1120 | 9404 | 0.21% | 0.19% | 0.01% |
| Compact | Terminus Compact breacher (AU) | 260 | 6296 | 0.25% | 0.46% | 0.05% |
| Player civilization | Charter cruiser | 700 | 5572 | 0.60% | 0.89% | 0.00% |
| Player civilization | Charter dreadnought | 1200 | 6152 | 0.37% | 0.81% | 0.00% |
| Past cycle | Past-cycle sentinel cruiser | 900 | 7340 | 0.08% | 0.44% | 0.32% |
| Past cycle | Past-cycle citadel ship | 1500 | 9408 | 0.12% | 0.40% | 0.17% |
| Prothean | Prothean imperial cruiser (AU) | 1000 | 8296 | 0.10% | 0.05% | 0.19% |
| Prothean | Prothean imperial dreadnought (AU) | 2200 | 11320 | 0.16% | 0.01% | 0.08% |
| Alliance | Alliance interceptor | 15 | 1460 | 0.25% | 0.56% | 1.57% |
| Alliance | Alliance torpedo frigate (Javelin racks) | 175 | 8076 | 0.35% | 0.66% | 0.40% |
| Alliance | Alliance strike cruiser (AU) | 560 | 7648 | 0.33% | 0.08% | 0.12% |
| Alliance | Alliance escort carrier (AU) | 540 | 11208 | 0.53% | 0.38% | 0.12% |
| Alliance | Orbital defence platform (AU) | 420 | 8844 | 0.39% | 0.01% | 0.00% |
| Alliance | Orbital torpedo platform (AU) | 300 | 5636 | 0.02% | 0.10% | 0.00% |
| Alliance | Orbital defence station (AU) | 1100 | 10316 | 0.16% | 0.01% | 0.87% |
| Cerberus | Nemesis-class electronic-warfare frigate (AU) | 230 | 8644 | 0.31% | 0.64% | 0.44% |
| Cerberus | Atlas-class heavy cruiser (AU) | 680 | 11808 | 0.17% | 0.19% | 0.12% |
| Cerberus | Centurion-class strike carrier (AU) | 640 | 10372 | 0.36% | 0.12% | 0.16% |
| Cerberus | Guardian-class defence platform (AU) | 320 | 4264 | 0.31% | 0.27% | 0.82% |
| Cerberus | Engineer-class sentry battery (AU) | 210 | 3144 | 0.16% | 0.27% | 0.08% |
| UNSC | GA-TL1 Longsword interceptor | 64 | 1720 | 0.04% | 0.04% | 0.54% |
| UNSC | Stalwart-class light frigate | 478 | 8264 | 0.01% | 0.23% | 0.34% |
| UNSC | Charon-class light frigate | 490 | 8994 | 0.03% | 0.25% | 0.22% |
| UNSC | Paris-class heavy frigate | 535 | 9188 | 0.53% | 0.14% | 0.12% |
| UNSC | Halberd-class light destroyer | 485 | 9354 | 0.51% | 0.21% | 0.04% |
| UNSC | Sahara-class heavy prowler | 281 | 7278 | 0.00% | 0.20% | 0.16% |
| UNSC | Halcyon-class light cruiser | 1170.63 | 12128 | 0.28% | 0.12% | 0.07% |
| UNSC | Autumn-class heavy cruiser | 1425 | 9448 | 0.16% | 0.20% | 0.31% |
| UNSC | Vindication-class light battleship | 1580 | 10020 | 0.04% | 0.16% | 0.40% |
| UNSC | Orion-class assault carrier | 2220 | 11512 | 0.42% | 0.25% | 0.14% |
| UNSC | Epoch-class heavy carrier | 2563 | 11144 | 0.52% | 0.06% | 0.09% |
| UNSC | Moncton-class orbital weapon platform | 536 | 928 | 0.08% | 0.15% | 0.23% |
