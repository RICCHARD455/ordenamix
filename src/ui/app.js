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
const ENERGY = ['Sin medir', 'Chill', 'Suave', 'Media', 'Movida', 'Fuerte', 'Explosiva', 'Para revisar'];
// Las dañadas o sospechosas no cuentan como tranquilas: van aparte.
const doubt = (t) => !t.keep && !t.missing && (t.health.level === 'bad' || t.health.issues.some((x) => ['weak', 'silence'].includes(x.code)));
const level = (t) => (doubt(t) ? 7 : t.energy);
const N = (n) => Number(n || 0).toLocaleString('es-AR');
const pl = (n, a, b) => `${N(n)} ${n === 1 ? a : b}`;
const size = (b) => (b > 1e9 ? `${(b / 1e9).toLocaleString('es-AR', { maximumFractionDigits: 1 })} GB` : `${Math.max(b ? 1 : 0, Math.round(b / 1e6)).toLocaleString('es-AR')} MB`);
const dur = (s) => `${Math.floor(s / 60)}:${String(Math.round(s % 60)).padStart(2, '0')}`;
const fold = (s) => String(s).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
// Windows no deja mover ni borrar un archivo que está sonando: se cierra antes el reproductor.
const call = (n, ...a) => { if (playing && (n === 'apply' || n === 'undo' || (/^trash/.test(n) && a[0].includes(playing)))) closePlayer(); return window.mix.call(n, ...a); };

const st = { events: [], noCover: new Set(), ev: null, mo: null, tracks: new Map(), view: 'biblioteca', sort: 'added', dir: 1, q: '', genre: '', epoch: '', energy: null, gap: '', sel: new Set(), jobs: {}, dups: null, plan: null, chart: null, last: null };
let I; // datos iniciales

function toast(msg, bad, act) { const t = h('div', { class: 'toast' + (bad ? ' malo' : '') }, h('span', null, msg), act ? btn(act[0], () => { act[1](); t.remove(); }, 'link') : null); $('#toasts').append(t); setTimeout(() => t.remove(), bad || act ? 9000 : 5000); }
async function guard(fn) { try { return await fn(); } catch (e) { toast(e.message, true); return undefined; } }
// Mientras la acción no termina, el botón queda apagado: un doble clic no la repite.
const btn = (txt, fn, cls = '', a = {}) => h('button', { class: 'btn ' + cls, type: 'button', onclick: async (e) => { const b = e.currentTarget; if (b.dataset.va) return; b.dataset.va = '1'; try { await fn(e); } finally { delete b.dataset.va; } }, ...a }, txt);
const bars = (n) => h('span', { class: `int n${n}`, role: 'img', 'aria-label': n ? `Intensidad ${n} de 6, ${ENERGY[n]}` : 'Sin medir', title: n ? `${n} ${ENERGY[n]}` : 'Sin medir' }, [1, 2, 3, 4, 5, 6].map(() => h('i')));
const app = () => I.apps.find((a) => a.id === I.settings.djApp);

/* ---------- Navegación ---------- */
const ICON = {
  biblioteca: 'M4 5h16M4 10h10M4 15h7M17 11v7M17 11l3-1M15.2 18a1.8 1.8 0 1 0 3.6 0 1.8 1.8 0 0 0-3.6 0', eventos: 'M5 6h14a1 1 0 0 1 1 1v12a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1M8 3.5V8M16 3.5V8M4 11h16M9.5 15.5l1.8 1.8 3.4-3.6',
  carpeta: 'M3.5 7a1 1 0 0 1 1-1H9l2 2.5h8.5a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1z', organizar: 'M3.5 7a1 1 0 0 1 1-1H9l2 2.5h8.5a1 1 0 0 1 1 1V18a1 1 0 0 1-1 1h-15a1 1 0 0 1-1-1zM12 12v4M10 14h4', limpieza: 'M5 7h14M10 7V4.5h4V7M7 7l1 12.5h8L17 7M10.5 11v5M13.5 11v5', repetidas: 'M9 9h10a1 1 0 0 1 1 1v9a1 1 0 0 1-1 1H9a1 1 0 0 1-1-1v-9a1 1 0 0 1 1-1M5 15H4.6A1 1 0 0 1 4 14V5a1 1 0 0 1 1-1h9a1 1 0 0 1 1 1v.5',
  rankings: 'M5 20v-6M12 20V4M19 20v-10', historial: 'M4.5 12a7.5 7.5 0 1 0 2.4-5.5L4 9M4 4.5V9h4.5M12 8v4.5l3 1.8', ajustes: 'M4 7h9M17 7h3M4 17h3M11 17h9M15 7m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0M9 17m-2 0a2 2 0 1 0 4 0a2 2 0 1 0-4 0',
  mas: 'M12 5v14M5 12h14', tilde: 'M5 12.5l4.5 4.5L19 7.5', x: 'M6 6l12 12M18 6L6 18', sube: 'M12 19V5M6 11l6-6 6 6', baja: 'M12 5v14M6 13l6 6 6-6', vuelve: 'M19 12H5M11 6l-6 6 6 6', magia: 'M12 4l1.8 5.2L19 11l-5.2 1.8L12 18l-1.8-5.2L5 11l5.2-1.8zM19 16v4M17 18h4', lapiz: 'M5 19l1-4L16 5l3 3L9 18z', manija: 'M9 6h.01M15 6h.01M9 12h.01M15 12h.01M9 18h.01M15 18h.01', volumen: 'M5 10v4h3l4 3.5v-11L8 10zM15.5 9.5a4 4 0 0 1 0 5M18 7a7.5 7.5 0 0 1 0 10',
};
const icon = (n) => { const s = document.createElementNS('http://www.w3.org/2000/svg', 'svg'); s.setAttribute('viewBox', '0 0 24 24'); s.setAttribute('class', 'ic'); s.setAttribute('aria-hidden', 'true'); const p = document.createElementNS(s.namespaceURI, 'path'); p.setAttribute('d', ICON[n]); s.append(p); return s; };
const icBtn = (n, label, fn, a = {}) => h('button', { type: 'button', class: 'ico', 'aria-label': label, title: label, onclick: (e) => { e.stopPropagation(); fn(e); }, ...a }, icon(n));
const VIEWS = { biblioteca: ['Biblioteca', vLibrary], eventos: ['Eventos', vEvents], organizar: ['Organizar', vOrganize], limpieza: ['Limpieza', vClean], rankings: ['Rankings', vCharts], historial: ['Historial', vHistory], ajustes: ['Ajustes', vSettings] };
function nav() {
  const bad = badOnes().filter((t) => t.health.level === 'bad').length + (st.dups ? st.dups.filter((g) => g.sure).length : 0);
  $('#nav').replaceChildren(h('div', { class: 'marca' }, h('img', { src: 'icon.png', alt: '' }), 'OrdenaMix'),
    h('div', { class: 'irs' }, Object.entries(VIEWS).map(([k, [n]]) => h('button', { type: 'button', class: 'ir', 'aria-current': st.view === k ? 'page' : null, onclick: () => { if (k === 'eventos') st.ev = null; go(k); } }, n, k === 'limpieza' && bad ? h('span', { class: 'cant', title: 'Para revisar' }, N(bad)) : null))),
    h('details', { class: 'yo' }, h('summary', null, I.user.name), h('div', null, btn('Cerrar sesión', signOut), h('span', null, `Versión ${I.version}`))));
}
document.addEventListener('click', (e) => { const d = $('.yo[open]'); if (d && !d.contains(e.target)) d.open = false; });
document.addEventListener('keydown', (e) => { const d = $('.yo[open]'); if (d && e.key === 'Escape') { d.open = false; d.firstChild.focus(); } });
// Las pantallas se funden entre sí en vez de cambiar de golpe.
function go(v) { const f = () => { st.view = v; render(); $('#main').focus({ preventScroll: true }); }; if (document.startViewTransition && !still.matches && v !== st.view) { const x = document.startViewTransition(f); for (const p of [x.ready, x.finished, x.updateCallbackDone]) p.catch(() => {}); } else f(); }
function render(keep) {
  const m = $('#main'); const y = m.scrollTop; const l = $('.halladas'); const ly = l ? l.scrollTop : 0; const v = keep && $('.vis'); const vy = v ? v.scrollTop : 0; const f = document.activeElement; const inside = m.contains(f); const lab = inside && f.getAttribute('aria-label');
  onPlay = null; nav(); m.replaceChildren(); m.dataset.vista = st.view; VIEWS[st.view][1](m); drawNext(); marks(); m.scrollTop = keep ? y : 0; if (!keep) return; if (vy && $('.vis')) $('.vis').scrollTop = vy;
  const n = $('.halladas'); if (n) n.scrollTop = ly;
  if (inside) { const t = lab && [...m.querySelectorAll('[aria-label]')].find((e) => e.getAttribute('aria-label') === lab); (t || m).focus({ preventScroll: true }); }
}
const evNow = (id) => st.events.find((x) => x.id === id);
// Tapa del archivo; si no trae, queda solo el botón de escuchar.
function cover(t) {
  const b = h('span', { class: 'tapa', 'aria-hidden': 'true' });
  if (!st.noCover.has(t.id)) { const i = h('img', { src: `media://cover/${t.id}`, alt: '', loading: 'lazy', decoding: 'async', onload: () => { b.classList.add('con'); }, onerror: () => { st.noCover.add(t.id); i.remove(); } }); b.append(i); }
  return b;
}
// La onda también se toca: arranca la canción desde ese punto.
function wave(t, list, cls = '') {
  const c = W.make({ t }, 'toca ' + cls); if (!t.wave) { c.title = 'Falta medir esta canción'; return c; }
  c.addEventListener('click', (e) => { e.stopPropagation(); playAt(t, list, e.offsetX / c.clientWidth); }); c.addEventListener('dblclick', (e) => e.stopPropagation()); return c;
}

/* ---------- Biblioteca ---------- */
let rows = []; let drawRows = null; let refreshLib = null;
function filtered(ignoreEnergy) {
  const q = fold(st.q).split(/\s+/).filter(Boolean); const out = [];
  for (const t of st.tracks.values()) {
    if (st.genre && t.genre !== st.genre && t.sub !== st.genre) continue;
    if (st.epoch && t.epoch.id !== st.epoch) continue;
    if (!ignoreEnergy && st.energy !== null && level(t) !== st.energy) continue;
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
  const missOn = () => [...st.tracks.values()].filter((t) => !t.on || t.on.pend).length; const missAn = () => [...st.tracks.values()].filter((t) => !t.missing && !t.anError && (!t.analyzed || (!t.wave && !t.noWave))).length;
  const prep = btn('Completar datos', () => prepare(), 'pri');
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Biblioteca'), title), h('div', { class: 'fila' }, btn('Agregar carpeta', addFolder), btn('Volver a leer', () => guard(async () => { const r = await call('scan'); toast(r.added ? `${pl(r.added, 'canción nueva', 'canciones nuevas')}` : 'No hay canciones nuevas'); })), prep)));
  const crate = h('div', { class: 'batea', role: 'group', 'aria-label': 'Filtrar por intensidad' }); m.append(crate);
  const gs = h('select', { 'aria-label': 'Género', onchange: (e) => { st.genre = e.target.value; upd(); } });
  const sel = (label, val, opts, fn) => h('select', { 'aria-label': label, onchange: (e) => { fn(e.target.value); upd(); } }, opts.map(([v, n]) => h('option', { value: v, selected: v === val }, n)));
  const yr = I.year; const s = I.settings;
  m.append(h('div', { class: 'filtros fila' }, h('input', { type: 'search', placeholder: 'Buscar por canción, artista, género o año', value: st.q, 'aria-label': 'Buscar', oninput: (e) => { st.q = e.target.value; upd(); } }), gs,
    sel('Época', st.epoch, [['', 'Todas las épocas'], ['new', `Nueva (${yr - s.newYears + 1} a ${yr})`], ['mid', 'Intermedia'], ['classic', `Clásicos (hasta ${yr - Math.max(s.classicAge, s.newYears)})`], ['none', 'Sin año']], (v) => { st.epoch = v; }),
    sel('Mostrar', st.gap, [['', 'Mostrar todo'], ['ranking', 'Están en un ranking'], ['genero', 'Les falta el género'], ['anio', 'Les falta el año'], ['error', 'No se pudieron medir'], ['falta', 'Archivo no encontrado']], (v) => { st.gap = v; })));
  const acc = h('div', { class: 'acc', hidden: true }); const rev = h('div', { class: 'acc quieta rev', hidden: true }); m.append(rev, acc);
  const H = 58; const inner = h('div'); inner.style.position = 'relative'; const vis = h('div', { class: 'vis', tabindex: 0, 'aria-label': 'Canciones' }, inner);
  const all = h('input', { type: 'checkbox', 'aria-label': 'Seleccionar todas las que se ven', onchange: (e) => { if (e.target.checked) rows.forEach((t) => st.sel.add(t.id)); else st.sel.clear(); bar(); drawRows(true); } });
  const enc = h('div', { class: 'enc' });
  const head = () => enc.replaceChildren(all, h('span'), ...[['title', 'Canción'], ['', 'Onda'], ['genre', 'Género'], ['year', 'Año'], ['bpm', 'BPM'], ['energy', 'Intensidad'], ['camelot', 'Tono'], ['state', 'Popularidad']].map(([k, n]) => (!k ? h('span', null, n) : h('button', { type: 'button', 'aria-sort': st.sort === k ? (st.dir > 0 ? 'ascending' : 'descending') : null, onclick: () => { if (st.sort === k) st.dir = -st.dir; else { st.sort = k; st.dir = ['year', 'energy'].includes(k) ? -1 : 1; } head(); upd(); } }, n + (st.sort === k ? (st.dir > 0 ? ' ▲' : ' ▼') : '')))));
  const side = h('aside', { class: 'lado', 'aria-label': 'Combinan con el que suena' });
  head(); m.append(h('div', { class: 'biblio' }, h('div', { class: 'tabla' }, enc, vis), side));
  onPlay = () => { drawSide(side); };
  let a0 = -1; let b0 = -1; const live = new Map(); // fila visible -> elemento, para no rehacerlas al desplazarse
  drawRows = (force) => {
    const a = Math.max(0, Math.floor(vis.scrollTop / H) - 6); const b = Math.min(rows.length, a + Math.ceil(vis.clientHeight / H) + 12);
    if (!force && a === a0 && b === b0) return; a0 = a; b0 = b;
    if (force) { live.clear(); inner.replaceChildren(); } else for (const [i, el] of live) if (i < a || i >= b) { el.remove(); live.delete(i); }
    const fr = document.createDocumentFragment();
    for (let i = a; i < b; i++) {
      if (live.has(i)) continue;
      const t = rows[i]; const on = st.sel.has(t.id);
      const r = h('div', { class: 'reng' + (on ? ' sel' : '') + (t.id === playing ? ' suena' : ''), 'data-fila': t.id, ondblclick: () => editDialog([t.id]) },
        h('input', { type: 'checkbox', checked: on, 'aria-label': `Seleccionar ${t.title}`, onclick: (e) => { if (e.shiftKey && st.last !== null) { const [x, y] = [Math.min(st.last, i), Math.max(st.last, i)]; for (let k = x; k <= y; k++) if (rows[k]) st.sel.add(rows[k].id); } else if (on) st.sel.delete(t.id); else st.sel.add(t.id); st.last = i; bar(); drawRows(true); } }),
        playBtn(t, () => { const l = rows.map((x) => x.id); return () => l; }), h('div', { title: `${t.dir}\n${t.name}` }, h('div', { class: 't' + (t.missing ? ' mal' : '') }, t.title || t.name), h('div', { class: 'a' }, t.artist || 'Artista desconocido')), wave(t, () => { const l = rows.map((x) => x.id); return () => l; }),
        h('div', { title: t.genreFrom ? `Según ${t.genreFrom}` : '' }, t.genre ? h('div', { class: 't' }, t.sub || t.genre) : h('span', { class: 'suave' }, 'Falta'), t.sub ? h('div', { class: 'a' }, t.genre) : null),
        h('span', { class: 'num' + (t.year ? '' : ' suave'), title: t.yearFrom ? `Según ${t.yearFrom}` : '' }, t.year || 'Falta'), h('span', { class: 'num', title: t.bpm ? `${t.speed.name}, según ${t.bpmFrom}` : '' }, t.bpm ? Math.round(t.bpm) : ''),
        doubt(t) ? h('span', { class: 'mal', title: t.health.issues.map((x) => x.text).join('\n') }, t.health.level === 'bad' ? 'Dañada' : 'Revisar') : t.anError ? h('span', { class: 'suave', title: t.anError }, 'No se pudo') : bars(t.energy), h('span', { class: 'num' }, t.camelot),
        h('span', { class: 'suave', title: t.charts.map((c) => `Puesto ${c.pos} en ${c.name}`).join('\n') }, t.charts.length ? h('span', { class: 'bien' }, `Puesto ${t.charts[0].pos}`) : t.pop ? `${t.pop} de 100` : t.on && !t.on.ok ? (t.on.pend ? 'Buscando' : 'No encontrada') : ''),
        icBtn('limpieza', `Eliminar ${t.title || t.name}`, () => erase([t.id], 'any')));
      r.style.top = `${i * H}px`; live.set(i, r); fr.append(r);
    }
    inner.append(fr);
  };
  vis.addEventListener('scroll', () => drawRows(), { passive: true });
  function bar() {
    rev.hidden = st.energy !== 7 || !rows.length || st.sel.size > 0; if (!rev.hidden) rev.replaceChildren(h('b', null, `${pl(rows.length, 'canción', 'canciones')} para revisar. Escuchalas antes de borrarlas.`), btn('Elegir todas', () => { rows.forEach((t) => st.sel.add(t.id)); bar(); drawRows(true); }), btn(`Eliminar todas (${N(rows.length)})`, () => erase(rows.map((t) => t.id), 'any')));
    const n = st.sel.size; acc.hidden = !n; all.checked = n > 0 && n >= rows.length; const ids = () => [...st.sel];
    acc.replaceChildren(...[h('b', null, pl(n, 'canción elegida', 'canciones elegidas')), btn('Editar datos', () => editDialog(ids())), btn('Mover a otra carpeta', () => moveDialog(ids())), btn('Reservar carpeta', () => folderDialog(ids())), st.events.length ? btn('Sumar a un evento', () => toEventDialog(ids())) : null, btn('Buscar de nuevo', () => runOnline(ids(), true)), btn('Medir de nuevo', () => runAnalyze(ids(), true)), n === 1 ? btn('Ver en el Explorador', () => call('show', ids()[0])) : null, n < rows.length ? btn(`Elegir todas (${N(rows.length)})`, () => { rows.forEach((t) => st.sel.add(t.id)); bar(); drawRows(true); }) : null, btn(n === 1 ? 'Eliminar' : `Eliminar elegidas (${N(n)})`, () => erase(ids(), 'any')), btn('Soltar selección', () => { st.sel.clear(); bar(); drawRows(true); })].filter(Boolean));
  }
  function upd() {
    const base = filtered(true); const cnt = [0, 0, 0, 0, 0, 0, 0, 0]; base.forEach((t) => { cnt[level(t)]++; });
    rows = st.energy === null ? base : base.filter((t) => level(t) === st.energy);
    if (st.sort !== 'added') { const k = KEY[st.sort]; rows.sort((x, y) => { const p = k(x); const q = k(y); return (p < q ? -1 : p > q ? 1 : 0) * st.dir; }); }
    const top = Math.max(1, ...cnt); crate.replaceChildren(...[1, 2, 3, 4, 5, 6, 7, 0].filter((e) => (e && e < 7) || cnt[e] || st.energy === e).map((e) => { const col = h('i', { class: `b${e}` }); col.style.height = `${cnt[e] ? 8 + 92 * Math.sqrt(cnt[e] / top) : 3}%`; return h('button', { type: 'button', class: st.energy !== null ? 'hay' : '', 'aria-pressed': st.energy === e ? 'true' : 'false', onclick: () => { st.energy = st.energy === e ? null : e; upd(); } }, h('span', { class: 'col' }, col), h('b', null, ENERGY[e]), h('span', { class: 'n' }, N(cnt[e]))); }));
    const genres = new Map(); for (const t of st.tracks.values()) if (t.genre) genres.set(t.genre, (genres.get(t.genre) || 0) + 1);
    gs.replaceChildren(h('option', { value: '' }, 'Todos los géneros'), ...[...genres].sort((x, y) => y[1] - x[1]).map(([g, n]) => h('option', { value: g, selected: g === st.genre }, `${g} (${N(n)})`)));
    title.textContent = rows.length === st.tracks.size ? pl(rows.length, 'canción', 'canciones') : `${N(rows.length)} de ${N(st.tracks.size)} canciones`;
    const p = missOn() + missAn(); prep.hidden = !p || !!(st.jobs.analyze || st.jobs.online); inner.style.height = `${rows.length * H}px`; drawRows(true); bar(); drawSide(side);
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
const appSelect = () => h('select', { onchange: (e) => guard(async () => { I.settings = await call('settings', { djApp: e.target.value }); if (st.view !== 'biblioteca') render(); }) }, I.apps.map((a) => h('option', { value: a.id, selected: a.id === I.settings.djApp }, a.name)));
const addFolder = () => guard(async () => { const n = I.settings.folders.length; I.settings = await call('addFolder'); if (I.settings.folders.length === n) return; const r = await call('scan'); render(); if (r.added) prepare(); });
async function prepare() { await Promise.all([runAnalyze(null), runOnline(null)]); }
const runAnalyze = (ids, f) => guard(async () => { const r = await call('analyze', ids, f); if (r.done) toast(`Listo: ${pl(r.done, 'canción medida', 'canciones medidas')}`); if (r.unread) toast(`No se pudo abrir ${pl(r.unread, 'archivo', 'archivos')}. Revisá si falta conectar un disco y probá de nuevo.`, true); });
const runOnline = (ids, f) => guard(async () => { const r = await call('online', ids, f); if (r.offline) toast('No hay respuesta de los servicios de música. Revisá la conexión y probá de nuevo.', true); else if (r.total) toast(`Año y género: ${N(r.found)} encontradas de ${N(r.total)}`); });

/* ---------- Reproductor: dos platos ---------- */
const keepLocal = (k, v) => { try { if (v === undefined) return localStorage.getItem(k); localStorage.setItem(k, v); } catch { /* sin almacenamiento */ } return null; };
const audio = h('audio'); let playing = ''; let queue = null; let onPlay = null; let upNext = null; let jump = null;
W.use((id) => (id === playing ? audio.currentTime / (audio.duration || (st.tracks.get(id) || {}).dur || 1) : -1), (t) => st.tracks.get(t.id) || t);
audio.addEventListener('error', () => { if (audio.getAttribute('src')) toast('No se puede escuchar este archivo acá', true); });
const marks = () => { document.querySelectorAll('.play').forEach((b) => { const on = b.dataset.id === playing && !audio.paused; b.classList.toggle('sonando', b.dataset.id === playing); b.querySelector('.pp').replaceChildren(svg(on ? PAUSE : PLAY)); }); document.querySelectorAll('[data-fila]').forEach((x) => x.classList.toggle('suena', x.dataset.fila === playing)); };
audio.addEventListener('pause', marks); audio.addEventListener('play', marks); audio.addEventListener('seeked', () => spin());
// list: función que devuelve la cola de la que sale la canción. Sin cola, sigue una que combine.
const playBtn = (t, list = null, cls = '') => h('button', { type: 'button', class: `play ${cls}` + (t.id === playing ? ' sonando' : ''), 'data-id': t.id, 'aria-label': `Escuchar ${t.title || t.name}`, onclick: (e) => { e.stopPropagation(); toggle(t, list); } }, cover(t), h('span', { class: 'pp' }, svg(t.id === playing && !audio.paused ? PAUSE : PLAY)));
const tA = h('span', { class: 'num' }, '0:00'); const tB = h('span', { class: 'num' }); const rest = h('span', { class: 'num' });
const seek = h('input', { type: 'range', min: 0, max: 1000, value: 0, 'aria-label': 'Posición', oninput: () => { if (audio.duration) { audio.currentTime = (seek.value / 1000) * audio.duration; tick(); } } });
const vol = h('input', { type: 'range', min: 0, max: 100, value: Number(keepLocal('volumen') || 80), 'aria-label': 'Volumen', oninput: () => { setVol(); keepLocal('volumen', vol.value); } }); const setVol = () => { audio.volume = Math.min(1, Math.max(0, vol.value / 100)); vol.style.setProperty('--v', `${vol.value}%`); }; setVol();
const z1 = W.deck(); const z2 = W.deck('quieta'); const sig = h('div', { class: 'plato sigue' }); const still = matchMedia('(prefers-reduced-motion:reduce)'); const calm = () => still.matches || !!(I && I.settings.lite);
let moving = false; const spin = () => { if (playing) z1.sync(audio.currentTime, moving && !audio.paused && !calm()); };
audio.addEventListener('playing', () => { moving = true; spin(); call('playing', true); }); for (const e of ['pause', 'waiting', 'ended', 'emptied']) audio.addEventListener(e, () => { moving = false; spin(); if (e !== 'waiting') call('playing', false).catch(() => {}); });
const tick = () => { const D = audio.duration || 0; const p = D ? audio.currentTime / D : 0; seek.value = p * 1000; seek.setAttribute('aria-valuetext', `${dur(Math.floor(audio.currentTime))} de ${dur(Math.floor(D))}`); tA.textContent = dur(Math.floor(audio.currentTime)); rest.textContent = D ? `quedan ${dur(Math.max(0, Math.floor(D - audio.currentTime)))}` : ''; if (playing) W.refresh(playing); spin(); };
audio.addEventListener('timeupdate', tick);
audio.addEventListener('loadedmetadata', () => { tB.textContent = dur(Math.floor(audio.duration || 0)); if (jump !== null) { audio.currentTime = jump * audio.duration; jump = null; } });
audio.addEventListener('ended', () => { if (inQueue()) advance(); });
const okKey = (a, b) => { const p = /^(\d+)([AB])$/.exec(a || ''); const q = /^(\d+)([AB])$/.exec(b || ''); if (!p || !q) return false; const d = Math.abs(p[1] - q[1]); return p[2] === q[2] ? d < 2 || d === 11 : d === 0; };
// Combinan: hasta 6% de diferencia de BPM (o el doble o la mitad) y tono compatible.
function matches(t, max = 8) {
  if (!t || !t.bpm || !t.camelot) return []; const out = []; const me = fold(t.title + t.artist);
  for (const x of st.tracks.values()) { if (x.id === t.id || x.missing || !x.bpm || !okKey(t.camelot, x.camelot) || fold(x.title + x.artist) === me) continue; const d = Math.min(...[1, 2, 0.5].map((k) => Math.abs(x.bpm * k - t.bpm))) / t.bpm; if (d <= 0.06) out.push([d * 100 + Math.abs(x.energy - t.energy) * 1.5 + (x.camelot === t.camelot ? 0 : 1), x]); }
  return out.sort((a, b) => a[0] - b[0]).slice(0, max).map((a) => a[1]);
}
// La cola guarda el lugar, porque una canción puede estar dos veces en la noche.
let qi = -1;
function setQueue(list, id) { queue = list ? list() : null; if (!queue) { qi = -1; return; } const l = queue(); const at = queue.at ? queue.at() : -1; qi = l[at] === id ? at : l.indexOf(id); }
function inQueue() { if (!queue) return null; const l = queue(); if (l[qi] !== playing) { const a = l.indexOf(playing, Math.max(0, qi)); qi = a >= 0 ? a : l.lastIndexOf(playing); } if (qi < 0) return null; for (let i = qi + 1; i < l.length; i++) { const t = st.tracks.get(l[i]); if (t && !t.missing) return { t, i }; } return null; }
function advance() { const q = inQueue(); if (q) { qi = q.i; playing = playing === q.t.id ? '' : playing; toggle(q.t); } else if (upNext) { const n = upNext; setQueue(null); toggle(n); } }
const facts = (t) => [t.bpm ? h('span', { class: 'd' }, h('b', { class: 'num' }, Math.round(t.bpm)), h('small', null, 'BPM')) : null, t.camelot ? h('span', { class: 'd' }, h('b', { class: 'num' }, t.camelot), h('small', null, 'Tono')) : null];
function drawNext() {
  const t = st.tracks.get(playing); if (!t) { upNext = null; return; } const q = inQueue();
  const n = (q && q.t) || matches(t, 1)[0] || null; if (n && upNext && n.id === upNext.id && sig.dataset.q === String(!!q) && sig.childElementCount) return; upNext = n; sig.dataset.q = String(!!q); sig.hidden = !n; if (!n) { sig.replaceChildren(); return; }
  sig.replaceChildren(z2.el, h('button', { type: 'button', class: 'rot', title: 'Pasar a esta canción', onclick: advance }, h('small', null, q ? 'Sigue' : 'Combina'), h('b', null, n.title || n.name), h('span', null, n.artist)), h('div', { class: 'dat' }, facts(n), h('span', { class: 'num resta' }, `dura ${dur(n.dur)}`)));
clearTimeout(st.z2); z2.set(null); st.z2 = setTimeout(() => { if (upNext === n && z1.el.clientWidth) z2.set(n); }, 2500);
}
function drawSide(el) {
  const t = st.tracks.get(playing); el.hidden = !t; if (!t) return; const l = matches(t, 12);
  el.replaceChildren(h('h2', null, 'Combinan con el que suena'), h('p', { class: 'suave' }, l.length ? 'Por BPM y tono, de tu biblioteca' : t.bpm && t.camelot ? 'No hay otra con BPM y tono parecidos.' : 'Falta medir la canción que suena.'), ...l.map((x) => h('div', { class: 'par', 'data-fila': x.id }, playBtn(x), h('div', { class: 'tt' }, h('b', null, x.title), h('span', null, x.artist)), h('span', { class: 'num' }, `${Math.round(x.bpm)}, ${x.camelot}`), wave(x))));
}
// Espacio: pausa. Flechas con Ctrl: 10 segundos. Ctrl+F: buscar.
document.addEventListener('keydown', (e) => {
  if (!I || document.querySelector('dialog[open]')) return; const el = e.target; const typing = el.matches('input:not([type=checkbox]):not([type=range]),select,textarea');
  if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'f') { const b = $('#main input[type=search]'); if (b) { e.preventDefault(); b.focus(); b.select(); } return; }
  if (!playing || typing) return;
  if (e.key === ' ' && !e.repeat && !el.matches('button,summary,input:not([type=range])')) { e.preventDefault(); toggle(st.tracks.get(playing)); }
  if (e.ctrlKey && (e.key === 'ArrowLeft' || e.key === 'ArrowRight') && audio.duration) { e.preventDefault(); audio.currentTime = Math.min(audio.duration - 0.2, Math.max(0, audio.currentTime + (e.key === 'ArrowLeft' ? -10 : 10))); tick(); }
});
function closePlayer() { audio.pause(); const was = playing; playing = ''; setQueue(null); upNext = null; jump = null; audio.removeAttribute('src'); audio.load(); z1.set(null); z2.set(null); $('#player').hidden = true; ambient(); sig.replaceChildren(); marks(); if (was) W.refresh(was); if (onPlay) onPlay(); }
function drawPlayer(t) {
  const P = $('#player'); P.hidden = false; const small = P.classList.contains('chico');
  const fold_ = icBtn(small ? 'baja' : 'sube', small ? 'Agrandar las ondas' : 'Achicar las ondas', () => { P.classList.toggle('chico'); keepLocal('chico', P.classList.contains('chico') ? '1' : ''); drawPlayer(t); });
  P.replaceChildren(h('div', { class: 'plato' }, z1.el, h('div', { class: 'rot' }, h('b', null, t.title || t.name), h('span', null, t.artist)), h('div', { class: 'dat' }, facts(t), t.energy ? h('span', { class: 'd ene' }, h('b', { class: 'num' }, `${t.energy} de 6`), h('small', null, 'Intensidad')) : null, h('span', { class: 'resta' }, rest))),
    sig, h('div', { class: 'mando' }, playBtn(t, undefined), h('div', { class: 'tt' }, h('b', null, t.title || t.name), h('span', null, t.artist)), h('span', { class: 'reloj suave' }, tA, ' de ', tB)),
    h('div', { class: 'larga' }, W.make({ t }), seek), h('div', { class: 'extra' }, h('label', { class: 'vol' }, icon('volumen'), vol), fold_, icBtn('x', 'Cerrar reproductor', closePlayer)));
  spin(); drawNext();
}
function toggle(t, list) {
  if (playing === t.id && !audio.paused) { audio.pause(); return; }
  if (list || playing !== t.id) { if (list !== undefined) setQueue(list, t.id); else if (queue && !queue().includes(t.id)) setQueue(null); }
  if (playing !== t.id) {
    const was = playing;
    playing = t.id; jump = null; moving = false; z1.set(t); audio.src = `media://track/${t.id}`; tA.textContent = '0:00'; tB.textContent = dur(t.dur); rest.textContent = ''; seek.value = 0; upNext = null; sig.replaceChildren(); drawPlayer(t); ambient(); if (was) W.refresh(was); if (onPlay) onPlay();
  } else drawNext();
  audio.play().catch(() => {});
}
function playAt(t, list, u) { if (playing === t.id && list) { setQueue(list, t.id); drawNext(); } if (playing === t.id && audio.duration) { audio.currentTime = u * audio.duration; audio.play().catch(() => {}); return; } if (playing === t.id) { jump = u; return; } toggle(t, list || null); jump = u; }

/* ---------- Diálogos ---------- */
function dialog(title, body, okText, onOk) {
  const d = h('dialog', { 'aria-label': title }); const err = h('p', { class: 'mal' });
  d.append(h('form', { method: 'dialog', onsubmit: async (e) => { e.preventDefault(); if (d.dataset.va) return; d.dataset.va = '1'; try { await onOk(); d.close(); } catch (x) { err.textContent = x.message; } finally { delete d.dataset.va; } } }, h('h2', null, title), body, err, h('div', { class: 'fin' }, btn('Cancelar', () => d.close()), h('button', { class: 'btn pri', type: 'submit' }, okText))));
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
// Mueve los archivos ahora mismo. Se puede repetir las veces que haga falta.
function moveDialog(ids) {
  const s = I.settings; const l = s.treeRoot ? s.tree : []; const sel = h('select', null, l.map((f) => h('option', { value: f.id }, f.path.join(' / '))), h('option', { value: 'otra' }, 'Otra carpeta de la PC…'));
  dialog(`Mover ${pl(ids.length, 'canción', 'canciones')}`, h('div', null, h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'A qué carpeta', sel)), h('p', { class: 'suave' }, `Se mueven los archivos ahora. ${s.djApp === 'serato' ? 'Tus crates de Serato se corrigen solos: tenelo cerrado. ' : ''}Se puede deshacer desde Historial.`)), 'Mover', async () => {
    const r = await call('moveTo', ids, sel.value); if (!r) return; I.settings = (await call('look')) || I.settings; st.sel.clear(); st.plan = null;
    toast(`${pl(r.moved, 'canción movida', 'canciones movidas')} a ${r.dest}.${r.linked ? ` ${linkText(r.linked)}` : ''}${r.errors.length ? ` ${pl(r.errors.length, 'no se pudo mover', 'no se pudieron mover')}: ${r.errors[0].error}` : ''}`, r.errors.length > 0 || !!(r.linked && r.linked.failed)); if (st.view === 'biblioteca') render();
  });
}
function folderDialog(ids) {
  const s = h('select', null, h('option', { value: '' }, 'La que corresponda (automático)'), I.settings.custom.map((c) => h('option', { value: c.id }, c.name))); const n = h('input', { type: 'text', placeholder: 'Por ejemplo: Entrada de quinceañera', maxlength: 80 });
  dialog('Reservar carpeta para cuando organices', h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Carpeta', s), h('label', { class: 'ancho' }, 'O creá una nueva', n)), 'Asignar carpeta', async () => {
    let id = s.value; const name = n.value.trim();
    if (name) { I.settings = await call('settings', { custom: [...I.settings.custom, { name }] }); id = I.settings.custom[I.settings.custom.length - 1].id; }
    await call('edit', ids, { folder: id }); toast('Reservadas. Todavía no se movieron: van a ir ahí cuando uses Organizar.');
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
function defOpt() { return I.settings.organize || { mode: 'copy', levels: ['genre', 'sub'], newApart: true, classicApart: false, dupMode: 'best', rename: false, lists: false, scheme: 'levels', keep: true, grow: true, few: 5, join: {}, write: { energy: true, genre: false, year: false, bpm: false, names: false } }; }
// Cada forma se explica con una canción de la propia biblioteca.
const FORMS = [['Por género', ['genre']], ['Por género y estilo', ['genre', 'sub']], ['Por género y año', ['genre', 'year']], ['Por género y época', ['genre', 'epoch']], ['Por género y artista', ['genre', 'artist']], ['A fondo', ['genre', 'sub', 'epoch', 'artist', 'energy']]];
const SPLIT = [['Pocas y grandes', 150, 15], ['Equilibradas', 60, 8], ['Muchas y chicas', 20, 3]];
const LEVEL_OF = { genre: (t) => t.genre, sub: (t) => t.sub, year: (t) => t.year && String(t.year), decade: (t) => t.year && `Años ${Math.floor(t.year / 10) * 10}`, epoch: (t) => t.epoch.name, energy: (t) => t.energy && `${t.energy} ${ENERGY[t.energy]}`, speed: (t) => t.speed.name, artist: (t) => t.artist.split(/,|\sft\.?\s|\sfeat\.?\s/i)[0], version: (t) => t.version };
function sampleSong() {
  const n = new Map(); for (const t of st.tracks.values()) if (t.genre && t.genre !== 'Electrónica') n.set(t.genre, (n.get(t.genre) || 0) + 1); const g = [...n].sort((a, b) => b[1] - a[1]).map((x) => x[0]); let best = null; let max = -1;
  for (const t of st.tracks.values()) { if (!t.genre || t.missing) continue; const v = (t.sub ? 3 : 0) + (t.year ? 3 : 0) + (t.artist && t.artist.length < 18 ? 2 : 0) + (t.energy ? 1 : 0) + (t.genre === g[0] ? 2 : 0) + (t.title && t.title.length < 20 ? 1 : 0); if (v > max) { max = v; best = t; if (v === 12) break; } } return best;
}
const trail = (names) => h('span', { class: 'ruta' }, names.filter(Boolean).map((x) => h('span', null, x)));
const liveKey = (o) => JSON.stringify([o.scheme, o.levels, o.newApart, o.classicApart, o.smart, o.max, o.min, o.few, o.join, o.mode, o.keep, o.grow, o.rename, o.dupMode, I.settings.dest, I.settings.tree, I.settings.custom, I.settings.newYears, I.settings.classicAge, st.tracks.size]);
let liveTimer = null; let liveRun = 0;
function live(o, draw) {
  const k = liveKey(o); if (st.live && st.live.key === k && !st.live.old) return; if (st.live) st.live.old = true; clearTimeout(liveTimer); const run = ++liveRun;
  liveTimer = setTimeout(async () => { let d; try { d = await call('peek', o); } catch (e) { d = { error: e.message }; } if (run !== liveRun) return; st.live = { key: k, d }; if (st.view === 'organizar') draw(); }, 250);
}
function vOrganize(m) {
  const o = st.opt || (st.opt = structuredClone(defOpt())); const s = I.settings; const A = app();
  if (o.smart === undefined) { o.smart = true; o.lists = false; } // ajustes de una versión anterior
  o.few = o.few || 0; o.join = o.join || {}; o.max = o.max || 60; o.min = o.min || 8; for (const k of ['keep', 'grow']) if (o[k] === undefined) o[k] = true;
  const own = o.scheme === 'mine'; const known_ = FORMS.find(([, l]) => l.join() === o.levels.join()); const free = !own && (st.free || !known_);
  const change = () => { st.result = null; render(); };
  const radio = (k, v, t, d) => h('label', { class: 'op' }, h('input', { type: 'radio', name: k, checked: o[k] === v, onchange: () => { o[k] = v; change(); } }), h('span', null, t, d ? h('small', null, d) : null));
  const chk = (ob, k, t, d) => h('label', { class: 'op' }, h('input', { type: 'checkbox', checked: !!ob[k], onchange: (e) => { ob[k] = e.target.checked; change(); } }), h('span', null, t, d ? h('small', null, d) : null));
  const LV = Object.fromEntries(I.levels.map((l) => [l.id, l.name])); const move = (i, d) => { const l = o.levels; [l[i], l[i + d]] = [l[i + d], l[i]]; change(); };
  const song = sampleSong(); const path = (l) => (song ? l.map((x) => LEVEL_OF[x](song)) : l.map((x) => LV[x].replace(/ \(.*/, '')));
  const card = (on, name, ex, pick) => h('button', { type: 'button', class: 'forma', 'aria-pressed': String(on), onclick: pick }, h('b', null, name), ex);
  const forms = h('div', { class: 'formas' }, FORMS.map(([n, l]) => card(!own && !free && l.join() === o.levels.join(), n, trail(path(l)), () => { o.scheme = 'levels'; o.levels = [...l]; st.free = false; change(); })),
    card(own, 'Como mis carpetas', h('span', { class: 'suave' }, s.tree.length ? `Copia tus ${N(s.tree.length)} carpetas` : 'La app copia las carpetas que ya armaste'), () => { o.scheme = 'mine'; st.free = false; change(); }), card(free, 'A mi medida', free ? trail(path(o.levels)) : h('span', { class: 'suave' }, 'Elegís cada nivel y el orden'), () => { o.scheme = 'levels'; st.free = true; change(); }));
  const editor = free ? h('div', { class: 'medida' }, o.levels.map((l, i) => h('div', { class: 'nivel' }, h('span', null, LV[l]), h('button', { type: 'button', class: 'ico', 'aria-label': `Subir ${LV[l]}`, disabled: !i, onclick: () => move(i, -1) }, icon('sube')), h('button', { type: 'button', class: 'ico', 'aria-label': `Bajar ${LV[l]}`, disabled: i === o.levels.length - 1, onclick: () => move(i, 1) }, icon('baja')), h('button', { type: 'button', class: 'ico', 'aria-label': `Sacar ${LV[l]}`, onclick: () => { o.levels.splice(i, 1); change(); } }, icon('x')))),
    o.levels.length < 5 ? h('select', { 'aria-label': 'Agregar nivel', onchange: (e) => { if (e.target.value) { o.levels.push(e.target.value); change(); } } }, h('option', { value: '' }, 'Agregar otro nivel'), I.levels.filter((l) => !o.levels.includes(l.id)).map((l) => h('option', { value: l.id }, l.name))) : null) : null;
  const from = I.year - s.newYears + 1; const more = (id, t, ...k) => { const d = h('details', { class: 'mas', open: !!(st.more || {})[id] }, h('summary', null, t), h('div', null, k)); d.addEventListener('toggle', () => { (st.more = st.more || {})[id] = d.open; }); return d; };
  const left = h('div', null,
    h('section', { class: 'sec' }, h('h2', null, '¿Cómo querés las carpetas?'), song && !own ? h('p', { class: 'suave' }, 'Ejemplo con ', h('b', null, song.title), `, de ${song.artist || 'tu Biblioteca'}.`) : null, forms, editor,
      own ? null : [chk(o, 'newApart', 'Lo nuevo, en una carpeta aparte', `«Música nueva ${from}-${I.year}», y adentro la misma forma.`), chk(o, 'classicApart', 'Los clásicos, en una carpeta aparte', `«Clásicos hasta ${I.year - Math.max(s.classicAge, s.newYears)}»`)]),
    own ? treeBox(o, change, chk) : h('section', { class: 'sec' }, h('h2', null, '¿Cuántas carpetas?'), h('div', { class: 'chips' }, SPLIT.map(([n, a, b]) => h('button', { type: 'button', 'aria-pressed': String(o.smart && o.max === a && o.min === b), onclick: () => { Object.assign(o, { smart: true, max: a, min: b }); change(); } }, n)), h('button', { type: 'button', 'aria-pressed': String(!o.smart), onclick: () => { o.smart = false; change(); } }, 'Todas, sin límite')),
      h('p', { class: 'suave nota' }, o.smart ? `Una carpeta se divide si tiene más de ${o.max} canciones. Si adentro quedarían menos de ${o.min}, no se crea otra: esas canciones quedan sueltas en la carpeta de arriba.` : 'Se crean todos los niveles siempre, aunque una carpeta quede con un solo tema.')),
    h('section', { class: 'sec' }, h('h2', null, '¿Qué hago con los archivos?'), radio('mode', 'copy', 'Copiar', 'Los originales quedan como están. Ocupa más espacio.'), radio('mode', 'move', 'Mover', 'No ocupa más espacio y se puede deshacer.'), radio('mode', 'lists', `Nada, solo crear las listas en ${A.name}`, 'No mueve ni copia.'),
      o.mode !== 'lists' ? h('div', { class: 'fila destino' }, h('span', { class: s.dest ? '' : 'suave' }, s.dest ? `Van a ${s.dest}` : 'Falta elegir adónde van'), btn(s.dest ? 'Cambiar' : 'Elegir carpeta', () => guard(async () => { I.settings = await call('pickDest'); change(); }), s.dest ? '' : 'pri')) : null,
      o.mode !== 'lists' && s.djApp === 'serato' ? h('div', { class: 'aviso crate' }, h('b', null, 'Los crates que creaste no cambian'), h('p', null, o.mode === 'move' ? 'Siguen con las mismas canciones y en el mismo orden. Solo se actualiza dónde está cada archivo, para que Serato lo encuentre. Antes se guarda un respaldo.' : 'Al copiar, tus crates siguen usando los originales. No se tocan.')) : null,
      o.mode !== 'lists' ? chk(o, 'lists', `Crear además ${s.djApp === 'serato' ? 'crates nuevos' : `listas nuevas en ${A.name}`} con estas carpetas`, s.djApp === 'serato' ? 'Quedan aparte, adentro de «OrdenaMix», sin mezclarse con los tuyos.' : '') : null),
    more('anios', 'Qué es nuevo y qué es clásico', yearsBox(change)), own ? null : more('generos', 'Unir o simplificar géneros', genreBox(o, change)),
    more('especiales', 'Carpetas especiales con mis reglas', h('p', { class: 'suave' }, 'Por ejemplo «Entrada», «Cumbia 2000s» o «Cierre».'), s.custom.map((c, i) => h('div', { class: 'fila' }, h('span', { class: 't' }, c.name), btn('Editar', () => ruleDialog(c, change), 'link'), btn('Eliminar', () => guard(async () => { I.settings = await call('settings', { custom: s.custom.filter((_, j) => j !== i) }); change(); }), 'link'))), btn('Crear carpeta', () => ruleDialog({}, change))),
    more('repetidas', 'Repetidas', radio('dupMode', 'best', 'Apartar las que sobran', 'La mejor copia queda en su lugar. Las demás van a «_Repetidas».'), radio('dupMode', 'all', 'Juntar todas las copias en «_Repetidas»', 'También va la mejor, así que ahí no sobran todas: dejá una de cada canción.'), radio('dupMode', 'off', 'No separarlas')),
    more('datos', 'Nombre y datos de cada canción', o.mode !== 'lists' ? chk(o, 'rename', 'Renombrar el archivo como «Artista - Canción»') : null, h('p', { class: 'suave nota' }, `Escribir en la canción, para verlo en ${A.name}:`), chk(o.write, 'energy', 'Intensidad y velocidad', 'En Comentario, por ejemplo «Energía 5 (Fuerte) - Rápida». Conserva el comentario que ya tenía.'), chk(o.write, 'genre', 'Género corregido'), chk(o.write, 'year', 'Año de estreno'), chk(o.write, 'bpm', 'BPM, si no tenía'), chk(o.write, 'names', 'Artista y título, si no tenía'), h('p', { class: 'suave' }, o.mode === 'copy' ? 'Se escribe solo en las copias.' : 'Se guarda lo anterior para poder deshacer. Tus cues no se tocan.')));
  const right = h('div', { class: 'vista' }); const draw = () => { if (!right.isConnected) return; right.replaceChildren(); drawPlan(right, o); };
  live(o, draw); drawPlan(right, o);
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Organizar'), h('p', null, 'Elegí una forma y mirá al lado cómo quedaría. No se toca nada hasta que confirmes.'))), h('div', { class: 'cuerpo dos' }, left, right));
}
// Desde cuándo es nueva y hasta cuándo es clásica, en años de verdad.
function yearsBox(change) {
  const s = I.settings; const save = (p) => guard(async () => { I.settings = await call('settings', p); change(); }); const from = I.year - s.newYears + 1; const to = I.year - Math.max(s.classicAge, s.newYears);
  const sel = (label, v, list, f) => h('label', null, label, h('select', { onchange: (e) => f(Number(e.target.value)) }, list.map((y) => h('option', { value: y, selected: y === v }, y)))); const run = (a, n) => Array.from({ length: n }, (_, i) => a - i);
  return h('section', { class: 'sec' }, h('h2', null, 'Qué es nuevo y qué es clásico'), h('div', { class: 'campos' }, sel('Es nueva desde', from, run(I.year, 10), (y) => save({ newYears: I.year - y + 1, ...(to === from - 1 ? { classicAge: I.year - y + 1 } : {}) })), sel('Es clásica hasta', to, run(from - 1, 50), (y) => save({ classicAge: I.year - y }))),
    h('p', { class: 'suave nota' }, to === from - 1 ? `Todo lo anterior a ${from} es clásico.` : `De ${to + 1} a ${from - 1} es «no tan viejo»: lo que queda entre lo nuevo y lo clásico. Para correrlo, cambiá hasta qué año es clásica.`), to === from - 1 ? null : btn(`Que todo lo anterior a ${from} sea clásico`, () => save({ classicAge: s.newYears })));
}
const ruleText = (f) => { const t = [f.genres.join(', '), f.when ? { new: 'nuevas', mid: 'no tan viejas', classic: 'clásicos' }[f.when] : f.yearFrom && f.yearFrom === f.yearTo ? String(f.yearFrom) : f.yearFrom || f.yearTo ? `${f.yearFrom || 'antes'} a ${f.yearTo || 'hoy'}` : ''].filter(Boolean).join(', '); return t || 'La llenás a mano'; };
const under = (f, p) => f.path.length > p.length && p.every((x, i) => f.path[i] === x);
function treeBox(o, change, chk) {
  const s = I.settings; const l = s.tree; const save = (tree) => guard(async () => { I.settings = await call('settings', { tree }); change(); });
  const read = () => guard(async () => { I.settings = await call('readTree'); change(); }); const none = I.settings.classicAge <= I.settings.newYears;
  return h('section', { class: 'sec' }, h('h2', null, 'Mis carpetas'), h('div', { class: 'fila' }, btn(l.length ? 'Volver a leer mis carpetas' : 'Leer mis carpetas', read, l.length ? '' : 'pri'), btn('Agregar carpeta', () => folderRule(null, [], change))),
    l.length ? null : h('p', { class: 'suave nota' }, 'Elegí la carpeta que las tiene a todas adentro, por ejemplo «PLAYLIST SABADO». Solo se leen los nombres.'),
    s.treeRoot && l.length ? h('div', { class: 'fila nota' }, h('span', { class: 'suave' }, `Leídas de ${s.treeRoot}`), s.dest !== s.treeRoot ? btn('Ordenar adentro de esa misma carpeta', () => guard(async () => { I.settings = await call('useTreeRoot'); change(); }), 'link') : null) : null,
    l.length ? h('div', { class: 'mias' }, l.map((f) => h('div', { class: `mia n${Math.min(f.path.length, 4)}` }, h('div', { class: 't' }, h('b', null, f.path[f.path.length - 1]), h('span', { class: 'suave' }, ruleText(f), f.when === 'mid' && none ? ' (hoy no le toca ningún año)' : '')), btn('Editar', () => folderRule(f, f.path.slice(0, -1), change), 'link'), f.path.length < 2 || l.some((x) => under(x, f.path)) ? btn('Sumar adentro', () => folderRule(null, f.path, change), 'link') : null, btn('Quitar', () => save(l.filter((x) => x !== f && !under(x, f.path))), 'link')))) : null,
    l.length ? h('p', { class: 'suave nota' }, 'Quitar una de esta lista no borra la carpeta de tu PC. Lo que no entre en ninguna va a «_Otros», por género.') : null,
    chk(o, 'keep', 'No mover lo que ya está en una de mis carpetas', 'Las que llenás a mano, como «Entrada», no se tocan nunca.'), chk(o, 'grow', 'Crear las que falten', 'Con el mismo nombre: si tenés «POP 2024» y aparece una de 2026, crea «POP 2026». Si usás «NO TAN VIEJO» en un género, también lo crea en los otros que tengan clásicos.'));
}
function folderRule(f, parent, change) {
  const c = f || { genres: [], when: '', yearFrom: 0, yearTo: 0 }; const g = new Set(c.genres); const chips = h('div', { class: 'chips' }); const L = (n, e, w) => h('label', { class: w ? 'ancho' : '' }, n, e);
  const draw = () => chips.replaceChildren(...[...g].map((x) => h('button', { type: 'button', 'aria-pressed': 'true', title: 'Sacar', onclick: () => { g.delete(x); draw(); } }, `${x} ×`)), h('select', { 'aria-label': 'Sumar género', onchange: (e) => { const [a, b] = e.target.value.split('|'); if (a) g.add(b || a); draw(); } }, h('option', { value: '' }, 'Sumar género'), genreOptions('').slice(1))); draw();
  const name = h('input', { type: 'text', value: f ? f.path[f.path.length - 1] : '', maxlength: 80, required: true }); const a = h('input', { type: 'number', min: 1900, max: 2100, value: c.yearFrom || '' }); const b = h('input', { type: 'number', min: 1900, max: 2100, value: c.yearTo || '' });
  const when = h('select', null, [['', 'Cualquiera, o los años de abajo'], ['new', 'Nuevas'], ['mid', 'No tan viejas, entre nuevas y clásicos'], ['classic', 'Clásicos']].map(([v, n]) => h('option', { value: v, selected: c.when === v }, n)));
  dialog(f ? 'Editar carpeta' : parent.length ? `Carpeta nueva en ${parent.join(' / ')}` : 'Carpeta nueva', h('div', null, h('div', { class: 'campos' }, L('Nombre', name, 1), h('div', { class: 'ancho' }, h('span', { class: 'suave' }, 'Géneros'), chips), L('Época', when, 1), L('Desde el año', a), L('Hasta el año', b)), h('p', { class: 'suave' }, 'Si no elegís género ni época, la carpeta la llenás vos y la app no la toca.')), 'Guardar carpeta', async () => {
    const n = name.value.trim(); if (!n) throw new Error('Poné un nombre para la carpeta'); const l = I.settings.tree; const p = [...parent, n]; if (l.some((x) => x !== f && x.path.join('/').toLowerCase() === p.join('/').toLowerCase())) throw new Error('Ya hay una carpeta con ese nombre');
    const x = { id: f ? f.id : '', path: p, genres: [...g], when: when.value, yearFrom: when.value ? 0 : Number(a.value) || 0, yearTo: when.value ? 0 : Number(b.value) || 0 }; let tree;
    if (f) tree = l.map((y) => (y === f ? x : under(y, f.path) ? { ...y, path: [...p, ...y.path.slice(f.path.length)] } : y)); else { let i = l.length; if (parent.length) { i = l.findIndex((y) => y.path.join('/') === parent.join('/')) + 1; while (i < l.length && under(l[i], parent)) i++; } tree = [...l.slice(0, i), x, ...l.slice(i)]; }
    I.settings = await call('settings', { tree }); change();
  });
}
// Qué tan general es el género: solo el principal o con subgéneros, y qué se junta.
function genreBox(o, change) {
  const g = o.levels.indexOf('genre'); if (g < 0) return null; const names = I.genres.map((x) => x.name).sort((a, b) => a.localeCompare(b, 'es')); const hasSub = o.levels.includes('sub');
  const pick = (sub) => { o.levels = o.levels.filter((l) => l !== 'sub'); if (sub) o.levels.splice(o.levels.indexOf('genre') + 1, 0, 'sub'); o.levels = o.levels.slice(0, 5); change(); };
  const opt = (on, t, d, f) => h('label', { class: 'op' }, h('input', { type: 'radio', name: 'detalle', checked: on, onchange: f }), h('span', null, t, h('small', null, d)));
  const a = h('select', { 'aria-label': 'Género para unir' }, h('option', { value: '' }, 'Elegí un género'), names.filter((n) => !o.join[n]).map((n) => h('option', { value: n }, n))); const b = h('select', { 'aria-label': 'Se une con' }, h('option', { value: '' }, 'se une con'), names.map((n) => h('option', { value: n }, n)));
  const unite = () => { if (!a.value || !b.value) return; if (a.value === b.value) { toast('Elegí dos géneros distintos', true); return; } if (o.join[b.value]) { toast(`${b.value} ya está unido con ${o.join[b.value]}. Elegí ese.`, true); return; } for (const [k, v] of Object.entries(o.join)) if (v === a.value) o.join[k] = b.value; o.join[a.value] = b.value; change(); };
  return h('section', { class: 'sec' }, h('h2', null, 'Géneros'), opt(!hasSub, 'Solo el género principal', 'Todo el rock junto en «Rock».', () => pick(false)), opt(hasSub, 'Género principal y adentro el subgénero', 'Por ejemplo «Rock / Rock nacional».', () => pick(true)),
    h('h3', null, 'Generalizar los que tienen pocas canciones'), h('select', { 'aria-label': 'Generalizar los que tienen pocas canciones', onchange: (e) => { o.few = Number(e.target.value); change(); } }, [[0, 'No juntar'], [3, 'Menos de 3 canciones'], [5, 'Menos de 5 canciones'], [10, 'Menos de 10 canciones'], [20, 'Menos de 20 canciones']].map(([v, n]) => h('option', { value: v, selected: v === o.few }, n))),
    h('p', { class: 'suave nota' }, o.few ? 'Un subgénero chico va suelto en la carpeta de su género. Un género chico va con uno parecido que tenga más música: dos temas de blues, por ejemplo, van a «Rock». Si no hay ninguno parecido, conserva su carpeta.' : 'Cada género y subgénero tiene su carpeta, aunque sea para una sola canción.'),
    h('h3', null, 'Unir géneros a tu gusto'), Object.entries(o.join).map(([x, y]) => h('div', { class: 'fila' }, h('span', { class: 't' }, `${x} va con ${y}`), btn('Separar', () => { delete o.join[x]; change(); }, 'link'))), h('div', { class: 'fila unir' }, a, b, btn('Unir', unite)));
}
function drawPlan(el, o) {
  if (st.result) { drawResult(el, st.result); return; }
  const L = st.live; const p = L && L.d; const verb = { copy: 'Copiar', move: 'Mover', lists: 'Crear las listas de' }[o.mode];
  if (!st.tracks.size) { el.append(h('h2', null, 'Así quedaría'), h('p', { class: 'suave' }, 'Primero agregá tu música en Biblioteca.')); return; }
  if (!p) { el.append(h('h2', null, 'Así quedaría'), h('p', { class: 'suave' }, 'Armando la vista previa…')); return; }
  if (p.error) { el.append(h('h2', null, 'Así quedaría'), h('p', { class: 'aviso' }, p.error), btn('Probar de nuevo', () => { st.live = null; render(); })); return; }
  const n = p.mode === 'lists' ? p.total : p.changes; const nospace = p.free !== null && p.mode === 'copy' && p.bytes > p.free;
  const by = new Map(); for (const x of p.sample) { const k = x.folders.join('\u0001'); (by.get(k) || by.set(k, []).get(k)).push(x); }
  const order = (a, b) => (a.name === 'Sin género') - (b.name === 'Sin género') || (a.name[0] === '_') - (b.name[0] === '_') || a.name.localeCompare(b.name, 'es', { numeric: true });
  const node = (nd, path) => {
    const kids = Object.values(nd.kids).sort(order); const here = [...path, nd.name]; const id = here.join('\u0001'); const files = by.get(id) || []; const loose = nd.n - kids.reduce((a, k) => a + k.n, 0); const open = st.openDirs || (st.openDirs = new Set());
    const d = h('details', { open: open.has(id) }, h('summary', null, icon('carpeta'), h('span', { class: 't' }, nd.name), h('span', { class: 'c' }, kids.length ? `${pl(kids.length, 'carpeta', 'carpetas')}, ${pl(nd.n, 'canción', 'canciones')}` : pl(nd.n, 'canción', 'canciones')))); let filled = false;
    const fill = () => { if (filled) return; filled = true; add(d, kids.map((k) => node(k, here)), files.map((f) => h('div', { class: 'arch' }, f.file)), loose > files.length ? h('div', { class: 'arch' }, `y ${pl(loose - files.length, 'canción', 'canciones')} más`) : null); };
    if (d.open) fill(); d.addEventListener('toggle', () => { if (d.open) { open.add(id); fill(); } else open.delete(id); }); return d;
  };
  add(el, h('div', { class: 'vistacab' }, h('h2', null, 'Así quedaría'), h('span', { class: 'suave', role: 'status' }, L.old ? 'Actualizando…' : `${pl(p.folders, 'carpeta', 'carpetas')} para ${pl(p.total, 'canción', 'canciones')}`)),
    h('div', { class: `arbol${L.old ? ' vieja' : ''}` }, Object.values(p.tree.kids).sort(order).map((k) => node(k, []))),
    nospace ? h('p', { class: 'aviso malo' }, 'No entra en el disco de destino. Elegí otro disco, o la opción de mover.') : null, p.block && p.block !== 'dest' ? h('p', { class: 'aviso malo' }, p.block) : null,
    !n && p.mode !== 'lists' && !p.block ? h('div', { class: 'aviso' }, h('p', null, 'No hay nada para mover: así ya está ordenada.'), p.kept && o.keep ? btn('Volver a ubicar también lo que ya está en mis carpetas', () => { o.keep = false; render(); }) : null) : null,
    o.dupMode !== 'off' ? h('p', { class: 'suave nota' }, 'Las repetidas se buscan al confirmar, y se apartan en «_Repetidas».') : null,
    p.noGenre ? h('p', { class: 'suave nota' }, `${pl(p.noGenre, 'canción no tiene', 'canciones no tienen')} género: van a «Sin género». Buscá sus datos desde Biblioteca para achicar ese número.`) : null,
    p.joined.length ? h('p', { class: 'suave nota' }, `Géneros con pocas canciones que se juntan: ${p.joined.slice(0, 6).map((j) => `${j.from} con ${j.to}`).join(', ')}${p.joined.length > 6 ? ` y ${p.joined.length - 6} más` : ''}.`) : null,
    h('div', { class: 'fin' }, p.block === 'dest' ? h('span', { class: 'suave' }, 'Falta elegir adónde van los archivos.') : null, btn('Revisar y confirmar', () => guard(() => confirmPlan(o)), 'pri', { disabled: L.old || nospace || !!p.block || (!n && !p.tagged && !o.lists) })));
}
// Último paso: acá sí se buscan las repetidas y se muestra todo lo que va a pasar.
async function confirmPlan(o) {
  toast('Revisando todo, incluidas las repetidas. Puede tardar.'); const p = await call('plan', o, null); I.settings.organize = structuredClone(o); if (st.view !== 'organizar') { toast('La revisión terminó. Volvé a Organizar para confirmar.'); return; }
  const n = p.mode === 'lists' ? p.total : p.changes; const verb = { copy: 'Copiar', move: 'Mover', lists: 'Crear listas de' }[p.mode]; const li = (...k) => h('li', null, k); const nospace = p.free !== null && p.mode === 'copy' && p.bytes > p.free; if (nospace) throw new Error(`No entra en el disco: hacen falta ${size(p.bytes)} y hay ${size(p.free)} libres`);
  dialog(`${verb} ${pl(n, 'canción', 'canciones')}`, h('ul', { class: 'pasos' }, p.mode !== 'lists' ? li('Van a ', h('b', null, p.dest), `, en ${pl(p.folders, 'carpeta', 'carpetas')}.`) : null, p.mode === 'copy' ? li(`Ocupan ${size(p.bytes)}. Los originales no se tocan.`) : null,
    p.dups ? li(p.dupMode === 'all' ? `${pl(p.dups, 'canción va', 'canciones van')} a «_Repetidas», con todas las copias. No borres la carpeta entera: dejá una de cada una.` : `${pl(p.dups, 'copia que sobra va', 'copias que sobran van')} a «_Repetidas».`) : null, p.kept ? li(`${pl(p.kept, 'canción queda', 'canciones quedan')} donde ya la${p.kept === 1 ? '' : 's'} pusiste.`) : null, p.tagged ? li(`A ${pl(p.tagged, 'canción', 'canciones')} se le${p.tagged === 1 ? '' : 's'} escriben datos.`) : null,
    I.settings.djApp === 'serato' && p.mode === 'move' ? li('Los crates que creaste siguen con las mismas canciones y en el mismo orden.') : null, o.lists && p.mode !== 'lists' ? li('Se crean listas nuevas, aparte de las tuyas.') : null, p.mode === 'move' ? li('Se puede deshacer desde Historial.') : null), verb === 'Crear listas de' ? 'Crear listas' : verb, () => {
    guard(async () => { const r = await call('apply', p.id); st.result = r; st.live = null; if (st.view === 'organizar') render(); else toast('Terminó la organización'); });
  });
}
const linkText = (k) => (k.failed ? `La música quedó bien, pero los crates de Serato no se pudieron reconectar: ${k.failed}. Probá de nuevo desde Historial.` : k.crates || k.songs ? `Crates de Serato reconectados: ${pl(k.songs, 'canción', 'canciones')} en ${pl(k.crates, 'crate', 'crates')}.` : 'Tus crates de Serato ya encuentran todas las canciones que cambiaron de carpeta.');
// Crates propios que quedaron apuntando a la carpeta vieja.
function crateBox() {
  const box = h('section', { class: 'sec crates' }, h('h2', null, 'Crates de Serato'), h('p', { class: 'suave' }, 'Buscando canciones que cambiaron de carpeta…'));
  const show = (k, done) => box.replaceChildren(...[h('h2', null, 'Crates de Serato'), h('p', null, done ? linkText(k) : k.songs ? `${pl(k.songs, 'canción cambió', 'canciones cambiaron')} de carpeta y Serato todavía ${k.songs === 1 ? 'la busca' : 'las busca'} en el lugar viejo. Afecta a ${pl(k.crates, 'crate', 'crates')}.` : linkText({})),
    done && k.songs ? h('p', { class: 'suave' }, 'Abrí Serato: al arrancar vuelve a leer los crates. Tus cues están guardados en cada canción.') : null, k.errors.length ? h('p', { class: 'mal' }, `No se pudo leer: ${k.errors.map((e) => e.path).join(', ')}. No se tocó.`) : null, k.away ? h('p', { class: 'mal' }, `${pl(k.away, 'canción pasó', 'canciones pasaron')} a otro disco. Serato guarda los crates de cada disco por separado, así que esas hay que volver a arrastrarlas.`) : null,
    k.nLost ? h('details', null, h('summary', null, `${pl(k.nLost, 'canción', 'canciones')} de tus crates no ${k.nLost === 1 ? 'aparece' : 'aparecen'} en ninguna carpeta de la Biblioteca`), h('p', { class: 'suave' }, 'Pueden estar en una carpeta que no agregaste, tener otro nombre o haberse borrado. Quedan en el crate como estaban.'), h('div', { class: 'arbol' }, k.lost.map((x) => h('div', { class: 'arch' }, x)))) : null,
    h('div', { class: 'fila' }, !done && k.songs ? btn('Reconectar mis crates', () => guard(async () => { show(await call('cratesFix'), true); }), 'pri') : null, k.backup || (done && k.songs) ? btn('Volver los crates a como estaban', () => dialog('Volver los crates a como estaban', h('p', null, 'Se recupera el último respaldo. Se pierde lo que hayas cambiado en esos crates desde entonces.'), 'Recuperar respaldo', async () => { const n = await call('cratesBack'); toast(`${pl(n, 'archivo recuperado', 'archivos recuperados')}`); render(); }), 'link') : null)].filter(Boolean));
  call('cratesLook').then((k) => show(k, false), (e) => box.replaceChildren(h('h2', null, 'Crates de Serato'), h('p', { class: 'suave' }, e.message))); return box;
}
function drawResult(el, r) {
  const v = { copy: 'copiadas', move: 'movidas', lists: 'procesadas' }[r.mode];
  el.append(h('div', { class: 'aviso' }, h('b', null, r.cancelled ? 'Se detuvo antes de terminar' : 'Listo'), h('p', null, r.mode === 'lists' ? '' : `${pl(r.done, 'canción', 'canciones')} ${v}. `, r.nErrors ? `${pl(r.nErrors, 'problema', 'problemas')}.` : ''), r.lists ? h('p', null, r.lists.how) : null, r.lists && I.settings.djApp !== 'serato' ? h('p', { class: 'suave' }, r.lists.where.join(', ')) : null, r.linked ? h('p', { class: r.linked.failed || r.linked.less ? 'mal' : '' }, r.linked.failed ? linkText(r.linked) : r.linked.less ? `Revisá tus crates: ${pl(r.linked.less, 'canción que antes aparecía ahora no aparece', 'canciones que antes aparecían ahora no aparecen')}. Desde Historial podés volver los crates a como estaban.` : `${r.linked.total === 1 ? 'Tu crate sigue' : `Tus ${N(r.linked.total)} crates siguen`} con las mismas canciones. Lo comprobé después de mover.`) : null, r.mode === 'move' ? h('p', null, `Para volver todo atrás, andá a Historial.`) : null, r.mode !== 'lists' ? h('div', { class: 'fila' }, btn('Abrir la carpeta', () => call('openDest')), btn('Volver a organizar', () => { st.result = null; render(); })) : btn('Volver a organizar', () => { st.result = null; render(); })));
  if (r.errors.length) el.append(h('h2', null, 'Problemas'), h('div', { class: 'arbol' }, r.errors.map((e) => h('div', { class: 'arch' }, `${e.path}: ${e.error}`))));
}

/* ---------- Eventos ---------- */
const dateText = (d, o) => (d ? new Date(`${d}T12:00:00`).toLocaleDateString('es-AR', o) : '');
const today = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`; };
const upcoming = () => st.events.filter((e) => e.date && e.date >= today()).sort((a, b) => (a.date < b.date ? -1 : 1));
const long = (s) => { const m = Math.round(s / 60); return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}`; };
const songs = (m) => m.tracks.map((i) => st.tracks.get(i)).filter(Boolean);
const secs = (l) => l.reduce((a, t) => a + (t.dur || 0), 0);
const allSongs = (e) => e.moments.flatMap(songs);
const putEv = (e) => { const i = st.events.findIndex((x) => x.id === e.id); if (i < 0) st.events.push(e); else st.events[i] = e; return e; };
let saving = Promise.resolve();
// Los cambios se ven al instante y se guardan en orden.
function saveEv(e, redraw = true) { putEv(e); if (redraw) render(true); saving = saving.then(() => call('evSave', e)).then((r) => { const c = st.events.find((x) => x.id === r.id); if (c) c.sentTo = r.sentTo; }).catch((x) => toast(x.message, true)); return saving; }
// La curva del evento: una barra por canción, alta y roja cuando sube la noche.
// La noche entera en una onda. Lo que falta cubrir de cada momento queda como línea de puntos.
const span_ = (m) => Math.max(secs(songs(m)), m.minutes * 60, 60);
function curve(e, big) {
  const segs = []; for (const m of e.moments) { const l = songs(m); m.tracks.forEach((id, i) => { const t = st.tracks.get(id); if (t) segs.push({ t, d: t.dur || 180, m, i }); }); const left = span_(m) - secs(l); if (left > 30 && (big || l.length)) segs.push({ t: null, d: left, m }); }
  const c = W.make({ segs, big }, big ? 'toca' : ''); const box = h('div', { class: 'noche' + (big ? ' grande' : ''), role: 'img', 'aria-label': `Intensidad del evento a lo largo de ${pl(allSongs(e).length, 'canción', 'canciones')}` }, c); if (!big) return box;
  const tip = h('span', { class: 'globo', hidden: true }); const at = (ev) => { const u = ev.offsetX / c.clientWidth; const s = segs.find((x) => u >= x.a && u < x.b); return s ? [s, (u - s.a) / (s.b - s.a)] : [null, 0]; };
  c.addEventListener('mousemove', (ev) => { const [s] = at(ev); tip.hidden = !s; if (!s) return; tip.textContent = s.t ? `${s.t.title} - ${s.t.artist}` : `Falta música en ${s.m.name}`; tip.style.left = `${Math.max(90, Math.min(c.clientWidth - 90, ev.offsetX))}px`; }); c.addEventListener('mouseleave', () => { tip.hidden = true; });
  c.addEventListener('click', (ev) => { const [s, u] = at(ev); if (!s) return; if (s.t && s.t.wave) playAt(s.t, evQueue(e.id, s.m.id, s.i), u); goMoment(e, s.m.id, s.t && s.t.id); }); box.append(tip); return box;
}
const evQueue = (id, mo, i) => () => { const f = () => { const e = evNow(id); return e ? e.moments.flatMap((m) => m.tracks) : []; }; f.at = () => { const e = evNow(id); let n = 0; for (const m of e ? e.moments : []) { if (m.id === mo) return n + i; n += m.tracks.length; } return -1; }; return f; };
function goMoment(e, mo, song) { if (st.mo !== mo) { st.mo = mo; render(true); } const b = document.querySelector(`[data-mo="${mo}"]`); const el = (song && b && b.querySelector(`[data-fila="${song}"]`)) || b; if (el) el.scrollIntoView({ block: song ? 'center' : 'start', behavior: still.matches ? 'auto' : 'smooth' }); }
function vEvents(m) {
  const e = st.ev && st.events.find((x) => x.id === st.ev); if (e) return vEvent(m, e);
  const old = st.events.filter((x) => !x.date || x.date < today()).sort((a, b) => (a.date > b.date ? -1 : 1));
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Eventos'), h('p', null, `Armá la música de cada fecha y pasala lista a ${app().name}.`)), btn('Crear evento', newEvent, 'pri', { disabled: !st.tracks.size })));
  const b = h('div', { class: 'cuerpo' }); m.append(b);
  if (!st.events.length) { b.append(h('div', { class: 'vacio' }, h('h2', null, st.tracks.size ? 'Todavía no armaste ningún evento' : 'Primero agregá tu música'), h('p', null, st.tracks.size ? 'Elegí la fecha y los géneros que vas a usar. OrdenaMix te propone las canciones por momento, y vos cambiás lo que quieras.' : 'Los eventos se arman con las canciones de tu biblioteca.'), st.tracks.size ? btn('Crear mi primer evento', newEvent, 'pri') : btn('Elegir carpeta', addFolder, 'pri'))); return; }
  const card = (x) => { const l = allSongs(x); return h('button', { type: 'button', class: 'evento', onclick: () => { st.ev = x.id; st.mo = null; render(); } },
    h('span', { class: 'dia' }, x.date ? [h('b', null, String(Number(x.date.slice(8)))), h('span', null, dateText(x.date, { month: 'short' }))] : h('span', null, 'Sin fecha')),
    h('span', { class: 'que' }, h('b', null, x.name), h('span', null, [x.date && dateText(x.date, { weekday: 'long' }), x.place, l.length ? `${pl(l.length, 'canción', 'canciones')}, ${long(secs(l))}` : 'Sin canciones'].filter(Boolean).join(', '))), curve(x), h('span', { class: 'estado' }, x.sentTo ? `En ${x.sentTo}` : 'Sin pasar')); };
  const up = upcoming(); if (up.length) b.append(...up.map(card)); if (old.length) b.append(up.length ? h('h2', { class: 'sep' }, 'Anteriores y sin fecha') : '', ...old.map(card));
}
function newEvent() {
  const f = { name: h('input', { type: 'text', placeholder: 'Playlist sábado', maxlength: 80, required: true, autofocus: true }), date: h('input', { type: 'date' }), place: h('input', { type: 'text', placeholder: 'Opcional', maxlength: 80 }) };
  let tpl = 'blanco'; const g = new Set(); const cnt = new Map(); for (const t of st.tracks.values()) if (t.genre) cnt.set(t.genre, (cnt.get(t.genre) || 0) + 1);
  const tps = h('div', { class: 'moldes' }); const chips = h('div', { class: 'chips' }); const auto = h('input', { type: 'checkbox', checked: true }); const mins = h('select', null, [60, 90, 120, 180, 240, 300, 360].map((n) => h('option', { value: n, selected: n === 180 }, long(n * 60)))); const ml = h('label', null, 'Cuánto dura', mins);
  const drawT = () => { tps.replaceChildren(...I.templates.map((t) => h('button', { type: 'button', 'aria-pressed': String(t.id === tpl), onclick: () => { tpl = t.id; drawT(); } }, h('b', null, t.name), h('span', null, t.moments.length > 1 ? `${t.moments.length} momentos, ${long(t.moments.reduce((a, x) => a + x.minutes, 0) * 60)}` : 'Una sola lista')))); ml.hidden = tpl !== 'blanco'; }; drawT();
  const drawG = () => chips.replaceChildren(...[...cnt].sort((a, b) => b[1] - a[1]).slice(0, 24).map(([n, c]) => h('button', { type: 'button', 'aria-pressed': String(g.has(n)), onclick: () => { if (g.has(n)) g.delete(n); else g.add(n); drawG(); } }, n, h('span', { class: 'c' }, N(c))))); drawG();
  dialog('Crear evento', h('div', null, h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Nombre', f.name), h('label', null, 'Fecha', f.date), h('label', null, 'Lugar', f.place)), h('h3', null, 'Cómo lo dividís'), tps, h('div', { class: 'campos' }, ml), h('h3', null, 'Qué géneros vas a usar'), cnt.size ? chips : h('p', { class: 'suave' }, 'Tu biblioteca todavía no tiene géneros. Tocá «Completar datos» en Biblioteca.'), h('p', { class: 'suave nota' }, 'Si no elegís ninguno, se usan todos.'),
    h('label', { class: 'op' }, auto, h('span', null, 'Proponerme las canciones', h('small', null, 'Elige de tu biblioteca por género, intensidad y BPM. Después cambiás lo que quieras.')))), 'Crear evento', async () => {
    const T_ = I.templates.find((t) => t.id === tpl); const main = (x) => { const a = I.genres.find((q) => q.name === x || q.subs.includes(x)); return a ? a.name : x; };
    const moments = structuredClone(T_.moments).map((x) => { if (tpl === 'blanco') x.minutes = Number(mins.value); if (g.size) { const k = [...new Set(x.genres.map(main))].filter((q) => g.has(q)); x.genres = k.length ? k : [...g]; } return x; });
    let e = await call('evSave', { name: f.name.value, date: f.date.value, place: f.place.value, moments });
    if (auto.checked) { const s = await call('evSuggest', e, null, Date.now() % 1e8); for (const x of e.moments) x.tracks = s[x.id] || []; e = await call('evSave', e); }
    putEv(e); st.ev = e.id; st.mo = null; st.view = 'eventos'; render(); const n = allSongs(e).length; const flojos = e.moments.filter((x) => x.minutes && secs(songs(x)) < x.minutes * 30).map((x) => x.name); if (auto.checked) toast(n ? `Te propuse ${pl(n, 'canción', 'canciones')}.${flojos.length ? ` Te falta música de esos géneros para: ${flojos.slice(0, 4).join(', ')}${flojos.length > 4 ? ` y ${flojos.length - 4} más` : ''}.` : ''}` : 'No encontré canciones con esos géneros. Sumalas a mano desde la derecha.', !n);
  });
}
function momentDialog(e, x) {
  const g = new Set(x ? x.genres : []); const chips = h('div', { class: 'chips' }); const f = { name: h('input', { type: 'text', value: x ? x.name : '', placeholder: 'Tanda de cuarteto', maxlength: 60, required: true }), minutes: h('input', { type: 'number', min: 0, max: 720, value: x ? x.minutes : 45 }) };
  const es = (k, t) => (f[k] = h('select', null, h('option', { value: 0 }, t), [1, 2, 3, 4, 5, 6].map((n) => h('option', { value: n, selected: !!x && x[k] === n }, `${n} ${ENERGY[n]}`)))); const yr = (k) => (f[k] = h('input', { type: 'number', min: 1900, max: 2100, value: x && x[k] ? x[k] : '' }));
  const drawG = () => chips.replaceChildren(...[...g].map((q) => h('button', { type: 'button', 'aria-pressed': 'true', title: 'Sacar', onclick: () => { g.delete(q); drawG(); } }, `${q} ×`)), h('select', { 'aria-label': 'Sumar género', onchange: (ev) => { const [a, b] = ev.target.value.split('|'); if (a) g.add(b || a); drawG(); } }, h('option', { value: '' }, 'Sumar género'), genreOptions('').slice(1))); drawG();
  dialog(x ? 'Editar momento' : 'Agregar momento', h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Nombre', f.name), h('div', { class: 'ancho' }, h('span', { class: 'suave' }, 'Géneros'), chips), h('label', null, 'Duración en minutos', f.minutes), h('span'), h('label', null, 'Intensidad desde', es('energyFrom', 'Cualquiera')), h('label', null, 'Intensidad hasta', es('energyTo', 'Cualquiera')), h('label', null, 'Desde el año', yr('yearFrom')), h('label', null, 'Hasta el año', yr('yearTo'))), x ? 'Guardar momento' : 'Agregar momento', async () => {
    const n = { ...(x || { tracks: [] }), name: f.name.value, genres: [...g] }; for (const k of ['minutes', 'energyFrom', 'energyTo', 'yearFrom', 'yearTo']) n[k] = Number(f[k].value) || 0;
    await saving; const now = evNow(e.id); if (!now) return; const old = x && now.moments.find((y) => y.id === x.id); if (old) n.tracks = old.tracks;
    const r = await call('evSave', { ...now, moments: x ? now.moments.map((y) => (y.id === x.id ? n : y)) : [...now.moments, n] }); if (!x) st.mo = r.moments[r.moments.length - 1].id; putEv(r); render(true);
  });
}
function eventInfo(e) {
  const f = { name: h('input', { type: 'text', value: e.name, maxlength: 80, required: true }), date: h('input', { type: 'date', value: e.date }), place: h('input', { type: 'text', value: e.place, maxlength: 80 }), notes: h('textarea', { rows: 4, maxlength: 1000 }, e.notes) };
  dialog('Datos del evento', h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Nombre', f.name), h('label', null, 'Fecha', f.date), h('label', null, 'Lugar', f.place), h('label', { class: 'ancho' }, 'Notas (pedidos del cliente, temas que no van)', f.notes)), 'Guardar datos', async () => { await saving; const now = evNow(e.id); if (!now) return; putEv(await call('evSave', { ...now, name: f.name.value, date: f.date.value, place: f.place.value, notes: f.notes.value })); render(true); });
}
let drag = null;
function vEvent(m, e) {
  if (!st.mo || !e.moments.some((x) => x.id === st.mo)) st.mo = e.moments[0].id; const cur = e.moments.find((x) => x.id === st.mo); const all = allSongs(e); const lost = e.moments.reduce((a, x) => a + x.tracks.length, 0) - all.length; const gone = all.filter((t) => t.missing).length + lost;
  const used = new Set(e.moments.flatMap((x) => x.tracks)); const goal = e.moments.reduce((a, x) => a + x.minutes, 0) * 60;
  const fill = (id) => guard(async () => { await saving; const s = await call('evSuggest', e, id, (Date.now() % 1e8) + 1); let n = 0; for (const x of e.moments) { const has = new Set(e.moments.flatMap((y) => y.tracks)); const add_ = (s[x.id] || []).filter((i) => !has.has(i)); n += add_.length; x.tracks.push(...add_); } if (n) { toast(`Sumé ${pl(n, 'canción', 'canciones')}`); saveEv(e); } else toast('No hay más canciones que cumplan. Probá con otros géneros o agregalas desde la derecha.', true); });
  m.append(h('header', { class: 'cab evcab' }, h('div', { class: 'fila' }, icBtn('vuelve', 'Volver a Eventos', () => { st.ev = null; render(); }), h('div', null, h('h1', null, e.name), h('p', null, [e.date && dateText(e.date, { weekday: 'long', day: 'numeric', month: 'long' }), e.place, `${pl(all.length, 'canción', 'canciones')}, ${long(secs(all))}${goal ? ` de ${long(goal)}` : ''}`].filter(Boolean).join(', ')))),
    h('div', { class: 'fila' }, btn('Datos y notas', () => eventInfo(e)), btn('Copiar a un pendrive', () => guard(async () => { await saving; const r = await call('evCopy', e.id); if (r) toast(`${pl(r.n, 'canción copiada', 'canciones copiadas')}${r.had ? `, ${N(r.had)} ya estaban` : ''}${r.errors.length ? `. No se pudo con ${N(r.errors.length)}: ${r.errors[0]}` : ''}`, r.errors.length > 0); }), '', { disabled: !all.length }),
      btn(`Pasar a ${app().name}`, () => guard(async () => { await saving; const r = await call('evSend', e.id); const now = evNow(e.id); if (now) now.sentTo = r.event.sentTo; render(true); note(`«${r.name}» ya está lista`, h('div', null, h('p', null, `${pl(r.n, 'canción', 'canciones')}${e.moments.length > 1 ? ', con una lista para cada momento' : ''}. ${r.how}`), I.settings.djApp === 'serato' ? h('p', { class: 'suave' }, 'Para verlas en el orden que armaste, ordená la caja por la columna «#».') : null, r.where ? h('p', { class: 'suave' }, r.where) : null, r.lost ? h('p', { class: 'mal' }, `${pl(r.lost, 'canción no se encontró', 'canciones no se encontraron')} en el disco.`) : null)); }), 'pri', { disabled: !all.length }))));
  if (e.notes) m.append(h('p', { class: 'notas' }, e.notes)); if (gone) m.append(h('p', { class: 'aviso malo' }, `${pl(gone, 'canción ya no está', 'canciones ya no están')} en la carpeta de música. Revisá si falta conectar un disco.`));
  m.append(curve(e, true), h('div', { class: 'tramos', role: 'group', 'aria-label': 'Momentos' }, e.moments.map((x) => { const b = h('button', { type: 'button', 'aria-pressed': String(x.id === st.mo), onclick: () => goMoment(e, x.id) }, h('b', null, x.name), h('span', null, long(span_(x)))); b.style.flexGrow = String(span_(x)); return b; })));
  const moveTo = (id, from, to, at) => { const a = e.moments.find((x) => x.id === from); const b = e.moments.find((x) => x.id === to); const i = a.tracks.indexOf(id); if (i < 0 || (a !== b && b.tracks.includes(id))) return; a.tracks.splice(i, 1); if (a === b && i < at) at--; b.tracks.splice(at, 0, id); saveEv(e); };
  const drop = (el, mo, at) => { const half = (ev) => { if (!el.classList.contains('tema')) return 0; const q = el.getBoundingClientRect(); return ev.clientY > q.top + q.height / 2 ? 1 : 0; }; el.addEventListener('dragover', (ev) => { if (drag) { ev.preventDefault(); const d = half(ev); el.classList.toggle('sobre', !d); el.classList.toggle('bajo', !!d); } }); el.addEventListener('dragleave', () => el.classList.remove('sobre', 'bajo')); el.addEventListener('drop', (ev) => { ev.preventDefault(); ev.stopPropagation(); if (drag) moveTo(drag.id, drag.mo, mo, at + half(ev)); }); };
  const row = (x, id, i) => {
    const t = st.tracks.get(id); if (!t) return h('div', { class: 'tema' }, h('span'), h('span', { class: 'num suave' }, i + 1), h('span'), h('span', { class: 'mal' }, 'Ya no está en la biblioteca'), h('span'), h('span'), h('span'), h('span', { class: 'int' }), icBtn('x', 'Sacar', () => { x.tracks.splice(i, 1); saveEv(e); }));
    const p = i ? st.tracks.get(x.tracks[i - 1]) : null; let j = 0; if (p && p.bpm && t.bpm) { const o = [t.bpm, t.bpm * 2, t.bpm / 2].map((v) => v - p.bpm).sort((a, b) => Math.abs(a) - Math.abs(b))[0]; if (Math.abs(o) > p.bpm * 0.08) j = Math.round(o); }
    const r = h('div', { class: 'tema', 'data-fila': t.id, draggable: 'true', tabindex: 0, 'aria-label': `${i + 1}, ${t.title}, ${t.artist}. Alt y flechas para mover`, onkeydown: (ev) => { if (ev.altKey && (ev.key === 'ArrowUp' || ev.key === 'ArrowDown')) { ev.preventDefault(); const k = i + (ev.key === 'ArrowUp' ? -1 : 1); if (k < 0 || k >= x.tracks.length) return; x.tracks.splice(i, 1); x.tracks.splice(k, 0, id); saveEv(e); const q = document.querySelectorAll(`[data-mo="${x.id}"] .tema`)[k]; if (q) q.focus(); } } },
      h('span', { class: 'man' }, icon('manija')), h('span', { class: 'num suave' }, i + 1), playBtn(t, evQueue(e.id, x.id, i), `k${t.energy}`), h('div', { class: 'tt' }, h('b', null, t.title), h('span', null, t.artist)), wave(t, evQueue(e.id, x.id, i)),
      h('span', { class: 'num', title: j ? `Salto de ${j > 0 ? '+' : ''}${j} BPM con la anterior` : '' }, t.bpm ? Math.round(t.bpm) : '', j ? h('small', null, ` ${j > 0 ? '+' : ''}${j}`) : null), h('span', { class: 'num' }, t.camelot), bars(t.energy), icBtn('x', `Sacar ${t.title}`, () => { x.tracks.splice(i, 1); saveEv(e); }));
    r.addEventListener('dragstart', (ev) => { drag = { id, mo: x.id }; ev.dataTransfer.effectAllowed = 'move'; ev.dataTransfer.setData('text/plain', t.title); r.classList.add('va'); }); r.addEventListener('dragend', () => { drag = null; r.classList.remove('va'); }); drop(r, x.id, i); return r;
  };
  const block = (x, k) => { const l = songs(x); const s = secs(l); const mv = (d) => { e.moments.splice(k, 1); e.moments.splice(k + d, 0, x); saveEv(e); };
    const pr = h('progress', { max: Math.max(1, x.minutes * 60), value: Math.min(s, x.minutes * 60), 'aria-label': 'Tiempo cubierto' }); const end = h('div', { class: 'soltar' }, l.length ? '' : 'Sin canciones. Completalo solo o sumá desde la derecha.'); drop(end, x.id, x.tracks.length);
    return h('section', { class: 'momento' + (x.id === st.mo ? ' activo' : ''), 'data-mo': x.id }, h('header', { onclick: () => { if (st.mo !== x.id) { st.mo = x.id; render(true); } } }, h('div', null, h('h2', null, h('button', { type: 'button', class: 'plano', 'aria-pressed': String(x.id === st.mo) }, x.name)), h('p', { class: 'suave' }, `${pl(x.tracks.length, 'canción', 'canciones')}, ${long(s)}${x.minutes ? ` de ${long(x.minutes * 60)}` : ''}${x.genres.length ? `. ${x.genres.slice(0, 4).join(', ')}${x.genres.length > 4 ? ` y ${x.genres.length - 4} más` : ''}` : ''}`), x.minutes ? pr : null),
      h('div', { class: 'fila junta' }, x.minutes && s < x.minutes * 60 * 0.95 ? btn('Completar', (ev) => { ev.stopPropagation(); st.mo = x.id; fill(x.id); }) : null, icBtn('lapiz', `Editar ${x.name}`, () => momentDialog(e, x)), k ? icBtn('sube', `Subir ${x.name}`, () => mv(-1)) : null, k < e.moments.length - 1 ? icBtn('baja', `Bajar ${x.name}`, () => mv(1)) : null, e.moments.length > 1 ? icBtn('x', `Eliminar ${x.name}`, () => { e.moments.splice(k, 1); saveEv(e); toast(`Eliminaste «${x.name}»`, false, ['Recuperar', () => { const now = evNow(e.id); if (!now || now.moments.some((y) => y.id === x.id)) return; now.moments.splice(Math.min(k, now.moments.length), 0, x); saveEv(now); }]); }) : null)), x.tracks.map((id, i) => row(x, id, i)), end); };
  // Panel para sumar música al momento elegido
  const q = st.evq || (st.evq = { t: '', g: '', e: 0 }); const res = h('div', { class: 'halladas' }); const gs = [...new Set([...st.tracks.values()].map((t) => t.genre).filter(Boolean))].sort((a, b) => a.localeCompare(b, 'es'));
  const mix = h('button', { type: 'button', class: 'combina', 'aria-pressed': 'false', onclick: () => { q.m = !q.m; find(); } }, 'Combinan con el que suena'); const find = () => { const now = st.tracks.get(playing); mix.hidden = !now; if (!now) q.m = false; mix.setAttribute('aria-pressed', String(!!q.m)); const pool = q.m ? matches(now, 200) : st.tracks.values(); const w = fold(q.t).split(/\s+/).filter(Boolean); const out = []; for (const t of pool) { if (t.missing || (!w.length && used.has(t.id)) || (q.g && t.genre !== q.g) || (q.e && t.energy !== q.e)) continue; if (w.length) { const s = t._s || (t._s = fold(`${t.artist} ${t.title} ${t.name} ${t.genre} ${t.sub} ${t.year}`)); if (!w.every((y) => s.includes(y))) continue; } out.push(t); }
    if (!q.m) out.sort((a, b) => used.has(a.id) - used.has(b.id) || (b.charts.length ? 200 : b.pop) - (a.charts.length ? 200 : a.pop)); res.replaceChildren(...(out.length ? out.slice(0, 80).map((t) => h('div', { class: 'hallada', 'data-fila': t.id }, playBtn(t), h('div', { class: 'tt' }, h('b', null, t.title), h('span', null, [t.artist, t.bpm ? `${Math.round(t.bpm)} BPM` : '', t.camelot].filter(Boolean).join(', '))), bars(t.energy), used.has(t.id) ? h('span', { class: 'ya', title: 'Ya está en el evento' }, icon('tilde')) : icBtn('mas', `Sumar ${t.title} a ${cur.name}`, (ev) => { cur.tracks.push(t.id); saveEv(e); }), wave(t))) : [h('p', { class: 'suave' }, 'No hay canciones con ese filtro.')]), out.length > 80 ? h('p', { class: 'suave' }, `Se muestran 80 de ${N(out.length)}. Escribí para afinar.`) : ''); marks(); };
  const inp = h('input', { type: 'search', placeholder: 'Canción, artista o género', value: q.t, 'aria-label': 'Buscar en tu música', oninput: (ev) => { q.t = ev.target.value; find(); } }); const eb = h('div', { class: 'niveles', role: 'group', 'aria-label': 'Intensidad' }); const drawE = () => eb.replaceChildren(...[1, 2, 3, 4, 5, 6].map((n) => h('button', { type: 'button', class: `b${n}`, title: `${n} ${ENERGY[n]}`, 'aria-label': ENERGY[n], 'aria-pressed': String(q.e === n), onclick: () => { q.e = q.e === n ? 0 : n; drawE(); find(); } }, n))); drawE();
  const side = h('aside', { class: 'sumar' }, h('h2', null, `Sumar a ${cur.name}`), inp, h('select', { 'aria-label': 'Género', onchange: (ev) => { q.g = ev.target.value; find(); } }, h('option', { value: '' }, 'Todos los géneros'), gs.map((g) => h('option', { value: g, selected: g === q.g }, g))), eb, mix, res); find(); onPlay = () => find();
  m.append(h('div', { class: 'evento-cuerpo' }, h('div', { class: 'momentos' }, e.moments.map(block), h('div', { class: 'fila' }, btn('Agregar momento', () => momentDialog(e, null)), btn('Completar todo', () => fill(null)), btn('Duplicar evento', () => guard(async () => { await saving; const r = await call('evSave', { ...e, id: '', name: `${e.name} (copia)`.slice(0, 80), date: '', moments: e.moments.map((x) => ({ ...x, id: '' })) }); putEv(r); st.ev = r.id; render(); })), btn('Eliminar evento', () => dialog('Eliminar evento', h('p', null, `Se elimina «${e.name}» de OrdenaMix. Tus canciones y las listas que ya pasaste a tu programa quedan como están.`), 'Eliminar evento', async () => { await saving; await call('evDelete', e.id); st.events = st.events.filter((x) => x.id !== e.id); st.ev = null; render(); }), 'link'))), side));
}
function note(title, body) { const d = h('dialog', { 'aria-label': title }, h('h2', null, title), body, h('div', { class: 'fin' }, btn('Entendido', () => d.close(), 'pri'))); d.addEventListener('close', () => d.remove()); document.body.append(d); d.showModal(); }
function toEventDialog(ids) {
  const s = h('select', { onchange: () => drawM() }, [...upcoming(), ...st.events.filter((e) => !e.date || e.date < today())].map((e) => h('option', { value: e.id, selected: e.id === st.ev }, e.name + (e.date ? `, ${dateText(e.date, { day: 'numeric', month: 'short' })}` : '')))); const mo = h('select'); const drawM = () => { const e = st.events.find((x) => x.id === s.value); mo.replaceChildren(...(e ? e.moments : []).map((x) => h('option', { value: x.id }, x.name))); }; drawM();
  dialog('Sumar a un evento', h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Evento', s), h('label', { class: 'ancho' }, 'Momento', mo)), 'Sumar canciones', async () => { const e = st.events.find((x) => x.id === s.value); const x = e.moments.find((y) => y.id === mo.value); const n = ids.filter((i) => !x.tracks.includes(i)); x.tracks.push(...n); await saveEv(e, false); toast(n.length ? `Sumé ${pl(n.length, 'canción', 'canciones')} a ${e.name}` : 'Ya estaban en ese momento'); });
}

// Siempre pregunta antes y siempre va a la Papelera de Windows.
const erase = (ids, kind) => guard(async () => { const r = await call('trashPicked', ids, kind); if (r.cancelled) return; toast(r.errors.length ? `Quedaron ${N(r.errors.length)} sin borrar: ${r.errors.slice(0, 2).join(', ')}` : `${pl(r.n, 'canción', 'canciones')} en la papelera`, r.errors.length > 0); });

/* ---------- Limpieza ---------- */
const badOnes = () => [...st.tracks.values()].filter((t) => !t.missing && !t.keep && (t.health.level === 'bad' || t.health.level === 'warn'));
const inEvents = () => new Set(st.events.flatMap((e) => e.moments.flatMap((x) => x.tracks)));
function oldOnes() {
  const o = st.oldq || (st.oldq = { years: 10, pop: 35 }); const ev = inEvents(); const out = []; let unknown = 0;
  for (const t of st.tracks.values()) {
    if (t.missing || t.keep || !t.year || t.year > I.year - o.years) continue;
    if (!t.on || !t.on.ok || !t.on.sources.some((x) => x === 'Deezer' || x === 'Spotify')) { unknown++; continue; }
    if (t.pop <= o.pop && !t.charts.length && !t.folder && !ev.has(t.id)) out.push(t);
  }
  return { list: out.sort((a, b) => a.pop - b.pop || a.year - b.year), unknown };
}
function vClean(m) {
  const tab = st.tab || (st.tab = 'mal'); const bad = badOnes(); const old = oldOnes(); const rep = st.dups ? st.dups.filter((g) => g.sure).length : null;
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Limpieza'), h('p', null, 'Encontrá lo que sobra en tu música. Nada se borra solo: lo elegís vos y va a la Papelera.'))),
    h('div', { class: 'chips tabs', role: 'group', 'aria-label': 'Qué limpiar' }, [['mal', 'Mal descargadas', bad.length], ['rep', 'Repetidas', rep], ['old', 'Viejas que ya no suenan', old.list.length]].map(([k, n, c]) => h('button', { type: 'button', 'aria-pressed': String(tab === k), onclick: () => { st.tab = k; st.pick = null; render(); } }, n, c ? h('span', { class: 'c' }, N(c)) : null))));
  if (tab === 'rep') return vDups(m);
  const c = h('div', { class: 'cuerpo' }); m.append(c);
  if (!st.tracks.size) { c.append(h('p', { class: 'suave' }, 'Primero agregá tu música desde Biblioteca.')); return; }
  const list = tab === 'mal' ? bad.sort((a, b) => (a.health.level === 'bad' ? 0 : 1) - (b.health.level === 'bad' ? 0 : 1)) : old.list; const ids = new Set(list.map((t) => t.id));
  const pick = st.pick && st.pick.tab === tab ? st.pick.set : new Set(); for (const i of pick) if (!ids.has(i)) pick.delete(i); st.pick = { tab, set: pick };
  if (tab === 'mal') { const miss = [...st.tracks.values()].filter((t) => !t.missing && !t.analyzed && !t.anError).length; if (miss) c.append(h('p', { class: 'aviso' }, `Falta revisar el sonido de ${pl(miss, 'canción', 'canciones')}. `, btn('Revisar ahora', () => runAnalyze(null).then(() => render(true)), 'link'))); } else {
    const o = st.oldq; const S_ = (l, k, opts) => h('label', null, l, h('select', { onchange: (e) => { o[k] = Number(e.target.value); st.pick = null; render(true); } }, opts.map(([v, n]) => h('option', { value: v, selected: v === o[k] }, n))));
    c.append(h('div', { class: 'campos crit' }, S_('Salieron hace más de', 'years', [[5, '5 años'], [10, '10 años'], [15, '15 años'], [20, '20 años'], [30, '30 años']]), S_('Se escuchan', 'pop', [[15, 'Casi nada'], [35, 'Poco'], [50, 'Algo']])), h('p', { class: 'suave' }, 'No aparecen las que están en un ranking, en un evento o en una de tus carpetas. La popularidad es la de Deezer: un tema puede ser poco escuchado ahí y funcionar igual en tu pista.'));
    if (old.unknown) c.append(h('p', { class: 'suave nota' }, `${pl(old.unknown, 'canción vieja no tiene', 'canciones viejas no tienen')} popularidad conocida, así que no se incluyen.`)); }
  if (!list.length) { c.append(h('p', { class: 'nada' }, tab === 'mal' ? 'No encontré canciones mal descargadas.' : 'No hay canciones con esas condiciones.')); return; }
  const cnt = h('b'); const act = h('div', { class: 'acc quieta' }); const max = 400; const shown = list.slice(0, max);
  const all = h('input', { type: 'checkbox', 'aria-label': 'Elegir todas', onchange: () => { if (all.checked) list.forEach((t) => pick.add(t.id)); else pick.clear(); rows_.querySelectorAll('input').forEach((i) => { i.checked = pick.has(i.dataset.id); }); upd(); } });
const kind = tab === 'mal' ? 'bad' : 'old'; const del = btn('Eliminar elegidas', () => erase([...pick], kind)); const delAll = btn(`Eliminar todas (${N(list.length)})`, () => erase(list.map((t) => t.id), kind));
  const keep = btn('Conservar', () => guard(async () => { const l = [...pick]; await call('keepSong', l, true); for (const i of l) st.tracks.get(i).keep = true; st.pick = null; render(true); toast(`No vuelvo a marcar ${l.length === 1 ? 'esa canción' : 'esas canciones'}`, false, ['Deshacer', () => { call('keepSong', l, false); for (const i of l) if (st.tracks.has(i)) st.tracks.get(i).keep = false; render(true); }]); }));
  const save = tab === 'mal' ? btn('Guardar lista para volver a bajarlas', () => guard(async () => { if (await call('saveMissing', 'mal', list.filter((t) => pick.has(t.id)).map((t) => `${t.artist || 'Artista desconocido'} - ${t.title || t.name}`))) toast('Lista guardada'); })) : null;
  const upd = () => { const n = pick.size; const sz = list.filter((t) => pick.has(t.id)).reduce((a, t) => a + t.size, 0); cnt.textContent = n ? `${pl(n, 'elegida', 'elegidas')}, ${size(sz)}` : 'Ninguna elegida'; for (const b of [del, keep, save]) if (b) b.disabled = !n; del.textContent = n ? `Eliminar elegidas (${N(n)})` : 'Eliminar elegidas'; all.checked = n > 0 && n === list.length; };
  const ev = inEvents();
  const rows_ = h('div', { class: 'limpia' }, shown.map((t) => h('div', { class: 'sucia' }, h('input', { type: 'checkbox', checked: pick.has(t.id), 'data-id': t.id, 'aria-label': `Elegir ${t.title || t.name}`, onchange: (e) => { if (e.target.checked) pick.add(t.id); else pick.delete(t.id); upd(); } }), playBtn(t), h('div', { class: 'tt' }, h('b', null, t.title || t.name), h('span', { title: `${t.dir}\n${t.name}` }, t.artist || t.dir)), wave(t),
    tab === 'mal' ? h('div', { class: 'por' }, t.health.issues.map((x) => h('div', { class: x.level === 'bad' ? 'mal' : '' }, x.text)), t.cues || ev.has(t.id) ? h('div', { class: 'suave' }, [ev.has(t.id) && 'Está en un evento', t.cues && 'Tiene cues'].filter(Boolean).join('. ')) : null) : h('div', { class: 'por' }, h('div', null, `Es de ${t.year}`), h('div', { class: 'suave' }, [`Popularidad ${t.pop} de 100`, t.plays && `la pasaste ${pl(t.plays, 'vez', 'veces')}`, t.cues && 'tiene cues'].filter(Boolean).join(', '))),
    h('span', { class: 'num suave' }, `${dur(t.dur)}, ${t.lossless ? t.ext.slice(1).toUpperCase() : `${t.bitrate} kbps`}`), icBtn('limpieza', `Eliminar ${t.title || t.name}`, () => erase([t.id], kind)))));
  act.append(h('label', { class: 'todas' }, all, 'Elegir todas'), cnt, ...[save, keep, delAll, del].filter(Boolean)); c.append(act, rows_); if (list.length > max) c.append(h('p', { class: 'suave' }, `Se muestran ${max} de ${N(list.length)}.`)); upd();
}

/* ---------- Repetidas ---------- */
function vDups(m) {
  const search = () => guard(async () => { st.dups = await call('dups'); render(); });
  const g = st.dups; const sure = g ? g.filter((x) => x.sure) : []; const maybe = g ? g.filter((x) => !x.sure) : [];
  const extra = sure.flatMap((x) => x.ids.filter((i) => i !== x.best)).filter((i) => st.tracks.has(i)); const sz = extra.reduce((a, i) => a + st.tracks.get(i).size, 0);
  const del = (ids) => guard(async () => { const r = await call('trash', ids); if (r.cancelled) return; st.dups = r.groups || st.dups; if (r.errors && r.errors.length) toast(`No se pudieron mandar a la papelera: ${r.errors.slice(0, 3).join(', ')}`, true); else if (r.n) toast(`${pl(r.n, 'archivo', 'archivos')} en la papelera`); render(); });
  m.append(h('header', { class: 'cab sub' }, h('div', null, h('p', null, g ? (sure.length ? `${pl(sure.length, 'canción repetida', 'canciones repetidas')}. Si dejás solo la mejor copia liberás ${size(sz)}.` : 'No hay canciones repetidas.') : 'Son repetidas solo si es el mismo archivo, o la misma canción con el audio igual de punta a punta.')), h('div', { class: 'fila' }, btn(g ? 'Buscar de nuevo' : 'Buscar repetidas', search, g ? '' : 'pri', { disabled: !st.tracks.size }), extra.length ? btn('Mandar las sobrantes a la papelera', () => del(extra), 'pel') : null)));
  const unm = [...st.tracks.values()].filter((t) => !t.analyzed && !t.anError).length; const c = h('div', { class: 'cuerpo' }); m.append(c);
  if (unm) c.append(h('p', { class: 'aviso' }, `Faltan medir ${pl(unm, 'canción', 'canciones')}. Sin eso no se puede comparar el audio, solo los nombres. `, btn('Medir ahora', () => runAnalyze(null).then(search), 'link')));
  const copy = (x, id) => { const t = st.tracks.get(id); if (!t) return null; const best = id === x.best; return h('div', { class: 'copia' + (best ? ' mejor' : '') }, playBtn(t), best ? h('span', { class: 'bien' }, 'Se queda') : x.sure ? btn('Conservar', () => guard(async () => { await call('bestDup', x.id, id); x.best = id; render(); }), 'link') : h('span'), h('div', null, h('div', null, t.name), h('div', { class: 'ruta' }, t.dir)), wave(t), h('span', { class: 'suave num' }, [t.lossless ? t.ext.slice(1).toUpperCase() + ' sin pérdida' : `${t.ext.slice(1).toUpperCase()} ${t.bitrate} kbps`, dur(t.dur), size(t.size), t.cues ? pl(t.cues, 'cue', 'cues') : ''].filter(Boolean).join(', '))); };
  const list = (gs) => gs.slice(0, 300).map((x) => h('section', { class: 'grupo' }, h('header', null, h('div', null, h('b', null, `${x.artist} - ${x.title}`), h('div', { class: 'suave' }, x.reason)), h('div', { class: 'fila' }, btn('No son iguales', () => guard(async () => { st.dups = await call('notDup', x.ids); render(); }), 'link'), x.sure ? btn(x.ids.length > 2 ? `Borrar las otras ${x.ids.length - 1}` : 'Borrar la otra', () => del(x.ids.filter((i) => i !== x.best)), 'link') : null)), x.ids.map((i) => copy(x, i))));
  c.append(...list(sure)); if (sure.length > 300) c.append(h('p', { class: 'suave' }, `Se muestran 300 de ${N(sure.length)}.`));
  if (maybe.length) c.append(h('h2', null, 'Para revisar a mano'), h('p', { class: 'suave' }, 'Se parecen, pero no hay seguridad de que sean la misma. No se apartan ni se borran solas: escuchalas y decidí vos.'), ...list(maybe));
}

/* ---------- Rankings ---------- */
const COUNTRIES = [['ar', 'Argentina'], ['bo', 'Bolivia'], ['br', 'Brasil'], ['cl', 'Chile'], ['co', 'Colombia'], ['cr', 'Costa Rica'], ['do', 'República Dominicana'], ['ec', 'Ecuador'], ['sv', 'El Salvador'], ['es', 'España'], ['us', 'Estados Unidos'], ['gt', 'Guatemala'], ['hn', 'Honduras'], ['mx', 'México'], ['ni', 'Nicaragua'], ['pa', 'Panamá'], ['py', 'Paraguay'], ['pe', 'Perú'], ['uy', 'Uruguay'], ['ve', 'Venezuela'], ['de', 'Alemania'], ['fr', 'Francia'], ['it', 'Italia'], ['pt', 'Portugal'], ['gb', 'Reino Unido'], ['nl', 'Países Bajos'], ['ca', 'Canadá'], ['au', 'Australia'], ['jp', 'Japón']];
const DZ = [[0, 'Todos'], [71, 'Cumbia'], [122, 'Reggaetón'], [197, 'Latina'], [113, 'Dance'], [106, 'Electrónica'], [132, 'Pop'], [152, 'Rock'], [116, 'Rap y hip-hop'], [165, 'R&B'], [85, 'Alternativa'], [67, 'Salsa'], [169, 'Soul y funk'], [144, 'Reggae'], [75, 'Brasileña'], [65, 'Regional mexicano'], [464, 'Metal'], [129, 'Jazz']];
const RANKS = [['todos', 'Todos los servicios', 'pais'], ['spotify', 'Spotify', 'pais'], ['apple', 'Apple Music', 'pais'], ['youtube', 'YouTube', 'pais'], ['shazam', 'Shazam', 'pais'], ['billboard', 'Billboard Hot 100', ''], ['deezer', 'Deezer, por género', 'genero'], ['lastfm', 'Last.fm', 'pais']];
const WORLD = ['todos', 'spotify', 'shazam', 'lastfm'];
function vCharts(m) {
  const k = st.ck || (st.ck = { kind: 'todos', pais: I.settings.country, genero: '0' }); const c = st.chart; const by = RANKS.find((x) => x[0] === k.kind)[2]; if (k.pais === 'global' && !WORLD.includes(k.kind)) k.pais = I.settings.country;
  const load = async () => { const n = st.cn = (st.cn || 0) + 1; st.chart = null; st.cerr = ''; st.loading = true; render(); let r = null; let bad = ''; try { r = await call('chart', k.kind, by ? k[by] : ''); } catch (e) { bad = e.message || 'No se pudo consultar'; } if (n !== st.cn) return; st.loading = false; st.chart = r; st.cerr = bad; if (st.view === 'rankings') render(); };
  const have = c ? c.rows.filter((r) => r.have).length : 0;
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Rankings'), h('p', null, 'Lo más escuchado, y cuáles ya tenés.')), h('div', { class: 'fila' },
    by ? h('select', { 'aria-label': by === 'pais' ? 'País' : 'Género', onchange: (e) => { k[by] = e.target.value; load(); } }, (by === 'pais' ? [...(WORLD.includes(k.kind) ? [['global', 'Todo el mundo']] : []), ...COUNTRIES] : DZ).map(([v, n]) => h('option', { value: v, selected: String(v) === String(k[by]) }, n))) : null,
    btn('Actualizar', load, '', { disabled: !!st.loading }))));
  m.append(h('div', { class: 'chips tabs', role: 'group', 'aria-label': 'Servicio' }, RANKS.map(([v, n]) => h('button', { type: 'button', 'aria-pressed': String(v === k.kind), onclick: () => { if (v === k.kind) return; k.kind = v; st.cl = true; st.chart = null; render(); } }, n))));
  const b = h('div', { class: 'cuerpo' }); m.append(b);
  if (st.cl || (!c && !st.loading && !st.cerr)) { st.cl = false; load(); return; }
  if (st.loading) { b.append(h('p', { class: 'nada' }, k.kind === 'billboard' ? 'Bajando el ranking. Billboard tarda un poco más.' : 'Consultando el ranking')); return; }
  if (!c) { b.append(h('p', { class: 'nada' }, st.cerr)); return; }
  const src = ['spotify', 'youtube', 'todos'].includes(k.kind) ? 'Spotify y YouTube: datos publicados por kworb.net.' : k.kind === 'billboard' ? 'Datos del archivo público de The University of Texas.' : ''; const old = c.date && Date.now() - Date.parse(c.date) > 14 * 864e5; const plays = c.rows.some((r) => r.plays); const mix = k.kind === 'todos';
  b.append(h('p', { class: old ? 'mal' : 'suave' }, [c.date ? `Ranking del ${new Date(c.date + 'T12:00').toLocaleDateString('es-AR', { day: 'numeric', month: 'long', year: 'numeric' })}${old ? ', el último publicado' : ''}.` : '', c.failed.length ? `No se sumó: ${c.failed.join(', ')}.` : '', src].filter(Boolean).join(' ')));
  b.append(h('div', { class: 'fila' }, h('p', null, `Tenés ${N(have)} de ${N(c.rows.length)}.`), btn(`Crear lista para ${app().name} con las que tengo`, () => guard(async () => { const r = await call('chartList', c.name); toast(`Lista con ${pl(r.n, 'canción', 'canciones')}. ${r.how}`); }), '', { disabled: !have }), btn('Guardar las que me faltan', () => guard(async () => { if (await call('saveMissing', c.name, c.rows.filter((r) => !r.have).map((r) => `${r.pos}. ${r.artist} - ${r.title}`))) toast('Lista guardada'); }))),
    h('table', null, h('tr', null, h('th', { class: 'num' }, 'Puesto'), h('th', null, 'Canción'), mix ? h('th', null, 'Dónde suena') : plays ? h('th', { class: 'num' }, k.kind === 'youtube' ? 'Vistas en la semana' : 'Reproducciones del día') : h('th', { class: 'num' }, 'Año'), h('th', null, 'En tu biblioteca'), h('th')), c.rows.map((r) => { const t = r.have && st.tracks.get(r.have); return h('tr', null, h('td', { class: 'num' }, r.pos), h('td', null, h('b', null, r.title), h('div', { class: 'suave' }, r.artist)), mix ? h('td', { class: 'suave' }, r.where.map((x) => `${x.s} ${x.pos}`).join(', ')) : h('td', { class: 'num' }, plays ? (r.plays ? N(r.plays) : '') : r.year || ''), h('td', null, t ? h('span', { class: 'fila' }, playBtn(t), bars(t.energy)) : h('span', { class: 'suave' }, 'Falta')), h('td', null, r.url ? btn('Escuchar en el servicio', () => call('link', r.url), 'link') : null)); })));
}

/* ---------- Historial ---------- */
function vHistory(m) {
  m.append(h('header', { class: 'cab' }, h('div', null, h('h1', null, 'Historial'), h('p', null, 'Cada organización queda anotada y se puede volver atrás.')))); const b = h('div', { class: 'cuerpo' }); m.append(b); if (I.settings.djApp === 'serato') b.append(crateBox());
  guard(async () => {
    const l = await call('history'); if (!l.length) { b.append(h('p', { class: 'suave' }, 'Todavía no organizaste nada.')); return; }
    b.append(h('table', null, h('tr', null, h('th', null, 'Cuándo'), h('th', null, 'Qué se hizo'), h('th', null, 'Destino'), h('th')), l.map((x) => h('tr', null, h('td', null, x.at ? new Date(x.at).toLocaleString('es-AR', { dateStyle: 'medium', timeStyle: 'short' }) : ''), h('td', null, [x.moved && `${pl(x.moved, 'movida', 'movidas')}`, x.copied && `${pl(x.copied, 'copiada', 'copiadas')}`, x.tagged && `${N(x.tagged)} con datos escritos`].filter(Boolean).join(', ') || 'Solo listas', x.errors ? h('div', { class: 'mal' }, pl(x.errors, 'problema', 'problemas')) : null, x.incomplete ? h('div', { class: 'mal' }, 'Se interrumpió') : null), h('td', { class: 'suave' }, x.mode === 'lists' ? '' : x.dest), h('td', null, x.undone && !x.partial ? h('span', { class: 'suave' }, 'Deshecho') : !x.canUndo ? (x.moved || x.copied || x.tagged ? h('span', { class: 'suave' }, 'Primero deshacé las más nuevas') : null) : x.moved || x.copied || x.tagged ? btn(x.partial ? 'Reintentar' : 'Deshacer', () => dialog('Deshacer esta organización', h('p', null, x.moved ? 'Las canciones vuelven a la carpeta donde estaban, con los datos que tenían.' : x.copied ? 'Las copias van a la papelera. Las que hayas cambiado después se conservan. Los originales no se tocan.' : 'Los datos escritos vuelven a como estaban.'), 'Deshacer', async () => { const r = await call('undo', x.id); toast(r.errors.length ? `Se restauraron ${N(r.restored)}, con ${pl(r.errors.length, 'problema', 'problemas')}: ${r.errors[0].error}` : `Listo: ${pl(r.restored, 'archivo restaurado', 'archivos restaurados')}${r.kept ? `, ${N(r.kept)} conservados porque cambiaron` : ''}`, r.errors.length > 0); render(); })) : null)))));
  });
}

/* ---------- Ajustes ---------- */
function vSettings(m) {
  const s = I.settings; const save = (p) => guard(async () => { I.settings = await call('settings', p); render(); });
  const num = (k, a, b) => h('input', { type: 'number', min: a, max: b, value: s[k], onchange: (e) => save({ [k]: Number(e.target.value) }) }); const chk = (k, t, d) => h('label', { class: 'op' }, h('input', { type: 'checkbox', checked: s[k], onchange: (e) => save({ [k]: e.target.checked }) }), h('span', null, t, h('small', null, d)));
  const key = (k, t) => { const i = h('input', { type: 'password', autocomplete: 'off', placeholder: s.keys[k] ? 'Guardada' : 'Pegar acá' }); return h('label', { class: 'ancho' }, t, h('span', { class: 'fila junta' }, i, btn('Guardar', () => guard(async () => { I.settings = await call('keys', { [k]: i.value }); toast(i.value ? 'Clave guardada' : 'Clave eliminada'); render(); })))); };
  m.append(h('header', { class: 'cab' }, h('h1', null, 'Ajustes')), h('div', { class: 'cuerpo dos' }, h('div', null,
    h('section', { class: 'sec' }, h('h2', null, 'Programa de DJ'), h('div', { class: 'campos' }, h('label', { class: 'ancho' }, 'Mezclo con', appSelect())), h('p', { class: 'suave' }, app().how), s.djApp === 'serato' ? h('div', { class: 'fila' }, h('span', { class: 'suave' }, s.seratoDir || 'Carpeta _Serato_: la de siempre, en Música'), btn('Cambiar', () => guard(async () => { I.settings = await call('pickSerato'); render(); }), 'link')) : null),
    h('section', { class: 'sec' }, h('h2', null, 'Tu usuario'), h('p', null, I.user.name), h('div', { class: 'fila' }, btn('Cambiar contraseña', passDialog), btn('Generar código de recuperación nuevo', codeDialog), btn('Cerrar sesión', signOut))),
    h('section', { class: 'sec' }, h('h2', null, 'Apariencia'), h('div', { class: 'chips' }, [['dark', 'Cabina (oscuro)'], ['light', 'Estudio (claro)'], ['auto', 'Como Windows']].map(([v, n]) => h('button', { type: 'button', 'aria-pressed': String(s.theme === v), onclick: () => save({ theme: v }).then(theme) }, n))), h('label', { class: 'op' }, h('input', { type: 'checkbox', checked: !!s.lite, onchange: (e) => save({ lite: e.target.checked }).then(() => { ambient(); spin(); }) }), h('span', null, 'Modo liviano', h('small', null, 'Para PC o notebooks con pocos recursos: la onda avanza sin animación y el fondo queda fijo.')))),
    h('section', { class: 'sec' }, h('h2', null, 'Carpetas de música'), s.folders.map((f) => h('div', { class: 'fila' }, h('span', null, f), btn('Quitar de la lista', () => guard(async () => { I.settings = await call('removeFolder', f); render(); }), 'link'))), btn('Agregar carpeta', addFolder)),
    h('section', { class: 'sec' }, h('h2', null, 'Qué es nuevo, clásico, lento o rápido'), h('div', { class: 'campos' }, h('label', null, 'Es nueva si salió en los últimos (años)', num('newYears', 1, 10)), h('label', null, 'Es un clásico después de (años)', num('classicAge', 1, 60)), h('label', null, 'Es lenta debajo de (BPM)', num('slowMax', 60, 130)), h('label', null, 'Es rápida desde (BPM)', num('fastMin', 80, 200)))),
    h('section', { class: 'sec' }, h('h2', null, 'De dónde salen los datos'), chk('trustTagBpm', 'Usar el BPM que ya trae la canción', 'Si tu programa de DJ ya la analizó, suele ser el mejor dato.'), chk('trustTagGenre', 'Tener en cuenta el género que ya trae la canción', 'Desactivalo si tus archivos vienen con géneros mal puestos.'), chk('precise', 'Buscar el año de estreno original', 'Suma MusicBrainz para no confundir compilados y reediciones. Tarda alrededor de un segundo por canción.'), h('div', { class: 'campos' }, h('label', null, 'País para buscar', h('select', { onchange: (e) => save({ country: e.target.value }) }, COUNTRIES.map(([v, n]) => h('option', { value: v, selected: v === s.country }, n))))))),
  h('div', null,
    h('section', { class: 'sec' }, h('h2', null, 'Servicios conectados'), h('p', null, 'Deezer, Apple Music y MusicBrainz funcionan sin cuenta. Podés sumar estos con tu propia clave gratuita de desarrollador:'), h('div', { class: 'campos' }, key('lastfm', 'Clave de Last.fm (mejora los subgéneros)'), key('spotifyId', 'Spotify: Client ID'), key('spotifySecret', 'Spotify: Client Secret')), h('p', { class: 'suave' }, 'Spotify pide una cuenta Premium para dar claves. Se guardan cifradas en esta PC.'), h('div', { class: 'fila' }, btn('Pedir clave de Last.fm', () => call('link', 'https://www.last.fm/api/account/create'), 'link'), btn('Pedir clave de Spotify', () => call('link', 'https://developer.spotify.com/dashboard'), 'link'))),
    h('section', { class: 'sec' }, h('h2', null, 'Privacidad'), h('p', null, 'Tu música nunca sale de la PC. Para buscar datos se envía solamente el nombre del artista y de la canción. Tu usuario y tu contraseña existen solo en esta PC. No hay publicidad ni estadísticas de uso.')),
    h('section', { class: 'sec' }, h('h2', null, 'Actualizaciones'), h('p', null, `Tenés la versión ${I.version}.`), chk('checkUpdates', 'Avisarme cuando haya una versión nueva', 'Se fija al abrir la app y cuando vuelve internet.'), btn('Buscar actualizaciones', () => lookUpdate(true))))));
}

/* ---------- Usuarios ---------- */
const passBox = (label, a = {}) => { const i = h('input', { type: 'password', maxlength: 200, required: true, ...a }); const b = h('button', { type: 'button', class: 'ver', 'aria-pressed': 'false', onclick: () => { const v = i.type === 'password'; i.type = v ? 'text' : 'password'; b.textContent = v ? 'Ocultar' : 'Ver'; b.setAttribute('aria-pressed', String(v)); i.focus(); } }, 'Ver'); return { i, el: h('label', null, label, h('span', { class: 'clave' }, i, b)) }; };
async function vLogin(mode) {
  const s = await call('session'); if (s.user) { start(); return; }
  theme(s.theme); document.body.classList.add('afuera'); closePlayer(); $('#nav').replaceChildren();
  mode = mode || (s.accounts.length ? 'in' : 'up'); const err = h('p', { class: 'mal', role: 'alert' }); const keep = h('input', { type: 'checkbox', checked: true });
  let who = s.accounts.find((a) => a.id === s.last) || s.accounts[0]; const p = passBox(mode === 'in' ? 'Contraseña' : mode === 'rec' ? 'Contraseña nueva' : 'Contraseña', { minlength: mode === 'in' ? null : 8, autocomplete: 'off' }); const p2 = passBox('Repetí la contraseña'); const name = h('input', { type: 'text', maxlength: 40, required: true, placeholder: 'Tu nombre o el de tu proyecto' }); const code = h('input', { type: 'text', required: true, maxlength: 40, placeholder: 'XXXXX-XXXXX-XXXXX-XXXXX', spellcheck: 'false' });
  const users = h('div', { class: 'quien' }); const drawU = () => users.replaceChildren(...(s.accounts.length > 1 ? s.accounts.map((a) => h('button', { type: 'button', 'aria-pressed': String(a === who), onclick: () => { who = a; drawU(); p.i.focus(); } }, a.name)) : [])); drawU();
  const go_ = h('button', { class: 'btn pri', type: 'submit' }, { in: 'Entrar', up: 'Crear usuario', rec: 'Cambiar contraseña y entrar' }[mode]);
  const form = h('form', { onsubmit: async (e) => { e.preventDefault(); if (go_.disabled) return; err.textContent = ''; if (mode !== 'in' && p.i.value !== p2.i.value) { err.textContent = 'Las contraseñas no son iguales'; return; } go_.disabled = true;
    try { if (mode === 'in') { await call('signIn', who.id, p.i.value, keep.checked); start(); } else { const r = mode === 'up' ? await call('signUp', name.value, p.i.value, keep.checked) : await call('recover', who.id, code.value, p.i.value); showCode(r.code); } } catch (x) { err.textContent = x.message; go_.disabled = false; p.i.select(); } } },
  mode === 'up' ? h('label', null, 'Usuario', name) : users, mode === 'rec' ? h('label', null, 'Código de recuperación', code) : null, p.el, mode === 'in' ? null : p2.el, mode === 'rec' ? null : h('label', { class: 'op' }, keep, h('span', null, 'Mantener la sesión abierta en esta PC')), err, go_,
  h('div', { class: 'otros' }, mode === 'in' ? [btn('Olvidé mi contraseña', () => vLogin('rec'), 'link'), btn('Crear otro usuario', () => vLogin('up'), 'link')] : s.accounts.length ? btn('Volver', () => vLogin('in'), 'link') : null));
  const t = { in: who ? `Hola, ${s.accounts.length > 1 ? 'elegí tu usuario' : who.name}` : '', up: s.accounts.length ? 'Crear otro usuario' : 'Creá tu usuario', rec: 'Recuperar el acceso' }[mode];
  const q = { in: 'Entrá para ver tu música y tus eventos.', up: s.damaged ? `El archivo de usuarios se dañó, así que hay que crear uno nuevo. La biblioteca y los eventos anteriores no se borraron: siguen en ${s.folder}` : s.had ? 'Tu biblioteca y tus eventos siguen acá: quedan en este usuario.' : 'Cada usuario tiene su propia biblioteca, eventos y ajustes en esta PC.', rec: 'Usá el código que te mostró la app cuando creaste el usuario.' }[mode];
  $('#main').replaceChildren(h('div', { class: 'puerta' }, h('div', { class: 'eq', 'aria-hidden': 'true' }, [1, 1, 2, 1, 2, 3, 2, 3, 4, 3, 2, 3, 4, 5, 4, 5, 6, 5, 6, 6, 5, 6, 4, 5, 3, 2, 3, 4, 5, 6, 5, 6, 6, 5, 4, 3, 4, 2, 1, 1].map((n) => h('i', { class: `b${n} h${n}` }))), h('div', { class: 'marca' }, h('img', { src: 'icon.png', alt: '' }), 'OrdenaMix'), h('h1', null, t), h('p', { class: 'suave' }, q), form)); (mode === 'up' ? name : mode === 'rec' ? code : p.i).focus();
}
function showCode(code) {
  $('#main').replaceChildren(h('div', { class: 'puerta' }, h('h1', null, 'Guardá este código'), h('p', { class: 'suave' }, 'Es la única forma de entrar si te olvidás la contraseña. No se puede volver a ver: sacale una foto o anotalo.'), h('output', { class: 'codigo' }, code), btn('Ya lo guardé', () => start(), 'pri')));
}
function codeDialog() { const a = passBox('Tu contraseña'); dialog('Código de recuperación nuevo', h('div', { class: 'campos una' }, a.el, h('p', { class: 'suave' }, 'El código anterior deja de servir.')), 'Generar código', async () => { const c = await call('newCode', a.i.value); note('Guardá este código', h('div', null, h('p', { class: 'suave' }, 'Es la única forma de entrar si te olvidás la contraseña.'), h('output', { class: 'codigo' }, c))); }); }
function passDialog() {
  const a = passBox('Contraseña actual'); const b = passBox('Contraseña nueva', { minlength: 8 }); const c = passBox('Repetí la nueva');
  dialog('Cambiar contraseña', h('div', { class: 'campos una' }, a.el, b.el, c.el), 'Cambiar contraseña', async () => { if (b.i.value !== c.i.value) throw new Error('Las contraseñas no son iguales'); await call('changePass', a.i.value, b.i.value); toast('Contraseña cambiada'); });
}
const signOut = () => guard(async () => { await saving; await call('signOut'); $('#toasts').replaceChildren(); st.tracks.clear(); st.events = []; st.sel.clear(); Object.assign(st, { dups: null, plan: null, result: null, chart: null, ev: null, opt: null, pick: null, view: 'biblioteca', q: '', genre: '', epoch: '', energy: null, gap: '' }); st.noCover.clear(); W.clear(); I = null; vLogin(); });

/* ---------- Actualizaciones: avisa apenas hay internet ---------- */
let updStep = null; let updSeen = ''; let updAt = 0; let retry = false;
async function lookUpdate(manual) {
  if (!I || (!manual && (!I.settings.checkUpdates || !navigator.onLine || Date.now() - updAt < 3e5))) return; updAt = Date.now();
  let r; try { r = await call('update'); } catch (e) { if (manual) toast(e.message, true); updAt = Date.now() - 3e5 + 6e4; retry = true; return; }
  retry = false; if (!I) { updAt = 0; return; } if (!r.version) { if (manual) toast('Tenés la última versión'); return; } if (!manual && (updSeen === r.version || document.querySelector('dialog'))) { if (updSeen !== r.version) updAt = 0; return; }
  updSeen = r.version; let going = false; const pr = h('div', { class: 'avance', role: 'status', hidden: true }); const txt = h('p'); const bar_ = h('progress', { max: 100 }); pr.append(txt, bar_);
  const say = (t, p, bad) => { pr.hidden = false; txt.textContent = t; txt.className = bad ? 'mal' : ''; bar_.hidden = bad; if (p === undefined) bar_.removeAttribute('value'); else bar_.value = p; };
  updStep = (x) => { if (going && !x.end && x.total) say(`Bajando ${N(x.done)} de ${N(x.total)} MB (${Math.round((x.done / x.total) * 100)}%)`, (x.done / x.total) * 100); };
  const later = btn('Más tarde', () => { call('cancel', 'update').catch(() => {}); d.close(); });
  const ok = btn(r.canInstall ? 'Actualizar ahora' : 'Ir a la descarga', async () => {
    if (!r.canInstall) { await call('link', r.page); d.close(); return; }
    going = true; ok.disabled = true; later.textContent = 'Cancelar'; say('Preparando la descarga');
    try { await saving; await call('updateInstall'); later.disabled = true; say('Instalando. La app se cierra y vuelve a abrirse sola en un momento.'); } catch (e) { say(e.message, 0, true); later.textContent = 'Más tarde'; ok.disabled = false; ok.textContent = 'Probar de nuevo'; }
    going = false;
  }, 'pri');
  const d = h('dialog', { 'aria-label': 'Actualización' }, h('h2', null, `Hay una versión nueva: ${r.version}`), h('p', { class: 'suave' }, `Tenés la ${I.version}. Tu música, tus eventos y tus ajustes quedan como están.`), r.notes ? h('div', { class: 'novedades' }, r.notes) : null, r.canInstall ? null : h('p', { class: 'suave' }, 'Estás usando la versión portable: bajá el instalador desde la página para que las próximas se actualicen solas.'), pr, h('div', { class: 'fin' }, later, ok)); d.addEventListener('close', () => { updStep = null; d.remove(); }); document.body.append(d); d.showModal();
}
window.addEventListener('online', () => { if (retry) updAt = 0; setTimeout(() => lookUpdate(), 3000); }); setInterval(() => lookUpdate(), 6 * 36e5); setInterval(() => { if (updAt === 0 || retry) lookUpdate(); }, 6e4);

/* ---------- Progreso y arranque ---------- */
function drawJobs() { $('#jobs').replaceChildren(...Object.values(st.jobs).map((j) => h('div', { class: 'job' }, h('b', null, j.label), h('span', { class: 'nota' }, j.note), j.total ? h('span', { class: 'fila num' }, `${N(j.done)} de ${N(j.total)}`, h('progress', { max: j.total, value: j.done })) : h('progress'), ['dups', 'undo'].includes(j.name) ? null : btn('Cancelar', () => call('cancel', j.name))))); }
window.mix.on('job', (j) => { if (!I) return; if (j.name === 'update') { if (updStep) updStep(j); return; } if (j.end && ['analyze', 'online', 'scan'].includes(j.name)) setTimeout(() => { if (I && st.view === 'limpieza' && st.tab !== 'rep') { st.pick = null; render(true); } }, 900); if (j.end) delete st.jobs[j.name]; else st.jobs[j.name] = j; drawJobs(); if (j.end && refreshLib && st.view === 'biblioteca' && st.tracks.size) refreshLib(); });
let lazy = 0;
window.mix.on('tracks', (l) => { if (!I) return; const was = st.tracks.size; for (const t of l) st.tracks.set(t.id, t); if (!was && st.view === 'biblioteca') { render(); return; } if (!lazy) lazy = setTimeout(() => { lazy = 0; if (I) nav(); if (!I) return; if (st.view === 'biblioteca' && refreshLib) refreshLib(); }, 500); });
window.mix.on('gone', (ids) => { if (!I) return; if (ids.includes(playing)) closePlayer(); for (const i of ids) { st.tracks.delete(i); st.sel.delete(i); } st.dups = null; render(true); });
window.mix.on('settings', (s) => { if (I) I.settings = s; });
window.mix.on('events', (l) => { st.events = l; });
async function start() { I = await call('state'); document.body.classList.remove('afuera'); for (const t of I.tracks) st.tracks.set(t.id, t); I.tracks = null; st.events = I.events; if (keepLocal('chico')) $('#player').classList.add('chico'); theme(); render(); setTimeout(() => lookUpdate(), 2500); }
/* Fondo: una mancha de color con la tapa de lo que suena. Se pinta una sola vez por canción, chica y ya desenfocada;
   por eso los vidrios de adelante no necesitan desenfocar nada en vivo y no gastan. */
const REST = ['#8c2f1c', '#17506e', '#6b4310', '#3d1f45']; const MOOD = ['', '#1f8a5b', '#7c9a2c', '#b8921a', '#b5681c', '#b04524', '#b02a3c']; let mood = 0;
async function ambient() {
  const box = $('#ambiente'); const n = ++mood; const t = playing && !(I && I.settings.lite) ? st.tracks.get(playing) : null; let pic = null;
  if (t && !st.noCover.has(t.id)) try { const r_ = await fetch(`media://cover/${t.id}`); if (r_.ok) pic = await createImageBitmap(await r_.blob()); } catch { /* sin tapa */ } if (n !== mood) return;
  const day = document.documentElement.dataset.tema === 'light'; const c = h('canvas', { width: 160, height: 100 }); const x = c.getContext('2d'); x.fillStyle = day ? '#cfd6e4' : '#0a0b0e'; x.fillRect(0, 0, 160, 100);
  x.filter = `blur(16px) saturate(${day ? 1.5 : 1.7}) brightness(${day ? 1.15 : 0.62})`;
  if (pic) { x.drawImage(pic, -24, -64, 208, 208); pic.close(); } else { const l = t && t.energy ? [MOOD[t.energy], REST[1], MOOD[t.energy], REST[3]] : REST; [[18, 8, 52], [146, 20, 56], [52, 104, 50], [128, 100, 40]].forEach(([a, b, q], i) => { x.fillStyle = l[i]; x.beginPath(); x.arc(a, b, q, 0, 7); x.fill(); }); }
  box.append(c); const old = [...box.children].slice(0, -1); if (!old.length || calm()) { old.forEach((o) => o.remove()); return; } c.animate([{ opacity: 0 }, { opacity: 1 }], { duration: 900, easing: 'ease-out' }).finished.then(() => old.forEach((o) => o.remove()), () => {});
}
const light = matchMedia('(prefers-color-scheme:light)'); let want = 'dark';
function theme(v) { want = typeof v === 'string' ? v : I.settings.theme; document.documentElement.dataset.tema = want === 'auto' ? (light.matches ? 'light' : 'dark') : want; W.palette(); ambient(); spin(); }
light.addEventListener('change', () => theme(want));
vLogin();
