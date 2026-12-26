'use strict';
/* Todo el texto entra como nodo de texto: nada de lo que diga una etiqueta de archivo se interpreta como código. */
const $ = (s, r = document) => r.querySelector(s);
function h(tag, a, ...kids) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(a || {})) {
    if (v === null || v === undefined || v === false) continue;
    if (k.startsWith('on')) e.addEventListener(k.slice(2), v); else if (k === 'class') e.className = v; else if (['value', 'checked', 'disabled', 'hidden', 'open', 'selected'].includes(k)) e[k] = v; else e.setAttribute(k, v === true ? '' : v);
  }
  for (const c of kids.flat(3)) if (c !== null && c !== undefined && c !== false) e.append(c.nodeType ? c : String(c));
  return e;
}
const add = (el, ...k) => el.append(...k.flat(3).filter((c) => c !== null && c !== undefined && c !== false && c !== ''));
const svg = (d) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 12 12'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', d); s.append(p); return s; };
const PLAY = 'M2 1l9 5-9 5z'; const PAUSE = 'M2 1h3v10H2zM7 1h3v10H7z';
const ENERGY = ['Sin medir', 'Chill', 'Suave', 'Media', 'Movida', 'Fuerte', 'Explosiva'];
const N = (n) => Number(n || 0).toLocaleString('es-AR');
const pl = (n, a, b) => `${N(n)} ${n === 1 ? a : b}`;
const size = (b) => (b > 1e9 ? `${(b / 1e9).toLocaleString('es-AR', { maximumFractionDigits: 1 })} GB` : `${Math.max(b ? 1 : 0, Math.round(b / 1e6)).toLocaleString('es-AR')} MB`);
const dur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const call = (...a) => window.mix.call(...a);

const st = { tracks: new Map(), view: 'biblioteca', sort: 'added', dir: 1, q: '', genre: '', epoch: '', energy: null, gap: '', sel: new Set(), jobs: {}, dups: null, plan: null, chart: null, last: null };
let I; // datos iniciales

function toast(msg, bad) { const t = h('div', { class: 'toast' + (bad ? ' malo' : '') }, msg); $('#toasts').append(t); setTimeout(() => t.remove(), bad ? 9000 : 5000); }
async function guard(fn) { try { return await fn(); } catch (e) { toast(e.message, true); return undefined; } }
const btn = (txt, fn, cls = '', a = {}) => h('button', { class: 'btn ' + cls, type: 'button', onclick: fn, ...a }, txt);
const bars = (n) => h('span', { class: `int n${n}`, role: 'img', 'aria-label': n ? `Intensidad ${n} de 6, ${ENERGY[n]}` : 'Sin medir', title: n ? `${n} ${ENERGY[n]}` : 'Sin medir' }, [1, 2, 3, 4, 5, 6].map(() => h('i')));
const app = () => I.apps.find((a) => a.id === I.settings.djApp);

/* ---------- Navegación ---------- */
const VIEWS = { biblioteca: ['Biblioteca', vLibrary], organizar: ['Organizar', vOrganize], repetidas: ['Repetidas', vDups], rankings: ['Rankings', vCharts], historial: ['Historial', vHistory], ajustes: ['Ajustes', vSettings] };
function nav() {
  const c = { biblioteca: st.tracks.size, repetidas: st.dups ? st.dups.filter((g) => g.sure).length : 0 };
  $('#nav').replaceChildren(h('div', { class: 'marca' }, h('img', { src: 'icon.png', alt: '' }), 'OrdenaMix'),
    ...Object.entries(VIEWS).map(([k, [n]]) => h('button', { type: 'button', 'aria-current': st.view === k ? 'page' : null, onclick: () => go(k) }, n, c[k] ? h('span', { class: 'cant' }, N(c[k])) : null)),
    h('div', { class: 'pie' }, `Versión ${I.version}`));
}
function go(v) { st.view = v; render(); $('#main').focus({ preventScroll: true }); }
function render() { nav(); const m = $('#main'); m.replaceChildren(); m.scrollTop = 0; VIEWS[st.view][1](m); }

/* ---------- Biblioteca ---------- */
let rows = []; let drawRows = null; let refreshLib = null;
function filtered(ignoreEnergy) {
  const q = fold(st.q).split(/\s+/).filter(Boolean); const out = [];
  for (const t of st.tracks.values()) {
    if (st.genre && t.genre !== st.genre && t.sub !== st.genre) continue;
    if (st.epoch && t.epoch.id !== st.epoch) continue;
    if (!ignoreEnergy && st.energy !== null && t.energy !== st.energy) continue;
    if (st.gap === 'genero' && t.genre) continue; if (st.gap === 'anio' && t.year) continue; if (st.gap === 'ranking' && !t.charts.length) continue; if (st.gap === 'error' && !t.anError) continue; if (st.gap === 'falta' && !t.missing) continue;
    if (q.length) { const s = t._s || (t._s = fold(`${t.artist} ${t.title} ${t.name} ${t.genre} ${t.sub} ${t.year}`)); if (!q.every((w) => s.includes(w))) continue; }
    out.push(t);
  }
  return out;
}
const KEY = { title: (t) => fold(t.title), genre: (t) => fold(t.genre + t.sub), year: (t) => t.year, bpm: (t) => t.bpm, energy: (t) => t.energy, camelot: (t) => t.camelot.padStart(3, '0'), added: () => 0, state: (t) => (t.charts[0] ? -200 + t.charts[0].pos : -t.pop) };
function vLibrary(m) {
  if (!st.tracks.size) return vWelcome(m);
  const title = h('p');
  const missOn = () => [...st.tracks.values()].filter((t) => !t.on).length; const missAn = () => [...st.tracks.values()].filter((t) => !t.analyzed && !t.anError).length;
  const prep = btn('Completar datos', () => prepare(), 'pri');
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Biblioteca'), title), h('div', { class: 'fila' }, btn('Agregar carpeta', addFolder), btn('Volver a leer', () => guard(async () => { const r = await call('scan'); toast(r.added ? `${pl(r.added, 'canción nueva', 'canciones nuevas')}` : 'No hay canciones nuevas'); })), prep)));
  const crate = h('div', { class: 'batea', role: 'group', 'aria-label': 'Filtrar por intensidad' }); m.append(crate);
  const gs = h('select', { 'aria-label': 'Género', onchange: (e) => { st.genre = e.target.value; upd(); } });
  const sel = (label, val, opts, fn) => h('select', { 'aria-label': label, onchange: (e) => { fn(e.target.value); upd(); } }, opts.map(([v, n]) => h('option', { value: v, selected: v === val }, n)));
  const yr = I.year; const s = I.settings;
  m.append(h('div', { class: 'filtros fila' }, h('input', { type: 'search', placeholder: 'Buscar por canción, artista, género o año', value: st.q, 'aria-label': 'Buscar', oninput: (e) => { st.q = e.target.value; upd(); } }), gs,
    sel('Época', st.epoch, [['', 'Todas las épocas'], ['new', `Nueva (${yr - s.newYears + 1} a ${yr})`], ['mid', 'Intermedia'], ['classic', `Clásicos (hasta ${yr - s.classicAge})`], ['none', 'Sin año']], (v) => { st.epoch = v; }),
    sel('Mostrar', st.gap, [['', 'Mostrar todo'], ['ranking', 'Están en un ranking'], ['genero', 'Les falta el género'], ['anio', 'Les falta el año'], ['error', 'No se pudieron medir'], ['falta', 'Archivo no encontrado']], (v) => { st.gap = v; })));
  const acc = h('div', { class: 'acc', hidden: true }); m.append(acc);
  const H = 48; const inner = h('div'); inner.style.position = 'relative'; const vis = h('div', { class: 'vis', tabindex: 0, 'aria-label': 'Canciones' }, inner);
  const all = h('input', { type: 'checkbox', 'aria-label': 'Seleccionar todas las que se ven', onchange: (e) => { if (e.target.checked) rows.forEach((t) => st.sel.add(t.id)); else st.sel.clear(); bar(); drawRows(true); } });
  const enc = h('div', { class: 'enc' });
  const head = () => enc.replaceChildren(all, h('span'), ...[['title', 'Canción'], ['genre', 'Género'], ['year', 'Año'], ['bpm', 'BPM'], ['energy', 'Intensidad'], ['camelot', 'Tono'], ['state', 'Popularidad']].map(([k, n]) => h('button', { type: 'button', 'aria-sort': st.sort === k ? (st.dir > 0 ? 'ascending' : 'descending') : null, onclick: () => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = ['year', 'energy'].includes(k) ? -1 : 1; } head(); upd(); } }, n + (st.sort === k ? (st.dir > 0 ? ' ▲' : ' ▼') : ''))));
  head(); m.append(h('div', { class: 'tabla' }, enc, vis));
  let a0 = -1; let b0 = -1;
  drawRows = (force) => {
    const a = Math.max(0, Math.floor(vis.scrollTop / H) - 6); const b = Math.min(rows.length, a + Math.ceil(vis.clientHeight / H) + 12);
    if (!force && a === a0 && b === b0) return; a0 = a; b0 = b;
    const fr = document.createDocumentFragment();
    for (let i = a; i < b; i++) {
      const t = rows[i]; const on = st.sel.has(t.id);
      const r = h('div', { class: 'reng' + (on ? ' sel' : ''), ondblclick: () => editDialog([t.id]) },
        h('input', { type: 'checkbox', checked: on, 'aria-label': `Seleccionar ${t.title}`, onclick: (e) => { if (e.shiftKey && st.last !== null) { const [x, y] = [Math.min(st.last, i), Math.max(st.last, i)]; for (let k = x; k <= y; k++) if (rows[k]) st.sel.add(rows[k].id); } else if (on) st.sel.delete(t.id); else st.sel.add(t.id); st.last = i; bar(); drawRows(true); } }),
        playBtn(t), h('div', { title: `${t.dir}\n${t.name}` }, h('div', { class: 't' + (t.missing ? ' mal' : '') }, t.title || t.name), h('div', { class: 'a' }, t.artist || 'Artista desconocido')),
        h('div', { title: t.genreFrom ? `Según ${t.genreFrom}` : '' }, t.genre ? h('div', { class: 't' }, t.sub || t.genre) : h('span', { class: 'suave' }, 'Falta'), t.sub ? h('div', { class: 'a' }, t.genre) : null),
        h('span', { class: 'num' + (t.year ? '' : ' suave'), title: t.yearFrom ? `Según ${t.yearFrom}` : '' }, t.year || 'Falta'), h('span', { class: 'num', title: t.bpm ? `${t.speed.name}, según ${t.bpmFrom}` : '' }, t.bpm ? Math.round(t.bpm) : ''),
        t.anError ? h('span', { class: 'suave', title: t.anError }, 'No se pudo') : bars(t.energy), h('span', { class: 'num' }, t.camelot),
        h('span', { class: 'suave', title: t.charts.map((c) => `Puesto ${c.pos} en ${c.name}`).join('\n') }, t.charts.length ? h('span', { class: 'bien' }, `Puesto ${t.charts[0].pos}`) : t.pop ? `${t.pop} de 100` : t.on && !t.on.ok ? 'No encontrada' : ''));
      r.style.top = `${i * H}px`; fr.append(r);
    }
    inner.replaceChildren(fr);
  };
  vis.addEventListener('scroll', () => drawRows(), { passive: true });
  function bar() {
    const n = st.sel.size; acc.hidden = !n; all.checked = n > 0 && n >= rows.length; const ids = () => [...st.sel];
    acc.replaceChildren(h('b', null, pl(n, 'canción elegida', 'canciones elegidas')), btn('Editar datos', () => editDialog(ids())), btn('Mandar a una carpeta', () => folderDialog(ids())), btn('Buscar de nuevo', () => runOnline(ids(), true)), btn('Medir de nuevo', () => runAnalyze(ids(), true)), n === 1 ? btn('Ver en el Explorador', () => call('show', ids()[0])) : null, btn('Soltar selección', () => { st.sel.clear(); bar(); drawRows(true); }));
  }
  function upd() {
    const base = filtered(true); const cnt = [0, 0, 0, 0, 0, 0, 0]; base.forEach((t) => { cnt[t.energy]++; });
    rows = st.energy === null ? base : base.filter((t) => t.energy === st.energy);
    if (st.sort !== 'added') { const k = KEY[st.sort]; rows.sort((x, y) => { const p = k(x); const q = k(y); return (p < q ? -1 : p > q ? 1 : 0) * st.dir; }); }
    crate.replaceChildren(...[1, 2, 3, 4, 5, 6, 0].filter((e) => e || cnt[0] || st.energy === 0).map((e) => { const b = h('button', { type: 'button', class: `b${e}${st.energy !== null ? ' hay' : ''}`, 'aria-pressed': st.energy === e ? 'true' : 'false', onclick: () => { st.energy = st.energy === e ? null : e; upd(); } }, ENERGY[e], h('span', null, N(cnt[e]))); b.style.flexGrow = String(1 + Math.sqrt(cnt[e])); return b; }));
    const genres = new Map(); for (const t of st.tracks.values()) if (t.genre) genres.set(t.genre, (genres.get(t.genre) || 0) + 1);
    gs.replaceChildren(h('option', { value: '' }, 'Todos los géneros'), ...[...genres].sort((x, y) => y[1] - x[1]).map(([g, n]) => h('option', { value: g, selected: g === st.genre }, `${g} (${N(n)})`)));
    title.textContent = rows.length === st.tracks.size ? pl(rows.length, 'canción', 'canciones') : `${N(rows.length)} de ${N(st.tracks.size)} canciones`;
    const p = missOn() + missAn(); prep.hidden = !p || !!(st.jobs.analyze || st.jobs.online); inner.style.height = `${rows.length * H}px`; drawRows(true); bar();
  }
  refreshLib = upd; upd(); new ResizeObserver(() => { if (vis.isConnected) drawRows(true); }).observe(vis);
}
function vWelcome(m) {
  const s = I.settings;
  m.append(h('div', { class: 'vacio' }, h('h1', null, 'Ordená tu música y dejala lista para mezclar'),
    h('p', null, 'Elegí la carpeta donde tenés las canciones. OrdenaMix mide la intensidad y el BPM en tu PC, y busca el año y el género en servicios de música. No mueve ni cambia nada hasta que vos lo confirmes.'),
    h('div', { class: 'campos' }, h('label', { class: 'ancho' }, '¿Con qué programa mezclás?', appSelect())),
    h('div', { class: 'fila' }, s.folders.length ? btn('Leer mis carpetas', () => guard(() => call('scan')).then(render), 'pri') : null, btn(s.folders.length ? 'Agregar otra carpeta' : 'Elegir carpeta', addFolder, s.folders.length ? '' : 'pri'))));
}
const appSelect = () => h('select', { onchange: (e) => guard(async () => { I.settings = await call('settings', { djApp: e.target.value }); st.plan = null; if (st.view !== 'biblioteca') render(); }) }, I.apps.map((a) => h('option', { value: a.id, selected: a.id === I.settings.djApp }, a.name)));
const addFolder = () => guard(async () => { const n = I.settings.folders.length; I.settings = await call('addFolder'); if (I.settings.folders.length === n) return; const r = await call('scan'); render(); if (r.added) prepare(); });
async function prepare() { await Promise.all([runAnalyze(null), runOnline(null)]); }
const runAnalyze = (ids, f) => guard(async () => { const r = await call('analyze', ids, f); if (r.done) toast(`Listo: ${pl(r.done, 'canción medida', 'canciones medidas')}`); });
const runOnline = (ids, f) => guard(async () => { const r = await call('online', ids, f); if (r.offline) toast('No hay respuesta de los servicios de música. Revisá la conexión y probá de nuevo.', true); else if (r.total) toast(`Año y género: ${N(r.found)} encontradas de ${N(r.total)}`); });

/* ---------- Reproductor ---------- */
const audio = h('audio', { controls: true }); let playing = '';
audio.addEventListener('pause', () => marks()); audio.addEventListener('play', () => marks()); audio.addEventListener('error', () => { if (audio.src) toast('No se puede escuchar este archivo acá', true); });
const marks = () => document.querySelectorAll('.play').forEach((b) => b.replaceChildren(svg(b.dataset.id === playing && !audio.paused ? PAUSE : PLAY)));
const playBtn = (t) => h('button', { type: 'button', class: 'play', 'data-id': t.id, 'aria-label': `Escuchar ${t.title}`, onclick: (e) => { e.stopPropagation(); toggle(t); } }, svg(t.id === playing && !audio.paused ? PAUSE : PLAY));
function toggle(t) {
  if (playing === t.id && !audio.paused) { audio.pause(); return; }
  if (playing !== t.id) { playing = t.id; audio.src = `media://track/${t.id}`; $('#player').hidden = false; $('#player').replaceChildren(h('div', { class: 'reng2' }, h('b', null, t.title || t.name), h('div', { class: 'suave' }, t.artist)), audio, h('button', { type: 'button', class: 'ico', 'aria-label': 'Cerrar reproductor', onclick: () => { audio.pause(); audio.removeAttribute('src'); playing = ''; $('#player').hidden = true; } }, '×')); }
  audio.play().catch(() => {});
}

/* ---------- Diálogos ---------- */
function dialog(title, body, okText, onOk) {
  const d = h('dialog', { 'aria-label': title }); const err = h('p', { class: 'mal' });
  d.append(h('form', { method: 'dialog', onsubmit: async (e) => { e.preventDefault(); try { await onOk(); d.close(); } catch (x) { err.textContent = x.message; } } }, h('h2', null, title), body, err, h('div', { class: 'fin' }, btn('Cancelar', () => d.close()), h('button', { class: 'btn pri', type: 'submit' }, okText))));
  d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal();
}
const genreOptions = (cur) => [h('option', { value: '' }, 'Automático'), ...I.genres.flatMap((g) => [h('option', { value: `${g.name}|`, selected: cur === `${g.name}|` }, g.name), ...g.subs.map((s) => h('option', { value: `${g.name}|${s}`, selected: cur === `${g.name}|${s}` }, `   ${g.name}: ${s}`))])];
function editDialog(ids) {
  const one = ids.length === 1 ? st.tracks.get(ids[0]) : null; const f = {}; const ch = new Set(); const on = (k) => () => ch.add(k);
  const free = one && one.genre && !I.genres.some((g) => g.name === one.genre);
  f.genre = h('select', { onchange: on('genre') }, one ? null : h('option', { value: '-', selected: true }, 'Sin cambios'), genreOptions(one ? `${one.genre}|${one.sub}` : ''), free ? h('option', { value: `${one.genre}|`, selected: true }, one.genre) : null);
  f.year = h('input', { type: 'number', min: 1900, max: I.year + 1, value: one ? one.year || '' : '', placeholder: one ? '' : 'Sin cambios', oninput: on('year') });
  f.energy = h('select', { onchange: on('energy') }, one ? null : h('option', { value: '-', selected: true }, 'Sin cambios'), h('option', { value: 0 }, 'Automática'), [1, 2, 3, 4, 5, 6].map((e) => h('option', { value: e, selected: !!one && one.energy === e }, `${e} ${ENERGY[e]}`)));
  f.bpm = h('input', { type: 'number', min: 40, max: 250, step: 'any', value: one ? one.bpm || '' : '', placeholder: one ? '' : 'Sin cambios', oninput: on('bpm') });
  if (one) { f.artist = h('input', { type: 'text', value: one.artist, oninput: on('artist') }); f.title = h('input', { type: 'text', value: one.title, oninput: on('title') }); }
  const half = (x) => { const v = Math.round(Number(f.bpm.value) * x * 10) / 10; if (v >= 40 && v <= 250) { f.bpm.value = v; ch.add('bpm'); } };
  const L = (n, e, w) => h('label', { class: w ? 'ancho' : '' }, n, e);
  dialog(one ? 'Editar datos' : `Editar ${N(ids.length)} canciones`, h('div', null, h('div', { class: 'campos' }, one ? [L('Canción', f.title, 1), L('Artista', f.artist, 1)] : null, L('Género', f.genre, 1), L('Año', f.year), L('BPM', one ? h('span', { class: 'fila junta' }, f.bpm, btn('÷2', () => half(0.5), '', { title: 'La mitad' }), btn('×2', () => half(2), '', { title: 'El doble' })) : f.bpm), L('Intensidad', f.energy)),
    one && one.on && one.on.ok ? h('p', { class: 'suave' }, `Encontrada en ${one.on.sources.join(', ')}.${Object.keys(one.on.years).length ? ' Años: ' + Object.entries(one.on.years).map(([k, v]) => `${k} ${v}`).join(', ') + '.' : ''}`) : null,
    h('p', { class: 'suave' }, 'Lo que cambies acá manda sobre lo automático. Si dejás un campo vacío, vuelve a ser automático.')), 'Guardar', async () => {
    const p = {}; for (const k of ch) { const v = f[k].value; if (v === '-') continue; if (k === 'genre') { const [g, s] = v.split('|'); p.genre = g || ''; p.sub = s || ''; } else p[k] = ['artist', 'title'].includes(k) ? v : Number(v) || 0; }
    if (Object.keys(p).length) await call('edit', ids, p);
  });
}
function folderDialog(ids) {
  const s = h('select', null, h('option', { value: '' }, 'La que corresponda (automático)'), I.settings.custom.map((c) => h('option', { value: c.id }, c.name))); const n = h('input', { type: 'text', placeholder: 'Por ejemplo: Entrada de quinceañera', maxlength: 80 });
  dialog('Mandar a una carpeta', h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Carpeta', s), h('label', { class: 'ancho' }, 'O creá una nueva', n)), 'Asignar carpeta', async () => {
    let id = s.value; const name = n.value.trim();
    if (name) { I.settings = await call('settings', { custom: [...I.settings.custom, { name }] }); id = I.settings.custom[I.settings.custom.length - 1].id; }
    await call('edit', ids, { folder: id }); toast('Asignadas. Van a ir ahí cuando organices.');
  });
}
function ruleDialog(c, done) {
  const g = new Set(c.genres || []); const V = (k, a) => h('input', { type: k === 'artist' || k === 'name' ? 'text' : 'number', value: c[k] || '', ...a }); const f = { name: V('name', { maxlength: 80, required: true }), yearFrom: V('yearFrom', { min: 1900, max: 2100 }), yearTo: V('yearTo', { min: 1900, max: 2100 }), bpmFrom: V('bpmFrom', { min: 40, max: 250 }), bpmTo: V('bpmTo', { min: 40, max: 250 }), artist: V('artist') };
  const es = (k, t) => (f[k] = h('select', null, h('option', { value: 0 }, t), [1, 2, 3, 4, 5, 6].map((e) => h('option', { value: e, selected: c[k] === e }, `${e} ${ENERGY[e]}`))));
  f.version = h('select', null, h('option', { value: '' }, 'Cualquiera'), ['Original', 'Remix', 'Extended', 'Mashup', 'En vivo', 'Instrumental', 'Acapella'].map((v) => h('option', { value: v, selected: c.version === v }, v)));
  f.charts = h('input', { type: 'checkbox', checked: !!c.charts }); const chips = h('div', { class: 'chips' });
  const drawG = () => chips.replaceChildren(...[...g].map((x) => h('button', { type: 'button', 'aria-pressed': 'true', title: 'Sacar', onclick: () => { g.delete(x); drawG(); } }, `${x} ×`)), h('select', { onchange: (e) => { const [a, b] = e.target.value.split('|'); if (a) g.add(b || a); drawG(); } }, h('option', { value: '' }, 'Sumar género'), genreOptions('').slice(1))); drawG();
  const L = (n, e, w) => h('label', { class: w ? 'ancho' : '' }, n, e);
  dialog(c.id ? 'Editar carpeta' : 'Carpeta nueva', h('div', null, h('div', { class: 'campos' }, L('Nombre', f.name, 1), h('div', { class: 'ancho' }, h('span', { class: 'suave' }, 'Géneros'), chips), L('Desde el año', f.yearFrom), L('Hasta el año', f.yearTo), L('Intensidad desde', es('energyFrom', 'Cualquiera')), L('Intensidad hasta', es('energyTo', 'Cualquiera')), L('BPM desde', f.bpmFrom), L('BPM hasta', f.bpmTo), L('El artista contiene', f.artist), L('Versión', f.version)),
    h('label', { class: 'op' }, f.charts, h('span', null, 'Solo canciones que están en un ranking')), h('p', { class: 'suave' }, 'Entran las canciones que cumplen todo lo que completes. Si no ponés condiciones, la llenás a mano desde la Biblioteca.')), 'Guardar carpeta', async () => {
    const x = { id: c.id, genres: [...g], charts: f.charts.checked, name: f.name.value.trim(), artist: f.artist.value.trim(), version: f.version.value }; for (const k of ['yearFrom', 'yearTo', 'energyFrom', 'energyTo', 'bpmFrom', 'bpmTo']) x[k] = Number(f[k].value) || 0;
    if (!x.name) throw new Error('Poné un nombre para la carpeta'); const l = I.settings.custom; I.settings = await call('settings', { custom: c.id ? l.map((y) => (y.id === c.id ? x : y)) : [...l, x] }); done();
  });
}

/* ---------- Organizar ---------- */
function defOpt() { return I.settings.organize || { mode: 'copy', levels: ['genre', 'year', 'energy'], newApart: true, classicApart: false, dupMode: 'best', rename: false, lists: true, write: { energy: true, genre: false, year: false, bpm: false, names: false } }; }
function vOrganize(m) {
  const o = st.opt || (st.opt = structuredClone(defOpt())); const s = I.settings; const A = app();
  const change = () => { st.plan = null; render(); };
  const radio = (k, v, t, d) => h('label', { class: 'op' }, h('input', { type: 'radio', name: k, checked: o[k] === v, onchange: () => { o[k] = v; change(); } }), h('span', null, t, d ? h('small', null, d) : null));
  const chk = (ob, k, t, d) => h('label', { class: 'op' }, h('input', { type: 'checkbox', checked: !!ob[k], onchange: (e) => { ob[k] = e.target.checked; change(); } }), h('span', null, t, d ? h('small', null, d) : null));
  const LV = Object.fromEntries(I.levels.map((l) => [l.id, l.name])); const PRE = [['Género, año, intensidad', ['genre', 'year', 'energy']], ['Género, subgénero, año', ['genre', 'sub', 'year']], ['Época, género, año', ['epoch', 'genre', 'year']], ['Intensidad, género', ['energy', 'genre']], ['Género, artista', ['genre', 'artist']]];
  const move = (i, d) => { const l = o.levels; [l[i], l[i + d]] = [l[i + d], l[i]]; change(); };
  const left = h('div', null,
    h('section', { class: 'sec' }, h('h2', null, 'Carpetas'), h('div', { class: 'chips' }, PRE.map(([n, l]) => h('button', { type: 'button', 'aria-pressed': String(l.join() === o.levels.join()), onclick: () => { o.levels = [...l]; change(); } }, n))),
      h('p', { class: 'suave' }, '\u00a0'), h('div', null, o.levels.map((l, i) => h('div', { class: 'nivel' }, h('span', null, LV[l]), h('button', { type: 'button', class: 'ico', 'aria-label': `Subir ${LV[l]}`, disabled: !i, onclick: () => move(i, -1) }, '↑'), h('button', { type: 'button', class: 'ico', 'aria-label': `Bajar ${LV[l]}`, disabled: i === o.levels.length - 1, onclick: () => move(i, 1) }, '↓'), h('button', { type: 'button', class: 'ico', 'aria-label': `Sacar ${LV[l]}`, onclick: () => { o.levels.splice(i, 1); change(); } }, '×')))),
      o.levels.length < 5 ? h('select', { 'aria-label': 'Agregar nivel', onchange: (e) => { if (e.target.value) { o.levels.push(e.target.value); change(); } } }, h('option', { value: '' }, 'Agregar otro nivel'), I.levels.filter((l) => !o.levels.includes(l.id)).map((l) => h('option', { value: l.id }, l.name))) : null,
      chk(o, 'newApart', 'Música nueva en una carpeta aparte', `«Música nueva ${s.newYears > 1 ? `${I.year - s.newYears + 1}-` : ''}${I.year}». Cuántos años cuentan como nuevos se cambia en Ajustes.`), chk(o, 'classicApart', 'Clásicos en una carpeta aparte', `«Clásicos hasta ${I.year - s.classicAge}»`)),
    h('section', { class: 'sec' }, h('h2', null, 'Tus propias carpetas'), s.custom.length ? s.custom.map((c, i) => h('div', { class: 'fila' }, h('span', { class: 't' }, c.name), btn('Editar', () => ruleDialog(c, change), 'link'), btn('Eliminar', () => guard(async () => { I.settings = await call('settings', { custom: s.custom.filter((_, j) => j !== i) }); change(); }), 'link'))) : h('p', { class: 'suave' }, 'Creá carpetas con tus reglas, como «Entrada», «Cumbia 2000s» o «Cierre».'), btn('Crear carpeta', () => ruleDialog({}, change))),
    h('section', { class: 'sec' }, h('h2', null, 'Qué hacer con los archivos'), radio('mode', 'copy', 'Copiar a la carpeta nueva', 'Los originales quedan como están. Ocupa más espacio.'), radio('mode', 'move', 'Mover a la carpeta nueva', `No ocupa más espacio. ${A.name} va a pedir que le indiques dónde quedaron. Se puede deshacer.`), radio('mode', 'lists', `Solo crear las listas en ${A.name}`, 'No mueve ni copia nada.'),
      o.mode !== 'lists' ? h('div', { class: 'fila' }, h('span', { class: s.dest ? '' : 'suave' }, s.dest || 'Todavía no elegiste el destino'), btn(s.dest ? 'Cambiar destino' : 'Elegir destino', () => guard(async () => { I.settings = await call('pickDest'); change(); }))) : null,
      o.mode !== 'lists' ? chk(o, 'rename', 'Renombrar como «Artista - Canción»', o.mode === 'move' ? `Si movés y renombrás a la vez, a ${A.name} le cuesta más reencontrar los archivos.` : '') : null, o.mode !== 'lists' ? chk(o, 'lists', `Crear también las listas para ${A.name}`) : null),
    h('section', { class: 'sec' }, h('h2', null, 'Repetidas'), radio('dupMode', 'best', 'Dejar la mejor copia en su lugar y apartar las demás', 'Las demás van a «_Repetidas / Artista - Canción», para que las revises y las borres.'), radio('dupMode', 'all', 'Juntar todas las copias en esa carpeta'), radio('dupMode', 'off', 'No separar las repetidas')),
    h('section', { class: 'sec' }, h('h2', null, `Escribir en la canción, para verlo en ${A.name}`), chk(o.write, 'energy', 'Intensidad y velocidad', 'En Comentario, por ejemplo «Energía 5 (Fuerte) - Rápida». Conserva el comentario que ya tenía.'), chk(o.write, 'genre', 'Género corregido'), chk(o.write, 'year', 'Año de estreno'), chk(o.write, 'bpm', 'BPM, si no tenía'), chk(o.write, 'names', 'Artista y título, si no tenía'), h('p', { class: 'suave' }, o.mode === 'copy' ? 'Se escribe solo en las copias.' : 'Se guarda lo anterior para poder deshacer. Tus cues no se tocan.')));
  const right = h('div', null); drawPlan(right, o);
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Organizar'), h('p', null, 'Mirá cómo quedaría antes de tocar un solo archivo.')), h('div', { class: 'fila' }, btn(st.plan ? 'Actualizar vista previa' : 'Ver cómo quedaría', () => guard(async () => { if (o.mode !== 'lists' && !I.settings.dest) I.settings = await call('pickDest'); st.plan = await call('plan', o, null); I.settings.organize = structuredClone(o); if (st.view === 'organizar') render(); }), st.plan ? '' : 'pri'))), h('div', { class: 'cuerpo dos' }, left, right));
}
function drawPlan(el, o) {
  const p = st.plan;
  if (!p) { el.append(h('h2', null, 'Vista previa'), h('p', { class: 'suave' }, 'Elegí cómo querés las carpetas y tocá «Ver cómo quedaría».')); if (st.result) drawResult(el, st.result); return; }
  const box = (n, t) => h('div', null, h('b', null, n), h('span', null, t)); const verb = { copy: 'Copiar', move: 'Mover', lists: 'Crear listas' }[p.mode];
  const n = p.mode === 'lists' ? p.total : p.changes; const nospace = p.free !== null && p.mode === 'copy' && p.bytes > p.free;
  const by = new Map(); for (const x of p.sample) { const k = x.folders.join('\u0001'); (by.get(k) || by.set(k, []).get(k)).push(x); }
  const node = (nd, path, depth) => {
    const kids = Object.values(nd.kids).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })); const here = [...path, nd.name]; const files = by.get(here.join('\u0001')) || [];
    const d = h('details', { open: depth < 1 && kids.length > 0 && kids.length < 30 }, h('summary', null, nd.name, h('span', { class: 'c' }, N(nd.n)))); let filled = false;
    const fill = () => { if (filled) return; filled = true; d.append(...kids.map((k) => node(k, here, depth + 1)), ...files.slice(0, 60).map((f) => h('div', { class: 'arch' }, f.file))); if (files.length > 60) d.append(h('div', { class: 'arch' }, `y ${N(files.length - 60)} más`)); };
    if (d.open) fill(); d.addEventListener('toggle', () => { if (d.open) fill(); }); return d;
  };
  add(el, h('h2', null, 'Vista previa'), h('div', { class: 'resumen' }, box(N(n), p.mode === 'lists' ? 'canciones en listas' : `canciones para ${verb.toLowerCase()}`), p.mode === 'copy' ? box(size(p.bytes), p.free !== null ? `de ${size(p.free)} libres` : 'a copiar') : null, p.dups ? box(N(p.dups), 'repetidas apartadas') : null, p.tagged ? box(N(p.tagged), 'con datos escritos') : null, p.already ? box(N(p.already), 'ya estaban copiadas') : null),
    nospace ? h('p', { class: 'aviso malo' }, 'No entra en el disco de destino. Elegí otro disco, o la opción de mover.') : null,
    p.noGenre + p.noYear + p.noEnergy > 0 ? h('p', { class: 'aviso' }, `Hay canciones con datos sin completar: ${[p.noGenre && `${N(p.noGenre)} sin género`, p.noYear && `${N(p.noYear)} sin año`, p.noEnergy && `${N(p.noEnergy)} sin medir`].filter(Boolean).join(', ')}. Van a quedar en carpetas «Sin género», «Sin año» o «Sin analizar».`) : null,
    h('div', { class: 'arbol' }, Object.values(p.tree.kids).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true })).map((k) => node(k, [], 0))),
    h('div', { class: 'fin' }, btn(p.mode === 'lists' ? 'Crear listas' : `${verb} ${pl(n, 'canción', 'canciones')}`, () => guard(async () => { const id = p.id; st.plan = null; const r = await call('apply', id); st.result = r; if (st.view === 'organizar') render(); else toast('Terminó la organización'); }), 'pri', { disabled: nospace || (!n && !p.tagged && !o.lists) })));
}
function drawResult(el, r) {
  const v = { copy: 'copiadas', move: 'movidas', lists: 'procesadas' }[r.mode];
  el.append(h('div', { class: 'aviso' }, h('b', null, r.cancelled ? 'Se detuvo antes de terminar' : 'Listo'), h('p', null, r.mode === 'lists' ? '' : `${pl(r.done, 'canción', 'canciones')} ${v}. `, r.nErrors ? `${pl(r.nErrors, 'problema', 'problemas')}.` : ''), r.lists ? h('p', null, r.lists.how) : null, r.lists && I.settings.djApp !== 'serato' ? h('p', { class: 'suave' }, r.lists.where.join(', ')) : null, r.mode === 'move' ? h('p', null, `Para volver todo atrás, andá a Historial.`) : null, r.mode !== 'lists' ? btn('Abrir la carpeta', () => call('openDest')) : null));
  if (r.errors.length) el.append(h('h2', null, 'Problemas'), h('div', { class: 'arbol' }, r.errors.map((e) => h('div', { class: 'arch' }, `${e.path}: ${e.error}`))));
}

/* ---------- Repetidas ---------- */
function vDups(m) {
  const search = () => guard(async () => { st.dups = await call('dups'); render(); });
  const g = st.dups; const sure = g ? g.filter((x) => x.sure) : []; const maybe = g ? g.filter((x) => !x.sure) : [];
  const extra = sure.flatMap((x) => x.ids.filter((i) => i !== x.best)).filter((i) => st.tracks.has(i)); const sz = extra.reduce((a, i) => a + st.tracks.get(i).size, 0);
  const del = (ids) => guard(async () => { const r = await call('trash', ids); if (r.cancelled) return; st.dups = r.groups || st.dups; if (r.errors && r.errors.length) toast(`No se pudieron mandar a la papelera: ${r.errors.slice(0, 3).join(', ')}`, true); else if (r.n) toast(`${pl(r.n, 'archivo', 'archivos')} en la papelera`); render(); });
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Repetidas'), h('p', null, g ? (sure.length ? `${pl(sure.length, 'canción repetida', 'canciones repetidas')}. Si dejás solo la mejor copia liberás ${size(sz)}.` : 'No hay canciones repetidas.') : 'Encuentra archivos iguales, la misma canción en distinta calidad y el mismo audio con otro nombre.')), h('div', { class: 'fila' }, btn(g ? 'Buscar de nuevo' : 'Buscar repetidas', search, g ? '' : 'pri', { disabled: !st.tracks.size }), extra.length ? btn('Mandar las sobrantes a la papelera', () => del(extra), 'pel') : null)));
  const unm = [...st.tracks.values()].filter((t) => !t.analyzed && !t.anError).length; const c = h('div', { class: 'cuerpo' }); m.append(c);
  if (unm) c.append(h('p', { class: 'aviso' }, `Faltan medir ${pl(unm, 'canción', 'canciones')}. Sin eso no se puede comparar el audio, solo los nombres. `, btn('Medir ahora', () => runAnalyze(null).then(search), 'link')));
  const copy = (x, id) => { const t = st.tracks.get(id); if (!t) return null; const best = id === x.best; return h('div', { class: 'copia' + (best ? ' mejor' : '') }, playBtn(t), best ? h('span', { class: 'bien' }, 'Se queda') : x.sure ? btn('Conservar', () => guard(async () => { await call('bestDup', x.id, id); x.best = id; render(); }), 'link') : h('span'), h('div', null, h('div', null, t.name), h('div', { class: 'ruta' }, t.dir)), h('span', { class: 'suave num' }, [t.lossless ? t.ext.slice(1).toUpperCase() + ' sin pérdida' : `${t.ext.slice(1).toUpperCase()} ${t.bitrate} kbps`, dur(t.dur), size(t.size), t.cues ? pl(t.cues, 'cue', 'cues') : ''].filter(Boolean).join(', '))); };
  const list = (gs) => gs.slice(0, 300).map((x) => h('section', { class: 'grupo' }, h('header', null, h('div', null, h('b', null, `${x.artist} - ${x.title}`), h('div', { class: 'suave' }, x.reason)), h('div', { class: 'fila' }, btn('No son iguales', () => guard(async () => { st.dups = await call('notDup', x.ids); render(); }), 'link'), x.sure ? btn(x.ids.length > 2 ? `Borrar las otras ${x.ids.length - 1}` : 'Borrar la otra', () => del(x.ids.filter((i) => i !== x.best)), 'link') : null)), x.ids.map((i) => copy(x, i))));
  c.append(...list(sure)); if (sure.length > 300) c.append(h('p', { class: 'suave' }, `Se muestran 300 de ${N(sure.length)}.`));
  if (maybe.length) c.append(h('h2', null, 'Para revisar a mano'), h('p', { class: 'suave' }, 'Se llaman igual pero suenan distinto. No se tocan solas.'), ...list(maybe));
}

/* ---------- Rankings ---------- */
const COUNTRIES = [['ar', 'Argentina'], ['bo', 'Bolivia'], ['br', 'Brasil'], ['cl', 'Chile'], ['co', 'Colombia'], ['cr', 'Costa Rica'], ['do', 'República Dominicana'], ['ec', 'Ecuador'], ['sv', 'El Salvador'], ['es', 'España'], ['us', 'Estados Unidos'], ['gt', 'Guatemala'], ['hn', 'Honduras'], ['mx', 'México'], ['ni', 'Nicaragua'], ['pa', 'Panamá'], ['py', 'Paraguay'], ['pe', 'Perú'], ['uy', 'Uruguay'], ['ve', 'Venezuela'], ['de', 'Alemania'], ['fr', 'Francia'], ['it', 'Italia'], ['pt', 'Portugal'], ['gb', 'Reino Unido'], ['nl', 'Países Bajos'], ['ca', 'Canadá'], ['au', 'Australia'], ['jp', 'Japón']];
const DZ = [[0, 'Todos'], [71, 'Cumbia'], [122, 'Reggaetón'], [197, 'Latina'], [113, 'Dance'], [106, 'Electrónica'], [132, 'Pop'], [152, 'Rock'], [116, 'Rap y hip-hop'], [165, 'R&B'], [85, 'Alternativa'], [67, 'Salsa'], [169, 'Soul y funk'], [144, 'Reggae'], [75, 'Brasileña'], [65, 'Regional mexicano'], [464, 'Metal'], [129, 'Jazz']];
function vCharts(m) {
  const k = st.ck || (st.ck = { kind: 'apple', apple: I.settings.country, deezer: '0' }); const c = st.chart;
  const load = () => guard(async () => { st.loading = true; render(); try { st.chart = await call('chart', k.kind, k[k.kind]); } finally { st.loading = false; } if (st.view === 'rankings') render(); }).then(() => { if (st.view === 'rankings') render(); });
  const have = c ? c.rows.filter((r) => r.have).length : 0;
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Rankings'), h('p', null, 'Lo más escuchado, y cuáles ya tenés.')), h('div', { class: 'fila' },
    h('select', { 'aria-label': 'Servicio', onchange: (e) => { k.kind = e.target.value; st.chart = null; render(); } }, h('option', { value: 'apple', selected: k.kind === 'apple' }, 'Apple Music, por país'), h('option', { value: 'deezer', selected: k.kind === 'deezer' }, 'Deezer, por género')),
    k.kind === 'apple' ? h('select', { 'aria-label': 'País', onchange: (e) => { k.apple = e.target.value; load(); } }, COUNTRIES.map(([v, n]) => h('option', { value: v, selected: v === k.apple }, n))) : h('select', { 'aria-label': 'Género', onchange: (e) => { k.deezer = e.target.value; load(); } }, DZ.map(([v, n]) => h('option', { value: v, selected: String(v) === k.deezer }, n))),
    btn(c ? 'Actualizar' : 'Ver ranking', load, c ? '' : 'pri', { disabled: !!st.loading }))));
  const b = h('div', { class: 'cuerpo' }); m.append(b);
  if (st.loading) { b.append(h('p', { class: 'suave' }, 'Consultando el ranking')); return; } if (!c) return;
  b.append(h('div', { class: 'fila' }, h('p', null, `Tenés ${N(have)} de ${N(c.rows.length)}.`), btn(`Crear lista para ${app().name} con las que tengo`, () => guard(async () => { const r = await call('chartList', c.name); toast(`Lista con ${pl(r.n, 'canción', 'canciones')}. ${r.how}`); }), '', { disabled: !have }), btn('Guardar las que me faltan', () => guard(async () => { if (await call('saveMissing', c.name, c.rows.filter((r) => !r.have).map((r) => `${r.pos}. ${r.artist} - ${r.title}`))) toast('Lista guardada'); }))),
    h('table', null, h('tr', null, h('th', { class: 'num' }, 'Puesto'), h('th', null, 'Canción'), h('th', { class: 'num' }, 'Año'), h('th', null, 'En tu biblioteca'), h('th')), c.rows.map((r) => { const t = r.have && st.tracks.get(r.have); return h('tr', null, h('td', { class: 'num' }, r.pos), h('td', null, h('b', null, r.title), h('div', { class: 'suave' }, r.artist)), h('td', { class: 'num' }, r.year || ''), h('td', null, t ? h('span', { class: 'fila' }, playBtn(t), bars(t.energy)) : h('span', { class: 'suave' }, 'Falta')), h('td', null, r.url ? btn('Escuchar en el servicio', () => call('link', r.url), 'link') : null)); })));
}

/* ---------- Historial ---------- */
function vHistory(m) {
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Historial'), h('p', null, 'Cada organización queda anotada y se puede volver atrás.')))); const b = h('div', { class: 'cuerpo' }); m.append(b);
  guard(async () => {
    const l = await call('history'); if (!l.length) { b.append(h('p', { class: 'suave' }, 'Todavía no organizaste nada.')); return; }
    b.append(h('table', null, h('tr', null, h('th', null, 'Cuándo'), h('th', null, 'Qué se hizo'), h('th', null, 'Destino'), h('th')), l.map((x) => h('tr', null, h('td', null, x.at ? new Date(x.at).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }) : ''), h('td', null, [x.moved && `${pl(x.moved, 'movida', 'movidas')}`, x.copied && `${pl(x.copied, 'copiada', 'copiadas')}`, x.tagged && `${N(x.tagged)} con datos escritos`].filter(Boolean).join(', ') || 'Solo listas', x.errors ? h('div', { class: 'mal' }, pl(x.errors, 'problema', 'problemas')) : null, x.incomplete ? h('div', { class: 'mal' }, 'Se interrumpió') : null), h('td', { class: 'suave' }, x.mode === 'lists' ? '' : x.dest), h('td', null, x.undone && !x.partial ? h('span', { class: 'suave' }, 'Deshecho') : !x.canUndo ? (x.moved || x.copied || x.tagged ? h('span', { class: 'suave' }, 'Primero deshacé las más nuevas') : null) : x.moved || x.copied || x.tagged ? btn(x.partial ? 'Reintentar' : 'Deshacer', () => dialog('Deshacer esta organización', h('p', null, x.moved ? 'Las canciones vuelven a la carpeta donde estaban, con los datos que tenían.' : x.copied ? 'Las copias van a la papelera. Las que hayas cambiado después se conservan. Los originales no se tocan.' : 'Los datos escritos vuelven a como estaban.'), 'Deshacer', async () => { const r = await call('undo', x.id); toast(r.errors.length ? `Se restauraron ${N(r.restored)}, con ${pl(r.errors.length, 'problema', 'problemas')}: ${r.errors[0].error}` : `Listo: ${pl(r.restored, 'archivo restaurado', 'archivos restaurados')}${r.kept ? `, ${N(r.kept)} conservados porque cambiaron` : ''}`, r.errors.length > 0); render(); })) : null)))));
  });
}

/* ---------- Ajustes ---------- */
function vSettings(m) {
  const s = I.settings; const save = (p) => guard(async () => { I.settings = await call('settings', p); st.plan = null; render(); });
  const num = (k, a, b) => h('input', { type: 'number', min: a, max: b, value: s[k], onchange: (e) => save({ [k]: Number(e.target.value) }) }); const chk = (k, t, d) => h('label', { class: 'op' }, h('input', { type: 'checkbox', checked: s[k], onchange: (e) => save({ [k]: e.target.checked }) }), h('span', null, t, h('small', null, d)));
  const key = (k, t) => { const i = h('input', { type: 'password', autocomplete: 'off', placeholder: s.keys[k] ? 'Guardada' : 'Pegar acá' }); return h('label', { class: 'ancho' }, t, h('span', { class: 'fila junta' }, i, btn('Guardar', () => guard(async () => { I.settings = await call('keys', { [k]: i.value }); toast(i.value ? 'Clave guardada' : 'Clave eliminada'); render(); })))); };
  m.append(h('header', { class: 'cab' }, h('h1', null, 'Ajustes')), h('div', { class: 'cuerpo dos' }, h('div', null,
    h('section', { class: 'sec' }, h('h2', null, 'Programa de DJ'), h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Mezclo con', appSelect())), h('p', { class: 'suave' }, app().how), s.djApp === 'serato' ? h('div', { class: 'fila' }, h('span', { class: 'suave' }, s.seratoDir || 'Carpeta _Serato_: la de siempre, en Música'), btn('Cambiar', () => guard(async () => { I.settings = await call('pickSerato'); render(); }), 'link')) : null),
    h('section', { class: 'sec' }, h('h2', null, 'Carpetas de música'), s.folders.map((f) => h('div', { class: 'fila' }, h('span', null, f), btn('Quitar de la lista', () => guard(async () => { I.settings = await call('removeFolder', f); render(); }), 'link'))), btn('Agregar carpeta', addFolder)),
    h('section', { class: 'sec' }, h('h2', null, 'Qué es nuevo, clásico, lento o rápido'), h('div', { class: 'campos' }, h('label', null, 'Es nueva si salió en los últimos (años)', num('newYears', 1, 10)), h('label', null, 'Es un clásico después de (años)', num('classicAge', 5, 60)), h('label', null, 'Es lenta debajo de (BPM)', num('slowMax', 60, 130)), h('label', null, 'Es rápida desde (BPM)', num('fastMin', 80, 200)))),
    h('section', { class: 'sec' }, h('h2', null, 'De dónde salen los datos'), chk('trustTagBpm', 'Usar el BPM que ya trae la canción', 'Si tu programa de DJ ya la analizó, suele ser el mejor dato.'), chk('trustTagGenre', 'Tener en cuenta el género que ya trae la canción', 'Desactivalo si tus archivos vienen con géneros mal puestos.'), chk('precise', 'Buscar el año de estreno original', 'Suma MusicBrainz para no confundir compilados y reediciones. Tarda alrededor de un segundo por canción.'), h('div', { class: 'campos' }, h('label', null, 'País para buscar', h('select', { onchange: (e) => save({ country: e.target.value }) }, COUNTRIES.map(([v, n]) => h('option', { value: v, selected: v === s.country }, n))))))),
  h('div', null,
    h('section', { class: 'sec' }, h('h2', null, 'Servicios conectados'), h('p', null, 'Deezer, Apple Music y MusicBrainz funcionan sin cuenta. Podés sumar estos con tu propia clave gratuita de desarrollador:'), h('div', { class: 'campos' }, key('lastfm', 'Clave de Last.fm (mejora los subgéneros)'), key('spotifyId', 'Spotify: Client ID'), key('spotifySecret', 'Spotify: Client Secret')), h('p', { class: 'suave' }, 'Spotify pide una cuenta Premium para dar claves. Se guardan cifradas en esta PC.'), h('div', { class: 'fila' }, btn('Pedir clave de Last.fm', () => call('link', 'https://www.last.fm/api/account/create'), 'link'), btn('Pedir clave de Spotify', () => call('link', 'https://developer.spotify.com/dashboard'), 'link'))),
    h('section', { class: 'sec' }, h('h2', null, 'Privacidad'), h('p', null, 'Tu música nunca sale de la PC. Para buscar datos se envía solamente el nombre del artista y de la canción. No hay cuentas, publicidad ni estadísticas de uso.')),
    h('section', { class: 'sec' }, h('h2', null, 'Actualizaciones'), h('p', null, `Tenés la versión ${I.version}.`), btn('Buscar actualizaciones', () => guard(async () => { const r = await call('update'); if (r.version) { toast(`Hay una versión nueva: ${r.version}`); call('link', r.url); } else toast(r.none ? 'Esta copia no está vinculada a una página de descargas' : 'Tenés la última versión'); }))))));
}

/* ---------- Progreso y arranque ---------- */
function drawJobs() { $('#jobs').replaceChildren(...Object.values(st.jobs).map((j) => h('div', { class: 'job' }, h('b', null, j.label), h('span', { class: 'nota' }, j.note), j.total ? h('span', { class: 'fila num' }, `${N(j.done)} de ${N(j.total)}`, h('progress', { max: j.total, value: j.done })) : h('progress'), ['dups', 'undo'].includes(j.name) ? null : btn('Cancelar', () => call('cancel', j.name))))); }
window.mix.on('job', (j) => { if (j.end) delete st.jobs[j.name]; else st.jobs[j.name] = j; drawJobs(); if (j.end && refreshLib && st.view === 'biblioteca' && st.tracks.size) refreshLib(); });
let lazy = 0;
window.mix.on('tracks', (l) => { const was = st.tracks.size; for (const t of l) st.tracks.set(t.id, t); if (!was && st.view === 'biblioteca') { render(); return; } if (!lazy) lazy = setTimeout(() => { lazy = 0; nav(); if (st.view === 'biblioteca' && refreshLib) refreshLib(); }, 500); });
window.mix.on('gone', (ids) => { for (const i of ids) { st.tracks.delete(i); st.sel.delete(i); } st.dups = null; render(); });
window.mix.on('settings', (s) => { I.settings = s; });
(async () => { I = await call('state'); for (const t of I.tracks) st.tracks.set(t.id, t); I.tracks = null; render(); })();
