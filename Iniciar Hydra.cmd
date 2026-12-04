@echo off
setlocal
cd /d "%~dp0"
title Hydra Project

where node >nul 2>nul
if errorlevel 1 (
    echo.
    echo Node.js no esta instalado.
    echo Descargalo desde https://nodejs.org/ y vuelve a intentar.
    echo.
    pause
    exit /b 1
)

where npm >nul 2>nul
if errorlevel 1 (
    echo.
    echo npm no esta disponible. Reinstala Node.js LTS.
    echo.
    pause
    exit /b 1
)

if not exist "node_modules\electron\dist\electron.exe" (
    echo.
    echo Instalando dependencias por primera vez. Esto puede tardar unos minutos...
    echo.
    call npm.cmd install
    if errorlevel 1 (
        echo.
        echo No se pudieron instalar las dependencias.
        echo Revisa tu conexion a internet y vuelve a intentar.
        echo.
        pause
        exit /b 1
    )
)

call npm.cmd start
if errorlevel 1 (
    echo.
    echo La aplicacion termino con un error.
    echo.
    pause
)

endlocal
