<#
    install.ps1

    One-click install / update of the STOP Auto-Sync tools on THIS PC.
    Normally started by install.cmd, which the web app offers as a download
    ("StopAutoUpdate-Setup.cmd") -- a browser cannot write scripts to a fixed
    folder or create a Desktop shortcut by itself, so this does it instead.

    What it does:
      1. Downloads the latest tool scripts from the web app into a staging
         folder and checks every file (not empty, not an HTML error page,
         .ps1 files parse without syntax errors). If ANY file fails, nothing
         is installed -- the existing install is left untouched.
      2. Copies them into a fixed folder: %USERPROFILE%\StopAutoUpdate\tools
         (overwrites older copies = this is also the UPDATE path).
      3. Creates/refreshes the Desktop shortcut "STOP Auto-Update - Notes Sync".
      4. Asks (Y/N) whether to register the monthly Scheduled Tasks on this PC.
      5. Runs check-setup.ps1 and shows the result.

    Re-run any time to update the scripts to the latest version.
    Keep this file ASCII-only (Thai codepage 874 -- see HANDOFF.md).

    Usage:
        powershell -ExecutionPolicy Bypass -File install.ps1
        powershell -ExecutionPolicy Bypass -File install.ps1 -Schedule Yes
#>

param(
    [string]$BaseUrl    = 'https://stop-auto-update.supasiao.workers.dev/tools',
    [string]$InstallDir = (Join-Path $env:USERPROFILE 'StopAutoUpdate\tools'),
    # Ask = prompt Y/N; Yes/No = skip the prompt
    [ValidateSet('Ask', 'Yes', 'No')]
    [string]$Schedule   = 'Ask'
)

$Files = @(
    'export-stop-from-notes.ps1', 'export-stop-from-notes.cmd',
    'create-desktop-shortcut.ps1', 'create-desktop-shortcut.cmd',
    'setup-scheduled-export.ps1', 'setup-scheduled-export.cmd',
    'check-setup.ps1', 'check-setup.cmd'
)
$TaskPrefix = 'StopAutoUpdate_ExportFromNotes'
# Passed explicitly to setup-scheduled-export.ps1 so this script knows exactly
# which task names it created (needed to clean up any OTHER old ones safely).
$ScheduleDay   = 5
$ScheduleTimes = @('11:00', '23:00')

function Write-Info($msg)  { Write-Host $msg -ForegroundColor Cyan }
function Write-Ok($msg)    { Write-Host $msg -ForegroundColor Green }
function Write-Warn2($msg) { Write-Host $msg -ForegroundColor Yellow }
function Write-Err2($msg)  { Write-Host $msg -ForegroundColor Red }

Write-Info "STOP Auto-Update -- install / update tools"
Write-Info "  from: $BaseUrl"
Write-Info "  to:   $InstallDir"
Write-Info ""

# -- 1. Download into staging + validate ---------------------------------
try { [Net.ServicePointManager]::SecurityProtocol = [Net.SecurityProtocolType]::Tls12 } catch { }
try { [Net.WebRequest]::DefaultWebProxy.Credentials = [Net.CredentialCache]::DefaultNetworkCredentials } catch { }

$staging = Join-Path $env:TEMP ('StopAutoUpdate-staging-' + [guid]::NewGuid().ToString('N'))
New-Item -ItemType Directory -Path $staging -Force | Out-Null
$cacheBust = [DateTime]::UtcNow.Ticks
$failed = @()

Write-Info "[1/5] Downloading $($Files.Count) files..."
foreach ($f in $Files) {
    $dest = Join-Path $staging $f
    try {
        Invoke-WebRequest -UseBasicParsing -Uri "$BaseUrl/$f`?v=$cacheBust" -OutFile $dest -ErrorAction Stop
        $text = [IO.File]::ReadAllText($dest)
        if ($text.Trim().Length -eq 0) { throw 'downloaded file is empty' }
        if ($text.TrimStart() -match '^(?i)<!doctype|^(?i)<html') { throw 'server returned an HTML page instead of the script' }
        if ($f -like '*.ps1') {
            $errs = $null
            [void][System.Management.Automation.Language.Parser]::ParseInput($text, [ref]$null, [ref]$errs)
            if ($errs -and $errs.Count -gt 0) { throw "syntax error in downloaded script: $($errs[0].Message)" }
        }
        Write-Ok "  -> $f"
    } catch {
        $failed += $f
        Write-Err2 "  -> $f FAILED: $($_.Exception.Message)"
    }
}

if ($failed.Count -gt 0) {
    Remove-Item -Recurse -Force $staging -ErrorAction SilentlyContinue
    Write-Err2 ""
    Write-Err2 "FAILED: $($failed.Count) file(s) could not be downloaded. Nothing was installed or changed."
    Write-Err2 "Check the internet/proxy connection, then run the installer again."
    exit 1
}

# -- 2. Copy into the install folder ---------------------------------------
Write-Info "[2/5] Installing into $InstallDir ..."
try {
    New-Item -ItemType Directory -Path $InstallDir -Force | Out-Null
    foreach ($f in $Files) {
        Copy-Item -Path (Join-Path $staging $f) -Destination (Join-Path $InstallDir $f) -Force -ErrorAction Stop
        try { Unblock-File -Path (Join-Path $InstallDir $f) -ErrorAction Stop } catch { }
    }
} catch {
    Write-Err2 "FAILED to copy files: $($_.Exception.Message)"
    Write-Err2 "Some scripts in $InstallDir may now be a mix of old and new versions."
    Write-Err2 "Close any running export window, then run the installer again to repair."
    exit 1
} finally {
    Remove-Item -Recurse -Force $staging -ErrorAction SilentlyContinue
}
Write-Ok "  -> done"

$problems = @()

# Child scripts report failure via 'exit 1'. A script that ends WITHOUT calling
# exit leaves $LASTEXITCODE untouched, so reset it before each call.
function Invoke-Child($scriptName, [hashtable]$childArgs = @{}) {
    $global:LASTEXITCODE = 0
    # Out-Host: any stray pipeline output from the child goes to the screen,
    # not into this function's return value.
    & (Join-Path $InstallDir $scriptName) @childArgs | Out-Host
    return ($LASTEXITCODE -eq 0)
}

# -- 3. Desktop shortcut -----------------------------------------------------
Write-Info "[3/5] Creating Desktop shortcut..."
if (-not (Invoke-Child 'create-desktop-shortcut.ps1')) { $problems += 'Desktop shortcut was NOT created' }

# -- 4. Scheduled Tasks (optional) ----------------------------------------
Write-Info ""
Write-Info "[4/5] Monthly Scheduled Task"
$existing = @()
$taskQueryOk = $true
try { $existing = @(Get-ScheduledTask -ErrorAction Stop | Where-Object { $_.TaskName -like "$TaskPrefix*" }) } catch {
    $taskQueryOk = $false
    Write-Warn2 "  WARNING: could not read Task Scheduler: $($_.Exception.Message)"
    Write-Warn2 "  Old tasks (if any) cannot be checked or cleaned up automatically."
    $problems += "could not read Task Scheduler -- open Task Scheduler and check for old '$TaskPrefix*' tasks by hand"
}
if ($existing.Count -gt 0) {
    Write-Info "  Existing task(s) on this PC:"
    foreach ($t in $existing) {
        $when = ''
        try {
            $when = (@($t.Triggers) | ForEach-Object {
                $hhmm = try { ([datetime]$_.StartBoundary).ToString('HH:mm') } catch { '?' }
                $days = try { (@($_.DaysOfMonth) -join ',') } catch { '' }
                if ($days) { "day $days at $hhmm" } else { "at $hhmm" }
            }) -join '; '
        } catch { }
        Write-Host ("    - {0} [{1}]: {2}" -f $t.TaskName, $when, ((@($t.Actions) | ForEach-Object { $_.Arguments }) -join ' | '))
    }
}

$doSchedule = $false
if ($Schedule -eq 'Yes') { $doSchedule = $true }
elseif ($Schedule -eq 'Ask') {
    Write-Host ""
    Write-Host "  Only the PC that does the monthly export needs this." -ForegroundColor Gray
    Write-Host ("  Schedule that will be set: day {0} of every month at {1}." -f $ScheduleDay, ($ScheduleTimes -join ' and ')) -ForegroundColor Gray
    if ($existing.Count -gt 0) {
        Write-Host "  Any existing task above will be REPLACED by that schedule (only after the new one is created OK)." -ForegroundColor Gray
    }
    Write-Host "  Answer N on a PC that is only used for testing." -ForegroundColor Gray
    $ans = Read-Host '  Set up / refresh the monthly Scheduled Task on THIS PC? (Y/N)'
    $doSchedule = ($ans -match '^\s*[Yy]')
}

if ($doSchedule) {
    # CREATE FIRST, then clean up. If registering the new tasks fails (e.g. IT
    # policy blocks schtasks), the old tasks are left exactly as they were, so
    # the monthly export keeps running instead of silently disappearing.
    if (-not (Invoke-Child 'setup-scheduled-export.ps1' @{ Day = $ScheduleDay; Times = $ScheduleTimes })) {
        $problems += 'Scheduled Task was NOT registered (any old tasks were left untouched)'
    } else {
        # setup-scheduled-export replaces only the names it creates; any other
        # task with our prefix (made earlier with different -Times) would keep
        # running an OLD copy of the script and overwrite stop_export.csv.
        $newNames = @($ScheduleTimes | ForEach-Object { "${TaskPrefix}_" + ($_ -replace ':', '') })
        foreach ($t in @($existing | Where-Object { $newNames -notcontains $_.TaskName })) {
            try {
                Unregister-ScheduledTask -TaskName $t.TaskName -TaskPath $t.TaskPath -Confirm:$false -ErrorAction Stop
                Write-Info "  -> removed old task '$($t.TaskName)'"
            } catch {
                Write-Warn2 "  -> could not remove old task '$($t.TaskName)': $($_.Exception.Message)"
                $problems += "old task '$($t.TaskName)' could not be removed (delete it in Task Scheduler)"
            }
        }
    }
} else {
    Write-Info "  -> skipped"
    # Windows paths are case-insensitive -- compare that way.
    $stale = @($existing | Where-Object { ((@($_.Actions) | ForEach-Object { $_.Arguments }) -join ' ').IndexOf($InstallDir, [StringComparison]::OrdinalIgnoreCase) -lt 0 })
    if (-not $taskQueryOk) {
        Write-Warn2 "  NOTE: Task Scheduler could not be read, so old tasks were NOT checked (see warning above)."
    } elseif ($stale.Count -gt 0) {
        Write-Warn2 "  NOTE: the existing task(s) above still run scripts from ANOTHER folder (old copy)."
        Write-Warn2 "        Run this installer again and answer Y to point them at the updated scripts."
    }
}

# -- 5. Health check ----------------------------------------------------------
Write-Info ""
Write-Info "[5/5] Running check-setup..."
# check-setup exits 1 on a brand-new PC simply because no CSV exists yet --
# that is expected, so its exit code is NOT treated as an install failure.
[void](Invoke-Child 'check-setup.ps1')

Write-Host ""
if ($problems.Count -gt 0) {
    Write-Err2 "Install finished WITH PROBLEMS (scripts are in: $InstallDir):"
    foreach ($p in $problems) { Write-Err2 "  - $p" }
    Write-Err2 "Fix the item(s) above (see the messages printed earlier), then run the installer again."
    exit 1
}
Write-Ok "Install / update finished. Scripts are in: $InstallDir"
Write-Ok "Next: open Lotus Notes (log in), double-click 'STOP Auto-Update - Notes Sync' on the Desktop,"
Write-Ok "then in the web app press 'Auto-Sync' and link %USERPROFILE%\StopExport\stop_export.csv (first time only)."
exit 0
