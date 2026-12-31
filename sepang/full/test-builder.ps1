param([string]$LuaLibrary = 'C:\Program Files\VideoLAN\VLC\plugins\lua\liblua_plugin.dll', [string]$HttpLoader = '')
$ErrorActionPreference = 'Stop'
$libraryPath = (Resolve-Path -LiteralPath $LuaLibrary).Path
$dependencyPath = Split-Path -Parent (Split-Path -Parent (Split-Path -Parent $libraryPath))
if (-not ('SepangFullLuaNative' -as [type])) {
    Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public static class SepangFullLuaNative {
    [DllImport("kernel32", CharSet = CharSet.Unicode)] public static extern IntPtr AddDllDirectory(string path);
    [DllImport("kernel32")] public static extern bool RemoveDllDirectory(IntPtr cookie);
    [DllImport("kernel32", CharSet = CharSet.Unicode, SetLastError = true)] public static extern IntPtr LoadLibraryEx(string path, IntPtr file, uint flags);
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr luaL_newstate();
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern void luaL_openlibs(IntPtr state);
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern int luaL_loadbuffer(IntPtr state, byte[] code, UIntPtr size, string name);
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern int lua_pcall(IntPtr state, int args, int results, int errorHandler);
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern IntPtr lua_tolstring(IntPtr state, int index, IntPtr size);
    [DllImport("liblua_plugin.dll", CallingConvention = CallingConvention.Cdecl)] public static extern void lua_close(IntPtr state);
}
'@
}
$cookie = [SepangFullLuaNative]::AddDllDirectory($dependencyPath)
$loaded = [SepangFullLuaNative]::LoadLibraryEx($libraryPath, [IntPtr]::Zero, 0x1100)
if ($loaded -eq [IntPtr]::Zero) { throw 'Cannot load existing Lua library' }
try {
    if ($HttpLoader -and ((Resolve-Path -LiteralPath $HttpLoader).Path -ne (Join-Path $PSScriptRoot 'loader.lua'))) {
        throw 'Use the matching Sepang Full loader.'
    }
    foreach ($stage in @('road','barriers')) {
        $fixture = & node (Join-Path $PSScriptRoot 'test-runtime.mjs') $stage
        if ($LASTEXITCODE -ne 0) { throw "Could not prepare Sepang Full $stage tests" }
        $bytes = [Text.Encoding]::UTF8.GetBytes(($fixture -join "`n"))
        $state = [SepangFullLuaNative]::luaL_newstate()
        try {
            [SepangFullLuaNative]::luaL_openlibs($state)
            $result = [SepangFullLuaNative]::luaL_loadbuffer($state, $bytes, [UIntPtr]::new([uint64]$bytes.Length), "sepang-full-$stage-tests")
            if ($result -eq 0) { $result = [SepangFullLuaNative]::lua_pcall($state, 0, 1, 0) }
            $message = [Runtime.InteropServices.Marshal]::PtrToStringAnsi([SepangFullLuaNative]::lua_tolstring($state, -1, [IntPtr]::Zero))
            if ($result -ne 0) { throw $message }
            Write-Output $message
        } finally {
            [SepangFullLuaNative]::lua_close($state)
        }
    }
} finally {
    if ($cookie -ne [IntPtr]::Zero) { [void][SepangFullLuaNative]::RemoveDllDirectory($cookie) }
}
