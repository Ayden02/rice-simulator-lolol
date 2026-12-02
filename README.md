# Rice Simulator

A walkable, real-scale 3D Rice University campus that runs in the browser, with textured materials, a physical sky, shadows and post-processing. Unofficial fan project, not affiliated with or endorsed by Rice University.

## Run it

```
npm install
npm run build     # bundles src/game.js into app.js
npm run serve     # then open http://localhost:8000
```

The repo root is a static site, so it can be hosted as-is (for example GitHub Pages from the root of `main`).

## Controls

WASD move · mouse look · Shift sprint · Space jump · E bike · B call bike · V first person · M map · C college crawl · P settings

## Credits and licenses

- Map data © OpenStreetMap contributors, available under the Open Database License (ODbL). `world.json` and `tools/data/osm_raw.json` are derived from it and stay under ODbL.
- three.js is MIT licensed.
- Building heights, roof shapes, windows and facades are estimated, and many trees are placed procedurally.
