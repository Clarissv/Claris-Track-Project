# Suzuka Circuit — Race circuit and paddock

**9,490 placed parts, 9,491 including the original grass plate.** The 20,000
object design budget does not establish Jakarta's save capacity.

The full circuit sits **80 studs lower** than release `4af348d009d75348aafe`.
At default settings the main straight beside spawn is 5.58 studs above the
plate and the pit lane is 6.90 studs above it. The lowest pavement near Turn 1
is 31.53 studs below spawn, outside the clear 400 × 400 starting square.
Stand at the centre of the plate. The 64-stud-wide grass exit between the
stands leads to the spectator side of the wall. The racing barrier stays closed.

This build uses the supplied `GLB NEW/suzuka_circuit.glb` for both architecture
and pavement. The file does not identify a year. The route follows its
road mesh, with new height, kerb and gravel references. The 44-stud racing
surface and 16-stud pit straight each use four slabs on the main straight;
curves use short sections where needed. Each pit entry/exit tapers from 21
studs. The underpass retains **14.18 studs** of conservative clearance.

At **200R**, the upper tricolor barrier sits on a solid grass bank separated
from the lower backstretch. Existing recovery pieces were extended downward
rather than stacking grass on top. The audit sampled all 796 barriers and
found no unsupported bottoms. It also confirmed no overlap between the upper
bank and the lower road or barriers in the affected area.

The pit complex has rounded ends, an arched canopy with seven raised sections,
two seating terraces, race control, 24 open bays and 12 aligned pit boxes.
A glazed bridge connects the centre house. An arched service hall, three
infield buildings and a timing pylon complete the paddock. The main stand
has tapered rows, a 17-mast roof and a separate glass suite. There are 23
smaller seating sections, including a retained section at Spoon. All use
recoloured concrete. Lights and interior detail are left for manual editing.
The build also includes the start gantry, grid, braking boards, 16-cabin
Ferris wheel and 222 trees.

[Interactive preview](suzuka-3d-viewer.html) · [Overview](build-3d.png) ·
[Spawn](build-spawn.png) · [Race control](build-race-control.png) ·
[Garage bays](build-garage-bays.png) · [Centre house](build-centre-house.png) ·
[Glass suite](build-grandstand-suite.png) · [Chicane stands](build-chicane-seats.png) ·
[200R bank](build-200r-bank.png) · [View from the backstretch](build-backstretch.png) ·
[Crossover](build-crossover.png) · [Pit buildings](build-pit-buildings.png) ·
[Main grandstand](build-grandstand.png) · [Ferris wheel](build-wheel.png)

## Manual save test

Use a **fresh test build** with only the original grass plate. Keep your current
build and any known-good saves untouched. The new geometry does not match old
checkpoints and is not a patch that can be pasted onto the old layout.

1. Open the builder, inspect the catalog and preview. Press **Step 1**, not **Build all**.
2. At each verified stop, save manually through the game's build-slot UI to a
   spare slot. Keep the last known-good slot. A changed slot timestamp alone
   does not prove the build saved.
3. Press the next step only after a successful save. Stop at the first failure
   and note the step, verified object count and exact save error. The builder
   never saves or reloads a slot automatically.

| Step | Added feature | Total including grass plate |
|---|---|---:|
| 1 | Roads, edge markings and kerbs | 3,167 |
| 2 | Gravel and green runoff | 4,213 |
| 3 | Walls, bridge, terrain, spawn exit and pit base | 6,643 |
| 4 | Pit and infield buildings | 7,299 |
| 5 | Grandstands | 8,469 |
| 6 | Grid, pit boxes and gantry | 8,652 |
| 7 | Braking boards | 8,886 |
| 8 | Ferris wheel | 9,047 |
| 9 | Trees | 9,491 |

The build ends below the prior 9,520/9,530 diagnostic counts. No filler objects
were added to reach them. The older save failure remains unverified in-game;
completing a step confirms placement and count, not persistence.

## Catalog and appearances

| Catalog or appearance | Parts |
|---|---:|
| `Others75` (road and pit; recolored, original material retained) | 1,404 |
| Selected plain block, `Concrete` | 3,654 |
| Selected plain block, `SmoothPlastic` | 1,762 |
| Selected plain block, `Grass` | 1,681 |
| Selected plain block, `Sand` | 989 |

**Sand is a material override, not a separate catalog object.** The builder
selects an accessible plain rectangular block for everything other than the
road and pit pavement. **Inspect catalog** shows the exact block selected for
your session. Color and material overrides require Build Tools Plus.

## Geometry checks

- The grass exit passed 48,117 height samples and 6,404 perimeter checks.
  The maximum measured step was 0.01 stud. All 24 garage openings have
  20 studs of clear width, 11.5 of height and 36 of depth.

- 27,864 racing-lane and 3,459 pit-lane samples: no missing pavement. Largest
  overlap seam: 0.00771 stud on the track and 0.00546 stud in the pit lane.
- 848,887 roadside and 122,594 pit-side recovery samples: no missing surface.
  Biggest roadside boundary lip: 0.203 stud.
- 201,633 barrier-bottom and 94,346 bank-bottom samples: zero measured gap.
- 9,288 elevation samples: 0.89-stud RMS difference from the fitted GLB. Use
  **GLB road heights** in the viewer or `elevation-profile.svg` to compare.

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
red preview marker. Inspect the catalog, preview, then use the numbered steps. Asphalt uses
Others75 recoloured RGB 65,66,66 while retaining its catalog material/variant.
The builder moves your character near placement to keep distant parts streamed.
Pause and the current step button work in the same session. Save each stop through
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
loadstring(game:HttpGet("https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/suzuka/releases/e92f477f9ba6c5550bb3/loader.lua"))()
```

Its optional modes are `"resume"`, `"checkpoint"` and `"diagnose"`. The prepared
local files do not make the remote URL available until publishing.

## Regenerate and check

The frozen references in `source/circuit/` allow rebuilding without the GLB. To extract those references again, run `node model-reference.mjs "path/to/suzuka_circuit.glb"`. To compile and verify:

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
staged boundaries, and uncertain server responses using mocked game endpoints. These checks have
passed locally; actual driving and save/reload still need an in-game session.

The original GLB, textures and archive remain in the source workspace and are
excluded from the executor/publishing packages. See `THIRD-PARTY.txt`.
