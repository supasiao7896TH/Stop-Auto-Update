<#
    create-desktop-shortcut.ps1

    One-time setup: creates a Desktop shortcut (.lnk) that double-clicks
    straight into export-stop-from-notes.cmd (real export, not -DryRun),
    so whoever runs the monthly close-out doesn't need to open a terminal
    or navigate to this tools folder at all.

    Uses [Environment]::GetFolderPath('Desktop') so this works correctly
    even when Desktop is redirected into OneDrive Known Folder Move (common
    on this network) -- it always resolves to wherever Explorer actually
    shows the Desktop on the PC this is run on.

    Run this ONCE per PC (per Windows user login). Re-run it any time --
    it just overwrites the same shortcut file.

    Usage:
        powershell -ExecutionPolicy Bypass -File create-desktop-shortcut.ps1
    (or just double-click create-desktop-shortcut.cmd)
#>

$ScriptDir   = Split-Path -Parent $MyInvocation.MyCommand.Path
$TargetCmd   = Join-Path $ScriptDir 'export-stop-from-notes.cmd'
$Desktop     = [Environment]::GetFolderPath('Desktop')
$ShortcutPath = Join-Path $Desktop 'STOP Auto-Update - Notes Sync.lnk'

function Write-Info($msg) { Write-Host $msg -ForegroundColor Cyan }
function Write-Ok($msg)   { Write-Host $msg -ForegroundColor Green }
function Write-Err2($msg) { Write-Host $msg -ForegroundColor Red }

if (-not (Test-Path $TargetCmd)) {
    Write-Err2 "FAILED: could not find export-stop-from-notes.cmd next to this setup script."
    exit 1
}

Write-Info "Creating Desktop shortcut..."
Write-Info "  Target:   $TargetCmd"
Write-Info "  Shortcut: $ShortcutPath"

try {
    $wsh = New-Object -ComObject WScript.Shell
    $shortcut = $wsh.CreateShortcut($ShortcutPath)
    $shortcut.TargetPath = $TargetCmd
    $shortcut.WorkingDirectory = $ScriptDir
    $shortcut.Description = 'Export STOP Observation (Production 1) from Lotus Notes as a CSV for the Stop Auto-Update web app'
    $shortcut.WindowStyle = 1
    $shortcut.Save()
} catch {
    Write-Err2 "FAILED to create shortcut: $($_.Exception.Message)"
    exit 1
}

if (-not (Test-Path $ShortcutPath)) {
    Write-Err2 "FAILED: shortcut file was not created."
    exit 1
}

Write-Ok ""
Write-Ok "Done. Double-click the new Desktop icon any time to run a real export"
Write-Ok "(not -DryRun) -- it writes stop_export.csv, ready for the web app's Auto-Sync button to pick up."
