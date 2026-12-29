# Only called after staging, SHA-256 verification and the isolated client smoke test.
param([Parameter(Mandatory)][string]$Live, [Parameter(Mandatory)][guid]$Update, [Parameter(Mandatory)][string]$Node)
$ErrorActionPreference = 'Stop'
# Build shells can pass a PowerShell 7-only module search path to Windows PowerShell.
$env:PSModulePath = Join-Path $PSHOME 'Modules'
Import-Module Microsoft.PowerShell.Utility,Microsoft.PowerShell.Management,CimCmdlets
$expected = (& git rev-parse --path-format=absolute --git-common-dir)
if ($LASTEXITCODE -or !$expected) {throw 'Cannot locate the primary worktree'}
$expected = [IO.Path]::GetFullPath((Join-Path (Split-Path $expected -Parent) 'bin\m1-live'))
if ($expected -ne $Live) {throw 'Unexpected deployment folder'}
$stage = Join-Path $Live ".stage-$Update"
$previous = Join-Path $Live ".previous-$Update"
$exe = Join-Path $Live 'Agent HUD.exe'
$names = 'agent-hud-acp.exe','agent-hud-mcp.exe','agent-hud-engine.exe','WebView2Loader.dll','Agent HUD.exe'
$changed = @()
$hashes = @{}
foreach ($name in $names) {
    $src = Join-Path $stage $name
    $dest = Join-Path $Live $name
    if ((Get-Item -LiteralPath $src).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Invalid staged file'}
    $hashes[$name] = (Get-FileHash -LiteralPath $src).Hash
    if (Test-Path -LiteralPath $dest) {
        if ((Get-Item -LiteralPath $dest).Attributes -band [IO.FileAttributes]::ReparsePoint) {throw 'Invalid live file'}
        if ((Get-FileHash -LiteralPath $dest).Hash -eq $hashes[$name]) {continue}
    }
    $changed += $name
}
# The same exe hosts the MCP stdio relays. Never kill a relay or a hook.
function Get-HudDesktop {
    Get-CimInstance Win32_Process -Filter "Name='Agent HUD.exe' OR Name='agent-hud.exe'" |
      Where-Object { $_.ExecutablePath -and $_.CommandLine -and $_.CommandLine.Trim().Trim('"') -eq $_.ExecutablePath }
}
$apps = @(Get-HudDesktop)
if ($apps.Count -gt 1 -or ($apps.Count -and $apps[0].ExecutablePath -ne $exe)) {
    throw 'Another desktop is running. No application was stopped.'
}
$prior = if ($apps.Count) {Get-Process -Id $apps[0].ProcessId}
$env:AGENTHUD_LEAVE_CLIENTS='1'
$env:AGENTHUD_DATA_DIR=Join-Path $HOME '.agenthud\data'
function Start-HudDesktop {
    Start-Process -FilePath $exe -WorkingDirectory $Live -WindowStyle Hidden -PassThru
}
function Confirm-HudDesktop($app) {
    $engine = Join-Path $Live 'agent-hud-engine.exe'
    # Send UTF-8 bytes directly. Some Windows PowerShell installations prepend a BOM.
    $probe = @'
const reply = require('node:child_process').execFileSync(process.argv[1], ['--app-channel'], {
    input: JSON.stringify({id:1,method:'custom_agents',params:{catalog:true}}) + '\n',
    encoding:'utf8', windowsHide:true, timeout:8000, stdio:['pipe','pipe','ignore']
});
const {id,result} = JSON.parse(reply);
if (id !== 1 || !Array.isArray(result) || !result.length) process.exit(1);
console.log(result.length);
'@
    # The first launch can hydrate multiple clients before publishing host-tools.json.
    $watch = [Diagnostics.Stopwatch]::StartNew()
    while ($watch.Elapsed.TotalSeconds -lt 120) {
        if ($app.WaitForExit(1500)) {throw 'New desktop exited'}
        try {
            $count = & $Node -e $probe $engine 2>$null
            if ($LASTEXITCODE -eq 0 -and [int]$count -gt 0 -and !$app.HasExited) {
                Write-Output "Desktop PID $($app.Id), live catalog $count"
                return
            }
        } catch { }
    }
    throw 'Live HUD did not answer the catalog check'
}
if (!$changed.Count -and $prior) {
    Confirm-HudDesktop $prior
    return
}
$installed = @()
$backed = @()
$new = $null
$stopped = $false
try {
    if ($prior) {
        if ($prior.Path -ne $exe) {throw 'Unexpected application instance'}
        Stop-Process -InputObject $prior
        if (!$prior.WaitForExit(6000)) {throw 'Could not close old desktop'}
        $stopped = $true
    }
    [void][IO.Directory]::CreateDirectory($previous)
    foreach ($name in $changed) {
        $path = Join-Path $Live $name
        if (Test-Path -LiteralPath $path) {
            Move-Item -LiteralPath $path -Destination (Join-Path $previous $name)
            $backed += $name
        }
        Move-Item -LiteralPath (Join-Path $stage $name) -Destination $path
        $installed += $name
        if ((Get-FileHash -LiteralPath $path).Hash -ne $hashes[$name]) {throw "Changed on disk: $name"}
    }
    $new = Start-HudDesktop
    Confirm-HudDesktop $new
    Write-Output "Previous files: $previous"
} catch {
    if ($new -and !$new.HasExited) {
        Stop-Process -InputObject $new
        [void]$new.WaitForExit(6000)
    }
    foreach ($name in $installed) {
        Move-Item -LiteralPath (Join-Path $Live $name) -Destination (Join-Path $stage $name)
    }
    foreach ($name in $backed) {
        Move-Item -LiteralPath (Join-Path $previous $name) -Destination (Join-Path $Live $name)
    }
    if ($stopped) {[void](Start-HudDesktop)}
    throw
}
