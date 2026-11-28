// Pantalla de inicio de sesión (y creación del primer administrador).
(function () {
    const $ = id => document.getElementById(id);
    const params = new URLSearchParams(location.search);

    function mensaje(texto, tipo) { const m = $('msg'); m.textContent = texto || ''; m.className = 'msg' + (texto ? ' ' + (tipo || 'mal') : ''); }

    // Solo se acepta volver a una página del mismo sistema
    function destino() {
        const n = params.get('next');
        return n && /^\/[^/\\]/.test(n) && !/^\/login/.test(n) ? n : null;
    }

    async function irA(usuario) {
        const dest = destino();
        if (dest) { location.href = dest; return; }
        let secciones = [];
        try { secciones = await (await fetch('/api/auth/secciones')).json(); } catch (e) { /* sin lista */ }
        const s = secciones.find(x => usuario.secciones.includes(x.id));
        if (s) { location.href = s.pagina; return; }
        $('form-login').classList.add('oculto'); $('form-inicial').classList.add('oculto');
        $('sin-secciones').classList.remove('oculto');
    }

    async function enviar(url, cuerpo) {
        const r = await fetch(url, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(cuerpo) });
        let datos = {}; try { datos = await r.json(); } catch (e) { /* sin cuerpo */ }
        return { ok: r.ok, datos };
    }

    document.querySelectorAll('[data-ver]').forEach(b => b.addEventListener('click', () => {
        const campo = $(b.dataset.ver), visible = campo.type === 'text';
        campo.type = visible ? 'password' : 'text';
        b.textContent = visible ? 'Mostrar' : 'Ocultar';
    }));

    $('form-login').addEventListener('submit', async e => {
        e.preventDefault(); mensaje('');
        $('btn-entrar').disabled = true;
        const r = await enviar('/api/auth/login', { usuario: $('lg-usuario').value, clave: $('lg-clave').value });
        $('btn-entrar').disabled = false;
        if (!r.ok) { mensaje(r.datos.error || 'No se pudo iniciar sesión. Inténtalo de nuevo.'); $('lg-clave').select(); return; }
        irA(r.datos.usuario);
    });

    $('form-inicial').addEventListener('submit', async e => {
        e.preventDefault(); mensaje('');
        if ($('in-clave').value !== $('in-clave2').value) { mensaje('Las contraseñas no coinciden.'); return; }
        $('btn-crear').disabled = true;
        const r = await enviar('/api/auth/configurar', { nombre: $('in-nombre').value, usuario: $('in-usuario').value, clave: $('in-clave').value });
        $('btn-crear').disabled = false;
        if (!r.ok) { mensaje(r.datos.error || 'No se pudo crear el administrador.'); return; }
        irA(r.datos.usuario);
    });

    $('btn-salir').addEventListener('click', async () => {
        try { await fetch('/api/auth/logout', { method: 'POST' }); } catch (e) { /* ya sin sesión */ }
        location.href = 'login.html';
    });

    (async function iniciar() {
        try {
            const yo = await fetch('/api/auth/yo');
            if (yo.ok) { irA(await yo.json()); return; }
            const estado = await (await fetch('/api/auth/estado')).json();
            if (!estado.hayUsuarios) { $('form-login').classList.add('oculto'); $('form-inicial').classList.remove('oculto'); $('in-nombre').focus(); }
            else $('lg-usuario').focus();
        } catch (e) { mensaje('No se pudo conectar con el servidor.', 'info'); }
    })();
})();
