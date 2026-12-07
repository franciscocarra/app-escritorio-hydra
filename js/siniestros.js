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
    const alerta = el('siniestros-alerta');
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

function deducibleTexto(item) {
    if (item.deducibleClp != null) return '$' + Number(item.deducibleClp).toLocaleString('es-CL') + ' CLP';
    if (item.deducibleUsd != null) return '$' + Number(item.deducibleUsd).toFixed(2) + ' USD';
    return '—';
}

async function cargar() {
    const contenedor = el('siniestros-lista');
    try {
        const siniestros = await window.hydraAPI.getAdminSiniestros();
        if (!Array.isArray(siniestros) || !siniestros.length) {
            contenedor.innerHTML = '<p style="color: var(--text-muted); font-size: 13px;">No hay siniestros por revisar.</p>';
            return;
        }
        contenedor.innerHTML = siniestros.map((item) => {
            const fotos = (item.imagenesUrls || []).map((url) =>
                `<a href="${escapeHtml(url)}" target="_blank" rel="noopener"><img src="${escapeHtml(url)}" alt="Foto del siniestro" style="width:96px;height:96px;object-fit:cover;border-radius:10px;border:1px solid #e2e8f0;" /></a>`
            ).join('');
            const acciones = item.estado === 'INGRESADO'
                ? `<div style="display:flex;gap:10px;margin-top:12px;">
                     <button class="btn-action" data-id="${item.idSiniestro}" data-estado="APROBADO">Aprobar</button>
                     <button class="btn-action outline" data-id="${item.idSiniestro}" data-estado="RECHAZADO">Rechazar</button>
                   </div>`
                : '';
            return `
            <article style="background:#ffffff;border:1px solid #e2e8f0;border-radius:16px;padding:18px;margin-bottom:16px;">
                <h2 style="margin:0 0 6px;font-size:18px;">${escapeHtml(item.tipo)} · ${escapeHtml(item.estado)}</h2>
                <p style="color:var(--text-muted);font-size:13px;margin:0 0 10px;">${escapeHtml(item.creadoEn ?? '')} · Suscripción #${escapeHtml(item.suscripcionId)} · Deducible ${escapeHtml(deducibleTexto(item))}</p>
                <p style="margin:0 0 6px;">${escapeHtml(item.descripcion)}</p>
                ${item.observaciones ? `<p style="margin:0 0 6px;"><strong>Observaciones:</strong> ${escapeHtml(item.observaciones)}</p>` : ''}
                <div style="display:flex;flex-wrap:wrap;gap:8px;margin:10px 0;">${fotos}</div>
                ${acciones}
            </article>`;
        }).join('');
    } catch (error) {
        contenedor.innerHTML = '<p style="color: var(--text-muted); font-size: 13px;">No se pudieron cargar los siniestros.</p>';
        mostrarAlerta(error instanceof Error ? error.message : 'No se pudieron cargar los siniestros.');
    }
}

document.addEventListener('DOMContentLoaded', () => {
    if (!localStorage.getItem('hydraUser')) {
        window.location.href = 'Login.html';
        return;
    }

    el('siniestros-lista').addEventListener('click', (evento) => {
        const boton = evento.target.closest('button[data-estado]');
        if (!boton) return;
        const id = Number(boton.dataset.id);
        const estado = boton.dataset.estado;
        const observaciones = window.prompt('Observaciones (opcional):');
        if (observaciones === null) return;
        window.hydraAPI.actualizarSiniestroAdmin(id, estado, observaciones || undefined)
            .then(async () => {
                mostrarAlerta('Siniestro ' + estado.toLowerCase() + '.', true);
                await cargar();
            })
            .catch((error) => {
                mostrarAlerta(error instanceof Error ? error.message : 'No se pudo actualizar el siniestro.');
            });
    });

    void cargar();
});
