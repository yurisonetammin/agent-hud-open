# Runs without window activation, keystrokes, clipboard access or client database writes.
# The only input is a fixed wake request. The queued message stays in the hook channel.
$ErrorActionPreference = 'Stop'
$id = $env:HUD_CURSOR_SESSION
$request = $env:HUD_CURSOR_REQUEST
$data = $env:HUD_CURSOR_DATA
$queue = Join-Path $data ('hook-channel\prompts\cursor--' + $id)
$item = Join-Path $queue ($request + '.json')
$claim = Join-Path $queue ($request + '.claim')
$opt = Join-Path $data 'cursor-agent-wake.json'
$meta = Join-Path $HOME ('.grok\agent-host-daemon\sessions\' + $id + '\meta.json')
$wake = 'Agent HUD inbox check. Reply only READY and finish this turn. Process the next Agent HUD follow-up normally.'
function Read-Record($path) {
    [IO.File]::ReadAllText($path) | ConvertFrom-Json
}
function Test-Queued {
    $msg = Read-Record $item
    $cfg = Read-Record $opt
    $session = Read-Record $meta
    return ($cfg.sessions -ccontains $id -and $cfg.executable -eq $env:HUD_CURSOR_APP -and
        $session.sessionId -ceq $id -and $session.origin -eq 'host-native' -and !$session.isArchived -and
        $msg.id -ceq $request -and $null -eq $msg.takenAt -and $null -eq $msg.startedAt -and
        $null -eq $msg.cancelledAt -and $null -eq $msg.expiredAt -and $null -eq $msg.refused -and
        !(Test-Path -LiteralPath (Join-Path $queue ($request + '.cancel'))) -and
        $msg.expiresAt -gt [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -and
        !(Test-Path -LiteralPath $claim))
}
Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes
$root = [Windows.Automation.AutomationElement]::RootElement
$all = [Windows.Automation.Condition]::TrueCondition
$ds = [Windows.Automation.TreeScope]::Descendants
function Find-Target {
    $windows = $root.FindAll([Windows.Automation.TreeScope]::Children,$all)
    foreach ($window in $windows) {
        $info = $window.Current
        if ($info.IsOffscreen -or $info.Name -notmatch '^(Cursor|Grok Build)( [0-9.]+)?$') {continue}
        $process = Get-Process -Id $info.ProcessId -ErrorAction SilentlyContinue
        if ($process.Path -ne $env:HUD_CURSOR_APP) {continue}
        $items = $window.FindAll($ds,$all)
        $tabs = @($items | Where-Object { $_.Current.AutomationId -like 'tab-chat-title-*' })
        if ($tabs.Count -ne 1 -or $tabs[0].Current.AutomationId -cnotlike ('tab-chat-title-*-' + $id) -or $tabs[0].Current.IsOffscreen) {continue}
        $edits = @($items | Where-Object { $_.Current.ControlType -eq [Windows.Automation.ControlType]::Edit -and $_.Current.Name -in '提示词','Prompt' })
        if ($edits.Count -ne 1 -or !$edits[0].Current.IsEnabled -or $edits[0].Current.IsOffscreen) {continue}
        $buttons = @($items | Where-Object { $_.Current.ControlType -eq [Windows.Automation.ControlType]::Button })
        if ($buttons | Where-Object { $_.Current.Name -in '停止生成','Stop generating','Stop','运行','Run','批准','Approve' }) {continue}
        $send = @($buttons | Where-Object { $_.Current.Name -in '发送消息','Send message' })
        [pscustomobject]@{ edit=$edits[0]; value=$edits[0].GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern); send=$send }
    }
}
$mutex = New-Object Threading.Mutex($false,('Local\AgentHudCursorWake-' + $id))
if (!$mutex.WaitOne(0)) {exit 0}
try {
    Start-Sleep -Milliseconds 1500
    if (!(Test-Queued)) {return}
    $targets = @(Find-Target)
    if ($targets.Count -ne 1) {return}
    $target = $targets[0]
    if ($target.value.Current.IsReadOnly -or $target.value.Current.Value.Trim() -or $target.send.Count -or !(Test-Queued)) {return}
    $target.value.SetValue($wake)
    $invoked = $false
    try {
        Start-Sleep -Milliseconds 450
        $again = @(Find-Target)
        if ($again.Count -ne 1 -or $again[0].send.Count -ne 1 -or
            ![Windows.Automation.Automation]::Compare($target.edit,$again[0].edit) -or
            !(Test-Queued) -or $target.value.Current.Value.Trim() -cne $wake) {return}
        $button = $again[0].send[0]
        if (!$button.Current.IsEnabled -or $button.Current.IsOffscreen) {return}
        $button.GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
        $invoked = $true
    } finally {
        if (!$invoked -and $target.value.Current.Value.Trim() -ceq $wake) {$target.value.SetValue('')}
    }
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
