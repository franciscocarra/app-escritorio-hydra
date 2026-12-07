const { contextBridge, ipcRenderer } = require('electron');

const CRUD_URL = process.env.HYDRA_CRUD_URL || 'https://hydra-crud.onrender.com';
const SECURITY_URL = 'https://hydra-arm-security.onrender.com';
const REALTIME_URL = 'https://hydra-realtime.onrender.com';
const GEO_URL = 'https://geolocalizaci-n-1.onrender.com';

// La geolocalización vive en su propio servicio (no en hydra-crud)
async function geoCall(path) {
  const res = await fetch(`${GEO_URL}${path}`);
  if (res.status === 404) return null;
  if (!res.ok) throw new Error(`Geo HTTP ${res.status}`);
  return res.json();
}

function formDataCatalogo(payload) {
  const form = new FormData();
  form.append('nombre', String(payload.nombre ?? ''));
  form.append('descripcion', String(payload.descripcion ?? ''));
  form.append('stock', String(payload.stock ?? 0));
  form.append('stockMinimo', String(payload.stockMinimo ?? 0));
  form.append('tipoId', String(payload.tipoId ?? ''));
  if (payload.clinicaId != null && String(payload.clinicaId) !== '') {
    form.append('clinicaId', String(payload.clinicaId));
  }
  if (payload.imagenBase64) {
    const bytes = Buffer.from(payload.imagenBase64, 'base64');
    const blob = new Blob([bytes], { type: payload.imagenTipo || 'application/octet-stream' });
    form.append('imagen', blob, payload.imagenNombre || 'imagen');
  }
  return form;
}

async function protesisCall(path, options = {}) {
  const token = localStorage.getItem('hydra_token');
  const esForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
  const res = await fetch(`${CRUD_URL}${path}`, {
    ...options,
    headers: {
      ...(esForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...(options.headers || {})
    }
  });

  const texto = await res.text();
  let data = null;
  if (texto) {
    try {
      data = JSON.parse(texto);
    } catch (e) {
      data = texto;
    }
  }

  if (!res.ok) {
    const mensaje = data && typeof data === 'object' && data.error ? data.error : `HTTP ${res.status}`;
    throw new Error(mensaje);
  }
  return data;
}

async function pagosCall(path, options = {}) {
  const ejecutar = (token) => {
    const esForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
    return fetch(`${CRUD_URL}${path}`, {
      ...options,
      headers: {
        ...(esForm ? {} : { 'Content-Type': 'application/json' }),
        ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
        ...(options.headers || {})
      }
    });
  };

  let res = await ejecutar(localStorage.getItem('hydra_token'));
  if (res.status === 401) {
    const refreshToken = localStorage.getItem('hydra_refresh');
    if (refreshToken) {
      try {
        const refreshRes = await fetch(`${SECURITY_URL}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        });
        if (refreshRes.ok) {
          const data = await refreshRes.json();
          localStorage.setItem('hydra_token', data.accessToken);
          localStorage.setItem('hydra_refresh', data.refreshToken);
          res = await ejecutar(data.accessToken);
        }
      } catch (e) {
        // Se informa el 401 original abajo.
      }
    }
  }

  const texto = await res.text();
  let data = null;
  if (texto) {
    try {
      data = JSON.parse(texto);
    } catch (e) {
      data = texto;
    }
  }

  if (!res.ok) {
    if (res.status === 401) {
      throw new Error('Tu sesión venció o no tienes permisos. Vuelve a iniciar sesión como administrador.');
    }
    const mensaje = data && typeof data === 'object' && data.error ? data.error : `HTTP ${res.status}`;
    throw new Error(mensaje);
  }
  return data;
}

function getBaseUrl(endpoint) {
  if (endpoint.startsWith('/api/auth') ||
      endpoint.startsWith('/api/user/cripto') ||
      /\/api\/pacientes\/[^/]+\/documentos/.test(endpoint) ||
      /\/api\/pacientes\/[^/]+\/perfil/.test(endpoint) ||
      // Los adjuntos de mensajería viven en hydra-arm-security, no en hydra-crud.
      endpoint.startsWith('/api/mensajes/adjuntos')) {
    return SECURITY_URL;
  }
  return CRUD_URL;
}

// ── Safe API exposed to renderer ──
contextBridge.exposeInMainWorld('hydraAPI', {
  // Platform info (no PII)
  platform: process.platform,
  isPackaged: process.env.ELECTRON_IS_PACKAGED === 'true',

  abrirExterno(url) {
    return ipcRenderer.invoke('hydra:open-external', url);
  },

  // ── API de automatización (reportes y dashboard) ──
  getDashboard(params) {
    return ipcRenderer.invoke('automation:dashboard', params);
  },

  getReportePreview(params) {
    return ipcRenderer.invoke('automation:preview', params);
  },

  descargarReporte(tipo, formato, params) {
    return ipcRenderer.invoke('automation:descargar', { tipo, formato, params });
  },

  getReportesAutomaticos(params) {
    return ipcRenderer.invoke('automation:automaticos', params);
  },

  descargarReporteAutomatico(params) {
    return ipcRenderer.invoke('automation:descargar-automatico', params);
  },

  abrirArchivo(ruta) {
    return ipcRenderer.invoke('reporte:abrir', ruta);
  },

  abrirEnlace(url) {
    return ipcRenderer.invoke('abrir-enlace', url);
  },

  // ── HTTP API calls ──
  async apiCall(endpoint, options = {}) {
    const baseUrl = getBaseUrl(endpoint);
    const url = `${baseUrl}${endpoint}`;

    const token = localStorage.getItem('hydra_token');
    const esForm = typeof FormData !== 'undefined' && options.body instanceof FormData;
    const headers = {
      ...(esForm ? {} : { 'Content-Type': 'application/json' }),
      ...(token ? { 'Authorization': `Bearer ${token}` } : {}),
      ...options.headers
    };

    const res = await fetch(url, {
      ...options,
      headers
    });

    if (res.status === 401) {
      const refreshToken = localStorage.getItem('hydra_refresh');
      if (refreshToken) {
        const refreshRes = await fetch(`${SECURITY_URL}/api/auth/refresh`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ refreshToken })
        });

        if (refreshRes.ok) {
          const data = await refreshRes.json();
          localStorage.setItem('hydra_token', data.accessToken);
          localStorage.setItem('hydra_refresh', data.refreshToken);

          const retryRes = await fetch(url, {
            ...options,
            headers: {
              ...headers,
              'Authorization': `Bearer ${data.accessToken}`
            }
          });
          return retryRes.json();
        } else {
          localStorage.removeItem('hydra_token');
          localStorage.removeItem('hydra_refresh');
          window.location.href = 'login.html';
          return null;
        }
      } else {
        localStorage.removeItem('hydra_token');
        window.location.href = 'login.html';
        return null;
      }
    }

    // Algunos endpoints responden 404/204 sin cuerpo (p. ej. sin datos de un paciente)
    const texto = await res.text();
    if (!texto) return null;
    try {
      return JSON.parse(texto);
    } catch (e) {
      return texto;
    }
  },

  // ── Login (JWT con fallback al endpoint legacy de empleados) ──
  async login(email, password, rol, runP) {
    const correo = String(email || '').trim();
    const clave = String(password || '');

    try {
      const res = await fetch(`${SECURITY_URL}/api/auth/login`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: correo, password: clave, rol, runP })
      });

      if (res.ok) {
        const data = await res.json();
        localStorage.setItem('hydra_token', data.accessToken);
        localStorage.setItem('hydra_refresh', data.refreshToken);
        localStorage.setItem('hydraUser', JSON.stringify({ email: correo, role: data.role }));
        return data;
      }
    } catch (e) {
      // El backend principal no expone AuthController; continuamos con el fallback.
    }

    const empRes = await fetch(`${CRUD_URL}/api/empleados`);
    if (!empRes.ok) throw new Error('No se pudo validar el usuario');

    const empleados = await empRes.json();
    const desencriptar = async (valor) => {
      if (!valor) return '';
      const res = await fetch(`${SECURITY_URL}/api/user/cripto/decrypt?codigo=${encodeURIComponent(valor)}`);
      if (!res.ok) return String(valor);
      return (await res.text()).replace(/"/g, '').trim();
    };

    for (const emp of Array.isArray(empleados) ? empleados : []) {
      const correoEmp = await desencriptar(emp.correo);
      if (correoEmp.toLowerCase() !== correo.toLowerCase()) continue;
      const passEmp = await desencriptar(emp.password);
      if (passEmp !== clave) continue;

      const role = emp.rolIdRol === 1 ? 'ADMIN'
        : emp.rolIdRol === 2 ? 'MEDICO'
        : emp.rolIdRol === 3 ? 'AUTORIZADOR'
        : emp.rolIdRol === 4 ? 'CUIDADOR'
        : 'MEDICO';
      localStorage.removeItem('hydra_token');
      localStorage.removeItem('hydra_refresh');
      localStorage.setItem('hydraUser', JSON.stringify({ ...emp, email: correoEmp, role }));
      return { role, roleId: emp.rolIdRol, usuario: emp, fallback: true };
    }

    throw new Error('Correo o contraseña incorrectos.');
  },

  // ── Logout ──
  logout() {
    localStorage.removeItem('hydra_token');
    localStorage.removeItem('hydra_refresh');
    localStorage.removeItem('hydraUser');
    window.location.href = 'login.html';
  },

  // ── Crypto calls ──
  async encrypt(texto) {
    const url = `${SECURITY_URL}/api/user/cripto/encrypt?texto=${encodeURIComponent(texto)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Encrypt failed');
    return res.text();
  },

  async decrypt(codigo) {
    const url = `${SECURITY_URL}/api/user/cripto/decrypt?codigo=${encodeURIComponent(codigo)}`;
    const res = await fetch(url);
    if (!res.ok) throw new Error('Decrypt failed');
    return res.text();
  },

  // ── Pacientes ──
  async getPacientes() {
    return this.apiCall('/api/pacientes');
  },

  async getPaciente(run) {
    return this.apiCall(`/api/pacientes/${run}`);
  },

  async getFamiliaresDePaciente(run) {
    return this.apiCall(`/api/pacientes/${run}/familiares`);
  },

  // ── BPM ──
  // Snapshot del BPM actual. runP llega CIFRADO (igual que la columna).
  async getBpmActual(runP) {
    return this.apiCall(`/api/bpm/${encodeURIComponent(runP)}`);
  },

  async getHistorialBpm(runP, limite) {
    return this.apiCall(`/api/bpm/${encodeURIComponent(runP)}/historial?limite=${limite || 100}`);
  },

  async postBpm(data) {
    return this.apiCall('/api/bpm', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  // ── Empleados ──
  async getEmpleados() {
    return this.apiCall('/api/empleados');
  },

  async postEmpleado(data) {
    return this.apiCall('/api/empleados', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  // ── Empleados de farmacia ──
  async getFarmacias() {
    return this.apiCall('/api/farmacias');
  },

  async getEmpleadosFarmacia() {
    return this.apiCall('/api/empleados-farmacia');
  },

  async postEmpleadoFarmacia(data) {
    return this.apiCall('/api/empleados-farmacia', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async updateEmpleadoFarmacia(runCifrado, data) {
    return protesisCall(`/api/empleados-farmacia/${encodeURIComponent(runCifrado)}`, {
      method: 'PUT',
      body: JSON.stringify(data)
    });
  },

  async deleteEmpleadoFarmacia(runCifrado) {
    return protesisCall(`/api/empleados-farmacia/${encodeURIComponent(runCifrado)}`, {
      method: 'DELETE'
    });
  },

  // ── Familiares ──
  async getFamiliares() {
    return this.apiCall('/api/familiares');
  },

  async getFamiliar(run) {
    return this.apiCall(`/api/familiares/${run}`);
  },

  async getPacientesDeFamiliar(run) {
    return this.apiCall(`/api/familiares/${run}/pacientes`);
  },

  async crearFamiliar(data) {
    return this.apiCall('/api/familiares', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async vincularFamiliar(familiarRun, pacienteRun) {
    const url = `${CRUD_URL}/api/familiares/${encodeURIComponent(familiarRun)}/pacientes/${encodeURIComponent(pacienteRun)}`;
    const token = localStorage.getItem('hydra_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
    const res = await fetch(url, { method: 'POST', headers });
    if (!res.ok) {
      const msg = await res.text().catch(() => '');
      throw new Error(msg || `HTTP ${res.status}`);
    }
    return true;
  },

  async desvincularFamiliar(familiarRun, pacienteRun) {
    const url = `${CRUD_URL}/api/familiares/${encodeURIComponent(familiarRun)}/pacientes/${encodeURIComponent(pacienteRun)}`;
    const token = localStorage.getItem('hydra_token');
    const headers = {
      'Content-Type': 'application/json',
      ...(token ? { 'Authorization': `Bearer ${token}` } : {})
    };
    const res = await fetch(url, { method: 'DELETE', headers });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  },

  // ── Documentos ──
  async getDocumentos(runP) {
    return this.apiCall(`/api/pacientes/${runP}/documentos`);
  },

  async uploadDocumento(runP, archivo) {
    const token = localStorage.getItem('hydra_token');

    const formData = new FormData();
    formData.append('archivo', archivo, archivo.name);

    const res = await fetch(`${SECURITY_URL}/api/pacientes/${runP}/documentos`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Error al subir documento');
    }
    return res.json();
  },

  // ── Foto perfil ──
  async getFoto(runP) {
    return this.apiCall(`/api/pacientes/${runP}/perfil`);
  },

  // ── Mensajes (CRUD hydra_crud) ──
  async getConversacion(runA, runB) {
    return this.apiCall(`/api/mensajes/conversacion?runA=${encodeURIComponent(runA)}&runB=${encodeURIComponent(runB)}`);
  },

  async noLeidos(destinoRun, rolDestino) {
    return this.apiCall(`/api/mensajes/no-leidos?destinoRun=${encodeURIComponent(destinoRun)}&rolDestino=${encodeURIComponent(rolDestino)}`);
  },

  async enviarMensaje(data) {
    return this.apiCall('/api/mensajes', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  /**
   * SHA-256 determinista de un RUN. El RUN cifrado de los mensajes no sale
   * del servidor, así que comparamos los mensajes por su hash.
   */
  async getHashRun(run) {
    return this.apiCall(`/api/user/cripto/hash?run=${encodeURIComponent(run)}`);
  },

  // ── Adjuntos de mensajes (hydra-arm-security) ──
  async subirAdjuntoMensaje(runA, runB, archivo) {
    const token = localStorage.getItem('hydra_token');

    const formData = new FormData();
    formData.append('archivo', archivo, archivo.name);
    formData.append('runA', runA);
    formData.append('runB', runB);

    const res = await fetch(`${SECURITY_URL}/api/mensajes/adjuntos`, {
      method: 'POST',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {},
      body: formData
    });
    if (!res.ok) {
      const err = await res.json().catch(() => ({ error: res.statusText }));
      throw new Error(err.error || 'Error al subir el adjunto');
    }
    return res.json();
  },

  async eliminarAdjunto(url) {
    const token = localStorage.getItem('hydra_token');
    const res = await fetch(`${SECURITY_URL}/api/mensajes/adjuntos?url=${encodeURIComponent(url)}`, {
      method: 'DELETE',
      headers: token ? { 'Authorization': `Bearer ${token}` } : {}
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },

  async marcarLeido(id) {
    const url = `${CRUD_URL}/api/mensajes/${id}/leer`;
    const token = localStorage.getItem('hydra_token');
    const res = await fetch(url, {
      method: 'PATCH',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return res.json();
  },

  async eliminarMensaje(id) {
    const url = `${CRUD_URL}/api/mensajes/${id}`;
    const token = localStorage.getItem('hydra_token');
    const res = await fetch(url, {
      method: 'DELETE',
      headers: {
        'Content-Type': 'application/json',
        ...(token ? { 'Authorization': `Bearer ${token}` } : {})
      }
    });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    return true;
  },

  // ── Recetas emitidas (hydra_crud) ──
  async emitirReceta(data) {
    const resp = await this.apiCall('/api/recetas-emitidas/emitir', {
      method: 'POST',
      body: JSON.stringify(data)
    });
    if (resp && resp.error) throw new Error(resp.error);
    return resp;
  },

  async getRecetas(run, estado) {
    const params = new URLSearchParams();
    if (run) params.set('run', run);
    if (estado) params.set('estado', estado);
    const suffix = params.toString() ? `?${params.toString()}` : '';
    const resp = await this.apiCall(`/api/recetas-emitidas${suffix}`);
    if (resp && resp.error) throw new Error(resp.error);
    return Array.isArray(resp) ? resp : [];
  },

  async cambiarEstadoReceta(id, estado, motivo, autorizador) {
    const resp = await this.apiCall(`/api/recetas-emitidas/${id}/estado`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, motivo, autorizador })
    });
    if (resp && resp.error) throw new Error(resp.error);
    return resp;
  },

  // ── Geolocalización (servicio geolocalizaci-n) ──
  // Prótesis
  async getCatalogoProtesis() {
    return protesisCall('/api/protesis-gestion/catalogo');
  },

  async getTiposProtesis() {
    return protesisCall('/api/protesis-gestion/catalogo/tipos');
  },

  async getClinicasProtesis() {
    return protesisCall('/api/protesis-gestion/catalogo/clinicas');
  },

  async crearCatalogoProtesis(payload) {
    return protesisCall('/api/protesis-gestion/catalogo', {
      method: 'POST',
      body: formDataCatalogo(payload)
    });
  },

  async actualizarCatalogoProtesis(idItem, payload) {
    return protesisCall(`/api/protesis-gestion/catalogo/${idItem}`, {
      method: 'PUT',
      body: formDataCatalogo(payload)
    });
  },

  async eliminarCatalogoProtesis(idItem) {
    return protesisCall(`/api/protesis-gestion/catalogo/${idItem}`, {
      method: 'DELETE'
    });
  },

  async getSolicitudesProtesisPendientes() {
    return protesisCall('/api/protesis-gestion/pendientes');
  },

  async getProtesisPaciente(runP) {
    return protesisCall(`/api/protesis-gestion/paciente/${encodeURIComponent(runP)}`);
  },

  async crearSolicitudProtesis(data) {
    return protesisCall('/api/protesis-gestion/solicitudes', {
      method: 'POST',
      body: JSON.stringify(data)
    });
  },

  async aprobarSolicitudProtesis(id) {
    return protesisCall(`/api/protesis-gestion/solicitudes/${id}/aprobar`, {
      method: 'POST'
    });
  },

  async rechazarSolicitudProtesis(id) {
    return protesisCall(`/api/protesis-gestion/solicitudes/${id}/rechazar`, {
      method: 'POST'
    });
  },

  async getUbicacionActual(runP) {
    return geoCall(`/api/geolocalizacion/${encodeURIComponent(runP)}`);
  },

  async getHistorialGeo(runP, limite) {
    return geoCall(`/api/geolocalizacion/${encodeURIComponent(runP)}/historial?limite=${limite || 200}`);
  },

  // ── Pagos / suscripciones / siniestros (solo PayPal) ──
  async getAdminPagos(gateway, tipo, estadoPagoIdEstado) {
    const params = new URLSearchParams();
    if (gateway) params.set('gateway', gateway);
    if (tipo) params.set('tipo', tipo);
    if (estadoPagoIdEstado != null && estadoPagoIdEstado !== '') {
      params.set('estadoPagoIdEstado', String(estadoPagoIdEstado));
    }
    const qs = params.toString();
    return pagosCall(`/api/admin/pagos${qs ? `?${qs}` : ''}`);
  },

  async getAdminSuscripciones(gateway, estado) {
    const params = new URLSearchParams();
    if (gateway) params.set('gateway', gateway);
    if (estado) params.set('estado', estado);
    const qs = params.toString();
    return pagosCall(`/api/admin/suscripciones${qs ? `?${qs}` : ''}`);
  },

  async sincronizarPlanesPaypal() {
    return pagosCall('/api/admin/paypal/sincronizar-planes', { method: 'POST' });
  },

  async getAdminSiniestros() {
    return pagosCall('/api/admin/siniestros');
  },

  async actualizarSiniestroAdmin(id, estado, observaciones) {
    return pagosCall(`/api/admin/siniestros/${id}`, {
      method: 'PATCH',
      body: JSON.stringify({ estado, observaciones })
    });
  }
});
