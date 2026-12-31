# Sepang Full

The completed elevated Sepang remake uses the supplied 2025 GLB and the
registered Sepang route. It includes 36 open garage bays, both grandstands
connected around the umbrella tower, outside T15 pit entry, a 1,300-stud
straight pit lane and a merge about 121 studs before T1. All four helipads
are removed. The original Sepang and flat variant remain separate.

The build places 7,489 road, terrain and architecture parts followed by
1,660 scenery objects, including 280 vegetation props. The total is **9,150
objects including the existing grass plate**, leaving 349 below the 9,499
project target. This target does not establish Jakarta's server save limit.
The road is 48.56–59.33 studs wide and the pit lane is 18 studs wide.

The local delivery is in `../../../Sepang Newest/` relative to this
README's directory. Open `Sepang-3D.html` for the interactive preview or
`Previews/build-3d.png` for the overall image. `Sepang-Final.glb` contains
the final preview geometry in metres. The orange spawn marker is a preview
overlay and is omitted from the GLB and placed build.

## Run the complete local build

1. Join Jakarta and enable Build Tools in a fresh build containing only the
   original grass plate. Stand outside your vehicle on the original plate
   where you want the centre of the open pit spawn apron. Your character's
   position sets the horizontal placement and the plate sets the height.
2. Copy `Sepang Newest/build-local.lua` into the executor's file workspace.
   Keep its filename as `build-local.lua`.
3. Run the following command to build without automatic saves.

```lua
loadstring(readfile("build-local.lua"))("nosave")
```

The single local file embeds both matching plans and builders. It needs no
HTTP downloads. It checks the live catalog before placement, confirms each
stage and preserves pause/resume through the build panel. It also supports
native vegetation supplied as meshes or grouped models.

After the final DONE message, the server owner can save through Jakarta's
normal build-slot UI. Lower the original grass plate manually to expose the
lower track sections. The 80-by-80-stud spawn area remains clear on the pit
apron at the initial baseplate height.

For automatic saves, the server owner may choose a slot explicitly.
This example **replaces slot 3**.

```lua
loadstring(readfile("build-local.lua"))(3)
```

Keep the original save mode and slot for an existing build. Use the current
panel to resume. Unconfirmed placement or save requests stop for review.

## Reproduce and validate

Run these commands from `Claris Track Project`.

```powershell
node sepang/full/compile.mjs
node sepang/full/prepare-runtime.mjs
node sepang/full/make-package.mjs
node sepang/full/barriers/make-package.mjs
node sepang/full/export-preview.mjs
node sepang/full/render.mjs
node --test sepang/full/test-full.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File sepang/full/test-builder.ps1
```

The compiler validates both stages before writing the working plans. It
checks driving coverage, kerbs, underbody clearance, shoulders, runoff,
paint, spawn, garage access, connected grandstands, walls and vegetation.
See `generation-report.json` for the geometry results and the two release
manifests for pinned hashes. Both stages must be regenerated together after
geometry or runtime changes. The exporters use the matching release plans.

`npm.cmd test` includes the Sepang Full regression tests. The full repository
run passed 123 tests with zero failures and one skipped test for an omitted
local preservation inventory. The mocked Lua tests completed the actual
9,150-object pair in owner mode with confirmed saves and in guest
`nosave` mode with zero save requests and zero downloads. Both verified
pause and resume.

The supplied GLB remains at `Sepang Old/source/sepang.glb` outside the
repository. See `source/README.md` for extraction inputs.

The generated GitHub loaders require publishing the matching release files
before use. This delivery has not been pushed or published. Use the local
entry point above now.

Broad terrain is an approximation fitted to the GLB. Native catalog trees
and shrubs substitute for source vegetation, including the palm rows.
Preview tree silhouettes approximate those native meshes. Offline geometry
and mocked runtime checks do not establish live vehicle handling, network
reliability or successful game saves. No live game build was performed.
