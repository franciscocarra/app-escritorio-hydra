$ErrorActionPreference = 'Stop'

$root = $PSScriptRoot
$target = Join-Path $root 'Iniciar Hydra.cmd'
$icon = Join-Path $root 'assets\hydra.ico'

if (-not (Test-Path -LiteralPath $target)) {
    throw "No se encontro el lanzador: $target"
}

if (-not (Test-Path -LiteralPath $icon)) {
    Write-Warning "No se encontro el icono: $icon. Se usara el icono por defecto."
    $icon = $target
}

$shell = New-Object -ComObject WScript.Shell

function New-HydraShortcut {
    param([string]$Path)

    $shortcut = $shell.CreateShortcut($Path)
    $shortcut.TargetPath = $target
    $shortcut.WorkingDirectory = $root
    $shortcut.IconLocation = "$icon,0"
    $shortcut.WindowStyle = 7
    $shortcut.Description = 'Hydra Project - aplicacion de escritorio'
    $shortcut.Save()
}

$desktop = [Environment]::GetFolderPath('Desktop')
$desktopShortcut = Join-Path $desktop 'Hydra Project.lnk'
New-HydraShortcut -Path $desktopShortcut

$startMenu = Join-Path $env:APPDATA 'Microsoft\Windows\Start Menu\Programs'
New-Item -ItemType Directory -Force -Path $startMenu | Out-Null
$startMenuShortcut = Join-Path $startMenu 'Hydra Project.lnk'
New-HydraShortcut -Path $startMenuShortcut

Write-Host ''
Write-Host 'Accesos directos creados:'
Write-Host "  $desktopShortcut"
Write-Host "  $startMenuShortcut"
Write-Host ''
