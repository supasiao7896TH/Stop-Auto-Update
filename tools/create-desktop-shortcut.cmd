@echo off
REM Double-click this ONCE per PC to create a Desktop shortcut for the
REM Lotus Notes export -- after that, use the Desktop icon instead of this
REM tools folder.

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0create-desktop-shortcut.ps1"

echo.
pause
