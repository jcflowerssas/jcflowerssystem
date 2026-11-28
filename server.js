const express = require('express');
const path = require('path');
const fs = require('fs');

const app = express();
const PORT = process.env.PORT || 3000;

// Middleware para procesar JSON y datos de formularios
// Límite alto: un respaldo completo puede pesar varios MB
app.use(express.json({ limit: '50mb' }));
app.use(express.urlencoded({ extended: true }));

// Directorio para almacenamiento persistente de datos (con soporte para volumen en Railway)
const DATA_DIR = process.env.RAILWAY_VOLUME_MOUNT_PATH || path.join(__dirname, 'data');
if (!fs.existsSync(DATA_DIR)) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
}

// Autenticación y permisos por sección (auth.js). IMPORTANTE: va ANTES de los archivos estáticos
// y de todas las rutas /api, para que proteja las páginas y la API.
const instalarAuth = require('./auth');
instalarAuth(app, { DATA_DIR, express });

// Servir archivos estáticos de la carpeta 'public'
app.use(express.static(path.join(__dirname, 'public')));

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

// ---------------------------------------------------------------------------
// Lectura y escritura segura de los archivos JSON
// ---------------------------------------------------------------------------
// Antes: si un archivo quedaba dañado (corte de luz, disco lleno), leerJSON devolvía [] y el
// siguiente guardado reemplazaba el archivo con ese [] + 1 registro: se perdía TODO lo demás,
// y si guardarJSON fallaba igual se respondía "éxito". Ahora:
//  - Se guarda en un archivo temporal y luego se renombra, así nunca queda un archivo a medias.
//  - Antes de reemplazar, la versión buena anterior se copia a <archivo>.bak.
//  - Si un archivo está dañado se recupera desde el .bak; si tampoco sirve, se lanza error
//    (la petición responde 500) en vez de devolver una lista vacía.
//  - Si no se puede guardar, se lanza error en vez de responder "éxito".

function esperar(ms) {
    Atomics.wait(new Int32Array(new SharedArrayBuffer(4)), 0, 0, ms);
}

function leerJSON(nombreArchivo) {
    if (!fs.existsSync(nombreArchivo)) return [];
    let contenido;
    try {
        contenido = fs.readFileSync(nombreArchivo, 'utf8');
        if (contenido.trim() === '') {
            // Archivo vacío: si hay copia buena se usa; si no, se trata como lista vacía
            if (!fs.existsSync(nombreArchivo + '.bak')) return [];
            throw new Error('archivo vacío');
        }
        return JSON.parse(contenido);
    } catch (error) {
        console.error(`⚠️ ${nombreArchivo} está dañado (${error.message}). Intentando recuperar desde la copia .bak`);
        const respaldo = nombreArchivo + '.bak';
        if (fs.existsSync(respaldo)) {
            try {
                const datos = JSON.parse(fs.readFileSync(respaldo, 'utf8'));
                fs.copyFileSync(nombreArchivo, nombreArchivo + '.danado-' + Date.now());   // se conserva lo dañado
                fs.copyFileSync(respaldo, nombreArchivo);
                console.error(`✅ ${nombreArchivo} recuperado desde ${respaldo}`);
                return datos;
            } catch (e) {
                console.error(`La copia ${respaldo} tampoco sirve:`, e.message);
            }
        }
        // No se devuelve [] a propósito: eso haría que el próximo guardado borrara todo
        throw new Error(`Archivo de datos dañado y sin copia válida: ${path.basename(nombreArchivo)}`);
    }
}

function guardarJSON(nombreArchivo, datos) {
    const tmp = nombreArchivo + '.tmp';
    try {
        fs.writeFileSync(tmp, JSON.stringify(datos, null, 2), 'utf8');

        // Guardar la versión anterior como .bak, pero solo si esa versión es válida
        if (fs.existsSync(nombreArchivo)) {
            try {
                JSON.parse(fs.readFileSync(nombreArchivo, 'utf8'));
                fs.copyFileSync(nombreArchivo, nombreArchivo + '.bak');
            } catch (e) { /* el archivo actual estaba dañado: no se pisa la copia buena */ }
        }

        // Renombrar es atómico. En Windows/OneDrive a veces falla un instante si el archivo está
        // en uso, por eso se reintenta; como último recurso se escribe directo.
        let ultimoError;
        for (let intento = 0; intento < 5; intento++) {
            try { fs.renameSync(tmp, nombreArchivo); return true; }
            catch (e) { ultimoError = e; esperar(40 * (intento + 1)); }
        }
        console.error(`No se pudo renombrar ${tmp} (${ultimoError.code}); se escribe directo.`);
        fs.writeFileSync(nombreArchivo, JSON.stringify(datos, null, 2), 'utf8');
        try { fs.unlinkSync(tmp); } catch (e) { /* no pasa nada */ }
        return true;
    } catch (error) {
        console.error(`Error guardando ${nombreArchivo}:`, error);
        throw new Error(`No se pudo guardar ${path.basename(nombreArchivo)}`);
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


// Descarga el respaldo completo desde el SERVIDOR (lo que hay en el disco, no lo que tenga un celular).
// Tiene el mismo formato que se restaura con POST /api/respaldo. Solo administrador (lo exige auth.js).
app.get('/api/respaldo/descargar', (req, res) => {
    const respaldo = {};
    for (const [clave, nombre] of Object.entries(RESPALDO_MAPA)) {
        if (fs.existsSync(ARCHIVOS[nombre])) respaldo[clave] = leerJSON(ARCHIVOS[nombre]);
    }
    res.setHeader('Content-Type', 'application/json; charset=utf-8');
    res.setHeader('Content-Disposition', `attachment; filename="respaldo-jc-flowers-${fechaHoyColombia()}.json"`);
    res.send(JSON.stringify(respaldo, null, 2));
});


// Cualquier otra ruta /api que no exista responde 404 (y no la página principal)
app.use('/api', (req, res) => {
    res.status(404).json({ error: 'Ruta no encontrada' });
});


// Ruta comodín para SPA (devuelve index.html para cualquier ruta no mapeada)
// Se redirige a "/" para que pase por la protección de sesión de auth.js
app.get('*', (req, res) => {
    res.redirect('/');
});

// Cualquier error al leer o guardar responde 500 en JSON (el frontend lo trata como "no se guardó")
app.use((err, req, res, next) => {
    console.error('Error en', req.method, req.originalUrl, '->', err.message);
    if (res.headersSent) return next(err);
    if (req.originalUrl.startsWith('/api')) return res.status(500).json({ error: err.message || 'Error del servidor' });
    res.status(500).send('Error del servidor');
});

// ==========================================
// 7. COPIA AUTOMÁTICA DIARIA
// ==========================================
// Una vez al día se copian todos los .json de DATA_DIR (incluye usuarios.json) a
// DATA_DIR/respaldos-auto/<fecha>/ y se conservan las últimas COPIAS_AUTO_MAX. Se revisa al arrancar y
// cada hora, así que la copia de cada día es el estado de los datos a la primera revisión de ese día.
const CARPETA_COPIAS_AUTO = path.join(DATA_DIR, 'respaldos-auto');
const COPIAS_AUTO_MAX = 14;

function copiaAutomatica() {
    try {
        const hoy = fechaHoyColombia();
        const destino = path.join(CARPETA_COPIAS_AUTO, hoy);
        if (fs.existsSync(destino)) return;                       // ya hay copia de hoy
        const archivos = fs.readdirSync(DATA_DIR).filter(f => f.endsWith('.json'));
        if (!archivos.length) return;                              // todavía no hay datos
        const temporal = destino + '.tmp';
        fs.rmSync(temporal, { recursive: true, force: true });     // sobra de un intento interrumpido
        fs.mkdirSync(temporal, { recursive: true });
        archivos.forEach(f => fs.copyFileSync(path.join(DATA_DIR, f), path.join(temporal, f)));
        fs.renameSync(temporal, destino);
        console.log(`Copia automática creada: respaldos-auto/${hoy} (${archivos.length} archivos)`);

        const carpetas = fs.readdirSync(CARPETA_COPIAS_AUTO).filter(d => /^\d{4}-\d{2}-\d{2}$/.test(d)).sort();
        carpetas.slice(0, Math.max(0, carpetas.length - COPIAS_AUTO_MAX))
            .forEach(d => fs.rmSync(path.join(CARPETA_COPIAS_AUTO, d), { recursive: true, force: true }));
    } catch (error) {
        console.error('No se pudo hacer la copia automática:', error.message);
    }
}

// Iniciar servidor
app.listen(PORT, () => {
    copiaAutomatica();
    setInterval(copiaAutomatica, 60 * 60 * 1000).unref();
    console.log(`Servidor corriendo exitosamente en el puerto ${PORT}`);
});