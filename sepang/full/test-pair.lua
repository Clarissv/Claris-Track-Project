-- Run the real pair in owner and guest modes. The second run uses the local
-- file with all downloads forbidden. JSON decoding is mocked in both runs.
local function runPair(mode,offline)
    -- PINNED PLANS
    local function roadLoader(...)
        -- ROAD SOURCE
    end
    local function localLoader(...)
        -- LOCAL SOURCE
    end
    resetFull()
    _G.SepangFullSaveClock,_G.SepangFullSlotSave=nil,nil
    serverOwner.Value=offline and player.UserId+1 or player.UserId
    calls,clock,pivotCalls,pauseAfterFirst={},0,0,false
    root.CFrame=cf(50,5,20)
    for _,o in ipairs(builds:GetChildren()) do o:Destroy() end
    child(builds,"Part","original-grass")
    placedCountOverride=function() return #builds._children end
    workspace.StreamingEnabled=true
    local decoded,history,byName={}, {}, {}
    local serviceBefore,placeBefore,childrenBefore=game.GetService,placement.FireServer,methods.GetChildren
    local scans=0
    function methods:GetChildren()
        if self==builds then scans=scans+1 end
        return childrenBefore(self)
    end
    game.GetService=function(self,name)
        if name=="RunService" then return {IsClient=function() return true end,Heartbeat=fullHeartbeat} end
        local service=savedService(self,name)
        if name=="HttpService" then
            local decode=service.JSONDecode
            service.JSONDecode=function(_,body)
                if body=="road-data" or body:find('"variant":"pit-apron"',1,true) then decoded.road=true;return basePlan end
                if body=="scenery-data" or body:find('"variant":"pit-apron-barriers"',1,true) then decoded.scenery=true;return sceneryPlan end
                return decode(service,body)
            end
        end
        return service
    end
    local fetched=0
    game.HttpGet=function(_,url)
        assert(not offline,"The local builder must not download anything")
        fetched=fetched+1
        return (url:find("/barriers/",1,true) and "scenery" or "road")..(url:match("builder.lua$") and "-code" or "-data")
    end
    loadstring=function(body)
        if body=="road-code" then return roadLoader end
        assert(body=="scenery-code")
        return loadBuilder
    end
    function saveRemote:FireServer(action,slot)
        assert(mode~="nosave" and action=="Save" and slot==mode,"Unexpected save")
        if #history>0 then assert(clock-history[#history].at>=31,"Premature save") end
        history[#history+1]={at=clock,count=#builds._children}
        messages.OnClientEvent:Fire("Your buildings were successfully saved")
    end
    local getPivot,pivotTo=methods.GetPivot,methods.PivotTo
    function methods:GetScale() return self.TreeScale end
    function methods:ScaleTo(scale) self.TreeScale=scale end
    function methods:GetPivot() return self.Pivot or getPivot(self) end
    function methods:PivotTo(frame) if self.Pivot then self.Pivot=frame else pivotTo(self,frame) end end
    function methods:GetBoundingBox()
        local n=self:GetScale()
        return self.Pivot*cf(-2*n,6*n,0),vector(28,17,46)*n
    end
    for i,name in ipairs(nativeNames) do
        if nativeParts[name] then nativeParts[name]:Destroy() end
        -- Exercise grouped meshes with an offset pivot and individual trees.
        local obj=child(catalog,i==1 and not offline and "Model" or "MeshPart","guid-"..name)
        nativeParts[name]=obj
        if obj:IsA("Model") then
            obj.TreeScale,obj.Pivot=1.25,cf(1,7,9)
            child(obj,"MeshPart","Foliage")
            child(obj,"MeshPart","Stems")
        else
            obj.MeshId,obj.MaterialVariant="native-"..name,"leaves"
            obj.Color=Color3.fromRGB(42,85,45)
            child(obj,"Texture","Foliage")
        end
    end
    local pausedAt=#basePlan.parts+#sceneryPlan.meta.catalogRoles[1].partIndices
    if #nativeNames>0 then pausedAt=pausedAt+1 else pausedAt=pausedAt-1 end
    function placement:FireServer(...)
        local args={...}
        local name=args[1]
        local native=nativeParts[name]
        if not native then placeBefore(self,...)
        else
            assert(args[4]==nil and args[5]==nil and args[6]==nil and args[7]==nil and args[8]==false)
            calls[#calls+1]=args
            local tree=native:Clone()
            tree.Name=string.format("{abcde012-3456-7890-abcd-%012d}",#calls)
            if tree:IsA("Model") then
                tree:ScaleTo(args[3]);tree:PivotTo(args[2])
                for _,child in ipairs(tree:GetDescendants()) do child.Anchored,child.CanCollide=true,false end
                local box,size=tree:GetBoundingBox()
                local req=_G.SepangFullBarriersBuilder.RequestDiagnostics()
                local p=sceneryPlan.parts[#calls-#basePlan.parts]
                local center=req.origin*cf(p[1],p[2],p[3])
                local base=center.Position-transform(req.origin,vector(p[11],p[12],p[13]))*(p[5]/2)
                assert((box.Position-box.UpVector*(size.Y/2)-base).Magnitude<.001,"Tree pivot shifted the planting point")
            else
                tree.CFrame,tree.Size,tree.Anchored,tree.CanCollide=args[2],args[3],true,false
            end
            tree.Parent=builds
            byName[name]=(byName[name] or 0)+1
        end
        if #calls==pausedAt then _G.SepangFullBarriersBuilder.Pause() end
    end
    local run=offline and localLoader or fullLoader
    local result=run(mode)
    assert(result.State=="paused" and result.Stage=="barriers",result.Error or result.State)
    assert(decoded.road and decoded.scenery and fetched==(offline and 0 or 4))
    assert(not pcall(run,2),"A different slot cannot replace an existing choice")
    local wall=result.Active
    local checkpoint=checkpointBuilder(nil,"scenery-data")
    assert(checkpoint.scale==1 and checkpoint.nextIndex==wall.NextIndex)
    local preview=wall.Preview()
    for _,name in ipairs(nativeNames) do assert(preview:FindFirstChild(name.."_PREVIEW_ONLY"):FindFirstChild("Foliage")) end
    wall.ClearPreview()
    result.Resume()
    local total=result.TotalObjects
    assert(result.State=="complete",result.Error or result.State)
    assert(total==#basePlan.parts+#sceneryPlan.parts+1 and #builds._children==total and #calls==total-1 and wall.ReusedCount==0)
    local spawn=basePlan.meta.placementAnchor
    local origin=_G.SepangFullBuilder.GetTarget(1).origin
    local surface=origin*cf(spawn.position[1],spawn.roadHeight,spawn.position[3])
    assert((surface.Position-vector(50,3,20)).Magnitude<.001,"Pit datum is displaced from the original grass")
    assert((root.CFrame.Position-vector(50,7,20)).Magnitude<.001 and not root.Anchored,"Character must finish above pit spawn")
    assert(scans==3,"One folder scan per uninterrupted stage or resume")
    if mode=="nosave" then
        assert(#history==0 and not _G.SepangFullBuilder.AutoSave and not wall.AutoSave and not _G.SepangFullSlotSave and not _G.SepangFullSaveClock)
    else
        local baseCount,wallCount=#basePlan.parts+1,#sceneryPlan.meta.catalogRoles[1].partIndices
        assert(history[#history].count==total and wall.AutoSave.lastSuccess.objectCount==total)
        assert(wall.AutoSave.history[1].objectCount==baseCount+math.floor(wallCount/2))
        assert(wall.AutoSave.history[2].objectCount==baseCount+wallCount)
    end
    local checksum=0
    for _,part in ipairs(basePlan.parts) do for _,v in ipairs(part) do
        checksum=(checksum*65599+math.floor(v*10000+.5))%2147483647
    end end
    assert(sceneryPlan.meta.requiredBase.checksum==string.format("%.0f",checksum),"Road checkpoint checksum mismatch")
    for i,role in ipairs(sceneryPlan.meta.catalogRoles) do
        if i>1 then assert(byName[role.name]==#role.partIndices) end
        for _,index in ipairs(role.partIndices) do assert(calls[#basePlan.parts+index+1][1]==role.name) end
    end
    methods.GetChildren,placement.FireServer,game.GetService=childrenBefore,placeBefore,serviceBefore
    methods.GetPivot,methods.PivotTo=getPivot,pivotTo
    print(string.format("PASS: Sepang Full, %d objects, %d saves, %d downloads, verified pause and resume",total,#history,fetched))
end
runPair(3,false)
runPair("nosave",true)
