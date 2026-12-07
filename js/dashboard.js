// ============================================================
// Dashboard clínico real: BPM, SpO2 y geolocalización
// Los datos vienen de la API de automatización.
// ============================================================

let pacientesDashboard = [];
let pacienteSeleccionado = null;
let dashboardData = null;
let graficoBpm = null;
let graficoSpo2 = null;
let graficoActividad = null;
let mapaDashboard = null;
let capaGeo = null;
let ultimoArchivo = null;
let reportesAutomaticos = [];

const MAX_FILAS_PREVIEW = 200;

document.addEventListener('DOMContentLoaded', async () => {
    cargarDatosMedico();
    inicializarFechas();
    conectarEventos();
    await iniciarDashboard();
});

function cargarDatosMedico() {
    const usuarioString = localStorage.getItem('hydraUser');
    const usuario = usuarioString ? JSON.parse(usuarioString) : {};
    const nombre = usuario.nombre || usuario.email || 'Médico';
    const apellido = usuario.apellidoPaterno ? ` ${usuario.apellidoPaterno}` : '';
    document.getElementById('doc-name-sidebar').textContent = `Dr. ${nombre}${apellido}`;
}

function inicializarFechas() {
    const hoy = new Date();
    const desde = new Date(hoy);
    desde.setDate(hoy.getDate() - 13);
    document.getElementById('fecha-desde').value = fechaISO(desde);
    document.getElementById('fecha-hasta').value = fechaISO(hoy);
}

function conectarEventos() {
    document.getElementById('selector-paciente').addEventListener('change', async (event) => {
        const paciente = pacientesDashboard.find(p => p.runP === event.target.value);
        if (!paciente) return;
        pacienteSeleccionado = paciente;
        await actualizarEncabezado();
        await cargarDashboard();
    });
}

async function iniciarDashboard() {
    try {
        await cargarPacientes();
        if (pacientesDashboard.length === 0) {
            mostrarEstado('No hay pacientes disponibles.', true);
            return;
        }

        pacienteSeleccionado = obtenerPacienteInicial();
        pintarSelector();
        await actualizarEncabezado();
        await cargarDashboard();
    } catch (error) {
        mostrarEstado(`No se pudo iniciar el dashboard: ${error.message}`, true);
    }
}

async function cargarPacientes() {
    const lista = await window.hydraAPI.getPacientes();
    if (!Array.isArray(lista)) {
        throw new Error('La API de pacientes no devolvió una lista válida');
    }

    pacientesDashboard = lista.map(p => ({
        nombre: `${p.nombre || ''} ${p.apellidoPaterno || ''} ${p.apellidoMaterno || ''}`.trim() || 'Paciente sin nombre',
        runP: p.runP,
        rut: null
    })).filter(p => p.runP);

    pacientesDashboard.sort((a, b) => a.nombre.localeCompare(b.nombre));
}

function obtenerPacienteInicial() {
    const dashboardGuardado = leerJson('dashboardTemporal');
    const pacienteActivo = leerJson('pacienteActivo');

    const runBuscado = dashboardGuardado?.runP || pacienteActivo?.rutEnc;
    const rutVisible = dashboardGuardado?.rutDisplay || pacienteActivo?.rut;
    const nombreVisible = dashboardGuardado?.paciente;

    let paciente = pacientesDashboard.find(p => p.runP === runBuscado);
    if (!paciente) paciente = pacientesDashboard[0];

    if (paciente && !paciente.rut && rutVisible) paciente.rut = rutVisible;
    if (paciente && nombreVisible) paciente.nombre = nombreVisible;
    return paciente;
}

function pintarSelector() {
    const selector = document.getElementById('selector-paciente');
    selector.innerHTML = '';

    pacientesDashboard.forEach(paciente => {
        const option = document.createElement('option');
        option.value = paciente.runP;
        option.textContent = paciente.nombre;
        selector.appendChild(option);
    });

    if (pacienteSeleccionado) {
        selector.value = pacienteSeleccionado.runP;
    }
}

async function actualizarEncabezado() {
    if (!pacienteSeleccionado) return;

    let rut = pacienteSeleccionado.rut;
    if (!rut) {
        try {
            rut = await window.hydraAPI.decrypt(pacienteSeleccionado.runP);
            pacienteSeleccionado.rut = rut;
        } catch (error) {
            rut = 'No disponible';
        }
    }

    document.getElementById('titulo-paciente').textContent =
        `Análisis: ${pacienteSeleccionado.nombre}`;
    document.getElementById('subtitulo-rut').textContent =
        `RUN: ${rut || 'No disponible'} | Últimos 14 días`;
}

async function cargarDashboard() {
    if (!pacienteSeleccionado) return;

    const desde = document.getElementById('fecha-desde').value;
    const hasta = document.getElementById('fecha-hasta').value;

    if (!desde || !hasta) {
        mostrarEstado('Debes seleccionar ambas fechas.', true);
        return;
    }
    if (desde > hasta) {
        mostrarEstado('La fecha "desde" no puede ser mayor que "hasta".', true);
        return;
    }

    setCargando(true);
    mostrarEstado('Consultando BPM y geolocalización...');

    try {
        const data = await window.hydraAPI.getDashboard({
            runP: pacienteSeleccionado.runP,
            desde,
            hasta,
            nombrePaciente: pacienteSeleccionado.nombre,
            runVisible: pacienteSeleccionado.rut || ''
        });

        dashboardData = data;
        renderizarKpis(data.resumen || {}, data.series || {});
        renderizarGraficos(data.series || {});
        renderizarMapa(data.series?.geolocalizacion || [], data.ultimaUbicacion);
        renderizarReporte(data.series || {});
        await cargarReportesAutomaticos();
        mostrarEstado(`Datos actualizados: ${data.periodo?.desde || desde} al ${data.periodo?.hasta || hasta}.`);
    } catch (error) {
        limpiarDashboard();
        mostrarEstado(`Error al cargar el dashboard: ${error.message}`, true);
    } finally {
        setCargando(false);
    }
}

function renderizarKpis(resumen, series = {}) {
    document.getElementById('kpi-bpm').textContent =
        resumen.bpmPromedio == null ? '--' : `${resumen.bpmPromedio} BPM`;
    document.getElementById('kpi-spo2').textContent =
        resumen.spo2Promedio == null ? '--' : `${resumen.spo2Promedio}%`;
    document.getElementById('kpi-lecturas').textContent =
        resumen.totalBpm == null ? '0' : resumen.totalBpm;

    const lecturas = Array.isArray(series.bpm) ? series.bpm : [];
    const ultimoBpm = ultimoValorLectura(lecturas, 'valorBpm');
    const ultimoSpo2 = ultimoValorLectura(lecturas, 'spo2');
    document.getElementById('kpi-bpm-ultimo').textContent =
        ultimoBpm == null ? '--' : `${ultimoBpm} BPM`;
    document.getElementById('kpi-spo2-ultimo').textContent =
        ultimoSpo2 == null ? '--' : `${ultimoSpo2}%`;

    document.getElementById('kpi-ubicaciones').textContent =
        resumen.totalGeolocalizacion == null ? '0' : resumen.totalGeolocalizacion;
}

function ultimoValorLectura(lecturas, campo) {
    let mejorValor = null;
    let mejorTiempo = -Infinity;
    for (const item of lecturas) {
        if (!item || item[campo] == null) continue;
        const tiempo = Date.parse(item.fecha);
        const comparable = Number.isNaN(tiempo) ? -Infinity : tiempo;
        if (mejorValor == null || comparable >= mejorTiempo) {
            mejorValor = item[campo];
            mejorTiempo = comparable;
        }
    }
    return mejorValor;
}

function renderizarGraficos(series) {
    if (typeof Chart === 'undefined') return;

    const dias = diasDelPeriodo();
    const puntosBpm = serieDiaria(series.bpm || [], 'valorBpm', dias);
    const puntosSpo2 = serieDiaria(series.bpm || [], 'spo2', dias);

    if (graficoBpm) graficoBpm.destroy();
    if (graficoSpo2) graficoSpo2.destroy();
    if (graficoActividad) graficoActividad.destroy();

    actualizarSubtitulos(dias);
    actualizarEstadoVital('bpm', puntosBpm);
    actualizarEstadoVital('spo2', puntosSpo2);
    actualizarResumenAccesible('bpm', puntosBpm, 'BPM');
    actualizarResumenAccesible('spo2', puntosSpo2, 'SpO₂');

    graficoBpm = new Chart(document.getElementById('graficoBpm'), crearGraficoVital({
        puntos: puntosBpm,
        etiqueta: 'BPM promedio',
        unidad: 'BPM',
        color: '#e34948',
        yDomain: dominioBpm(puntosBpm),
        refBand: {
            min: 60,
            max: 100,
            label: 'Rango usual 60–100',
            color: 'rgba(29, 158, 117, 0.13)'
        },
        severityFn: punto => punto.promedio < 60 || punto.promedio > 100
            ? { color: '#eb6834', symbol: 'rectRot', radius: 5, etiqueta: 'Fuera de rango' }
            : { color: '#e34948', symbol: 'circle', radius: 3.5, etiqueta: 'Dentro de rango' }
    }));

    graficoSpo2 = new Chart(document.getElementById('graficoSpo2'), crearGraficoVital({
        puntos: puntosSpo2,
        etiqueta: 'SpO₂ promedio',
        unidad: '%',
        color: '#2a78d6',
        yDomain: dominioSpo2(puntosSpo2),
        refBand: {
            min: 95,
            max: 100,
            label: 'Objetivo ≥ 95%',
            color: 'rgba(29, 158, 117, 0.13)'
        },
        severityFn: punto => {
            if (punto.promedio >= 95) {
                return { color: '#2a78d6', symbol: 'circle', radius: 3.5, etiqueta: 'Normal' };
            }
            if (punto.promedio >= 90) {
                return { color: '#eda100', symbol: 'circle', radius: 5, etiqueta: 'Atención' };
            }
            return { color: '#d03b3b', symbol: 'rectRot', radius: 6, etiqueta: 'Alerta' };
        }
    }));

    renderizarActividad(series, dias);
}

function crearGraficoVital(config) {
    const { puntos, etiqueta, unidad, color, yDomain, refBand, severityFn } = config;

    return {
        type: 'line',
        data: {
            labels: puntos.map(punto => etiquetaDia(punto.fecha)),
            datasets: [
                {
                    label: 'Máximo',
                    data: puntos.map(punto => punto.maximo),
                    borderColor: hexConAlfa(color, 0.22),
                    borderWidth: 1,
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    fill: false,
                    tension: 0.3,
                    spanGaps: false,
                    order: 3
                },
                {
                    label: 'Mínimo',
                    data: puntos.map(punto => punto.minimo),
                    borderColor: hexConAlfa(color, 0.22),
                    borderWidth: 1,
                    pointRadius: 0,
                    pointHoverRadius: 0,
                    backgroundColor: hexConAlfa(color, 0.18),
                    fill: '-1',
                    tension: 0.3,
                    spanGaps: false,
                    order: 3
                },
                {
                    label: etiqueta,
                    data: puntos.map(punto => punto.promedio),
                    borderColor: color,
                    backgroundColor: color,
                    borderWidth: 2,
                    tension: 0.3,
                    spanGaps: false,
                    pointRadius: contexto => estiloPunto(contexto, puntos, severityFn).radius,
                    pointHoverRadius: contexto => estiloPunto(contexto, puntos, severityFn).radius + 2,
                    pointStyle: contexto => estiloPunto(contexto, puntos, severityFn).symbol,
                    pointBackgroundColor: contexto => estiloPunto(contexto, puntos, severityFn).color,
                    pointBorderColor: '#ffffff',
                    pointBorderWidth: 1.5,
                    order: 1
                }
            ]
        },
        plugins: [crearPluginRango(refBand)],
        options: opcionesVital(puntos, yDomain, unidad)
    };
}

function renderizarActividad(series, dias) {
    const bpmPorDia = conteoPorDia(series.bpm || []);
    const geoPorDia = conteoPorDia(series.geolocalizacion || []);
    const claves = dias.length
        ? dias
        : [...new Set([...bpmPorDia, ...geoPorDia].map(dia => dia.fecha))].sort();
    const porDia = new Map(claves.map(fecha => [fecha, { bpm: 0, geo: 0 }]));

    bpmPorDia.forEach(dia => {
        const actual = porDia.get(dia.fecha) || { bpm: 0, geo: 0 };
        actual.bpm = dia.n;
        porDia.set(dia.fecha, actual);
    });
    geoPorDia.forEach(dia => {
        const actual = porDia.get(dia.fecha) || { bpm: 0, geo: 0 };
        actual.geo = dia.n;
        porDia.set(dia.fecha, actual);
    });

    const filas = [...porDia.entries()].sort((a, b) => a[0].localeCompare(b[0]));
    alternarVacio('actividad-vacio', !filas.some(([, valores]) => valores.bpm || valores.geo), 'Sin registros en el período');

    graficoActividad = new Chart(document.getElementById('graficoActividad'), {
        type: 'bar',
        data: {
            labels: filas.map(([fecha]) => etiquetaDia(fecha)),
            datasets: [
                {
                    label: 'Lecturas BPM',
                    data: filas.map(([, valores]) => valores.bpm),
                    backgroundColor: 'rgba(220, 38, 38, 0.65)',
                    hoverBackgroundColor: '#dc2626',
                    borderRadius: 4,
                    maxBarThickness: 24
                },
                {
                    label: 'Ubicaciones GPS',
                    data: filas.map(([, valores]) => valores.geo),
                    backgroundColor: 'rgba(124, 58, 237, 0.65)',
                    hoverBackgroundColor: '#7c3aed',
                    borderRadius: 4,
                    maxBarThickness: 24
                }
            ]
        },
        options: opcionesBarra()
    });
}

function serieDiaria(items, campo, dias = null) {
    const agrupado = new Map();

    items.forEach(item => {
        const fecha = parseFecha(item.fecha);
        const valor = Number(item[campo]);
        if (!fecha || !Number.isFinite(valor)) return;

        const clave = fechaISO(fecha);
        if (!agrupado.has(clave)) agrupado.set(clave, []);
        agrupado.get(clave).push(valor);
    });

    const claves = dias && dias.length ? dias : [...agrupado.keys()].sort();

    return claves.map(fecha => {
        const valores = agrupado.get(fecha) || [];
        if (!valores.length) {
            return { fecha, promedio: null, minimo: null, maximo: null, n: 0 };
        }
        return {
            fecha,
            promedio: Math.round(valores.reduce((total, valor) => total + valor, 0) / valores.length),
            minimo: Math.min(...valores),
            maximo: Math.max(...valores),
            n: valores.length
        };
    });
}

function diasDelPeriodo() {
    const desdeTexto = dashboardData?.periodo?.desde || document.getElementById('fecha-desde')?.value;
    const hastaTexto = dashboardData?.periodo?.hasta || document.getElementById('fecha-hasta')?.value;
    const inicio = parseFecha(desdeTexto);
    const fin = parseFecha(hastaTexto);
    if (!inicio || !fin || inicio > fin) return [];

    const actual = new Date(inicio.getFullYear(), inicio.getMonth(), inicio.getDate());
    const ultimo = new Date(fin.getFullYear(), fin.getMonth(), fin.getDate());
    const dias = [];

    while (actual <= ultimo && dias.length < 120) {
        dias.push(fechaISO(actual));
        actual.setDate(actual.getDate() + 1);
    }

    return dias;
}

function conteoPorDia(items) {
    const agrupado = new Map();

    items.forEach(item => {
        const fecha = parseFecha(item.fecha);
        if (!fecha) return;
        const clave = fechaISO(fecha);
        agrupado.set(clave, (agrupado.get(clave) || 0) + 1);
    });

    return [...agrupado.entries()]
        .sort((a, b) => a[0].localeCompare(b[0]))
        .map(([fecha, n]) => ({ fecha, n }));
}

function crearPluginRango(rango) {
    return {
        id: 'rangoClinico',
        beforeDatasetsDraw(chart) {
            if (!rango) return;
            const escalaY = chart.scales.y;
            const area = chart.chartArea;
            if (!escalaY || !area) return;

            const arriba = Math.max(area.top, escalaY.getPixelForValue(rango.max));
            const abajo = Math.min(area.bottom, escalaY.getPixelForValue(rango.min));
            if (!(abajo > arriba)) return;

            const ctx = chart.ctx;
            ctx.save();
            ctx.fillStyle = rango.color;
            ctx.fillRect(area.left, arriba, area.right - area.left, abajo - arriba);
            ctx.fillStyle = 'rgba(21, 122, 88, 0.85)';
            ctx.font = '10px Inter, sans-serif';
            ctx.textAlign = 'right';
            ctx.fillText(rango.label, area.right - 8, arriba + 13);
            ctx.restore();
        }
    };
}

function opcionesComunes() {
    return {
        responsive: true,
        maintainAspectRatio: false,
        interaction: { mode: 'index', intersect: false },
        plugins: {
            legend: {
                position: 'top',
                align: 'end',
                labels: {
                    boxWidth: 8,
                    boxHeight: 8,
                    usePointStyle: true,
                    color: '#475569',
                    font: { size: 11 },
                    filter: item => !item.text.includes('Máximo') && !item.text.includes('Mínimo')
                }
            },
            tooltip: {
                backgroundColor: '#0f172a',
                titleColor: '#f8fafc',
                bodyColor: '#e2e8f0',
                borderColor: 'rgba(255, 255, 255, 0.08)',
                borderWidth: 1,
                padding: 10,
                cornerRadius: 8,
                displayColors: false
            }
        },
        scales: {
            x: {
                grid: { display: false },
                border: { display: false },
                ticks: { color: '#64748b', font: { size: 10 }, maxTicksLimit: 8, maxRotation: 0 }
            },
            y: {
                grid: { color: 'rgba(148, 163, 184, 0.18)' },
                border: { display: false },
                ticks: { color: '#64748b', font: { size: 10 } }
            }
        }
    };
}

function opcionesVital(puntos, yDomain, unidad) {
    const opciones = opcionesComunes();

    opciones.plugins.legend.display = false;
    opciones.interaction = { mode: 'index', intersect: false };
    opciones.scales.x.ticks.autoSkip = false;
    opciones.scales.x.ticks.callback = function (valor, indice) {
        const total = this.chart.data.labels.length;
        const paso = this.chart.width < 520 ? 3 : 2;
        if ((total - 1 - indice) % paso !== 0) return '';
        return this.chart.data.labels[indice];
    };
    opciones.scales.y.min = yDomain.min;
    opciones.scales.y.max = yDomain.max;

    opciones.plugins.tooltip.filter = item => item.dataset.label.includes('promedio') || item.dataset.label.includes('Promedio');
    opciones.plugins.tooltip.callbacks = {
        title: items => {
            if (!items.length) return '';
            const punto = puntos[items[0].dataIndex];
            return punto ? fechaCorta(punto.fecha) : '';
        },
        label: contexto => {
            const punto = puntos[contexto.dataIndex];
            if (!punto || punto.promedio == null) return ' Sin mediciones';
            return [
                ` Promedio: ${punto.promedio} ${unidad}`,
                ` Mínimo: ${punto.minimo}`,
                ` Máximo: ${punto.maximo}`,
                ` Mediciones: ${punto.n}`
            ];
        }
    };

    return opciones;
}

function dominioBpm(puntos) {
    const valores = valoresVisibles(puntos);
    return {
        min: Math.min(40, ...valores),
        max: Math.max(140, ...valores)
    };
}

function dominioSpo2(puntos) {
    const valores = valoresVisibles(puntos);
    return {
        min: Math.min(84, ...valores),
        max: Math.max(100, ...valores)
    };
}

function valoresVisibles(puntos) {
    return puntos
        .flatMap(punto => [punto.promedio, punto.minimo, punto.maximo])
        .filter(valor => Number.isFinite(valor));
}

function estiloPunto(contexto, puntos, severityFn) {
    const punto = puntos[contexto.dataIndex];
    if (!punto || punto.promedio == null) {
        return { color: 'transparent', symbol: 'circle', radius: 0, etiqueta: '' };
    }
    return severityFn(punto);
}

function hexConAlfa(hex, alfa) {
    const limpio = String(hex).replace('#', '');
    const rojo = parseInt(limpio.substring(0, 2), 16);
    const verde = parseInt(limpio.substring(2, 4), 16);
    const azul = parseInt(limpio.substring(4, 6), 16);
    return `rgba(${rojo}, ${verde}, ${azul}, ${alfa})`;
}

function actualizarSubtitulos(dias) {
    const hoy = fechaISO(new Date());
    const ultimo = dias[dias.length - 1];
    const texto = dias.length === 14 && ultimo === hoy
        ? 'Últimos 14 días'
        : dias.length
            ? `${dias.length} días · ${etiquetaDia(dias[0])} – ${etiquetaDia(ultimo)}`
            : 'Últimos 14 días';

    ['subtitulo-bpm', 'subtitulo-spo2'].forEach(id => {
        const elemento = document.getElementById(id);
        if (elemento) elemento.textContent = texto;
    });
}

function actualizarEstadoVital(prefix, puntos) {
    const conDatos = puntos.filter(punto => punto.n > 0).length;
    const vacio = document.getElementById(`${prefix}-vacio`);
    const insuficiente = document.getElementById(`${prefix}-insuficiente`);

    if (vacio) {
        vacio.textContent = 'Aún no hay mediciones en los últimos 14 días';
        vacio.style.display = conDatos === 0 ? 'flex' : 'none';
    }
    if (insuficiente) {
        insuficiente.style.display = conDatos > 0 && conDatos < 3 ? 'block' : 'none';
    }
}

function actualizarResumenAccesible(prefix, puntos, nombre) {
    const valores = puntos
        .filter(punto => punto.promedio != null)
        .map(punto => punto.promedio);
    const minimo = valores.length ? Math.min(...valores) : 'no disponible';
    const maximo = valores.length ? Math.max(...valores) : 'no disponible';
    const texto = `${nombre}: mínimo ${minimo}, máximo ${maximo} en el periodo seleccionado.`;

    const resumen = document.getElementById(`${prefix}-resumen`);
    if (resumen) resumen.textContent = texto;

    const canvas = document.getElementById(prefix === 'bpm' ? 'graficoBpm' : 'graficoSpo2');
    if (canvas) canvas.setAttribute('aria-label', texto);
}

function opcionesBarra() {
    const opciones = opcionesComunes();
    opciones.plugins.legend.labels.filter = () => true;
    opciones.plugins.tooltip.displayColors = true;
    opciones.scales.y.beginAtZero = true;
    opciones.scales.y.ticks.precision = 0;
    return opciones;
}

function alternarVacio(id, vacio, mensaje) {
    const elemento = document.getElementById(id);
    if (!elemento) return;
    elemento.textContent = mensaje;
    elemento.style.display = vacio ? 'flex' : 'none';
}

function etiquetaDia(valor) {
    const fecha = parseFecha(valor);
    if (!fecha) return '';
    return fecha.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit' });
}

function renderizarMapa(geolocalizacion, ultimaUbicacion) {
    if (typeof L === 'undefined') return;

    if (!mapaDashboard) {
        mapaDashboard = L.map('mapa-dashboard').setView([-33.4489, -70.6693], 11);
        L.tileLayer('https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png', {
            maxZoom: 19,
            attribution: '&copy; OpenStreetMap'
        }).addTo(mapaDashboard);
        capaGeo = L.layerGroup().addTo(mapaDashboard);
    }

    capaGeo.clearLayers();

    const puntos = [...geolocalizacion]
        .reverse()
        .filter(item => Number.isFinite(Number(item.latitud)) && Number.isFinite(Number(item.longitud)));

    const vacio = document.getElementById('mapa-vacio');
    if (puntos.length === 0) {
        vacio.style.display = 'block';
        mapaDashboard.setView([-33.4489, -70.6693], 11);
        setTimeout(() => mapaDashboard.invalidateSize(), 100);
        return;
    }

    vacio.style.display = 'none';
    const coordenadas = puntos.map(item => [Number(item.latitud), Number(item.longitud)]);
    L.polyline(coordenadas, { color: '#7c3aed', weight: 3, opacity: 0.75 }).addTo(capaGeo);

    const ultimo = ultimaUbicacion || geolocalizacion[0];
    if (ultimo && Number.isFinite(Number(ultimo.latitud)) && Number.isFinite(Number(ultimo.longitud))) {
        L.marker([Number(ultimo.latitud), Number(ultimo.longitud)])
            .bindPopup(`Última ubicación<br>${etiquetaFechaHora(ultimo.fecha, ultimo.hora)}`)
            .addTo(capaGeo);
    }

    mapaDashboard.fitBounds(coordenadas, { padding: [24, 24], maxZoom: 15 });
    setTimeout(() => mapaDashboard.invalidateSize(), 100);
}

function renderizarReporte(series) {
    const bpm = series.bpm || [];
    const geo = series.geolocalizacion || [];

    renderizarTablaBpm(bpm.slice(0, MAX_FILAS_PREVIEW));
    renderizarTablaGeo(geo.slice(0, MAX_FILAS_PREVIEW));

    const nota = document.getElementById('nota-preview');
    if (nota) {
        const partes = [];
        if (bpm.length > MAX_FILAS_PREVIEW) partes.push(`BPM: ${MAX_FILAS_PREVIEW} de ${bpm.length}`);
        if (geo.length > MAX_FILAS_PREVIEW) partes.push(`Geolocalización: ${MAX_FILAS_PREVIEW} de ${geo.length}`);
        nota.textContent = partes.length
            ? `Vista previa limitada. ${partes.join(' · ')}. Los archivos descargados incluyen todo el período.`
            : '';
    }
}

function renderizarTablaBpm(items) {
    const tbody = document.getElementById('tabla-bpm');
    if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="4" style="text-align:center; color:#94a3b8;">Sin datos de BPM en el período</td></tr>';
        return;
    }

    tbody.innerHTML = items.map(item => `
        <tr>
            <td>${escapar(fechaCorta(item.fecha))}</td>
            <td>${escapar(horaCorta(item.fecha))}</td>
            <td>${item.valorBpm == null ? '--' : escapar(item.valorBpm)}</td>
            <td>${item.spo2 == null ? '--' : escapar(item.spo2)}</td>
        </tr>
    `).join('');
}

function renderizarTablaGeo(items) {
    const tbody = document.getElementById('tabla-geo');
    if (!items.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Sin datos de geolocalización en el período</td></tr>';
        return;
    }

    tbody.innerHTML = items.map(item => {
        const lat = item.latitud;
        const lon = item.longitud;
        const enlace = lat != null && lon != null
            ? `<a href="#" onclick="abrirMapa(${Number(lat)}, ${Number(lon)}); return false;" style="color:#2563eb; font-weight:600;">Ver mapa</a>`
            : '--';

        return `
            <tr>
                <td>${escapar(fechaCorta(item.fecha))}</td>
                <td>${escapar(horaDeItem(item))}</td>
                <td>${lat == null ? '--' : escapar(lat)}</td>
                <td>${lon == null ? '--' : escapar(lon)}</td>
                <td>${enlace}</td>
            </tr>
        `;
    }).join('');
}

function cambiarTabReporte(tab) {
    const esBpm = tab === 'bpm';
    document.getElementById('tab-bpm').classList.toggle('active', esBpm);
    document.getElementById('tab-geo').classList.toggle('active', !esBpm);
    document.getElementById('panel-reporte-bpm').classList.toggle('active', esBpm);
    document.getElementById('panel-reporte-geo').classList.toggle('active', !esBpm);
}

async function actualizarDashboard() {
    await actualizarEncabezado();
    await cargarDashboard();
}

async function descargarReporte(tipo, formato) {
    if (!pacienteSeleccionado) return;

    const desde = document.getElementById('fecha-desde').value;
    const hasta = document.getElementById('fecha-hasta').value;
    const estado = document.getElementById('estado-reporte');

    if (!desde || !hasta || desde > hasta) {
        estado.textContent = 'Selecciona un rango de fechas válido.';
        return;
    }

    estado.textContent = `Generando ${tipo} en ${formato}...`;

    try {
        const ruta = await window.hydraAPI.descargarReporte(tipo, formato, {
            runP: pacienteSeleccionado.runP,
            desde,
            hasta,
            nombrePaciente: pacienteSeleccionado.nombre,
            runVisible: pacienteSeleccionado.rut || ''
        });

        if (!ruta) {
            estado.textContent = 'Descarga cancelada.';
            return;
        }

        ultimoArchivo = ruta;
        estado.textContent = `Archivo guardado: ${ruta}`;
        document.getElementById('btn-abrir-ultimo').style.display = 'inline-flex';
    } catch (error) {
        estado.textContent = `Error al descargar: ${error.message}`;
    }
}

async function cargarReportesAutomaticos() {
    const tbody = document.getElementById('tabla-automaticos');
    if (!pacienteSeleccionado || !tbody) return;

    const desde = document.getElementById('fecha-desde').value;
    const hasta = document.getElementById('fecha-hasta').value;
    if (!desde || !hasta || desde > hasta) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Selecciona un rango de fechas válido.</td></tr>';
        return;
    }

    tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Cargando reportes automáticos...</td></tr>';

    try {
        const lista = await window.hydraAPI.getReportesAutomaticos({
            runP: pacienteSeleccionado.runP,
            desde,
            hasta
        });
        reportesAutomaticos = Array.isArray(lista) ? lista : [];
        renderizarReportesAutomaticos();
    } catch (error) {
        reportesAutomaticos = [];
        tbody.innerHTML = `<tr><td colspan="5" style="text-align:center; color:#b91c1c;">Error al cargar reportes automáticos: ${escapar(error.message)}</td></tr>`;
        const nota = document.getElementById('nota-automaticos');
        if (nota) nota.textContent = '';
    }
}

function renderizarReportesAutomaticos() {
    const tbody = document.getElementById('tabla-automaticos');
    const nota = document.getElementById('nota-automaticos');
    if (!tbody) return;

    if (!reportesAutomaticos.length) {
        tbody.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Sin reportes automáticos diarios para el período seleccionado.</td></tr>';
        if (nota) nota.textContent = '';
        return;
    }

    tbody.innerHTML = reportesAutomaticos.map(reporte => {
        const fechaValida = /^\d{4}-\d{2}-\d{2}$/.test(reporte.fecha || '');
        const fecha = fechaValida ? reporte.fecha : '--';
        const boton = tipo => fechaValida
            ? `<button class="btn-action outline" onclick="descargarReporteAutomatico('${fecha}', '${tipo}')">PDF</button>`
            : '--';
        return `<tr>
            <td>${escapar(fechaValida ? fechaCorta(reporte.fecha) : '--')}</td>
            <td>${escapar(reporte.generadoEn ? etiquetaFecha(reporte.generadoEn) : '--')}</td>
            <td>${reporte.bpmDisponible ? boton('bpm') : '--'}</td>
            <td>${reporte.geolocalizacionDisponible ? boton('geolocalizacion') : '--'}</td>
            <td class="col-error"${reporte.error ? ' style="color:#b91c1c"' : ''}>${escapar(reporte.error || '--')}</td>
        </tr>`;
    }).join('');

    if (nota) {
        nota.textContent = `${reportesAutomaticos.length} día(s) con reporte automático en el período.`;
    }
}

async function descargarReporteAutomatico(fecha, tipo) {
    if (!pacienteSeleccionado) return;

    const estado = document.getElementById('estado-reporte');
    if (!/^\d{4}-\d{2}-\d{2}$/.test(fecha || '') || !['bpm', 'geolocalizacion'].includes(tipo)) {
        estado.textContent = 'Fecha o tipo de reporte automático inválido.';
        return;
    }

    estado.textContent = `Descargando reporte automático de ${tipo} del ${fecha}...`;

    try {
        const ruta = await window.hydraAPI.descargarReporteAutomatico({
            fecha,
            tipo,
            runP: pacienteSeleccionado.runP
        });

        if (!ruta) {
            estado.textContent = 'Descarga cancelada.';
            return;
        }

        ultimoArchivo = ruta;
        estado.textContent = `Archivo guardado: ${ruta}`;
        document.getElementById('btn-abrir-ultimo').style.display = 'inline-flex';
    } catch (error) {
        estado.textContent = `Error al descargar reporte automático: ${error.message}`;
    }
}

async function abrirUltimoArchivo() {
    if (ultimoArchivo) {
        await window.hydraAPI.abrirArchivo(ultimoArchivo);
    }
}

async function abrirMapa(latitud, longitud) {
    if (!Number.isFinite(latitud) || !Number.isFinite(longitud)) return;
    await window.hydraAPI.abrirEnlace(`https://www.google.com/maps?q=${latitud},${longitud}`);
}

function limpiarDashboard() {
    document.getElementById('kpi-bpm').textContent = '--';
    document.getElementById('kpi-spo2').textContent = '--';
    document.getElementById('kpi-lecturas').textContent = '0';
    document.getElementById('kpi-bpm-ultimo').textContent = '--';
    document.getElementById('kpi-spo2-ultimo').textContent = '--';
    document.getElementById('kpi-ubicaciones').textContent = '0';
    document.getElementById('tabla-bpm').innerHTML = '<tr><td colspan="4" style="text-align:center; color:#94a3b8;">Sin datos</td></tr>';
    document.getElementById('tabla-geo').innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Sin datos</td></tr>';
    const nota = document.getElementById('nota-preview');
    if (nota) nota.textContent = '';
    reportesAutomaticos = [];
    const tablaAutomaticos = document.getElementById('tabla-automaticos');
    if (tablaAutomaticos) tablaAutomaticos.innerHTML = '<tr><td colspan="5" style="text-align:center; color:#94a3b8;">Sin datos</td></tr>';
    const notaAutomaticos = document.getElementById('nota-automaticos');
    if (notaAutomaticos) notaAutomaticos.textContent = '';
    if (graficoBpm) { graficoBpm.destroy(); graficoBpm = null; }
    if (graficoSpo2) { graficoSpo2.destroy(); graficoSpo2 = null; }
    if (graficoActividad) { graficoActividad.destroy(); graficoActividad = null; }
    dashboardData = null;
    actualizarEstadoVital('bpm', []);
    actualizarEstadoVital('spo2', []);
    alternarVacio('actividad-vacio', true, 'Sin registros en el período');
    if (capaGeo) capaGeo.clearLayers();
}

function setCargando(cargando) {
    document.querySelector('.content').classList.toggle('dash-loading', cargando);
}

function mostrarEstado(mensaje, error = false) {
    const estado = document.getElementById('estado-dashboard');
    estado.textContent = mensaje || '';
    estado.classList.toggle('error', error);
}

function leerJson(clave) {
    try {
        const valor = localStorage.getItem(clave);
        return valor ? JSON.parse(valor) : null;
    } catch (error) {
        return null;
    }
}

function fechaISO(fecha) {
    const year = fecha.getFullYear();
    const month = String(fecha.getMonth() + 1).padStart(2, '0');
    const day = String(fecha.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
}

function parseFecha(valor) {
    if (!valor) return null;
    const texto = String(valor);
    // La geolocalización entrega solo la fecha (YYYY-MM-DD); se interpreta
    // como fecha local para no desplazarla por la zona horaria.
    const normalizado = texto.length === 10 ? `${texto}T00:00:00` : texto;
    const fecha = new Date(normalizado);
    return Number.isNaN(fecha.getTime()) ? null : fecha;
}

function fechaCorta(valor) {
    const fecha = parseFecha(valor);
    if (!fecha) return '--';
    return fecha.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' });
}

function horaCorta(valor) {
    const fecha = parseFecha(valor);
    if (!fecha) return '--';
    return fecha.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit', second: '2-digit' });
}

function horaDeItem(item) {
    if (item.hora) return item.hora;
    return horaCorta(item.fecha);
}

function etiquetaFecha(valor) {
    const fecha = parseFecha(valor);
    if (!fecha) return '';
    return fecha.toLocaleDateString('es-CL', { day: '2-digit', month: '2-digit', year: 'numeric' })
        + ' ' + fecha.toLocaleTimeString('es-CL', { hour: '2-digit', minute: '2-digit' });
}

function etiquetaFechaHora(fecha, hora) {
    return `${fechaCorta(fecha)} ${hora || horaCorta(fecha)}`;
}

function escapar(valor) {
    return String(valor)
        .replaceAll('&', '&amp;')
        .replaceAll('<', '&lt;')
        .replaceAll('>', '&gt;')
        .replaceAll('"', '&quot;')
        .replaceAll("'", '&#039;');
}
