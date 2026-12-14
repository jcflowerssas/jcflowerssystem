// Cálculo de STOCK por estiba, variedad y grado. Es el ÚNICO lugar donde se calcula:
// lo usan el navegador (window.STOCK: Estibas, Salidas y Clientes) y el servidor (require),
// así las pantallas y la validación del servidor nunca dan números distintos.
(function (raiz) {
    const SIN_UBICACION = 'Sin ubicación', SIN_GRADO = 'Sin grado', GENERAL = 'General';

    function cantidades(i) {
        const tabacos = Math.abs(Number(i.tabacos) || 0);
        return { tabacos, tallos: Math.abs(Number(i.totalTallos) || (tabacos * Number(i.tallosPorTabaco || 40)) || 0) };
    }

    const claveLinea = (variedad, grado) => (variedad || GENERAL) + '|' + (grado || SIN_GRADO);

    // Devuelve { [estiba]: { ['variedad|grado']: { variedad, grado, tabacos, tallos, bloques:Set } } }
    // Las entradas suman a su línea. Una salida resta de su línea EXACTA (estiba + variedad + grado).
    // Solo si esa línea no existe (salidas antiguas que no traen el mismo grado) se descuenta de otra
    // línea de la misma variedad que aún tenga producto; así el histórico no cambia.
    function calcular(entradas, salidas) {
        const est = {};
        (entradas || []).forEach(e => {
            const u = e.ubicacion || SIN_UBICACION;
            est[u] = est[u] || {};
            const k = claveLinea(e.variedad, e.grado);
            const l = est[u][k] = est[u][k] || { variedad: e.variedad || GENERAL, grado: e.grado || SIN_GRADO, tabacos: 0, tallos: 0, bloques: new Set() };
            const c = cantidades(e);
            l.tabacos += c.tabacos; l.tallos += c.tallos;
            if (e.bloque) l.bloques.add(e.bloque);
        });
        (salidas || []).forEach(s => {
            const u = est[s.ubicacion || SIN_UBICACION];
            if (!u) return;
            const l = u[claveLinea(s.variedad, s.grado)] || Object.values(u).find(x => x.variedad === s.variedad && x.tallos > 0);
            if (!l) return;
            const c = cantidades(s);
            l.tabacos = Math.max(0, l.tabacos - c.tabacos);
            l.tallos = Math.max(0, l.tallos - c.tallos);
        });
        return est;
    }

    // Tallos por tabaco más probable de una línea (25, 40 o 50)
    const tptDe = l => {
        const p = l.tabacos > 0 ? Math.round(l.tallos / l.tabacos) : 40;
        return [25, 40, 50].includes(p) ? p : 40;
    };

    const nf = n => Math.round(Number(n) || 0).toLocaleString('es-CO');

    // Revisa que lo que se quiere sacar exista en la línea EXACTA (se suman las líneas repetidas).
    // lineas: [{ ubicacion, variedad, grado, tabacos, totalTallos | tallosPorTabaco }]
    // Devuelve null si todo está bien, o { mensaje, ubicacion, variedad, grado, disponibleTabacos, disponibleTallos }.
    function validar(stock, lineas) {
        const pedido = new Map();
        for (const l of lineas || []) {
            const c = cantidades(l);
            const ub = l.ubicacion || SIN_UBICACION, k = claveLinea(l.variedad, l.grado);
            const p = pedido.get(ub + '||' + k) || { ub, k, variedad: l.variedad || GENERAL, grado: l.grado || SIN_GRADO, tabacos: 0, tallos: 0 };
            p.tabacos += c.tabacos; p.tallos += c.tallos;
            pedido.set(ub + '||' + k, p);
        }
        for (const p of pedido.values()) {
            const linea = (stock[p.ub] || {})[p.k];
            const dT = linea ? linea.tabacos : 0, dL = linea ? linea.tallos : 0;
            if (!linea || p.tabacos > dT || p.tallos > dL) {
                return {
                    mensaje: `No hay suficiente ${p.variedad} (${p.grado}) en ${p.ub}. Disponible: ${nf(dT)} tabacos, ${nf(dL)} tallos.`,
                    ubicacion: p.ub, variedad: p.variedad, grado: p.grado, disponibleTabacos: dT, disponibleTallos: dL
                };
            }
        }
        return null;
    }

    raiz.STOCK = { cantidades, claveLinea, calcular, tptDe, validar };
    if (typeof module !== 'undefined') module.exports = raiz.STOCK;
})(typeof window !== 'undefined' ? window : globalThis);
