<#
    export-stop-from-notes.ps1

    Connect to Lotus Notes via COM automation, read the STOP Observation
    view (a flat list of individual observation submissions -- one row per
    observer per incident, NOT pre-aggregated), filter it down to one
    month, tally how many rows each observer has, and write that tally out
    as a CSV the Stop Auto-Update web app can import.

    Sibling script / same pattern as ../../IPS Auto Update/tools/export-kaizen-from-notes.ps1
    (different Lotus Notes database, same COM automation approach).

    Column layout confirmed via -InspectFields against real production data
    (2026-09-04, samples spanning incident years 2002/2008/2009/2010/2011):
    ColumnValues[0]=Year [1]=Month(number) [2]=Month(abbrev) [3]=Section
    [4]=Observer [5]=Date-of-incident (formatted text, no year -- display
    only, NOT used for filtering) [6]=Title [7]=Doc Status [8]=Immediate Act
    [9]=Observe at [10]=Type [11]=Duration(hrs) [12]=Severity
    [13]=Next Performer [14]=count(always '1').

    Year/Month are read directly from ColumnValues[0]/[1] -- confirmed
    against the NotesDocument's own 'Dodate'/'OBSDate' items (both matched
    exactly on all 5 sample docs; the item literally named 'date' is the
    document's creation/submission timestamp, NOT the incident date, and
    must never be used for filtering).

    No Domino-level view categorization was observed via COM in those 5
    samples (no IsCategory=true entries) -- Section is read as a plain
    per-row column (index 3), not tracked via category headers.

    Usage:
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1 -InspectFields
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1 -DryRun
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1 -DryRun -Year 2026 -Month 7
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1 -DryRun -Section 'Production 2'
        powershell -ExecutionPolicy Bypass -File export-stop-from-notes.ps1 -FindObserver 'Nuthapong'
    (or just double-click export-stop-from-notes.cmd)

    -FindObserver 'some name' finds which Section(s) a specific person's rows
    are actually filed under -- useful when a team member isn't showing up in
    the -Section filter above (case-insensitive substring match, read-only).

    -Year/-Month default to LAST calendar month (same close-out convention
    as the Kaizen script) -- pass them explicitly for an ad hoc pull.

    -Section defaults to 'Production 1' -- the only section the Stop
    Auto-Update web app's employee roster covers (see the -Section param
    comment below for why this filter matters, not just convenience).
#>

param(
    [switch]$InspectFields,
    [int]$SampleCount = 5,
    # Diagnostic mode: scan EVERY entry regardless of Section/Year/Month for an
    # Observer name containing this text (case-insensitive), print every row found
    # (with its real Section/Year/Month), then exit. Read-only, writes nothing.
    # Use this to find out which Section a specific person's rows actually live in
    # -- e.g. someone who is part of our team but isn't filed under -Section.
    [string]$FindObserver = '',
    [switch]$DryRun,
    [int]$Year  = (Get-Date).AddMonths(-1).Year,
    [int]$Month = (Get-Date).AddMonths(-1).Month,
    # The Stop Auto-Update web app only tracks this one section's employee roster
    # (31 people, see src/assets/seed-data.json) -- NOT the whole SMPC plant. Every
    # other Section value seen in the Lotus Notes view (Production 2/3, Mechanical
    # Maintenance, Quality Control, Utility Operation, ...) belongs to unrelated
    # teams the app has never heard of, so without this filter every single sync
    # would find dozens of unmatched names and force a manual review every time --
    # defeating the whole point of a silent auto-sync. Override with -Section for
    # an ad hoc pull of a different section.
    [string]$Section = 'Production 1',
    # Outside OneDrive Known-Folder-Move redirection -- see export-kaizen-from-notes.ps1
    # for why (OneDrive's sync engine can lock/churn a freshly-written CSV and break the
    # web app's stored File System Access API handle with a NotFoundError).
    [string]$OutputPath = (Join-Path $env:USERPROFILE 'StopExport\stop_export.csv')
)

# -- Config -- values confirmed by the user from their Lotus Notes client --
$ServerHint  = '5pta6lotus'
$ReplicaId   = '4725781B:0030EA14'
$ViewName    = 'Employee\By Lead Auditor'
$OutputDir   = Split-Path $OutputPath -Parent
$LogPath     = Join-Path $OutputDir 'export_log.txt'

# -- ColumnValues indices -- confirmed against real production data via
# -InspectFields on 2026-09-04 (see header comment). Search this file for
# 'ColIdx' if a future view/database change makes the tally come out wrong.
$ColIdxYear     = 0
$ColIdxMonth    = 1
$ColIdxSection  = 3
$ColIdxObserver = 4

function Write-RunLog($status, $detail) {
    try {
        if (-not (Test-Path $OutputDir)) { New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null }
        $line = "{0}  {1}  {2}" -f (Get-Date -Format 's'), $status, $detail
        Add-Content -Path $LogPath -Value $line -Encoding UTF8
    } catch {
        # Logging must never crash the actual export -- swallow any log-write failure.
    }
}

function Write-Info($msg)  { Write-Host $msg -ForegroundColor Cyan }
function Write-Ok($msg)    { Write-Host $msg -ForegroundColor Green }
function Write-Warn2($msg) { Write-Host $msg -ForegroundColor Yellow }
function Write-Err2($msg)  { Write-Host $msg -ForegroundColor Red }

# -- Step 1: connect to a Notes session via COM ---------------------------
Write-Info "[1/4] Connecting to Lotus Notes session..."

$session = $null
$progIdsTried = @()
foreach ($progId in @('Lotus.NotesSession', 'Notes.NotesSession')) {
    try {
        $progIdsTried += $progId
        $session = New-Object -ComObject $progId
        Write-Ok "  -> COM object created via ProgID '$progId'"
        break
    } catch {
        Write-Warn2 "  -> ProgID '$progId' not available: $($_.Exception.Message)"
    }
}

if (-not $session) {
    Write-Err2 "FAILED: could not create a Notes COM session object."
    Write-Err2 "Tried ProgIDs: $($progIdsTried -join ', ')"
    Write-Err2 "This usually means Lotus/IBM/HCL Notes is not installed on this PC,"
    Write-Err2 "or corporate IT policy blocks COM automation of Notes."
    if (-not $DryRun -and -not $InspectFields) { Write-RunLog 'FAIL' 'could not create Notes COM session object' }
    exit 1
}

$initialized = $false
foreach ($attempt in @(
    @{ Label = 'no password (reuse logged-in session)'; Args = @() },
    @{ Label = 'empty-string password';                 Args = @('') }
)) {
    try {
        Write-Info "  -> trying Initialize() with $($attempt.Label)..."
        if ($attempt.Args.Count -eq 0) { $session.Initialize() }
        else { $session.Initialize($attempt.Args[0]) }
        $initialized = $true
        Write-Ok "  -> Initialize() succeeded ($($attempt.Label))"
        break
    } catch {
        Write-Warn2 "  -> failed: $($_.Exception.Message)"
    }
}

if (-not $initialized) {
    Write-Warn2 "  -> falling back to manual password prompt (last resort)."
    Write-Warn2 "     This means Notes ID password caching is NOT working for COM automation"
    Write-Warn2 "     on this PC -- worth flagging to IT if you wanted a fully silent run."
    try {
        $secure = Read-Host -Prompt 'Notes ID password' -AsSecureString
        $bstr = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($secure)
        $plain = [Runtime.InteropServices.Marshal]::PtrToStringAuto($bstr)
        [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($bstr)
        $session.Initialize($plain)
        $plain = $null
        $initialized = $true
        Write-Ok "  -> Initialize() succeeded with manual password"
    } catch {
        Write-Err2 "FAILED to initialize Notes session even with manual password: $($_.Exception.Message)"
        if (-not $DryRun -and -not $InspectFields) { Write-RunLog 'FAIL' "Initialize() failed: $($_.Exception.Message)" }
        exit 1
    }
}

# -- Step 2: open the database (server replica, fallback to local replica) -
$ReplicaIdNoColon = $ReplicaId -replace ':', ''
Write-Info "[2/4] Opening database (Replica ID $ReplicaId)..."

$db = $null
foreach ($serverAttempt in @($ServerHint, '')) {
    foreach ($ridAttempt in @($ReplicaId, $ReplicaIdNoColon)) {
        try {
            $serverLabel = if ($serverAttempt -eq '') { 'local replica' } else { "server '$serverAttempt'" }
            $ridLabel    = if ($ridAttempt -eq $ReplicaId) { 'with colon' } else { 'no colon' }
            Write-Info "  -> trying $serverLabel, replica id $ridLabel ($ridAttempt)..."
            $dbDir = $session.GetDbDirectory($serverAttempt)
            $candidate = $dbDir.OpenDatabaseByReplicaID($ridAttempt)
            if ($candidate -and $candidate.IsOpen) {
                $db = $candidate
                Write-Ok "  -> opened via $serverLabel, replica id $ridLabel"
                break
            }
        } catch {
            Write-Warn2 "  -> failed via $serverLabel, replica id $ridLabel`: $($_.Exception.Message)"
        }
    }
    if ($db) { break }
}

if (-not $db) {
    Write-Err2 "FAILED: could not open database with Replica ID $ReplicaId"
    Write-Err2 "(tried both with and without the ':' separator) via server '$ServerHint' or a local replica."
    Write-Err2 "Verify the Replica ID and that this PC has network/replica access to that database."
    if (-not $DryRun -and -not $InspectFields) { Write-RunLog 'FAIL' 'could not open database (replica ID / server unreachable)' }
    exit 1
}

Write-Ok "  Title:    $($db.Title)"
Write-Ok "  Server:   $($db.Server)"
Write-Ok "  FilePath: $($db.FilePath)"

# -- Step 3: open the view -------------------------------------------------
Write-Info "[3/4] Opening view '$ViewName'..."

$view = $null
try { $view = $db.GetView($ViewName) } catch { $view = $null }

if (-not $view) {
    Write-Warn2 "  -> view '$ViewName' not found directly. Listing all views/folders"
    Write-Warn2 "     in this database so you can find the correct name:"
    try {
        foreach ($v in $db.Views) {
            $aliases = try { ($v.Aliases -join ', ') } catch { '' }
            Write-Host "     - Name: '$($v.Name)'  Aliases: '$aliases'"
        }
    } catch {
        Write-Err2 "  -> could not enumerate views: $($_.Exception.Message)"
    }
    Write-Err2 "FAILED: update `$ViewName` in this script to the correct value from the list above and re-run."
    if (-not $DryRun -and -not $InspectFields) { Write-RunLog 'FAIL' "view '$ViewName' not found" }
    exit 1
}

Write-Ok "  -> view opened successfully"
$view.AutoUpdate = $false
$entries = $view.AllEntries

# ============================================================================
# -FindObserver mode: scan every entry regardless of Section/Year/Month, print
# any row whose Observer name contains the given text. Read-only, no CSV write.
# ============================================================================
if ($FindObserver) {
    Write-Info "[4/4] Searching ALL entries for Observer containing '$FindObserver' (any Section/Year/Month)..."
    Write-Info ""

    $entry = $entries.GetFirstEntry()
    $found = 0
    while ($entry -ne $null) {
        $colVals = $entry.ColumnValues
        if (-not $entry.IsCategory) {
            try {
                $name = ([string]$colVals.Item($ColIdxObserver)).Trim()
                if ($name -like "*$FindObserver*") {
                    $rowSection = ([string]$colVals.Item($ColIdxSection)).Trim()
                    $rowYear    = ([string]$colVals.Item($ColIdxYear)).Trim()
                    $rowMonth   = ([string]$colVals.Item($ColIdxMonth)).Trim()
                    Write-Host "  Name='$name' Section='$rowSection' Year=$rowYear Month=$rowMonth"
                    $found++
                }
            } catch {
                # could not read this row (e.g. Year/Month is 'N/A') -- skip silently,
                # doesn't affect the name search itself
            }
        }
        $entry = $entries.GetNextEntry($entry)
    }

    Write-Info ""
    if ($found -eq 0) {
        Write-Warn2 "No rows found with Observer containing '$FindObserver'. Check spelling (this does a substring match, not fuzzy)."
    } else {
        Write-Ok "Found $found matching row(s) above. Note every distinct Section value seen -- that person may have rows filed under more than one Section over time."
    }
    exit 0
}

# ============================================================================
# -InspectFields mode: diagnostic dump, kept for if a future view/database
# change ever makes the tally come out wrong. Does not filter by Year/Month,
# does not write a CSV. Column mapping below is CONFIRMED (see header).
# ============================================================================
if ($InspectFields) {
    Write-Info "[4/4] Inspecting first $SampleCount leaf entries + any category entries seen along the way..."
    Write-Info ""

    $entry = $entries.GetFirstEntry()
    $leafPrinted = 0
    $categoriesPrinted = 0

    while ($entry -ne $null -and $leafPrinted -lt $SampleCount) {
        $colVals = $entry.ColumnValues

        if ($entry.IsCategory) {
            if ($categoriesPrinted -lt $SampleCount) {
                Write-Host "-- CATEGORY entry --------------------------------------------" -ForegroundColor Magenta
                Write-Host "  IndentLevel: $($entry.IndentLevel)"
                for ($i = 0; $i -lt $colVals.Count; $i++) {
                    Write-Host ("    ColumnValues[{0}] = '{1}'" -f $i, $colVals.Item($i))
                }
                $categoriesPrinted++
            }
            $entry = $entries.GetNextEntry($entry)
            continue
        }

        Write-Host "-- LEAF entry #$leafPrinted -----------------------------------" -ForegroundColor Cyan
        Write-Host "  ColumnValues ([0]=Year [1]=Month# [2]=MonthAbbrev [3]=Section [4]=Observer [5]=Date-text ...):"
        for ($i = 0; $i -lt $colVals.Count; $i++) {
            Write-Host ("    ColumnValues[{0}] = '{1}'" -f $i, $colVals.Item($i))
        }

        try {
            $doc = $entry.Document
            Write-Host "  Document.Items (Dodate/OBSDate confirmed = real incident date; 'date' = submission timestamp, ignore):"
            foreach ($item in $doc.Items) {
                $marker = if ($item.Name -match 'date') { '  <== name mentions "date"' } else { '' }
                $val = try { $item.Text } catch { '(could not read .Text)' }
                Write-Host ("    Name='{0}'  Type={1}  Text='{2}'{3}" -f $item.Name, $item.Type, $val, $marker)
            }
        } catch {
            Write-Warn2 "  -> could not read Document/Items for this entry: $($_.Exception.Message)"
        }

        Write-Host ""
        $leafPrinted++
        $entry = $entries.GetNextEntry($entry)
    }

    Write-Info ""
    Write-Info "INSPECT complete. Nothing was written to disk."
    Write-Info "Confirm ColumnValues[$ColIdxYear]/[$ColIdxMonth] still look like Year/Month, and"
    Write-Info "ColumnValues[$ColIdxSection]/[$ColIdxObserver] still look like Section/Observer, on the entries above."
    Write-Info "If any index is off, update `$ColIdx* at the top of this script."
    exit 0
}

# ============================================================================
# -DryRun / real export mode: walk entries, tally leaf entries by Observer
# name for the requested Section + Year/Month, read directly from ColumnValues
# (no Document opens needed -- see header comment for how this was confirmed).
# ============================================================================
Write-Info "[4/4] Reading entries for Section='$Section', Year=$Year, Month=$Month$(if ($DryRun) { ' (DRY RUN)' })..."

$tally = [ordered]@{}          # Observer name -> count
$sectionByObserver = @{}       # Observer name -> Section of first matching entry (display only)
$entry = $entries.GetFirstEntry()
$printed = 0
$dryRunRows = 15
$totalSeen = 0
$sectionSeenCount = 0
$matchedCount = 0
$badRows = 0
# Entries whose Year/Month column is not a number (Lotus Notes shows 'N/A' --
# real data has ~77 of these out of ~80k, cause not confirmed). Their incident
# month is unknown, so they can never be counted -- but we still want to know
# if any of them belong to OUR section, since that would be a silently missed
# STOP for someone on the team.
$naRows = 0
$naInSection = [ordered]@{}    # Observer name -> count of N/A rows in -Section
# Year/Month parsing: accept any whole number, including '10.0' (a numeric
# Notes column could be rendered that way) -- [int]::TryParse would reject it
# and silently drop that STOP into the N/A bucket. Invariant culture so the
# PC's regional settings can't change the decimal separator.
$numStyle   = [Globalization.NumberStyles]::Float
$invCulture = [Globalization.CultureInfo]::InvariantCulture

while ($entry -ne $null) {
    $colVals = $entry.ColumnValues
    $totalSeen++

    if ($entry.IsCategory) {
        $entry = $entries.GetNextEntry($entry)
        continue
    }

    try {
        # NOTE: named $rowSection, NOT $section -- PowerShell variable names are
        # case-INSENSITIVE, so a local $section would silently be the exact same
        # variable as the -Section parameter above and clobber it every iteration
        # (this bit us once already: the filter became a same-value self-compare
        # after the first row and silently matched every department plant-wide).
        # Same reason the parsed numbers below are $yearNum/$monthNum, not $year/$month.
        # Section/Observer are read BEFORE Year/Month on purpose, so a row with an
        # unparseable Year/Month can still be attributed to a section/person.
        $rowSection = ([string]$colVals.Item($ColIdxSection)).Trim()
        $name       = ([string]$colVals.Item($ColIdxObserver)).Trim()
        $rawYear    = ([string]$colVals.Item($ColIdxYear)).Trim()
        $rawMonth   = ([string]$colVals.Item($ColIdxMonth)).Trim()

        $sectionMatch = ($rowSection -eq $Section)
        if ($sectionMatch) { $sectionSeenCount++ }

        $yearDbl = 0.0
        $monthDbl = 0.0
        $dateOk = [double]::TryParse($rawYear, $numStyle, $invCulture, [ref]$yearDbl) -and
                  [double]::TryParse($rawMonth, $numStyle, $invCulture, [ref]$monthDbl) -and
                  ($yearDbl -eq [Math]::Floor($yearDbl)) -and ($monthDbl -eq [Math]::Floor($monthDbl)) -and
                  # Range check BEFORE the [int] cast: values like 'Infinity' or
                  # '1e12' parse as doubles but would throw on [int] and land in
                  # $badRows, losing the per-person N/A warning below.
                  ($yearDbl -ge 1) -and ($yearDbl -le 9999) -and ($monthDbl -ge 1) -and ($monthDbl -le 12)
        if ($dateOk) {
            $yearNum  = [int]$yearDbl
            $monthNum = [int]$monthDbl
        }
        if (-not $dateOk) {
            $naRows++
            if ($sectionMatch) {
                $naKey = if ($name) { $name } else { '(no observer name)' }
                if ($naInSection.Contains($naKey)) { $naInSection[$naKey] = $naInSection[$naKey] + 1 }
                else { $naInSection[$naKey] = 1 }
            }
            $entry = $entries.GetNextEntry($entry)
            continue
        }
        $rowYear  = $yearNum
        $rowMonth = $monthNum

        $isMatch = $sectionMatch -and ($rowYear -eq $Year) -and ($rowMonth -eq $Month)

        # Only print rows for the target Section -- printing every unrelated
        # department's rows (there are ~240 distinct observers plant-wide) would
        # just bury the one Section that actually matters for this export.
        if ($DryRun -and $sectionMatch -and $printed -lt $dryRunRows) {
            Write-Host "  entry Name=$name Year=$rowYear Month=$rowMonth $(if ($isMatch) { '<== MATCH' })"
            $printed++
        }

        if ($isMatch -and $name) {
            $matchedCount++
            if ($tally.Contains($name)) { $tally[$name] = $tally[$name] + 1 }
            else { $tally[$name] = 1 }
            if (-not $sectionByObserver.ContainsKey($name)) { $sectionByObserver[$name] = $rowSection }
        }
    } catch {
        # Unexpected read failure (not the known N/A case, which is handled above).
        # Print only the first few so a systemic problem doesn't flood the screen.
        $badRows++
        if ($badRows -le 3) {
            Write-Warn2 "  -> skipped one entry, could not read ColumnValues: $($_.Exception.Message)"
        }
    }

    $entry = $entries.GetNextEntry($entry)
}

Write-Ok "  -> scanned $totalSeen entries ($sectionSeenCount in Section='$Section'); $matchedCount matched Year=$Year Month=$Month"
Write-Ok "  -> $($tally.Count) distinct observer(s) in that tally"

$naInSectionTotal = 0
foreach ($k in $naInSection.Keys) { $naInSectionTotal += $naInSection[$k] }
if ($naRows -gt 0) {
    Write-Info "  -> skipped $naRows entries whose Year/Month is not a number (shown as 'N/A' in Notes) -- incident month unknown, cannot be counted"
    if ($naInSectionTotal -eq 0) {
        Write-Ok "     none of them are in Section='$Section' -- nothing missed for this team"
    } else {
        Write-Warn2 "     $naInSectionTotal of them ARE in Section='$Section' -- these STOPs are NOT counted in any month."
        Write-Warn2 "     Check these people's documents in Lotus Notes (probably missing incident date):"
        foreach ($k in $naInSection.Keys) { Write-Warn2 ("       {0,-30} {1}" -f $k, $naInSection[$k]) }
    }
}
if ($badRows -gt 0) {
    Write-Warn2 "  -> $badRows entries could not be read at all (re-run -InspectFields if this looks wrong)"
}

if ($DryRun) {
    Write-Info ""
    Write-Info "Per-observer tally for Section='$Section', Year=$Year, Month=${Month}:"
    if ($tally.Count -eq 0) {
        Write-Warn2 "  (none -- check Section/Year/Month above against the raw entries printed earlier)"
    } else {
        foreach ($k in $tally.Keys) { Write-Host ("  {0,-30} {1}" -f $k, $tally[$k]) }
    }
    Write-Info ""
    Write-Info "DRY RUN complete. Nothing was written to disk."
    Write-Info "Compare the tally above against what you see on screen in Lotus Notes for this month."
    Write-Info "If Observer/Section/Year/Month look misaligned, adjust `$ColIdx* at the top of this script."
    exit 0
}

# -- Write CSV (UTF-8 with BOM, quoted fields) ------------------------------
if (-not (Test-Path $OutputDir)) {
    New-Item -ItemType Directory -Path $OutputDir -Force | Out-Null
}

function CsvQuote($value) {
    $s = if ($null -eq $value) { '' } else { [string]$value }
    return '"' + ($s -replace '"', '""') + '"'
}

$utf8Bom = New-Object System.Text.UTF8Encoding($true)
$writer = New-Object System.IO.StreamWriter($OutputPath, $false, $utf8Bom)
try {
    $writer.WriteLine('Observer,Section,Count,Year,Month')
    foreach ($name in $tally.Keys) {
        $line = @(
            (CsvQuote $name),
            (CsvQuote $sectionByObserver[$name]),
            (CsvQuote $tally[$name]),
            (CsvQuote $Year),
            (CsvQuote $Month)
        ) -join ','
        $writer.WriteLine($line)
    }
} finally {
    $writer.Close()
}

Write-Ok ""
Write-Ok "Done. Wrote $($tally.Count) row(s) to:"
Write-Ok "  $OutputPath"

# Names go into the log too: the Scheduled Task runs with a HIDDEN window, so
# the console warning above is never seen on those runs. check-setup.ps1 shows
# the last log lines, so this is where someone will actually notice it.
$naNames = (@($naInSection.Keys) | ForEach-Object { "${_}:$($naInSection[$_])" }) -join ';'
$logDetail = "Section=$Section Year=$Year Month=$Month rows=$($tally.Count) naSkipped=$naRows naInSection=$naInSectionTotal"
if ($naInSectionTotal -gt 0) { $logDetail += " naNames=$naNames" }
Write-RunLog 'SUCCESS' $logDetail
