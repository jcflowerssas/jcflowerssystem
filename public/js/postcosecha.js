// Postcosecha: procesos por cliente o finca, mesas de boncheo, ramos, nacional e informe PDF.
(function () {
    const D = window.DATOS, esc = D.esc, num = D.num;
    const $ = id => document.getElementById(id);
    const CLAVE = 'jc_postcosecha';
    const CAUSAS = ['Abierto', 'Afidos', 'Araña', 'Azulamiento', 'Botritis', 'C. Deforme', 'C. Pequeña', 'Clorosis', 'Corte cerrado', 'Cuello de ganso', 'Daño mecánico', 'Descabece', 'Deshidratación', 'Follaje amarillo', 'M. Polvoso', 'M. Velloso', 'Necrótico', 'Pétalo cobrizo', 'T. Corto', 'T. Débil', 'T. Torcido', 'Thrips', 'Trozador', 'Otros'];
    let variedades = ['Deep Purple', 'Freedom', 'Frutteto', 'High Bonita', 'Mondial', 'Moody Blues', 'New Face', 'Pink Floyd', 'Vendela', 'Summer Romance', 'Ligh House'];

    // Guardado en este equipo (cambiar estas dos funciones para usar el servidor)
    let procesos = [];
    try { procesos = JSON.parse(localStorage.getItem(CLAVE)) || []; } catch (e) { alert('No se pudieron leer los procesos guardados.'); }
    function guardar() {
        try { localStorage.setItem(CLAVE, JSON.stringify(procesos)); } catch (e) { alert('No se pudo guardar en este equipo. Descarga el PDF antes de cerrar la página.'); }
    }

    const activo = () => procesos.find(p => !p.fin);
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
        const ult = m.reg.slice(-6).reverse().map(r => {
            const que = r.t === 'e' ? `${r.cant} tabacos × ${r.tpu}` : r.t === 'r' ? `${r.cant} ramos × ${r.tpu}` : `${r.cant} nacional, ${r.causa}`;
            return `<div class="pc-reg"><span>${esc(r.hora)}, ${esc(r.variedad)}: ${esc(que)}</span><button type="button" data-borrar="${r.id}" aria-label="Borrar registro">✕</button></div>`;
        }).join('');
        const campo = (cls, ph, val) => `<input type="number" min="1" inputmode="numeric" class="pc-in pc-num ${cls}" placeholder="${ph}" aria-label="${ph}" value="${val || ''}">`;
        return `<article class="pc-mesa" data-m="${m.id}">
            <div class="pc-fila" style="margin-top:0"><b>Mesa ${esc(m.num)}</b><span class="pc-peq">${esc(m.quien)}</span>
                <select class="pc-in f-var" aria-label="Variedad que procesa">${opciones(variedades, m.variedad)}</select></div>
            <div class="pc-lados">
                <div class="pc-lado"><h4>Entrada de tabacos</h4>
                    <div class="pc-fila">${campo('f-tab', 'Tabacos')}${campo('f-tpt', 'Tallos c/u', /freedom/i.test(m.variedad) ? 40 : 25)}<button type="button" class="pc-b pri" data-add="e">Agregar tabacos</button></div></div>
                <div class="pc-lado"><h4>Salida de la mesa</h4>
                    <div class="pc-fila">${campo('f-ram', 'Ramos')}${campo('f-tpr', 'Tallos c/u', m.tpr || 25)}<button type="button" class="pc-b pri" data-add="r">Registrar ramos</button></div>
                    <div class="pc-fila">${campo('f-nal', 'Tallos')}<select class="pc-in f-causa" aria-label="Causa">${opciones(CAUSAS)}</select><button type="button" class="pc-b" data-add="n">Registrar nacional</button></div></div>
            </div>
            <p class="pc-peq" style="margin:8px 0">${resumen(sumar(m.reg))}</p>${ult}
        </article>`;
    }

    function pintar() {
        const p = activo();
        if (!p) {
            const hist = procesos.slice().reverse().map(h => `<div class="pc-mesa pc-fila"><span><b>${esc(h.cliente)}</b> <span class="pc-peq">${fechaCO(h.fecha)}, ${h.inicio} a ${h.fin}</span></span><button type="button" class="pc-b" data-pdf="${h.id}">Descargar PDF</button></div>`).join('');
            $('pc-vista').innerHTML = `<div class="pc-mesa"><b>Iniciar proceso</b>
                <div class="pc-fila"><select id="pc-origen" class="pc-in" aria-label="Origen"><option value="finca">Finca propia</option><option value="cliente">Cliente</option></select>
                <input id="pc-cliente" class="pc-in" placeholder="Nombre del cliente" aria-label="Nombre del cliente" hidden>
                <button type="button" class="pc-b pri" id="pc-iniciar">Iniciar proceso</button></div></div>${hist}`;
            return;
        }
        $('pc-vista').innerHTML = `<div class="pc-mesa"><div class="pc-fila" style="margin-top:0"><b>${esc(p.cliente)}</b><span class="pc-peq">Iniciado el ${fechaCO(p.fecha)} a las ${p.inicio}</span>
            <button type="button" class="pc-b pel" id="pc-fin">Finalizar proceso</button></div>
            <p class="pc-peq" id="pc-total" style="margin-top:8px"></p>
            <div class="pc-fila"><input id="pc-mesa" type="number" min="1" inputmode="numeric" class="pc-in pc-num" placeholder="Mesa" aria-label="Número de mesa">
            <input id="pc-quien" class="pc-in" placeholder="Boncheadora (opcional)" aria-label="Boncheadora">
            <button type="button" class="pc-b pri" id="pc-activar">Activar mesa</button></div></div>
            <div id="pc-mesas">${p.mesas.map(tarjeta).join('')}</div>`;
        total();
    }
    const total = () => { $('pc-total').innerHTML = 'Total: ' + resumen(sumar(activo().mesas.flatMap(m => m.reg))); };

    function pdf(p) {
        if (!window.jspdf) { alert('No cargó el generador de PDF. Revisa la conexión y recarga la página.'); return; }
        const doc = new window.jspdf.jsPDF({ orientation: 'landscape' });
        const regs = p.mesas.flatMap(m => m.reg);
        doc.setFontSize(15); doc.text('JC Flowers - Informe de postcosecha', 14, 15);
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
        doc.save(`postcosecha-${nombre}-${p.fecha}.pdf`);
    }

    $('pc-vista').addEventListener('change', e => {
        if (e.target.id === 'pc-origen') $('pc-cliente').hidden = e.target.value !== 'cliente';
        if (e.target.classList.contains('f-var')) {
            const card = e.target.closest('[data-m]');
            activo().mesas.find(m => m.id === card.dataset.m).variedad = e.target.value;
            guardar();
            card.querySelector('.f-tpt').value = /freedom/i.test(e.target.value) ? 40 : 25;
        }
    });

    $('pc-vista').addEventListener('click', e => {
        const b = e.target.closest('button');
        if (!b) return;
        let p = activo();
        if (b.dataset.pdf) return pdf(procesos.find(x => x.id === b.dataset.pdf));
        if (b.id === 'pc-iniciar') {
            const cliente = $('pc-origen').value === 'finca' ? 'Finca propia' : $('pc-cliente').value.trim();
            if (!cliente) { alert('Escribe el nombre del cliente.'); return; }
            procesos.push({ id: nuevoId(), cliente, fecha: D.hoy(), inicio: D.ahora(), fin: '', mesas: [] });
            guardar(); return pintar();
        }
        if (!p) return;
        if (b.id === 'pc-activar') {
            const n = $('pc-mesa').value;
            if (!n || p.mesas.some(m => m.num === n)) { alert('Escribe un número de mesa que no esté activa.'); return; }
            const m = { id: nuevoId(), num: n, quien: $('pc-quien').value.trim(), variedad: variedades[0], reg: [] };
            p.mesas.push(m); guardar();
            $('pc-mesas').insertAdjacentHTML('beforeend', tarjeta(m));
            $('pc-mesa').value = $('pc-quien').value = '';
            return;
        }
        if (b.id === 'pc-fin') {
            const t = sumar(p.mesas.flatMap(m => m.reg));
            if (!p.mesas.some(m => m.reg.length)) {
                if (confirm('El proceso no tiene registros. ¿Descartarlo?')) { procesos = procesos.filter(x => x !== p); guardar(); pintar(); }
                return;
            }
            if (!confirm(`¿Finalizar el proceso de ${p.cliente}?` + (t.saldo ? `\nAtención: el saldo es de ${t.saldo} tallos.` : ''))) return;
            p.fin = D.ahora(); p.fechaFin = D.hoy(); guardar(); pintar();
            return pdf(p);
        }
        const card = b.closest('[data-m]');
        if (!card) return;
        const m = p.mesas.find(x => x.id === card.dataset.m);
        if (b.dataset.borrar) {
            if (!confirm('¿Borrar este registro?')) return;
            m.reg = m.reg.filter(r => r.id !== b.dataset.borrar);
        } else if (b.dataset.add) {
            const t = b.dataset.add, v = c => Number(card.querySelector(c).value);
            const cant = v(t === 'e' ? '.f-tab' : t === 'r' ? '.f-ram' : '.f-nal');
            const tpu = t === 'n' ? 1 : v(t === 'e' ? '.f-tpt' : '.f-tpr');
            if (!Number.isInteger(cant) || cant < 1 || !Number.isInteger(tpu) || tpu < 1) { alert('Escribe cantidades enteras mayores que cero.'); return; }
            if (t === 'r') m.tpr = tpu;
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
    })();
})();
