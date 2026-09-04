@echo off
REM Double-click this file to run the Lotus Notes export script.
REM Add "-InspectFields" as an argument first (see the .ps1 header), e.g.:
REM   export-stop-from-notes.cmd -InspectFields
REM Add "-DryRun" to preview the tally without writing the CSV, e.g.:
REM   export-stop-from-notes.cmd -DryRun

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0export-stop-from-notes.ps1" %*

echo.
pause
