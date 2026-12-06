// ==========================================
// VARIABLES GLOBALES
// ==========================================
let listaEmpleadosOriginal = [];
let listaEmpleadosFarmaciaOriginal = [];
let listaPacientesOriginal = []; 
let listaProtesisOriginal = [];
let opcionesTiposProtesis = [];
let opcionesClinicasProtesis = [];
let pacienteEditando = null;
let empleadoEditando = null;
let empleadoFarmaciaEditando = null;

const CRUD_API_URL = 'https://hydra-crud.onrender.com/api';

function getAuthHeaders() {
    const token = localStorage.getItem('hydra_token');
    return token ? { 'Authorization': `Bearer ${token}` } : {};
}

function getJsonHeaders() {
    return {
        ...getAuthHeaders(),
        'Content-Type': 'application/json'
    };
}

function setValor(id, valor) {
    const el = document.getElementById(id);
    if (el) el.value = valor ?? '';
}

function limpiarValorDesencriptado(valor) {
    const texto = String(valor ?? '').trim();
    if (!texto || texto === 'Sin registro' || texto.startsWith('Error')) return '';
    return texto;
}

async function obtenerMensajeError(res) {
    const texto = await res.text().catch(() => '');
    if (!texto) return `HTTP ${res.status}`;
    try {
        const data = JSON.parse(texto);
        return data.error || data.message || texto;
    } catch {
        return texto;
    }
}

document.addEventListener("DOMContentLoaded", () => {
    cargarPacientesAdmin();
    const inputImagen = document.getElementById('protesis-imagen');
    if (inputImagen) {
        inputImagen.addEventListener('change', () => {
            const archivo = inputImagen.files && inputImagen.files[0];
            if (!archivo) return;
            const preview = document.getElementById('protesis-imagen-preview');
            if (preview) preview.innerHTML = `<img src="${URL.createObjectURL(archivo)}" alt="Vista previa" style="max-width:100%;max-height:160px;object-fit:contain;border-radius:8px;">`;
        });
    }
});

// ==========================================
// MOTOR DE CRIPTOGRAFÍA (API 8081) - MODO ESTRICTO
// ==========================================
async function desencriptarDato(hash) {
    if (!hash || hash === 'null' || hash.length < 15) return hash || 'Sin registro';
    try {
        const url = `https://hydra-arm-security.onrender.com/api/user/cripto/decrypt?codigo=${encodeURIComponent(hash)}`;
        const res = await fetch(url);
        return res.ok ? await res.text() : "Error descifrado";
    } catch (e) { return "Error API"; }
}

async function encriptarDato(textoLimpio) {
    if (!textoLimpio) return null;
    try {
        const url = `https://hydra-arm-security.onrender.com/api/user/cripto/encrypt?texto=${encodeURIComponent(textoLimpio)}`;
        const res = await fetch(url, { method: 'GET' }); 
        
        if (!res.ok) {
            throw new Error(`Error en la API de encriptación: ${res.status}`);
        }
        return await res.text(); 
    } catch (e) { 
        console.error("Fallo de seguridad al encriptar:", e);
        throw new Error("Motor de encriptación apagado o fallando."); 
    }
}

// ==========================================
// LÓGICA DE PESTAÑAS Y MODALES
// ==========================================
function escapeHtml(valor) {
    return String(valor ?? '')
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#39;');
}

function llenarSelectProtesis(id, opciones, placeholder) {
    const select = document.getElementById(id);
    if (!select) return;
    select.innerHTML = '';
    const primera = document.createElement('option');
    primera.value = '';
    primera.textContent = placeholder;
    select.appendChild(primera);
    opciones.forEach((opcion) => {
        const option = document.createElement('option');
        option.value = String(opcion.id);
        option.textContent = opcion.nombre;
        select.appendChild(option);
    });
}

async function cargarOpcionesProtesis() {
    if (opcionesTiposProtesis.length === 0) {
        opcionesTiposProtesis = await window.hydraAPI.getTiposProtesis();
    }
    if (opcionesClinicasProtesis.length === 0) {
        opcionesClinicasProtesis = await window.hydraAPI.getClinicasProtesis();
    }
    llenarSelectProtesis('protesis-tipo', opcionesTiposProtesis, 'Seleccionar tipo');
    llenarSelectProtesis('protesis-clinica', opcionesClinicasProtesis, 'Seleccionar clínica');
}

async function cargarProtesisAdmin() {
    const tbody = document.getElementById('cuerpo-tabla-protesis');
    try {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--primary);">Consultando catálogo... <i class="fa-solid fa-spinner fa-spin"></i></td></tr>';
        await cargarOpcionesProtesis();
        listaProtesisOriginal = await window.hydraAPI.getCatalogoProtesis();
        renderProtesisAdmin(listaProtesisOriginal);
    } catch (error) {
        console.error(error);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--danger);">No se pudo cargar el catálogo de prótesis.</td></tr>';
    }
}

function renderProtesisAdmin(lista) {
    const tbody = document.getElementById('cuerpo-tabla-protesis');
    tbody.innerHTML = '';
    if (!lista || lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">No hay prótesis registradas.</td></tr>';
        return;
    }
    lista.forEach((item) => {
        const id = Number(item.idItem);
        const imagen = item.imagenUrl
            ? `<img src="${escapeHtml(item.imagenUrl)}" alt="${escapeHtml(item.nombre)}" style="width:56px;height:56px;object-fit:cover;border-radius:8px;">`
            : '<i class="fa-solid fa-bolt" style="color:var(--text-muted);"></i>';
        tbody.insertAdjacentHTML('beforeend', `
            <tr>
                <td>${imagen}</td>
                <td>${escapeHtml(item.nombre)}</td>
                <td>${escapeHtml(item.descripcion || '—')}</td>
                <td>${escapeHtml(item.stock)} / mín. ${escapeHtml(item.stockMinimo ?? 0)}</td>
                <td>${escapeHtml(item.tipoNombre || '—')}</td>
                <td style="white-space: nowrap;">
                    <button class="btn-action outline" onclick="abrirModalProtesis(${id})"><i class="fa-solid fa-pen"></i> Modificar</button>
                    <button class="btn-action danger" onclick="eliminarProtesisAdmin(${id})"><i class="fa-solid fa-trash"></i></button>
                </td>
            </tr>
        `);
    });
}

async function abrirModalProtesis(idItem) {
    const modal = document.getElementById('modal-protesis');
    if (!modal) return;
    const form = modal.querySelector('form');
    if (form) form.reset();

    setValor('protesis-id', idItem ?? '');
    setValor('protesis-nombre', '');
    setValor('protesis-descripcion', '');
    setValor('protesis-stock', 0);
    setValor('protesis-stock-minimo', 1);
    setValor('protesis-tipo', '');
    setValor('protesis-clinica', '');

    const titulo = document.getElementById('titulo-modal-protesis');
    if (titulo) titulo.innerHTML = '<i class="fa-solid fa-bolt"></i> Agregar Prótesis';
    const preview = document.getElementById('protesis-imagen-preview');
    if (preview) preview.innerHTML = 'Sin imagen';

    try {
        await cargarOpcionesProtesis();
        if (idItem != null) {
            const item = listaProtesisOriginal.find((p) => Number(p.idItem) === Number(idItem));
            if (!item) {
                alert('No se encontró la prótesis seleccionada.');
                return;
            }
            if (titulo) titulo.innerHTML = '<i class="fa-solid fa-pen"></i> Modificar Prótesis';
            setValor('protesis-id', item.idItem);
            setValor('protesis-nombre', item.nombre);
            setValor('protesis-descripcion', item.descripcion || '');
            setValor('protesis-stock', item.stock);
            setValor('protesis-stock-minimo', item.stockMinimo ?? 0);
            setValor('protesis-tipo', item.tipoId ?? '');
            setValor('protesis-clinica', item.clinicaId ?? '');
            if (preview && item.imagenUrl) {
                preview.innerHTML = `<img src="${escapeHtml(item.imagenUrl)}" alt="Imagen de ${escapeHtml(item.nombre)}" style="max-width:100%;max-height:160px;object-fit:contain;border-radius:8px;">`;
            }
        }
        modal.style.display = 'flex';
    } catch (error) {
        alert('No se pudo preparar el formulario. ' + (error && error.message ? error.message : 'Error inesperado'));
    }
}

function cerrarModalProtesis() {
    const modal = document.getElementById('modal-protesis');
    if (modal) modal.style.display = 'none';
}

function archivoABase64(archivo) {
    return new Promise((resolve, reject) => {
        const lector = new FileReader();
        lector.onload = () => resolve(String(lector.result || '').split(',')[1] || '');
        lector.onerror = () => reject(new Error('No se pudo leer la imagen'));
        lector.readAsDataURL(archivo);
    });
}

async function guardarProtesisAdmin() {
    const getVal = (id) => String(document.getElementById(id)?.value ?? '').trim();
    const idTexto = getVal('protesis-id');
    const nombre = getVal('protesis-nombre');
    const descripcion = getVal('protesis-descripcion');
    const stock = Number(getVal('protesis-stock'));
    const stockMinimo = Number(getVal('protesis-stock-minimo'));
    const tipoId = Number(getVal('protesis-tipo'));
    const clinicaTexto = getVal('protesis-clinica');
    const inputImagen = document.getElementById('protesis-imagen');
    const archivo = inputImagen && inputImagen.files ? inputImagen.files[0] : null;
    const boton = document.getElementById('btn-guardar-protesis');

    if (!nombre || !Number.isFinite(tipoId) || tipoId <= 0) {
        alert('Completa el nombre y selecciona un tipo de prótesis.');
        return;
    }
    if (!Number.isFinite(stock) || stock < 0 || !Number.isFinite(stockMinimo) || stockMinimo < 0) {
        alert('El stock y el stock mínimo deben ser números mayores o iguales a 0.');
        return;
    }
    if (archivo && !['image/png', 'image/jpeg', 'image/jpg', 'image/webp'].includes(archivo.type)) {
        alert('La imagen debe ser PNG, JPEG o WebP.');
        return;
    }

    const payload = {
        nombre,
        descripcion: descripcion || null,
        stock,
        stockMinimo,
        tipoId,
        clinicaId: clinicaTexto ? Number(clinicaTexto) : null,
        imagenBase64: archivo ? await archivoABase64(archivo) : null,
        imagenNombre: archivo ? archivo.name : null,
        imagenTipo: archivo ? archivo.type : null,
    };

    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }
    try {
        if (idTexto) await window.hydraAPI.actualizarCatalogoProtesis(Number(idTexto), payload);
        else await window.hydraAPI.crearCatalogoProtesis(payload);
        alert(idTexto ? 'Prótesis actualizada correctamente.' : 'Prótesis agregada correctamente.');
        cerrarModalProtesis();
        await cargarProtesisAdmin();
    } catch (error) {
        alert('No se pudo guardar la prótesis. ' + (error && error.message ? error.message : 'Error inesperado'));
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Prótesis';
        }
    }
}

async function eliminarProtesisAdmin(idItem) {
    const item = listaProtesisOriginal.find((p) => Number(p.idItem) === Number(idItem));
    if (!item) return;
    if (!confirm(`¿Eliminar la prótesis "${item.nombre}"?\nLa imagen asociada también se borrará del bucket.`)) return;
    try {
        await window.hydraAPI.eliminarCatalogoProtesis(Number(idItem));
        alert('Prótesis eliminada correctamente.');
        await cargarProtesisAdmin();
    } catch (error) {
        alert('No se pudo eliminar la prótesis. ' + (error && error.message ? error.message : 'Error inesperado'));
    }
}

function cambiarDirectorio(tipo) {
    const botones = {
        pacientes: document.getElementById('btn-tab-pacientes'),
        empleados: document.getElementById('btn-tab-empleados'),
        farmacia: document.getElementById('btn-tab-farmacia'),
        protesis: document.getElementById('btn-tab-protesis'),
    };
    const contenedores = {
        pacientes: document.getElementById('contenedor-pacientes'),
        empleados: document.getElementById('contenedor-empleados'),
        farmacia: document.getElementById('contenedor-farmacia'),
        protesis: document.getElementById('contenedor-protesis'),
    };
    const filtros = {
        pacientes: document.getElementById('filtros-pacientes'),
        empleados: document.getElementById('filtros-empleados'),
    };

    Object.entries(botones).forEach(([clave, boton]) => {
        if (!boton) return;
        if (clave === tipo) boton.classList.remove('outline');
        else boton.classList.add('outline');
    });
    Object.entries(contenedores).forEach(([clave, contenedor]) => {
        if (contenedor) contenedor.style.display = clave === tipo ? 'block' : 'none';
    });
    Object.entries(filtros).forEach(([clave, filtro]) => {
        if (filtro) filtro.style.display = clave === tipo ? 'flex' : 'none';
    });

    if (tipo === 'pacientes') cargarPacientesAdmin();
    else if (tipo === 'empleados') cargarEmpleadosAdmin();
    else if (tipo === 'farmacia') cargarEmpleadosFarmacia();
    else cargarProtesisAdmin();
}

function abrirModalAgregar(tipo) {
    if (tipo === 'protesis') {
        void abrirModalProtesis();
        return;
    }
    const ids = {
        paciente: 'modal-agregar-paciente',
        empleado: 'modal-agregar-empleado',
        farmacia: 'modal-agregar-farmacia',
    };
    if (tipo === 'farmacia') void cargarFarmaciasAdmin();
    const modal = document.getElementById(ids[tipo]);
    if (modal) modal.style.display = 'flex';
}

function cerrarModalAgregar(tipo) {
    const ids = {
        paciente: 'modal-agregar-paciente',
        empleado: 'modal-agregar-empleado',
        farmacia: 'modal-agregar-farmacia',
        protesis: 'modal-protesis',
    };
    const modal = document.getElementById(ids[tipo]);
    if (modal) {
        modal.style.display = 'none';
        const form = modal.querySelector('form');
        if (form) form.reset();
    }
}

// ==========================================
// MÓDULO: PACIENTES 
// ==========================================
async function cargarPacientesAdmin() {
    const urlAPI = 'https://hydra-crud.onrender.com/api/pacientes';
    
    try {
        const tbody = document.getElementById('cuerpo-tabla-pacientes');
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--primary);">Consultando BD y Desencriptando datos <i class="fa-solid fa-spinner fa-spin"></i></td></tr>';

        const res = await fetch(urlAPI, { headers: { 'Authorization': `Bearer ${localStorage.getItem('hydra_token')}` }});
        if (res.ok) {
            const cifrados = await res.json(); 
            const promesas = cifrados.map(async (p) => {
                const [rut, tel] = await Promise.all([desencriptarDato(p.runP), desencriptarDato(p.telefono)]);
                return { ...p, runP_Legible: rut, telefono_Legible: tel }; 
            });
            
            listaPacientesOriginal = await Promise.all(promesas); 
            renderPacientes(listaPacientesOriginal);
        } else {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--danger);">Error al conectar con la API. Código: ${res.status}</td></tr>`;
        }
    } catch (e) { console.error(e); }
}

function renderPacientes(lista) {
    const tbody = document.getElementById('cuerpo-tabla-pacientes');
    tbody.innerHTML = ''; 

    if(lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-muted);">No se encontraron pacientes que coincidan con la búsqueda.</td></tr>';
        return;
    }

    lista.forEach(p => {
        const apP = p.apellidoPaterno || ''; const apM = p.apellidoMaterno || '';
        const runCodificado = encodeURIComponent(p.runP || '');
        const fila = `<tr>
            <td>${p.runP_Legible}</td><td>${p.nombre}</td><td>${apP} ${apM}</td><td>${p.telefono_Legible}</td>
            <td style="white-space: nowrap;">
                <button class="btn-action outline" onclick="abrirModalEditarPaciente('${runCodificado}')"><i class="fa-solid fa-pen"></i> Editar</button> 
                <button class="btn-action danger" onclick="eliminarPaciente('${runCodificado}')"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>`;
        tbody.insertAdjacentHTML('beforeend', fila);
    });
}

function filtrarPacientesAdmin() {
    const rutBuscado = document.getElementById('filtro-rut-pac').value.toLowerCase().trim();
    const pacientesFiltrados = listaPacientesOriginal.filter(pac => {
        return pac.runP_Legible.toLowerCase().includes(rutBuscado);
    });
    renderPacientes(pacientesFiltrados);
}

async function guardarNuevoPaciente() {
    const rutInput = document.getElementById('nuevo-pac-rut').value.trim();
    const telInput = document.getElementById('nuevo-pac-tel').value.trim();
    const nombreInput = document.getElementById('nuevo-pac-nombre').value.trim();
    const apPaternoInput = document.getElementById('nuevo-pac-apPaterno').value.trim();
    const apMaternoInput = document.getElementById('nuevo-pac-apMaterno').value.trim();
    const generoInput = document.getElementById('nuevo-pac-genero').value;
    const correoInput = document.getElementById('nuevo-pac-correo').value.trim();
    const passInput = document.getElementById('nuevo-pac-password').value.trim();
    const edadInput = document.getElementById('nuevo-pac-edad').value;
    const alturaInput = document.getElementById('nuevo-pac-altura').value;
    const pesoInput = document.getElementById('nuevo-pac-peso').value;

    if(!rutInput || !telInput || !nombreInput || !apPaternoInput) {
        alert("Por favor, llena los campos principales (RUT, Teléfono, Nombre y Apellido).");
        return;
    }

    try {
        const rutEncriptado = await encriptarDato(rutInput);
        const telEncriptado = await encriptarDato(telInput);
        const correoEncriptado = correoInput ? await encriptarDato(correoInput) : null;
        const passEncriptado = passInput ? await encriptarDato(passInput) : null;

        const pacienteData = {
            runP: rutEncriptado,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passEncriptado,
            genero: generoInput,
            edad: edadInput ? parseInt(edadInput) : null,
            altura: alturaInput ? parseInt(alturaInput) : null,
            peso: pesoInput ? parseInt(pesoInput) : null,
            telefono: telEncriptado
        };

        const res = await fetch('https://hydra-crud.onrender.com/api/pacientes', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('hydra_token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(pacienteData)
        });

        if(res.ok || res.status === 201) {
            alert("¡Paciente guardado exitosamente!");
            cerrarModalAgregar('paciente');
            cargarPacientesAdmin(); 
        } else {
            alert("Error al guardar paciente en el servidor. Código HTTP: " + res.status);
        }

    } catch(errorSeguridad) {
        console.error(errorSeguridad);
        alert("⚠️ ALERTA DE SEGURIDAD: No se pudo conectar con el motor de encriptación (Puerto 8081).");
    }
}

async function abrirModalEditarPaciente(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const paciente = listaPacientesOriginal.find(p => p.runP === run);
    if (!paciente) {
        alert('No se encontró el paciente seleccionado.');
        return;
    }

    const correoLegible = limpiarValorDesencriptado(await desencriptarDato(paciente.correo));
    pacienteEditando = { ...paciente, correoLegible };

    setValor('edit-pac-rut', paciente.runP_Legible);
    setValor('edit-pac-tel', limpiarValorDesencriptado(paciente.telefono_Legible));
    setValor('edit-pac-nombre', paciente.nombre);
    setValor('edit-pac-apPaterno', paciente.apellidoPaterno);
    setValor('edit-pac-apMaterno', paciente.apellidoMaterno);
    setValor('edit-pac-genero', ['M', 'F', 'O'].includes(paciente.genero) ? paciente.genero : 'M');
    setValor('edit-pac-correo', correoLegible);
    setValor('edit-pac-password', '');
    setValor('edit-pac-edad', paciente.edad);
    setValor('edit-pac-altura', paciente.altura);
    setValor('edit-pac-peso', paciente.peso);

    document.getElementById('modal-editar-paciente').style.display = 'flex';
}

function cerrarModalEditarPaciente() {
    document.getElementById('modal-editar-paciente').style.display = 'none';
    document.getElementById('form-editar-paciente').reset();
    pacienteEditando = null;
}

async function guardarEdicionPaciente() {
    if (!pacienteEditando) return;

    const paciente = pacienteEditando;
    const telInput = document.getElementById('edit-pac-tel').value.trim();
    const nombreInput = document.getElementById('edit-pac-nombre').value.trim();
    const apPaternoInput = document.getElementById('edit-pac-apPaterno').value.trim();
    const apMaternoInput = document.getElementById('edit-pac-apMaterno').value.trim();
    const generoInput = document.getElementById('edit-pac-genero').value;
    const correoInput = document.getElementById('edit-pac-correo').value.trim();
    const passInput = document.getElementById('edit-pac-password').value.trim();
    const edadInput = document.getElementById('edit-pac-edad').value;
    const alturaInput = document.getElementById('edit-pac-altura').value;
    const pesoInput = document.getElementById('edit-pac-peso').value;
    const boton = document.getElementById('btn-guardar-edicion-paciente');

    if (!telInput || !nombreInput || !apPaternoInput) {
        alert('Por favor, completa Teléfono, Nombre y Apellido Paterno.');
        return;
    }

    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }

    try {
        const telefonoEncriptado = await encriptarDato(telInput);
        const correoEncriptado = correoInput ? await encriptarDato(correoInput) : (paciente.correo || null);
        const passwordEncriptado = passInput ? await encriptarDato(passInput) : paciente.password;

        const pacienteData = {
            runP: paciente.runP,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passwordEncriptado,
            genero: generoInput,
            edad: edadInput ? parseInt(edadInput) : null,
            altura: alturaInput ? parseInt(alturaInput) : null,
            peso: pesoInput ? parseInt(pesoInput) : null,
            telefono: telefonoEncriptado
        };

        const res = await fetch(`${CRUD_API_URL}/pacientes/${encodeURIComponent(paciente.runP)}`, {
            method: 'PUT',
            headers: getJsonHeaders(),
            body: JSON.stringify(pacienteData)
        });

        if (res.ok) {
            alert('Paciente actualizado correctamente.');
            cerrarModalEditarPaciente();
            cargarPacientesAdmin();
        } else {
            const mensaje = await obtenerMensajeError(res);
            alert(`No se pudo actualizar el paciente. ${mensaje}`);
        }
    } catch (errorSeguridad) {
        console.error(errorSeguridad);
        alert('No se pudo actualizar el paciente. El motor de encriptación no respondió.');
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Cambios';
        }
    }
}

async function eliminarPaciente(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const paciente = listaPacientesOriginal.find(p => p.runP === run);
    if (!paciente) {
        alert('No se encontró el paciente seleccionado.');
        return;
    }

    const nombreCompleto = `${paciente.nombre || ''} ${paciente.apellidoPaterno || ''} ${paciente.apellidoMaterno || ''}`.trim();
    if (!confirm(`¿Eliminar definitivamente al paciente ${nombreCompleto || paciente.runP_Legible}?\nEsta acción no se puede deshacer.`)) return;

    try {
        const res = await fetch(`${CRUD_API_URL}/pacientes/${encodeURIComponent(run)}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });

        if (res.ok) {
            alert('Paciente eliminado correctamente.');
            cargarPacientesAdmin();
        } else {
            const mensaje = await obtenerMensajeError(res);
            alert(`No se pudo eliminar el paciente. ${mensaje}`);
        }
    } catch (error) {
        console.error(error);
        alert('No se pudo conectar con el servidor para eliminar el paciente.');
    }
}

// ==========================================
// MÓDULO: EMPLEADOS 
// ==========================================
async function cargarEmpleadosAdmin() {
    const urlAPI = 'https://hydra-crud.onrender.com/api/empleados'; 
    
    try {
        const tbody = document.getElementById('cuerpo-tabla-empleados');
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--primary);">Buscando Empleados... <i class="fa-solid fa-spinner fa-spin"></i></td></tr>';

        const res = await fetch(urlAPI, { headers: { 'Authorization': `Bearer ${localStorage.getItem('hydra_token')}` }});
        if (res.ok) {
            const cifrados = await res.json(); 
            
            // 🛑 REGLA DE NEGOCIO: Filtramos a los Administradores (rol 1) para que no se muestren
            const sinAdmins = cifrados.filter(emp => emp.rolIdRol !== 1);

            // Ahora solo desencriptamos a los médicos, autorizadores y cuidadores
            const promesas = sinAdmins.map(async (emp) => {
                const rutReal = await desencriptarDato(emp.run);
                return { ...emp, rutLegible: rutReal };
            });
            
            listaEmpleadosOriginal = await Promise.all(promesas);
            renderEmpleados(listaEmpleadosOriginal);
        } else {
            tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color: var(--danger);">Error conectando a la API de Empleados.</td></tr>`;
        }
    } catch (e) { 
        console.error(e);
        document.getElementById('cuerpo-tabla-empleados').innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--danger);">No se pudo conectar a la API de Empleados.</td></tr>';
    }
}

function renderEmpleados(lista) {
    const tbody = document.getElementById('cuerpo-tabla-empleados');
    tbody.innerHTML = '';
    
    if(lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color: var(--text-muted);">No hay empleados registrados.</td></tr>';
        return;
    }

    lista.forEach(emp => {
        const apP = emp.apellidoPaterno || ''; const apM = emp.apellidoMaterno || '';
        
        let rol = 'Sin Rol';
        let badgeClass = 'bg-info'; 

        if (emp.rolIdRol === 2) { rol = 'Médico'; badgeClass = 'bg-success'; }
        else if (emp.rolIdRol === 3) { rol = 'Autorizador'; badgeClass = 'bg-primary'; }
        else if (emp.rolIdRol === 4) { rol = 'Cuidador'; badgeClass = 'bg-secondary'; }

        const runCodificado = encodeURIComponent(emp.run || '');
        const fila = `<tr>
            <td>${emp.rutLegible}</td>
            <td>${emp.nombre || 'N/A'}</td>
            <td>${apP} ${apM}</td>
            <td><span class="badge ${badgeClass}">${rol}</span></td>
            <td style="white-space: nowrap;">
                <button class="btn-action outline" onclick="abrirModalEditarEmpleado('${runCodificado}')"><i class="fa-solid fa-pen"></i> Editar</button> 
                <button class="btn-action danger" onclick="eliminarEmpleado('${runCodificado}')"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>`;
        tbody.insertAdjacentHTML('beforeend', fila);
    });
}

function aplicarFiltros() {
    const rutBuscado = document.getElementById('filtro-rut-emp').value.toLowerCase().trim();
    const rolBuscado = document.getElementById('filtro-rol-emp').value.toLowerCase();

    const empleadosFiltrados = listaEmpleadosOriginal.filter(emp => {
        const coincideRut = emp.rutLegible.toLowerCase().includes(rutBuscado);
        
        // Convertimos el ID al formato de búsqueda ("medico", "autorizador", "cuidador")
        let rolTexto = '';
        if (emp.rolIdRol === 2) rolTexto = 'medico';
        if (emp.rolIdRol === 3) rolTexto = 'autorizador';
        if (emp.rolIdRol === 4) rolTexto = 'cuidador';

        const coincideRol = (rolBuscado === '') || rolTexto === rolBuscado;

        return coincideRut && coincideRol;
    });

    renderEmpleados(empleadosFiltrados);
}

// ==========================================
// MÓDULO: EMPLEADOS DE FARMACIA
// ==========================================
async function cargarFarmaciasAdmin(selectId = 'nuevo-farm-farmacia', seleccionadaId = null) {
    const select = document.getElementById(selectId);
    if (!select) return;

    try {
        const farmacias = await window.hydraAPI.getFarmacias();
        const lista = Array.isArray(farmacias) ? farmacias : [];

        if (lista.length === 0) {
            select.innerHTML = '<option value="">Sin farmacias registradas</option>';
            return;
        }

        const seleccionado = seleccionadaId != null ? String(seleccionadaId) : null;
        select.innerHTML = lista.map((farmacia) => {
            const id = farmacia.idFarmacias ?? '';
            const nombre = farmacia.nombre || `Farmacia ${id}`;
            const marcado = seleccionado !== null && String(id) === seleccionado ? ' selected' : '';
            return `<option value="${escapeHtml(id)}"${marcado}>${escapeHtml(nombre)}</option>`;
        }).join('');
    } catch (error) {
        console.error('No se pudieron cargar las farmacias:', error);
        if (select) select.innerHTML = '<option value="">Error al cargar farmacias</option>';
    }
}

async function cargarEmpleadosFarmacia() {
    const tbody = document.getElementById('cuerpo-tabla-farmacia');
    if (!tbody) return;

    tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--primary);">Buscando empleados de farmacia... <i class="fa-solid fa-spinner fa-spin"></i></td></tr>';

    try {
        const cifrados = await window.hydraAPI.getEmpleadosFarmacia();
        const lista = Array.isArray(cifrados) ? cifrados : [];

        listaEmpleadosFarmaciaOriginal = await Promise.all(lista.map(async (emp) => {
            const [rut, correo] = await Promise.all([
                desencriptarDato(emp.runEf),
                desencriptarDato(emp.correo)
            ]);
            return {
                ...emp,
                rutLegible: limpiarValorDesencriptado(rut),
                correoLegible: limpiarValorDesencriptado(correo)
            };
        }));

        renderEmpleadosFarmacia(listaEmpleadosFarmaciaOriginal);
    } catch (error) {
        console.error(error);
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--danger);">No se pudo conectar a la API de Empleados de Farmacia.</td></tr>';
    }
}

function renderEmpleadosFarmacia(lista) {
    const tbody = document.getElementById('cuerpo-tabla-farmacia');
    if (!tbody) return;

    tbody.innerHTML = '';

    if (lista.length === 0) {
        tbody.innerHTML = '<tr><td colspan="6" style="text-align:center; color: var(--text-muted);">No hay empleados de farmacia registrados.</td></tr>';
        return;
    }

    lista.forEach((emp) => {
        const apellidos = `${emp.apellidoPaterno || ''} ${emp.apellidoMaterno || ''}`.trim();
        const runCodificado = encodeURIComponent(emp.runEf || '');
        const fila = `<tr>
            <td>${escapeHtml(emp.rutLegible || 'Sin registro')}</td>
            <td>${escapeHtml(emp.nombre || 'Sin registro')}</td>
            <td>${escapeHtml(apellidos || 'Sin registro')}</td>
            <td>${escapeHtml(emp.correoLegible || 'Sin registro')}</td>
            <td>${escapeHtml(emp.farmaciasIdFarmacias ?? '—')}</td>
            <td style="white-space: nowrap;">
                <button class="btn-action outline" onclick="abrirModalEditarEmpleadoFarmacia('${runCodificado}')"><i class="fa-solid fa-pen"></i> Editar</button>
                <button class="btn-action danger" onclick="eliminarEmpleadoFarmacia('${runCodificado}')"><i class="fa-solid fa-trash"></i></button>
            </td>
        </tr>`;
        tbody.insertAdjacentHTML('beforeend', fila);
    });
}

async function guardarNuevoEmpleadoFarmacia() {
    const getVal = (id) => String(document.getElementById(id)?.value ?? '').trim();
    const rutInput = getVal('nuevo-farm-rut');
    const nombreInput = getVal('nuevo-farm-nombre');
    const apPaternoInput = getVal('nuevo-farm-apPaterno');
    const apMaternoInput = getVal('nuevo-farm-apMaterno');
    const correoInput = getVal('nuevo-farm-correo');
    const passwordInput = getVal('nuevo-farm-password');
    const farmaciaInput = getVal('nuevo-farm-farmacia');
    const boton = document.getElementById('btn-guardar-farmacia');

    if (!rutInput || !nombreInput || !apPaternoInput || !apMaternoInput || !correoInput || !passwordInput) {
        alert('Por favor, completa todos los campos del empleado de farmacia.');
        return;
    }

    const farmaciaId = parseInt(farmaciaInput, 10);
    if (!Number.isInteger(farmaciaId) || farmaciaId <= 0) {
        alert('El ID de farmacia debe ser un número mayor que 0.');
        return;
    }

    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }

    try {
        const [rutEncriptado, correoEncriptado, passwordEncriptado] = await Promise.all([
            encriptarDato(rutInput),
            encriptarDato(correoInput),
            encriptarDato(passwordInput)
        ]);

        const empleadoData = {
            runEf: rutEncriptado,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passwordEncriptado,
            farmaciasIdFarmacias: farmaciaId
        };

        const resultado = await window.hydraAPI.postEmpleadoFarmacia(empleadoData);
        if (!resultado || !resultado.runEf) {
            const mensaje = typeof resultado === 'string'
                ? resultado
                : resultado?.error || resultado?.message || 'No se pudo guardar el empleado de farmacia.';
            throw new Error(mensaje);
        }

        alert('Empleado de farmacia guardado exitosamente.');
        cerrarModalAgregar('farmacia');
        cambiarDirectorio('farmacia');
    } catch (error) {
        console.error(error);
        alert('No se pudo guardar el empleado de farmacia. ' + (error?.message || 'Error inesperado'));
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Empleado Farmacia';
        }
    }
}

async function abrirModalEditarEmpleadoFarmacia(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const empleado = listaEmpleadosFarmaciaOriginal.find(e => e.runEf === run);
    if (!empleado) {
        alert('No se encontró el empleado de farmacia seleccionado.');
        return;
    }

    const correoLegible = limpiarValorDesencriptado(await desencriptarDato(empleado.correo));
    empleadoFarmaciaEditando = { ...empleado, correoLegible };

    setValor('edit-farm-rut', empleado.rutLegible);
    setValor('edit-farm-nombre', empleado.nombre);
    setValor('edit-farm-apPaterno', empleado.apellidoPaterno);
    setValor('edit-farm-apMaterno', empleado.apellidoMaterno);
    setValor('edit-farm-correo', correoLegible);
    setValor('edit-farm-password', '');

    await cargarFarmaciasAdmin('edit-farm-farmacia', empleado.farmaciasIdFarmacias);

    document.getElementById('modal-editar-farmacia').style.display = 'flex';
}

function cerrarModalEditarEmpleadoFarmacia() {
    const modal = document.getElementById('modal-editar-farmacia');
    if (modal) modal.style.display = 'none';
    const form = document.getElementById('form-editar-farmacia');
    if (form) form.reset();
    empleadoFarmaciaEditando = null;
}

async function guardarEdicionEmpleadoFarmacia() {
    if (!empleadoFarmaciaEditando || !empleadoFarmaciaEditando.runEf) {
        alert('No se encontró el empleado de farmacia seleccionado.');
        return;
    }

    const empleado = empleadoFarmaciaEditando;
    const getVal = (id) => String(document.getElementById(id)?.value ?? '').trim();
    const nombreInput = getVal('edit-farm-nombre');
    const apPaternoInput = getVal('edit-farm-apPaterno');
    const apMaternoInput = getVal('edit-farm-apMaterno');
    const correoInput = getVal('edit-farm-correo');
    const passwordInput = getVal('edit-farm-password');
    const farmaciaInput = getVal('edit-farm-farmacia');
    const boton = document.getElementById('btn-guardar-edicion-farmacia');

    if (!nombreInput || !apPaternoInput) {
        alert('Por favor, completa Nombre y Apellido Paterno.');
        return;
    }

    const farmaciaId = parseInt(farmaciaInput, 10);
    if (!Number.isInteger(farmaciaId) || farmaciaId <= 0) {
        alert('Selecciona una farmacia válida.');
        return;
    }

    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }

    try {
        const correoEncriptado = correoInput ? await encriptarDato(correoInput) : (empleado.correo || null);
        const passwordEncriptado = passwordInput ? await encriptarDato(passwordInput) : (empleado.password || null);

        const empleadoData = {
            runEf: empleado.runEf,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passwordEncriptado,
            farmaciasIdFarmacias: farmaciaId
        };

        const resultado = await window.hydraAPI.updateEmpleadoFarmacia(empleado.runEf, empleadoData);
        if (!resultado || typeof resultado !== 'object' || resultado.error || resultado.message) {
            const mensaje = typeof resultado === 'string'
                ? resultado
                : resultado?.error || resultado?.message || 'No se pudo actualizar el empleado de farmacia.';
            throw new Error(mensaje);
        }

        alert('Empleado de farmacia actualizado correctamente.');
        cerrarModalEditarEmpleadoFarmacia();
        cargarEmpleadosFarmacia();
    } catch (error) {
        console.error(error);
        alert('No se pudo actualizar el empleado de farmacia. ' + (error?.message || 'Error inesperado'));
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Cambios';
        }
    }
}

async function eliminarEmpleadoFarmacia(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const empleado = listaEmpleadosFarmaciaOriginal.find(e => e.runEf === run);
    if (!empleado || !empleado.runEf) {
        alert('No se encontró el empleado de farmacia seleccionado.');
        return;
    }

    const nombreCompleto = `${empleado.nombre || ''} ${empleado.apellidoPaterno || ''} ${empleado.apellidoMaterno || ''}`.trim();
    if (!confirm(`¿Eliminar definitivamente al empleado de farmacia ${nombreCompleto || empleado.rutLegible}?\nEsta acción no se puede deshacer.`)) return;

    try {
        const resultado = await window.hydraAPI.deleteEmpleadoFarmacia(empleado.runEf);
        if (resultado && typeof resultado === 'object' && (resultado.error || resultado.message)) {
            throw new Error(resultado.error || resultado.message);
        }
        if (typeof resultado === 'string' && resultado.trim()) {
            throw new Error(resultado);
        }

        alert('Empleado de farmacia eliminado correctamente.');
        cargarEmpleadosFarmacia();
    } catch (error) {
        console.error(error);
        alert('No se pudo eliminar el empleado de farmacia. ' + (error?.message || 'Error inesperado'));
    }
}

async function guardarNuevoEmpleado() {
    const rutInput = document.getElementById('nuevo-emp-rut').value.trim();
    const nombreInput = document.getElementById('nuevo-emp-nombre').value.trim();
    const apPaternoInput = document.getElementById('nuevo-emp-apPaterno').value.trim();
    const apMaternoInput = document.getElementById('nuevo-emp-apMaterno').value.trim();
    const correoInput = document.getElementById('nuevo-emp-correo').value.trim();
    const passwordInput = document.getElementById('nuevo-emp-password').value.trim();
    const rolInput = document.getElementById('nuevo-emp-rol').value;
    const sucursalInput = document.getElementById('nuevo-emp-sucursal').value;

    if(!rutInput || !nombreInput || !apPaternoInput || !correoInput || !passwordInput) {
        alert("Por favor, llena todos los campos obligatorios del empleado.");
        return;
    }

    try {
        const rutEncriptado = await encriptarDato(rutInput);
        const correoEncriptado = await encriptarDato(correoInput);
        const passwordEncriptado = await encriptarDato(passwordInput);

        const empleadoData = {
            run: rutEncriptado,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passwordEncriptado,
            rolIdRol: parseInt(rolInput),
            sucursalIdSucursal: parseInt(sucursalInput)
        };

        const res = await fetch('https://hydra-crud.onrender.com/api/empleados', {
            method: 'POST',
            headers: {
                'Authorization': `Bearer ${localStorage.getItem('hydra_token')}`,
                'Content-Type': 'application/json'
            },
            body: JSON.stringify(empleadoData)
        });

        if(res.ok || res.status === 201) {
            alert("¡Empleado guardado exitosamente!");
            cerrarModalAgregar('empleado');
            cargarEmpleadosAdmin(); 
        } else {
            alert("Error al guardar empleado en el servidor. Código HTTP: " + res.status);
        }

    } catch(errorSeguridad) {
        console.error(errorSeguridad);
        alert("⚠️ ALERTA DE SEGURIDAD: No se pudo conectar con el motor de encriptación. Guardado bloqueado.");
    }
}

async function abrirModalEditarEmpleado(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const empleado = listaEmpleadosOriginal.find(e => e.run === run);
    if (!empleado) {
        alert('No se encontró el empleado seleccionado.');
        return;
    }

    const correoLegible = limpiarValorDesencriptado(await desencriptarDato(empleado.correo));
    empleadoEditando = { ...empleado, correoLegible };

    setValor('edit-emp-rut', empleado.rutLegible);
    setValor('edit-emp-nombre', empleado.nombre);
    setValor('edit-emp-apPaterno', empleado.apellidoPaterno);
    setValor('edit-emp-apMaterno', empleado.apellidoMaterno);
    setValor('edit-emp-correo', correoLegible);
    setValor('edit-emp-password', '');
    setValor('edit-emp-rol', [2, 3, 4].includes(empleado.rolIdRol) ? empleado.rolIdRol : 2);
    setValor('edit-emp-sucursal', empleado.sucursalIdSucursal || 1);

    document.getElementById('modal-editar-empleado').style.display = 'flex';
}

function cerrarModalEditarEmpleado() {
    document.getElementById('modal-editar-empleado').style.display = 'none';
    document.getElementById('form-editar-empleado').reset();
    empleadoEditando = null;
}

async function guardarEdicionEmpleado() {
    if (!empleadoEditando) return;

    const empleado = empleadoEditando;
    const nombreInput = document.getElementById('edit-emp-nombre').value.trim();
    const apPaternoInput = document.getElementById('edit-emp-apPaterno').value.trim();
    const apMaternoInput = document.getElementById('edit-emp-apMaterno').value.trim();
    const correoInput = document.getElementById('edit-emp-correo').value.trim();
    const passwordInput = document.getElementById('edit-emp-password').value.trim();
    const rolInput = document.getElementById('edit-emp-rol').value;
    const sucursalInput = document.getElementById('edit-emp-sucursal').value;
    const boton = document.getElementById('btn-guardar-edicion-empleado');

    if (!nombreInput || !apPaternoInput) {
        alert('Por favor, completa Nombre y Apellido Paterno.');
        return;
    }

    if (boton) {
        boton.disabled = true;
        boton.innerHTML = '<i class="fa-solid fa-spinner fa-spin"></i> Guardando...';
    }

    try {
        const correoEncriptado = correoInput ? await encriptarDato(correoInput) : (empleado.correo || null);
        const passwordEncriptado = passwordInput ? await encriptarDato(passwordInput) : empleado.password;

        const empleadoData = {
            run: empleado.run,
            nombre: nombreInput,
            apellidoPaterno: apPaternoInput,
            apellidoMaterno: apMaternoInput,
            correo: correoEncriptado,
            password: passwordEncriptado,
            rolIdRol: parseInt(rolInput),
            sucursalIdSucursal: parseInt(sucursalInput)
        };

        const res = await fetch(`${CRUD_API_URL}/empleados/${encodeURIComponent(empleado.run)}`, {
            method: 'PUT',
            headers: getJsonHeaders(),
            body: JSON.stringify(empleadoData)
        });

        if (res.ok) {
            alert('Empleado actualizado correctamente.');
            cerrarModalEditarEmpleado();
            cargarEmpleadosAdmin();
        } else {
            const mensaje = await obtenerMensajeError(res);
            alert(`No se pudo actualizar el empleado. ${mensaje}`);
        }
    } catch (errorSeguridad) {
        console.error(errorSeguridad);
        alert('No se pudo actualizar el empleado. El motor de encriptación no respondió.');
    } finally {
        if (boton) {
            boton.disabled = false;
            boton.innerHTML = '<i class="fa-solid fa-floppy-disk"></i> Guardar Cambios';
        }
    }
}

async function eliminarEmpleado(runCodificado) {
    const run = decodeURIComponent(runCodificado);
    const empleado = listaEmpleadosOriginal.find(e => e.run === run);
    if (!empleado) {
        alert('No se encontró el empleado seleccionado.');
        return;
    }

    const nombreCompleto = `${empleado.nombre || ''} ${empleado.apellidoPaterno || ''} ${empleado.apellidoMaterno || ''}`.trim();
    if (!confirm(`¿Eliminar definitivamente al empleado ${nombreCompleto || empleado.rutLegible}?\nEsta acción no se puede deshacer.`)) return;

    try {
        const res = await fetch(`${CRUD_API_URL}/empleados/${encodeURIComponent(run)}`, {
            method: 'DELETE',
            headers: getAuthHeaders()
        });

        if (res.ok) {
            alert('Empleado eliminado correctamente.');
            cargarEmpleadosAdmin();
        } else {
            const mensaje = await obtenerMensajeError(res);
            alert(`No se pudo eliminar el empleado. ${mensaje}`);
        }
    } catch (error) {
        console.error(error);
        alert('No se pudo conectar con el servidor para eliminar el empleado.');
    }
}