# Local, opt-in Electron inbox signal. Only the client's stop hook can take a message.
$ErrorActionPreference = 'Stop'
$id = $env:HUD_CURSOR_SESSION
$client = $env:HUD_WAKE_CLIENT
$request = $env:HUD_CURSOR_REQUEST
$data = $env:HUD_CURSOR_DATA
$app = $env:HUD_CURSOR_APP
$trae = $client -in 'trae','trae-cn'
$queueClient = if ($trae) {'trae'} else {$client}
$queue = Join-Path $data ('hook-channel\prompts\' + $queueClient + '--' + $id)
$opt = Join-Path $data ($client + '-agent-wake.json')
if ($trae) {
    if ($id -cnotmatch '^[a-f0-9]{24}$') {return}
    $pin = ([IO.File]::ReadAllText($opt) | ConvertFrom-Json).traeAnchors.$id
    if (!$pin.title -or $pin.received -cnotmatch '^m-[a-f0-9]{12}$') {return}
}
$wake = 'Agent HUD inbox check ' + [guid]::NewGuid() + '. Reply only READY and finish this turn. Process the next Agent HUD follow-up normally.'
function Test-Queued {
    $msg = [IO.File]::ReadAllText((Join-Path $queue ($request + '.json'))) | ConvertFrom-Json
    $cfg = [IO.File]::ReadAllText($opt) | ConvertFrom-Json
    if ($trae -and ($cfg.traeAnchors.$id.title -cne $pin.title -or
        $cfg.traeAnchors.$id.received -cne $pin.received)) {return $false}
    return ($cfg.sessions -ccontains $id -and $cfg.executable -eq $app -and
        $msg.id -ceq $request -and $null -eq $msg.takenAt -and $null -eq $msg.startedAt -and
        $null -eq $msg.cancelledAt -and $null -eq $msg.expiredAt -and $null -eq $msg.refused -and
        !(Test-Path -LiteralPath (Join-Path $queue ($request + '.cancel'))) -and
        $msg.expiresAt -gt [DateTimeOffset]::UtcNow.ToUnixTimeMilliseconds() -and
        !(Test-Path -LiteralPath (Join-Path $queue ($request + '.claim'))))
}
if (!(Test-Queued)) {return}
Add-Type -TypeDefinition @'
using System;
using System.Runtime.InteropServices;
public class DeskTest {
[DllImport("user32.dll")]public static extern uint GetDpiForWindow(IntPtr w);
[DllImport("user32.dll")]public static extern uint GetClipboardSequenceNumber();
[DllImport("user32.dll")]public static extern bool SetForegroundWindow(IntPtr w);
[DllImport("user32.dll")]public static extern IntPtr GetForegroundWindow();
[DllImport("user32.dll")]public static extern IntPtr WindowFromPoint(long point);
[DllImport("user32.dll")]public static extern IntPtr GetAncestor(IntPtr hwnd,uint flags);
[DllImport("user32.dll")]public static extern bool SetCursorPos(int x,int y);
[DllImport("user32.dll")]public static extern void mouse_event(uint flags,int x,int y,int data,UIntPtr extra);
[DllImport("user32.dll")]public static extern IntPtr SetThreadDpiAwarenessContext(IntPtr handle);
}
'@;
[void][DeskTest]::SetThreadDpiAwarenessContext([IntPtr](-4));Add-Type -AssemblyName UIAutomationClient,UIAutomationTypes;
$root=[Windows.Automation.AutomationElement]::RootElement;$ds=[Windows.Automation.TreeScope]::Descendants;$ch=[Windows.Automation.TreeScope]::Children;$all=[Windows.Automation.Condition]::TrueCondition;

Add-Type -AssemblyName System.Windows.Forms
function Get-Visible {
    $cache = [Windows.Automation.CacheRequest]::new()
    foreach ($p in 'NameProperty','ClassNameProperty','ControlTypeProperty','BoundingRectangleProperty','IsOffscreenProperty') {
        $cache.Add([Windows.Automation.AutomationElement]::$p)
    }
    $cache.Push()
    try {$items = $view.FindAll($ds,$all)} finally {$cache.Pop()}
    $items | Where-Object {!$_.Cached.IsOffscreen -and !$_.Cached.BoundingRectangle.IsEmpty}
}
function Find-Named($parent,$name) {
    $condition = [Windows.Automation.PropertyCondition]::new([Windows.Automation.AutomationElement]::NameProperty,$name)
    $parent.FindAll($ds,$condition) | Where-Object {!$_.Current.IsOffscreen}
}
function Assert-Active {
    if ([DeskTest]::GetForegroundWindow().ToInt32() -ne $h -or !(Test-Queued) -or
        (Get-Process -Id $w.Current.ProcessId).Path -ne $app) {throw 'window or request changed'}
}
function Save-Clipboard {
    $script:seq = [DeskTest]::GetClipboardSequenceNumber()
    $clip = [Windows.Forms.Clipboard]::GetDataObject()
    $script:prev = $null
    if (!$clip -or !$clip.GetFormats($false).Length) {return}
    $script:prev = [Windows.Forms.DataObject]::new()
    foreach ($fmt in $clip.GetFormats($false)) {
        if ($fmt -notin 'UnicodeText','Text','Locale','OEMText','HTML Format','Chromium internal source RFH token','Chromium internal source URL','Chromium Web Custom MIME Data Format') {throw 'clipboard in use'}
        $part = $clip.GetData($fmt,$false)
        if ($null -eq $part -or $part.Length -gt 1048576) {throw 'clipboard unavailable'}
        if ($part -is [IO.MemoryStream]) {
            $part = [IO.MemoryStream]::new($part.ToArray())
        } elseif ($part -isnot [string]) {throw 'clipboard unavailable'}
        $prev.SetData($fmt,$false,$part)
    }
}
function Assert-Clipboard {
    if ($seq -ne [DeskTest]::GetClipboardSequenceNumber()) {throw 'clipboard changed'}
}
function Restore-Clipboard($expected) {
    if ($seq -ne [DeskTest]::GetClipboardSequenceNumber() -or [Windows.Forms.Clipboard]::GetText() -cne $expected) {return}
    if ($prev) {[Windows.Forms.Clipboard]::SetDataObject($prev,$true,6,60)} else {[Windows.Forms.Clipboard]::Clear()}
}
function Confirm-ZCode {
    $more = @($els | Where-Object {$_.Cached.Name -in '更多','More' -and $_.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and
        $_.Cached.BoundingRectangle.Top -lt $bounds.Top + 110})
    if ($more.Count -ne 1) {throw 'ambiguous session menu'}
    Save-Clipboard
    Assert-Active
    # ZCode can rebuild the accessibility tree as it becomes foreground.
    # Retry only the read-only menu lookup, never the paste or submission.
    for ($attempt=0; $attempt -lt 2; $attempt++) {
        Assert-Active
        if ($attempt) {
            $more = @(Get-Visible | Where-Object {$_.Cached.Name -in '更多','More' -and
                $_.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and
                $_.Cached.BoundingRectangle.Top -lt $bounds.Top + 110})
            if ($more.Count -ne 1) {throw 'ambiguous session menu'}
        }
        $more[0].GetCurrentPattern([Windows.Automation.ExpandCollapsePattern]::Pattern).Expand()
        foreach ($delay in 850,650,900) {
            Start-Sleep -Milliseconds $delay
            $copy = @(Get-Visible | Where-Object {$_.Cached.Name -in '复制会话 ID','Copy session ID'})
            if ($copy.Count) {break}
        }
        if ($copy.Count) {break}
    }
    if ($copy.Count -ne 1) {throw 'missing session action'}
    Assert-Active
    Assert-Clipboard
    $copy[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
    for ($i=0;$i -lt 25 -and $seq -eq [DeskTest]::GetClipboardSequenceNumber();$i++) {Start-Sleep -Milliseconds 100}
    Start-Sleep -Milliseconds 250
    $actual = [Windows.Forms.Clipboard]::GetText()
    if ($actual -cmatch '^sess_[0-9a-f-]{36}$') {Restore-Clipboard $actual}
    Start-Sleep -Milliseconds 850
    if ($seq -eq [DeskTest]::GetClipboardSequenceNumber() -or $actual -cne $id) {throw 'wrong session'}
    # The Electron session menu detaches the accessibility subtree.
    $fresh = @(Get-Visible | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Edit -and
        $_.Cached.BoundingRectangle.Width -gt 360 -and $_.Cached.Name -ceq $edit.Cached.Name})
    if ($fresh.Count -ne 1) {throw 'editor changed'}
    $script:edit = $fresh[0]
    $script:value = $edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
}
function Assert-Conversation {
    $log = Join-Path $HOME ('.workbuddy\logs\' + (Get-Date -Format yyyy-MM-dd) + '\sdk\conversations\operation.log')
    $read = Get-Content -LiteralPath $log -Encoding UTF8 -Tail 500 | Select-String ' get \{"conversationId":"([^"]+)"' | Select-Object -Last 1
    if (!$read -or $read.Matches[0].Groups[1].Value -cne $id) {throw 'inactive conversation'}
}
function Confirm-WorkBuddy {
    Assert-Conversation
    $files = @(Get-ChildItem -Path "$HOME\.workbuddy\projects\*\$id.jsonl" -File)
    if ($files.Count -ne 1 -or $files[0].Length -gt 16777216) {throw 'ambiguous transcript'}
    $title = $prompt = ''
    foreach ($line in [IO.File]::ReadLines($files[0].FullName)) {
        if ($line -notmatch 'ai-title|custom-title|<user_query>') {continue}
        $r = $line | ConvertFrom-Json
        if ($r.sessionId -cne $id) {continue}
        if ($r.type -eq 'ai-title') {$title = $r.aiTitle}
        if ($r.type -eq 'custom-title') {$title = $r.customTitle}
        if ($r.type -eq 'message' -and $r.role -eq 'user') {
            foreach ($part in $r.content) {
                if ($part.type -eq 'input_text' -and $part.text -cmatch '(?s)^<user_query>(.+)</user_query>$') {$prompt = $Matches[1].Trim()}
            }
        }
    }
    if (!$title -or $prompt.Length -lt 40) {throw 'insufficient transcript'}
    $labels = @($els | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Text})
    $head = @($labels | Where-Object {$_.Cached.Name -ceq $title -and $_.Cached.BoundingRectangle.Top -lt $bounds.Top + 145 -and $_.Cached.BoundingRectangle.Left -gt $bounds.Left + 320})
    $body = @($labels | Where-Object {$_.Cached.Name.Trim() -ceq $prompt -and $_.Cached.BoundingRectangle.Left -ge $rect.Left - 20})
    if ($head.Count -ne 1 -or $body.Count -ne 1) {throw 'unverified header or transcript'}
    $head[0]
    $body[0]
}
function Confirm-Trae {
    # A shared provider queue is not proof of which regional client owns it.
    $journal = [IO.File]::ReadAllText((Join-Path $data 'messaging\messages.json')) | ConvertFrom-Json
    $prior = @($journal.messages | Where-Object {$_.id -cmatch '^m-[a-f0-9]{12}$' -and $_.id -cne $request -and
        $_.to.sessionId -ceq ($client + ':' + $id) -and $_.state -eq 'started'})
    if (!$prior.Count) {throw 'unverified TRAE delivery'}
    $header = @($els | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Text -and
        $_.Cached.Name -ceq $pin.title -and $_.Cached.BoundingRectangle.Top -lt $bounds.Top + 200})
    $agent = @($els | Where-Object {$_.Cached.ClassName -match 'solo-lite-titlebar-action-btn' -and
        $_.Cached.Name -match '^(打开|Open) (TRAE )?IDE$'})
    # Restored windows only expose the latest part of the transcript.
    # Prefer the enrolled message, then a later handoff to this same session.
    $dots = @($els | Where-Object {$_.Cached.ClassName -match '^user-message-navigator__query-dot'})
    $marker = @()
    foreach ($delivery in @($pin.received) + @($prior | Sort-Object sentAtMs -Descending | ForEach-Object id)) {
        if ($delivery -cnotin $prior.id) {continue}
        $marker = @($dots | Where-Object {$_.Cached.Name -cmatch ('\[Agent HUD · [^·\]]+ · ' + [regex]::Escape($delivery) + ' (·|\])')})
        if ($marker.Count) {break}
    }
    if ($header.Count -ne 1 -or $agent.Count -ne 1 -or $marker.Count -ne 1 -or
        $edit.Current.ClassName -cne 'chat-input-v2-input-box-editable') {throw 'unverified TRAE Agent document'}
    $header[0]
    $agent[0]
    $marker[0]
}
function Assert-Editor {
    Assert-Active
    if ($edit.Current.IsOffscreen -or !$edit.Current.IsEnabled -or $value.Current.IsReadOnly) {throw 'editor unavailable'}
    if ($client -eq 'workbuddy') {Assert-Conversation}
    if ($trae -and $w.Current.Name -cne $pin.title) {throw 'task changed'}
    foreach ($a in $anchors) {
        if ($a.Current.IsOffscreen -or $a.Current.Name -cne $a.Cached.Name) {throw 'session changed'}
    }
}
function Read-Editor {
    $content = $value.Current.Value.Trim().Trim([char]0xfeff).Trim()
    if ($client -eq 'workbuddy' -and $content -ceq '今天帮你做些什么？@ 添加上下文，/调用技能与指令' -and
        $emptySend.Count -eq 1 -and !$emptySend[0].Current.IsEnabled) {return ''}
    return $content
}
function Test-SendTarget($target,$x,$y) {
    # UIA can see a transparent overlay that native mouse hit testing skips.
    # Require the original, still enabled Send control and the actual input window.
    $native = [DeskTest]::WindowFromPoint(([long]$y -shl 32) -bor ([long]$x -band 4294967295L))
    $sendControl = ($client -eq 'workbuddy' -and $target.Current.Name -in '发送','Send') -or
        ($trae -and $target.Current.ClassName -ceq 'chat-input-v2-send-button')
    return ($sendControl -and $emptySend.Count -eq 1 -and
        [DeskTest]::GetAncestor($native,2).ToInt32() -eq $h -and
        $target.Current.ProcessId -eq $w.Current.ProcessId -and
        $target.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and
        $target.Current.IsEnabled -and
        !$target.Current.IsOffscreen -and $target.Current.BoundingRectangle -eq $emptySend[0].Cached.BoundingRectangle -and
        $target.Current.BoundingRectangle.Contains($x,$y))
}
function Invoke-At($x,$y,$target,$button) {
    $script:point = [Drawing.Point]::new($x,$y)
    if (![DeskTest]::SetCursorPos($x,$y)) {throw 'pointer unavailable'}
    Start-Sleep -Milliseconds 120
    $hit = [Windows.Automation.AutomationElement]::FromPoint([Windows.Point]::new($x,$y))
    $sending = ($client -eq 'workbuddy' -or $trae) -and $target.Current.ControlType -eq [Windows.Automation.ControlType]::Button
    if ($sending -and $hit -and $hit.Current.ProcessId -ne $w.Current.ProcessId -and (Test-SendTarget $target $x $y)) {
        $hit = $target
    }
    $pane = $target.Current.ControlType -eq [Windows.Automation.ControlType]::Edit -and $hit.Current.ControlType -eq [Windows.Automation.ControlType]::Pane -and
        $hit.Current.ProcessId -eq $w.Current.ProcessId -and $hit.Current.BoundingRectangle.Width -ge $bounds.Width - 40 -and
        $target.Current.BoundingRectangle.Contains($x,$y) -and !$target.Current.IsOffscreen
    for ($i=0;$i -lt 4 -and !$pane -and $hit -and ![Windows.Automation.Automation]::Compare($hit,$target);$i++) {
        if ($hit.Current.ControlType -eq $target.Current.ControlType -and $hit.Current.Name -ceq $target.Current.Name -and
            $hit.Current.BoundingRectangle -eq $target.Current.BoundingRectangle) {$pane = $true; break}
        $hit = [Windows.Automation.TreeWalker]::RawViewWalker.GetParent($hit)
    }
    Assert-Active
    if (!$hit -or $hit.Current.ProcessId -ne $w.Current.ProcessId -or [Windows.Forms.Cursor]::Position -ne $point -or
        (!$pane -and ![Windows.Automation.Automation]::Compare($hit,$target))) {throw 'pointer moved'}
    if ($target.Current.ControlType -eq [Windows.Automation.ControlType]::Button -and (Read-Editor) -cne $wake) {throw 'draft changed'}
    if ($sending) {
        Assert-Editor
        if (!(Test-SendTarget $target $x $y) -or [Windows.Forms.Cursor]::Position -ne $point) {throw 'send target changed'}
    }
    [DeskTest]::mouse_event($button,0,0,0,[UIntPtr]::Zero)
    Start-Sleep -Milliseconds 95
    [DeskTest]::mouse_event(($button * 2),0,0,0,[UIntPtr]::Zero)
}
function Send-Signal {
    Save-Clipboard
    $old = [Windows.Forms.Cursor]::Position
    try {
        Assert-Editor
        if (Read-Editor) {throw 'draft'}
        $x = [int]($rect.Left + 44)
        $y = [int]($rect.Top + 21)
        if ($trae) {
            $x = [int]($rect.Left + $rect.Width/2)
            $y = [int]($rect.Top + $rect.Height/2)
        }
        Invoke-At $x $y $edit 2
        Assert-Clipboard
        [Windows.Forms.Clipboard]::SetText($wake)
        $script:seq = [DeskTest]::GetClipboardSequenceNumber()
        Invoke-At $x $y $edit 8
        Start-Sleep -Milliseconds 700
        if ($trae) {
            $paste = @(Get-Visible | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::MenuItem -and
                $_.Cached.Name -match '^(粘贴|Paste)(\s|$)' -and $_.Current.IsEnabled})
        } elseif ($client -eq 'workbuddy') {
            # A native Electron popup is outside the document. Only act on
            # an enabled Paste menu item, never on coordinates alone.
            $scale = [DeskTest]::GetDpiForWindow([IntPtr]$h) / 96
            $pt = [Windows.Point]::new(($x + 32*$scale),($y - 71*$scale))
            $paste = @([Windows.Automation.AutomationElement]::FromPoint($pt) | Where-Object {
                $_.Current.ProcessId -eq $w.Current.ProcessId -and $_.Current.IsEnabled -and
                $_.Current.ControlType -eq [Windows.Automation.ControlType]::MenuItem -and $_.Current.Name -in '粘贴','Paste'
            })
        } else {
            $paste = @($root.FindAll($ch,$all) | Where-Object {$_.Current.ProcessId -eq $w.Current.ProcessId} | ForEach-Object {
                $_.FindAll($ds,$all) | Where-Object {$_.Current.Name -match '^(粘贴|Paste)(\s|$)' -and $_.Current.IsEnabled}
            })
        }
        if ($paste.Count -ne 1) {throw 'no unique paste'}
        Assert-Active
        Assert-Clipboard
        if ($client -eq 'workbuddy' -or $trae) {Assert-Editor}
        if (Read-Editor) {throw 'draft changed'}
        if ($client -eq 'workbuddy' -or $trae) {
            $box = $paste[0].Current.BoundingRectangle
            Invoke-At ([int]($box.Left + $box.Width/2)) ([int]($box.Top + $box.Height/2)) $paste[0] 2
        } else {
            $paste[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
        }
        Start-Sleep -Milliseconds 800
    } finally {
        Restore-Clipboard $wake
        if ([Windows.Forms.Cursor]::Position -eq $point) {[Windows.Forms.Cursor]::Position = $old}
    }
    if ($client -eq 'zcode') {Confirm-ZCode}
    if ((Read-Editor) -cne $wake) {throw 'no signal'}
    if ($trae) {
        Assert-Editor
        $btn = $emptySend[0]
        if (!$btn.Current.IsEnabled -or $btn.Current.IsOffscreen -or
            $btn.Current.ClassName -cnotmatch '^chat-input-v2-send-button( |$)' -or
            $btn.Current.ProcessId -ne $w.Current.ProcessId) {throw 'no TRAE send action'}
        $box = $btn.Current.BoundingRectangle
        try {
            $old = [Windows.Forms.Cursor]::Position
            Invoke-At ([int]($box.Left + $box.Width/2)) ([int]($box.Top + $box.Height/2)) $btn 2
        } finally {
            if ([Windows.Forms.Cursor]::Position -eq $point) {[Windows.Forms.Cursor]::Position = $old}
        }
        return
    }
    if ($client -eq 'workbuddy') {
        Assert-Editor
        $box = $emptySend[0].Cached.BoundingRectangle
        $btn = $emptySend[0]
        if ($btn.Current.ProcessId -ne $w.Current.ProcessId -or $btn.Current.ControlType -ne [Windows.Automation.ControlType]::Button -or
            $btn.Current.IsOffscreen -or !$btn.Current.IsEnabled -or $btn.Current.Name -notin '发送','Send' -or (Read-Editor) -cne $wake) {throw 'no send action'}
        try {
            $old = [Windows.Forms.Cursor]::Position
            Invoke-At ([int]($box.Left + $box.Width/2)) ([int]($box.Top + $box.Height/2)) $btn 2
        } finally {
            if ([Windows.Forms.Cursor]::Position -eq $point) {[Windows.Forms.Cursor]::Position = $old}
        }
        return
    }
    $buttons = @(Find-Named $view '发送' | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Button})
    if (!$buttons.Count) {$buttons = @(Find-Named $view 'Send' | Where-Object {$_.Current.ControlType -eq [Windows.Automation.ControlType]::Button})}
    Assert-Editor
    if ($buttons.Count -ne 1 -or !$buttons[0].Current.IsEnabled -or (Read-Editor) -cne $wake) {throw 'no send action'}
    $buttons[0].GetCurrentPattern([Windows.Automation.InvokePattern]::Pattern).Invoke()
}
$mutex = New-Object Threading.Mutex($false,'Local\AgentHudDesktopInbox')
if (!$mutex.WaitOne(12000)) {return}
try {
    $wins = @($root.FindAll($ch,$all) | Where-Object {
        $(if ($trae) {$_.Current.Name -ceq $pin.title} else {!$_.Current.IsOffscreen -and $_.Current.Name -match '^(ZCode|WorkBuddy)$'}) -and
        (Get-Process -Id $_.Current.ProcessId -ErrorAction SilentlyContinue).Path -eq $app
    })
    if ($wins.Count -ne 1) {throw 'no unique window'}
    $w = $wins[0]
    if ($trae) {
        $wp = $w.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
        if ($wp.Current.WindowVisualState -eq [Windows.Automation.WindowVisualState]::Minimized) {
            if (!(Test-Queued)) {return}
            $wp.SetWindowVisualState([Windows.Automation.WindowVisualState]::Normal)
            Start-Sleep -Milliseconds 700
        }
        if ($w.Current.IsOffscreen -or $w.Current.BoundingRectangle.IsEmpty -or
            $w.Current.Name -cne $pin.title) {throw 'TRAE window unavailable'}
    }
    $bounds = $w.Current.BoundingRectangle
    $h = $w.Current.NativeWindowHandle
    for ($i=0;$i -lt 3 -and [DeskTest]::GetForegroundWindow().ToInt32() -ne $h;$i++) {
        try {
            $wp = $w.GetCurrentPattern([Windows.Automation.WindowPattern]::Pattern)
            $wp.SetWindowVisualState($wp.Current.WindowVisualState)
            $w.SetFocus()
        } catch {}
        [void](New-Object -ComObject WScript.Shell).AppActivate($w.Current.ProcessId)
        [void][DeskTest]::SetForegroundWindow([IntPtr]$h)
        Start-Sleep -Milliseconds 500
    }
    Assert-Active
    Start-Sleep -Milliseconds 900
    $view = $w
    if ($client -eq 'workbuddy') {
        $docs = @($w.FindAll($ch,$all) | Where-Object {$_.Current.ClassName -eq 'Chrome_RenderWidgetHostHWND'})
        if ($docs.Count -gt 1) {throw 'ambiguous document'}
        if ($docs.Count -eq 1) {$view = $docs[0]}
    }
    $els = @(Get-Visible)
    if ($els.Count -lt 15) {Start-Sleep -Seconds 1; $els = @(Get-Visible)}
    $editors = @($els | Where-Object {
        $_.Cached.ControlType -eq [Windows.Automation.ControlType]::Edit -and $_.Cached.BoundingRectangle.Width -gt 360 -and
        $_.Cached.BoundingRectangle.Top -gt $bounds.Top + $bounds.Height/2
    })
    if ($editors.Count -ne 1) {throw 'no unique editor'}
    if ($els | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and
        $_.Cached.Name -in '停止生成','停止','Stop','Stop generating','允许','Allow','批准','Approve','运行','Run','拒绝','Reject'}) {throw 'busy'}
    $emptySend = @($els | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and $_.Cached.Name -in '发送','Send'})
    if ($trae) {
        $emptySend = @($els | Where-Object {$_.Cached.ControlType -eq [Windows.Automation.ControlType]::Button -and
            $_.Cached.ClassName -cmatch '^chat-input-v2-send-button( |$)'})
    }
    if ($emptySend.Count -ne 1 -or $emptySend[0].Current.IsEnabled) {throw 'composer busy'}
    $edit = $editors[0]
    $rect = $edit.Current.BoundingRectangle
    $value = $edit.GetCurrentPattern([Windows.Automation.ValuePattern]::Pattern)
    if (Read-Editor) {throw 'draft'}
    if ($client -eq 'workbuddy') {$anchors = @(Confirm-WorkBuddy)}
    elseif ($trae) {$anchors = @(Confirm-Trae)}
    elseif ($client -eq 'zcode') {Confirm-ZCode}
    else {throw 'unsupported'}
    Assert-Editor
    Send-Signal
} finally {
    $mutex.ReleaseMutex()
    $mutex.Dispose()
}
