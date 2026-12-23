-- Elevated Suzuka builder for Jakarta (place 14005966837).
-- Template: use suzuka-run.lua to load the builder and its separate JSON plan.
local Players = game:GetService("Players")
local ReplicatedStorage = game:GetService("ReplicatedStorage")
local RunService = game:GetService("RunService")
assert(RunService:IsClient(), "SuzukaBuilder must run on the client")
local TARGET_PLACE_ID = 14005966837
assert(game.PlaceId == TARGET_PLACE_ID, "Suzuka: join Jakarta (place 14005966837) before loading this builder")
local player = Players.LocalPlayer

-- Adjust before the first build, or through _G.SuzukaBuilder.Config.
local CONFIG = {
    CatalogName = nil, -- Auto-select a plain rectangular Part from the live manifest.
    Origin = nil, -- Map center at the asphalt surface. nil: grass beneath you.
    StartAt = "standing-point", -- Your standing point maps to the pit-straight start. "center": legacy centre placement.
    Altitude = 0,
    GroundY = nil, -- Optional top height of your existing grass platform.
    GroundClearance = 0.25, -- Slight lift above the existing grass plate.
    YawDegrees = 0,
    Scale = 1, -- Additional multiplier; the plan already uses the accepted vehicle scale.
    PlacementInterval = 0.10,
    PlacementTimeout = 10,
    StreamingTimeout = 5, -- Ask Roblox to stream distant placement areas when enabled.
    FollowBuild = true, -- Move your character near the active section while building.
    FollowDistance = 48,
    FollowHeight = 12,
    FollowSettleTime = 0.10,
    MaxObjects = 19999,
    ServerObjectLimit = 20000, -- Local count guard; Jakarta's server save cap is not established by the export.
    SaveObjectLimit = nil, -- Set only to a confirmed Jakarta save limit; includes other placed objects.
    ObjectCountMode = "server", -- UseModeratorCount(n) enables tracking from a known starting count.
    ApplyAppearance = true, -- Color/material controls require the game's Build Tools Plus access.
}
-- The launcher passes a workspace-relative path; paste mode passes JSON directly.
local dataPath, inlineJson, launchMode, checkpointPath = ...
local raw = inlineJson
if raw == nil then
    dataPath = dataPath or "Suzuka/suzuka-plan.json"
    assert(type(dataPath) == "string", "Suzuka: expected a workspace-relative plan path")
    assert(type(readfile) == "function", "Suzuka: readfile is required to load the local JSON plan.")
    local ok, result = pcall(readfile, dataPath)
    assert(ok, "Suzuka: cannot read " .. dataPath .. ". Copy the package's Suzuka folder into the executor workspace. " .. tostring(result))
    raw = result
end
assert(type(raw) == "string", "Suzuka: plan contents must be JSON text")
local decoded, document = pcall(function() return game:GetService("HttpService"):JSONDecode(raw) end)
assert(decoded and type(document) == "table", "Suzuka: invalid plan JSON: " .. tostring(document))
local meta = document.meta
local PLAN = document.parts
assert(type(meta) == "table" and meta.format == "suzuka-elevated-v1", "Suzuka: incompatible plan. Copy the matching ribbon builder and plan together.")
assert(type(meta.gameTarget) == "table" and meta.gameTarget.placeId == TARGET_PLACE_ID and meta.gameTarget.name == "Jakarta", "Suzuka: use the matching Jakarta plan and builder")
assert(type(PLAN) == "table" and #PLAN > 0 and #PLAN <= CONFIG.MaxObjects and meta.partCount == #PLAN, "Suzuka: invalid plan count or exceeded " .. CONFIG.MaxObjects .. "-object budget")
local function finite(n) return type(n) == "number" and n == n and math.abs(n) < math.huge end
local anchor = meta.placementAnchor
local HAS_PLACEMENT_ANCHOR = anchor ~= nil
local PLAN_ANCHOR = Vector3.new(0,0,0)
if anchor then
    assert(type(anchor) == "table" and type(anchor.position) == "table" and #anchor.position == 3, "Suzuka: invalid placement anchor")
    for _, n in ipairs(anchor.position) do assert(finite(n), "Suzuka: invalid placement anchor coordinates") end
    assert(anchor.position[2] == 0, "Suzuka: horizontal standing anchor must use the plan datum")
    PLAN_ANCHOR = Vector3.new(anchor.position[1],0,anchor.position[3])
end
local PALETTE = {}
assert(type(meta.palette) == "table" and #meta.palette > 0, "Suzuka: missing palette")
for i, entry in ipairs(meta.palette) do
    assert(type(entry) == "table" and type(entry.rgb) == "table" and #entry.rgb == 3, "Suzuka: invalid palette entry")
    for _, n in ipairs(entry.rgb) do assert(finite(n) and n >= 0 and n <= 255, "Suzuka: invalid palette color") end
    local material = type(entry.material) == "string" and Enum.Material[entry.material]
    assert(material, "Suzuka: unknown plan material")
    PALETTE[i] = {Color3.fromRGB(entry.rgb[1], entry.rgb[2], entry.rgb[3]), material}
end
for i, part in ipairs(PLAN) do
    assert(type(part) == "table" and #part == 13, "Suzuka: invalid ribbon part " .. i)
    for _, n in ipairs(part) do assert(finite(n), "Suzuka: invalid number in part " .. i) end
    for k = 4, 6 do assert(part[k] >= 0.001 and part[k] <= 2048, "Suzuka: invalid dimensions in part " .. i) end
    assert(part[7] % 1 == 0 and PALETTE[part[7]], "Suzuka: invalid palette index in part " .. i)
    local right, up = Vector3.new(part[8],part[9],part[10]), Vector3.new(part[11],part[12],part[13])
    assert(math.abs(right.Magnitude-1) < 0.002 and math.abs(up.Magnitude-1) < 0.002 and math.abs(right:Dot(up)) < 0.002 and up.Y > 0, "Suzuka: invalid orientation in part " .. i)
end
local NON_COLLIDING_INDICES, NON_COLLIDING = meta.nonCollidingPartIndices or {}, {}
assert(type(NON_COLLIDING_INDICES) == "table", "Suzuka: invalid collision assignments")
for _, index in ipairs(NON_COLLIDING_INDICES) do
    assert(finite(index) and index % 1 == 0 and index >= 0 and index < #PLAN and not NON_COLLIDING[index + 1], "Suzuka: invalid or duplicate collision index")
    NON_COLLIDING[index + 1] = true
end
local CATALOG_ROLES, PART_ROLE = meta.catalogRoles or {}, {}
assert(type(CATALOG_ROLES) == "table", "Suzuka: invalid catalog roles")
for roleIndex, role in ipairs(CATALOG_ROLES) do
    assert(type(role) == "table" and type(role.name) == "string" and #role.name > 0 and role.appearance == "color" and type(role.partIndices) == "table", "Suzuka: invalid catalog role")
    for _, index in ipairs(role.partIndices) do
        assert(finite(index) and index % 1 == 0 and index >= 0 and index < #PLAN and not PART_ROLE[index + 1], "Suzuka: invalid or duplicate catalog role index")
        PART_ROLE[index + 1] = roleIndex
    end
end
local bounds = meta.planBounds
assert(type(bounds) == "table" and type(bounds.min) == "table" and type(bounds.max) == "table" and #bounds.min == 3 and #bounds.max == 3, "Suzuka: missing plan bounds")
for k = 1, 3 do assert(finite(bounds.min[k]) and finite(bounds.max[k]) and bounds.min[k] <= bounds.max[k], "Suzuka: invalid plan bounds") end
local PLAN_BOUNDS = {Vector3.new(bounds.min[1], bounds.min[2], bounds.min[3]), Vector3.new(bounds.max[1], bounds.max[2], bounds.max[3])}
local restoredCheckpoint
if launchMode == "resume" then
    local ok, contents = pcall(readfile, checkpointPath or "Suzuka/suzuka-jakarta-checkpoint.json")
    if not ok and checkpointPath then ok, contents = pcall(readfile, "Suzuka/suzuka-jakarta-checkpoint.json") end
    assert(ok, "Suzuka: checkpoint is missing. Export it from the previous session first.")
    local decoded, saved = pcall(function() return game:GetService("HttpService"):JSONDecode(contents) end)
    assert(decoded and type(saved) == "table" and saved.format == "suzuka-checkpoint-v2", "Suzuka: use a Jakarta checkpoint; Jawa Timur checkpoints require their original loader")
    assert(saved.placeId == TARGET_PLACE_ID, "Suzuka: checkpoint belongs to a different map; start a fresh Jakarta build")
    if saved.saveObjectLimit ~= nil then assert(finite(saved.saveObjectLimit) and saved.saveObjectLimit >= 1 and saved.saveObjectLimit % 1 == 0, "Suzuka: invalid checkpoint save limit") end
    local checksum = 0
    for _, p in ipairs(PLAN) do for _, n in ipairs(p) do checksum = (checksum * 65599 + math.floor(n * 10000 + 0.5)) % 2147483647 end end
    assert(saved.count == #PLAN and saved.checksum == string.format("%.0f", checksum), "Suzuka: checkpoint belongs to different track geometry")
    local savedCollision = saved.nonCollidingPartIndices or {}
    assert(type(savedCollision) == "table" and #savedCollision == #NON_COLLIDING_INDICES, "Suzuka: checkpoint uses different surface collisions")
    for i, index in ipairs(NON_COLLIDING_INDICES) do assert(savedCollision[i] == index, "Suzuka: checkpoint uses different surface collisions") end
    assert(finite(saved.nextIndex) and saved.nextIndex % 1 == 0 and saved.nextIndex >= 1 and saved.nextIndex <= #PLAN + 1, "Suzuka: invalid checkpoint index")
    assert(type(saved.origin) == "table" and #saved.origin == 12 and finite(saved.scale) and saved.scale > 0, "Suzuka: invalid checkpoint transform")
    for _, n in ipairs(saved.origin) do assert(finite(n), "Suzuka: invalid checkpoint transform") end
    assert(type(saved.catalogName) == "string" and type(saved.applyAppearance) == "boolean", "Suzuka: invalid checkpoint catalog")
    local savedRoles = saved.catalogRoles or {}
    assert(type(savedRoles) == "table" and #savedRoles == #CATALOG_ROLES, "Suzuka: checkpoint uses different catalog roles")
    for i, role in ipairs(CATALOG_ROLES) do
        assert(type(savedRoles[i]) == "table" and savedRoles[i].name == role.name and savedRoles[i].appearance == role.appearance, "Suzuka: checkpoint uses a different road tile")
        local indices = savedRoles[i].partIndices
        assert(type(indices) == "table" and #indices == #role.partIndices, "Suzuka: checkpoint uses different road tile assignments")
        for k, index in ipairs(role.partIndices) do assert(indices[k] == index, "Suzuka: checkpoint uses different road tile assignments") end
    end
    CONFIG.Origin, CONFIG.Scale = CFrame.new(table.unpack(saved.origin)), saved.scale
    CONFIG.CatalogName, CONFIG.ApplyAppearance = saved.catalogName, saved.applyAppearance
    if saved.saveObjectLimit ~= nil then CONFIG.SaveObjectLimit = saved.saveObjectLimit end
    restoredCheckpoint = saved
end
raw, inlineJson, document = nil, nil, nil


local steps = {}
if meta.circuitDetails then
    local groups = meta.groups
    local stops = {}
    local function stop(name, last)
        assert(finite(last) and last % 1 == 0 and last > 0 and last <= #PLAN, "Suzuka: invalid step boundary")
        if not stops[last] then
            steps[#steps + 1] = {name=name, last=last}
            stops[last] = true
        end
    end
    stop("Roads + kerbs", groups.gravel[1])
    stop("Gravel + runoff", groups.barriers[1])
    stop("Walls + terrain", groups.pitBuildings[1])
    stop("Pit buildings", groups.grandstands[1])
    stop("Grandstands", groups.gridPaint[1])
    stop("Grid + gantry", groups.brakeBoards[1])
    stop("Braking boards", groups.wheel[1])
    stop("Ferris wheel", groups.groves[1])
    stop("Trees", #PLAN)
    for _, total in ipairs({9520, 9530}) do
        if total <= #PLAN + 1 then stop("Save test", total - 1) end
    end
    table.sort(steps, function(left, right) return left.last < right.last end)
end
local function nextStep(index)
    for number, step in ipairs(steps) do
        if index <= step.last then return number end
    end
    return #steps + 1
end

if _G.SuzukaBuilder then
    local previous = _G.SuzukaBuilder
    assert(not previous.Running and previous.State ~= "building", "Pause the previous build before loading this version")
    if previous.Unload then previous.Unload() else
        if previous.ClearPreview then previous.ClearPreview() end
        local gui = player:FindFirstChild("PlayerGui")
        local oldPanel = gui and gui:FindFirstChild("SuzukaBuilderPanel")
        if oldPanel then oldPanel:Destroy() end
        _G.SuzukaBuilder = nil
    end
end

local api = { Config = CONFIG, PlaceId = TARGET_PLACE_ID, Count = #PLAN, NextIndex = restoredCheckpoint and restoredCheckpoint.nextIndex or 1, Placed = {}, SentCount = 0, ReusedCount = 0, State = "ready", Phase = "ready" }
if restoredCheckpoint and restoredCheckpoint.staged and #steps > 0 then api.Step = nextStep(api.NextIndex) end
_G.SuzukaBuilder = api
local preview, manifest, selected, origin, buildScale, appearance, pending, savedCamera
local catalogCandidates, candidateIndex = {}, 0
local roleSelected = {}
local paused, previewing = false, false
local streamCenter, streamTask
local follower
local statusLabel, catalogButton
local updateControls
local owners, uuidOwners = {}, {}
local repairing = false
local trackedCount
local function status(message, quiet)
    if not quiet then print("[SuzukaBuilder] " .. message) end
    if statusLabel then statusLabel.Text = message end
end
local function remote(folder, name, class)
    local container = ReplicatedStorage:FindFirstChild("NetworkContainer")
    local collection = container and container:FindFirstChild(folder)
    local value = collection and collection:FindFirstChild(name)
    assert(value and value:IsA(class), "Missing game endpoint: " .. name .. ". Enable build tools first.")
    return value
end
local function hasPlus()
    local permanent, expiry = "BT_SubPermanent", "BT_SubExpiry"
    local modules = ReplicatedStorage:FindFirstChild("Modules")
    local source = modules and modules:FindFirstChild("BuildToolsSubConfig")
    if source then
        local ok, config = pcall(require, source)
        if ok and type(config) == "table" then
            permanent = config.PERMANENT_ATTRIBUTE or permanent
            expiry = config.ATTRIBUTE or expiry
        end
    end
    local untilTime = player:GetAttribute(expiry)
    return player:GetAttribute(permanent) == true or (type(untilTime) == "number" and os.time() < untilTime)
end
local function plainBlock(template)
    if not template or template.ClassName ~= "Part" or template.Shape ~= Enum.PartType.Block then return false end
    for _, child in ipairs(template:GetDescendants()) do
        if child:IsA("DataModelMesh") or child:IsA("Decal") or child:IsA("Texture") or child:IsA("SurfaceAppearance") or child:IsA("LuaSourceContainer") then return false end
    end
    return true
end
local function inspectCatalog()
    local endpoint = remote("RemoteFunctions", "GetCatalogManifest", "RemoteFunction")
    local done, ok, result = false, false, nil
    task.spawn(function()
        ok, result = pcall(function() return endpoint:InvokeServer() end)
        done = true
    end)
    local deadline = os.clock() + 12
    repeat task.wait(0.05) until done or os.clock() >= deadline
    assert(done and ok and type(result) == "table", "Catalog query failed or timed out; inspect game build tools")
    manifest = result
    local folder = ReplicatedStorage:FindFirstChild("PlacementObject")
    folder = folder and folder:FindFirstChild("Object")
    assert(folder, "ReplicatedStorage.PlacementObject.Object is missing")
    local candidates, plus = {}, hasPlus()
    for _, entry in ipairs(manifest) do
        if type(entry) == "table" and type(entry.name) == "string" and type(entry.guid) == "string" then
            local template = folder:FindFirstChild(entry.guid, true)
            if plainBlock(template) then
                print(string.format("[SuzukaBuilder] Block: %s | category=%s | plus=%s", entry.name, tostring(entry.category), tostring(entry.plus == true)))
                if not entry.plus or plus then table.insert(candidates, { entry = entry, template = template }) end
            end
        end
    end
    selected = nil
    table.sort(candidates, function(a, b) return a.entry.name < b.entry.name end)
    catalogCandidates = candidates
    api.CatalogCandidates = candidates
    if CONFIG.CatalogName then
        for _, candidate in ipairs(candidates) do if candidate.entry.name == CONFIG.CatalogName then selected = candidate end end
        assert(selected, "CatalogName must be an accessible plain rectangular Part; see printed candidates")
    else
        for _, preferred in ipairs({ "part", "block", "cube", "basic part", "basic block" }) do
            for _, candidate in ipairs(candidates) do
                if string.lower(candidate.entry.name) == preferred then selected = candidate; break end
            end
            if selected then break end
        end
        if not selected and #candidates > 0 then selected = candidates[1] end
    end
    assert(selected, "No accessible plain rectangular Part found; choose a different catalog name or inspect game access")
    roleSelected = {}
    for i, role in ipairs(CATALOG_ROLES) do
        for _, candidate in ipairs(candidates) do
            if candidate.entry.name == role.name then roleSelected[i] = candidate; break end
        end
        assert(roleSelected[i], "Required road tile " .. role.name .. " is missing, inaccessible, or is not a plain rectangular Part")
    end
    for i, candidate in ipairs(candidates) do if candidate == selected then candidateIndex = i end end
    if catalogButton then catalogButton.Text = "Block: " .. selected.entry.name .. "  >" end
    local roadInfo = #CATALOG_ROLES > 0 and (" Road: " .. CATALOG_ROLES[1].name .. ".") or ""
    status(string.format("%d parts. Catalog: %s.%s Appearance access: %s", #PLAN, selected.entry.name, roadInfo, plus and "yes" or "no"))
    return selected.entry.name, manifest
end
function api.Inspect()
    assert(not api.Running and not previewing, "Wait for the preview or pause the build before inspecting")
    return inspectCatalog()
end
function api.CycleCatalog()
    assert(not api.Running and not previewing and api.NextIndex == 1 and not pending, "Choose a catalog block before starting the build")
    if #catalogCandidates == 0 then api.Inspect(); return end
    candidateIndex = candidateIndex % #catalogCandidates + 1
    selected = catalogCandidates[candidateIndex]
    CONFIG.CatalogName = selected.entry.name
    if catalogButton then catalogButton.Text = "Block: " .. selected.entry.name .. "  >" end
    status(string.format("Catalog %d / %d: %s", candidateIndex, #catalogCandidates, selected.entry.name))
end
local function resolveOrigin()
    if CONFIG.Origin then
        assert(typeof(CONFIG.Origin) == "CFrame", "Origin must be a CFrame")
        return CONFIG.Origin
    end
    local character = player.Character
    local root = character and character:FindFirstChild("HumanoidRootPart")
    assert(root, "Spawn your character or set Config.Origin")
    local groundY = CONFIG.GroundY
    if groundY == nil then
        local params = RaycastParams.new()
        params.FilterType = Enum.RaycastFilterType.Exclude
        local excluded = { character }
        if preview then table.insert(excluded, preview) end
        params.FilterDescendantsInstances = excluded
        local hit = workspace:Raycast(root.Position, Vector3.new(0,-128,0), params)
        assert(hit, "Stand on the grass plate or set Config.GroundY; the elevated road needs a ground surface")
        groundY = hit.Position.Y
    end
    assert(type(groundY) == "number" and groundY == groundY and math.abs(groundY) < math.huge, "GroundY must be finite")
    assert(CONFIG.StartAt == "standing-point" or CONFIG.StartAt == "center", "StartAt must be standing-point or center")
    local frame = CFrame.new(root.Position.X, groundY + CONFIG.Altitude + CONFIG.GroundClearance, root.Position.Z) * CFrame.Angles(0, math.rad(CONFIG.YawDegrees), 0)
    if CONFIG.StartAt == "standing-point" then return frame * CFrame.new(PLAN_ANCHOR * -CONFIG.Scale) end
    return frame
end
local function geometry(index, cf, scale)
    local p = PLAN[index]
    local position = Vector3.new(p[1], p[2], p[3]) * scale
    local frame = CFrame.fromMatrix(position, Vector3.new(p[8],p[9],p[10]), Vector3.new(p[11],p[12],p[13]))
    return cf * frame, Vector3.new(p[4], p[5], p[6]) * scale, PALETTE[p[7]]
end
local function makeRequest(index, cf, scale, apply)
    local frame, size, style = geometry(index, cf, scale)
    local roleIndex = PART_ROLE[index]
    local candidate = roleIndex and assert(roleSelected[roleIndex], "Inspect the required road tile first") or selected
    local template = candidate.template
    -- Others75 receives the requested road colour while preserving its live
    -- material/variant. Other groups use the normal plain-block palette.
    local color = roleIndex and not apply and template.Color or style[1]
    local material = roleIndex and template.Material or style[2]
    local variant = roleIndex and (template.MaterialVariant or "") or ""
    return {index=index, name=candidate.entry.name, cf=frame, size=size,
        appearance=apply, verifyAppearance=apply or roleIndex ~= nil,
        color=color, material=material, materialVariant=variant,
        baseCatalogName=selected.entry.name, applyAppearance=apply,
        origin=cf, scale=scale, canCollide=not NON_COLLIDING[index]}
end
local function validate(scale)
    assert(type(scale) == "number" and scale > 0 and scale < math.huge, "Scale must be positive and finite")
    assert(#PLAN <= CONFIG.MaxObjects, "Plan exceeds Config.MaxObjects; regenerate with a smaller part budget")
    assert(CONFIG.PlacementInterval >= 0.05 and CONFIG.PlacementTimeout >= 1 and CONFIG.PlacementTimeout <= 60, "Use interval >= 0.05 and timeout between 1 and 60 seconds")
    assert(type(CONFIG.StreamingTimeout) == "number" and CONFIG.StreamingTimeout >= 1 and CONFIG.StreamingTimeout <= 20, "StreamingTimeout must be between 1 and 20 seconds")
    assert(type(CONFIG.FollowBuild) == "boolean", "FollowBuild must be true or false")
    if CONFIG.FollowBuild then
        assert(type(CONFIG.FollowDistance) == "number" and CONFIG.FollowDistance >= 20 and CONFIG.FollowDistance <= 128, "FollowDistance must be between 20 and 128 studs")
        assert(type(CONFIG.FollowHeight) == "number" and CONFIG.FollowHeight >= 8 and CONFIG.FollowHeight <= 32, "FollowHeight must be between 8 and 32 studs")
        assert(type(CONFIG.FollowSettleTime) == "number" and CONFIG.FollowSettleTime >= 0 and CONFIG.FollowSettleTime <= 2, "FollowSettleTime must be between 0 and 2 seconds")
    end
    for _, p in ipairs(PLAN) do for i = 4, 6 do assert(p[i] * scale >= 0.001 and p[i] * scale <= 2048, "Scaled part exceeds game client size limits") end end
end
local function releaseFollower()
    local held = follower
    follower = nil
    if not held then return end
    local ok, reason = pcall(function()
        if player.Character == held.character then held.character:PivotTo(held.start) end
    end)
    -- Restore anchoring even if the character was replaced or PivotTo failed.
    local released, detail = pcall(function() held.root.Anchored = held.anchored end)
    if not ok or not released then status("Character restore: " .. tostring(reason or detail)) end
end
local function followTarget(request)
    if not CONFIG.FollowBuild then return end
    local character = player.Character
    local root = character and character:FindFirstChild("HumanoidRootPart")
    assert(root, "Spawn your character before using FollowBuild")
    local humanoid = character:FindFirstChildOfClass("Humanoid")
    assert(not humanoid or (humanoid.Health > 0 and not humanoid.SeatPart), "Stand outside your vehicle before using FollowBuild")
    assert(not follower or follower.character == character, "Character changed; pause and resume the build")
    if not follower then
        follower = { character = character, root = root, start = character:GetPivot(), anchored = root.Anchored }
        root.Anchored = true
    end
    if (root.Position - request.cf.Position).Magnitude > CONFIG.FollowDistance then
        character:PivotTo(CFrame.new(request.cf.Position + Vector3.new(0, request.size.Y / 2 + CONFIG.FollowHeight, 0)))
        streamCenter = nil
        task.wait(CONFIG.FollowSettleTime)
    end
    request.characterDistance = (root.Position - request.cf.Position).Magnitude
end
function api.GetTarget(index)
    assert(not api.Running and not previewing, "Pause the build or wait for preview generation")
    index = index or api.NextIndex
    assert(type(index) == "number" and index % 1 == 0 and PLAN[index], "Invalid track part index")
    if not selected then api.Inspect() end
    validate(buildScale or CONFIG.Scale)
    origin = origin or resolveOrigin()
    buildScale = buildScale or CONFIG.Scale
    local apply = appearance
    if apply == nil then apply = CONFIG.ApplyAppearance end
    return makeRequest(index, origin, buildScale, apply)
end
function api.ClearPreview()
    assert(not previewing, "Wait for preview generation to finish")
    if preview then preview:Destroy(); preview = nil end
end
function api.RestoreCamera()
    local camera = workspace.CurrentCamera
    if camera and savedCamera then
        camera.CameraType, camera.CameraSubject, camera.CFrame = savedCamera.kind, savedCamera.subject, savedCamera.cf
    end
    savedCamera = nil
end
function api.ViewMap()
    local camera = workspace.CurrentCamera
    if not camera then return end
    origin = origin or resolveOrigin()
    buildScale = buildScale or CONFIG.Scale
    if not savedCamera then savedCamera = { kind = camera.CameraType, subject = camera.CameraSubject, cf = camera.CFrame } end
    local center = origin * CFrame.new((PLAN_BOUNDS[1] + PLAN_BOUNDS[2]) * (buildScale / 2))
    local size = (PLAN_BOUNDS[2] - PLAN_BOUNDS[1]) * buildScale
    local distance = math.max(size.X, size.Z) * 0.8
    camera.CameraType = Enum.CameraType.Scriptable
    camera.CFrame = CFrame.lookAt(center.Position + Vector3.new(distance, distance * 0.65, distance), center.Position)
    camera.Focus = center
end
function api.Preview()
    assert(not api.Running and not previewing, "Wait for the preview or pause the build before previewing")
    validate(CONFIG.Scale)
    api.ClearPreview()
    origin = origin or resolveOrigin()
    buildScale = buildScale or CONFIG.Scale
    local cf, scale = origin, buildScale
    preview = Instance.new("Folder")
    preview.Name = "SuzukaPreview_LOCAL"
    preview.Parent = workspace
    previewing = true
    local ok, reason = pcall(function()
    for i = 1, #PLAN do
        local part = Instance.new("Part")
        local target, size, style = geometry(i, cf, scale)
        part.Name = "SuzukaPreview"
        part.Anchored = true
        part.CanCollide = false
        part.CanTouch = false
        part.CanQuery = false
        part.Size = size
        part.CFrame = target
        part.Color = style[1]
        part.Material = style[2]
        local candidate = PART_ROLE[i] and roleSelected[PART_ROLE[i]]
        if candidate then part.Material, part.MaterialVariant = candidate.template.Material, candidate.template.MaterialVariant or "" end
        part.TopSurface = Enum.SurfaceType.Smooth
        part.BottomSurface = Enum.SurfaceType.Smooth
        part.Parent = preview
        if i % 100 == 0 then task.wait() end
    end
    if HAS_PLACEMENT_ANCHOR then
        local marker = Instance.new("Part")
        marker.Name = "StandingPoint_PREVIEW_ONLY"
        marker.Anchored, marker.CanCollide, marker.CanTouch, marker.CanQuery = true, false, false, false
        marker.Size = Vector3.new(8,4,8) * scale
        marker.CFrame = cf * CFrame.new((PLAN_ANCHOR + Vector3.new(0,2,0)) * scale)
        marker.Color, marker.Material = Color3.fromRGB(230,60,55), Enum.Material.SmoothPlastic
        marker.Parent = preview
    end
    end)
    previewing = false
    if not ok then api.ClearPreview(); error(reason, 0) end
    api.ViewMap()
    status(string.format("3D track preview: %d parts. Center: %.0f, %.0f, %.0f", #PLAN, cf.X, cf.Y, cf.Z))
    return preview
end
local UUID_PATTERN = "^" .. string.rep("%x",8) .. "%-" .. string.rep("%x",4) .. "%-" .. string.rep("%x",4) .. "%-" .. string.rep("%x",4) .. "%-" .. string.rep("%x",12) .. "$"
local function placedName(name, catalogName)
    if name == catalogName then return true end
    local id = name:match("^%{(.-)%}$") or name
    return #id == 36 and id:match(UUID_PATTERN) ~= nil
end
local function objectUuid(object)
    local id = object.Name:match("^%{(.-)%}$") or object.Name
    if #id == 36 and id:match(UUID_PATTERN) then return string.lower(id) end
end
local roadMeasurements = {confirmed=0,maxPositionErrorStuds=0,maxTopErrorStuds=0,maxCornerErrorStuds=0}
local function roadSurfaceError(object, request)
    local role = PART_ROLE[request.index]
    if not role or CATALOG_ROLES[role].name ~= "Others75" then return nil end
    local right, up = request.cf.RightVector, request.cf.UpVector
    local back = Vector3.new(right.Y*up.Z-right.Z*up.Y, right.Z*up.X-right.X*up.Z, right.X*up.Y-right.Y*up.X)
    local actualUp = object.CFrame.UpVector
    local centerDelta = (request.cf.Position - object.Position) + (up * (request.size.Y/2) - actualUp * (object.Size.Y/2))
    local midspanError = (math.abs(centerDelta:Dot(actualUp)) + math.abs(right:Dot(actualUp)) * (request.size.X/2)) / math.abs(actualUp.Y)
    local topError = midspanError + math.abs(back:Dot(actualUp) / actualUp.Y) * (request.size.Z/2)
    local actualRight = object.CFrame.RightVector
    local actualBack = Vector3.new(actualRight.Y*actualUp.Z-actualRight.Z*actualUp.Y, actualRight.Z*actualUp.X-actualRight.X*actualUp.Z, actualRight.X*actualUp.Y-actualRight.Y*actualUp.X)
    local widthDelta = right * (request.size.X/2) - actualRight * (object.Size.X/2)
    local lengthDelta = back * (request.size.Z/2) - actualBack * (object.Size.Z/2)
    local cornerMaximum = 0
    for _, side in ipairs({-1,1}) do for _, along in ipairs({-1,1}) do
        cornerMaximum = math.max(cornerMaximum, (centerDelta + widthDelta * side + lengthDelta * along).Magnitude)
    end end
    return topError, cornerMaximum, midspanError
end
local function roadSurfaceMatches(object,request,positionError,sizeError)
    local topError,cornerError,midspanError=roadSurfaceError(object,request)
    if not topError then return true end
    local scale=math.max(1,request.scale)
    if positionError>.01*scale or sizeError>.01*scale then return false,"road position/size exceeds the surface tolerance" end
    local heightLimit = .008 * scale
    local pitchAllowance = (request.size.Z/2) * .00004
    local endLimit = math.max(heightLimit, math.min(pitchAllowance, .02 * scale))
    if midspanError > heightLimit then return false,string.format("road midspan differs by %.5f studs (limit %.5f)",midspanError,heightLimit) end
    if topError > endLimit then return false,string.format("road top differs by %.5f studs (limit %.5f)",topError,endLimit) end
    if cornerError>.03*scale then return false,string.format("road corners differ by %.5f studs",cornerError) end
    return true
end
function api.SurfaceReport()
    return {confirmed=roadMeasurements.confirmed,maxPositionErrorStuds=roadMeasurements.maxPositionErrorStuds,
        maxTopErrorStuds=roadMeasurements.maxTopErrorStuds,maxCornerErrorStuds=roadMeasurements.maxCornerErrorStuds,worstIndex=roadMeasurements.worstIndex}
end

local function matches(object, request, reuse)
    local owner = owners[object] or uuidOwners[objectUuid(object)]
    if owner and owner ~= request.index then return false, "object is already assigned to part " .. owner end
    if object.ClassName ~= "Part" or object.Shape ~= Enum.PartType.Block then return false, "class/shape differs from the catalog block" end
    -- Live server placements use UUID names, rather than their catalog labels.
    if not placedName(object.Name, request.name) then return false, "unrecognized name=" .. object.Name end
    local positionError = (object.Position - request.cf.Position).Magnitude
    -- Existing objects need a close geometric match: nearby short kerbs/paint
    -- are separate plan parts, even inside the replication tolerance.
    if positionError > (reuse and 0.01 or 0.25) then return false, string.format("position differs by %.3f studs", positionError) end
    local sizeError = (object.Size - request.size).Magnitude
    if sizeError > (reuse and 0.01 or 0.05) then return false, string.format("size differs by %.3f studs", sizeError) end
    if object.CFrame.RightVector:Dot(request.cf.RightVector) < 0.999 or object.CFrame.UpVector:Dot(request.cf.UpVector) < 0.999 then return false, "rotation/slope differs" end
    local surfaceOk,surfaceReason=roadSurfaceMatches(object,request,positionError,sizeError)
    if not surfaceOk then return false,surfaceReason end
    if request.verifyAppearance then
        local actual, expected = object.Color, request.color
        local difference = Vector3.new(actual.R - expected.R, actual.G - expected.G, actual.B - expected.B).Magnitude
        if difference > 0.03 then return false, string.format("color differs by %.3f", difference) end
        if object.Material ~= request.material then return false, "material=" .. tostring(object.Material) .. " (expected " .. tostring(request.material) .. ")" end
        if (object.MaterialVariant or "") ~= request.materialVariant then return false, "material variant differs" end
    end
    if object.CanCollide ~= request.canCollide then return false, "CanCollide differs (expected " .. tostring(request.canCollide) .. ")" end
    if not object.Anchored then return false, "Anchored=false" end
    return true
end
local function requestStream(request, force)
    request.streaming = workspace.StreamingEnabled == true
    if not request.streaming then return end
    if CONFIG.FollowBuild then
        request.streamSkipped = "character follow"
        return
    end
    if not force and streamCenter and (streamCenter - request.cf.Position).Magnitude < 48 then return end
    if streamTask and not streamTask.done then
        request.streamError = "Previous streaming call is still running; continued without another call"
        return
    end
    local attempt = { done = false }
    streamTask = attempt
    request.streamWaiting = true
    task.spawn(function()
        attempt.ok, attempt.reason = pcall(function() player:RequestStreamAroundAsync(request.cf.Position, CONFIG.StreamingTimeout) end)
        attempt.done = true
    end)
    local deadline = os.clock() + CONFIG.StreamingTimeout
    while not attempt.done and not paused and os.clock() < deadline do task.wait(0.05) end
    request.streamWaiting = false
    request.streamRequested = attempt.done and attempt.ok == true
    if request.streamRequested then
        streamCenter = request.cf.Position
    else
        request.streamError = attempt.done and tostring(attempt.reason) or "Streaming wait expired; continued to placement confirmation"
    end
end
local function failureDetail(request)
    local nearest, distance
    for _, object in ipairs(request.observed or {}) do
        if object:IsA("BasePart") then
            local delta = (object.Position - request.cf.Position).Magnitude
            if not distance or delta < distance then nearest, distance = object, delta end
        end
    end
    if nearest then
        local _, reason = matches(nearest, request)
        return "Observed new Part: " .. (reason or "matches now; use Resume to reconcile")
    end
    return string.format("%d new children observed; streaming=%s. Run the diagnostic script.", #(request.observed or {}), tostring(request.streaming))
end
function api.RequestDiagnostics()
    -- Read-only snapshot of the request; this never places or retries an object.
    return pending or api.LastRequest
end
local function findPlacement(folder, request)
    local found
    for _, object in ipairs(folder:GetChildren()) do
        if matches(object, request, true) then
            if found then return nil, "Multiple matching objects; placement ownership is ambiguous" end
            found = object
        end
    end
    return found
end
local function record(object, index, sent)
    local owner = owners[object] or uuidOwners[objectUuid(object)]
    assert(not owner or owner == index, "One server object cannot confirm two plan parts")
    owners[object] = index
    local uuid = objectUuid(object)
    if uuid then uuidOwners[uuid] = index end
    local measurementRequest = makeRequest(index, origin, buildScale, appearance)
    local topError,cornerError = roadSurfaceError(object, measurementRequest)
    if topError then
        roadMeasurements.confirmed=roadMeasurements.confirmed+1
        roadMeasurements.maxPositionErrorStuds=math.max(roadMeasurements.maxPositionErrorStuds,(object.Position-measurementRequest.cf.Position).Magnitude)
        roadMeasurements.maxCornerErrorStuds=math.max(roadMeasurements.maxCornerErrorStuds,cornerError)
        if topError>=roadMeasurements.maxTopErrorStuds then roadMeasurements.maxTopErrorStuds,roadMeasurements.worstIndex=topError,index end
    end
    api.Placed[index] = object
    if sent then
        api.SentCount = api.SentCount + 1
        if api.ExpectedObjectCount then api.ExpectedObjectCount = api.ExpectedObjectCount + 1 end
        if trackedCount then trackedCount = trackedCount + 1 end
    else api.ReusedCount = api.ReusedCount + 1 end
    api.NextIndex = index + 1
    pending = nil
end
local function queryServerCount()
    local saver = remote("RemoteFunctions", "BuildSaver", "RemoteFunction")
    local done, result, queryOk = false, nil, false
    task.spawn(function() queryOk, result = pcall(function() return saver:InvokeServer("GetPlacedAmount") end); done = true end)
    local deadline = os.clock() + 12
    repeat task.wait(0.05) until done or os.clock() >= deadline
    assert(done and queryOk and type(result) == "number" and result >= 0 and result < math.huge and result % 1 == 0,
        "Jakarta save-count query failed (" .. (done and tostring(result) or "timed out") .. "). Moderator build access may not include this save query. On a fresh server with only the original grass plate, run _G.SuzukaBuilder.UseModeratorCount(1), then Build / Resume. Otherwise ask the owner for the current count.")
    api.ServerCount = result
    return result
end
function api.UseModeratorCount(existingCount)
    assert(not api.Running and not previewing and not pending, "Pause and reconcile any pending placement before changing count mode")
    assert(api.ExpectedObjectCount == nil, "Choose count mode before the first build or after loading a checkpoint")
    assert(type(existingCount) == "number" and existingCount >= 0 and existingCount < math.huge and existingCount % 1 == 0, "Supply the known current object count; 1 means only the original grass plate")
    local folder = assert(workspace:FindFirstChild("EditableBuilds"), "Enable build tools first")
    assert(existingCount >= #folder:GetChildren() and existingCount >= api.NextIndex - 1, "The supplied count is below the visible objects or checkpoint progress")
    trackedCount, CONFIG.ObjectCountMode = existingCount, "moderator"
    api.ServerCount = nil
    status("Moderator mode: starting with " .. existingCount .. " known objects. Confirmed placements are tracked; the owner must verify the total and save.")
end
local function queryObjectCount()
    assert(CONFIG.ObjectCountMode == "server" or CONFIG.ObjectCountMode == "moderator", "ObjectCountMode must be server or moderator")
    if CONFIG.ObjectCountMode == "server" then return queryServerCount(), true end
    assert(trackedCount ~= nil, "Run UseModeratorCount with the known current object count first")
    local folder = assert(workspace:FindFirstChild("EditableBuilds"), "EditableBuilds is missing")
    assert(#folder:GetChildren() <= trackedCount, "More objects are visible than the tracked total; ask the owner to check the build")
    return trackedCount, false
end
local function countReport(count, authoritative)
    local report = {objectCount=count, authoritative=authoritative,
        serverCount=authoritative and count or nil, expectedObjectCount=api.ExpectedObjectCount,
        expectedServerCount=api.ExpectedObjectCount,
        confirmedPlanParts=api.NextIndex-1, planParts=#PLAN, sentCount=api.SentCount, reusedCount=api.ReusedCount}
    report.matches = report.expectedObjectCount ~= nil and count == report.expectedObjectCount
    api.LastCountReport = report
    return report
end
function api.VerifyServerCount()
    assert(not api.Running and not previewing, "Pause the build before checking its server count")
    return countReport(queryServerCount(), true)
end
function api.VerifyObjectCount()
    assert(not api.Running and not previewing, "Pause the build before checking its object count")
    return countReport(queryObjectCount())
end
function api.Pause()
    if not api.Running then return end
    paused = true
    status("Pausing after the current placement resolves")
end
local function build(number)
    local step = steps[number]
    local stopAt = step and step.last or #PLAN
    assert(not ((_G.SepangBuilder and _G.SepangBuilder.State == "building") or (_G.SepangFlatBuilder and _G.SepangFlatBuilder.State == "building")), "Pause the Sepang builder before building Suzuka")
    if api.NextIndex > #PLAN and not step then
        local report = countReport(queryObjectCount())
        assert(report.matches, "Object count changed after completion; run diagnose before saving")
        status("Build already complete; " .. (report.authoritative and "server count verified: " or "tracked total (owner verification required): ") .. report.objectCount)
        return
    end
    assert(not ((_G.MonzaBuilder and _G.MonzaBuilder.State == "building") or (_G.MonzaTerrainBuilder and _G.MonzaTerrainBuilder.State == "building")), "Pause the Monza builder before building Suzuka")
    local folder = workspace:FindFirstChild("EditableBuilds")
    assert(folder, "EditableBuilds is missing; enable build tools")
    local gui = player:FindFirstChild("PlayerGui")
    assert(gui and gui:FindFirstChild("AdvanceBuildTools"), "Enable the game's build tools before building")
    if not selected then inspectCatalog() end
    if appearance == true or (appearance == nil and CONFIG.ApplyAppearance) then assert(hasPlus(), "The game's color/material controls require Build Tools Plus. Use that access, or set ApplyAppearance=false for template appearance.") end
    validate(buildScale or CONFIG.Scale)
    local endpoint = remote("RemoteEvents", "PlacementSystem", "RemoteEvent")
    origin = origin or resolveOrigin()
    buildScale = buildScale or CONFIG.Scale
    if appearance == nil then appearance = CONFIG.ApplyAppearance end
    if pending then
        local moved, object, reason = pcall(function()
            followTarget(pending)
            requestStream(pending, true)
            return findPlacement(folder, pending)
        end)
        releaseFollower()
        assert(moved, object)
        assert(object, reason or ("Previous request is unconfirmed. " .. failureDetail(pending) .. " No duplicate sent."))
        record(object, pending.index, true)
    end
    -- Jakarta's save UI queries the server count, including objects streamed out locally.
    local currentCount = queryObjectCount()
    assert(not api.ExpectedObjectCount or currentCount == api.ExpectedObjectCount, "Object count changed since the previous pause; run diagnose before resuming")
    if step then
        assert(currentCount == api.NextIndex, string.format("Step %d needs %d objects (one grass plate + confirmed parts), found %d. Use a fresh test build or load the matching save.", number, api.NextIndex, currentCount))
        api.Step = number
        updateControls()
    end
    api.ExpectedObjectCount = currentCount
    local remainingCount = stopAt - api.NextIndex + 1
    if restoredCheckpoint then
        assert(currentCount >= api.NextIndex - 1, "Load your saved partial build before resuming this checkpoint")
    end
    if not repairing then assert(currentCount + remainingCount <= CONFIG.ServerObjectLimit, string.format("%d existing + %d remaining exceeds the %d object limit; use Repair to inspect an existing matching build", currentCount, remainingCount, CONFIG.ServerObjectLimit)) end
    if CONFIG.SaveObjectLimit ~= nil then
        assert(type(CONFIG.SaveObjectLimit) == "number" and CONFIG.SaveObjectLimit >= 1 and CONFIG.SaveObjectLimit < math.huge and CONFIG.SaveObjectLimit % 1 == 0, "SaveObjectLimit must be a confirmed positive integer")
        if not repairing then assert(currentCount + remainingCount <= CONFIG.SaveObjectLimit, string.format("%d existing + %d remaining exceeds the confirmed Jakarta save limit of %d", currentCount, remainingCount, CONFIG.SaveObjectLimit)) end
    end
    api.ClearPreview()
    api.State = "building"
    -- Index confirmed/pre-existing objects once. New requests wait only on newly added
    -- children instead of repeatedly scanning thousands of unrelated objects.
    local buckets = {}
    local function bucketKey(position)
        return string.format("%d:%d:%d", math.floor(position.X), math.floor(position.Y), math.floor(position.Z))
    end
    local function indexObject(object)
        if not object:IsA("BasePart") then return end
        local key = bucketKey(object.Position)
        buckets[key] = buckets[key] or {}
        table.insert(buckets[key], object)
    end
    for _, object in ipairs(folder:GetChildren()) do indexObject(object) end
    local function indexedMatch(request)
        local pos, found = request.cf.Position, nil
        for x = -1, 1 do for y = -1, 1 do for z = -1, 1 do
            local key = bucketKey(pos + Vector3.new(x, y, z))
            for _, object in ipairs(buckets[key] or {}) do
                if object.Parent == folder and matches(object, request, true) then
                    if found and found ~= object then return nil, "Multiple matching objects; placement ownership is ambiguous" end
                    found = object
                end
            end
        end end end
        return found
    end
    local connection, streamConnection
    local ok, reason = pcall(function()
        streamConnection = folder.ChildAdded:Connect(indexObject)
        while api.NextIndex <= stopAt and not paused do
            local index = api.NextIndex
            local request = makeRequest(index, origin, buildScale, appearance)
            api.LastRequest = request
            api.Phase = "moving"
            if CONFIG.FollowBuild then status(string.format("Confirmed %d / %d; moving near part %d", index - 1, #PLAN, index), true) end
            followTarget(request)
            api.Phase = "streaming"
            if not CONFIG.FollowBuild and workspace.StreamingEnabled then status(string.format("Confirmed %d / %d; streaming part %d (bounded wait)", index - 1, #PLAN, index), true) end
            requestStream(request)
            if paused then break end
            api.Phase = "checking"
            local already, duplicateReason = indexedMatch(request)
            assert(not duplicateReason, duplicateReason)
            if already then
                -- A confirmed matching part can be reused after reloading the script.
                record(already, index)
            else
                assert(api.ExpectedObjectCount + 1 <= CONFIG.ServerObjectLimit, "The next missing part would exceed the local server object guard")
                assert(not CONFIG.SaveObjectLimit or api.ExpectedObjectCount + 1 <= CONFIG.SaveObjectLimit, "The next missing part would exceed the confirmed save object limit")
                pending = request
                local started = os.clock()
                local candidates = {}
                request.observed = candidates
                request.beforeCount = #folder:GetChildren()
                connection = folder.ChildAdded:Connect(function(object) table.insert(candidates, object) end)
                api.Phase = "confirming"
                status(string.format("Confirmed %d / %d; confirming part %d", index - 1, #PLAN, index), true)
                endpoint:FireServer(request.name, request.cf, request.size, 0, request.appearance and request.color or nil, request.appearance and request.material or nil, request.appearance and request.materialVariant or nil, request.canCollide)
                local object, refreshed
                local deadline = started + CONFIG.PlacementTimeout
                repeat
                    task.wait(0.05)
                    for _, candidate in ipairs(candidates) do
                        if candidate.Parent == folder and matches(candidate, request) then
                            assert(not object or object == candidate, "Multiple matching objects; placement ownership is ambiguous")
                            object = candidate
                        end
                    end
                    if not object and os.clock() >= deadline and request.streaming and not refreshed then
                        -- Refresh the exact target before concluding that its result is
                        -- missing. This only streams/reconciles; it sends no new placement.
                        refreshed = true
                        requestStream(request, true)
                        deadline = os.clock() + CONFIG.StreamingTimeout
                    end
                until object or os.clock() >= deadline
                connection:Disconnect()
                connection = nil
                -- A final scan catches replication that raced ChildAdded/property updates.
                if not object then object, duplicateReason = findPlacement(folder, request) end
                assert(not duplicateReason, duplicateReason)
                assert(object, string.format("Unconfirmed part %d. %s No automatic retry.", index, failureDetail(request)))
                indexObject(object)
                record(object, index, true)
                local remaining = CONFIG.PlacementInterval - (os.clock() - started)
                if remaining > 0 then task.wait(remaining) end
            end
            if index == 1 or index % 25 == 0 then status(string.format("Confirmed %d / %d parts", index, #PLAN)) end
        end
        api.Phase = "checking object count"
        local objectCount = queryObjectCount()
        if objectCount ~= api.ExpectedObjectCount then
            task.wait(0.5)
            objectCount = queryObjectCount()
        end
        assert(objectCount == api.ExpectedObjectCount, string.format("Object count mismatch: expected %d, got %d. Run diagnose before saving.", api.ExpectedObjectCount, objectCount))
        assert(not step or objectCount == api.NextIndex, "Step count differs from one grass plate plus confirmed parts. Check the build before saving.")
    end)
    if connection then connection:Disconnect() end
    if streamConnection then streamConnection:Disconnect() end
    releaseFollower()
    api.State = not ok and "unconfirmed" or (api.NextIndex > #PLAN and "complete" or "paused")
    api.Phase = api.State
    if not ok then error(reason, 0) end
    local countDetail = CONFIG.ObjectCountMode == "server" and (api.ServerCount .. " server objects verified") or (trackedCount .. " objects tracked; owner verification required")
    if step then
        if api.NextIndex > stopAt then
            api.Step = number + 1
            status(string.format("Step %d/%d done: %s. Save manually in a spare slot.%s", number, #steps, countDetail, number < #steps and " Continue only after success." or ""))
        else
            status(string.format("Paused at %d/%d parts; %s. Press Step %d to resume.", api.NextIndex - 1, stopAt, countDetail, number))
        end
        return
    end
    status(api.State == "complete" and string.format("Complete: %d track parts; %s. Save through the owner's build-slot UI.", #PLAN, countDetail) or string.format("Paused at %d / %d; %s; Build / Resume continues", api.NextIndex - 1, #PLAN, countDetail))
end
local function startBuild(number)
    assert(not api.Running and not previewing, "Wait for the current build or preview to stop")
    assert(not api.Step or number, "Use the numbered step button to continue this test")
    api.Running, paused = true, false
    updateControls()
    local ok, reason = pcall(build, number)
    api.Running = false
    updateControls()
    if not ok then error(reason, 0) end
end
function api.Build()
    return startBuild(nil)
end
function api.BuildStep()
    assert(#steps > 0 and not repairing, "Steps require the full Suzuka plan outside repair mode")
    local number = api.Step or nextStep(api.NextIndex)
    assert(steps[number], "All steps complete. Save manually.")
    return startBuild(number)
end
function api.Repair()
    assert(not api.Running and not previewing, "Pause the build before repairing")
    assert(not api.Step, "Repair is unavailable during a stepped build")
    assert(not pending, "Reconcile the pending placement before repairing; no uncertain request will be resent")
    -- A matching checkpoint supplies the original transform. Inspect every
    -- index again, including the prefix the old matcher incorrectly skipped.
    origin = origin or CONFIG.Origin
    assert(origin, "Load a matching checkpoint first, or set Config.Origin to the original map transform")
    restoredCheckpoint = nil
    repairing = true
    owners, uuidOwners, api.Placed = {}, {}, {}
    api.NextIndex, api.SentCount, api.ReusedCount, api.ExpectedObjectCount = 1, 0, 0, nil
    status("Repair: inspecting every track part at the original transform; only missing parts will be placed")
    return api.Build()
end

local screen = Instance.new("ScreenGui")
screen.Name = "SuzukaBuilderPanel"
screen.ResetOnSpawn = false
screen.Parent = player:WaitForChild("PlayerGui")
local panel = Instance.new("Frame")
panel.Size = UDim2.fromOffset(330, 401)
panel.Position = UDim2.new(0, 18, 0.5, -200)
panel.BackgroundColor3 = Color3.fromRGB(24, 28, 35)
panel.Parent = screen
local title = Instance.new("TextLabel")
title.Size = UDim2.new(1, -24, 0, 30)
title.Position = UDim2.fromOffset(12, 4)
title.BackgroundTransparency = 1
title.Text = "SUZUKA BUILDER"
title.TextColor3 = Color3.fromRGB(240, 240, 240)
title.Font = Enum.Font.GothamBold
title.TextSize = 18
title.Parent = panel
statusLabel = Instance.new("TextLabel")
statusLabel.Size = UDim2.new(1, -24, 0, 64)
statusLabel.Position = UDim2.fromOffset(12, 34)
statusLabel.BackgroundTransparency = 1
statusLabel.TextColor3 = Color3.fromRGB(195, 205, 215)
statusLabel.Font = Enum.Font.Gotham
statusLabel.TextSize = 13
statusLabel.TextWrapped = true
statusLabel.Parent = panel
local function button(text, x, y, callback)
    local control = Instance.new("TextButton")
    control.Size = UDim2.fromOffset(146, 38)
    control.Position = UDim2.fromOffset(x, y)
    control.BackgroundColor3 = Color3.fromRGB(50, 67, 86)
    control.TextColor3 = Color3.new(1, 1, 1)
    control.Font = Enum.Font.GothamMedium
    control.TextSize = 13
    control.Text = text
    control.Parent = panel
    local running = false
    control.Activated:Connect(function()
        if running then return end
        running = true
        local ok, reason = pcall(callback)
        running = false
        if not ok then status(tostring(reason)) end
    end)
    return control
end
catalogButton = button("Choose block  >", 12, 100, api.CycleCatalog)
catalogButton.Size = UDim2.fromOffset(306, 32)
button("Inspect catalog", 12, 138, api.Inspect)
button("3D preview", 172, 138, api.Preview)
local stepButton = button("", 12, 182, api.BuildStep)
stepButton.Size = UDim2.fromOffset(306, 38)
stepButton.TextWrapped = true
local buildButton = button("Build / Resume", 12, 226, api.Build)
local pauseButton = button("Pause", 172, 226, api.Pause)
button("View map", 12, 270, api.ViewMap)
button("Back camera", 172, 270, api.RestoreCamera)
button("Clear preview", 12, 314, api.ClearPreview)
button("Hide panel", 172, 314, function() screen.Enabled = false end)
local repairButton = button("Repair missing parts", 12, 358, api.Repair)
local countButton = button("Check server count", 172, 358, function()
    local report = api.VerifyServerCount()
    status(string.format("Save UI objects: %d; expected: %s; %s", report.serverCount, tostring(report.expectedServerCount or "unknown"), report.matches and "count verified" or "run diagnose"))
end)
updateControls = function()
    stepButton.Visible = #steps > 0 and not repairing
    if not stepButton.Visible then return end
    local staged = api.Step ~= nil
    local number = api.Step or nextStep(api.NextIndex)
    local step = steps[number]
    local previousEnd = number > 1 and steps[number - 1].last or 0
    local atStop = staged and previousEnd > 0 and api.NextIndex == previousEnd + 1
    local recheck = step and api.NextIndex > step.last
    local prefix = recheck and "Recheck " or (atStop and "If saved: " or (api.NextIndex > previousEnd + 1 and "Resume " or ""))
    stepButton.Text = step and string.format("%sStep %d/%d: %s  |  %d", prefix, number, #steps, step.name, step.last + 1) or "All parts placed - save manually"
    stepButton.Active = step ~= nil and not api.Running
    stepButton.AutoButtonColor = stepButton.Active
    stepButton.BackgroundColor3 = atStop and Color3.fromRGB(135, 82, 16) or Color3.fromRGB(12, 105, 92)
    buildButton.Text = api.NextIndex > 1 and "Resume all" or "Build all"
    buildButton.Visible, repairButton.Visible = not staged, not staged
    local left, width = staged and 12 or 172, staged and 306 or 146
    pauseButton.Position, pauseButton.Size = UDim2.fromOffset(left, 226), UDim2.fromOffset(width, 38)
    countButton.Position, countButton.Size = UDim2.fromOffset(left, 358), UDim2.fromOffset(width, 38)
end
updateControls()
function api.Show() screen.Enabled = true end
function api.Unload()
    assert(not api.Running and not previewing, "Pause the build or wait for preview generation before unloading")
    api.ClearPreview()
    api.RestoreCamera()
    releaseFollower()
    screen:Destroy()
    _G.SuzukaBuilder = nil
end
if restoredCheckpoint then
    status(string.format("Checkpoint: %d parts. Load the matching saved build, inspect, then %s.", api.NextIndex - 1, api.Step and "use the step button" or "resume"))
elseif #steps > 0 then
    status("Inspect and preview first. For manual save tests, start Step 1 with one grass plate. Build all skips the stops.")
else
    status(string.format("Jakarta Suzuka: %d / %d objects. Inspect, preview, then Build. Lowest surfaces clear the grass; elevation and low kerbs are retained.", #PLAN, CONFIG.MaxObjects))
end
return api
