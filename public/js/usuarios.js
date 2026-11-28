// Panel de usuarios y accesos en Configuración (solo para administradores).
(function () {
    const $ = id => document.getElementById(id);
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));

    let usuarios = [], secciones = [], yo = null, editando = null;

    async function pedir(metodo, ruta, cuerpo) {
        const r = await fetch(ruta, { method: metodo, headers: { 'Content-Type': 'application/json' }, body: cuerpo ? JSON.stringify(cuerpo) : undefined });
        let datos = null; try { datos = await r.json(); } catch (e) { /* sin cuerpo */ }
        return { ok: r.ok, datos };
    }

    async function cargar() {
        const [u, s] = await Promise.all([pedir('GET', '/api/usuarios'), pedir('GET', '/api/auth/secciones')]);
        if (!u.ok) return;
        usuarios = u.datos; secciones = s.datos || [];
        $('seccion-usuarios').classList.remove('us-oculto');
        pintar();
    }

    function pintar() {
        const nombreSeccion = id => (secciones.find(s => s.id === id) || {}).nombre || id;
        $('us-lista').innerHTML = usuarios.map(u => {
            const esYo = yo && u.id === yo.id;
            const ini = u.nombre.split(' ').map(p => p[0]).slice(0, 2).join('').toUpperCase();
            const accesos = u.rol === 'admin' ? '<span class="us-chip sec">Todas las secciones y usuarios</span>'
                : (u.secciones.length ? u.secciones.map(id => `<span class="us-chip sec">${esc(nombreSeccion(id))}</span>`).join('') : '<span class="us-chip off">Sin secciones asignadas</span>');
            return `<article class="us-u${u.activo ? '' : ' off'}">
                <div class="us-u-cab"><span class="us-av">${esc(ini)}</span><div><div class="us-nom">${esc(u.nombre)}</div><div class="us-sub">@${esc(u.usuario)}</div></div></div>
                <div class="us-chips">${u.rol === 'admin' ? '<span class="us-chip rol">Administrador</span>' : '<span class="us-chip">Usuario</span>'}${esYo ? '<span class="us-chip tu">Tú</span>' : ''}${u.activo ? '' : '<span class="us-chip off">Desactivado</span>'}</div>
                <div class="us-chips">${accesos}</div>
                <div class="us-acc"><button type="button" class="us-b" data-editar="${esc(u.id)}">Editar</button><button type="button" class="us-b pel" data-eliminar="${esc(u.id)}"${esYo ? ' disabled title="No puedes eliminar tu propio usuario"' : ''}>Eliminar</button></div>
            </article>`;
        }).join('') || '<p class="us-nota">Aún no hay usuarios.</p>';
    }

    // ---------- Formulario ----------
    function pintarSecciones(marcadas, deshabilitar) {
        $('us-secs').innerHTML = secciones.map(s => `<label class="us-sec${marcadas.includes(s.id) ? ' marcada' : ''}"><input type="checkbox" value="${esc(s.id)}"${marcadas.includes(s.id) ? ' checked' : ''}${deshabilitar ? ' disabled' : ''}> ${esc(s.nombre)}</label>`).join('');
        $('us-enlaces').classList.toggle('us-oculto', deshabilitar);
    }
    const marcadasAhora = () => [...document.querySelectorAll('#us-secs input:checked')].map(i => i.value);

    function actualizarRol() {
        const admin = $('us-rol').value === 'admin';
        pintarSecciones(admin ? secciones.map(s => s.id) : marcadasAhora(), admin);
    }

    function abrir(u) {
        editando = u || null;
        $('us-titulo').textContent = u ? 'Editar usuario' : 'Nuevo usuario';
        $('us-nombre').value = u ? u.nombre : '';
        $('us-usuario').value = u ? u.usuario : '';
        $('us-clave').value = ''; $('us-clave').type = 'password'; $('us-ver').textContent = 'Mostrar';
        $('us-clave').required = !u;
        $('us-clave-et').textContent = u ? 'Contraseña nueva (déjala vacía para no cambiarla)' : 'Contraseña (mínimo 6 caracteres)';
        $('us-clave-nota').textContent = '';
        $('us-rol').value = u ? u.rol : 'usuario';
        $('us-activo').checked = u ? u.activo : true;
        const esYo = u && yo && u.id === yo.id;
        $('us-rol').disabled = !!esYo; $('us-activo').disabled = !!esYo;
        pintarSecciones(u ? u.secciones : [], u ? u.rol === 'admin' : false);
        $('us-error').style.display = 'none';
        $('us-modal').classList.remove('us-oculto');
        $('us-nombre').focus();
    }
    const cerrar = () => $('us-modal').classList.add('us-oculto');

    // Contraseña legible: sin letras ni números que se confunden (0/o, 1/l)
    function generarClave() {
        const letras = 'abcdefghjkmnpqrstuvwxyz23456789', v = new Uint32Array(8);
        crypto.getRandomValues(v);
        return [...v].map(n => letras[n % letras.length]).join('');
    }

    $('us-nuevo').addEventListener('click', () => abrir(null));
    $('us-cancelar').addEventListener('click', cerrar);
    $('us-rol').addEventListener('change', actualizarRol);
    $('us-todas').addEventListener('click', () => pintarSecciones(secciones.map(s => s.id), false));
    $('us-ninguna').addEventListener('click', () => pintarSecciones([], false));
    $('us-secs').addEventListener('change', e => { if (e.target.matches('input')) e.target.closest('.us-sec').classList.toggle('marcada', e.target.checked); });
    $('us-ver').addEventListener('click', () => {
        const visible = $('us-clave').type === 'text';
        $('us-clave').type = visible ? 'password' : 'text';
        $('us-ver').textContent = visible ? 'Mostrar' : 'Ocultar';
    });
    $('us-generar').addEventListener('click', () => {
        $('us-clave').value = generarClave(); $('us-clave').type = 'text'; $('us-ver').textContent = 'Ocultar';
        $('us-clave-nota').textContent = 'Anótala y entrégasela a la persona: después no se puede volver a ver.';
    });

    $('us-form').addEventListener('submit', async e => {
        e.preventDefault();
        const error = $('us-error'); error.style.display = 'none';
        const cuerpo = { nombre: $('us-nombre').value, usuario: $('us-usuario').value, rol: $('us-rol').value, activo: $('us-activo').checked, secciones: marcadasAhora() };
        if (editando) cuerpo.id = editando.id;
        if ($('us-clave').value) cuerpo.clave = $('us-clave').value;
        if (cuerpo.rol !== 'admin' && !cuerpo.secciones.length && !confirm('Este usuario no tendrá ninguna sección y no podrá usar el sistema. ¿Guardar así?')) return;
        $('us-guardar').disabled = true;
        const r = await pedir('POST', '/api/usuarios', cuerpo);
        $('us-guardar').disabled = false;
        if (!r.ok) { error.textContent = (r.datos && r.datos.error) || 'No se pudo guardar el usuario.'; error.style.display = 'block'; return; }
        cerrar();
        await cargar();
    });

    $('us-lista').addEventListener('click', async e => {
        const ed = e.target.closest('[data-editar]'), el = e.target.closest('[data-eliminar]');
        if (ed) abrir(usuarios.find(u => u.id === ed.dataset.editar));
        if (el) {
            const u = usuarios.find(x => x.id === el.dataset.eliminar);
            if (!u || !confirm(`¿Eliminar a ${u.nombre} (@${u.usuario})? Perderá el acceso de inmediato.`)) return;
            const r = await pedir('DELETE', '/api/usuarios/' + encodeURIComponent(u.id));
            if (!r.ok) alert((r.datos && r.datos.error) || 'No se pudo eliminar.');
            await cargar();
        }
    });
    $('us-modal').addEventListener('click', e => { if (e.target === $('us-modal')) cerrar(); });

    // Solo los administradores ven este panel
    const iniciar = s => { yo = s; if (s.rol === 'admin') cargar(); };
    if (window.SESION) iniciar(window.SESION); else document.addEventListener('sesion-lista', e => iniciar(e.detail));
})();
