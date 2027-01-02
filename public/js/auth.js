// Autenticación, usuarios y permisos por sección. Va en la carpeta PRINCIPAL (junto a server.js).
// Sin paquetes nuevos: usa solo 'crypto', 'fs' y 'path' de Node.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');

// Secciones del sistema: id, nombre que ve el administrador y página a la que pertenece.
const SECCIONES = [
    { id: 'inventario',    nombre: 'Inventario',    pagina: 'index.html' },
    { id: 'salidas',       nombre: 'Salidas',       pagina: 'salidas.html' },
    { id: 'estibas',       nombre: 'Estibas',       pagina: 'estibas.html' },
    { id: 'clientes',      nombre: 'Clientes',      pagina: 'clientes.html' },
    { id: 'incompletos',   nombre: 'Incompletos',   pagina: 'incompletos.html' },
    { id: 'recogida',      nombre: 'Recogida',      pagina: 'recogida.html' },
    { id: 'envivo',        nombre: 'En vivo',       pagina: 'envivo.html' },
    { id: 'postcosecha',   nombre: 'Postcosecha',   pagina: 'postcosecha.html' },
    { id: 'cortadores',    nombre: 'Cortadores',    pagina: 'cortadores.html' },
    { id: 'produccion',    nombre: 'Producción',    pagina: 'produccion.html' },
    { id: 'configuracion', nombre: 'Configuración', pagina: 'configuracion.html' }
];
const IDS = SECCIONES.map(s => s.id);
const SOLO_ADMIN_PAGINAS = ['diagnostico.html'];
const SOLO_ADMIN_API = ['/api/usuarios', '/api/respaldo'];
// Qué secciones pueden LEER y ESCRIBIR cada recurso de la API (el administrador puede todo).
// Las lecturas son más amplias porque varias pantallas consultan datos de apoyo (por ejemplo,
// Salidas necesita las entradas para calcular el stock); las escrituras son estrictas.
// '*' = cualquier usuario con alguna sección. Un recurso que no esté aquí solo lo usa el administrador.
const PERMISOS_API = {
    entradas:      { leer: ['inventario', 'salidas', 'estibas', 'clientes', 'produccion', 'incompletos'], escribir: ['inventario', 'incompletos'] },
    salidas:       { leer: ['inventario', 'salidas', 'estibas', 'clientes', 'produccion'],                escribir: ['salidas', 'clientes'] },
    despachos:     { leer: [],                                                                           escribir: ['clientes'] },
    plano:         { leer: '*',                                                                          escribir: ['estibas'] },
    clientes:      { leer: ['clientes', 'postcosecha'],                                                  escribir: ['clientes', 'postcosecha'] },
    postcosecha:   { leer: ['postcosecha'],                                                              escribir: ['postcosecha'] },
    remisiones:    { leer: ['clientes', 'salidas'],                                                      escribir: ['clientes'] },
    incompletos:   { leer: ['incompletos', 'inventario', 'envivo', 'recogida'],                          escribir: ['incompletos', 'inventario', 'envivo', 'recogida'] },
    cortes:        { leer: ['cortadores', 'envivo', 'produccion'],                                       escribir: ['cortadores', 'envivo'] },
    cortadores:    { leer: ['cortadores', 'configuracion'],                                              escribir: ['configuracion'] },
    configuracion: { leer: '*',                                                                          escribir: ['configuracion'] },
    jornadas:      { leer: ['recogida', 'envivo'],                                                       escribir: ['recogida', 'envivo'] },
    recogidas:     { leer: ['recogida', 'envivo'],                                                       escribir: ['recogida', 'envivo'] },
    eventos:       { leer: ['recogida', 'envivo'],                                                       escribir: ['recogida', 'envivo'] },
    metas:         { leer: ['recogida', 'envivo'],                                                       escribir: ['envivo'] }
};
const DURACION_SESION_MS = 30 * 24 * 60 * 60 * 1000; // 30 días (celulares de la finca)
const COOKIE = 'jc_sesion';

module.exports = function instalarAuth(app, { DATA_DIR, express }) {
    const ARCHIVO = path.join(DATA_DIR, 'usuarios.json');

    // ---------- Almacenamiento ----------
    function leer() { try { return JSON.parse(fs.readFileSync(ARCHIVO, 'utf8')); } catch (e) { return []; } }
    function guardar(lista) {
        fs.mkdirSync(DATA_DIR, { recursive: true });
        const tmp = ARCHIVO + '.tmp';
        fs.writeFileSync(tmp, JSON.stringify(lista, null, 2), { mode: 0o600 });
        fs.renameSync(tmp, ARCHIVO);
    }

    // Secreto para firmar las sesiones: variable APP_SECRETO o un archivo generado una sola vez.
    function obtenerSecreto() {
        if (process.env.APP_SECRETO) return process.env.APP_SECRETO;
        const f = path.join(DATA_DIR, 'auth-secreto.txt');
        try { const s = fs.readFileSync(f, 'utf8').trim(); if (s) return s; } catch (e) { /* se crea abajo */ }
        const s = crypto.randomBytes(32).toString('hex');
        fs.mkdirSync(DATA_DIR, { recursive: true });
        fs.writeFileSync(f, s, { mode: 0o600 });
        return s;
    }
    const SECRETO = obtenerSecreto();

    // ---------- Contraseñas ----------
    function hashClave(clave) {
        const sal = crypto.randomBytes(16).toString('hex');
        return 'scrypt$' + sal + '$' + crypto.scryptSync(clave, sal, 64).toString('hex');
    }
    function claveCorrecta(clave, guardado) {
        const [alg, sal, h] = String(guardado || '').split('$');
        if (alg !== 'scrypt' || !sal || !h) { crypto.scryptSync(clave, 'x', 64); return false; } // mismo tiempo si el usuario no existe
        const a = crypto.scryptSync(clave, sal, 64), b = Buffer.from(h, 'hex');
        return a.length === b.length && crypto.timingSafeEqual(a, b);
    }
    const huella = u => crypto.createHash('sha256').update(u.hash).digest('hex').slice(0, 12); // cambia si cambia la clave

    // ---------- Sesión (cookie firmada) ----------
    const b64 = s => Buffer.from(s).toString('base64url');
    const firmar = p => crypto.createHmac('sha256', SECRETO).update(p).digest('base64url');
    function crearToken(u) { const p = b64(JSON.stringify({ u: u.id, f: huella(u), e: Date.now() + DURACION_SESION_MS })); return p + '.' + firmar(p); }
    function leerToken(t) {
        const [p, f] = String(t || '').split('.');
        if (!p || !f) return null;
        const esperado = firmar(p);
        if (f.length !== esperado.length || !crypto.timingSafeEqual(Buffer.from(f), Buffer.from(esperado))) return null;
        try { const d = JSON.parse(Buffer.from(p, 'base64url').toString()); return d.e > Date.now() ? d : null; } catch (e) { return null; }
    }
    function cookies(req) {
        const r = {};
        String(req.headers.cookie || '').split(';').forEach(par => { const i = par.indexOf('='); if (i > 0) r[par.slice(0, i).trim()] = decodeURIComponent(par.slice(i + 1).trim()); });
        return r;
    }
    function poner(req, res, token, maxMs) {
        const seguro = req.secure || req.headers['x-forwarded-proto'] === 'https';
        res.setHeader('Set-Cookie', `${COOKIE}=${encodeURIComponent(token)}; Path=/; HttpOnly; SameSite=Lax; Max-Age=${Math.floor(maxMs / 1000)}${seguro ? '; Secure' : ''}`);
    }
    const iniciarSesion = (req, res, u) => poner(req, res, crearToken(u), DURACION_SESION_MS);
    const cerrarSesion = (req, res) => poner(req, res, '', 0);

    const publico = u => ({ id: u.id, nombre: u.nombre, usuario: u.usuario, rol: u.rol, activo: u.activo, secciones: u.rol === 'admin' ? IDS.slice() : (u.secciones || []).filter(s => IDS.includes(s)) });
    const puedeVer = (u, id) => u.rol === 'admin' || (u.secciones || []).includes(id);
    const tieneAlgo = u => u.rol === 'admin' || (u.secciones || []).some(s => IDS.includes(s));
    // ¿Puede este usuario usar este recurso de la API con este método?
    function puedeUsarRecurso(u, recurso, metodo) {
        if (u.rol === 'admin') return true;
        const regla = PERMISOS_API[recurso];
        if (!regla) return false;
        const lectura = metodo === 'GET' || metodo === 'HEAD';
        const permitidas = lectura ? regla.leer : regla.escribir;
        return permitidas === '*' || (u.secciones || []).some(s => permitidas.includes(s));
    }

    // ---------- Frenar intentos de adivinar contraseñas ----------
    const fallos = new Map(); // clave "ip|usuario" -> { n, hasta }
    const llave = (req, usuario) => (req.ip || req.socket.remoteAddress || '') + '|' + usuario;
    function bloqueado(k) { const f = fallos.get(k); return f && f.hasta > Date.now(); }
    function fallo(k) { const f = fallos.get(k) || { n: 0, hasta: 0 }; if (f.hasta && f.hasta <= Date.now()) { f.n = 0; f.hasta = 0; } f.n++; if (f.n >= 8) f.hasta = Date.now() + 5 * 60 * 1000; fallos.set(k, f); }

    const limpiarUsuario = t => String(t || '').trim().toLowerCase();
    const usuarioValido = t => /^[a-z0-9._-]{3,30}$/.test(t);

    // ---------- 1) Identificar al usuario en cada petición ----------
    app.use((req, res, next) => {
        req.usuario = null;
        const d = leerToken(cookies(req)[COOKIE]);
        if (d) { const u = leer().find(x => x.id === d.u); if (u && u.activo && huella(u) === d.f) req.usuario = u; }
        next();
    });

    // ---------- 2) Guardia: API y páginas ----------
    app.use((req, res, next) => {
        const p = req.path;
        if (p.startsWith('/api/auth/')) return next();

        if (p.startsWith('/api/')) {
            if (!req.usuario) return res.status(401).json({ error: 'Debes iniciar sesión.' });
            if (!tieneAlgo(req.usuario)) return res.status(403).json({ error: 'Tu usuario no tiene secciones asignadas.' });
            if (SOLO_ADMIN_API.some(r => p === r || p.startsWith(r + '/')) && req.usuario.rol !== 'admin') return res.status(403).json({ error: 'Solo el administrador puede hacer esto.' });
            const recurso = p.split('/')[2];
            if (!SOLO_ADMIN_API.some(r => p === r || p.startsWith(r + '/')) && !puedeUsarRecurso(req.usuario, recurso, req.method)) {
                return res.status(403).json({ error: 'Tu usuario no tiene permiso para esta operación.' });
            }
            return next();
        }

        const pagina = p === '/' ? 'index.html' : p.replace(/^\//, '');
        if (!pagina.endsWith('.html') || pagina === 'login.html') return next(); // js, img, css: públicos
        if (!req.usuario) return res.redirect('/login.html?next=' + encodeURIComponent(req.originalUrl));
        if (req.usuario.rol === 'admin') return next();
        if (SOLO_ADMIN_PAGINAS.includes(pagina)) return res.redirect('/login.html');
        const sec = SECCIONES.find(s => s.pagina === pagina);
        if (!sec || puedeVer(req.usuario, sec.id)) return next(); // nav.html y similares: basta con haber entrado
        const permitida = SECCIONES.find(s => puedeVer(req.usuario, s.id));
        return res.redirect(permitida ? '/' + permitida.pagina : '/login.html');
    });

    // ---------- Rutas /api/auth ----------
    const json = express.json({ limit: '100kb' });

    app.get('/api/auth/estado', (req, res) => res.json({ hayUsuarios: leer().length > 0 }));

    app.get('/api/auth/yo', (req, res) => req.usuario ? res.json(publico(req.usuario)) : res.status(401).json({ error: 'Sin sesión.' }));

    app.get('/api/auth/secciones', (req, res) => req.usuario ? res.json(SECCIONES) : res.status(401).json({ error: 'Sin sesión.' }));

    app.post('/api/auth/configurar', json, (req, res) => {
        const lista = leer();
        if (lista.length) return res.status(403).json({ error: 'El sistema ya tiene usuarios.' });
        const nombre = String((req.body || {}).nombre || '').trim(), usuario = limpiarUsuario((req.body || {}).usuario), clave = String((req.body || {}).clave || '');
        if (!nombre) return res.status(400).json({ error: 'Escribe el nombre.' });
        if (!usuarioValido(usuario)) return res.status(400).json({ error: 'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.' });
        if (clave.length < 6) return res.status(400).json({ error: 'La contraseña debe tener mínimo 6 caracteres.' });
        const u = { id: crypto.randomUUID(), nombre, usuario, hash: hashClave(clave), rol: 'admin', activo: true, secciones: IDS.slice() };
        guardar([u]);
        iniciarSesion(req, res, u);
        res.json({ usuario: publico(u) });
    });

    app.post('/api/auth/login', json, (req, res) => {
        const usuario = limpiarUsuario((req.body || {}).usuario), clave = String((req.body || {}).clave || '');
        const k = llave(req, usuario);
        if (bloqueado(k)) return res.status(429).json({ error: 'Demasiados intentos. Espera 5 minutos e inténtalo de nuevo.' });
        const u = leer().find(x => x.usuario === usuario);
        const ok = claveCorrecta(clave, u && u.hash);
        if (!u || !ok) { fallo(k); return res.status(401).json({ error: 'Usuario o contraseña incorrectos.' }); }
        if (!u.activo) return res.status(403).json({ error: 'Tu usuario está desactivado. Habla con el administrador.' });
        fallos.delete(k);
        iniciarSesion(req, res, u);
        res.json({ usuario: publico(u) });
    });

    app.post('/api/auth/logout', (req, res) => { cerrarSesion(req, res); res.json({ ok: true }); });

    // ---------- Rutas /api/usuarios (solo administrador; lo exige la guardia) ----------
    const adminsActivos = lista => lista.filter(u => u.rol === 'admin' && u.activo);

    app.get('/api/usuarios', (req, res) => res.json(leer().map(publico)));

    app.post('/api/usuarios', json, (req, res) => {
        const b = req.body || {};
        const lista = leer();
        const idx = b.id ? lista.findIndex(u => u.id === String(b.id)) : -1;
        if (b.id && idx < 0) return res.status(404).json({ error: 'El usuario no existe.' });
        const previo = idx >= 0 ? lista[idx] : null;
        const esYo = previo && previo.id === req.usuario.id;

        const nombre = String(b.nombre || '').trim(), usuario = limpiarUsuario(b.usuario), clave = String(b.clave || '');
        if (!nombre) return res.status(400).json({ error: 'Escribe el nombre.' });
        if (!usuarioValido(usuario)) return res.status(400).json({ error: 'El usuario debe tener de 3 a 30 caracteres: letras, números, punto, guion o guion bajo.' });
        if (lista.some(u => u.usuario === usuario && (!previo || u.id !== previo.id))) return res.status(400).json({ error: 'Ese nombre de usuario ya existe.' });
        if (!previo && clave.length < 6) return res.status(400).json({ error: 'La contraseña debe tener mínimo 6 caracteres.' });
        if (clave && clave.length < 6) return res.status(400).json({ error: 'La contraseña debe tener mínimo 6 caracteres.' });

        let rol = b.rol === 'admin' ? 'admin' : 'usuario', activo = b.activo !== false;
        if (esYo) { rol = previo.rol; activo = previo.activo; } // nadie se quita sus propios permisos
        const secciones = [...new Set((Array.isArray(b.secciones) ? b.secciones : []).filter(s => IDS.includes(s)))];

        const nuevo = { id: previo ? previo.id : crypto.randomUUID(), nombre, usuario, hash: clave ? hashClave(clave) : previo.hash, rol, activo, secciones };
        const resto = lista.filter(u => !previo || u.id !== previo.id);
        if (!adminsActivos(resto.concat(nuevo)).length) return res.status(400).json({ error: 'Debe quedar al menos un administrador activo.' });

        if (previo) lista[idx] = nuevo; else lista.push(nuevo);
        guardar(lista);
        if (esYo) iniciarSesion(req, res, nuevo); // si cambió su clave, no lo saca de su sesión
        res.json({ usuario: publico(nuevo) });
    });

    app.delete('/api/usuarios/:id', (req, res) => {
        const lista = leer(), u = lista.find(x => x.id === req.params.id);
        if (!u) return res.status(404).json({ error: 'El usuario no existe.' });
        if (u.id === req.usuario.id) return res.status(400).json({ error: 'No puedes eliminar tu propio usuario.' });
        const resto = lista.filter(x => x.id !== u.id);
        if (!adminsActivos(resto).length) return res.status(400).json({ error: 'Debe quedar al menos un administrador activo.' });
        guardar(resto);
        res.json({ ok: true });
    });
};
