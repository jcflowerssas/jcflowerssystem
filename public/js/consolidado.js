// Consolidado: una fila por variedad + grado, con el total general arriba y las estibas donde está.
// Lo dibuja inventario.js llamando renderConsolidado(stock) con el resultado de STOCK.calcular.
(function () {
    const esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
    const nf = n => Math.round(Number(n) || 0).toLocaleString('es-CO');
    const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
    const ordenGrado = g => { const t = norm(g); return t.includes('50') ? 0 : t.includes('40') ? 1 : 2; };

    window.renderConsolidado = function (stock) {
        const cont = document.getElementById('consolidado');
        if (!cont) return;

        const filas = new Map();
        for (const [estiba, lineas] of Object.entries(stock || {})) {
            for (const l of Object.values(lineas || {})) {
                if (!(Number(l.tallos) > 0)) continue;
                const clave = `${l.variedad}||${l.grado}`;
                if (!filas.has(clave)) filas.set(clave, { variedad: l.variedad, grado: l.grado, tabacos: 0, tallos: 0, estibas: {} });
                const f = filas.get(clave);
                f.tabacos += Number(l.tabacos) || 0;
                f.tallos += Number(l.tallos) || 0;
                f.estibas[estiba] = (f.estibas[estiba] || 0) + (Number(l.tabacos) || 0);
            }
        }

        const lista = [...filas.values()].sort((a, b) =>
            String(a.variedad).localeCompare(String(b.variedad), 'es') || ordenGrado(a.grado) - ordenGrado(b.grado));
        const totalTabacos = lista.reduce((s, f) => s + f.tabacos, 0);
        const totalTallos = lista.reduce((s, f) => s + f.tallos, 0);

        const cuerpo = lista.length ? lista.map(f => {
            const chips = Object.entries(f.estibas).sort((a, b) => b[1] - a[1]).map(([e, t]) =>
                `<span class="inline-block px-2 py-0.5 mr-1 mb-1 rounded text-xs font-semibold bg-blue-50 text-blue-800">${esc(e)}: ${nf(t)}</span>`).join('');
            return `<tr class="border-b text-sm text-slate-700 align-top">
                <td class="p-3 font-bold text-slate-800">${esc(f.variedad)}</td>
                <td class="p-3">${esc(f.grado)}</td>
                <td class="p-3 font-semibold text-right">${nf(f.tabacos)}</td>
                <td class="p-3 font-extrabold text-emerald-900 text-right">${nf(f.tallos)}</td>
                <td class="p-3">${chips}</td>
            </tr>`;
        }).join('') : `<tr><td colspan="5" class="p-4 text-center text-gray-400 italic">No hay producto en inventario.</td></tr>`;

        cont.innerHTML = `
        <div class="bg-white rounded-2xl shadow-sm border border-slate-200 overflow-hidden">
            <div class="p-4 flex flex-wrap items-baseline justify-between gap-2 border-b">
                <h2 class="text-lg font-bold text-slate-800">Consolidado por variedad y grado</h2>
                <p class="text-sm text-slate-600">Total general: <b class="text-slate-900">${nf(totalTabacos)}</b> tabacos · <b class="text-slate-900">${nf(totalTallos)}</b> tallos</p>
            </div>
            <div class="overflow-x-auto">
                <table class="w-full text-left border-collapse">
                    <thead><tr class="bg-slate-100 text-slate-700 text-xs uppercase font-bold tracking-wider border-b">
                        <th class="p-3">Variedad</th><th class="p-3">Grado</th>
                        <th class="p-3 text-right">Tabacos</th><th class="p-3 text-right">Tallos</th><th class="p-3">Estibas (tabacos)</th>
                    </tr></thead>
                    <tbody>${cuerpo}</tbody>
                </table>
            </div>
        </div>`;
    };
})();
