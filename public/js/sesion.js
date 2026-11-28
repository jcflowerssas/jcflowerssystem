// Sesión en todas las páginas: carga el usuario, oculta del menú lo que no puede ver
// y manda al inicio de sesión si la sesión caduca. Debe cargarse ANTES que los demás scripts.
(function () {
    const irALogin = () => { location.href = '/login.html?next=' + encodeURIComponent(location.pathname + location.search); };

    // Si cualquier llamada a la API responde "sin sesión", vuelve al login (sin tocar los demás archivos)
    const fetchOriginal = window.fetch.bind(window);
    let redirigiendo = false;
    window.fetch = async function (entrada, opciones) {
        const r = await fetchOriginal(entrada, opciones);
        const url = typeof entrada === 'string' ? entrada : (entrada && entrada.url) || '';
        if (r.status === 401 && /\/api\//.test(url) && !/\/api\/auth\//.test(url) && !redirigiendo) { redirigiendo = true; irALogin(); }
        return r;
    };

    const pagina = href => (String(href || '').split(/[?#]/)[0].split('/').pop() || 'index.html').toLowerCase();

    function filtrarMenu(yo, secciones) {
        const contenedor = document.getElementById('nav-container') || document.body;
        const permitidas = new Set(secciones.filter(s => yo.secciones.includes(s.id)).map(s => s.pagina));
        const todas = new Set(secciones.map(s => s.pagina));
        contenedor.querySelectorAll('a[href]').forEach(a => {
            const p = pagina(a.getAttribute('href'));
            const oculto = yo.rol !== 'admin' && ((todas.has(p) && !permitidas.has(p)) || p === 'diagnostico.html');
            if (oculto) a.style.display = 'none';
        });
    }

    function cajaUsuario(yo) {
        if (document.getElementById('sesion-caja')) return;
        const c = document.createElement('div');
        c.id = 'sesion-caja';
        c.style.cssText = 'position:fixed;left:10px;bottom:10px;z-index:9999;background:#163827;color:#fff;font:600 12px Inter,system-ui,sans-serif;padding:7px 8px 7px 12px;border-radius:999px;display:flex;align-items:center;gap:8px;box-shadow:0 2px 10px rgba(0,0,0,.25)';
        const t = document.createElement('span'); t.textContent = yo.nombre;
        const b = document.createElement('button'); b.type = 'button'; b.textContent = 'Salir';
        b.style.cssText = 'border:0;background:#fff;color:#163827;font:700 12px Inter,system-ui,sans-serif;border-radius:999px;padding:5px 11px;cursor:pointer';
        b.addEventListener('click', async () => { try { await fetchOriginal('/api/auth/logout', { method: 'POST' }); } catch (e) { /* ya sin sesión */ } location.href = '/login.html'; });
        c.append(t, b); document.body.appendChild(c);
    }

    async function iniciar() {
        let yo, secciones = [];
        try {
            const r = await fetchOriginal('/api/auth/yo');
            if (r.status === 401) { irALogin(); return; }
            if (!r.ok) return;
            yo = await r.json();
            secciones = await (await fetchOriginal('/api/auth/secciones')).json();
        } catch (e) { return; } // sin red: la app sigue en modo sin conexión

        window.SESION = yo;
        document.dispatchEvent(new CustomEvent('sesion-lista', { detail: yo }));
        cajaUsuario(yo);

        filtrarMenu(yo, secciones);
        // El menú se inyecta después (main.js carga nav.html): se filtra cuando aparezca
        const cont = document.getElementById('nav-container');
        if (cont) new MutationObserver(() => filtrarMenu(yo, secciones)).observe(cont, { childList: true, subtree: true });
    }

    if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', iniciar); else iniciar();
})();
