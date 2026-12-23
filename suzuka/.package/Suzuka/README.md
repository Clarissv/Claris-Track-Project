# Suzuka 2001 — Race circuit and paddock

**10,164 placed parts; 10,165 including the original grass plate.** This leaves
9,835 objects under the 20,000-object project budget on an otherwise empty build.
The budget is a local guard, not a guarantee of the server's save capacity.
Use a fresh slot: the new geometry does not match checkpoints from the previous build.

The main and pit straights each use four asphalt slabs, down from 48 and 23.
The pit apron uses the same four grades. Shorter slabs still follow the bends.
The asphalt, pit lane, edge markings and kerbs match release `215ffbe605e6c2b10445`.
The track, terrain and barriers now use 7,405 parts. The design saves 1,199 parts
by fitting gravel and barriers independently of the asphalt, using longer grass
slabs on the straights and dropping fully covered recovery pieces.

| Surface | Previous | Current |
|---|---:|---:|
| Gravel | 1,730 | 1,137 |
| Green runoff | 137 | 88 |
| Barriers | 1,193 | 797 |
| Terrain, grass and pit base | 2,437 | 2,276 |

Buildings use 1,697 parts and the new landmarks and markings use 1,062:

- A row of 24 open pit garages, race control with a podium and tower, and a service hall.
- A covered, two-tier main grandstand with SUZUKA lettering, plus nine smaller stands.
- A start gantry with 19.42 studs of clearance, a chequered line, a staggered 24-car grid and 12 pit boxes. All pavement markings are non-colliding.
- 150, 100 and 50 metre boards at the first corner, Degner, Hairpin, Spoon, 130R and the chicane. Distances follow the generated centreline to the chosen turn-in points.
- A static 16-cabin Ferris wheel and 242 two-part trees set back from the barriers.

The exteriors use recolored concrete blocks. The garage openings allow at least
20 studs of width, 11.5 of height and 36 of depth. There are no lights or
interior fittings. Add those manually after the builder finishes.

[Starting grid](build-starting-grid.png) · [Braking boards](build-braking-zone.png) ·
[Ferris wheel](build-wheel.png) · [Spoon bend](build-spoon-bend.png) ·
[Paddock](build-paddock.png) · [Garages](build-pit-buildings.png) ·
[Race control](build-race-control.png) · [Main grandstand](build-grandstand.png)

For a smaller climb from spawn to the spectator side opposite the pit, use
the [lower version with a spawn exit ramp](low-spawn/README.md). That separate
variant does not include these buildings.

This Jakarta builder uses the supplied Suzuka 2001 GLB, with the database CSV
aligned to its road surface. It includes a
44-stud racing surface, a 16-stud pit lane, 21-stud pit entry/exit, low red/white kerbs, gravel,
continuous barriers, an 80-stud-wide pit building base connected to the pit lane,
grass abutments beneath the upper deck and a tiled foundation.

[Interactive preview](suzuka-3d-viewer.html) · [Overview](build-3d.png) ·
[Crossover](build-crossover.png) · [Pit entry](build-pit-entry.png) ·
[Pit approach curve](build-pit-approach.png) ·
[Pit complex](build-pit-base.png) · [Base/lane join](build-pit-base-join.png) ·
[Snake](build-snake.png) · [Degner](build-degner.png) ·
[200R](build-200r.png) · [130R](build-130r.png) · [Chicane](build-chicane.png) ·
[First corner](build-first-corner.png) · [Hairpin](build-hairpin.png) · [Spoon](build-spoon.png)

[Road/grass/sand join](build-runoff-sand-after.png) ·
[Upper-deck grass join](build-runoff-crossover-after.png)

The asphalt fits the GLB's road heights to connected planes. Straights share
longer planes; full-width joins and bounded pitch changes keep the slabs connected.
The clean CSV route avoids
snapping onto pit and service branches. The main chicane follows the GLB's two
bends, rounded for the 44-stud road. This remains a block adaptation of the
supplied 2001 model.

The pit entry starts after the chicane at the last curve and follows the yellow
line in `fix/pit-entry-single-curve.png` with one continuous curve into the pit
straight. The entry and exit are 21 studs wide. A 40-stud taper joins each end
to the 16-stud pit straight. The entry heading changes in one direction, with
matching tangents at the joins. The road's inner edge marking stops where the
pit crosses it. The pit merges after the garages.

The concrete building base joins the building-side edge of the pit straight
directly, with no grass gap. It is 80 studs wide and approximately 1,211 studs
long. Its surface is level across its width and follows the pit straight's
longitudinal grade, which drops about 42 studs. Connected slabs keep the base
within 0.03 stud of the lane and their joins below 0.004 stud. The grass beneath
the building area is lowered, with solid grass support underneath and short
grass ramps at both ends. The closest overhang stops 9 studs short of the lane.

Kerb extents follow the screenshots in `curbs/` and the full GLB kerb ribbons,
including the longer Spoon and S-curve strips. Source pavement identifies which
side each ribbon belongs to; the old pit approach kerbs are omitted. Only small
sampling holes are joined. There are 826 kerb pieces.
Gravel boundaries use the GLB's GRVL01 material, including the two restored Snake
patches, the outside of the hairpin, Degner and 130R, and the long 200R area.
The hairpin's short outer patch is retained with a shorter end taper; it was
previously discarded by the minimum patch length. Green runoff and terrain
stay below the sand. The 797 barrier pieces have connected joins.

The supported crossover retains **14.78 studs of conservative clearance**,
including the underside of its one-stud concrete deck. The GLB height fit restores
the elevated section after Snake and the downhill run to Degner. At the checked
landmarks, after Snake differs from the GLB by 0.07 stud and the chicane by 0.78
stud. Across all 9,288 samples, RMS height error is 1.15 studs and maximum error
is 6.17 studs; this remains a block approximation through sharp source changes.
Enable **GLB road heights (yellow)** in the HTML viewer to compare the source
centreline against the build, or open `elevation-profile.svg` for both profiles.

Road overlap seams differ by at most 0.007786 stud; pit seams remain below
0.005887 stud. All 27,864 racing-lane and 3,459 pit samples have road coverage.
The checks also verify kerb and barrier continuity, pit obstructions, gravel
coverage and terrain clearance. Outer grass retains broad planar terraces.

Roadside grass now uses thin fitted surfaces above the foundation. Grass and
sand share the adjoining road slopes, with gradual transitions between nearby
track sections at different heights. Four-stud recovery ramps cover exposed
edges at grass, sand and kerb boundaries. The road heights and corner layout
are preserved. Outer terrain uses 240-stud tiles.

The runoff audit checks 814,544 surface samples on both sides of every route
sample, at half-stud lateral spacing inside the barriers. The largest exposed
join is under 0.20 stud; slopes across medians are measured separately from
these joins. Another 122,594 samples check the pit shoulders. The thin recovery surfaces retain at least 15.83 studs above the
lower crossover road, while its concrete deck still sets the 14.78-stud minimum.

## Run the local package

To move your current build and manually added catalog buildings to a friend's
Jakarta private server, use the [build transfer helper](build-transfer/README.md).
It captures the actual server objects into a local backup and reconstructs them;
your friend saves the result through the normal owner interface.

Extract `suzuka-executor.zip` into the executor workspace, preserving the
`Suzuka` folder. Join **Jakarta, place 14005966837**, start a fresh build with
only your existing grass plate, enable Build Tools, and stand outside your car.
Build Tools Plus is required for colours/material controls. Paste the contents
of `suzuka-run.lua`. It opens the panel without placing anything.

Your position anchors the clear 400 × 400 grass starting square shown by the
red preview marker. Inspect the catalog, Preview, then Build. Asphalt uses
Others75 recoloured RGB 65,66,66 while retaining its catalog material/variant.
The builder moves your character near placement to keep distant parts streamed.
Pause and Build / Resume work in the same session. Save the finished map through
the game's build-slot UI; a checkpoint stores progress, not Roblox objects.

For a local checkpoint, pause and run:

```lua
assert(loadstring(readfile("Suzuka/suzuka-checkpoint.lua")))()
```

Save the partial game build before leaving. After rejoining, load that matching
saved slot, then paste `suzuka-resume.lua`. Use `_G.SuzukaBuilder` for configuration
and `_G.SuzukaBuilder.SurfaceReport()` for measured road confirmation errors.
At normal scale the builder checks the full width at midspan within 0.008 stud.
Only slabs longer than 400 studs get extra room for pitch rounding at the ends:
0.00004 times the half-length, capped at 0.02 stud. The 0.03-stud corner limit
still applies. These checks do not change the planned track or retry placements.
Other circuits keep their own globals and checkpoint files.

### Building as a moderator in your friend's server

Moderator Build Tools access may work while `BuildSaver("GetPlacedAmount")`
returns no count. The default builder stops before placing anything if this
save-interface query fails.

For a **fresh server with only the original grass plate**, extract the updated
`suzuka-executor.zip` into the executor workspace and paste
`suzuka-moderator-run.lua`. Inspect, Preview, then Build. Alternatively, after
loading the updated builder, run:

```lua
_G.SuzukaBuilder.UseModeratorCount(1)
```

This uses one known existing object and adds each confirmed new placement.
It retains object limits, placement checks and protection against duplicate
requests. The panel labels the total as tracked, requiring owner verification.
Streaming can hide objects, so local folder size cannot verify the complete
server count. Other players must leave the build unchanged during this mode.
Unrelated additions or deletions can invalidate the estimate.

If the server contains other objects, obtain its current count from the owner
and supply that value instead of `1`. After rejoining and loading a checkpoint,
supply the current count of the loaded saved build again before resuming.
The owner must verify the total and save through the normal build-slot UI.
Moderator access does not grant saving or Build Tools Plus.

## GitHub loader after publishing

The publishing directory is `Claris Track Project/suzuka`. Once those files
have been pushed, this entry point loads its pinned release:

```lua
loadstring(game:HttpGet("https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/suzuka/loader.lua"))()
```

Its optional modes are `"resume"`, `"checkpoint"` and `"diagnose"`. The prepared
local files do not make the remote URL available until publishing.

## Regenerate and check

The frozen route, kerb and gravel references allow rebuilding without the GLB:

```powershell
node compile.mjs
node audit.mjs
node audit-runoff.mjs
node render.mjs
node render-runoff.mjs
node make-package.mjs
node verify-artifacts.mjs
powershell -NoProfile -ExecutionPolicy Bypass -File test-builder.ps1 -HttpLoader loader.lua
powershell -NoProfile -ExecutionPolicy Bypass -File package-executor.ps1
```

`driving-audit.json` and `runoff-audit.json` contain the geometry results. The Lua tests exercise
placement, surface confirmation, pause/resume, checkpoints, failed downloads
and uncertain server responses using mocked game endpoints. These checks have
passed locally; actual driving and save/reload still need an in-game session.

The original GLB, textures and archive remain in the source workspace and are
excluded from the executor/publishing packages. See `THIRD-PARTY.txt`.
