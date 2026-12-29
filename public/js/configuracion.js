// Fecha de HOY en hora local (YYYY-MM-DD). No usar toISOString(): da la fecha UTC.
window.fechaHoyLocal = function () {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};

// Valores por defecto (se usan solo si la base de datos está totalmente vacía)
const configuracionDefecto = {
    ubicaciones: ['Mesa 1', 'Mesa 2', 'Mesa 3', 'Cuarto Frío Principal', 'Zona A', 'Zona B'],
    bloques: ['Bloque 1', 'Bloque 2', 'Bloque 3', 'Bloque 4', 'Bloque 5', 'Bloque 6'],
    variedades: ['Freedom (Rojo)', 'Vendela', 'Mondial', 'Gotcha', 'Explorer', 'Topaz'],
    grados: ['Grado 50', 'Grado 40', 'Nacional'],
    cortadores: ['Juan Pérez', 'María Gómez', 'Carlos Rodríguez', 'Ana Martínez']
};

// Obtener listas guardadas combinando servidor, localStorage y compatibilidad total
function obtenerConfiguracion() {
    const configGuardada = localStorage.getItem('app_configuracion_listas') || localStorage.getItem('app_configuracion');
    if (configGuardada) {
        try {
            const parsed = JSON.parse(configGuardada);
            if (parsed && typeof parsed === 'object') {
                return parsed;
            }
        } catch (e) {
            console.error("Error al leer configuración:", e);
        }
    }
    
    return {
        ubicaciones: [],
        bloques: [],
        variedades: [],
        grados: [],
        cortadores: []
    };
}

// Función clave para guardar localmente en todas las claves y sincronizar con el servidor backend
async function guardarYSincronizarConfiguracion(config) {
    // 1. Guardar en localStorage bajo todas las claves que el sistema consulta
    localStorage.setItem('app_configuracion_listas', JSON.stringify(config));
    localStorage.setItem('app_configuracion', JSON.stringify(config));
    
    Object.keys(config).forEach(tipo => {
        localStorage.setItem('app_' + tipo, JSON.stringify(config[tipo]));
    });

    // 2. Enviar automáticamente al servidor para que persista y se refleje en todas las secciones
    try {
        await fetch('/api/configuracion', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify(config)
        });
        console.log("✅ Configuración sincronizada correctamente con el servidor.");
    } catch (e) {
        console.warn("⚠️ Servidor no disponible, configuración guardada localmente:", e);
    }
}

// Cargar y mostrar los elementos actuales en la sección de configuración
window.cargarListasConfiguradas = async function() {
    let config = obtenerConfiguracion();

    // Intentar refrescar directamente desde el servidor al abrir la página
    try {
        const res = await fetch('/api/configuracion');
        if (res.ok) {
            const data = await res.json();
            if (data && typeof data === 'object' && Object.keys(data).length > 0) {
                config = data;
                localStorage.setItem('app_configuracion_listas', JSON.stringify(config));
                localStorage.setItem('app_configuracion', JSON.stringify(config));
            }
        }
    } catch (e) {
        console.warn('Usando configuración local (servidor no disponible)');
    }

    // Los nombres los escribe una persona: se escapan para que comillas o < > & no rompan la pantalla
    const escCfg = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    const mapaListas = {
        ubicaciones: 'lista-ubicaciones',
        bloques: 'lista-bloques',
        variedades: 'lista-variedades',
        grados: 'lista-grados',
        cortadores: 'lista-cortadores'
    };

    Object.keys(mapaListas).forEach(tipo => {
        const contenedor = document.getElementById(mapaListas[tipo]);
        if (!contenedor) return;

        contenedor.innerHTML = '';
        const elementos = config[tipo] || [];

        if (elementos.length === 0) {
            contenedor.innerHTML = '<li class="py-2 text-xs text-gray-400 italic">No hay elementos registrados</li>';
            return;
        }

        elementos.forEach((item, index) => {
            const li = document.createElement('li');
            li.className = 'py-2 flex items-center justify-between hover:bg-slate-50 px-2 rounded-lg transition';
            li.innerHTML = `
                <span class="font-medium text-slate-700">${escCfg(item)}</span>
                <button type="button" onclick="eliminarItemConfig('${tipo}', ${index})" class="text-rose-500 hover:text-rose-700 text-xs font-bold p-1 rounded hover:bg-rose-50 transition" title="Eliminar">
                    🗑️ Borrar
                </button>
            `;
            contenedor.appendChild(li);
        });
    });

    // Actualizar los selectores de los modales en toda la app
    actualizarTodosLosSelects();
};

// Agregar un nuevo elemento sin recargar y sincronizando de inmediato
window.agregarItemConfig = async function(event, tipo) {
    if (event) {
        event.preventDefault(); // EVITA LA RECARGA DE LA PÁGINA
    }

    const input = document.getElementById(`nuevo-${tipo}`);
    if (!input) return;

    const valor = input.value.trim();
    if (!valor) return;

    const config = obtenerConfiguracion();
    if (!config[tipo]) config[tipo] = [];

    // Evitar duplicados
    if (!config[tipo].includes(valor)) {
        config[tipo].push(valor);
        input.value = '';
        
        // Guardar y sincronizar con servidor y navegador
        await guardarYSincronizarConfiguracion(config);
        window.cargarListasConfiguradas();
    } else {
        alert('Este elemento ya existe en la lista.');
    }
};

// Eliminar un elemento y sincronizar de inmediato
window.eliminarItemConfig = async function(tipo, index) {
    const config = obtenerConfiguracion();
    if (config[tipo] && config[tipo][index] !== undefined) {
        config[tipo].splice(index, 1);
        
        // Guardar y sincronizar con servidor y navegador
        await guardarYSincronizarConfiguracion(config);
        window.cargarListasConfiguradas();
    }
};

// Poblar automáticamente todos los dropdowns/selects de los formularios
window.actualizarTodosLosSelects = function() {
    const config = obtenerConfiguracion();

    const poblarSelect = (idSelect, lista, placeholder) => {
        const select = document.getElementById(idSelect);
        if (!select) return;
        const valorPrevio = select.value;
        select.innerHTML = `<option value="">-- ${placeholder} --</option>`;
        (lista || []).forEach(opt => {
            const option = document.createElement('option');
            option.value = opt;
            option.textContent = opt;
            select.appendChild(option);
        });
        if (valorPrevio) select.value = valorPrevio;
    };

    // Modal Entrada (IDs comunes)
    poblarSelect('input-ubicacion', config.ubicaciones, 'Seleccione Ubicación');
    poblarSelect('input-bloque', config.bloques, 'Seleccione Bloque');
    poblarSelect('input-variedad', config.variedades, 'Seleccione Variedad');
    poblarSelect('input-grado', config.grados, 'Seleccione Grado');

    // Modal Salida (IDs comunes y prefijos ss-)
    poblarSelect('salida-ubicacion', config.ubicaciones, 'Seleccione Ubicación');
    poblarSelect('salida-bloque', config.bloques, 'Seleccione Bloque');
    poblarSelect('salida-variedad', config.variedades, 'Seleccione Variedad');
    poblarSelect('salida-grado', config.grados, 'Seleccione Grado');
    
    poblarSelect('ss-ubicacion', config.ubicaciones, 'Seleccione Estiba');
    poblarSelect('ss-bloque', config.bloques, 'Seleccione Bloque');
    poblarSelect('ss-variedad', config.variedades, 'Seleccione Variedad');
    poblarSelect('ss-grado', config.grados, 'Seleccione Grado');

    // Modal Cortadores
    poblarSelect('sc-cortador', config.cortadores, 'Seleccione Cortador');
    poblarSelect('sc-bloque', config.bloques, 'Seleccione Bloque');
    poblarSelect('sc-variedad', config.variedades, 'Seleccione Variedad');
};

// Aliases globales para mantener compatibilidad con el resto del sistema
window.poblarSelectsEntrada = window.actualizarTodosLosSelects;
window.poblarSelectsSalidas = window.actualizarTodosLosSelects;
window.poblarSelectsCortador = window.actualizarTodosLosSelects;

// Ejecutar carga automática al abrir la página de configuración
document.addEventListener('DOMContentLoaded', () => {
    if (typeof window.cargarListasConfiguradas === 'function') {
        window.cargarListasConfiguradas();
    }
});

// Exportar un respaldo completo consultando al servidor y al almacenamiento local
window.exportarRespaldoSistema = async function() {
    const respaldo = {};

    try {
        const [resConfig, resEntradas, resSalidas, resCortes, resCortadores, resClientes, resRemisiones, resIncompletos, resJornadas, resRecogidas, resMetas, resEventos] = await Promise.all([
            fetch('/api/configuracion').catch(() => null),
            fetch('/api/entradas').catch(() => null),
            fetch('/api/salidas').catch(() => null),
            fetch('/api/cortes').catch(() => null),
            fetch('/api/cortadores').catch(() => null),
            fetch('/api/clientes').catch(() => null),
            fetch('/api/remisiones').catch(() => null),
            fetch('/api/incompletos').catch(() => null),
            fetch('/api/jornadas').catch(() => null),
            fetch('/api/recogidas').catch(() => null),
            fetch('/api/metas').catch(() => null),
            fetch('/api/eventos').catch(() => null)
        ]);

        if (resConfig && resConfig.ok) respaldo['app_configuracion_listas'] = await resConfig.json();
        if (resEntradas && resEntradas.ok) respaldo['app_entradas'] = await resEntradas.json();
        if (resSalidas && resSalidas.ok) respaldo['app_salidas'] = await resSalidas.json();
        if (resCortes && resCortes.ok) respaldo['app_cortes'] = await resCortes.json();
        if (resCortadores && resCortadores.ok) respaldo['app_cortadores'] = await resCortadores.json();
        if (resClientes && resClientes.ok) respaldo['app_clientes'] = await resClientes.json();
        if (resRemisiones && resRemisiones.ok) respaldo['app_remisiones'] = await resRemisiones.json();
        if (resIncompletos && resIncompletos.ok) respaldo['app_incompletos'] = await resIncompletos.json();
        if (resJornadas && resJornadas.ok) respaldo['app_jornadas'] = await resJornadas.json();
        if (resRecogidas && resRecogidas.ok) respaldo['app_recogidas'] = await resRecogidas.json();
        if (resMetas && resMetas.ok) respaldo['app_metas'] = await resMetas.json();
        if (resEventos && resEventos.ok) respaldo['app_eventos'] = await resEventos.json();
        const resPlano = await fetch('/api/plano').catch(() => null);
        if (resPlano && resPlano.ok) respaldo['app_plano'] = await resPlano.json();
    } catch (e) {
        console.warn('No se pudo conectar con el servidor para la exportación:', e);
    }

    for (let i = 0; i < localStorage.length; i++) {
        const key = localStorage.key(i);
        if (key && key.startsWith('app_') && !respaldo[key]) {
            try {
                respaldo[key] = JSON.parse(localStorage.getItem(key));
            } catch (e) {
                respaldo[key] = localStorage.getItem(key);
            }
        }
    }

    const dataStr = "data:text/json;charset=utf-8," + encodeURIComponent(JSON.stringify(respaldo, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute("href", dataStr);
    
    const fechaActual = fechaHoyLocal();
    downloadAnchor.setAttribute("download", `respaldo_sistema_san_sebastian_${fechaActual}.json`);
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
};

// Importar y restaurar el respaldo completo desde un archivo JSON subido por el usuario.
// Ahora todo se envía en UNA sola petición a /api/respaldo: el servidor valida, guarda una copia
// de lo actual y reemplaza los archivos. Si algo falla, no se cambia nada (ni en el servidor ni aquí).
window.importarRespaldoSistema = function(event) {
    const input = event.target;
    const file = input.files[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = async function(e) {
        let respaldo;
        try {
            respaldo = JSON.parse(e.target.result);
        } catch (err) {
            alert('Error al leer el archivo JSON. Asegúrate de que sea un respaldo válido del sistema.');
            input.value = '';
            return;
        }

        const claves = (respaldo && typeof respaldo === 'object' && !Array.isArray(respaldo))
            ? Object.keys(respaldo).filter(k => k.startsWith('app_'))
            : [];
        if (!claves.length) {
            alert('El archivo no parece un respaldo del sistema (no contiene datos).');
            input.value = '';
            return;
        }

        const detalle = claves
            .filter(k => Array.isArray(respaldo[k]))
            .map(k => `• ${k.replace('app_', '')}: ${respaldo[k].length}`)
            .join('\n');
        if (!confirm(`¿Restaurar este respaldo?\n\nSe REEMPLAZARÁN los datos actuales del sistema por los del archivo:\n${detalle}\n\nAntes se guarda una copia de lo actual en el servidor.`)) {
            input.value = '';
            return;
        }

        try {
            const res = await fetch('/api/respaldo', {
                method: 'POST',
                headers: { 'Content-Type': 'application/json' },
                body: JSON.stringify(respaldo)
            });
            const data = await res.json().catch(() => ({}));
            if (!res.ok) throw new Error(data.error || ('El servidor respondió ' + res.status));

            // Solo cuando el servidor ya aceptó el respaldo se actualiza la copia de este navegador
            claves.forEach(key => {
                const val = respaldo[key];
                localStorage.setItem(key, typeof val === 'string' ? val : JSON.stringify(val));
            });

            alert('Respaldo restaurado correctamente. La página se recargará.');
            location.reload();
        } catch (err) {
            console.error(err);
            alert('No se restauró nada: ' + err.message);
            input.value = '';
        }
    };
    reader.readAsText(file);
};
