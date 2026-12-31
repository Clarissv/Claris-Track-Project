-- One fresh-build entry point for the circuit, barriers and native vegetation.
local mode = (...)
local autoSave = mode ~= "nosave"
local slot = autoSave and tonumber(mode) or nil
assert(not autoSave or slot and slot >= 1 and slot <= 4 and slot % 1 == 0, "Choose save slot 1 to 4, or nosave")
assert(game.PlaceId == 14005966837 and game:GetService("RunService"):IsClient(), "Run in Jakarta with Build Tools enabled")
if _G.SepangFullBuild then
    assert((_G.SepangFullBuild.AutoSaveEnabled ~= false) == autoSave, "The existing full build uses a different save mode; keep its current loader and panel")
    assert(_G.SepangFullBuild.Slot==slot,"Keep the save slot chosen for the existing build")
    _G.SepangFullBuild.Show()
    return _G.SepangFullBuild
end
assert(not _G.SepangFullBuilder and not _G.SepangFullBarriersBuilder, "This entry point starts a fresh build. Keep an existing builder and use its Build / Resume panel.")
local TOTAL_OBJECTS = 9150
-- Shared by the full-build preflight and the standalone scenery loader.
-- Only the named vegetation roles may use mesh or model geometry.
local VEGETATION = {Others97=true,Others106=true,Others108=true,Others107=true}
local function vegetationTemplate(template)
    if not template or template.Archivable == false then return false end
    local model = template:IsA("Model")
    if not model and not template:IsA("BasePart") then return false end
    local count = 0
    for _, child in ipairs(template:GetDescendants()) do
        if child:IsA("LuaSourceContainer") then return false end
        if child:IsA("BasePart") then
            if not model then return false end
            count = count + 1
        end
    end
    if not model then return true end
    if count == 0 or template:GetScale() <= 0 then return false end
    local _, size = template:GetBoundingBox()
    return math.min(size.X,size.Y,size.Z) > 0
end

-- BEGIN PACKAGE INPUTS
local ROAD_BASE = "https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/sepang/full/releases/6bb7f750bc0f62a74865/"
local BARRIER_BASE = "https://raw.githubusercontent.com/Clarissv/Claris-Track-Project/main/sepang/full/barriers/releases/d389a859b56e5c9dad31/"
local function download(base, name)
    local done, ok, body = false, false, nil
    task.spawn(function() ok,body=pcall(function() return game:HttpGet(base..name) end);done=true end)
    local deadline=os.clock()+60
    while not done and os.clock()<deadline do task.wait(.05) end
    assert(done and ok and type(body)=="string" and #body>0,"Could not download "..name..": "..tostring(body))
    return body
end
local function compile(base, name)
    local fn,err=loadstring(download(base,name),"@"..base..name)
    assert(type(fn)=="function","Could not compile "..name..": "..tostring(err))
    return fn
end
-- Resolve both immutable packages and required catalog assets before placing.
local roadRun,barrierRun=compile(ROAD_BASE,"sepang-builder.lua"),compile(BARRIER_BASE,"sepang-builder.lua")
local roadPlan,barrierPlan=download(ROAD_BASE,"runtime-plan.json"),download(BARRIER_BASE,"runtime-plan.json")
-- END PACKAGE INPUTS
local storage=game:GetService("ReplicatedStorage")
local player=game:GetService("Players").LocalPlayer
local network=assert(storage:FindFirstChild("NetworkContainer"),"Enable Build Tools first")
local functions=assert(network:FindFirstChild("RemoteFunctions"),"Enable Build Tools first")
local counter=assert(functions:FindFirstChild("BuildSaver"),"Build count endpoint is missing")
assert(workspace:FindFirstChild("EditableBuilds") and counter:InvokeServer("GetPlacedAmount")==1,"Start in a fresh build with only the original grass plate")
if autoSave then
    local shared=storage:FindFirstChild("Shared")
    local owner=shared and shared:FindFirstChild("ServerOwner")
    assert(owner and owner.Value==player.UserId,"Only the server owner can run slot autosaves; use nosave when building for a friend")
end
local objects=storage:FindFirstChild("PlacementObject")
objects=objects and objects:FindFirstChild("Object")
assert(objects,"Catalog templates are missing")
local catalog=assert(functions:FindFirstChild("GetCatalogManifest"),"Catalog query is missing"):InvokeServer()
local required={Others75=false,Others68=false}
for name in pairs(VEGETATION) do required[name]=false end
for _,entry in ipairs(catalog) do
    if required[entry.name]~=nil then
        local template=objects:FindFirstChild(entry.guid,true)
        assert(template,"Missing native template: "..entry.name)
        if VEGETATION[entry.name] then
            assert(vegetationTemplate(template),"Unsupported native vegetation: "..entry.name)
        else
            assert(template.ClassName=="Part" and template.Shape==Enum.PartType.Block,"Expected rectangular catalog Part: "..entry.name)
        end
        required[entry.name]=true
    end
end
for name,present in pairs(required) do assert(present,"Required catalog is unavailable: "..name) end
local api={Stage="road",State="ready",Slot=slot,AutoSaveEnabled=autoSave,TotalObjects=TOTAL_OBJECTS,Running=false}
_G.SepangFullBuild=api
local heartbeat
function api.Show() if api.Active then api.Active.Show() end end
function api.Pause() if api.Active then api.Active.Pause() end end
local function stageConfirmed(builder)
    if builder.State~="complete" or builder.NextIndex~=builder.Count+1 then return false end
    if not autoSave then return true end
    return builder.AutoSave and
        builder.AutoSave.lastSuccess and builder.AutoSave.lastSuccess.confirmedPlanParts==builder.Count and
        builder.AutoSave.lastSuccess.objectCount==builder.ExpectedServerCount
end
function api.Resume()
    if api.Running or api.State=="complete" then api.Show();return api end
    api.Running,api.HandoffFailure,api.Error=true,nil,nil
    task.spawn(function()
        local ok,reason=pcall(function()
            while true do
                if not api.Active then
                    print("[Sepang International Circuit full build] Starting road and terrain. "..(autoSave and "Slot "..slot.." autosaves enabled." or "Automatic saves disabled."))
                    api.Active=roadRun(nil,roadPlan)
                    if autoSave then api.Active.EnableAutoSave(slot) end
                end
                local active=api.Active
                if active.State~="complete" then
                    api.State="building"
                    active.Build()
                end
                api.State=active.State
                if active.State~="complete" then return end -- Pause or failure: no automatic resend.
                assert(stageConfirmed(active),autoSave and "The current stage needs a confirmed final autosave before continuing" or "The current stage needs all placements confirmed before continuing")
                assert(active.VerifyServerCount().matches,"Stage/server object count mismatch")
                if api.Stage=="barriers" then
                    assert(active.ExpectedServerCount==TOTAL_OBJECTS,"Final full-build object count differs")
                    api.State="complete"
                    if heartbeat then heartbeat:Disconnect() end
                    print("[Sepang International Circuit full build] DONE: "..TOTAL_OBJECTS.." objects. "..(autoSave and "Circuit, barriers and vegetation saved to slot "..slot.."." or "Build complete. Ask the server owner to save through the build-slot UI."))
                    return
                end
                print("[Sepang International Circuit full build] "..(autoSave and "Road saved." or "Road complete.").." Starting barriers and vegetation.")
                api.Active=barrierRun(nil,barrierPlan)
                api.Stage="barriers"
                local gui=player:FindFirstChild("PlayerGui")
                local oldPanel=gui and gui:FindFirstChild("SepangFullBuilderPanel")
                if oldPanel then oldPanel.Enabled=false end
                if autoSave then api.Active.EnableAutoSave(slot) end
            end
        end)
        api.Running=false
        if not ok then
            api.State,api.Error="stopped",tostring(reason)
            if api.Active and stageConfirmed(api.Active) then api.HandoffFailure=api.Active end
            warn("[Sepang International Circuit full build] Stopped: "..api.Error..". Review the panel before resuming.")
        end
    end)
    return api
end
-- A user can pause/resume through the existing stage panel. Once its resumed
-- build completes, perform the same checked handoff without another loadstring.
heartbeat=game:GetService("RunService").Heartbeat:Connect(function()
    if not api.Running and api.Active and api.State~="complete" and stageConfirmed(api.Active) and api.HandoffFailure~=api.Active then api.Resume() end
end)
print("[Sepang International Circuit full build] "..TOTAL_OBJECTS.." placed objects including grass; "..(autoSave and "saves replace slot "..slot.."." or "automatic saves disabled; the server owner saves afterward.").." Stand outside your vehicle; your character follows the placements for streaming.")
return api.Resume()
