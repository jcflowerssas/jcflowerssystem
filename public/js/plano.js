(() => {
const { useState, useEffect, useRef } = React;
const { X, Search, PackagePlus, LogOut, Pencil } = LucideReact;
const MAX = 60, VINO = '#9F1239';
const VARIEDADES = ['Freedom Exportable','Freedom Nacional','Color Exportable','Color Nacional','Devoluciones','Amarillo','Deep Purple','Frutteto','High Bonita','Mondial','New Face','Pink Floyd','Vendela'];
const norm = t => String(t || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim();
/* Plano: los números cuentan desde la puerta derecha. fila 0 = frente (junto a la puerta), columna 0 = la más cercana a esa puerta. */
const LEGADO = /^\s*(?:estiba\s*|e-?)?#?\s*0*(\d+)(?!\d)/i;
const nombreDe = (id, nombres) => (nombres && nombres[id]) || `Estiba ${id}`;
const totalSlots = C => 21 + 3 * (C - 7);
const idSlot = (f, c) => c < 7 ? f * 7 + c + 1 : 21 + (c - 7) * 3 + f + 1;
const anchoSala = C => 101 * C + 93;
const slotDe = (u, plano) => {
  const total = totalSlots(plano.columnas), s = norm(u);
  for (let id = 1; id <= total; id++) if (norm(nombreDe(id, plano.nombres)) === s) return id;
  const m = String(u || '').match(LEGADO), n = m ? +m[1] : 0;
  return n >= 1 && n <= total && !plano.nombres[n] ? n : 0;
};
const nf = n => Number(n || 0).toLocaleString('es-CO');
const esRojo = v => norm(v).includes('freedom');

/* Proyección: x = largo, y = fondo (hacia el frente), z = altura */
const P = (x, y, z = 0) => [0.92 * x + 0.6 * y, -0.36 * x + 0.62 * y - z];
const pts = (...c) => c.map(p => P(...p).join(',')).join(' ');
const Poly = ({ c, ...p }) => <polygon points={pts(...c)} {...p} />;
const Caja = ({ x, y, z, w, d, h, top, izq, frente, stroke = '#8a7350' }) => (
  <g stroke={stroke} strokeWidth=".7" strokeLinejoin="round">
    <Poly c={[[x,y,z],[x,y+d,z],[x,y+d,z+h],[x,y,z+h]]} fill={izq} />
    <Poly c={[[x,y+d,z],[x+w,y+d,z],[x+w,y+d,z+h],[x,y+d,z+h]]} fill={frente} />
    <Poly c={[[x,y,z+h],[x+w,y,z+h],[x+w,y+d,z+h],[x,y+d,z+h]]} fill={top} />
  </g>);


function Estiba({ e, tenue, activa, ...eventos }) {
  const { x, y } = e;
  const cajas = Math.min(12, Math.ceil(e.tabacos / 5));
  const colorDe = i => { let a = 0; const t = (i + .5) / cajas * e.tabacos; return esRojo((e.lineas.find(l => (a += l.tabacos) >= t) || e.lineas[0]).variedad) ? '#dc2626' : '#f59e0b'; };
  return (
    <g role="button" tabIndex="0" aria-label={`${e.nombre}, ${e.tabacos} tabacos`} opacity={tenue ? .22 : 1} className="cursor-pointer focus:outline-none" {...eventos}>
      <Poly c={[[x-9,y-7],[x+79,y-7],[x+79,y+73],[x-9,y+73]]} fill={activa ? '#bbf7d0' : e.tabacos ? '#e3f1e8' : 'transparent'} stroke={activa ? '#163827' : e.tabacos ? '#2c6d4d' : '#fff'} strokeWidth="2.5" />
      <Caja x={x} y={y} z={0} w={70} d={66} h={4} top="#c9a26b" izq="#a67f4d" frente="#b89060" />
      {[0, 14, 28, 42, 56].map(o => <Caja key={o} x={x} y={y+o} z={7} w={70} d={10} h={3} top="#e0bd86" izq="#b08a55" frente="#c49c66" />)}
      {Array.from({ length: cajas }, (_, i) => {
        const col = i % 2, fila = Math.floor(i / 2) % 2, z = 10 + Math.floor(i / 4) * 15;
        return { i, col, fila, z };
      }).sort((a, b) => a.z - b.z || a.fila - b.fila || b.col - a.col).map(c =>
        <Caja key={c.i} x={x + 3 + c.col * 33} y={y + 3 + c.fila * 31} z={c.z} w={31} d={29} h={15} top={colorDe(c.i)} izq="#d9d4c7" frente="#f4f1e8" />)}
    </g>);
}

function Puerta({ x }) {
  const q = (y1, y2, z1, z2, p) => <Poly c={[[x,y1,z1],[x,y2,z1],[x,y2,z2],[x,y1,z2]]} {...p} />;
  const linea = (a, b, p) => <line x1={P(x, ...a)[0]} y1={P(x, ...a)[1]} x2={P(x, ...b)[0]} y2={P(x, ...b)[1]} {...p} />;
  return (
    <g pointerEvents="none">
      {q(318, 388, 0, 84, { fill: '#bae6fd', fillOpacity: .5, stroke: '#64748b', strokeWidth: 2 })}
      {[332, 346, 360, 374].map(y => <g key={y}>{linea([y, 0], [y, 84], { stroke: '#7dd3fc' })}</g>)}
      {q(250, 322, 2, 86, { fill: '#f1f5f9', fillOpacity: .92, stroke: '#475569', strokeWidth: 1.5 })}
      {linea([244, 92], [394, 92], { stroke: '#334155', strokeWidth: 6 })}
      {linea([310, 30], [310, 60], { stroke: '#1e293b', strokeWidth: 4, strokeLinecap: 'round' })}
    </g>);
}

async function api(url, body, method) {
  const r = await fetch(url, (body || method) ? { method: method || 'POST', headers: { 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined } : undefined);
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(j.error || `El servidor respondió ${r.status}`);
  return j;
}

const campo = 'w-full border border-slate-300 rounded-lg px-2 py-2 text-sm bg-white';
const Sel = ({ label, value, onChange, ops }) => (
  <label className="text-xs font-semibold text-slate-600">{label}
    <select className={campo} value={value} onChange={ev => onChange(ev.target.value)}>
      <option value="">Elegir...</option>{[...new Set([value, ...ops].filter(Boolean))].map(o => <option key={o}>{o}</option>)}
    </select></label>);

function Panel({ e, listas, cerrar, recargar }) {
  const nuevo = { variedad: '', grado: '', bloque: '', tabacos: '', tallosPorTabaco: 40 };
  const [f, setF] = useState(nuevo);
  const [editando, setEditando] = useState(null);
  const [sacar, setSacar] = useState({});
  const [msg, setMsg] = useState('');
  const [nuevoNombre, setNuevoNombre] = useState(e.nombre);
  const [ocupado, setOcupado] = useState(false);
  const libre = Math.max(0, MAX - e.tabacos + (editando ? editando.tabacos : 0));
  const k = l => l.ubicacion + '|' + l.variedad + '|' + l.grado;
  const set = c => v => setF({ ...f, [c]: v, ...(c === 'variedad' ? { tallosPorTabaco: esRojo(v) ? 40 : 25 } : {}) });
  const enviar = async (url, body, ok) => {
    setOcupado(true); setMsg('');
    try { await api(url, body); setMsg(ok); setF(nuevo); setEditando(null); setSacar({}); await recargar(); }
    catch (err) { setMsg(err.message); }
    setOcupado(false);
  };
  const guardar = () => {
    const t = Number(f.tabacos);
    if (!f.variedad || !f.grado || !Number.isInteger(t) || t < 1) return setMsg('Elige variedad y grado, y escribe cuántos tabacos.');
    if (t > libre) return setMsg(`En esta estiba solo caben ${libre} tabacos más.`);
    const tpt = Number(f.tallosPorTabaco);
    enviar('/api/entradas', {
      ...f, id: String(Date.now()), ubicacion: editando ? editando.ubicacion : e.nombre, tabacos: t, tallosPorTabaco: tpt, totalTallos: t * tpt,
      tipo: esRojo(f.variedad) ? 'Rojo' : 'Color',
      ...(editando ? { motivo: 'Ajuste', ajuste: { ubicacion: editando.ubicacion, variedad: editando.variedad, grado: editando.grado, tabacos: editando.tabacos, totalTallos: editando.tallos } } : {})
    }, editando ? 'Contenido actualizado.' : 'Producto ingresado.');
  };
  const renombrar = () => enviar('/api/plano/renombrar', { id: e.n, nombre: nuevoNombre }, 'Nombre cambiado.');
  const salida = () => {
    const filas = e.lineas.filter(l => Number(sacar[k(l)]) > 0);
    if (!filas.length || filas.some(l => Number(sacar[k(l)]) > l.tabacos)) return setMsg('Escribe cuántos tabacos sacar, sin pasar de lo disponible.');
    enviar('/api/salidas', filas.map((l, i) => {
      const t = Number(sacar[k(l)]), tpt = STOCK.tptDe(l);
      return { id: `${Date.now()}${i}`, ubicacion: l.ubicacion, variedad: l.variedad, grado: l.grado, bloque: l.bloques.join(', '), tipo: esRojo(l.variedad) ? 'Rojo' : 'Color',
        tabacos: t, tallosPorTabaco: tpt, totalTallos: t === l.tabacos ? l.tallos : Math.min(l.tallos, t * tpt) };
    }), 'Salida registrada.');
  };
  return (
    <div className="fixed inset-0 z-50 bg-slate-900/40 flex justify-end" onClick={cerrar}>
      <aside className="bg-white w-full max-w-md h-full overflow-y-auto p-5 space-y-4" onClick={ev => ev.stopPropagation()}>
        <div className="flex justify-between items-center"><h3 className="text-xl font-extrabold">{e.nombre}</h3><button onClick={cerrar} aria-label="Cerrar"><X /></button></div>
        <div>
          <div className="flex gap-2"><input aria-label="Nombre de la estiba" maxLength="24" className={campo} value={nuevoNombre} onChange={ev => setNuevoNombre(ev.target.value)} />
            <button disabled={ocupado || !nuevoNombre.trim() || nuevoNombre.trim() === e.nombre} onClick={renombrar} className="text-sm font-bold px-3 rounded-lg border border-slate-300 whitespace-nowrap disabled:opacity-40">Cambiar nombre</button></div>
          <p className="text-xs text-slate-500 mt-1">El nombre cambia en todo el sistema: inventario, salidas y remisiones.</p>
        </div>
        <div>
          <div className="h-3 bg-slate-200 rounded-full overflow-hidden"><div className="h-full" style={{ width: Math.min(100, e.tabacos / MAX * 100) + '%', background: '#2c6d4d' }} /></div>
          <p className="text-sm mt-1"><b>{e.tabacos} de {MAX}</b> tabacos, {nf(e.tallos)} tallos. {e.tabacos < MAX ? `Caben ${MAX - e.tabacos} más.` : 'Estiba llena.'}</p>
        </div>
        {!e.lineas.length && <p className="text-sm text-slate-500">Estiba vacía. Ingresa producto abajo.</p>}
        {e.lineas.map(l => (
          <div key={k(l)} className="border border-slate-200 rounded-xl p-3 flex items-center gap-2">
            <div className="flex-1 text-sm"><b>{l.variedad}</b><div className="text-xs text-slate-500">Grado {l.grado}. Bloque {l.bloques.join(', ') || 'sin dato'}<br />{l.tabacos} tabacos, {nf(l.tallos)} tallos</div></div>
            <button aria-label="Editar contenido" title="Editar contenido" onClick={() => { setEditando(l); setF({ variedad: l.variedad, grado: l.grado, bloque: l.bloques[l.bloques.length - 1] || '', tabacos: l.tabacos, tallosPorTabaco: STOCK.tptDe(l) }); }}><Pencil size={16} /></button>
            <input type="number" min="0" max={l.tabacos} placeholder="Sacar" className="w-20 border rounded-lg px-2 py-1 text-sm" value={sacar[k(l)] || ''} onChange={ev => setSacar({ ...sacar, [k(l)]: ev.target.value })} />
          </div>))}
        {e.lineas.length > 0 && <div className="flex gap-3 items-center">
          <button disabled={ocupado} onClick={salida} className="flex gap-2 items-center text-white font-bold text-sm px-4 py-2 rounded-lg disabled:opacity-50" style={{ background: VINO }}><LogOut size={16} />Registrar salida</button>
          <button className="text-sm underline" onClick={() => setSacar(Object.fromEntries(e.lineas.map(l => [k(l), l.tabacos])))}>Marcar todo</button>
        </div>}
        <p role="status" className="text-sm font-semibold text-slate-700">{msg}</p>
        <div className="border-t pt-4 grid grid-cols-2 gap-3">
          <h4 className="col-span-2 font-bold">{editando ? 'Editar contenido' : 'Ingresar producto'}</h4>
          <Sel label="Variedad" value={f.variedad} onChange={set('variedad')} ops={listas.variedades?.length ? listas.variedades : VARIEDADES} />
          <Sel label="Grado" value={f.grado} onChange={set('grado')} ops={listas.grados || []} />
          <Sel label="Bloque" value={f.bloque} onChange={set('bloque')} ops={listas.bloques || []} />
          <Sel label="Tallos por tabaco" value={String(f.tallosPorTabaco)} onChange={set('tallosPorTabaco')} ops={['25', '40', '50']} />
          <label className="col-span-2 text-xs font-semibold text-slate-600">Tabacos (caben {libre})<input type="number" min="1" max={libre} className={campo} value={f.tabacos} onChange={ev => set('tabacos')(ev.target.value)} /></label>
          <button disabled={ocupado || !libre} onClick={guardar} className="col-span-2 flex justify-center gap-2 text-white font-bold text-sm py-2 rounded-lg disabled:opacity-50" style={{ background: '#163827' }}><PackagePlus size={18} />{editando ? 'Guardar cambios' : 'Ingresar producto'}</button>
          {editando && <button className="col-span-2 text-sm underline" onClick={() => { setEditando(null); setF(nuevo); }}>Cancelar edición</button>}
        </div>
      </aside>
    </div>);
}

function Movimientos({ mov, q, recargar }) {
  const [tipo, setTipo] = useState('todos'), [max, setMax] = useState(30), [msg, setMsg] = useState('');
  const filas = [
    ...mov.e.map(m => ({ ...m, ent: true, clase: m.motivo === 'Ajuste' ? 'Ajuste (ingreso)' : 'Ingreso' })),
    ...mov.s.map(m => ({ ...m, ent: false, clase: m.motivo === 'Ajuste' ? 'Ajuste (salida)' : 'Salida' }))
  ].filter(m => (tipo === 'todos' || (tipo === 'ingresos') === m.ent) && norm([m.ubicacion, m.variedad, m.grado, m.bloque].join(' ')).includes(norm(q)))
    .sort((a, b) => String(b.fecha).localeCompare(String(a.fecha)) || (Number(b.id.split('-')[0]) || 0) - (Number(a.id.split('-')[0]) || 0));
  const anular = async m => {
    if (!window.confirm(`¿Anular ${m.clase.toLowerCase()} de ${m.tabacos} tabacos (${m.variedad}) en ${m.ubicacion}?`)) return;
    try { await api(`/api/${m.ent ? 'entradas' : 'salidas'}/${encodeURIComponent(m.id)}`, null, 'DELETE'); setMsg('Movimiento anulado.'); await recargar(); }
    catch (e) { setMsg(e.message); }
  };
  const accion = m => m.remisionId ? <span className="text-xs text-slate-500">Remisión {m.remision}</span>
    : String(m.id).endsWith('-aj') ? <span className="text-xs text-slate-500">Se anula desde el ingreso del ajuste</span>
    : <button onClick={() => anular(m)} className="text-xs font-bold px-2 py-1 rounded-lg border" style={{ color: VINO, borderColor: VINO }}>Anular</button>;
  return (
    <section className="bg-white border border-slate-200 rounded-2xl p-4 space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div><h3 className="font-bold" style={{ color: '#163827' }}>Ingresos y salidas</h3><p className="text-xs text-slate-500">Si te equivocaste, anula el movimiento y regístralo de nuevo. Usa el buscador de arriba para filtrar.</p></div>
        <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-semibold" value={tipo} onChange={ev => setTipo(ev.target.value)}><option value="todos">Todos</option><option value="ingresos">Ingresos</option><option value="salidas">Salidas</option></select>
      </div>
      <p role="status" className="text-sm font-semibold">{msg}</p>
      <div className="overflow-x-auto"><table className="w-full text-sm min-w-[720px]">
        <thead><tr className="text-left text-xs text-slate-500 border-b">{['Fecha', 'Movimiento', 'Estiba', 'Variedad', 'Grado', 'Bloque', 'Tabacos', 'Tallos', ''].map(h => <th key={h} className="py-2 pr-3 font-semibold">{h}</th>)}</tr></thead>
        <tbody>{filas.slice(0, max).map(m => (
          <tr key={(m.ent ? 'e' : 's') + m.id} className="border-b border-slate-100">
            <td className="py-2 pr-3 whitespace-nowrap">{m.fecha}</td>
            <td className="pr-3 font-bold whitespace-nowrap" style={{ color: m.ent ? '#2c6d4d' : VINO }}>{m.clase}</td>
            <td className="pr-3">{m.ubicacion}</td><td className="pr-3">{m.variedad}</td><td className="pr-3">{m.grado}</td><td className="pr-3">{m.bloque}</td>
            <td className="pr-3 font-bold">{nf(m.tabacos)}</td><td className="pr-3">{nf(m.totalTallos)}</td><td className="text-right">{accion(m)}</td>
          </tr>))}</tbody>
      </table></div>
      {!filas.length && <p className="text-sm text-slate-500">No hay movimientos con ese filtro.</p>}
      {filas.length > max && <button className="text-sm font-bold underline" onClick={() => setMax(max + 30)}>Ver 30 más ({filas.length - max} restantes)</button>}
    </section>);
}

function App() {
  const [plano, setPlano] = useState({ columnas: 7, nombres: {} }), [datos, setDatos] = useState(null), [versionNueva, setVersionNueva] = useState(false), version = useRef(null), [mov, setMov] = useState({ e: [], s: [] });
  const [listas, setListas] = useState({});
  const [q, setQ] = useState(''), [filtro, setFiltro] = useState('todas');
  const [sel, setSel] = useState(0), [tip, setTip] = useState(null);
  const [error, setError] = useState('');
  const recargar = async () => {
    try { const [a, b, p] = await Promise.all([api('/api/entradas'), api('/api/salidas'), api('/api/plano').catch(() => ({}))]);
      setPlano({ columnas: Math.min(12, Math.max(7, Number(p.columnas) || 7)), nombres: p.nombres || {} }); setDatos(STOCK.calcular(a, b)); setMov({ e: a, s: b }); setError('');
      try {   // si se publicó una versión nueva del sistema, avisar para que nadie siga con código viejo
        const h = await fetch('/js/plano.js', { method: 'HEAD', cache: 'no-store' }), v = h.headers.get('ETag') || h.headers.get('Last-Modified');
        if (v && !version.current) version.current = v; else if (v && v !== version.current) setVersionNueva(true);
      } catch (err) { /* sin red: se ignora */ } }
    catch (e) { setError('No se pudo leer el inventario. Revisa la conexión y recarga la página.'); }
  };
  useEffect(() => { recargar(); obtenerListasConfiguracion().then(setListas); const t = setInterval(recargar, 15000), ver = () => { if (!document.hidden) recargar(); };
    document.addEventListener('visibilitychange', ver); window.addEventListener('focus', ver);
    return () => { clearInterval(t); document.removeEventListener('visibilitychange', ver); window.removeEventListener('focus', ver); }; }, []);
  if (!datos) return <p>{error || 'Cargando inventario...'}</p>;

  const W = anchoSala(plano.columnas);
  const estibas = [];
  for (let f = 0; f < 3; f++) for (let c = 0; c < plano.columnas; c++) {
    const n = idSlot(f, c);
    const lineas = Object.entries(datos).filter(([u]) => slotDe(u, plano) === n).flatMap(([ubicacion, v]) => Object.values(v).filter(l => l.tabacos > 0).map(l => ({ ...l, ubicacion, bloques: [...l.bloques] })));
    estibas.push({ n, nombre: nombreDe(n, plano.nombres), x: 75 + (plano.columnas - 1 - c) * 101, y: [312, 122, 22][f], lineas, tabacos: lineas.reduce((s, l) => s + l.tabacos, 0), tallos: lineas.reduce((s, l) => s + l.tallos, 0) });
  }
  estibas.sort((a, b) => a.n - b.n);
  const fuera = Object.entries(datos).filter(([u, v]) => !slotDe(u, plano) && Object.values(v).some(l => l.tabacos > 0)).map(([u]) => u);
  const coincide = e => (filtro === 'todas' || (filtro === 'stock') === (e.tabacos > 0)) &&
    norm([e.nombre, `estiba ${e.n}`, ...e.lineas.flatMap(l => [l.variedad, l.grado, ...l.bloques])].join(' ')).includes(norm(q));
  const columna = async metodo => {
    if (metodo === 'POST' && !window.confirm('¿Agregar una columna de 3 estibas al lado izquierdo?')) return;
    try { await api('/api/plano/columna', null, metodo); await recargar(); } catch (err) { setError(err.message); }
  };
  const orden = [...estibas].sort((a, b) => a.y - b.y || b.x - a.x);
  const mostrar = (e, ev) => { const r = ev.currentTarget.ownerSVGElement.parentNode.parentNode.getBoundingClientRect(), t = ev.currentTarget.getBoundingClientRect(); setTip({ e, x: Math.min(Math.max(t.left - r.left + t.width / 2, 100), r.width - 100), y: t.top - r.top }); };

  return (
    <div className="space-y-4">
      <header className="bg-white border border-slate-200 rounded-2xl p-4 flex flex-wrap justify-between items-center gap-3">
        <div><h2 className="text-lg font-bold" style={{ color: '#163827' }}>Qué hay en cada estiba</h2>
          <p className="text-sm">{estibas.filter(e => e.tabacos).length} de {estibas.length} estibas con producto, {nf(estibas.reduce((s, e) => s + e.tabacos, 0))} tabacos en total.</p></div>
        <a href="salidas.html" className="px-4 py-2 text-white font-bold rounded-lg text-sm" style={{ background: VINO }}>Registrar salida</a>
      </header>
      {error && <p className="text-sm text-red-700">{error}</p>}
      {versionNueva && <p className="text-sm bg-sky-50 border border-sky-300 rounded-xl p-3">Hay una versión nueva del sistema. <button className="font-bold underline" onClick={() => location.reload()}>Recargar ahora</button></p>}
      {fuera.length > 0 && <p className="text-sm bg-amber-50 border border-amber-300 rounded-xl p-3">Hay producto en ubicaciones que no están en el plano: {fuera.join(', ')}.</p>}
      <div className="flex flex-wrap gap-3">
        <label className="relative w-full md:w-80"><Search size={16} className="absolute left-3 top-3 text-slate-400" /><input type="search" className={campo + ' pl-9'} placeholder="Buscar estiba, variedad, grado o bloque..." value={q} onChange={ev => setQ(ev.target.value)} /></label>
        <select className="border border-slate-300 rounded-lg px-3 py-2 text-sm bg-white font-semibold" value={filtro} onChange={ev => setFiltro(ev.target.value)}><option value="todas">Todas las estibas</option><option value="stock">Con producto</option><option value="vacias">Vacías</option></select>
        <button onClick={() => columna('POST')} disabled={plano.columnas >= 12} className="px-3 py-2 text-sm font-bold rounded-lg border border-slate-300 bg-white disabled:opacity-40">+ Agregar estibas a la izquierda</button>
        {plano.columnas > 7 && <button onClick={() => columna('DELETE')} className="px-3 py-2 text-sm font-semibold rounded-lg text-slate-600 underline">Quitar última columna</button>}
      </div>
      <section className="relative bg-white border border-slate-200 rounded-2xl">
        <div className="overflow-x-auto" onScroll={() => setTip(null)}>
          <svg viewBox={`-20 ${-0.36 * W - 107} ${0.92 * W + 280} ${0.36 * W + 377}`} className="w-full" style={{ minWidth: Math.round((0.92 * W + 280) * 0.72) }}>
            <Poly c={[[0,0,-12],[0,400,-12],[W,400,-12],[W,0,-12]]} fill="#94a3b8" />
            <Poly c={[[0,0],[W,0],[W,400],[0,400]]} fill="#dbe7ee" stroke="#64748b" />
            <Poly c={[[0,0],[W,0],[W,0,100],[0,0,100]]} fill="#e8eef3" stroke="#64748b" />
            {Array.from({ length: Math.floor(W / 100) - 1 }, (_, i) => (i + 1) * 100).map(x => <Poly key={x} c={[[x,0],[x,0,100]]} stroke="#cbd5e1" />)}
            <Poly c={[[W,0],[W,400],[W,400,100],[W,0,100]]} fill="#d5dee7" stroke="#64748b" />
            <Puerta x={W} />
            <text transform={`translate(${P(W / 2, 250)}) rotate(-21.4)`} textAnchor="middle" fontSize="17" fontWeight="700" fill="#475569">Pasillo de circulación / tránsito</text>
            {orden.map(e => <Estiba key={e.n} e={e} tenue={!coincide(e)} activa={sel === e.n}
              onClick={() => { setSel(e.n); setTip(null); }} onKeyDown={ev => (ev.key === 'Enter' || ev.key === ' ') && (ev.preventDefault(), setSel(e.n))}
              onMouseEnter={ev => mostrar(e, ev)} onMouseLeave={() => setTip(null)} onFocus={ev => mostrar(e, ev)} onBlur={() => setTip(null)} />)}
            <Poly c={[[0,0],[0,400],[0,400,28],[0,0,28]]} fill="#cbd5e1" fillOpacity=".85" stroke="#64748b" pointerEvents="none" />
            <Puerta x={0} />
            <Poly c={[[0,400],[W,400],[W,400,16],[0,400,16]]} fill="#cbd5e1" stroke="#64748b" />
            {estibas.map(e => { const [px, py] = P(e.x + 35, e.y + 75), t = e.nombre.length > 18 ? e.nombre.slice(0, 17) + '…' : e.nombre, w = Math.max(58, t.length * 6.6 + 18); return (
              <g key={e.n} transform={`translate(${px},${py})`} pointerEvents="none" opacity={coincide(e) ? 1 : .3}>
                <rect x={-w / 2} y="-9" width={w} height="17" rx="8" fill={e.tabacos ? '#163827' : '#fff'} stroke="#94a3b8" />
                <text textAnchor="middle" y="3.5" fontSize="11" fontWeight="700" fill={e.tabacos ? '#fff' : '#334155'}>{t}</text>
              </g>); })}
            {[[0, 'Puerta izquierda', -5, 75], [W, 'Puerta derecha', -35, -5]].map(([x, t, dx, dy]) => { const [a, b] = P(x, 350, x ? 100 : 0); return <text key={t} x={a + (x ? dx : 45)} y={b + (x ? dy : 30)} textAnchor="middle" fontSize="14" fontWeight="700" fill="#163827">{t}</text>; })}
          </svg>
        </div>
        {tip && <div className="absolute pointer-events-none -translate-x-1/2 -translate-y-full bg-slate-900 text-white text-xs rounded-lg px-3 py-2 w-48 z-10" style={{ left: tip.x, top: tip.y }}>
          <b>{tip.e.nombre}</b><div>{[...new Set(tip.e.lineas.map(l => l.variedad))].join(', ') || 'Vacía'}</div><div>{tip.e.tabacos} de {MAX} tabacos, {nf(tip.e.tallos)} tallos</div></div>}
        <p className="text-xs text-slate-500 p-3">Toca una estiba para ver su contenido. Cada caja representa hasta 5 tabacos; tapa roja para Freedom, ámbar para colores.</p>
      </section>
      <ul className="grid grid-cols-2 md:grid-cols-4 xl:grid-cols-7 gap-2">
        {estibas.filter(coincide).map(e => <li key={e.n}><button onClick={() => setSel(e.n)} className="w-full h-full text-left bg-white border rounded-xl p-3" style={{ borderColor: e.tabacos ? '#2c6d4d' : '#e2e8f0' }}>
          <b className="text-sm">{e.nombre}</b><div className="text-xs text-slate-500 truncate">{[...new Set(e.lineas.map(l => l.variedad))].join(', ') || 'Vacía'}</div><div className="text-sm font-bold">{e.tabacos}/{MAX}</div></button></li>)}
      </ul>
      <Movimientos mov={mov} q={q} recargar={recargar} />
      {!estibas.some(coincide) && <p className="text-sm text-slate-500">No hay estibas que coincidan. Borra la búsqueda o cambia el filtro.</p>}
      {sel > 0 && <Panel key={sel} e={estibas.find(x => x.n === sel)} listas={listas} cerrar={() => setSel(0)} recargar={recargar} />}
    </div>);
}
ReactDOM.createRoot(document.getElementById('app')).render(<App />);
})();
