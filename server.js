const express = require('express');
const path = require('path');
const fs = require('fs');
// Cálculo de stock compartido con el navegador (public/js/stock.js)
const STOCK = require('./public/js/stock.js');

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
// Datos y código se revalidan siempre: todos los usuarios ven al instante lo que cambian los demás
app.use('/api', (req, res, next) => { res.set('Cache-Control', 'no-store'); next(); });
app.use(express.static(path.join(__dirname, 'public'), { setHeaders: res => res.setHeader('Cache-Control', 'no-cache') }));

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


// Normaliza una entrada o salida (mismos campos y valores por defecto de siempre)
function normalizarMovimiento(b, id) {
    return {
        ...b,
        id,
        fecha: b.fecha || fechaHoyColombia(),
        ubicacion: b.ubicacion || '',
        bloque: b.bloque || '',
        variedad: b.variedad || '',
        grado: b.grado || '',
        tabacos: Number(b.tabacos) || 0,
        tallosPorTabaco: Number(b.tallosPorTabaco) || 40,
        totalTallos: Number(b.totalTallos) || (Number(b.tabacos || 0) * Number(b.tallosPorTabaco || 40))
    };
}

const MAX_TABACOS = 60;

// ---- Plano del cuarto frío: 21 estibas originales + columnas de 3 estibas agregadas a la izquierda ----
// plano.json = { columnas, nombres:{ [numero]: nombre } }. El nombre de cada estiba ES la "ubicación" de sus movimientos.
ARCHIVOS.plano = path.join(DATA_DIR, 'plano.json');
const normT = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
function leerPlano() {
    const p = leerJSON(ARCHIVOS.plano);
    const ok = p && !Array.isArray(p);
    return { columnas: Math.min(12, Math.max(7, Number(ok && p.columnas) || 7)), nombres: (ok && p.nombres) || {} };
}
const totalEstibas = plano => 21 + 3 * (plano.columnas - 7);
const nombreSlot = (id, nombres) => nombres[id] || `Estiba ${id}`;
function slotDe(u, plano) {
    const total = totalEstibas(plano), s = normT(u);
    for (let id = 1; id <= total; id++) if (normT(nombreSlot(id, plano.nombres)) === s) return id;
    const m = String(u || '').match(/^\s*(?:estiba\s*|e-?)?#?\s*0*(\d+)(?!\d)/i), n = m ? +m[1] : 0;
    return n >= 1 && n <= total && !plano.nombres[n] ? n : 0;   // alias antiguos ("Estiba 2 Freedom...") solo si la estiba conserva su nombre original
}
const numeroEstiba = u => slotDe(u, leerPlano());
const nombreEstiba = n => nombreSlot(n, leerPlano().nombres);

app.get('/api/plano', (req, res) => res.json(leerPlano()));

app.post('/api/plano/columna', (req, res) => {
    const plano = leerPlano();
    if (plano.columnas >= 12) return res.status(409).json({ error: 'El cuarto ya tiene el máximo de 12 columnas.' });
    const total = totalEstibas(plano);
    const config = leerJSON(ARCHIVOS.configuracion);
    guardarJSON(ARCHIVOS.plano, { ...plano, columnas: plano.columnas + 1 });
    if (config && Array.isArray(config.ubicaciones)) {   // que las estibas nuevas aparezcan en las listas de las demás pantallas
        guardarJSON(ARCHIVOS.configuracion, { ...config, ubicaciones: [...new Set([...config.ubicaciones, ...[1, 2, 3].map(i => `Estiba ${total + i}`)])] });
    }
    res.status(201).json({ success: true });
});

app.delete('/api/plano/columna', (req, res) => {
    const plano = leerPlano();
    if (plano.columnas <= 7) return res.status(409).json({ error: 'No se pueden quitar las 21 estibas originales.' });
    const total = totalEstibas(plano);
    const ocupada = Object.entries(STOCK.calcular(leerJSON(ARCHIVOS.entradas), leerJSON(ARCHIVOS.salidas)))
        .some(([u, lineas]) => slotDe(u, plano) > total - 3 && Object.values(lineas).some(l => l.tabacos > 0));
    if (ocupada) return res.status(409).json({ error: 'Hay producto en esa columna. Sácalo antes de quitarla.' });
    const nombres = { ...plano.nombres };
    const quitar = [total - 2, total - 1, total].map(id => { const n = nombreSlot(id, nombres); delete nombres[id]; return n; });
    guardarJSON(ARCHIVOS.plano, { columnas: plano.columnas - 1, nombres });
    const config = leerJSON(ARCHIVOS.configuracion);
    if (config && Array.isArray(config.ubicaciones)) guardarJSON(ARCHIVOS.configuracion, { ...config, ubicaciones: config.ubicaciones.filter(u => !quitar.includes(u)) });
    res.json({ success: true });
});

// Cambiar el nombre de una estiba: se reescribe en inventario, salidas, remisiones, incompletos y listas.
app.post('/api/plano/renombrar', (req, res) => {
    const plano = leerPlano(), total = totalEstibas(plano);
    const id = Number(req.body && req.body.id);
    const nuevo = String((req.body && req.body.nombre) || '').replace(/\s+/g, ' ').trim();
    if (!Number.isInteger(id) || id < 1 || id > total) return res.status(400).json({ error: 'Estiba no válida.' });
    if (!nuevo || nuevo.length > 24) return res.status(400).json({ error: 'El nombre debe tener entre 1 y 24 caracteres.' });
    if (nuevo === nombreSlot(id, plano.nombres)) return res.json({ success: true });
    for (let o = 1; o <= total; o++) {
        if (o !== id && normT(nombreSlot(o, plano.nombres)) === normT(nuevo)) return res.status(409).json({ error: 'Ya hay otra estiba con ese nombre.' });
    }
    const entradas = leerJSON(ARCHIVOS.entradas), salidas = leerJSON(ARCHIVOS.salidas);
    const remisiones = leerJSON(ARCHIVOS.remisiones), incompletos = leerJSON(ARCHIVOS.incompletos);
    const config = leerJSON(ARCHIVOS.configuracion);
    const pertenece = u => slotDe(u, plano) === id;
    const usadas = [...entradas, ...salidas, ...incompletos].map(r => r.ubicacion).filter(u => u && !pertenece(u));
    if (usadas.some(u => normT(u) === normT(nuevo))) return res.status(409).json({ error: 'Ese nombre ya lo usa otra ubicación del inventario.' });
    const cambiar = lista => lista.map(r => r && pertenece(r.ubicacion) ? { ...r, ubicacion: nuevo } : r);
    const cambios = [
        [ARCHIVOS.entradas, entradas, cambiar(entradas)],
        [ARCHIVOS.salidas, salidas, cambiar(salidas)],
        [ARCHIVOS.incompletos, incompletos, cambiar(incompletos)],
        [ARCHIVOS.remisiones, remisiones, remisiones.map(r => Array.isArray(r.lineas) ? { ...r, lineas: cambiar(r.lineas) } : r)]
    ];
    if (config && Array.isArray(config.ubicaciones)) {
        cambios.push([ARCHIVOS.configuracion, config, { ...config, ubicaciones: [...new Set([...config.ubicaciones.map(u => pertenece(u) ? nuevo : u), nuevo])] }]);
    }
    const hechos = [];
    try {
        for (const [archivo, antes, despues] of cambios) { guardarJSON(archivo, despues); hechos.push([archivo, antes]); }
        guardarJSON(ARCHIVOS.plano, { ...plano, nombres: { ...plano.nombres, [id]: nuevo } });
    } catch (error) {
        hechos.forEach(([archivo, antes]) => { try { guardarJSON(archivo, antes); } catch (e) { console.error('No se pudo revertir', archivo, e.message); } });
        throw error;
    }
    res.json({ success: true, nombre: nuevo });
});

const tabacosEnEstiba = (entradas, salidas, n) => Object.entries(STOCK.calcular(entradas, salidas))
    .filter(([u]) => numeroEstiba(u) === n)
    .flatMap(([, lineas]) => Object.values(lineas))
    .reduce((t, l) => t + l.tabacos, 0);

// ==========================================
// 1. ENDPOINTS DE ENTRADAS (/api/entradas)
// ==========================================
app.get('/api/entradas', (req, res) => {
    const entradas = leerJSON(ARCHIVOS.entradas);
    res.json(entradas);
});

// Si el id ya existe se reemplaza (así reenviar una entrada no la duplica ni suma el inventario dos veces)
app.post('/api/entradas', (req, res) => {
    const { ajuste, ...b } = req.body || {};
    const nuevaEntrada = normalizarMovimiento(b, b.id ? String(b.id) : Date.now().toString());
    const entradas = leerJSON(ARCHIVOS.entradas).filter(e => String(e.id) !== nuevaEntrada.id);
    const salidasAntes = leerJSON(ARCHIVOS.salidas);
    const salidas = [...salidasAntes];

    // Editar contenido: se da de baja la línea anterior (queda marcada como "Ajuste") y entra la corregida
    if (ajuste) {
        const problema = STOCK.validar(STOCK.calcular(entradas, salidas), [ajuste]);
        if (problema) return res.status(409).json({ error: problema.mensaje });
        salidas.unshift(normalizarMovimiento({ ...ajuste, motivo: 'Ajuste' }, nuevaEntrada.id + '-aj'));
    }

    // Límite de tabacos por estiba
    const n = numeroEstiba(nuevaEntrada.ubicacion);
    if (n) {
        const actual = Object.entries(STOCK.calcular(entradas, salidas))
            .filter(([u]) => numeroEstiba(u) === n)
            .flatMap(([, lineas]) => Object.values(lineas))
            .reduce((t, l) => t + l.tabacos, 0);
        if (actual + nuevaEntrada.tabacos > MAX_TABACOS) {
            return res.status(409).json({ error: `La estiba "${nombreEstiba(n)}" admite máximo ${MAX_TABACOS} tabacos. Caben ${Math.max(0, MAX_TABACOS - actual)} más.` });
        }
    }

    entradas.unshift(nuevaEntrada);
    if (ajuste) guardarJSON(ARCHIVOS.salidas, salidas);
    try {
        guardarJSON(ARCHIVOS.entradas, entradas);
    } catch (error) {
        if (ajuste) guardarJSON(ARCHIVOS.salidas, salidasAntes);
        throw error;
    }
    res.status(201).json({ success: true, data: nuevaEntrada });
});

// Anular un ingreso: no se permite si de ese producto ya salió (el inventario quedaría en negativo).
// Si era un ajuste, también se anula su salida ligada y la línea vuelve a como estaba.
app.delete('/api/entradas/:id', (req, res) => {
    const id = String(req.params.id);
    const entradas = leerJSON(ARCHIVOS.entradas);
    const salidas = leerJSON(ARCHIVOS.salidas);
    const quitar = entradas.find(e => String(e.id) === id);
    const devuelve = salidas.find(s => String(s.id) === id + '-aj');
    const restantes = entradas.filter(e => String(e.id) !== id);
    const salidasNuevas = salidas.filter(s => String(s.id) !== id + '-aj');
    if (quitar) {
        const linea = (STOCK.calcular(entradas, salidas)[quitar.ubicacion || 'Sin ubicación'] || {})[STOCK.claveLinea(quitar.variedad, quitar.grado)];
        const esperado = (linea ? linea.tabacos : 0) - quitar.tabacos + (devuelve ? Number(devuelve.tabacos) || 0 : 0);
        if (esperado < 0) return res.status(409).json({ error: 'De este ingreso ya salió producto. Anula primero esas salidas.' });
        const n = numeroEstiba(quitar.ubicacion);
        if (devuelve && n && tabacosEnEstiba(restantes, salidasNuevas, n) > MAX_TABACOS) {
            return res.status(409).json({ error: `Restaurar lo anterior pasaría de ${MAX_TABACOS} tabacos en la estiba "${nombreEstiba(n)}".` });
        }
    }
    if (devuelve) guardarJSON(ARCHIVOS.salidas, salidasNuevas);
    guardarJSON(ARCHIVOS.entradas, restantes);
    res.json({ success: true, message: 'Entrada eliminada' });
});


// ==========================================
// 2. ENDPOINTS DE SALIDAS (/api/salidas)
// ==========================================
app.get('/api/salidas', (req, res) => {
    const salidas = leerJSON(ARCHIVOS.salidas);
    res.json(salidas);
});

// Acepta UNA salida o una LISTA de salidas (se guardan todas o ninguna).
// El servidor revisa que haya stock en la estiba + variedad + grado exactos; si no alcanza responde 409.
// Si el id ya existe se reemplaza (no se descuenta dos veces).
app.post('/api/salidas', (req, res) => {
    const cuerpo = Array.isArray(req.body) ? req.body : [req.body || {}];
    if (!cuerpo.length || cuerpo.length > 200) return res.status(400).json({ error: 'Envía entre 1 y 200 salidas.' });

    const base = Date.now();
    const nuevas = cuerpo.map((b, i) => normalizarMovimiento(b || {}, b && b.id ? String(b.id) : `${base}${i}`));
    if (nuevas.some(n => n.totalTallos <= 0)) {
        return res.status(400).json({ error: 'Cada salida debe tener una cantidad mayor que cero.' });
    }

    const ids = new Set(nuevas.map(n => n.id));
    const otras = leerJSON(ARCHIVOS.salidas).filter(s => !ids.has(String(s.id)));
    const problema = STOCK.validar(STOCK.calcular(leerJSON(ARCHIVOS.entradas), otras), nuevas);
    if (problema) return res.status(409).json({ error: problema.mensaje, detalle: problema });

    nuevas.forEach(n => otras.unshift(n));
    guardarJSON(ARCHIVOS.salidas, otras);
    res.status(201).json({ success: true, data: Array.isArray(req.body) ? nuevas : nuevas[0] });
});

// Anular una salida devuelve el producto a la estiba: se revisa que no pase del límite.
app.delete('/api/salidas/:id', (req, res) => {
    const id = String(req.params.id);
    if (id.endsWith('-aj')) return res.status(409).json({ error: 'Esta salida es parte de un ajuste. Anula el ingreso del ajuste.' });
    const salidas = leerJSON(ARCHIVOS.salidas);
    const quitar = salidas.find(s => String(s.id) === id);
    const restantes = salidas.filter(s => String(s.id) !== id);
    const n = quitar && numeroEstiba(quitar.ubicacion);
    if (n) {
        const entradas = leerJSON(ARCHIVOS.entradas);
        if (tabacosEnEstiba(entradas, restantes, n) > MAX_TABACOS) {
            return res.status(409).json({ error: `Devolver este producto pasaría de ${MAX_TABACOS} tabacos en la estiba "${nombreEstiba(n)}".` });
        }
    }
    guardarJSON(ARCHIVOS.salidas, restantes);
    res.json({ success: true, message: 'Salida eliminada' });
});


// ==========================================
// 2b. DESPACHOS: remisión + sus salidas en UNA sola operación (/api/despachos)
// ==========================================
// Crea o edita una remisión y rehace sus salidas de inventario de forma atómica:
//  - revisa que el número de remisión no esté repetido (409 + sugiere el siguiente),
//  - revisa que haya stock (lo que ya había salido en esta misma remisión cuenta como disponible),
//  - guarda salidas y remisión juntas; si algo falla se deja todo como estaba.
function siguienteNumeroRemision(remisiones) {
    const max = remisiones.reduce((m, r) => Math.max(m, parseInt(String(r.numero).replace(/\D/g, '')) || 0), 0);
    return String(max + 1);
}

app.post('/api/despachos', (req, res) => {
    const r = req.body || {};
    const id = r.id ? String(r.id) : Date.now().toString();
    const numero = String(r.numero || '').trim();
    if (!numero) return res.status(400).json({ error: 'Escribe el número de la remisión.' });
    if (!r.cliente || !String(r.cliente.nombre || '').trim()) return res.status(400).json({ error: 'Falta el cliente.' });
    if (!Array.isArray(r.lineas) || !r.lineas.length || r.lineas.length > 200) return res.status(400).json({ error: 'Agrega al menos un producto a despachar.' });

    const lineas = [];
    for (const l of r.lineas) {
        const tabacos = Math.floor(Number(l && l.tabacos));
        const tpt = Number(l && l.tallosPorTabaco) || 40;
        if (!l || !l.ubicacion || !l.variedad || !l.grado || !(tabacos > 0)) {
            return res.status(400).json({ error: 'Cada línea necesita estiba, variedad, grado y una cantidad mayor que cero.' });
        }
        lineas.push({
            ubicacion: String(l.ubicacion), variedad: String(l.variedad), grado: String(l.grado),
            bloque: l.bloque || 'General', tabacos, tallosPorTabaco: tpt, totalTallos: tabacos * tpt
        });
    }

    const remisiones = leerJSON(ARCHIVOS.remisiones);
    if (remisiones.some(x => String(x.numero) === numero && String(x.id) !== id)) {
        return res.status(409).json({ error: `Ya existe la remisión No. ${numero}. Usa otro número.`, siguiente: siguienteNumeroRemision(remisiones) });
    }

    const salidasAntes = leerJSON(ARCHIVOS.salidas);
    const otras = salidasAntes.filter(s => String(s.remisionId) !== id);   // al editar, lo de esta remisión vuelve a estar disponible
    const problema = STOCK.validar(STOCK.calcular(leerJSON(ARCHIVOS.entradas), otras), lineas);
    if (problema) return res.status(409).json({ error: problema.mensaje, detalle: problema });

    const fecha = r.fecha || fechaHoyColombia();
    const nuevasSalidas = lineas.map((l, i) => ({
        id: `${id}-s${i}`, fecha, ubicacion: l.ubicacion, bloque: l.bloque, variedad: l.variedad,
        tipo: l.variedad.toLowerCase().includes('freedom') ? 'Rojo' : 'Color',
        grado: l.grado, tabacos: l.tabacos, tallosPorTabaco: l.tallosPorTabaco, totalTallos: l.totalTallos,
        cliente: String(r.cliente.nombre), remisionId: id, remision: numero
    }));
    const remision = {
        ...r, id, numero, fecha, lineas,
        totalTabacos: lineas.reduce((t, l) => t + l.tabacos, 0),
        totalTallos: lineas.reduce((t, l) => t + l.totalTallos, 0)
    };

    try {
        guardarJSON(ARCHIVOS.salidas, [...nuevasSalidas, ...otras]);
        guardarJSON(ARCHIVOS.remisiones, [remision, ...remisiones.filter(x => String(x.id) !== id)]);
    } catch (error) {
        try { guardarJSON(ARCHIVOS.salidas, salidasAntes); } catch (e) { console.error('No se pudo revertir las salidas:', e.message); }
        throw error;
    }
    res.status(201).json({ success: true, data: remision, salidas: nuevasSalidas });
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
        if (nombre === 'remisiones' && registro.numero !== undefined && lista.some(r => String(r.numero) === String(registro.numero) && String(r.id) !== String(registro.id))) {
            return res.status(409).json({ error: `Ya existe la remisión No. ${registro.numero}. Usa otro número.`, siguiente: siguienteNumeroRemision(lista) });
        }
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
// 5b. POSTCOSECHA (el servidor asigna el código único de cada informe)
// ==========================================
ARCHIVOS.postcosecha = path.join(DATA_DIR, 'postcosecha.json');
ARCHIVOS.postcosecha_consec = path.join(DATA_DIR, 'postcosecha_consec.json');
const numeroCodigo = p => Number(String((p && p.codigo) || '').slice(3)) || 0;

app.get('/api/postcosecha', (req, res) => res.json(leerJSON(ARCHIVOS.postcosecha)));

// "rev" evita que un equipo con datos viejos borre lo que registró otro
app.post('/api/postcosecha', (req, res) => {
    const b = req.body || {};
    if (!b.id || !Array.isArray(b.mesas)) return res.status(400).json({ error: 'Proceso no válido.' });
    const lista = leerJSON(ARCHIVOS.postcosecha);
    const actual = lista.find(p => p.id === b.id);
    if (actual ? b.rev !== actual.rev : b.rev) return res.status(409).json({ error: 'El proceso cambió en otro equipo.', actual: actual || null });
    let codigo = actual && actual.codigo;
    if (!codigo) {
        const guardado = leerJSON(ARCHIVOS.postcosecha_consec);
        const n = lista.reduce((m, p) => Math.max(m, numeroCodigo(p)), Number(guardado.ultimo) || 0) + 1;
        guardarJSON(ARCHIVOS.postcosecha_consec, { ultimo: n });
        codigo = 'PC-' + String(n).padStart(4, '0');
    }
    const registro = { ...b, codigo, rev: ((actual && actual.rev) || 0) + 1 };
    guardarJSON(ARCHIVOS.postcosecha, [registro, ...lista.filter(p => p.id !== b.id)]);
    res.status(201).json({ success: true, data: registro });
});

app.delete('/api/postcosecha/:id', (req, res) => {
    guardarJSON(ARCHIVOS.postcosecha, leerJSON(ARCHIVOS.postcosecha).filter(p => p.id !== req.params.id));
    res.json({ success: true });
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
    app_eventos: 'eventos',
    app_plano: 'plano',
    app_postcosecha: 'postcosecha',
    app_postcosecha_consec: 'postcosecha_consec'
};
// Estos recursos son listas de registros; configuracion y cortadores se guardan tal cual vienen
const RESPALDO_LISTAS = ['entradas', 'salidas', 'cortes', 'clientes', 'remisiones', 'incompletos', 'jornadas', 'recogidas', 'metas', 'eventos', 'postcosecha'];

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