# Reaper War Remastered · Orbital Atlas

[Play on Windows](../PLAYER.md) · [Fleet silhouette audit](fleet-audit.md) · [Planet sources](globes.md) · [Source parity](../REMASTER_PARITY.md)

## Fighter visibility

Follow a fighter and press **9**. The canopy frame should sit at the edges with the nose below the sight. Use **Panels** to restore the fleet controls. At 720p, scroll the right column for orders when inspecting a ship.

| Earlier canopy | Corrected canopy |
| --- | --- |
| [![Opaque foreground](fighter-before.jpg)](fighter-before.jpg) | [![Clear forward view](fighter-after.jpg)](fighter-after.jpg) |

An opaque gradient on the lower canopy covered the view. The replacement keeps the glass clear. The camera also clears the Quarian nose, stays in its seat during impacts and sets the size of nearby lights from the new viewpoint on the first frame of a camera change.

The geometry test checks 75 directions per pilot seat on all nine canopy classes, against both the base hull and its fittings. The browser test cuts to a Trident as it fires. It compares the centre of the complete browser image with and without the frame and requires more than 99% identical pixels. Separate checks reject a blank or washed-out image.

## Explore and fly

Open **Atlas** on the [Operations screen](operations.jpg). Pick a location, then drag to orbit or scroll to zoom. The tabs above the scene switch focus. Use **Plan battle** to carry the choice into Fleet builder. Saved custom setups remember their location.

| Location | Close views |
| --- | --- |
| [![Earth over Africa](earth_orbit.jpg)](earth_orbit.jpg) | [![Luna](luna.jpg)](luna.jpg) |
| [![Palaven](palaven_orbit.jpg)](palaven_orbit.jpg) | [![Menae](menae.jpg)](menae.jpg) |
| [![The Citadel](citadel.jpg)](citadel.jpg) | [![Presidium](presidium.jpg)](presidium.jpg) |
| [![Charon Relay](relay.jpg)](relay.jpg) | [![Pluto](pluto.jpg)](pluto.jpg) |

[Thessia](thessia_orbit.jpg) · [Sur’Kesh](surkesh_orbit.jpg) · [Rannoch](rannoch_orbit.jpg) · [Tuchanka](tuchanka.jpg) · [Eden Prime](eden_prime.jpg) · [Horizon](horizon.jpg) · [Illium](illium.jpg) · [Khar’shan](kharshan.jpg) · [Noveria](noveria.jpg) · [Nanus](nanus.jpg)

Earth and Luna use NASA maps. Weather, night lights, fictional worlds, the galaxy and Pluto are artistic interpretations. Orbital distances and sizes are compressed for play.

### Collector Base

Select **Load Omega 4 fleets** for the [carrier group encounter](battle-collector_base.jpg). The honeycomb station, the rocks and the wrecks are scenery beyond the combat area.

![Collector Base and debris](collector_base.jpg)

### Dark Space

Select **Load Rim expedition fleets** to [face the Reapers](battle-dark_space.jpg). The Milky Way keeps its direction as you turn the camera. Both encounters are custom battles and leave campaign progression unchanged. Skip the preset to use your own fleets.

![Milky Way from outside the rim](dark_space.jpg)

## Shipyard

Inspect any of the 96 classes. **Expand** the viewport, pause **Spin** and switch between **Base hull** and **Remaster**. The same camera and light show how the surface fittings conform to the original design. [SSV Omaha](omaha.jpg) · [Reaper](reaper.jpg)

![Fleet database](shipyard.jpg)

The [audit](fleet-audit.md) compares each model with the authored Codex hull in three projections. The added parts preserve all original bounds and engine coordinates. The largest increase in projected area was 2.48%. This measures changes to the in-game models. It does not score resemblance to external artwork.

## Verification

The packaged game ran in Chromium with SwiftShader. The Atlas check visited all 16 sites, switched focus and reloaded a saved battlefield. The encounter checks deployed both presets and verified the opposing classes, the scenery and live simulation ticks. Menu checks covered 950, 1280 and 3840 pixel widths, campaign setup, the 62-entry mission list and 96 Shipyard portraits. These checks establish layout and function. Frame rates on a physical GPU remain unmeasured.

With the local launcher running, use the following commands in a source checkout with dependencies and Playwright Chromium installed. The last two commands use PowerShell.

```powershell
node scripts/atlas-check.mjs http://127.0.0.1:5186/ 1440
node scripts/remaster-check.mjs --menu-only http://127.0.0.1:5186/
$env:PW_LAUNCHER = '1'
npx playwright test e2e/fighter-aperture.spec.ts e2e/orbital-encounters.spec.ts --workers=1
```
