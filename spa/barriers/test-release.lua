-- Run the real coordinator, road and scenery builders with the entire release.
-- The test clock measures explicit waits. Network and rendering cost are zero.
local function runPublishedPair(mode)
    -- RUNTIME_PLANS
    local function roadBuilder(...)
        -- ROAD_BUILDER
    end
    resetFull()
    local autoSave=mode~="nosave"
    serverOwner.Value=autoSave and player.UserId or player.UserId+1
    _G.SpaSaveClock,_G.SpaSlotSave=nil,nil
    calls,clock,pivotCalls,placedCountOverride,pauseAfterFirst={},0,0,nil,false
    root.CFrame=cf(50,5,20)
    for _,o in ipairs(builds:GetChildren()) do o:Destroy() end
    child(builds,"Part","original-grass")
    placedCountOverride=function() return #builds._children end
    workspace.StreamingEnabled=true
    local starts,scans,seen,saved={},0,{},{}
    local originalChildren,oldPivot,oldMove=methods.GetChildren,methods.GetPivot,methods.PivotTo
    function methods:GetChildren()
        if self==builds then scans=scans+1 end
        return originalChildren(self)
    end
    -- A grove is a Model with a non-central pivot, its longest axis along Z.
    -- Test the single-part, mesh and grouped catalog cases in one circuit.
    for _,name in ipairs(nativeNames) do
        if nativeParts[name] then nativeParts[name]:Destroy() end
        local class=name=="Others97" and "Model" or name=="Others107" and "Part" or "MeshPart"
        local obj=child(catalog,class,"guid-"..name)
        nativeParts[name]=obj
        if class=="Model" then
            obj.TreeScale,obj.Pivot=1.25,cf(1,7,9)
            child(obj,"MeshPart","crowns")
            child(obj,"MeshPart","stems")
        else
            obj.MeshId,obj.MaterialVariant="native-"..name,"leaves"
            obj.Color=Color3.fromRGB(42,85,45)
            child(obj,"Texture","Foliage")
        end
    end
    function methods:GetScale() return self.TreeScale end
    function methods:ScaleTo(scale) self.TreeScale=scale end
    function methods:GetPivot() return self.Pivot or oldPivot(self) end
    function methods:PivotTo(frame) if self.Pivot then self.Pivot=frame else oldMove(self,frame) end end
    function methods:GetBoundingBox()
        local n=self:GetScale()
        return self.Pivot*cf(-2*n,6*n,0),vector(28,17,46)*n
    end
    game.GetService=function(self,name)
        if name=="RunService" then return {IsClient=function() return true end,Heartbeat=fullHeartbeat} end
        local service=savedService(self,name)
        if name=="HttpService" then
            local decode=service.JSONDecode
            service.JSONDecode=function(_,body)
                if body=="base-data" then return basePlan end
                if body=="scenery-data" then return sceneryPlan end
                return decode(service,body)
            end
        end
        return service
    end
    game.HttpGet=function(_,url)
        return (url:find("/barriers/",1,true) and "scenery" or "base")..(url:match("builder.lua$") and "-code" or "-data")
    end
    loadstring=function(body)
        if body=="base-code" then return roadBuilder end
        assert(body=="scenery-code")
        return function(...)
            starts.time,starts.moves,starts.scans=clock,pivotCalls,scans
            return loadBuilder(...)
        end
    end
    function saveRemote:FireServer(action,slot)
        assert(autoSave,"Nosave must never send a slot-save request")
        assert(action=="Save" and slot==3)
        if #saved>0 then assert(clock-saved[#saved].at>=31,"Premature save") end
        saved[#saved+1]={at=clock,total=#builds._children}
        messages.OnClientEvent:Fire("Your buildings were successfully saved")
    end
    local regular=placement.FireServer
    function placement:FireServer(...)
        local args={...}
        local name,target,size=args[1],args[2],args[3]
        local native=nativeParts[name]
        if not native then return regular(self,...) end
        assert(args[4]==nil and args[5]==nil and args[6]==nil and args[7]==nil and args[8]==false,"Native appearance must be untouched")
        calls[#calls+1]=args
        local tree=native:Clone()
        tree.Name=string.format("{abcde012-3456-7890-abcd-%012d}",#calls)
        if tree:IsA("Model") then
            assert(type(size)=="number" and size>0)
            tree:ScaleTo(size);tree:PivotTo(target)
            for _,member in ipairs(tree:GetDescendants()) do member.Anchored,member.CanCollide=true,false end
            local index=#calls-#basePlan.parts
            local part=sceneryPlan.parts[index]
            local box,extent=tree:GetBoundingBox()
            local foot=box.Position-box.UpVector*(extent.Y/2)
            local req=_G.SpaBarriersBuilder.RequestDiagnostics()
            local world=req.origin*cf(part[1],part[2],part[3])
            local expected=world.Position-transform(req.origin,vector(part[11],part[12],part[13]))*(part[5]/2)
            assert((foot-expected).Magnitude<.0001 and extent.Z<=part[4]+.0001 and extent.X<=part[6]+.0001,"Bad native pivot, scale or root")
            if not seen[name] then _G.SpaBarriersBuilder.Pause() end
        else
            assert(typeof(size)=="Vector3" and tree:FindFirstChild("Foliage"))
            tree.CFrame,tree.Size,tree.Anchored,tree.CanCollide=target,size,true,false
        end
        seen[name]=(seen[name] or 0)+1
        tree.Parent=builds
    end
    local result=fullLoader(mode)
    assert(result.State=="paused" and result.Stage=="barriers",result.Error or result.State)
    local wall=result.Active
    local checkpoint=checkpointBuilder(nil,"scenery-data")
    assert(checkpoint.scale==1 and checkpoint.nextIndex==wall.NextIndex,"A model checkpoint must use the track scale")
    local preview=wall.Preview()
    local grove=preview:FindFirstChild("Others97_PREVIEW_ONLY")
    local single=preview:FindFirstChild("Tree1_PREVIEW_ONLY")
    assert(grove and not grove:FindFirstChild("crowns").CanCollide and single and single:FindFirstChild("Foliage"),"Native preview is missing")
    wall.ClearPreview()
    result.Resume()
    assert(result.State=="complete",result.Error or result.State)
    local total,wallEnd=result.TotalObjects,#basePlan.parts+1+#sceneryPlan.meta.catalogRoles[1].partIndices
    assert(#builds._children==total and #calls==total-1 and wall.ReusedCount==0)
    assert(math.abs(root.CFrame.Y-7)<.001 and not root.Anchored,"Finished character must stand above the level spawn surface")
    local halfway=#basePlan.parts+1+math.floor(#sceneryPlan.meta.catalogRoles[1].partIndices/2)
    if autoSave then
        assert(saved[#saved-2].total==halfway and saved[#saved].total==total and saved[#saved-1].total==wallEnd and #wall.AutoSave.history==3,"Scenery saves must bracket woodland")
    else
        assert(#saved==0 and not _G.SpaBuilder.AutoSave and not wall.AutoSave and _G.SpaSlotSave==nil and _G.SpaSaveClock==nil,"The complete guest build must finish without saving or starting a save cooldown")
        assert(serverOwner.Value~=player.UserId,"Nosave release must be tested as a guest")
    end
    assert(scans-starts.scans==2,"One folder index per uninterrupted build, with no per-object scans")
    for i,role in ipairs(sceneryPlan.meta.catalogRoles) do
        if i>1 then assert(seen[role.name]==#role.partIndices,"Missing native placements for "..role.name) end
        for _,index in ipairs(role.partIndices) do assert(calls[#basePlan.parts+index+1][1]==role.name) end
    end
    local elapsed=clock-starts.time
    assert(elapsed<325,"Excessive stage-two fixed waits")
    serverOwner.Value=player.UserId
    print(string.format("PASS: %d objects, %s, actual paired releases, seven native props, model pause and resume. Stage two %.2f mock seconds, %d character moves, %d folder scans.",total,autoSave and "owner autosave" or "guest nosave without save requests",elapsed,pivotCalls-starts.moves,scans-starts.scans))
end
runPublishedPair(3)
runPublishedPair("nosave")
