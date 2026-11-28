<#
    check-setup.ps1

    READ-ONLY health check for the STOP Auto-Sync setup on THIS PC. Run it
    when the monthly auto-export stops working (most often: after moving to
    a new PC, where none of the per-PC setup carries over).

    It changes nothing on the PC. The only thing it writes is its own report
    file: %USERPROFILE%\StopExport\check_report.txt (send that file to
    whoever is helping you debug).

    It deliberately does NOT connect to Lotus Notes (no Initialize() call) --
    that can pop up a password prompt or hit "ID file is locked". To test the
    real Notes connection + database access, run afterwards:
        export-stop-from-notes.cmd -DryRun

    Checks:
      1. All tool scripts present next to this file
      2. Lotus Notes COM registration + 32/64-bit match with this PowerShell
      3. Lotus Notes client currently running (info)
      4. Desktop shortcut exists and points at a real file
      5. Scheduled Tasks exist, point at a real file, last run result
      6. stop_export.csv exists, header, row count, last modified
      7. export_log.txt last lines
      8. ExecutionPolicy (info)

    Keep this file ASCII-only (Thai codepage 874 breaks non-ASCII in .ps1
    files without BOM -- see HANDOFF.md).

    Usage:
        powershell -ExecutionPolicy Bypass -File check-setup.ps1
    (or just double-click check-setup.cmd)
#>

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$ExportDir   = Join-Path $env:USERPROFILE 'StopExport'
$CsvPath     = Join-Path $ExportDir 'stop_export.csv'
$LogPath     = Join-Path $ExportDir 'export_log.txt'
$ReportPath  = Join-Path $ExportDir 'check_report.txt'
$TaskPrefix  = 'StopAutoUpdate_ExportFromNotes'
$ShortcutName = 'STOP Auto-Update - Notes Sync.lnk'
$ExpectedHeader = 'Observer,Section,Count,Year,Month'
$ExportScript = Join-Path $ScriptDir 'export-stop-from-notes.ps1'
$Ps32Path    = Join-Path $env:SystemRoot 'SysWOW64\WindowsPowerShell\v1.0\powershell.exe'

$report = New-Object System.Collections.Generic.List[string]
$counts = @{ PASS = 0; WARN = 0; FAIL = 0; INFO = 0 }

function Out-Line($text, $color) {
    if ($color) { Write-Host $text -ForegroundColor $color } else { Write-Host $text }
    $report.Add($text)
}

function Add-Result($status, $title, $detail, $fix) {
    $counts[$status]++
    $color = switch ($status) { 'PASS' { 'Green' } 'WARN' { 'Yellow' } 'FAIL' { 'Red' } default { 'Gray' } }
    Out-Line ("  [{0}] {1}" -f $status, $title) $color
    foreach ($d in @($detail)) { if ($d) { Out-Line ("         {0}" -f $d) } }
    if ($fix) { Out-Line ("         FIX: {0}" -f $fix) 'Cyan' }
}

function Out-Section($title) {
    Out-Line ''
    Out-Line ("== {0} ==" -f $title) 'White'
}

# Read a registry value from an explicit 32-bit or 64-bit view, regardless of
# whether this PowerShell process itself is 32-bit or 64-bit.
function Get-RegValue($hive, $view, $subKey, $valueName) {
    try {
        $base = [Microsoft.Win32.RegistryKey]::OpenBaseKey($hive, $view)
        $key = $base.OpenSubKey($subKey)
        if (-not $key) { return $null }
        $val = $key.GetValue($valueName)
        $key.Close()
        return $val
    } catch { return $null }
}

$HKLM = [Microsoft.Win32.RegistryHive]::LocalMachine
$HKCU = [Microsoft.Win32.RegistryHive]::CurrentUser
$V64  = [Microsoft.Win32.RegistryView]::Registry64
$V32  = [Microsoft.Win32.RegistryView]::Registry32

$isPs64 = [Environment]::Is64BitProcess

Out-Line "STOP Auto-Update -- setup check"
Out-Line ("Time:        {0}" -f (Get-Date -Format 'yyyy-MM-dd HH:mm:ss'))
Out-Line ("Computer:    {0}" -f $env:COMPUTERNAME)
Out-Line ("User:        {0}" -f $env:USERNAME)
Out-Line ("Tools dir:   {0}" -f $ScriptDir)
Out-Line ("PowerShell:  {0} ({1})" -f $PSVersionTable.PSVersion, $(if ($isPs64) { '64-bit' } else { '32-bit' }))
Out-Line ("Windows:     {0}" -f $(if ([Environment]::Is64BitOperatingSystem) { '64-bit' } else { '32-bit' }))

# -- 1. Tool files ----------------------------------------------------------
Out-Section '1. Tool script files'
$needed = @(
    'export-stop-from-notes.ps1', 'export-stop-from-notes.cmd',
    'create-desktop-shortcut.ps1', 'create-desktop-shortcut.cmd',
    'setup-scheduled-export.ps1', 'setup-scheduled-export.cmd'
)
$missing = @($needed | Where-Object { -not (Test-Path (Join-Path $ScriptDir $_)) })
if ($missing.Count -eq 0) {
    Add-Result 'PASS' "All $($needed.Count) script files found in this folder"
} else {
    Add-Result 'FAIL' "Missing $($missing.Count) script file(s)" ($missing | ForEach-Object { "missing: $_" }) 'Copy the whole tools folder again (all files together in one folder).'
}

# -- 2. Lotus Notes COM registration + bitness -----------------------------
Out-Section '2. Lotus Notes installation / COM registration'

$notesPath = $null
foreach ($v in @($V64, $V32)) {
    foreach ($k in @('SOFTWARE\Lotus\Notes', 'SOFTWARE\IBM\Notes', 'SOFTWARE\HCL\Notes')) {
        if (-not $notesPath) {
            $p = Get-RegValue $HKLM $v $k 'Path'
            if (-not $p) { $p = Get-RegValue $HKCU $v $k 'Path' }
            if ($p) { $notesPath = $p }
        }
    }
}
if ($notesPath) { Add-Result 'INFO' "Notes install path from registry: $notesPath" }
else { Add-Result 'INFO' 'Notes install path not found in registry (not fatal by itself -- COM check below is what matters)' }

# For each ProgID the export script tries, find its CLSID and which bitness
# can load it. InprocServer32 = DLL, only loadable by a process of the SAME
# bitness. LocalServer32 = separate exe, works from either bitness.
$anyUsable = $false
$only32 = $false
foreach ($progId in @('Lotus.NotesSession', 'Notes.NotesSession')) {
    $clsid = $null
    foreach ($h in @($HKCU, $HKLM)) {
        foreach ($v in @($V64, $V32)) {
            if (-not $clsid) { $clsid = Get-RegValue $h $v "SOFTWARE\Classes\$progId\CLSID" '' }
        }
    }
    if (-not $clsid) {
        Add-Result 'INFO' "ProgID '$progId': not registered"
        continue
    }
    $found = @()
    foreach ($pair in @(@{ V = $V64; L = '64-bit' }, @{ V = $V32; L = '32-bit' })) {
        foreach ($h in @($HKCU, $HKLM)) {
            foreach ($srv in @('InprocServer32', 'LocalServer32')) {
                $path = Get-RegValue $h $pair.V "SOFTWARE\Classes\CLSID\$clsid\$srv" ''
                if ($path) { $found += [pscustomobject]@{ Bits = $pair.L; Kind = $srv; Path = $path } }
            }
        }
    }
    $found = @($found | Sort-Object Bits, Kind, Path -Unique)
    $details = @("CLSID $clsid") + @($found | ForEach-Object { "$($_.Bits) $($_.Kind): $($_.Path)" })

    $myBits = if ($isPs64) { '64-bit' } else { '32-bit' }
    $usable = @($found | Where-Object { $_.Kind -eq 'LocalServer32' -or $_.Bits -eq $myBits }).Count -gt 0
    if ($usable) {
        $anyUsable = $true
        Add-Result 'PASS' "ProgID '$progId' registered and loadable from this $myBits PowerShell" $details
    } elseif ($found.Count -gt 0) {
        if (@($found | Where-Object { $_.Bits -eq '32-bit' }).Count -gt 0) { $only32 = $true }
        Add-Result 'WARN' "ProgID '$progId' registered, but only for the OTHER bitness" $details
    } else {
        Add-Result 'WARN' "ProgID '$progId' has a CLSID but no server path registered" $details
    }
}

if (-not $anyUsable) {
    if ($only32 -and $isPs64) {
        Add-Result 'FAIL' 'Lotus Notes COM is 32-bit only, but the scripts run with 64-bit PowerShell' @(
            'This is very likely why the export cannot connect on this PC.',
            "Test with 32-bit PowerShell: `"$Ps32Path`" -ExecutionPolicy Bypass -File `"$ExportScript`" -DryRun"
        ) 'If that test works, ask for the .cmd files and Scheduled Task to be switched to 32-bit PowerShell.'
    } else {
        Add-Result 'FAIL' 'No usable Lotus Notes COM object found on this PC' @(
            'Lotus/HCL Notes client is probably not installed (or not fully installed) on this PC.'
        ) 'Install the Lotus Notes client via IT, log in once, then run this check again.'
    }
}

# -- 3. Notes running -------------------------------------------------------
Out-Section '3. Lotus Notes client running right now'
$procs = @(Get-Process -Name 'nlnotes', 'notes', 'notes2', 'ntaskldr' -ErrorAction SilentlyContinue)
if ($procs.Count -gt 0) {
    Add-Result 'INFO' ("Running: {0}" -f (($procs | Select-Object -ExpandProperty ProcessName -Unique) -join ', ')) 'The export reuses this logged-in session. If you get "ID file is locked", end these in Task Manager, open Notes again and log in fully.'
} else {
    Add-Result 'INFO' 'Lotus Notes is not running' 'Before running the export by hand, open Lotus Notes and log in first.'
}

# -- 4. Desktop shortcut ----------------------------------------------------
Out-Section '4. Desktop shortcut'
$desktop = [Environment]::GetFolderPath('Desktop')
$lnk = Join-Path $desktop $ShortcutName
if (-not (Test-Path $lnk)) {
    Add-Result 'FAIL' 'Desktop shortcut not found' "expected: $lnk" 'Double-click create-desktop-shortcut.cmd in this folder.'
} else {
    $target = $null
    try { $target = (New-Object -ComObject WScript.Shell).CreateShortcut($lnk).TargetPath } catch { }
    if (-not $target) {
        Add-Result 'WARN' 'Desktop shortcut exists but its target could not be read' "shortcut: $lnk" 'Double-click create-desktop-shortcut.cmd to recreate it.'
    } elseif (-not (Test-Path $target)) {
        Add-Result 'FAIL' 'Desktop shortcut points at a file that does not exist' @("shortcut: $lnk", "target:   $target", '(typical when the shortcut was copied from the old PC)') 'Double-click create-desktop-shortcut.cmd in this folder to recreate it.'
    } else {
        Add-Result 'PASS' 'Desktop shortcut OK' "target: $target"
    }
}

# -- 5. Scheduled Tasks ----------------------------------------------------
Out-Section '5. Scheduled Tasks (monthly auto-export)'
$tasks = @()
try { $tasks = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskName -like "$TaskPrefix*" }) } catch {
    Add-Result 'WARN' "Could not read Task Scheduler: $($_.Exception.Message)"
}
if ($tasks.Count -eq 0) {
    Add-Result 'FAIL' "No scheduled task named $TaskPrefix* found" $null 'Double-click setup-scheduled-export.cmd in this folder.'
} else {
    foreach ($t in $tasks) {
        $actionText = (@($t.Actions) | ForEach-Object { "$($_.Execute) $($_.Arguments)" }) -join ' | '
        $scriptInTask = $null
        if ($actionText -match '-File\s+"([^"]+)"') { $scriptInTask = $Matches[1] }
        elseif ($actionText -match '-File\s+(\S+)') { $scriptInTask = $Matches[1] }

        $info = $null
        try { $info = Get-ScheduledTaskInfo -TaskName $t.TaskName -TaskPath $t.TaskPath -ErrorAction Stop } catch { }
        $lastRun = if ($info -and $info.LastRunTime -and $info.LastRunTime.Year -gt 2000) { $info.LastRunTime.ToString('yyyy-MM-dd HH:mm') } else { 'never' }
        $nextRun = if ($info -and $info.NextRunTime) { $info.NextRunTime.ToString('yyyy-MM-dd HH:mm') } else { 'unknown' }
        $result  = if ($info) { $info.LastTaskResult } else { $null }
        $resultText = switch ($result) {
            0       { '0 (success)' }
            267011  { '267011 (has not run yet)' }
            267009  { '267009 (currently running)' }
            1       { '1 (script exited with error -- see export_log.txt)' }
            $null   { 'unknown' }
            default { "$result (0x{0:X})" -f $result }
        }
        $details = @("state: $($t.State)", "action: $actionText", "last run: $lastRun   result: $resultText", "next run: $nextRun")

        if (-not $scriptInTask -or -not (Test-Path $scriptInTask)) {
            Add-Result 'FAIL' "Task '$($t.TaskName)' points at a script that does not exist" $details 'Double-click setup-scheduled-export.cmd in this folder (it replaces the old tasks).'
        } elseif ($t.State -eq 'Disabled') {
            Add-Result 'WARN' "Task '$($t.TaskName)' is DISABLED" $details 'Enable it in Task Scheduler, or re-run setup-scheduled-export.cmd.'
        } elseif ($result -ne $null -and $result -ne 0 -and $result -ne 267011 -and $result -ne 267009) {
            Add-Result 'WARN' "Task '$($t.TaskName)' last run did not succeed" $details 'Check export_log.txt (section 7) and run the Desktop shortcut by hand to see the error.'
        } else {
            Add-Result 'PASS' "Task '$($t.TaskName)' OK" $details
        }
    }
}

# -- 6. CSV output ----------------------------------------------------------
Out-Section '6. Export CSV'
if (-not (Test-Path $CsvPath)) {
    Add-Result 'FAIL' 'stop_export.csv not found' "expected: $CsvPath" 'Open Lotus Notes, log in, then double-click the Desktop shortcut once.'
} else {
    $file = Get-Item $CsvPath
    $lines = @(Get-Content -Path $CsvPath -Encoding UTF8)
    $header = if ($lines.Count -gt 0) { $lines[0].Trim() } else { '' }
    $dataRows = [Math]::Max(0, $lines.Count - 1)
    $ageDays = [int]((Get-Date) - $file.LastWriteTime).TotalDays
    $monthInfo = ''
    if ($dataRows -gt 0) {
        $f = $lines[1] -replace '"', '' -split ','
        if ($f.Count -ge 5) { $monthInfo = "data month: $($f[3])-$($f[4])" }
    }
    $details = @("path: $CsvPath", "last modified: $($file.LastWriteTime.ToString('yyyy-MM-dd HH:mm')) ($ageDays day(s) ago)", "observer rows: $dataRows", $monthInfo)

    if ($header -ne $ExpectedHeader) {
        Add-Result 'FAIL' 'stop_export.csv has an unexpected header' ($details + "header: '$header'") 'Run the Desktop shortcut again to regenerate it.'
    } elseif ($dataRows -eq 0) {
        Add-Result 'WARN' 'stop_export.csv has no observer rows' $details 'Run export-stop-from-notes.cmd -DryRun to see what the Notes view returns.'
    } elseif ($ageDays -gt 40) {
        Add-Result 'WARN' 'stop_export.csv is older than 40 days (monthly export has probably not been running)' $details 'Check section 5, then run the Desktop shortcut by hand.'
    } else {
        Add-Result 'PASS' 'stop_export.csv OK' $details
    }
}

# -- 7. Export log ----------------------------------------------------------
Out-Section '7. export_log.txt (last 5 lines)'
if (-not (Test-Path $LogPath)) {
    Add-Result 'INFO' 'export_log.txt not found yet (the export has never run on this PC/user)'
} else {
    $tail = @(Get-Content -Path $LogPath -Encoding UTF8 -Tail 5)
    $last = if ($tail.Count -gt 0) { $tail[-1] } else { '' }
    if ($last -match '\sFAIL\s') {
        Add-Result 'WARN' 'Last export attempt FAILED' $tail 'Run the Desktop shortcut by hand to see the full error on screen.'
    } elseif ($last -match 'naInSection=([1-9]\d*)') {
        Add-Result 'WARN' "Last export: $($Matches[1]) STOP(s) of this section have no valid Year/Month in Notes (shown 'N/A') and are NOT counted" $tail 'See naNames= above; ask those people to fill in the incident date of those documents in Lotus Notes.'
    } else {
        Add-Result 'INFO' 'Recent log entries' $tail
    }
}

# -- 8. Execution policy ----------------------------------------------------
Out-Section '8. PowerShell ExecutionPolicy (info only)'
$pol = @(Get-ExecutionPolicy -List | ForEach-Object { "$($_.Scope)=$($_.ExecutionPolicy)" })
Add-Result 'INFO' 'The .cmd files use -ExecutionPolicy Bypass, so this does not block them' ($pol -join '  ')

# -- Summary ----------------------------------------------------------------
Out-Section 'Summary'
Out-Line ("  PASS={0}  WARN={1}  FAIL={2}" -f $counts.PASS, $counts.WARN, $counts.FAIL) $(if ($counts.FAIL -gt 0) { 'Red' } elseif ($counts.WARN -gt 0) { 'Yellow' } else { 'Green' })
Out-Line '  Not checked here (browser side): the web app Auto-Sync link to stop_export.csv.'
Out-Line '  On a new PC/browser, open the web app in Chrome/Edge -> "Auto-Sync" -> link the CSV once (tools\README.md step 5).'
Out-Line '  To test the real Lotus Notes connection: export-stop-from-notes.cmd -DryRun'

try {
    if (-not (Test-Path $ExportDir)) { New-Item -ItemType Directory -Path $ExportDir -Force | Out-Null }
    $utf8Bom = New-Object System.Text.UTF8Encoding($true)
    [System.IO.File]::WriteAllLines($ReportPath, $report.ToArray(), $utf8Bom)
    Write-Host ''
    Write-Host "Report saved to: $ReportPath" -ForegroundColor Cyan
} catch {
    Write-Host "Could not save report file: $($_.Exception.Message)" -ForegroundColor Yellow
}

if ($counts.FAIL -gt 0) { exit 1 } else { exit 0 }
