param([string]$LuaLibrary = 'C:\Program Files\VideoLAN\VLC\plugins\lua\liblua_plugin.dll')
$ErrorActionPreference = 'Stop'
foreach ($mapDirectory in @('sepang','sepang\flat','sepang\full','monza','monza\terrain','red-bull-ring','red-bull-ring\clear-start','red-bull-ring\clear-start\compact','red-bull-ring\clear-start\compact\barriers','spa','spa\barriers','suzuka')) {
    $directory = Join-Path $PSScriptRoot $mapDirectory
    Push-Location -LiteralPath $directory
    try {
        Write-Output "Checking $mapDirectory builder and HTTP loader"
        & (Join-Path $directory 'test-builder.ps1') -LuaLibrary $LuaLibrary -HttpLoader (Join-Path $directory 'loader.lua')
    } finally {
        Pop-Location
    }
}
