# Compartir Hydra Project en Windows

Esta version usa un lanzador de texto (`Iniciar Hydra.cmd`) en lugar de un instalador `.exe`. No requiere permisos de administrador y no incluye binarios compilados en el repositorio.

## Requisitos

- Windows 10 u 11.
- Node.js LTS: https://nodejs.org/
- Conexion a internet la primera vez, para descargar las dependencias de npm.

## Como abrir la app

1. Descarga o clona este repositorio.
2. Haz doble clic en `Iniciar Hydra.cmd`.
3. La primera vez se instalaran las dependencias automaticamente.
4. Las siguientes veces el lanzador abrira la app directamente.

## Acceso directo en el Escritorio

Ejecuta `Crear acceso directo.cmd`. Se crearan accesos directos en el Escritorio y en el Menu Inicio con el icono de Hydra.

## Por que Windows podria advertir

- No hay instalador `.exe` ni archivos compilados en el repositorio.
- El lanzador es un archivo de texto `.cmd` que puedes abrir con el Bloc de notas.
- Electron se descarga desde npm la primera vez. Si Windows SmartScreen muestra una advertencia sobre `electron.exe`, es una advertencia de firma, no un virus. No desactives Windows Defender.
- Si Defender marca un archivo, puedes verificar el hash en VirusTotal o enviarlo a Microsoft como falso positivo: https://www.microsoft.com/en-us/wdsi/filesubmission

## Importante

No compartas tu archivo `%APPDATA%\prototipo-medico\hydra-automation.json` ni credenciales. Cada companero debe configurar su propia conexion.

## Solucion de problemas

- `Node.js no esta instalado`: instala Node.js LTS y vuelve a abrir el lanzador.
- `No se pudieron instalar las dependencias`: revisa la conexion, borra `node_modules` si quedo a medias y vuelve a intentar.
- La app no abre: ejecuta `Iniciar Hydra.cmd` desde una consola para ver el error completo.

## Regenerar el icono

```powershell
powershell -NoProfile -ExecutionPolicy Bypass -File tools\crear-icono.ps1
```
