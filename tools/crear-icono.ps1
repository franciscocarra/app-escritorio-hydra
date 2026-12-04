param(
    [string]$Source = (Join-Path $PSScriptRoot '..\assets\logo-hydra.jpg'),
    [string]$OutputDir = (Join-Path $PSScriptRoot '..\assets')
)

$ErrorActionPreference = 'Stop'
Add-Type -AssemblyName System.Drawing

$sourcePath = (Resolve-Path $Source).Path
$outputDir = [System.IO.Path]::GetFullPath($OutputDir)
New-Item -ItemType Directory -Force -Path $outputDir | Out-Null

$original = [System.Drawing.Bitmap]::FromFile($sourcePath)
try {
    # Base de trabajo: 512x512 para que el recorte sea rápido y suficiente.
    $baseSize = 512
    $base = New-Object System.Drawing.Bitmap($baseSize, $baseSize, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($base)
    $g.Clear([System.Drawing.Color]::White)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.DrawImage($original, 0, 0, $baseSize, $baseSize)
    $g.Dispose()

    # Buscar el rectángulo que contiene el logo, ignorando el fondo blanco.
    $threshold = 245
    $minX = $baseSize
    $minY = $baseSize
    $maxX = -1
    $maxY = -1

    for ($y = 0; $y -lt $baseSize; $y++) {
        for ($x = 0; $x -lt $baseSize; $x++) {
            $c = $base.GetPixel($x, $y)
            if ($c.R -lt $threshold -or $c.G -lt $threshold -or $c.B -lt $threshold) {
                if ($x -lt $minX) { $minX = $x }
                if ($x -gt $maxX) { $maxX = $x }
                if ($y -lt $minY) { $minY = $y }
                if ($y -gt $maxY) { $maxY = $y }
            }
        }
    }

    if ($maxX -lt 0) {
        throw 'No se encontró contenido no blanco en la imagen.'
    }

    $contentWidth = $maxX - $minX + 1
    $contentHeight = $maxY - $minY + 1
    $side = [Math]::Max($contentWidth, $contentHeight)
    $margin = [int][Math]::Round($side * 0.06)
    $canvasSide = $side + ($margin * 2)

    $centerX = ($minX + $maxX) / 2.0
    $centerY = ($minY + $maxY) / 2.0
    $drawX = [int][Math]::Round(($canvasSide / 2.0) - $centerX)
    $drawY = [int][Math]::Round(($canvasSide / 2.0) - $centerY)

    $square = New-Object System.Drawing.Bitmap($canvasSide, $canvasSide, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($square)
    $g.Clear([System.Drawing.Color]::White)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.DrawImage($base, $drawX, $drawY, $baseSize, $baseSize)
    $g.Dispose()

    # PNG de referencia para el repositorio / documentación.
    $pngPath = Join-Path $outputDir 'hydra.png'
    $png512 = New-Object System.Drawing.Bitmap(512, 512, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
    $g = [System.Drawing.Graphics]::FromImage($png512)
    $g.Clear([System.Drawing.Color]::White)
    $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
    $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
    $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
    $g.DrawImage($square, 0, 0, 512, 512)
    $g.Dispose()
    $png512.Save($pngPath, [System.Drawing.Imaging.ImageFormat]::Png)
    $png512.Dispose()

    # Generar cada tamaño como PNG y luego empaquetarlos en un ICO.
    $sizes = @(16, 24, 32, 48, 64, 128, 256)
    $pngBytes = @{}

    foreach ($size in $sizes) {
        $bmp = New-Object System.Drawing.Bitmap($size, $size, [System.Drawing.Imaging.PixelFormat]::Format32bppArgb)
        $g = [System.Drawing.Graphics]::FromImage($bmp)
        $g.Clear([System.Drawing.Color]::White)
        $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic
        $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality
        $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality
        $g.DrawImage($square, 0, 0, $size, $size)
        $g.Dispose()

        $ms = New-Object System.IO.MemoryStream
        $bmp.Save($ms, [System.Drawing.Imaging.ImageFormat]::Png)
        $pngBytes[$size] = $ms.ToArray()
        $ms.Dispose()
        $bmp.Dispose()
    }

    $icoPath = Join-Path $outputDir 'hydra.ico'
    $fs = [System.IO.File]::Create($icoPath)
    $writer = New-Object System.IO.BinaryWriter($fs)

    $writer.Write([UInt16]0)
    $writer.Write([UInt16]1)
    $writer.Write([UInt16]$sizes.Count)

    $offset = 6 + (16 * $sizes.Count)
    foreach ($size in $sizes) {
        $bytes = $pngBytes[$size]
        $dimension = if ($size -ge 256) { 0 } else { $size }
        $writer.Write([Byte]$dimension)
        $writer.Write([Byte]$dimension)
        $writer.Write([Byte]0)
        $writer.Write([Byte]0)
        $writer.Write([UInt16]1)
        $writer.Write([UInt16]32)
        $writer.Write([UInt32]$bytes.Length)
        $writer.Write([UInt32]$offset)
        $offset += $bytes.Length
    }

    foreach ($size in $sizes) {
        $writer.Write($pngBytes[$size])
    }

    $writer.Close()
    $fs.Close()

    Write-Host "Icono generado: $icoPath"
    Write-Host "PNG generado: $pngPath"
}
finally {
    if ($original) { $original.Dispose() }
}
