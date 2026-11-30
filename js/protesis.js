let catalogoProtesis = [];
let pacientesProtesis = [];
let itemSolicitud = null;
let enviandoProtesis = false;

document.addEventListener('DOMContentLoaded', async () => {
    cargarDatosMedico();
    await Promise.all([cargarCatalogoProtesis(), cargarPacientesProtesis()]);
    autocompletarPacienteActivo();
});

function cargarDatosMedico() {
    const usuarioString = localStorage.getItem('hydraUser');
    if (usuarioString) {
        const usuario = JSON.parse(usuarioString);
        document.getElementById('doc-name-sidebar').innerText = `Dr. ${usuario.nombre} ${usuario.apellidoPaterno}`;
    } else {
        window.location.href = 'Login.html';
    }
}

function validarRutChileno(rutCompleto) {
    let valor = rutCompleto.replace(/\./g, '').replace(/-/g, '');
    if (valor.length < 8) return false;
    let cuerpo = valor.slice(0, -1);
    let dv = valor.slice(-1).toUpperCase();
    if (!cuerpo.match(/^[0-9]+$/)) return false;
    let suma = 0; let multiplo = 2;
    for (let i = 1; i <= cuerpo.length; i++) {
        suma += multiplo * valor.charAt(cuerpo.length - i);
        if (multiplo < 7) { multiplo += 1; } else { multiplo = 2; }
    }
    let dvEsperado = 11 - (suma % 11);
    dvEsperado = (dvEsperado == 11) ? 0 : ((dvEsperado == 10) ? "K" : dvEsperado);
    return dvEsperado.toString() === dv;
}

function normalizarRut(valor) {
    return String(valor || '').replace(/\./g, '').replace(/-/g, '').trim().toUpperCase();
}

async function desencriptarProtesis(valor) {
    if (!valor) return '';
    try {
        const texto = await window.hydraAPI.decrypt(valor);
        return String(texto || '').replace(/"/g, '').trim();
    } catch (e) {
        return '';
    }
}

function escapeHtmlProtesis(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

async function cargarCatalogoProtesis() {
    try {
        const data = await window.hydraAPI.getCatalogoProtesis();
        catalogoProtesis = Array.isArray(data) ? data : [];
    } catch (e) {
        console.error('No se pudo cargar el catálogo de prótesis:', e);
        catalogoProtesis = [];
    }
    renderCatalogoProtesis();
}

function renderCatalogoProtesis() {
    const grid = document.getElementById('grid-protesis');
    if (!grid) return;
    grid.innerHTML = '';
    if (catalogoProtesis.length === 0) {
        grid.innerHTML = '<div style="color:var(--text-muted);font-size:13px;">No hay prótesis disponibles.</div>';
        return;
    }
    catalogoProtesis.forEach((item) => {
        const idItem = Number(item.idItem);
        const imagen = item.imagenUrl
            ? `<img src="${escapeHtmlProtesis(item.imagenUrl)}" alt="${escapeHtmlProtesis(item.nombre)}">`
            : '<i class="fa-solid fa-bolt"></i>';
        const descripcion = item.descripcion || `Prótesis disponible para solicitud. Costo estimado: ${item.costo}.`;
        grid.insertAdjacentHTML('beforeend', `
            <div class="card-protesis">
                <div class="img-protesis">${imagen}</div>
                <span class="tag-protesis">${escapeHtmlProtesis(item.tipoNombre || 'Prótesis biónica')}</span>
                <h3>${escapeHtmlProtesis(item.nombre)}</h3>
                <p>${escapeHtmlProtesis(descripcion)}</p>
                <button class="btn-solicitar" onclick="abrirModalSolicitud(${idItem})">Solicitar Protesis</button>
            </div>
        `);
    });
}

async function cargarPacientesProtesis() {
    try {
        const data = await window.hydraAPI.getPacientes();
        const pacientes = Array.isArray(data) ? data : [];
        pacientesProtesis = await Promise.all(pacientes.map(async (p) => ({
            rut: await desencriptarProtesis(p.runP),
            runP: p.runP
        })));
    } catch (e) {
        console.error('No se pudo cargar la lista de pacientes:', e);
        pacientesProtesis = [];
    }
}

function autocompletarPacienteActivo() {
    const guardado = localStorage.getItem('pacienteActivo');
    if (!guardado) return;
    const paciente = JSON.parse(guardado);
    const inputRut = document.getElementById('solicitud-rut');
    if (!inputRut || !paciente.rut) return;
    inputRut.value = paciente.rut;
    inputRut.style.backgroundColor = '#f1f5f9';
    inputRut.readOnly = true;
}

function abrirModalSolicitud(idItem) {
    itemSolicitud = catalogoProtesis.find((item) => Number(item.idItem) === Number(idItem)) || null;
    document.getElementById('nombre-modelo-solicitud').innerText = itemSolicitud ? itemSolicitud.nombre : '—';
    document.getElementById('modal-solicitud').style.display = 'flex';
    document.getElementById('error-rut-solicitud').style.display = 'none';
}

function cerrarModalSolicitud() {
    document.getElementById('modal-solicitud').style.display = 'none';
    document.getElementById('form-solicitud').reset();
}

async function resolverPaciente(rut) {
    const normalizado = normalizarRut(rut);
    const guardado = localStorage.getItem('pacienteActivo');
    if (guardado) {
        const paciente = JSON.parse(guardado);
        if (paciente.rutEnc && normalizarRut(paciente.rut) === normalizado) {
            return paciente.rutEnc;
        }
    }

    let encontrado = pacientesProtesis.find((p) => normalizarRut(p.rut) === normalizado);
    if (encontrado) return encontrado.runP;

    await cargarPacientesProtesis();
    encontrado = pacientesProtesis.find((p) => normalizarRut(p.rut) === normalizado);
    return encontrado ? encontrado.runP : null;
}

async function resolverEmpleadoRun(usuario) {
    const runGuardado = String(usuario && usuario.run ? usuario.run : '').trim();
    if (runGuardado.length >= 40) return runGuardado;

    let empleados = [];
    try {
        const data = await window.hydraAPI.getEmpleados();
        empleados = Array.isArray(data) ? data : [];
    } catch (e) {
        empleados = [];
    }

    for (const emp of empleados) {
        const runPlano = await desencriptarProtesis(emp.run);
        if (runGuardado && normalizarRut(runPlano) === normalizarRut(runGuardado)) {
            return emp.run;
        }
    }

    const correoGuardado = String(usuario && (usuario.email || usuario.correo) ? (usuario.email || usuario.correo) : '').toLowerCase();
    if (correoGuardado) {
        for (const emp of empleados) {
            const correo = await desencriptarProtesis(emp.correo);
            if (String(correo || '').trim().toLowerCase() === correoGuardado) {
                return emp.run;
            }
        }
    }

    return runGuardado;
}

async function enviarSolicitud() {
    if (enviandoProtesis) return;

    document.getElementById('error-rut-solicitud').style.display = 'none';

    const rut = document.getElementById('solicitud-rut').value.trim();
    const obs = document.getElementById('solicitud-obs').value.trim();
    const modelo = document.getElementById('nombre-modelo-solicitud').innerText;

    if (!rut || !obs) {
        alert('Por favor, rellene todos los campos de la orden médica.');
        return;
    }

    if (!validarRutChileno(rut)) {
        document.getElementById('error-rut-solicitud').style.display = 'block';
        return;
    }

    const item = itemSolicitud;
    if (!item) {
        alert('El modelo seleccionado no está disponible en el catálogo. Recargue la página e intente nuevamente.');
        return;
    }

    const usuario = JSON.parse(localStorage.getItem('hydraUser') || 'null');
    if (!usuario) {
        alert('No se pudo identificar al médico que realiza la solicitud.');
        return;
    }

    enviandoProtesis = true;
    try {
        const [pacienteRun, empleadoRun] = await Promise.all([
            resolverPaciente(rut),
            resolverEmpleadoRun(usuario)
        ]);

        if (!pacienteRun) {
            alert('No se encontró un paciente registrado con ese RUN.');
            return;
        }
        if (!empleadoRun) {
            alert('No se pudo identificar al médico en el sistema.');
            return;
        }

        await window.hydraAPI.crearSolicitudProtesis({
            pacienteRunP: pacienteRun,
            empleadoRun: empleadoRun,
            stockProtesisIdItem: item.idItem,
            justificacion: obs
        });

        alert(`Orden de manufactura enviada.\nLa prótesis ${modelo} quedó en estado Pendiente en el panel del Autorizador.`);
        cerrarModalSolicitud();
    } catch (e) {
        alert('No se pudo enviar la solicitud: ' + (e && e.message ? e.message : 'error desconocido'));
    } finally {
        enviandoProtesis = false;
    }
}
