# Archived engines

## Shipped, then cut

Removed in `@lumaform/orb` 0.4.0. Their schemas, presets and tests went with them; all of it is in git at the `v0.3.1` tag, the last version that had them.

- `murmuration-engine.js`, with `murmuration-simulation.js` and `murmuration-shell.js`
- `corona-veil-engine.js`, with `corona-veil-loops.js`
- `vocalis-engine.js`, with `vocalis-layout.js`
- `chromasphere-engine.js`
- `aetheria-engine.js`
- `ferro-trails-engine.js`

## Never catalogued

These factories were on disk but never in the catalog — no `ENGINE_TYPES` id, no schema, no presets, no `registerEngine` call.

- `mycelium-engine.js` — replaced by Chromasphere, itself since cut; it competed with Filament, Curl Drift, and Echo Rings
- `astrolabe-engine.js` — brief still in `docs/engine-briefs/astrolabe.md`; never catalogued
- `helios-engine.js` — brief still in `docs/engine-briefs/helios.md`; never catalogued
- `cymatics-engine.js` — no brief; never catalogued

Do not import these from `packages/`. To revive one, give it a catalog entry — see [docs/ENGINE-AUTHORING.md](../../docs/ENGINE-AUTHORING.md).
