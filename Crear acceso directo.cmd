@echo off
setlocal
cd /d "%~dp0"

powershell.exe -NoProfile -ExecutionPolicy Bypass -File "%~dp0crear-acceso-directo.ps1"
if errorlevel 1 (
    echo.
    echo No se pudieron crear los accesos directos.
    pause
)

endlocal
