document.addEventListener('DOMContentLoaded', async () => {
    // Primero se leen los datos del servidor y después se dibuja, para que tabla y resumen usen lo mismo
    await Promise.all([cargarEntradas(), cargarSalidas()]);
    cargarInventario();
});

function normalizarTexto(txt) {
    if (!txt) return '';
    return String(txt).toLowerCase().replace(/\(.*\)/g, '').trim();
}

// CARGAR Y RENDERIZAR ENTRADAS
async function cargarEntradas() {
    let entradas = [];
    try {
        const res = await fetch('/api/entradas');
        if (res.ok) {
            entradas = await res.json();
        } else {
            entradas = JSON.parse(localStorage.getItem('app_entradas') || '[]');
        }
    } catch (err) {
        entradas = JSON.parse(localStorage.getItem('app_entradas') || '[]');
    }
    window.entradasGlobal = entradas;
    renderizarEntradas();
}

function renderizarEntradas() {
    const tbody = document.getElementById('tabla-entradas-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const lista = window.entradasGlobal || [];
    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-gray-400 italic">No hay registros de entradas.</td></tr>`;
        return;
    }

    lista.forEach(item => {
        const totalTallos = Number(item.totalTallos) || (Number(item.tabacos || 0) * Number(item.tallosPorTabaco || 40)) || 0;
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-slate-50 border-b text-slate-700 text-sm';
        tr.innerHTML = `
            <td class="p-3 text-xs font-semibold">${item.fecha || ''}</td>
            <td class="p-3 font-medium">${item.ubicacion || ''}</td>
            <td class="p-3">${item.bloque || ''}</td>
            <td class="p-3 font-bold text-slate-800">${item.variedad || ''}</td>
            <td class="p-3">${item.grado || ''}</td>
            <td class="p-3">${item.tabacos || 0} tabacos</td>
            <td class="p-3 font-extrabold text-emerald-900">${totalTallos.toLocaleString()} tallos</td>
            <td class="p-3 text-center">
                <button onclick="eliminarEntrada('${item.id}')" class="px-2 py-1 bg-rose-100 text-rose-700 hover:bg-rose-200 rounded text-xs font-bold">Eliminar</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// GUARDAR ENTRADA FLEXIBLE
window.guardarEntrada = async function(event) {
    if (event) event.preventDefault();

    const form = document.getElementById('form-entrada');
    
    const fecha = document.getElementById('se-fecha')?.value || form?.querySelector('[type="date"]')?.value || fechaHoyLocal();
    const ubicacion = document.getElementById('se-ubicacion')?.value || form?.querySelectorAll('select')[0]?.value || '';
    const bloque = document.getElementById('se-bloque')?.value || form?.querySelectorAll('select')[1]?.value || '';
    const variedad = document.getElementById('se-variedad')?.value || form?.querySelectorAll('select')[2]?.value || '';
    const grado = document.getElementById('se-grado')?.value || form?.querySelectorAll('select')[3]?.value || '';
    const tabacos = parseInt(document.getElementById('se-tabacos')?.value || form?.querySelector('input[type="number"]')?.value) || 0;
    const selectTallos = document.getElementById('se-tallos-tabaco')?.value || form?.querySelectorAll('select')[4]?.value || '40';
    const tallosPorTabaco = parseInt(selectTallos) || 40;
    const totalTallos = tabacos * tallosPorTabaco;

    if (!ubicacion || !variedad) {
        alert('Por favor selecciona la Ubicación y la Variedad.');
        return;
    }

    const nuevaEntrada = {
        id: Date.now().toString(),
        fecha,
        ubicacion,
        bloque,
        variedad,
        tipo: variedad.toLowerCase().includes('freedom') ? 'Rojo' : 'Color',
        grado,
        tabacos,
        tallosPorTabaco,
        totalTallos
    };

    try {
        await fetch('/api/entradas', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(nuevaEntrada)
        });
    } catch (err) {
        console.warn('Backend /api/entradas no disponible, guardando en localStorage:', err);
    }

    const entradasGuardadas = JSON.parse(localStorage.getItem('app_entradas') || '[]');
    entradasGuardadas.unshift(nuevaEntrada);
    localStorage.setItem('app_entradas', JSON.stringify(entradasGuardadas));

    window.entradasGlobal = entradasGuardadas;

    if (form) form.reset();
    if (typeof cerrarModal === 'function') cerrarModal('modal-entrada');

    renderizarEntradas();
    cargarInventario();
};

window.eliminarEntrada = async function(id) {
    if (!confirm('¿Deseas eliminar este registro de entrada?')) return;
    try {
        await fetch(`/api/entradas/${id}`, { method: 'DELETE' });
    } catch (err) {
        console.warn('Error al eliminar del servidor:', err);
    }
    const entradasGuardadas = JSON.parse(localStorage.getItem('app_entradas') || '[]').filter(e => String(e.id) !== String(id));
    localStorage.setItem('app_entradas', JSON.stringify(entradasGuardadas));
    await cargarEntradas();   // vuelve a leer del servidor (si falla, usa la copia local ya filtrada)
    cargarInventario();
};

// CARGAR Y RENDERIZAR SALIDAS
async function cargarSalidas() {
    let salidas = [];
    try {
        const res = await fetch('/api/salidas');
        if (res.ok) {
            salidas = await res.json();
        } else {
            salidas = JSON.parse(localStorage.getItem('app_salidas') || '[]');
        }
    } catch (err) {
        salidas = JSON.parse(localStorage.getItem('app_salidas') || '[]');
    }
    window.salidasGlobal = salidas;
    renderizarSalidas();
}

function renderizarSalidas() {
    const tbody = document.getElementById('tabla-salidas-body');
    if (!tbody) return;
    tbody.innerHTML = '';

    const lista = window.salidasGlobal || [];
    if (lista.length === 0) {
        tbody.innerHTML = `<tr><td colspan="8" class="p-4 text-center text-gray-400 italic">No hay registros de salidas.</td></tr>`;
        return;
    }

    lista.forEach(item => {
        const totalTallos = Number(item.totalTallos) || (Number(item.tabacos || 0) * Number(item.tallosPorTabaco || 40)) || 0;
        const tr = document.createElement('tr');
        tr.className = 'hover:bg-slate-50 border-b text-slate-700 text-sm';
        tr.innerHTML = `
            <td class="p-3 text-xs font-semibold">${item.fecha || ''}</td>
            <td class="p-3 font-medium">${item.ubicacion || ''}</td>
            <td class="p-3">${item.bloque || ''}</td>
            <td class="p-3 font-bold text-slate-800">${item.variedad || ''}</td>
            <td class="p-3">${item.grado || ''}</td>
            <td class="p-3">${item.tabacos || 0} tabacos</td>
            <td class="p-3 font-extrabold text-rose-700">${totalTallos.toLocaleString()} tallos</td>
            <td class="p-3 text-center">
                <button onclick="eliminarSalida('${item.id}')" class="px-2 py-1 bg-rose-100 text-rose-700 hover:bg-rose-200 rounded text-xs font-bold">Eliminar</button>
            </td>
        `;
        tbody.appendChild(tr);
    });
}

// Tabla de registros: más recientes primero, con filtros y límite de filas
const LIMITE_TABLA = 50;
window.mostrarTodoInventario = false;

const sinAcentos = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '');

function listaTabla(entradas) {
    const q = sinAcentos(document.getElementById('input-buscar')?.value).trim();
    const clase = document.getElementById('filtro-clasificacion')?.value || 'todos';
    const grado = (document.getElementById('filtro-grado')?.value || 'todos').toLowerCase();

    const filtradas = entradas.filter(item => {
        const esRojo = (item.variedad || '').toLowerCase().includes('freedom') || (item.tipo || '').toLowerCase() === 'rojo';
        if (clase === 'freedom' && !esRojo) return false;
        if (clase === 'colores' && esRojo) return false;
        if (grado !== 'todos' && String(item.grado || '').trim().toLowerCase() !== grado) return false;
        if (!q) return true;
        return sinAcentos([item.fecha, item.ubicacion, item.bloque, item.variedad, item.grado].join(' ')).includes(q);
    }).sort((a, b) => String(b.fecha || '').localeCompare(String(a.fecha || '')) || (Number(b.id) || 0) - (Number(a.id) || 0));

    window._totalFiltradas = filtradas.length;
    return window.mostrarTodoInventario ? filtradas : filtradas.slice(0, LIMITE_TABLA);
}

window.cargarInventario = async function(opciones) {
    const tbody = document.getElementById('tabla-inventario-body');

    const entradas = window.entradasGlobal || JSON.parse(localStorage.getItem('app_entradas') || '[]');

    // 1. Actualizar la tabla de resumen superior con la columna de Devoluciones separada
    if (!(opciones && opciones.soloTabla)) await actualizarTablaResumen();

    // 2. Renderizar la tabla de registros individuales con botón Eliminar
    if (tbody) {
        tbody.innerHTML = '';

        if (entradas.length === 0) {
            tbody.innerHTML = `<tr><td colspan="10" class="p-4 text-center text-gray-400 italic">No hay registros de entradas en el inventario.</td></tr>`;
            return;
        }

        const mostradas = listaTabla(entradas);
        mostradas.forEach(item => {
            const tallosTotales = Number(item.totalTallos) || (Number(item.tabacos || 0) * Number(item.tallosPorTabaco || 40)) || 0;
            const esRojo = (item.variedad || '').toLowerCase().includes('freedom') || (item.tipo && item.tipo.toLowerCase() === 'rojo');

            const badgeTipo = esRojo 
                ? '<span class="px-2 py-0.5 text-xs font-bold bg-rose-100 text-rose-700 rounded-full">Rojo</span>'
                : '<span class="px-2 py-0.5 text-xs font-bold bg-amber-100 text-amber-700 rounded-full">Color</span>';

            const tr = document.createElement('tr');
            tr.className = 'border-b hover:bg-slate-50 text-sm text-slate-700';
            tr.innerHTML = `
                <td class="p-3 text-xs font-semibold text-slate-500">${item.fecha || '-'}</td>
                <td class="p-3 font-medium">${item.ubicacion || '-'}</td>
                <td class="p-3">${item.bloque || '-'}</td>
                <td class="p-3 font-bold text-slate-800">${item.variedad || '-'}</td>
                <td class="p-3">${badgeTipo}</td>
                <td class="p-3">${item.grado || '-'}</td>
                <td class="p-3 font-semibold">${item.tabacos || 0} tabacos</td>
                <td class="p-3 text-xs text-gray-500">${item.tallosPorTabaco || 40} c/u</td>
                <td class="p-3 font-extrabold text-emerald-900">${tallosTotales.toLocaleString()} tallos</td>
                <td class="p-3 text-center">
                    <button onclick="eliminarEntrada('${item.id}')" class="px-3 py-1 bg-rose-100 hover:bg-rose-200 text-rose-700 font-bold rounded-lg text-xs transition shadow-sm">
                        🗑️ Eliminar
                    </button>
                </td>
            `;
            tbody.appendChild(tr);
        });

        const total = window._totalFiltradas || 0;
        const fila = document.createElement('tr');
        if (total === 0) {
            fila.innerHTML = '<td colspan="10" class="p-4 text-center text-gray-400 italic">No hay registros con esos filtros.</td>';
            tbody.appendChild(fila);
        } else if (total > mostradas.length) {
            fila.innerHTML = `<td colspan="10" class="p-3 text-center"><button type="button" onclick="window.mostrarTodoInventario = true; cargarInventario({ soloTabla: true })" class="px-4 py-2 bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold rounded-lg text-xs">Mostrar todas (${total})</button></td>`;
            tbody.appendChild(fila);
        }
    }
};

// Búsqueda y filtros de la tabla: solo vuelven a dibujar la tabla (el resumen no cambia)
document.addEventListener('DOMContentLoaded', () => {
    const refrescar = () => { window.mostrarTodoInventario = false; cargarInventario({ soloTabla: true }); };
    document.getElementById('input-buscar')?.addEventListener('input', refrescar);
    document.getElementById('filtro-clasificacion')?.addEventListener('change', refrescar);
    document.getElementById('filtro-grado')?.addEventListener('change', refrescar);
});

// Resumen y consolidado: salen de STOCK.calcular (js/stock.js), el mismo cálculo de Estibas
const sinDuplicadosPorId = lista => Array.from(new Map((Array.isArray(lista) ? lista : []).map(i => [i.id, i])).values());

window.actualizarTablaResumen = async function() {
    if (typeof STOCK === 'undefined') {
        console.error('Falta cargar js/stock.js antes de inventario.js');
        return;
    }
    const entradas = sinDuplicadosPorId(window.entradasGlobal);
    const salidas = sinDuplicadosPorId(window.salidasGlobal);
    const stock = STOCK.calcular(entradas, salidas);

    const vacia = () => ({
        g50_tallos: 0, g50_tabacos: 0, g40_tallos: 0, g40_tabacos: 0,
        nac_tallos: 0, nac_tabacos: 0, dev_tallos: 0, dev_tabacos: 0,
        totalTallos: 0, totalTabacos: 0
    });
    const resumen = { rojo: vacia(), color: vacia() };

    for (const [estiba, lineas] of Object.entries(stock)) {
        for (const l of Object.values(lineas || {})) {
            const tallos = Number(l.tallos) || 0, tabacos = Number(l.tabacos) || 0;
            if (tallos <= 0) continue;
            const cat = sinAcentos(l.variedad).includes('freedom') ? resumen.rojo : resumen.color;
            const grado = sinAcentos(l.grado);
            let k;
            if (sinAcentos(estiba).includes('devoluci') || grado.includes('devoluci')) k = 'dev';
            else if (grado.includes('50')) k = 'g50';
            else if (grado.includes('40')) k = 'g40';
            else k = 'nac';
            cat[k + '_tallos'] += tallos;
            cat[k + '_tabacos'] += tabacos;
            cat.totalTallos += tallos;       // el total es la suma de los grados: nunca se contradicen
            cat.totalTabacos += tabacos;
        }
    }

    window.resumenInventario = resumen;
    if (typeof renderResumenInteractivo === 'function') renderResumenInteractivo(resumen);
    if (typeof renderConsolidado === 'function') renderConsolidado(stock);
};
