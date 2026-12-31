# Sepang Full source data

The original user-supplied 2025 Sepang model is stored outside this
repository at `F:/VSCode/Luau/Sepang Old/source/sepang.glb`.
Its SHA-256 is
`2977de6489c96b52a9e808417609a4203883a374b025637d2e9aefc461ecc6bb`.

The aligned route, survey widths, kerbs and traced pit approach are read
from `sepang/flat/source/sepang-reference.json`,
`sepang-kerbs.json` and `sepang-pit-entry.json`. The elevated remake
reuses their registered horizontal samples and GLB heights. It applies
Spa's width conversion and fits bounded full-width road hinges.

`site.json` contains the GLB ground samples, trackside materials, runoff
measurements, barrier paths and vegetation cells. Regenerate it from the
repository root with the following command.

```powershell
node sepang/full/extract-site.mjs
```

An explicit GLB filename can be passed as the final argument. Extraction
checks the GLB hash against the registered route and kerb data.

`road-planes.json` caches the fitted driving planes and solver metrics.
Its input hash covers the sampled route and fitting settings. A mismatch
recomputes the fit. Pass `--refit` to `sepang/full/compile.mjs` to force
that computation. The normal compile reuses the validated fit while
rebuilding the pit, terrain, architecture, barriers and vegetation.
