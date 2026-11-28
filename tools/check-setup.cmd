@echo off
REM Double-click this when the STOP auto-export stops working (e.g. after
REM moving to a new PC). Read-only check -- changes nothing on this PC.
REM Writes a report to %USERPROFILE%\StopExport\check_report.txt

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0check-setup.ps1" %*

echo.
pause
