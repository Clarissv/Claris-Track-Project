-- Exercise the actual one-load coordinator with fake stage builders.
local fullLoader=function(...)
    -- FULL_BUILD_SOURCE
end
local savedHttp,savedLoad,savedService=game.HttpGet,loadstring,game.GetService
local savedRoad,savedBarrier=_G.SpaBuilder,_G.SpaBarriersBuilder
local fullHeartbeat=signal()
local stageCalls,downloads={},{}
local pauseRoad,failRoad,failBarrier,unsavedRoad=false,false,false,false
local fullRoad,fullBarriers
local mismatch,verifyCalls=false,0
local autoSaveCalls,wrongFinalCount=0,false
local nativeNames={"Others97","Others102","Others103","Others106","Others107","Others108","Tree1"}
local nativeParts={}
for _,name in ipairs(nativeNames) do nativeParts[name]=child(catalog,"MeshPart","guid-"..name) end
local function fullManifest()
    local list={{name="Block",guid="guid-block"},{name="Others75",guid="guid-road"},{name="Others68",guid="guid-road"}}
    for _,name in ipairs(nativeNames) do list[#list+1]={name=name,guid="guid-"..name} end
    return list
end
warn=function() end
game.GetService=function(self,name)
    if name=="RunService" then return {IsClient=function() return true end,Heartbeat=fullHeartbeat} end
    return savedService(self,name)
end
game.HttpGet=function(self,url)
    downloads[#downloads+1]=url
    if url:find("/barriers/",1,true) then return url:match("builder.lua$") and "barrier-builder" or "barrier-plan" end
    return url:match("builder.lua$") and "road-builder" or "road-plan"
end
local function fakeBuilder(isBarrier)
    local b={State="ready",Count=isBarrier and 200 or 8173,NextIndex=1,ExpectedServerCount=isBarrier and 8174 or 1}
    function b.EnableAutoSave(slot,options) assert(slot==3 and _G.SpaFullBuild.AutoSaveEnabled);autoSaveCalls=autoSaveCalls+1;b.AutoSave={};b.Options=options end
    function b.VerifyServerCount() verifyCalls=verifyCalls+1;return {matches=not mismatch,serverCount=b.ExpectedServerCount} end
    function b.Show() b.Shown=true end
    function b.Pause() b.State="paused" end
    function b.Build()
        stageCalls[#stageCalls+1]=isBarrier and "barriers" or "road"
        if (isBarrier and failBarrier) or (not isBarrier and failRoad) then b.State="unconfirmed";error("Unconfirmed request") end
        if not isBarrier and pauseRoad then pauseRoad=false;b.State="paused";return end
        b.State,b.NextIndex="complete",b.Count+1
        b.ExpectedServerCount=isBarrier and _G.SpaFullBuild.TotalObjects or 8174
        if isBarrier and wrongFinalCount then b.ExpectedServerCount=b.ExpectedServerCount-1 end
        if b.AutoSave and not (not isBarrier and unsavedRoad) then b.AutoSave.lastSuccess={confirmedPlanParts=b.Count,objectCount=b.ExpectedServerCount} end
    end
    return b
end
loadstring=function(body)
    if body=="road-builder" then return function(_,plan) assert(plan=="road-plan");fullRoad=fakeBuilder(false);_G.SpaBuilder=fullRoad;return fullRoad end end
    if body=="barrier-builder" then return function(_,plan)
        assert(plan=="barrier-plan" and fullRoad.State=="complete" and fullRoad.NextIndex==fullRoad.Count+1,"Barriers must wait for a completed base")
        assert(not _G.SpaFullBuild.AutoSaveEnabled or fullRoad.AutoSave and fullRoad.AutoSave.lastSuccess,"Autosave builds must wait for the road save")
        fullBarriers=fakeBuilder(true);_G.SpaBarriersBuilder=fullBarriers;return fullBarriers
    end end
    error(body)
end
local function resetFull()
    _G.SpaFullBuild,_G.SpaBuilder,_G.SpaBarriersBuilder=nil,nil,nil
    stageCalls,downloads={},{}
    pauseRoad,failRoad,failBarrier,unsavedRoad=false,false,false,false
    fullRoad,fullBarriers=nil,nil
    autoSaveCalls,wrongFinalCount,mismatch=0,false,false
    serverOwner.Value=player.UserId
    placedCountOverride=function() return 1 end
    manifest.InvokeServer=fullManifest
end
resetFull()
assert(not pcall(fullLoader) and not pcall(fullLoader,0) and not pcall(fullLoader,5) and #downloads==0 and #stageCalls==0,"A fresh build must require an explicit valid save slot")
local all=fullLoader(3)
assert(all.State=="complete" and #stageCalls==2 and stageCalls[1]=="road" and stageCalls[2]=="barriers","One load must complete both stages in order")
assert(fullBarriers.AutoSave.lastSuccess.objectCount==all.TotalObjects,"Complete must include the final combined slot save")
assert(fullBarriers.Options==nil,"Use the scenery builder's checkpoint schedule")
local beforeDownloads=#downloads
assert(fullLoader(3)==all and #stageCalls==2 and #downloads==beforeDownloads,"Repeated load must reuse full-build progress")
for _,url in ipairs(downloads) do assert(url:find("/releases/",1,true),"Both stages must use pinned releases") end
resetFull();pauseRoad=true
all=fullLoader(3)
assert(all.State=="paused" and not fullBarriers and #stageCalls==1,"Pausing the base must defer barriers")
fullRoad.Build();fullHeartbeat:Fire()
assert(all.State=="complete" and #stageCalls==3 and fullBarriers,"Resuming through the base panel must hand off automatically")
resetFull();failRoad=true;all=fullLoader(3)
assert(all.State=="stopped" and not fullBarriers and #stageCalls==1,"Unconfirmed road placement must stop the full build")
fullHeartbeat:Fire();assert(#stageCalls==1,"Heartbeat must never retry an unconfirmed request")
resetFull();unsavedRoad=true;all=fullLoader(3)
assert(all.State=="stopped" and not fullBarriers,"An unconfirmed final road save must block the handoff")
resetFull();failBarrier=true;all=fullLoader(3)
assert(all.State=="stopped" and #stageCalls==2 and fullRoad.State=="complete","Barrier failure must preserve the completed base")
resetFull();mismatch=true;all=fullLoader(3)
local attempts=verifyCalls
fullHeartbeat:Fire();fullHeartbeat:Fire()
assert(all.State=="stopped" and verifyCalls==attempts and not fullBarriers,"A count mismatch must not trigger a retry loop")
mismatch=false;all.Resume()
assert(all.State=="complete" and #stageCalls==2 and not all.Error,"Explicit resume must recheck the saved road without rebuilding it")
resetFull();serverOwner.Value=player.UserId+1
assert(not pcall(fullLoader,3) and #stageCalls==0,"Autosave mode must still require the server owner")
all=fullLoader("nosave")
assert(all.State=="complete" and all.AutoSaveEnabled==false and all.Slot==nil and #stageCalls==2,"A guest must complete both stages in nosave mode")
assert(autoSaveCalls==0 and not fullRoad.AutoSave and not fullBarriers.AutoSave,"Nosave must never enable either stage's autosave")
beforeDownloads=#downloads
assert(fullLoader("nosave")==all and #downloads==beforeDownloads and #stageCalls==2,"Repeated nosave loads must keep progress")
assert(not pcall(fullLoader,3) and autoSaveCalls==0,"Reloading must not switch a nosave build to autosave")
resetFull();pauseRoad=true;all=fullLoader(3)
assert(not pcall(fullLoader,"nosave") and all.Active==fullRoad and autoSaveCalls==1,"Reloading must not switch an autosave build to nosave")
resetFull();pauseRoad=true;serverOwner.Value=player.UserId+1
all=fullLoader("nosave")
assert(all.State=="paused" and not fullBarriers,"Nosave must respect a road pause")
fullRoad.Build();fullHeartbeat:Fire()
assert(all.State=="complete" and #stageCalls==3 and autoSaveCalls==0,"Panel resume must hand off without a stage save")
resetFull();failRoad=true;serverOwner.Value=player.UserId+1
all=fullLoader("nosave");fullHeartbeat:Fire()
assert(all.State=="stopped" and not fullBarriers and #stageCalls==1 and autoSaveCalls==0,"Nosave must stop after unconfirmed road placement")
resetFull();failBarrier=true;serverOwner.Value=player.UserId+1
all=fullLoader("nosave");fullHeartbeat:Fire()
assert(all.State=="stopped" and fullRoad.State=="complete" and #stageCalls==2 and autoSaveCalls==0,"Nosave must preserve the base after barrier failure")
resetFull();mismatch=true;serverOwner.Value=player.UserId+1
all=fullLoader("nosave");attempts=verifyCalls
fullHeartbeat:Fire();fullHeartbeat:Fire()
assert(all.State=="stopped" and verifyCalls==attempts and not fullBarriers,"Nosave must stop on a count mismatch without a retry loop")
mismatch=false;all.Resume()
assert(all.State=="complete" and #stageCalls==2 and autoSaveCalls==0,"Nosave must resume explicitly after correcting a count mismatch")
resetFull();wrongFinalCount=true;serverOwner.Value=player.UserId+1
all=fullLoader("nosave")
assert(all.State=="stopped" and all.Error:find("Final full-build object count differs",1,true) and autoSaveCalls==0,"Nosave completion must verify the final combined count")
resetFull();placedCountOverride=function() return 2 end
assert(not pcall(fullLoader,3) and #stageCalls==0,"Fresh-build loader must reject an existing build before placing")
resetFull();manifest.InvokeServer=function() return {{name="Others75",guid="guid-road"}} end
assert(not pcall(fullLoader,3) and #stageCalls==0,"Missing concrete must be caught before road placement")
resetFull();manifest.InvokeServer=function() local list=fullManifest();table.remove(list,4);return list end
assert(not pcall(fullLoader,3) and #stageCalls==0,"Missing grove must be caught before road placement")
resetFull();nativeParts.Tree1.ClassName="Folder"
assert(not pcall(fullLoader,3) and #stageCalls==0,"An invalid tree must stop preflight")
for _,obj in pairs(nativeParts) do obj:Destroy() end
serverOwner.Value=player.UserId
game.HttpGet,loadstring,game.GetService=savedHttp,savedLoad,savedService
_G.SpaFullBuild=nil
_G.SpaBuilder,_G.SpaBarriersBuilder=savedRoad,savedBarrier
placedCountOverride=nil
print("PASS: owner autosaves and guest nosave builds; pinned assets; pause/handoff; count checks; no retries after failure; mode isolation and catalog preflight")
