const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware para procesar JSON y datos de formularios
// Límite alto: un respaldo completo puede pesar varios MB
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Servir archivos estáticos de la carpeta 'public'
app.use(express.static(path.join(__dirname, 'public')));

// Directorio para almacenamiento persistente de datos (con soporte para volumen en Railway)
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Rutas de archivos JSON de almacenamiento dentro del volumen persistente
const ARCHIVOS = {
    entradas: path.join(DATA_DIR, 'entradas.json'),
    salidas: path.join(DATA_DIR, 'salidas.json'),
    cortes: path.join(DATA_DIR, 'cortes.json'),
    cortadores: path.join(DATA_DIR, 'cortadores.json'),
    configuracion: path.join(DATA_DIR, 'configuracion.json')
};

// Fecha de HOY (YYYY-MM-DD) en hora de Colombia. El servidor corre en UTC, y con toISOString()
// después de las 7 pm el registro quedaba con la fecha de mañana.
function fechaHoyColombia() {
    return new Date().toLocaleDateString('en-CA', { timeZone: 'America/Bogota' });
}

// Funciones auxiliares para leer y escribir datos de forma segura
function leerJSON(nombreArchivo) {
    if (!fs.existsSync(nombreArchivo)) return [];
    try {
        const contenido = fs.readFileSync(nombreArchivo, 'utf8');
        return JSON.parse(contenido);
    } catch (error) {
        console.error(`Error leyendo ${nombreArchivo}:`, error);
        return [];
    }
}

function guardarJSON(nombreArchivo, datos) {
    try {
        fs.writeFileSync(nombreArchivo, JSON.stringify(datos, null, 2), 'utf8');
        return true;
    } catch (error) {
        console.error(`Error guardando ${nombreArchivo}:`, error);
        return false;
    }
}


// ==========================================
// 1. ENDPOINTS DE ENTRADAS (/api/entradas)
// ==========================================
app.get('/api/entradas', (req, res) => {
    const entradas = leerJSON(ARCHIVOS.entradas);
    res.json(entradas);
});

app.post('/api/entradas', (req, res) => {
    const entradas = leerJSON(ARCHIVOS.entradas);
    const nuevaEntrada = {
        ...req.body,
        id: req.body.id || Date.now().toString(),
        fecha: req.body.fecha || fechaHoyColombia(),
        ubicacion: req.body.ubicacion || '',
        bloque: req.body.bloque || '',
        variedad: req.body.variedad || '',
        grado: req.body.grado || '',
        tabacos: Number(req.body.tabacos) || 0,
        tallosPorTabaco: Number(req.body.tallosPorTabaco) || 40,
        totalTallos: Number(req.body.totalTallos) || (Number(req.body.tabacos || 0) * Number(req.body.tallosPorTabaco || 40))
    };

    entradas.unshift(nuevaEntrada);
    guardarJSON(ARCHIVOS.entradas, entradas);
    res.status(201).json({ success: true, data: nuevaEntrada });
});

app.delete('/api/entradas/:id', (req, res) => {
    let entradas = leerJSON(ARCHIVOS.entradas);
    entradas = entradas.filter(e => String(e.id) !== String(req.params.id));
    guardarJSON(ARCHIVOS.entradas, entradas);
    res.json({ success: true, message: 'Entrada eliminada' });
});


// ==========================================
// 2. ENDPOINTS DE SALIDAS (/api/salidas)
// ==========================================
app.get('/api/salidas', (req, res) => {
    const salidas = leerJSON(ARCHIVOS.salidas);
    res.json(salidas);
});

app.post('/api/salidas', (req, res) => {
    const salidas = leerJSON(ARCHIVOS.salidas);
    const nuevaSalida = {
        ...req.body,
        id: req.body.id || Date.now().toString(),
        fecha: req.body.fecha || fechaHoyColombia(),
        ubicacion: req.body.ubicacion || '',
        bloque: req.body.bloque || '',
        variedad: req.body.variedad || '',
        grado: req.body.grado || '',
        tabacos: Number(req.body.tabacos) || 0,
        tallosPorTabaco: Number(req.body.tallosPorTabaco) || 40,
        totalTallos: Number(req.body.totalTallos) || (Number(req.body.tabacos || 0) * Number(req.body.tallosPorTabaco || 40))
    };

    salidas.unshift(nuevaSalida);
    guardarJSON(ARCHIVOS.salidas, salidas);
    res.status(201).json({ success: true, data: nuevaSalida });
});

app.delete('/api/salidas/:id', (req, res) => {
    let salidas = leerJSON(ARCHIVOS.salidas);
    salidas = salidas.filter(s => String(s.id) !== String(req.params.id));
    guardarJSON(ARCHIVOS.salidas, salidas);
    res.json({ success: true, message: 'Salida eliminada' });
});


// ==========================================
// 3. ENDPOINTS DE CORTES (/api/cortes)
// ==========================================
app.get('/api/cortes', (req, res) => {
    const cortes = leerJSON(ARCHIVOS.cortes);
    res.json(cortes);
});

app.post('/api/cortes', (req, res) => {
    const cortes = leerJSON(ARCHIVOS.cortes);
    const nuevoCorte = { id: req.body.id || Date.now().toString(), ...req.body };
    cortes.unshift(nuevoCorte);
    guardarJSON(ARCHIVOS.cortes, cortes);
    res.status(201).json({ success: true, data: nuevoCorte });
});

app.delete('/api/cortes/:id', (req, res) => {
    let cortes = leerJSON(ARCHIVOS.cortes);
    cortes = cortes.filter(c => String(c.id) !== String(req.params.id));
    guardarJSON(ARCHIVOS.cortes, cortes);
    res.json({ success: true, message: 'Corte eliminado' });
});


// ==========================================
// 4. ENDPOINTS DE CORTADORES Y CONFIGURACIÓN
// ==========================================
app.get('/api/cortadores', (req, res) => {
    const cortadores = leerJSON(ARCHIVOS.cortadores);
    res.json(cortadores);
});

app.post('/api/cortadores', (req, res) => {
    guardarJSON(ARCHIVOS.cortadores, req.body);
    res.json({ success: true });
});

app.get('/api/configuracion', (req, res) => {
    const config = leerJSON(ARCHIVOS.configuracion);
    res.json(config);
});

app.post('/api/configuracion', (req, res) => {
    guardarJSON(ARCHIVOS.configuracion, req.body);
    res.json({ success: true });
});


// ==========================================
// 5. CLIENTES, REMISIONES, INCOMPLETOS Y RECOGIDA DE TABACOS
// ==========================================
['clientes', 'remisiones', 'incompletos', 'jornadas', 'recogidas', 'metas', 'eventos'].forEach(nombre => {
    ARCHIVOS[nombre] = path.join(DATA_DIR, `${nombre}.json`);

    app.get(`/api/${nombre}`, (req, res) => {
        res.json(leerJSON(ARCHIVOS[nombre]));
    });

    // Si ya existe un registro con ese id, lo reemplaza (así editar no duplica)
    app.post(`/api/${nombre}`, (req, res) => {
        const lista = leerJSON(ARCHIVOS[nombre]);
        const registro = { ...req.body, id: req.body.id || Date.now().toString() };
        const resto = lista.filter(r => String(r.id) !== String(registro.id));
        resto.unshift(registro);
        guardarJSON(ARCHIVOS[nombre], resto);
        res.status(201).json({ success: true, data: registro });
    });

    app.delete(`/api/${nombre}/:id`, (req, res) => {
        const lista = leerJSON(ARCHIVOS[nombre]).filter(r => String(r.id) !== String(req.params.id));
        guardarJSON(ARCHIVOS[nombre], lista);
        res.json({ success: true });
    });
});

// ==========================================
// 6. RESTAURAR RESPALDO COMPLETO (/api/respaldo)
// ==========================================
// Recibe el JSON que descarga Configuración y reemplaza cada archivo de una sola vez.
// Antes guarda una copia de lo actual en DATA_DIR/respaldos/<fecha>/ para poder volver atrás.
const RESPALDO_MAPA = {
    app_entradas: 'entradas',
    app_salidas: 'salidas',
    app_cortes: 'cortes',
    app_cortadores: 'cortadores',
    app_configuracion_listas: 'configuracion',
    app_clientes: 'clientes',
    app_remisiones: 'remisiones',
    app_incompletos: 'incompletos',
    app_jornadas: 'jornadas',
    app_recogidas: 'recogidas',
    app_metas: 'metas',
    app_eventos: 'eventos'
};
// Estos recursos son listas de registros; configuracion y cortadores se guardan tal cual vienen
const RESPALDO_LISTAS = ['entradas', 'salidas', 'cortes', 'clientes', 'remisiones', 'incompletos', 'jornadas', 'recogidas', 'metas', 'eventos'];

app.post('/api/respaldo', (req, res) => {
    const respaldo = req.body;
    if (!respaldo || typeof respaldo !== 'object' || Array.isArray(respaldo)) {
        return res.status(400).json({ error: 'El respaldo no tiene un formato válido.' });
    }

    // 1. Validar todo ANTES de tocar nada
    const aplicar = [];
    for (const [clave, nombre] of Object.entries(RESPALDO_MAPA)) {
        if (!(clave in respaldo)) continue;
        const valor = respaldo[clave];
        if (RESPALDO_LISTAS.includes(nombre) && !Array.isArray(valor)) {
            return res.status(400).json({ error: `"${clave}" debe ser una lista.` });
        }
        if (valor === null || typeof valor !== 'object') {
            return res.status(400).json({ error: `"${clave}" no tiene un formato válido.` });
        }
        aplicar.push({ nombre, valor });
    }
    if (!aplicar.length) {
        return res.status(400).json({ error: 'El archivo no contiene datos del sistema.' });
    }

    // 2. Copia de seguridad de lo que hay ahora
    const carpeta = path.join(DATA_DIR, 'respaldos', new Date().toISOString().replace(/[:.]/g, '-'));
    try {
        fs.mkdirSync(carpeta, { recursive: true });
        aplicar.forEach(({ nombre }) => {
            if (fs.existsSync(ARCHIVOS[nombre])) fs.copyFileSync(ARCHIVOS[nombre], path.join(carpeta, `${nombre}.json`));
        });
    } catch (error) {
        console.error('No se pudo crear la copia previa al restaurar:', error);
        return res.status(500).json({ error: 'No se pudo guardar la copia de seguridad; no se restauró nada.' });
    }

    // 3. Escribir cada archivo completo (archivo temporal + renombrar, para no dejar uno a medias)
    try {
        aplicar.forEach(({ nombre, valor }) => {
            const tmp = ARCHIVOS[nombre] + '.tmp';
            fs.writeFileSync(tmp, JSON.stringify(valor, null, 2), 'utf8');
            fs.renameSync(tmp, ARCHIVOS[nombre]);
        });
    } catch (error) {
        console.error('Error restaurando el respaldo, se vuelve a lo anterior:', error);
        aplicar.forEach(({ nombre }) => {
            const copia = path.join(carpeta, `${nombre}.json`);
            try { if (fs.existsSync(copia)) fs.copyFileSync(copia, ARCHIVOS[nombre]); } catch (e) { /* mejor esfuerzo */ }
        });
        return res.status(500).json({ error: 'Falló la restauración; se dejaron los datos como estaban.' });
    }

    const resumen = {};
    aplicar.forEach(({ nombre, valor }) => { resumen[nombre] = Array.isArray(valor) ? valor.length : 1; });
    res.json({ success: true, copiaPrevia: path.basename(carpeta), restaurado: resumen });
});


// Cualquier otra ruta /api que no exista responde 404 (y no la página principal)
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});


// Ruta comodín para SPA (devuelve index.html para cualquier ruta no mapeada)
app.get('*', (req, res) => {
    res.sendFile(path.join(__dirname, 'public', 'index.html'));
});

// Iniciar servidor
app.listen(PORT, () => {
    console.log(`Servidor corriendo exitosamente en el puerto ${PORT}`);
});