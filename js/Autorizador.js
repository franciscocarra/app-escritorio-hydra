document.addEventListener("DOMContentLoaded", () => {
    cargarDatosAutorizador();
    document.getElementById('lista-recetas-pendientes')?.addEventListener('click', manejarAccionReceta);
    document.getElementById('auth-modal-cancelar')?.addEventListener('click', cerrarModalReceta);
    document.getElementById('auth-modal-form')?.addEventListener('submit', (event) => {
        event.preventDefault();
        confirmarModalReceta();
    });
    cargarRecetas();
    renderizarSolicitudesProtesis();
});

function cargarDatosAutorizador() {
    const usuarioString = localStorage.getItem('hydraUser');
    if (usuarioString) {
        const usuario = JSON.parse(usuarioString);
        const nombre = `${usuario.nombre || ''} ${usuario.apellidoPaterno || ''}`.trim();
        document.getElementById('auth-name-sidebar').innerText = `Autorizador: ${nombre || usuario.email || 'Usuario'}`;
    }
}

function escaparHtml(valor) {
    return String(valor ?? '')
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
}

function abrirExternoReceta(url) {
    if (window.hydraAPI && typeof window.hydraAPI.abrirExterno === 'function') {
        window.hydraAPI.abrirExterno(url).catch((e) => console.error('No se pudo abrir el enlace:', e));
        return;
    }
    window.open(url, '_blank');
}

let accionRecetaPendiente = null;

function estadoRecetaLegible(estado) {
    const mapa = {
        PENDIENTE: { texto: 'Pendiente', color: '#b45309', fondo: '#fef3c7' },
        APROBADO: { texto: 'Aprobada', color: '#2563eb', fondo: '#dbeafe' },
        ENTREGADO: { texto: 'Entregada', color: '#15803d', fondo: '#dcfce7' },
        ENTREGADO_INCOMPLETO: { texto: 'Entregada incompleta', color: '#a16207', fondo: '#fef9c3' },
        RECHAZADO: { texto: 'Rechazada', color: '#b91c1c', fondo: '#fee2e2' }
    };
    return mapa[estado] || { texto: estado || 'Sin estado', color: '#475569', fondo: '#f1f5f9' };
}

function formatoFechaReceta(valor) {
    if (!valor) return '-';
    const fecha = new Date(valor);
    if (Number.isNaN(fecha.getTime())) return String(valor);
    return fecha.toLocaleString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

// ==========================================
// MÓDULO 1: RECETAS
// ==========================================
async function cargarRecetas() {
    const tbody = document.getElementById('lista-recetas-pendientes');
    if (!tbody) return;
    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #64748b;">Cargando recetas...</td></tr>';

    try {
        if (!window.hydraAPI || typeof window.hydraAPI.getRecetas !== 'function') {
            throw new Error('API de recetas no disponible');
        }
        const recetas = await window.hydraAPI.getRecetas();
        renderizarRecetas(Array.isArray(recetas) ? recetas : []);
    } catch (e) {
        console.error('Error al cargar recetas:', e);
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #b91c1c;">No se pudieron cargar las recetas. Verifica la conexión con el servidor.</td></tr>';
    }
}

function renderizarRecetas(recetas) {
    const tbody = document.getElementById('lista-recetas-pendientes');
    if (!tbody) return;

    if (!recetas.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #64748b;">No hay recetas emitidas actualmente.</td></tr>';
        return;
    }

    tbody.innerHTML = recetas.map((r) => {
        const estado = estadoRecetaLegible(r.estado);
        const meds = Array.isArray(r.medicamentos)
            ? r.medicamentos.map((m) => `${escaparHtml(m.medicamento)} (${escaparHtml(m.dosis)})`).join('<br>')
            : '';
        const motivo = r.motivo && (r.estado === 'RECHAZADO' || r.estado === 'ENTREGADO_INCOMPLETO')
            ? `<br><span style="font-size: 11px; color: #64748b;">Motivo: ${escaparHtml(r.motivo)}</span>`
            : '';
        const viewer = r.viewerUrl || `https://hydra-web-completo.onrender.com/receta/?token=${encodeURIComponent(r.token)}`;
        const decision = r.estado === 'PENDIENTE' ? `
            <button class="btn-action" style="background-color: #10b981; color: white; border: none; padding: 6px 12px; font-size: 12px;" data-estado-receta="APROBADO" data-id="${Number(r.id)}">
                <i class="fa-solid fa-check"></i> Aprobar
            </button>
            <button class="btn-action outline" style="color: #ef4444; border-color: #ef4444; padding: 6px 12px; font-size: 12px;" data-estado-receta="RECHAZADO" data-id="${Number(r.id)}">
                <i class="fa-solid fa-xmark"></i> Rechazar
            </button>
        ` : '';
        const acciones = `
            ${decision}
            <button class="btn-action outline" style="color: #2563eb; border-color: #2563eb; padding: 6px 12px; font-size: 12px;" data-url="${escaparHtml(viewer)}" onclick="abrirExternoReceta(this.dataset.url)">
                <i class="fa-solid fa-qrcode"></i> Ver / QR
            </button>
            ${r.pdfUrl ? `<button class="btn-action outline" style="color: #16a34a; border-color: #16a34a; padding: 6px 12px; font-size: 12px;" data-url="${escaparHtml(r.pdfUrl)}" onclick="abrirExternoReceta(this.dataset.url)"><i class="fa-solid fa-file-pdf"></i> PDF</button>` : ''}
        `;

        return `
            <tr>
                <td><strong>${escaparHtml(r.pacienteNombre)}</strong></td>
                <td>${escaparHtml(formatoFechaReceta(r.creadoEn))}</td>
                <td><span style="background:${estado.fondo}; color:${estado.color}; padding:4px 10px; border-radius:12px; font-size:11px; font-weight:700;">${escaparHtml(estado.texto)}</span>${motivo}</td>
                <td style="font-size:12px; line-height:1.4;">${meds || '-'}</td>
                <td style="display: flex; gap: 8px; flex-wrap: wrap;">${acciones}</td>
            </tr>
        `;
    }).join('');
}

function nombreAutorizador() {
    const usuarioString = localStorage.getItem('hydraUser');
    const usuario = usuarioString ? JSON.parse(usuarioString) : null;
    const nombre = usuario ? `${usuario.nombre || ''} ${usuario.apellidoPaterno || ''}`.trim() : '';
    return nombre || (usuario && (usuario.email || usuario.correo)) || 'Autorizador';
}

function mostrarMensajeRecetas(mensaje, error) {
    const alerta = document.getElementById('auth-recetas-alerta');
    if (!alerta) return;
    alerta.textContent = mensaje;
    alerta.style.display = 'block';
    alerta.style.color = error ? '#b91c1c' : '#15803d';
}

function manejarAccionReceta(event) {
    const boton = event.target.closest('[data-estado-receta]');
    if (!boton) return;
    const id = Number(boton.dataset.id);
    const estado = boton.dataset.estadoReceta;
    if (!id || !estado) return;
    if (estado === 'APROBADO') {
        aplicarDecisionReceta(id, estado, '');
        return;
    }
    abrirModalReceta(id);
}

function abrirModalReceta(id) {
    const modal = document.getElementById('auth-modal-motivo');
    if (!modal) return;
    accionRecetaPendiente = { id, estado: 'RECHAZADO' };
    const texto = document.getElementById('auth-modal-motivo-texto');
    const error = document.getElementById('auth-modal-error');
    if (texto) texto.value = '';
    if (error) error.hidden = true;
    modal.showModal();
}

function cerrarModalReceta() {
    const modal = document.getElementById('auth-modal-motivo');
    if (modal) modal.close();
    accionRecetaPendiente = null;
}

async function confirmarModalReceta() {
    const accion = accionRecetaPendiente;
    if (!accion) return;
    const motivo = (document.getElementById('auth-modal-motivo-texto')?.value || '').trim();
    const error = document.getElementById('auth-modal-error');
    if (!motivo) {
        if (error) {
            error.textContent = 'Debe indicar el motivo del rechazo.';
            error.hidden = false;
        }
        return;
    }
    cerrarModalReceta();
    await aplicarDecisionReceta(accion.id, accion.estado, motivo);
}

async function aplicarDecisionReceta(id, estado, motivo) {
    try {
        const respuesta = await window.hydraAPI.cambiarEstadoReceta(id, estado, motivo, nombreAutorizador());
        const texto = (respuesta && respuesta.mensaje) || (estado === 'APROBADO'
            ? 'Receta aprobada. Ya puede ser entregada por Farmacia.'
            : 'Receta rechazada. El QR quedó bloqueado.');
        mostrarMensajeRecetas(texto, false);
        await cargarRecetas();
    } catch (e) {
        mostrarMensajeRecetas(e && e.message ? e.message : 'No se pudo actualizar la receta.', true);
    }
}

// ==========================================
// MÓDULO 2: PRÓTESIS
// ==========================================
let solicitudesProtesisPendientes = [];

async function renderizarSolicitudesProtesis() {
    const tbody = document.getElementById('lista-solicitudes-pendientes');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #64748b;">Cargando órdenes de prótesis...</td></tr>';

    try {
        if (!window.hydraAPI || typeof window.hydraAPI.getSolicitudesProtesisPendientes !== 'function') {
            throw new Error('API de prótesis no disponible');
        }

        const data = await window.hydraAPI.getSolicitudesProtesisPendientes();
        solicitudesProtesisPendientes = Array.isArray(data) ? data : [];

        if (solicitudesProtesisPendientes.length === 0) {
            tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #64748b;">No hay órdenes de prótesis pendientes.</td></tr>';
            return;
        }

        const filas = await Promise.all(solicitudesProtesisPendientes.map(async (s) => {
            let rut = s.pacienteRunP;
            try {
                rut = String(await window.hydraAPI.decrypt(s.pacienteRunP) || '').replace(/"/g, '').trim() || s.pacienteRunP;
            } catch (e) {
                rut = s.pacienteRunP;
            }
            return `
                <tr>
                    <td><strong>${escaparHtml(rut)}</strong><br><span style="font-size: 11px; color: #64748b;">${escaparHtml(s.pacienteNombre || '')}</span></td>
                    <td><strong style="color: #0f172a;">${escaparHtml(s.modelo)}</strong></td>
                    <td style="font-size: 12px; color: #475569; max-width: 250px;">${escaparHtml(s.justificacion)}</td>
                    <td style="color: #16a34a; font-weight: 600;">${escaparHtml(s.costo)} CLP</td>
                    <td style="display: flex; gap: 8px;">
                        <button class="btn-action" style="background-color: #10b981; color: white; border: none; padding: 6px 12px; font-size: 12px;" onclick="gestionarProtesis(${Number(s.idSolicitud)}, true)">Aprobar</button>
                        <button class="btn-action outline" style="color: #ef4444; border-color: #ef4444; padding: 6px 12px; font-size: 12px;" onclick="gestionarProtesis(${Number(s.idSolicitud)}, false)">Rechazar</button>
                    </td>
                </tr>
            `;
        }));

        tbody.innerHTML = filas.join('');
    } catch (e) {
        console.error('Error al cargar solicitudes de prótesis:', e);
        tbody.innerHTML = '<tr><td colspan="5" style="text-align: center; color: #b91c1c;">No se pudieron cargar las órdenes de prótesis. Verifica la conexión con el servidor.</td></tr>';
    }
}

async function gestionarProtesis(idSolicitud, aprobado) {
    const solicitud = solicitudesProtesisPendientes.find((s) => Number(s.idSolicitud) === Number(idSolicitud));
    const modelo = solicitud ? solicitud.modelo : 'seleccionada';

    try {
        if (aprobado) {
            await window.hydraAPI.aprobarSolicitudProtesis(idSolicitud);
            alert(`Orden aprobada.\nLa prótesis ${modelo} fue vinculada al paciente y el stock fue actualizado.`);
        } else {
            await window.hydraAPI.rechazarSolicitudProtesis(idSolicitud);
            alert(`Orden rechazada.\nLa solicitud del modelo ${modelo} fue devuelta al médico.`);
        }
        await renderizarSolicitudesProtesis();
    } catch (e) {
        alert('No se pudo gestionar la solicitud: ' + (e && e.message ? e.message : 'error desconocido'));
    }
}

// ==========================================
// MÓDULO 3: COBERTURA FINANCIERA (CONECTADO)
// ==========================================
function mostrarFinanzasPaciente() {
    const rutSeleccionado = document.getElementById('auth-paciente-select').value;
    const txtPrevision = document.getElementById('auth-val-prev-seg');
    const txtCobertura = document.getElementById('auth-val-cob');

    if (!rutSeleccionado) {
        txtPrevision.innerText = "---";
        txtCobertura.innerHTML = "---";
        txtCobertura.style.color = "#16a34a";
        return;
    }

    const dataGuardada = localStorage.getItem('finanzas_paciente_' + rutSeleccionado);

    if (dataGuardada) {
        const datos = JSON.parse(dataGuardada);
        txtPrevision.innerText = `${datos.prevision} + ${datos.seguro}`;
        txtCobertura.innerHTML = `<i class="fa-solid fa-circle-check"></i> Cobertura asignada: ${datos.cobertura}`;
        txtCobertura.style.color = "#16a34a";
    } else {
        txtPrevision.innerText = "Sin expediente financiero";
        txtCobertura.innerHTML = `<i class="fa-solid fa-triangle-exclamation"></i> Datos no registrados por el médico`;
        txtCobertura.style.color = "#ef4444";
    }
}
