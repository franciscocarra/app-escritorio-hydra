function el(id) {
    const nodo = document.getElementById(id);
    if (!nodo) throw new Error('Falta #' + id);
    return nodo;
}

function escapeHtml(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;');
}

function mostrarAlerta(mensaje, ok) {
    const alerta = el('pagos-alerta');
    alerta.textContent = mensaje;
    alerta.style.display = 'block';
    alerta.style.padding = '10px 12px';
    alerta.style.borderRadius = '8px';
    alerta.style.marginBottom = '16px';
    alerta.style.fontSize = '13px';
    alerta.style.fontWeight = '600';
    alerta.style.background = ok ? '#ecfdf5' : '#fef2f2';
    alerta.style.color = ok ? '#047857' : '#b91c1c';
    alerta.style.border = ok ? '1px solid #a7f3d0' : '1px solid #fecaca';
}

function formatoMonto(pago) {
    return pago.moneda === 'USD'
        ? '$' + Number(pago.monto).toFixed(2) + ' USD'
        : '$' + Number(pago.monto).toLocaleString('es-CL') + ' ' + pago.moneda;
}

async function cargarPagos() {
    const cuerpo = el('cuerpo-pagos');
    try {
        const pagos = await window.hydraAPI.getAdminPagos(
            el('filtro-gateway-pagos').value || null,
            el('filtro-tipo-pagos').value || null,
            null
        );
        if (!Array.isArray(pagos) || !pagos.length) {
            cuerpo.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Sin pagos para este filtro.</td></tr>';
            return;
        }
        cuerpo.innerHTML = pagos.map((pago) => `
            <tr>
                <td>${escapeHtml(pago.fecha ?? '')}</td>
                <td>${escapeHtml(formatoMonto(pago))}</td>
                <td>${escapeHtml(pago.gateway ?? '')}</td>
                <td>${escapeHtml(pago.tipo ?? '')}</td>
                <td>${escapeHtml(pago.estado ?? '—')}</td>
                <td>${escapeHtml(pago.referencia ?? pago.paypalOrderId ?? '—')}</td>
            </tr>`).join('');
    } catch (error) {
        cuerpo.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No se pudieron cargar los pagos.</td></tr>';
        mostrarAlerta(error instanceof Error ? error.message : 'No se pudieron cargar los pagos.');
    }
}

async function cargarSuscripciones() {
    const cuerpo = el('cuerpo-suscripciones');
    try {
        const suscripciones = await window.hydraAPI.getAdminSuscripciones(
            el('filtro-gateway-sus').value || null,
            el('filtro-estado-sus').value || null
        );
        if (!Array.isArray(suscripciones) || !suscripciones.length) {
            cuerpo.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">Sin suscripciones para este filtro.</td></tr>';
            return;
        }
        cuerpo.innerHTML = suscripciones.map((suscripcion) => `
            <tr>
                <td>${escapeHtml(suscripcion.planNombre || suscripcion.planCodigo || 'Plan')}</td>
                <td>${escapeHtml(suscripcion.ciclo ?? '')}</td>
                <td>${escapeHtml(suscripcion.gateway ?? '')} · ${escapeHtml(suscripcion.moneda ?? '')}</td>
                <td>${escapeHtml(suscripcion.estado ?? '')}</td>
                <td>${suscripcion.tarjetaTipo ? escapeHtml(suscripcion.tarjetaTipo) + ' ****' + escapeHtml(suscripcion.tarjetaUltimos4 ?? '') : '—'}</td>
                <td>${escapeHtml(suscripcion.proximoCobro ?? '—')}</td>
            </tr>`).join('');
    } catch (error) {
        cuerpo.innerHTML = '<tr><td colspan="6" style="text-align:center; color:var(--text-muted);">No se pudieron cargar las suscripciones.</td></tr>';
        mostrarAlerta(error instanceof Error ? error.message : 'No se pudieron cargar las suscripciones.');
    }
}

async function sincronizarPlanes() {
    if (!window.confirm('¿Sincronizar los planes de PayPal del servidor?')) return;
    try {
        const respuesta = await window.hydraAPI.sincronizarPlanesPaypal();
        const cantidad = respuesta && Array.isArray(respuesta.planes) ? respuesta.planes.length : 0;
        mostrarAlerta('Planes PayPal sincronizados (' + cantidad + ' planes).', true);
        await cargarSuscripciones();
    } catch (error) {
        mostrarAlerta(error instanceof Error ? error.message : 'No se pudieron sincronizar los planes.');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (!localStorage.getItem('hydraUser')) {
        window.location.href = 'Login.html';
        return;
    }
    el('btn-cargar-pagos').addEventListener('click', () => { void cargarPagos(); });
    el('btn-cargar-suscripciones').addEventListener('click', () => { void cargarSuscripciones(); });
    el('btn-sync-paypal').addEventListener('click', () => { void sincronizarPlanes(); });
    void cargarPagos();
    void cargarSuscripciones();
});
