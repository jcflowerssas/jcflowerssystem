// Postcosecha: procesos por cliente o finca, mesas de boncheo, ramos, nacional e informe PDF.
(function () {
    const D = window.DATOS, esc = D.esc, num = D.num;
    const $ = id => document.getElementById(id);
    const CLAVE = 'jc_postcosecha';
    const TALLOS_RAMO = 12;
    const CAUSAS = ['Abierto', 'Afidos', 'Araña', 'Azulamiento', 'Botritis', 'C. Deforme', 'C. Pequeña', 'Clorosis', 'Corte cerrado', 'Cuello de ganso', 'Daño mecánico', 'Descabece', 'Deshidratación', 'Follaje amarillo', 'M. Polvoso', 'M. Velloso', 'Necrótico', 'Pétalo cobrizo', 'T. Corto', 'T. Débil', 'T. Torcido', 'Thrips', 'Trozador', 'Otros'];
    let variedades = ['Deep Purple', 'Freedom', 'Frutteto', 'High Bonita', 'Mondial', 'Moody Blues', 'New Face', 'Pink Floyd', 'Vendela', 'Summer Romance', 'Ligh House'];

    // Guardado en este equipo (cambiar estas dos funciones para usar el servidor)
    let procesos = [];
    try { procesos = JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) { alert('No se pudieron leer los procesos guardados.'); }
    let clientes = [], verClientes = false, estado = '';
    try { clientes = JSON.parse(localStorage.getItem(CLAVE + '_clientes')) || []; } catch (e) { /* llegan del servidor */ }

    // Copia local para trabajar sin señal. "base" es lo último que confirmó el servidor.
    const limpio = p => { const { rev, codigo, base, editando, ...resto } = p; return resto; };
    const firma = p => JSON.stringify(limpio(p));
    const pendiente = p => p.base !== firma(p);
    function escribir() {
        try { localStorage.setItem(CLAVE, JSON.stringify(procesos)); } catch (e) { alert('No se pudo guardar en este equipo.'); }
    }
    function guardar() { escribir(); sincronizar(); }

    async function api(url, metodo, cuerpo) {
        const r = await fetch(url, { method: metodo || 'GET', headers: { 'Content-Type': 'application/json' }, body: cuerpo && JSON.stringify(cuerpo) });
        let d = null;
        try { d = await r.json(); } catch (e) { /* no es JSON */ }
        return { status: r.status, ok: r.ok && d !== null, d };
    }
    const desdeServidor = (x, anterior) => ({ ...x, base: firma(x), ...(anterior && anterior.editando ? { editando: true } : {}) });

    let cola = Promise.resolve();
    function sincronizar() { cola = cola.then(enviarYLeer).catch(() => { estado = 'Sin conexión. Lo que registres se enviará cuando vuelva la señal.'; mostrarEstado(); }); return cola; }
    async function enviarYLeer() {
        const antes = JSON.stringify(procesos);
        for (const p of procesos.filter(pendiente)) {
            const enviada = firma(p);
            const r = await api('/api/postcosecha', 'POST', { ...limpio(p), rev: p.rev });
            if (r.status === 409) {
                alert(`Otro equipo cambió o eliminó el proceso de ${p.cliente}. Se carga esa versión: revisa y repite tu último cambio.`);
                const i = procesos.findIndex(x => x.id === p.id);
                if (r.d && r.d.actual) procesos[i] = desdeServidor(r.d.actual, p); else procesos.splice(i, 1);
            } else if (r.ok) {
                Object.assign(p, { rev: r.d.data.rev, codigo: r.d.data.codigo, base: enviada });
            } else throw new Error('no se guardó');
        }
        const r = await api('/api/postcosecha');
        if (!r.ok || !Array.isArray(r.d)) {
            estado = 'El servidor no está respondiendo para postcosecha (revisa que subiste server.js y que tu usuario tenga permiso). Por ahora se guarda solo en este equipo.';
        } else {
            estado = '';
            const locales = new Map(procesos.map(p => [p.id, p]));
            const lista = r.d.map(x => { const l = locales.get(x.id); return l && pendiente(l) ? l : desdeServidor(x, l); });
            const ids = new Set(lista.map(x => x.id));
            lista.push(...procesos.filter(p => !ids.has(p.id) && pendiente(p)));
            procesos = lista.sort((a, b) => (a.desde || 0) - (b.desde || 0));
        }
        escribir();
        mostrarEstado();
        // No se redibuja mientras alguien está escribiendo
        if (JSON.stringify(procesos) !== antes && !/INPUT|SELECT/.test(document.activeElement.tagName)) pintar();
    }
    function mostrarEstado() { if ($('pc-estado')) $('pc-estado').textContent = estado; }

    async function eliminar(p) {
        await cola;
        if (p.rev) {
            let r = null;
            try { r = await api('/api/postcosecha/' + encodeURIComponent(p.id), 'DELETE'); } catch (e) { /* sin señal */ }
            if (!r || !r.ok) { alert('No se pudo eliminar en el servidor. Intenta cuando haya señal.'); return; }
        }
        procesos = procesos.filter(x => x.id !== p.id); escribir(); pintar();
    }

    // Clientes: la misma lista de la sección Clientes
    async function cargarClientes() {
        try {
            for (const c of clientes.filter(x => !x.id)) await guardarCliente(c.nombre, c.direccion);
            const r = await api('/api/clientes');
            if (!r.ok || !Array.isArray(r.d)) return;
            clientes = r.d.filter(c => c && c.nombre);
            localStorage.setItem(CLAVE + '_clientes', JSON.stringify(clientes));
            if (!/INPUT|SELECT/.test(document.activeElement.tagName)) pintar();
        } catch (e) { /* sin señal: se usa la lista guardada */ }
    }
    async function guardarCliente(nombre, direccion) {
        const r = await api('/api/clientes');
        if (!r.ok || !Array.isArray(r.d)) throw new Error('clientes');
        const c = r.d.find(x => String(x.nombre || '').toLowerCase() === nombre.toLowerCase());
        const reg = c ? { ...c, direccion: direccion || c.direccion || '' } : { id: nuevoId(), nombre, direccion };
        if (!(await api('/api/clientes', 'POST', reg)).ok) throw new Error('clientes');
    }

    function panelClientes() {
        const filas = clientes.map(c => `<div class="pc-reg"><span><b>${esc(c.nombre)}</b> ${esc(c.direccion)}</span></div>`).join('');
        return `<p class="pc-peq" id="pc-estado" style="color:#86263d">${esc(estado)}</p><div class="pc-fila"><button type="button" class="pc-b pri" id="pc-vercli">${verClientes ? 'Cerrar clientes' : 'Registrar cliente'}</button></div>` + (!verClientes ? '' : `<div class="pc-mesa"><b>Clientes</b>
            <div class="pc-fila"><input id="cl-nombre" class="pc-in" placeholder="Nombre del cliente" aria-label="Nombre del cliente"><input id="cl-dir" class="pc-in" placeholder="Dirección (opcional)" aria-label="Dirección"><button type="button" class="pc-b pri" id="cl-guardar">Guardar cliente</button></div>
            <div style="margin-top:10px">${filas || '<span class="pc-peq">Aún no hay clientes registrados.</span>'}</div></div>`);
    }
    const listaClientes = s => opciones([...new Set(['Finca propia', ...clientes.map(c => c.nombre), ...(s ? [s] : [])])], s);

    const activo = () => procesos.find(p => p.editando) || procesos.find(p => !p.fin);
    const nuevoId = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
    const fechaCO = f => f.split('-').reverse().join('/');
    const opciones = (l, s) => l.map(v => `<option${v === s ? ' selected' : ''}>${esc(v)}</option>`).join('');

    function sumar(regs) {
        const t = { tab: 0, ent: 0, ramos: 0, enRamos: 0, nal: 0 };
        for (const r of regs) {
            const tallos = r.cant * r.tpu;
            if (r.t === 'e') { t.tab += r.cant; t.ent += tallos; }
            if (r.t === 'r') { t.ramos += r.cant; t.enRamos += tallos; }
            if (r.t === 'n') t.nal += tallos;
        }
        t.saldo = t.ent - t.enRamos - t.nal;
        return t;
    }
    const resumen = t => `${num(t.tab)} tabacos, ${num(t.ent)} tallos entrados, ${num(t.ramos)} ramos (${num(t.enRamos)} tallos), ${num(t.nal)} nacional, <b>saldo ${num(t.saldo)}</b>`;

    function tarjeta(m) {
        const ult = m.reg.slice().reverse().map(r => {
            const que = r.t === 'e' ? `${r.cant} tabacos × ${r.tpu}` : r.t === 'r' ? `${r.cant} ramos × ${r.tpu}` : `${r.cant} nacional, ${r.causa}`;
            return `<div class="pc-reg"><span>${esc(r.hora)}, ${esc(r.variedad)}: ${esc(que)}</span><span style="white-space:nowrap"><button type="button" data-ed="${r.id}">Editar</button><button type="button" data-borrar="${r.id}" aria-label="Borrar registro">✕</button></span></div>`;
        }).join('');
        const campo = (cls, ph, val) => `<input type="number" min="1" inputmode="numeric" class="pc-in pc-num ${cls}" placeholder="${ph}" aria-label="${ph}" value="${val || ''}">`;
        return `<article class="pc-mesa" data-m="${m.id}">
            <div class="pc-fila" style="margin-top:0"><b>Mesa ${esc(m.num)}</b><span class="pc-peq">${esc(m.quien)}</span><b data-ritmo="${m.id}" style="color:#2c6d4d;font-size:18px"></b>
                <select class="pc-in f-var" aria-label="Variedad que procesa">${opciones(variedades, m.variedad)}</select><button type="button" class="pc-b" data-mesa="editar">Editar mesa</button><button type="button" class="pc-b pel" data-mesa="quitar">Quitar mesa</button></div>
            <div class="pc-lados">
                <div class="pc-lado"><h4>Entrada de tabacos</h4>
                    <div class="pc-fila">${campo('f-tab', 'Tabacos')}${campo('f-tpt', 'Tallos c/u', /freedom/i.test(m.variedad) ? 40 : 25)}<button type="button" class="pc-b pri" data-add="e">Agregar tabacos</button></div></div>
                <div class="pc-lado"><h4>Salida de la mesa</h4>
                    <div class="pc-fila">${campo('f-ram', 'Ramos')}<span class="pc-peq">de ${TALLOS_RAMO} tallos</span><button type="button" class="pc-b pri" data-add="r">Registrar ramos</button></div>
                    <div class="pc-fila">${campo('f-nal', 'Tallos')}<select class="pc-in f-causa" aria-label="Causa">${opciones(CAUSAS)}</select><button type="button" class="pc-b" data-add="n">Registrar nacional</button></div></div>
            </div>
            <p class="pc-peq" style="margin:8px 0">${resumen(sumar(m.reg))}</p><div style="max-height:170px;overflow-y:auto">${ult}</div>
        </article>`;
    }

    // Promedio por mesa en un día: tallos procesados (ramos + nacional) / horas con la mesa activa
    const inicioMs = (p, m) => (m && m.desde) || p.desde || new Date(`${p.fecha}T${p.inicio}`).getTime() || null;
    const porHora = (tallos, desde, hasta) => desde && hasta ? Math.round(tallos / (Math.max(hasta - desde, 60000) / 3600000)) : null;
    const textoRitmo = (t, desde, hasta) => porHora(t.enRamos, desde, hasta) === null ? 'Sin hora de inicio' : `Ramos ${num(porHora(t.enRamos, desde, hasta))} tallos/hora, nacional ${num(porHora(t.nal, desde, hasta))} tallos/hora${hasta - desde < 300000 ? ' (preliminar)' : ''}`;
    function actualizarRitmos() {
        const p = activo();
        if (b.dataset.cli) return pdfCliente(procesos.find(x => x.id === b.dataset.cli));
        if (b.dataset.pdf) return pdf(procesos.find(x => x.id === b.dataset.pdf));
        if (!p) return;
        for (const el of document.querySelectorAll('[data-ritmo]')) {
            const m = p.mesas.find(x => x.id === el.dataset.ritmo), t = sumar(m.reg);
            el.textContent = textoRitmo(t, inicioMs(p, m), p.fin ? p.hasta : Date.now());
        }
        const t = sumar(p.mesas.flatMap(m => m.reg));
        $('pc-ritmo').textContent = 'Promedio del proceso: ' + textoRitmo(t, inicioMs(p), p.fin ? p.hasta : Date.now());
    }

    function porMesa(lista) {
        const mesas = {};
        for (const p of lista) for (const m of p.mesas) {
            const x = mesas[m.num] || (mesas[m.num] = { num: m.num, tallos: 0, ramos: 0, nal: 0, ms: 0 });
            const t = sumar(m.reg), hechos = t.enRamos + t.nal;
            const desde = inicioMs(p, m), hasta = p.fin ? p.hasta : Date.now();
            x.tallos += hechos;
            if (desde && hasta) { x.ms += hasta - desde; x.ramos += t.enRamos; x.nal += t.nal; }
        }
        return Object.values(mesas).sort((a, b) => a.num - b.num)
            .map(x => { const r = n => x.ms ? Math.round(n / (Math.max(x.ms, 60000) / 3600000)) : null; return { ...x, horaRamos: r(x.ramos), horaNal: r(x.nal) }; })
            .sort((a, b) => (b.horaRamos || 0) - (a.horaRamos || 0));
    }
    function grafico() {
        const datos = porMesa(procesos.filter(p => p.fecha === D.hoy()));
        if (!datos.length) return '';
        const max = Math.max(1, ...datos.map(d => Math.max(d.horaRamos || 0, d.horaNal || 0)));
        const barra = (v, color) => `<div style="background:#eef3ef;border-radius:4px;height:11px;margin:2px 0"><div style="width:${(v || 0) / max * 100}%;height:100%;border-radius:4px;background:${color}"></div></div>`;
        const filas = datos.map((d, i) => `<div style="display:grid;grid-template-columns:70px 1fr 190px;gap:10px;align-items:center;margin-top:10px;font-size:13px">
            <b>Mesa ${esc(d.num)}${i === 0 && d.horaRamos > 0 ? '<br><small style="color:#2c6d4d">Mejor</small>' : ''}</b>
            <div>${barra(d.horaRamos, '#2c6d4d')}${barra(d.horaNal, '#bc4155')}</div>
            <span>${d.horaRamos === null ? 'Sin hora de inicio' : `<b style="color:#2c6d4d">Ramos ${num(d.horaRamos)}/hora</b><br><b style="color:#a3304a">Nacional ${num(d.horaNal)}/hora</b>`}<br>${num(d.tallos)} tallos${d.ms < 300000 ? ' (preliminar)' : ''}</span></div>`).join('');
        return `<div class="pc-mesa"><b>Rendimiento de hoy por mesa</b><div class="pc-peq">Tallos por hora en ramos (verde) y en nacional (rojo). Total del día: ${num(datos.reduce((s, d) => s + d.tallos, 0))} tallos procesados.</div>${filas}</div>`;
    }

    // Logo de public/img: se prueba cada extensión hasta encontrarlo
    let logoPdf = null;
    (function cargarLogo(rutas) {
        if (!rutas.length) return;
        const img = new Image();
        img.onload = () => {
            const prop = img.naturalWidth / img.naturalHeight || 2.2;
            const c = document.createElement('canvas');
            c.width = 600; c.height = Math.round(600 / prop);
            c.getContext('2d').drawImage(img, 0, 0, c.width, c.height);
            logoPdf = { url: c.toDataURL('image/png'), prop };
        };
        img.onerror = () => cargarLogo(rutas.slice(1));
        img.src = rutas[0];
    })(['png', 'svg', 'jpg', 'jpeg', 'webp', 'PNG', 'JPG'].map(x => 'img/logo.' + x));

    // Informe para el cliente, con el estilo de la remisión. Uno por proceso, con su código.
    function pdfCliente(p) {
        if (!p.codigo) { alert('Este informe aún no tiene código: falta señal con el servidor. Descárgalo desde el historial cuando vuelva.'); return; }
        if (!window.jspdf) { alert('No cargó el generador de PDF. Revisa la conexión y recarga la página.'); return; }
        const lista = [p];
        const regs = lista.flatMap(x => x.mesas.flatMap(m => m.reg));
        const doc = new window.jspdf.jsPDF({ format: 'letter' });
        const ancho = doc.internal.pageSize.getWidth(), der = ancho - 12;
        const verde = [22, 56, 39], gris = [107, 114, 128], negro = [17, 24, 39];
        const texto = (t, x, y, tam, color, negrita, opc) => {
            doc.setFontSize(tam); doc.setTextColor(...color); doc.setFont('helvetica', negrita ? 'bold' : 'normal'); doc.text(String(t), x, y, opc);
        };
        let x = 12;
        if (logoPdf) {
            const w = Math.min(48, 22 * logoPdf.prop);
            doc.addImage(logoPdf.url, 'PNG', 12, 10, w, w / logoPdf.prop);
            x = 17 + w;
        } else if (!confirm('No se encontró el logo en img/logo. ¿Descargar el informe sin logo?')) return;
        texto('JC Flowers S.A.S', x, 22, 13, negro, true);
        texto('INFORME DE POSTCOSECHA', der, 15, 8, gris, true, { align: 'right' });
        texto(p.codigo, der, 24, 20, verde, true, { align: 'right' });
        texto(fechaCO(p.fecha), der, 31, 9, gris, false, { align: 'right' });
        doc.setDrawColor(...verde); doc.setLineWidth(1); doc.line(12, 36, der, 36);

        const t = sumar(regs);
        const caja = (x0, titulo, filas) => {
            doc.setDrawColor(209, 213, 219); doc.setLineWidth(0.2); doc.roundedRect(x0, 41, 93, 33, 2, 2);
            texto(titulo, x0 + 4, 47, 8, gris, true);
            filas.forEach(([k, v], i) => { texto(k, x0 + 4, 54 + i * 5.5, 9, gris); texto(v, x0 + 34, 54 + i * 5.5, 9, negro, true); });
        };
        caja(12, 'CLIENTE', [['Nombre', p.cliente.slice(0, 30)], ['Dirección', (clientes.find(c => c.nombre === p.cliente)?.direccion || '-').slice(0, 30)], ['Horario', lista.map(x => `${x.inicio} a ${x.fin}`).join(', ').slice(0, 30)]]);
        caja(der - 93, 'RESUMEN', [['Tallos recibidos', num(t.ent)], ['Ramos de ' + TALLOS_RAMO, num(t.ramos)], ['Nacional', num(t.nal)]]);

        let y = 80;
        const tabla = (head, body, foot) => {
            doc.autoTable({
                startY: y, margin: { left: 12, right: 12 }, theme: 'plain', head: [head], body, foot: foot ? [foot] : undefined, showFoot: 'lastPage',
                styles: { fontSize: 9, cellPadding: 2.6 }, headStyles: { fillColor: verde, textColor: 255 },
                alternateRowStyles: { fillColor: [243, 247, 244] }, footStyles: { textColor: negro, lineColor: verde, lineWidth: { top: 0.5 } },
                didParseCell: d => { if (d.column.index > (head[1] === 'CAUSA' ? 1 : 0)) d.cell.styles.halign = 'right'; }
            });
            y = doc.lastAutoTable.finalY + 6;
        };
        const fila = s => [num(s.ent), num(s.ramos), num(s.enRamos), num(s.nal)];
        const vars = [...new Set(regs.map(r => r.variedad))].sort();
        tabla(['VARIEDAD', 'TALLOS RECIBIDOS', 'RAMOS', 'TALLOS EN RAMOS', 'NACIONAL'], vars.map(v => [v, ...fila(sumar(regs.filter(r => r.variedad === v)))]), ['TOTAL', ...fila(t)]);
        const nal = {};
        regs.filter(r => r.t === 'n').forEach(r => { const k = r.variedad + '|' + r.causa; nal[k] = (nal[k] || 0) + r.cant; });
        if (t.nal) tabla(['VARIEDAD', 'CAUSA', 'TALLOS'], Object.keys(nal).sort().map(k => [...k.split('|'), num(nal[k])]));

        if (y > 235) { doc.addPage(); y = 20; }
        y += 22;
        doc.setDrawColor(...verde); doc.setLineWidth(0.3);
        ['Entregado por', 'Revisado por', 'Recibido (cliente)'].forEach((n, i) => { const x0 = 12 + i * 66; doc.line(x0, y, x0 + 58, y); texto(n, x0, y + 5, 8, gris); });
        doc.save(`${p.codigo}-informe-${p.cliente.replace(/[^\p{L}\p{N}]+/gu, '-')}-${p.fecha}.pdf`);
    }

    function pintar() {
        const p = activo();
        if (!p) {
            const hist = procesos.filter(h => h.fin).reverse().map(h => `<div class="pc-mesa pc-fila"><span><b>${h.codigo || 'Sin código'}</b> <b>${esc(h.cliente)}</b> <span class="pc-peq">${fechaCO(h.fecha)}, ${h.inicio} a ${h.fin}</span></span><button type="button" class="pc-b" data-cli="${h.id}">PDF para cliente</button><button type="button" class="pc-b" data-pdf="${h.id}">Informe interno</button><button type="button" class="pc-b" data-editar="${h.id}">Editar</button><button type="button" class="pc-b pel" data-eliminar="${h.id}">Eliminar</button></div>`).join('');
            $('pc-vista').innerHTML = panelClientes() + `<div class="pc-mesa"><b>Iniciar proceso</b>
                <div class="pc-fila"><select id="pc-origen" class="pc-in" aria-label="Cliente o finca">${listaClientes()}</select>
                <button type="button" class="pc-b pri" id="pc-iniciar">Iniciar proceso</button></div></div>${hist}<div id="pc-graf">${grafico()}</div>`;
            return;
        }
        $('pc-vista').innerHTML = panelClientes() + `<div class="pc-mesa"><div class="pc-fila" style="margin-top:0"><b>${p.codigo || 'Sin código'}</b><select id="pc-cambiar" class="pc-in" aria-label="Cliente">${listaClientes(p.cliente)}</select><span class="pc-peq">Iniciado el ${fechaCO(p.fecha)} a las ${p.inicio}</span>
            ${p.editando ? '<button type="button" class="pc-b pri" id="pc-listo">Terminar edición</button>' : '<button type="button" class="pc-b pri" id="pc-fin">Finalizar proceso</button>'}<button type="button" class="pc-b pel" data-eliminar="${p.id}">Eliminar proceso</button></div>
            <p class="pc-peq" id="pc-total" style="margin-top:8px"></p><b id="pc-ritmo" style="display:block;color:#2c6d4d;font-size:18px"></b>
            <div class="pc-fila"><input id="pc-mesa" type="number" min="1" inputmode="numeric" class="pc-in pc-num" placeholder="Mesa" aria-label="Número de mesa">
            <input id="pc-quien" class="pc-in" placeholder="Boncheadora (opcional)" aria-label="Boncheadora">
            <button type="button" class="pc-b pri" id="pc-activar">Activar mesa</button></div></div>
            <div id="pc-mesas">${p.mesas.map(tarjeta).join('')}</div><div id="pc-graf">${grafico()}</div>`;
        total();
    }
    const total = () => { $('pc-total').innerHTML = 'Total: ' + resumen(sumar(activo().mesas.flatMap(m => m.reg))); $('pc-graf').innerHTML = grafico(); actualizarRitmos(); };
    setInterval(() => { if ($('pc-graf')) $('pc-graf').innerHTML = grafico(); actualizarRitmos(); }, 30000);

    function pdf(p) {
        if (!p.codigo) { alert('Este informe aún no tiene código: falta señal con el servidor.'); return; }
        if (!window.jspdf) { alert('No cargó el generador de PDF. Revisa la conexión y recarga la página.'); return; }
        const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
        const regs = p.mesas.flatMap(m => m.reg);
        doc.setFontSize(15); doc.text(`JC Flowers - Informe de postcosecha ${p.codigo}`, 14, 15);
        doc.setFontSize(10); doc.text(`${p.cliente}   |   ${fechaCO(p.fecha)} ${p.inicio}  a  ${fechaCO(p.fechaFin || p.fecha)} ${p.fin}`, 14, 22);
        let y = 27;
        const tabla = (head, body, foot) => {
            doc.autoTable({ startY: y, head: [head], body, foot: foot ? [foot] : undefined, showFoot: 'lastPage', styles: { fontSize: 8 }, headStyles: { fillColor: [22, 56, 39] }, footStyles: { fillColor: [195, 240, 200], textColor: 20 } });
            y = doc.lastAutoTable.finalY + 6;
        };
        const cols = ['Tabacos', 'Tallos entrados', 'Ramos', 'Tallos en ramos', 'Nacional', '% Nacional', 'Saldo'];
        const celdas = t => [t.tab, t.ent, t.ramos, t.enRamos, t.nal, t.ent ? (t.nal / t.ent * 100).toFixed(1) + '%' : '-', t.saldo];
        const vars = [...new Set(regs.map(r => r.variedad))].sort();
        tabla(['Variedad', ...cols], vars.map(v => [v, ...celdas(sumar(regs.filter(r => r.variedad === v)))]), ['Total general', ...celdas(sumar(regs))]);
        tabla(['Mesa', ...cols], p.mesas.map(m => [`${m.num} ${m.quien}`, ...celdas(sumar(m.reg))]));
        const nal = {};
        regs.filter(r => r.t === 'n').forEach(r => { const k = r.variedad + '|' + r.causa; nal[k] = (nal[k] || 0) + r.cant; });
        if (Object.keys(nal).length) tabla(['Variedad', 'Causa de nacional', 'Tallos'], Object.keys(nal).sort().map(k => [...k.split('|'), nal[k]]));
        const nombre = p.cliente.replace(/[^\p{L}\p{N}]+/gu, '-');
        doc.save(`${p.codigo}-interno-${nombre}-${p.fecha}.pdf`);
    }

    $('pc-vista').addEventListener('change', e => {
        if (e.target.id === 'pc-cambiar') { activo().cliente = e.target.value; guardar(); }
        if (e.target.classList.contains('f-var')) {
            const card = e.target.closest('[data-m]');
            const mesa = activo() && activo().mesas.find(m => m.id === card.dataset.m);
            if (!mesa) return pintar();
            mesa.variedad = e.target.value;
            guardar();
            card.querySelector('.f-tpt').value = /freedom/i.test(e.target.value) ? 40 : 25;
        }
    });

    $('pc-vista').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        let p = activo();
        if (b.dataset.eliminar) {
            const x = procesos.find(h => h.id === b.dataset.eliminar);
            if (!confirm(`¿Eliminar el proceso de ${x.cliente} del ${fechaCO(x.fecha)}?`)) return;
            if ((prompt('Esto no se puede deshacer. Escribe ELIMINAR para confirmar.') || '').trim().toUpperCase() !== 'ELIMINAR') { alert('No se eliminó el proceso.'); return; }
            return eliminar(x);
        }
        if (b.dataset.editar) { procesos.find(h => h.id === b.dataset.editar).editando = true; guardar(); return pintar(); }
        if (b.id === 'pc-listo') { delete p.editando; guardar(); return pintar(); }
        if (b.id === 'pc-vercli') { verClientes = !verClientes; return pintar(); }
        if (b.id === 'cl-guardar') {
            const nombre = $('cl-nombre').value.trim(), direccion = $('cl-dir').value.trim();
            if (!nombre || nombre.toLowerCase() === 'finca propia') { alert('Escribe el nombre del cliente.'); return; }
            guardarCliente(nombre, direccion).then(() => { document.activeElement.blur(); $('cl-nombre').value = ''; cargarClientes(); })
                .catch(() => alert('No se pudo guardar el cliente. Revisa la señal y tu permiso en Clientes.'));
            return;
        }
        if (b.id === 'pc-iniciar') {
            const cliente = $('pc-origen').value;
            procesos.push({ id: nuevoId(), codigo: '', cliente, fecha: D.hoy(), inicio: D.ahora(), desde: Date.now(), fin: '', mesas: [] });
            guardar(); return pintar();
        }
        if (b.dataset.cli) return pdfCliente(procesos.find(x => x.id === b.dataset.cli));
        if (b.dataset.pdf) return pdf(procesos.find(x => x.id === b.dataset.pdf));
        if (!p) return;
        if (b.id === 'pc-activar') {
            const n = $('pc-mesa').value;
            if (!n || p.mesas.some(m => m.num === n)) { alert('Escribe un número de mesa que no esté activa.'); return; }
            const m = { id: nuevoId(), num: n, quien: $('pc-quien').value.trim(), variedad: variedades[0], desde: p.fin ? p.desde : Date.now(), reg: [] };
            p.mesas.push(m); guardar();
            $('pc-mesas').insertAdjacentHTML('beforeend', tarjeta(m));
            $('pc-mesa').value = $('pc-quien').value = '';
            total();
            return;
        }
        if (b.id === 'pc-fin') {
            const t = sumar(p.mesas.flatMap(m => m.reg));
            if (!p.mesas.some(m => m.reg.length)) {
                if (confirm('El proceso no tiene registros. ¿Descartarlo?')) eliminar(p);
                return;
            }
            if (!confirm(`¿Finalizar el proceso de ${p.cliente}?` + (t.saldo ? `\nAtención: el saldo es de ${t.saldo} tallos.` : ''))) return;
            p.fin = D.ahora(); p.fechaFin = D.hoy(); p.hasta = Date.now(); guardar(); pintar();
            return sincronizar().then(() => pdfCliente(procesos.find(x => x.id === p.id) || p));
        }
        const card = b.closest('[data-m]');
        if (!card) return;
        const m = p.mesas.find(x => x.id === card.dataset.m);
        if (!m) return pintar();
        if (b.dataset.mesa === 'quitar') {
            if (!confirm(`¿Quitar la mesa ${m.num} y sus ${m.reg.length} registros?`)) return;
            p.mesas = p.mesas.filter(x => x !== m); guardar(); card.remove(); return total();
        }
        if (b.dataset.mesa === 'editar') {
            const n = (prompt('Número de mesa', m.num) || '').trim();
            if (!n) return;
            if (!/^[1-9]\d*$/.test(n) || p.mesas.some(x => x !== m && x.num === n)) { alert('Ese número no es válido o ya está en otra mesa.'); return; }
            const quien = prompt('Boncheadora', m.quien);
            m.num = n; if (quien !== null) m.quien = quien.trim();
        } else if (b.dataset.ed) {
            const r = m.reg.find(x => x.id === b.dataset.ed);
            const txt = prompt(r.t === 'e' ? 'Cantidad de tabacos' : r.t === 'r' ? 'Cantidad de ramos' : 'Tallos de nacional', r.cant);
            if (txt === null) return;
            const n = Number(txt);
            if (!Number.isInteger(n) || n < 1) { alert('Escribe una cantidad entera mayor que cero.'); return; }
            r.cant = n;
        } else if (b.dataset.borrar) {
            if (!confirm('¿Borrar este registro?')) return;
            m.reg = m.reg.filter(r => r.id !== b.dataset.borrar);
        } else if (b.dataset.add) {
            const t = b.dataset.add, v = c => Number(card.querySelector(c).value);
            const cant = v(t === 'e' ? '.f-tab' : t === 'r' ? '.f-ram' : '.f-nal');
            const tpu = t === 'n' ? 1 : t === 'r' ? TALLOS_RAMO : v('.f-tpt');
            if (!Number.isInteger(cant) || cant < 1 || !Number.isInteger(tpu) || tpu < 1) { alert('Escribe cantidades enteras mayores que cero.'); return; }
            m.reg.push({ id: nuevoId(), t, variedad: m.variedad, cant, tpu, causa: t === 'n' ? card.querySelector('.f-causa').value : '', hora: D.ahora() });
        } else return;
        guardar();
        card.outerHTML = tarjeta(m);
        total();
    });

    (async () => {
        try {
            const l = typeof obtenerListasConfiguracion === 'function' ? await obtenerListasConfiguracion() : {};
            if (l.variedades && l.variedades.length) variedades = l.variedades;
        } catch (e) { /* se usa la lista base */ }
        pintar();
        sincronizar();
        cargarClientes();
        setInterval(sincronizar, 15000);
    })();
})();
