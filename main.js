const { app, BrowserWindow, session, ipcMain, dialog, shell } = require('electron');
const path = require('path');
const fs = require('fs');

let AUTOMATION_URL = (process.env.HYDRA_AUTOMATION_URL || 'http://localhost:8080').replace(/\/+$/, '');
let AUTOMATION_API_KEY = process.env.HYDRA_AUTOMATION_API_KEY || '';
let automationTokenCache = null;
let automationTokenPromise = null;

/**
 * Configuración local opcional, fuera del repositorio:
 * %APPDATA%/prototipo-medico/hydra-automation.json
 * { "url": "https://mi-api.onrender.com", "apiKey": "..." }
 *
 * Las variables de entorno tienen prioridad.
 */
function cargarConfiguracionLocal() {
  const configPath = path.join(app.getPath('userData'), 'hydra-automation.json');
  try {
    const config = JSON.parse(fs.readFileSync(configPath, 'utf8'));
    if (!process.env.HYDRA_AUTOMATION_URL && config.url) {
      AUTOMATION_URL = String(config.url).replace(/\/+$/, '');
    }
    if (!process.env.HYDRA_AUTOMATION_API_KEY && config.apiKey) {
      AUTOMATION_API_KEY = String(config.apiKey);
    }
  } catch (error) {
    // Sin archivo local se usan las variables de entorno o el valor por defecto.
  }
}

function buildAutomationUrl(pathname, params = {}) {
  const url = new URL(pathname, `${AUTOMATION_URL}/`);
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') {
      url.searchParams.set(key, value);
    }
  });
  return url;
}

async function errorResponse(res) {
  const text = await res.text().catch(() => '');
  try {
    const json = JSON.parse(text);
    return json.error || text || `HTTP ${res.status}`;
  } catch (e) {
    return text || `HTTP ${res.status}`;
  }
}

async function obtenerAutomationToken() {
  if (!AUTOMATION_API_KEY) return null;
  if (automationTokenCache && automationTokenCache.expiresAt > Date.now() + 30000) {
    return automationTokenCache.token;
  }
  if (!automationTokenPromise) {
    automationTokenPromise = (async () => {
      try {
        const res = await fetch(
          buildAutomationUrl('/api/automation/auth/token'),
          { method: 'POST', headers: { 'X-API-Key': AUTOMATION_API_KEY } });
        if (!res.ok) return null;
        const data = await res.json();
        if (!data.accessToken) return null;
        const expiresIn = Number(data.expiresIn) || 900;
        const margenSegundos = expiresIn > 60 ? 30 : 5;
        automationTokenCache = {
          token: data.accessToken,
          expiresAt: Date.now() + Math.max(1, expiresIn - margenSegundos) * 1000
        };
        return automationTokenCache.token;
      } catch (error) {
        return null;
      } finally {
        automationTokenPromise = null;
      }
    })();
  }
  return automationTokenPromise;
}

async function automationFetch(pathname, params, options = {}) {
  const hacerRequest = async () => {
    const token = await obtenerAutomationToken();
    const headers = { ...(options.headers || {}) };
    if (token) {
      headers.Authorization = `Bearer ${token}`;
    } else if (AUTOMATION_API_KEY) {
      // Transición: si la API aún no emite JWT (sin JWT_SECRET), se usa la API key.
      headers['X-API-Key'] = AUTOMATION_API_KEY;
    }
    return fetch(buildAutomationUrl(pathname, params), { ...options, headers });
  };

  let res = await hacerRequest();
  if (res.status === 401 && automationTokenCache) {
    automationTokenCache = null;
    await res.text().catch(() => '');
    res = await hacerRequest();
  }
  return res;
}

async function automationGet(pathname, params) {
  const res = await automationFetch(pathname, params, {
    headers: { Accept: 'application/json' }
  });
  if (!res.ok) throw new Error(await errorResponse(res));
  return res.json();
}

function filenameFromDisposition(header, fallback) {
  if (!header) return fallback;
  const utf8 = /filename\*=UTF-8''([^;]+)/i.exec(header);
  if (utf8) {
    try { return decodeURIComponent(utf8[1]); } catch (e) { return utf8[1]; }
  }
  const ascii = /filename="?([^";]+)"?/i.exec(header);
  return ascii ? ascii[1] : fallback;
}

async function automationDownload(pathname, params, fallback, extension, filterName) {
  const res = await automationFetch(pathname, params);
  if (!res.ok) throw new Error(await errorResponse(res));

  const contenido = Buffer.from(await res.arrayBuffer());
  const nombre = filenameFromDisposition(res.headers.get('content-disposition'), fallback);

  const { canceled, filePath } = await dialog.showSaveDialog({
    title: 'Guardar reporte',
    defaultPath: path.join(app.getPath('downloads'), nombre),
    filters: [{ name: filterName, extensions: [extension] }]
  });

  if (canceled || !filePath) return null;
  await fs.promises.writeFile(filePath, contenido);
  return filePath;
}

function registerIpcHandlers() {
  ipcMain.handle('automation:dashboard', (_event, params) =>
    automationGet('/api/automation/dashboard', params));

  ipcMain.handle('automation:preview', (_event, params) =>
    automationGet('/api/automation/reportes/preview', params));

  ipcMain.handle('automation:automaticos', (_event, params) =>
    automationGet('/api/automation/reportes/automaticos', params));

  ipcMain.handle('automation:descargar', (_event, { tipo, formato, params }) => {
    const extension = formato === 'excel' ? 'xlsx' : 'pdf';
    return automationDownload(
      `/api/automation/reportes/${tipo}/${formato}`,
      params,
      `${tipo}.${extension}`,
      extension,
      formato === 'excel' ? 'Excel' : 'PDF');
  });

  ipcMain.handle('automation:descargar-automatico', (_event, { fecha, tipo, runP }) => {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !['bpm', 'geolocalizacion'].includes(tipo)) {
      throw new Error('Fecha o tipo de reporte automático inválido');
    }
    return automationDownload(
      `/api/automation/reportes/automaticos/${fecha}/${tipo}/pdf`,
      { runP },
      `${tipo}_${fecha}.pdf`,
      'pdf',
      'PDF');
  });

  ipcMain.handle('reporte:abrir', async (_event, filePath) => {
    if (!filePath) return null;
    return shell.openPath(filePath);
  });

  ipcMain.handle('abrir-enlace', async (_event, url) => {
    if (typeof url !== 'string' || !/^https?:\/\//i.test(url)) return null;
    return shell.openExternal(url);
  });
}

ipcMain.handle('hydra:open-external', async (_event, url) => {
  const destino = new URL(String(url));
  if (destino.protocol !== 'http:' && destino.protocol !== 'https:') {
    throw new Error('URL no permitida');
  }
  await shell.openExternal(destino.toString());
});

function createWindow() {
  const win = new BrowserWindow({
    width: 1200,
    height: 800,
    title: "Hydra Project - Medical Desktop",
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      webSecurity: true,
      allowRunningInsecureContent: false
    }
  });

  // ── Content Security Policy ──
  session.defaultSession.webRequest.onHeadersReceived((details, callback) => {
    callback({
      responseHeaders: {
        ...details.responseHeaders,
        'Content-Security-Policy': [
          "default-src 'self'; " +
          "script-src 'self' 'unsafe-inline' https://cdn.jsdelivr.net https://unpkg.com; " +
          "style-src 'self' https://fonts.googleapis.com https://cdnjs.cloudflare.com https://unpkg.com 'unsafe-inline'; " +
          "font-src 'self' https://fonts.gstatic.com https://cdnjs.cloudflare.com; " +
          "img-src 'self' data: blob: https://*.supabase.co https://*.tile.openstreetmap.org https://unpkg.com; " +
          "connect-src 'self' https://hydra-crud.onrender.com https://hydra-arm-security.onrender.com https://hydra-realtime.onrender.com https://geolocalizaci-n-1.onrender.com http://localhost:8080 http://localhost:8082; " +
          "frame-ancestors 'none'"
        ]
      }
    });
  });

  // ── Disable DevTools in production ──
  if (app.isPackaged) {
    win.webContents.on('before-input-event', (event, input) => {
      if (input.control && input.shift && (input.key.toLowerCase() === 'i' || input.key.toLowerCase() === 'j' || input.key.toLowerCase() === 'c')) {
        event.preventDefault();
      }
    });
  }

  win.loadFile('Vista/login.html');
}

app.whenReady().then(() => {
  cargarConfiguracionLocal();
  registerIpcHandlers();
  createWindow();
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

app.on('web-contents-created', (_, contents) => {
  // ── Block external navigation ──
  contents.on('will-navigate', (event, url) => {
    if (!url.startsWith('file://')) {
      event.preventDefault();
    }
  });

  // ── Block new windows ──
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});
