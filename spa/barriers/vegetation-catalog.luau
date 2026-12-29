-- Shared by the full-build preflight and the standalone scenery loader.
-- Only the named vegetation roles may use mesh or model geometry.
local VEGETATION = __VEGETATION_NAMES__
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
