# Rice Simulator

Browser game: a walkable, real-scale 3D Rice University campus. Unofficial fan project modeled on stanfordsimulator.com, northwesternsimulator.com and berkeley-simulator.pages.dev. No Rice logos or mascots; keep the "unofficial" disclaimer and the OpenStreetMap credit on screen.

## Layout

- Repo root is the site: `index.html`, `app.js`, `world.json`, `tex/`. It can be served as-is (GitHub Pages from `/`).
- `src/game.js` — the game source (three.js r160 plus add-ons: PBR materials, physical sky, cascaded shadows, GTAO, bloom, SMAA). `app.js` is BUILT from it by esbuild; never edit `app.js`.
- An earlier flat-shaded "classic" edition exists outside this repo; this repo is the realistic edition only.
- `tools/` — Python data pipeline. `data/osm_raw.json` is the raw OpenStreetMap extract (coords stored as ints: lat = v/1e7 + 29.71, lon = v/1e7 − 95.42).
- `tests/smoke.py` — headless smoke test.

## Commands

- `npm install` once, then `npm run build` (or `npm run watch`) after editing `src/game.js`.
- `npm run serve`, then open http://localhost:8000. Opening `index.html` from disk does not work (the page fetches `world.json`).
- `npm run data` regenerates `world.json` (needs `pip install shapely`). `npm run textures` regenerates `tex/` (needs numpy, Pillow).
- `python3 tests/smoke.py` with the server running. Headless software rendering is a few fps, so tests drive the game with `__rice.sim(keys, seconds)` (fixed 60 Hz steps) instead of real time.

## How it works

- World units are metres. +x is east, +z is SOUTH, y is up. Origin is the centroid of the campus boundary. The campus grid is rotated; `W.quadAxis` is the unit vector from Founder's Court toward the Academic Quad.
- A character with `rotation.y = yaw` faces (−sin yaw, −cos yaw). Limb `rotation.x > 0` swings forward.
- `world.json`: `buildings` (`p` outer ring as flat [x,z,...], `q` holes, `h` height, `k` style: brick | glass | city | house | canopy | stand, `on` = on campus, `r` inset roof rings + `ri` rise for pitched roofs, `e` eave ring), `roads`, `paths`, `paved`, `areas`, `trees`, `pois`, `named` zones, `colleges`, `sally` (Sallyport passage), `spawn`.
- Lovett Hall's footprint is split in `tools/build.py` so the Sallyport is a real walkable gap; the tower block above it is drawn separately. Rice Stadium is 80 stacked tiers so the stands are climbable.
- Collision is 2D: circle vs building polygons in a 40 m grid, with a 0.62 m step-up so roofs and tiers are walkable. Ground overlays (lawn, roads, paths) use `depthWrite: false` plus `renderOrder` instead of height offsets.
- Debug hooks on `window.__rice`: `look(x, z, yaw, pitch, dist, y)`, `teleport`, `sim`, `setTime(hour)`, `setQuality`, `P`, `cam`, `W`, `B`.

## Gotchas

- EVERY lit material must be created through `reg()` / `std()` / `pbr()`. CSM uses one directional light per cascade, and an unregistered material is lit three times over.
- With shadows off, CSM lights 1 and 2 must have intensity 0 (see `shadowsOn` in `updateSky`), or the scene is lit 3x and looks washed out.
- Leaf cards, glass and clouds carry `userData.noAO` so the GTAO pass skips them.
- The page is also published as a claude.ai artifact, where fetch/WebSocket to other hosts is blocked. That is why there is no live weather or multiplayer. On normal hosting (GitHub Pages) those limits do not apply.

## Accuracy rules

Facts shown to players must be checked, not recalled. Verified so far: Campanile 125 ft, 1912; Lovett Hall 1912; 12 residential colleges including Chao (opened fall 2026); Willy's Statue by John Angel. Building footprints, paths and artwork locations are from OpenStreetMap. Heights, roof shapes, windows and facades are ESTIMATED; about 1,650 of 2,700 trees are procedural; the Campanile and Willy's Statue positions are approximate. Say so plainly rather than implying survey accuracy. `world.json` is ODbL-derived.

## Roadmap (building realism, in priority order)

1. Real heights and roof shapes from USGS 3DEP LiDAR (replaces `HOV` estimates in `tools/build.py`).
2. Facade variety: entrances, arcades, varied window rhythm, rooftop mechanical units (see `addWindows` in `src/game.js`).
3. Interior-mapping shader behind the glass.
4. Proper hip/gable roof geometry (currently an inset "sloped edge" approximation).
5. Hand-built landmark buildings: Lovett Hall arcade and banding, Fondren, Duncan Hall, Brochstein, college towers, stadium upper decks. Needs reference photos.
6. Photo-sourced CC0 textures and weathering instead of the procedural ones.
