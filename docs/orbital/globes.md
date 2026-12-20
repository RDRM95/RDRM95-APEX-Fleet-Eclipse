# Orbital maps and lighting

The renderer uses two NASA science visualizations, stored locally as published. It needs no internet access at runtime. The map files are separate from the original fictional artwork. NASA and its collaborators do not sponsor or endorse this game.

## Earth

[Blue Marble Next Generation](https://science.nasa.gov/earth/earth-observatory/blue-marble-next-generation/), August 2004, with topography. Credit Reto Stöckli, NASA Earth Observatory, NASA Goddard Space Flight Center.

- [Original 5400 × 2700 JPEG](https://assets.science.nasa.gov/content/dam/science/esd/eo/images/bmng/bmng-topography/august/world.topo.200408.3x5400x2700.jpg) stored in `src/rendering/orbit/earth.jpg`
- SHA-256 `3dd0e487d9cc0fe5fd85c3912c3782473bd50efd9ac1b5b7edf74b3733ca18b1`

The first tactical bearing puts the Mediterranean in view. The renderer uses the mosaic for geography, adds ocean reflections and atmospheric scattering, and generates cloud bands and night lights procedurally. Those weather and city patterns are fictional.

## Luna

[CGI Moon Kit, NASA Scientific Visualization Studio 4720](https://science.nasa.gov/svs/cgi-moon-kit/), derived from the Lunar Reconnaissance Orbiter Camera Wide Angle Camera Hapke-normalized mosaic. Credit NASA/GSFC and Arizona State University. Visualization by Ernie Wright (USRA), science by Noah Petro (NASA/GSFC). NASA filled missing polar coverage for visualization.

- [Original 2048 × 1024 JPEG](https://assets.science.nasa.gov/content/dam/science/cds/svs/a000000/a004700/a004720/lroc_color_2k.jpg) stored in `src/rendering/orbit/luna.jpg`
- SHA-256 `f7130a1822681fa7512d7dcfd40db8c10b9ba4f06777910348698260ed7a2170`

The Moon's central meridian faces Earth. The local surface normal and shared sunlight determine phase. Reflected light from the planet faintly reveals the dark side. The game compresses radii and orbital distances for visibility. It does not simulate a specific date or ephemeris.

## Other worlds

The shader generates terrain, ice, weather and crater fields from deterministic noise. Pluto's nitrogen ice plains and dark belt are an artistic interpretation. At Pluto the relay represents Charon. Palaven's two satellites, Menae and Nanus, have separate positions, radii, colours and fields of relief.

The atlas viewer and the battle renderer share the same scene code. Each scene owns its own GPU textures and frees them on disposal. The source images decode once on demand. Headless simulation requires no browser image API. Run `npx vitest run tests/orbital-atlas.test.ts` to check source integrity, map orientation, lunar alignment and scene resource ownership.
