'use strict';
const { app, BrowserWindow, ipcMain, dialog, shell, protocol, session, safeStorage, net, powerSaveBlocker, Menu, nativeTheme } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const os = require('os');
const crypto = require('crypto');
const { Readable } = require('stream');
const { execFile } = require('child_process');
const { Worker } = require('worker_threads');
const { Store, Library } = require('./core/store');
const { buildClues } = require('./core/clues');
const { DEFAULTS, resolve, who } = require('./core/classify');
const { EXTS } = require('./core/tags');
const { Online } = require('./core/online');
const charts = require('./core/charts');
const { GENRES } = require('./core/genres');
const { norm, safeName } = require('./core/names');
const org = require('./core/organizer');
const dj = require('./core/djapps');
const { pairMoved } = require('./core/moved');
const mine = require('./core/myfolders');
const { relink, restore } = require('./core/relink');
const EV = require('./core/events');
const { Auth } = require('./core/auth');
const { Updater, electronFetch } = require('./core/updater');
const { health } = require('./core/health');

const pkg = require('../package.json');
const TEST = !app.isPackaged && process.env.ORDENAMIX_TEST;
if (TEST) app.setPath('userData', path.join(TEST, 'datos'));
if (!app.requestSingleInstanceLock()) app.quit();
app.enableSandbox();
// Sin conexiones propias de Chromium (diccionarios, componentes): la app solo habla con los servicios de música.
for (const f of ['disable-component-update', 'disable-background-networking', 'disable-domain-reliability', 'no-pings']) app.commandLine.appendSwitch(f);

protocol.registerSchemesAsPrivileged([
  { scheme: 'app', privileges: { standard: true, secure: true, supportFetchAPI: true } },
  { scheme: 'media', privileges: { standard: true, secure: true, supportFetchAPI: true, stream: true, corsEnabled: true } },
]);

let win; let lib; let evs; let cfg; let online; let secrets = {};
const BASE = () => app.getPath('userData');
let auth; let damaged = false; let me = null; let updater; // me: el usuario que inició sesión
const D = () => (!me ? path.join(BASE(), 'sin-sesion') : me.root ? BASE() : path.join(BASE(), 'usuarios', me.id));
const jobs = {}; // trabajos en curso: { cancel }
let plan = null; let dupGroups = []; let blocker = null;

/* ---------- Motor en otro hilo ---------- */
const calls = new Map(); let callN = 0;
function startEngine(slot = 'main') {
  const w = new Worker(path.join(__dirname, 'core', 'engine.js')); engines[slot] = w;
  w.on('message', (m) => { const c = calls.get(m.n); if (!c) return; if (m.p !== undefined) { c.prog && c.prog(m.p); return; } calls.delete(m.n); if (m.ok) c.ok(m.v); else c.no(new Error(m.e)); });
  w.on('error', (e) => { for (const [n, c] of calls) if (c.slot === slot) { calls.delete(n); c.no(e); } startEngine(slot); });
}
const engines = {};
const call = (fn, arg, prog, slot = 'main') => new Promise((ok, no) => { callN++; calls.set(callN, { ok, no, prog, slot }); engines[slot].postMessage({ n: callN, fn, arg }); });

/* ---------- Biblioteca ---------- */
const S = () => cfg.data;
const T = () => (lib ? lib.data.tracks : {});
const newId = () => crypto.randomBytes(8).toString('hex');
// Pistas de género sacadas de la propia biblioteca. Se arman una vez y se rehacen cuando entra música o datos nuevos.
let clues = null;
const clueOf = (t) => { if (!clues) clues = buildClues(Object.values(T()), { trustTagGenre: S().trustTagGenre, id: who }); return clues(t); };
const res_ = (t) => resolve(t, S(), undefined, clueOf(t));
const said = new Map(); // lo último que se le mostró a la pantalla
function relearn() {
  if (!lib) return; clues = null; const l = []; for (const t of Object.values(T())) { const r = res_(t); if (said.get(t.id) !== `${r.genre}|${r.sub}`) l.push(light(t)); }
  for (let i = 0; i < l.length; i += 4000) send('tracks', l.slice(i, i + 4000));
}
function light(t) {
  const r = res_(t); said.set(t.id, `${r.genre}|${r.sub}`);
  return { id: t.id, name: t.name, dir: path.dirname(t.path), ext: t.ext, size: t.size, dur: t.dur, bitrate: t.bitrate, lossless: t.lossless, cues: t.cues || 0,
    missing: !!t.missing, artist: r.artist, title: r.title, version: r.version, year: r.year, yearFrom: r.yearFrom, epoch: r.epoch, genre: r.genre, sub: r.sub, genreFrom: r.genreFrom,
    bpm: r.bpm, bpmFrom: r.bpmFrom, speed: r.speed, energy: r.energy, energyFrom: r.energyFrom, camelot: r.camelot, pop: r.pop, charts: r.charts, folder: (t.man || {}).folder || '',
    analyzed: !!(t.an && t.an.energy && t.an.q), wave: (t.an && t.an.wave) || 0, health: health(t, (t.man || {}).energy ? '' : r.genre), plays: t.plays || 0, keep: !!(lib.data.keep || {})[t.id], noWave: !!(t.an && t.an.waveErr), anError: (t.an && t.an.error) || '', on: t.on ? { ok: t.on.ok, reason: t.on.reason || '', sources: t.on.sources || [], years: t.on.years || {}, pend: !!t.on.pend } : null };
}
const send = (ch, x) => { if (win && !win.isDestroyed()) win.webContents.send(ch, x); };
let dirty = new Set(); let dirtyTimer = null;
function touch(t) {
  dirty.add(t.id); lib.mark(t.id);
  if (!dirtyTimer) dirtyTimer = setTimeout(() => { const l = [...dirty].map((id) => T()[id]).filter(Boolean).map(light); dirty = new Set(); dirtyTimer = null; send('tracks', l); }, 350);
}
const items = (ids) => (ids ? ids.map((i) => T()[i]).filter(Boolean) : Object.values(T())).filter((t) => !t.missing).map((t) => ({ t, r: res_(t) }));

/* ---------- Trabajos con progreso ---------- */
async function job(name, label, fn) {
  if (jobs[name]) throw new Error('Eso ya está en marcha');
  const j = jobs[name] = { cancelled: false };
  if (!blocker) blocker = powerSaveBlocker.start('prevent-app-suspension');
  let last = 0;
  const prog = (done, total, note) => { const now = Date.now(); if (now - last > 120 || done === total) { last = now; send('job', { name, label, done, total, note: note || '' }); } };
  prog(0, 0);
  try { return await fn(prog, () => j.cancelled); } finally {
    delete jobs[name]; send('job', { name, end: true, cancelled: j.cancelled });
    if (!Object.keys(jobs).length && blocker) { powerSaveBlocker.stop(blocker); blocker = null; }
  }
}
const busy = (...n) => { const b = [...n, 'trash', 'update'].find((x) => jobs[x]); if (b) throw new Error('Esperá a que termine el trabajo en curso, o cancelalo'); };

const SKIP_DIR = /^(?:\$recycle\.bin|system volume information|_serato_|ordenamix respaldo|node_modules|windows|program files.*|\..*)$/i;
const lower = (p) => path.resolve(p).toLowerCase();
const inside = (child, parent) => { const r = path.relative(lower(parent), lower(child)); return r === '' || (!r.startsWith('..') && !path.isAbsolute(r)); };
async function walk(dir, out, stop) {
  let ents; try { ents = await fsp.readdir(dir, { withFileTypes: true }); } catch { return; }
  for (const e of ents) {
    if (stop()) return;
    const p = path.join(dir, e.name);
    if (e.isSymbolicLink()) continue;
    if (e.isDirectory()) { if (!SKIP_DIR.test(e.name) && !(skipDest && lower(p) === skipDest)) await walk(p, out, stop); } else if (e.isFile() && EXTS.has(path.extname(e.name).toLowerCase()) && !e.name.startsWith('.')) out.push(p);
  }
}
// Versiones anteriores dejaban dos fichas de una canción movida a mano: la vieja «no encontrada» y una nueva sin medir. Se unen.
function tidyMoved() {
  const all = Object.values(T()); const gone = []; const used = new Set(evs.data.list.flatMap((e) => e.moments.flatMap((m) => m.tracks)));
  for (const [now, old] of pairMoved(all.filter((t) => t.missing && !fs.existsSync(t.path)), all.filter((t) => !t.missing))) {
    if (now.an && !now.an.error && !used.has(old.id)) { if (old.man && !now.man) { now.man = old.man; touch(now); } dropWaves(old); delete T()[old.id]; gone.push(old.id); continue; }
    if (used.has(now.id)) continue;
    const an = now.an && !now.an.error ? null : old.an; Object.assign(old, { path: now.path, name: now.name, mtime: now.mtime, tag: now.tag, cues: now.cues }); if (!an && now.an) { delete old.an; } delete old.missing; if (!old.on && now.on) old.on = now.on;
    dropWaves(now); delete T()[now.id]; gone.push(now.id); touch(old);
  }
  if (gone.length) { lib.save(); send('gone', gone); }
}
let skipDest = ''; // la carpeta de destino tiene copias: no se vuelve a leer, salvo que la música se haya movido ahí
const scan = () => job('scan', 'Leyendo tu música', async (prog, stop) => {
  const d = S().dest; skipDest = d && !S().folders.some((f) => lower(f) === lower(d)) && !Object.values(T()).some((t) => inside(t.path, d)) ? lower(d) : '';
  const files = []; const reached = [];
  for (const f of S().folders) { if (fs.existsSync(f)) reached.push(f); await walk(f, files, stop); prog(0, 0, `${files.length} archivos encontrados`); }
  if (stop()) return { added: 0, total: Object.keys(T()).length };
  const uniq = [...new Map(files.map((f) => [f.toLowerCase(), f])).values()];
  const byPath = new Map(Object.values(T()).map((t) => [t.path.toLowerCase(), t]));
  const seen = new Set(); const todo = []; const there = new Set(uniq.map((f) => f.toLowerCase()));
  // Movidas por fuera de la app: conservan lo medido y los datos.
  const stats = new Map(); let ns = 0; await Promise.all(Array.from({ length: 48 }, async () => { while (ns < uniq.length && !stop()) { const p = uniq[ns++]; try { stats.set(p, await fsp.stat(p)); } catch { /* ya no está */ } } }));
  if (stop()) return { added: 0, total: Object.keys(T()).length };
  const moved = pairMoved(Object.values(T()).filter((t) => !there.has(t.path.toLowerCase()) && !fs.existsSync(t.path)), uniq.filter((p) => stats.has(p) && !byPath.has(p.toLowerCase())).map((p) => ({ path: p, size: stats.get(p).size })));
  const wasAt = new Map([...moved].map(([f, t]) => [f.path, t]));
  for (const p of uniq) {
    const st = stats.get(p); if (!st) continue;
    const k = p.toLowerCase(); seen.add(k);
    const t = byPath.get(k);
    if (t && t.size === st.size && Math.abs(t.mtime - st.mtimeMs) < 2000) { if (t.missing) { delete t.missing; touch(t); } continue; }
    const m = !t && wasAt.get(p); if (m) { m.path = p; m.mtime = st.mtimeMs; m.name = path.basename(p); delete m.missing; touch(m); continue; }
    todo.push({ p, st, t });
  }
  let added = 0;
  for (let i = 0; i < todo.length && !stop(); i += 12) {
    const part = todo.slice(i, i + 12);
    const tags = await call('readTags', part.map((x) => x.p));
    for (const [j, { p, st, t }] of part.entries()) {
      const x = tags[j]; const sameAudio = t && t.dur && Math.abs(t.dur - x.dur) < 0.5;
      const back = own(evs.data.paths, p.toLowerCase()) ? evs.data.paths[p.toLowerCase()] : ''; // la misma canción vuelve a sus eventos
      const n = t || { id: back && !known(back) ? back : newId(), added: Date.now() };
      Object.assign(n, { path: p, name: path.basename(p), ext: path.extname(p).toLowerCase(), size: st.size, mtime: st.mtimeMs, tag: x.tag, dur: x.dur, bitrate: x.bitrate, lossless: x.lossless, cues: x.cues, plays: x.plays || 0 });
      delete n.missing; if (t && t.an) { const d = sameAudio && t.an.dig ? await call('digest', p) : ''; if (!d || d !== t.an.dig) delete n.an; } // cambió el sonido: hay que medirla de nuevo
      if (!t) added++;
      T()[n.id] = n; touch(n);
    }
    prog(Math.min(i + 12, todo.length), todo.length, path.basename(part[0].p));
  }
  if (!stop()) for (const t of Object.values(T())) if (!seen.has(t.path.toLowerCase()) && !t.missing && (!reached.some((f) => inside(t.path, f)) || !fs.existsSync(t.path))) { t.missing = true; touch(t); }
  if (!stop()) tidyMoved();
  applyCharts(); relearn();
  return { added, total: Object.keys(T()).length };
});

/* ---------- Análisis de audio ---------- */
// Ventana oculta donde se abre el audio. Medir y dibujar la onda de cerca usan una cada uno: si un archivo rompe una, la otra sigue.
class Lab {
  constructor() { this.wait = new Map(); this.win = null; this.up = null; this.ok = null; this.n = 0; Lab.all.add(this); }
  open() {
    if (this.win && !this.win.isDestroyed()) return this.up;
    this.win = new BrowserWindow({ show: false, webPreferences: { preload: path.join(__dirname, 'analysis', 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, backgroundThrottling: false } });
    this.up = new Promise((ok) => { this.ok = ok; }); const w = this.win; this.wc = w.webContents;
    w.webContents.on('render-process-gone', () => { if (this.win === w) this.close(); }); w.loadURL('app://analysis/host.html').catch(() => {});
    // Prioridad baja: si la PC está ocupada, lo primero es que la música y las ventanas respondan.
    w.webContents.once('did-finish-load', () => { try { os.setPriority(w.webContents.getOSProcessId(), os.constants.priority.PRIORITY_BELOW_NORMAL); } catch { /* sin permiso: sigue normal */ } }); return this.up;
  }
  // Al cerrarse contesta todo lo pendiente: nadie queda esperando.
  close() { const w = this.win; this.win = null; this.wc = null; if (this.ok) this.ok(false); this.ok = null; const l = [...this.wait.values()]; this.wait.clear(); for (const f of l) f({ lost: true }); if (w && !w.isDestroyed()) w.destroy(); }
  async ask(t, points, ms) {
    if (!(await this.open()) || !this.wc) return { lost: true }; const key = `${t.id}:${++this.n}`;
    return new Promise((ok) => {
      const to = setTimeout(() => { this.wait.delete(key); ok({ error: 'Tardó demasiado' }); this.close(); }, ms);
      this.wait.set(key, (v) => { clearTimeout(to); ok(v); }); this.wc.send('host:job', { id: t.id, key, ext: t.ext, points });
    });
  }
}
Lab.all = new Set(); const lab = new Lab(); const lens = new Lab();
const labOf = (e) => [...Lab.all].find((l) => l.wc && l.wc === e.sender);
ipcMain.on('host:ready', (e) => { const l = labOf(e); if (l && l.ok) l.ok(true); });
ipcMain.on('host:done', (e, key, v, err) => { const l = labOf(e); const f = l && l.wait.get(key); if (!f) return; l.wait.delete(key); f(err ? { error: String(err).slice(0, 200) } : v || { error: 'Sin respuesta' }); });
async function analyzeOne(t, points) {
  if (t.ext === '.wma') return { error: 'Los WMA no se pueden analizar' };
  if (t.dur > 1500) return { error: 'Dura más de 25 minutos (parece un set)' };
  if (t.size > 400e6) return { error: 'Archivo demasiado grande' };
  return lab.ask(t, points, 90000);
}
const cleanQ = (q) => { q = q || {}; const o = {}; for (const [k, m] of [['cutoff', 1e5], ['silent', 1], ['headSilence', 1e5], ['tailSilence', 1e5], ['maxGap', 1e5], ['clip', 1], ['glitches', 1e6]]) o[k] = NUM(q[k], 0, m); for (const k of ['wall', 'cutEnd', 'oneSide']) o[k] = q[k] === true; return o; };
const NUM = (x, a, b) => (Number.isFinite(x) ? Math.min(b, Math.max(a, x)) : 0);
const keepWave = async (t, w) => { try { if (!(w instanceof Uint8Array) || w.length !== 3000) throw new Error('sin onda'); await fsp.mkdir(waveDir(), { recursive: true }); await fsp.writeFile(path.join(waveDir(), t.id + '.bin'), w); t.an.wave = Date.now(); delete t.an.waveErr; } catch { t.an.wave = 0; t.an.waveErr = 'No se pudo guardar'; } };
const analyze = (ids, force) => job('analyze', 'Midiendo intensidad y BPM', async (prog, stop) => {
  const good = (t) => !!(t.an && t.an.energy && t.an.q);
  const list = items(ids).map((x) => x.t).filter((t) => !t.missing && (force || !t.an || (!t.an.error && (!t.an.q || (!t.an.wave && !t.an.waveErr)))));
  let done = 0; let unread = 0; let next = 0; const again = [];
  const one = async (t, last) => {
    // Si ya estaba medida y solo falta la onda, no se toca lo demás.
    if (!known(t.id)) { prog(++done + unread, list.length, t.name); return; }
    const only = !force && good(t); const v = await analyzeOne(t, only ? 1000 : 0);
    if (v.lost && !last) { again.push(t); return; }
    if (!known(t.id)) { prog(++done + unread, list.length, t.name); return; }
    const err = v.lost ? 'El archivo hizo fallar el analizador' : v.error;
    // Un disco desconectado no es una canción dañada: no se anota nada y se conserva lo que había.
    if (err && !(await fsp.open(t.path, 'r').then((f) => f.close().then(() => true), () => false))) { unread++; prog(done + unread, list.length, t.name); return; }
    if (only) { if (err) t.an.waveErr = err; else await keepWave(t, v.wave); } else {
      t.an = err ? { error: err } : { bpm: NUM(v.bpm, 0, 300), bpmConfidence: NUM(v.bpmConfidence, 0, 1), key: String(v.key || '').slice(0, 4), camelot: String(v.camelot || '').slice(0, 4), energyScore: NUM(v.energyScore, 0, 100), energy: Math.round(NUM(v.energy, 1, 6)), loudness: NUM(v.loudness, -120, 20), fp: String(v.fp || '').slice(0, 6000), realDur: NUM(v.dur, 0, 1e5), q: cleanQ(v.q) };
      if (!err) await keepWave(t, v.wave);
      t.an.dig = await call('digest', t.path);
      if (!t.dur && v.dur) t.dur = Math.round(v.dur * 10) / 10;
    }
    touch(t); prog(++done + unread, list.length, t.name);
  };
  // Mientras suena una canción mide de a una.
  const run = async (_, i) => { while (next < list.length && !stop()) { if (i && quiet) { await new Promise((ok) => setTimeout(ok, 500)); continue; } await one(list[next++]); } };
  // Usa los núcleos de la PC, dejando dos libres y sin llenar la memoria.
  const n = Math.max(2, Math.min(6, os.availableParallelism() - 2, Math.floor(os.freemem() / 7e8)));
  try { await Promise.all(Array.from({ length: n }, run)); for (const t of again) { if (stop()) break; await one(t, true); } } finally { lab.close(); }
  return { done, unread };
});

/* ---------- Ondas ---------- */
const dropWaves = (t) => { for (const x of ['.bin', '.cerca']) fsp.unlink(path.join(waveDir(), t.id + x)).catch(() => {}); };
const waveDir = () => path.join(D(), 'ondas');
const zooms = new Map(); let idle = null; let quiet = false; const near = (t) => path.join(waveDir(), t.id + '.cerca');
// Onda con todo el detalle: se calcula solo para la canción que suena y la que sigue.
async function zoom(t) {
  const k = `${t.id}:${t.mtime}`; if (zooms.has(k)) return zooms.get(k);
  if (t.ext === '.wma' || !t.dur || t.dur > 1500 || t.size > 400e6 || jobs.apply || jobs.undo) return null;
  // La primera vez se calcula; después sale del disco. Los 8 primeros bytes dicen de qué versión del archivo es.
  const p = (async () => {
    try { const b = await fsp.readFile(near(t)); if (b.length > 8 && b.readDoubleLE(0) === t.mtime) return b.subarray(8); } catch { /* todavía no está */ }
    clearTimeout(idle); const v = await lens.ask(t, -1, 60000); clearTimeout(idle); idle = setTimeout(() => { if (!lens.wait.size) lens.close(); }, 15000);
    if (!(v.wave instanceof Uint8Array) || !v.wave.length || v.wave.length > 6e5) return null;
    const h = Buffer.alloc(8); h.writeDoubleLE(t.mtime); fsp.mkdir(waveDir(), { recursive: true }).then(() => fsp.writeFile(near(t), Buffer.concat([h, v.wave]))).catch(() => {}); return v.wave;
  })().catch(() => null).then((w) => { if (!w) zooms.delete(k); return w; });
  zooms.set(k, p); if (zooms.size > 6) zooms.delete(zooms.keys().next().value); return p;
}

/* ---------- Servicios de música ---------- */
const lookup = (ids, force) => job('online', 'Buscando año y género en los servicios', async (prog, stop) => {
  const old = Date.now() - 30 * 864e5; const precise = S().precise; const all = items(ids);
  const list = all.filter(({ t }) => force || !t.on || (!t.on.ok && !t.on.pend && (t.on.at || 0) < old) || (t.on.partial && (t.on.at || 0) < Date.now() - 6 * 36e5));
  let bad = 0; let failed = 0;
  const pass = async (l, note, n, one) => {
    let next = 0; let done = 0; bad = 0;
    const run = async () => {
      while (next < l.length && !stop() && bad < 8) {
        const { t, r } = l[next++];
        if (known(t.id)) try { const v = await one(t, { ...r, dur: t.dur }); bad = 0; if (known(t.id)) { t.on = v; touch(t); } } catch { bad++; failed++; }
        prog(++done, l.length, note + (r.artist ? `${r.artist} - ${r.title}` : t.name));
      }
    };
    await Promise.all(Array.from({ length: n }, run));
  };
  await pass(list, '', 8, (t, r) => online.quick(r, { precise }));
  const offline = bad >= 8;
  // Segunda vuelta: primero las que no tienen año.
  const rest = offline ? [] : all.filter(({ t }) => t.on && t.on.pend).sort((a, b) => (Object.keys(a.t.on.years || {}).length ? 1 : 0) - (Object.keys(b.t.on.years || {}).length ? 1 : 0));
  if (rest.length && !stop()) await pass(rest, 'Ya las podés usar. Confirmando el año: ', 4, (t, r) => online.deep(r, t.on, { precise }));
  relearn();
  return { found: list.filter(({ t }) => t.on && t.on.ok).length, failed, total: list.length, offline };
});

function chartKeys() {
  const m = new Map();
  for (const [name, c] of Object.entries(lib.data.charts)) for (const x of c.rows) { const r = resolve({ name: '', tag: { artist: x.artist, title: x.title } }, S()); if (r.key) (m.get(r.key) || m.set(r.key, []).get(r.key)).push({ name, pos: x.pos }); }
  return m;
}
function applyCharts() {
  const m = chartKeys();
  for (const t of Object.values(T())) {
    const r = resolve(t, S());
    const k = r.version === 'Extended' ? `${norm(r.main)}|${norm(r.core)}|` : r.key;
    const c = m.get(k) || []; if (JSON.stringify(c) !== JSON.stringify(t.charts || [])) { t.charts = c; touch(t); }
  }
}
const songKey = (x) => resolve({ name: '', tag: { artist: x.artist, title: x.title } }, S()).key;
async function chart(kind, arg) {
  const c = await charts.chart(online, kind, arg, { key: songKey }); const at = Date.now();
  for (const p of [...(c.parts || []), c]) lib.data.charts[p.name] = { at, rows: p.rows.slice(0, 200).map(({ pos, artist, title }) => ({ pos, artist, title })) };
  lib.save(); applyCharts();
  const mine = new Map(); for (const { t, r } of items()) { const k = r.version === 'Extended' ? `${norm(r.main)}|${norm(r.core)}|` : r.key; if (k && !mine.has(k)) mine.set(k, t.id); }
  return { name: c.name, at, date: c.date || '', failed: c.failed || [], rows: c.rows.map((x) => ({ ...x, have: mine.get(songKey(x)) || '' })) };
}

/* ---------- Organizar ---------- */
const own = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
function cleanOptions(o) {
  const known_ = new Set(GENRES.map((g) => g.name)); const join = {}; for (const [a, b] of Object.entries(o.join && typeof o.join === 'object' ? o.join : {}).slice(0, 60)) if (a !== b && known_.has(a) && known_.has(b)) join[a] = b;
  const lv = Object.keys(org.LEVELS);
  return { scheme: o.scheme === 'mine' ? 'mine' : 'levels', keep: o.keep !== false, grow: o.grow !== false, mode: ['copy', 'move', 'lists'].includes(o.mode) ? o.mode : 'copy', levels: (Array.isArray(o.levels) ? o.levels : []).filter((l, i, a) => lv.includes(l) && a.indexOf(l) === i).slice(0, 5),
    newApart: !!o.newApart, classicApart: !!o.classicApart, dupMode: ['best', 'all', 'off'].includes(o.dupMode) ? o.dupMode : 'best', smart: !!o.smart, max: int(o.max, 5, 1000) || 40, min: int(o.min, 1, 50) || 5, rename: !!o.rename, lists: !!o.lists, relink: o.relink !== false, few: [3, 5, 10, 20].includes(o.few) ? o.few : 0, join,
    write: { energy: !!(o.write && o.write.energy), genre: !!(o.write && o.write.genre), year: !!(o.write && o.write.year), bpm: !!(o.write && o.write.bpm), names: !!(o.write && o.write.names) } };
}
// peek: vista previa en vivo. No busca repetidas ni deja nada listo para ejecutar.
async function makePlan(opt, ids, peek = false) {
  busy('scan', 'apply', 'undo');
  const o = cleanOptions(opt); S().organize = structuredClone(o); cfg.save();
  o.custom = S().custom; o.dest = S().dest; o.tree = S().tree; o.treeRoot = S().treeRoot;
  if (o.scheme === 'mine' && !o.tree.length) throw new Error('Primero leé tus carpetas o agregá una');
  let block = '';
  if (peek && !o.dest) { block = 'dest'; o.dest = path.join(musicDir(), 'OrdenaMix'); } else if (o.mode !== 'lists') try {
    if (!o.dest) throw new Error('Elegí primero la carpeta de destino');
    if (o.mode === 'copy' && S().folders.some((f) => lower(f) === lower(o.dest))) throw new Error('Para copiar, el destino tiene que ser una carpeta distinta de la que contiene tu música');
    const win_ = process.env.SystemRoot; if (win_ && inside(o.dest, win_)) throw new Error('No se puede organizar música dentro de la carpeta de Windows');
  } catch (e) { if (!peek) throw e; block = e.message; }
  // Si alguna ya no está donde figura (la movieron con el Explorador), primero se vuelve a leer la música.
  if (items(ids).some((x) => !fs.existsSync(x.t.path))) await scan();
  const list = items(ids);
  if (!list.length) throw new Error('Todavía no hay canciones para organizar');
  const later = peek && o.dupMode !== 'off'; if (o.dupMode !== 'off' && !peek) dupGroups = await findDups();
  o.exists = (p) => fs.existsSync(p);
  const pl = org.buildPlan(list, o, dupGroups);
  if (o.mode === 'lists') pl.ops.forEach((x) => { x.same = true; });
  let free = null; if (o.mode !== 'lists') { let d = o.dest; while (!fs.existsSync(d) && path.dirname(d) !== d) d = path.dirname(d); try { const s = await fsp.statfs(d); free = s.bavail * s.bsize; } catch { /* sin dato */ } }
  const id = newId(); if (!peek) plan = { id, pl, o };
  const per = new Map(); const sample = []; for (const x of pl.ops) { const k = x.folders.join('\u0001'); const c = per.get(k) || 0; per.set(k, c + 1); if (c < 8 && sample.length < 16000) sample.push({ folders: x.folders, file: path.basename(x.to) }); }
  return { id, block, later: later && !dupGroups.length, folders: per.size, tree: org.summarize(pl), total: pl.ops.length, changes: pl.ops.filter((x) => !x.same).length, already: pl.ops.filter((x) => x.already).length, tagged: pl.ops.filter((x) => Object.keys(x.patch).length).length, dups: pl.dups, dupMode: o.dupMode, kept: pl.kept, scheme: o.scheme, joined: pl.joined, loose: pl.loose, few: o.few,
    bytes: pl.bytes, free, mode: o.mode, dest: o.dest, noGenre: list.filter((x) => !x.r.genre).length, noYear: list.filter((x) => !x.r.year).length, noEnergy: list.filter((x) => !x.r.energy).length,
    sample };
}
const running = (re) => new Promise((ok) => { if (process.platform !== 'win32' || !re) return ok(false); execFile(path.join(process.env.SystemRoot || 'C:\\Windows', 'System32', 'tasklist.exe'), ['/fo', 'csv', '/nh'], { windowsHide: true, maxBuffer: 4e6 }, (e, out) => ok(!e && out.split('\n').some((l) => re.test(l.replace(/^"/, ''))))); });
async function djClosed() { const a = dj.APPS[S().djApp]; if (await running(a.proc)) throw new Error(`Cerrá ${a.name} antes de seguir: si está abierto puede pisar los cambios`); }

function trackInfo() {
  const byPath = new Map(); for (const { t, r } of items()) { const x = { ...r, album: t.tag.album, comment: t.tag.comment, grouping: t.tag.grouping, size: t.size, dur: t.dur, bitrate: t.bitrate }; byPath.set(t.path, x); if (t.copyTo) byPath.set(t.copyTo, x); }
  return byPath;
}
const musicDir = () => (TEST ? path.join(TEST, 'Music') : app.getPath('music'));
function exportNow(lists) {
  const byPath = trackInfo();
  const outDir = path.join(S().dest && fs.existsSync(S().dest) ? S().dest : path.join(app.getPath('documents'), 'OrdenaMix'), `_Listas para ${dj.APPS[S().djApp].name}`);
  return dj.exportLists(S().djApp, lists, { info: (p) => byPath.get(p), outDir: TEST ? path.join(TEST, 'listas') : outDir, musicDir: musicDir(), seratoDir: S().seratoDir, version: pkg.version, root: me.root ? undefined : `OrdenaMix ${me.name}`, owned: (S().listFiles || {})[S().djApp] || (me.root ? undefined : []) });
}
async function apply(id) {
  busy('scan', 'analyze', 'online', 'undo');
  if (!plan || plan.id !== id) throw new Error('La vista previa quedó vieja: volvé a generarla');
  const { pl, o } = plan;
  if (o.lists || o.mode === 'move' || Object.values(o.write).some(Boolean)) await djClosed();
  plan = null;
  const jid = new Date().toISOString().replace(/[:.]/g, '-'); const jf = path.join(D(), 'historial', jid + '.jsonl');
  await fsp.mkdir(path.dirname(jf), { recursive: true });
  return job('apply', o.mode === 'move' ? 'Moviendo canciones' : o.mode === 'copy' ? 'Copiando canciones' : 'Preparando listas', async (prog, stop) => {
    const before = o.mode === 'move' ? lookCrates() : null;
    const res = await org.execute(pl, o, { journal: jf, writeTags: (p, patch) => call('writeTags', { path: p, patch }), peekTags: (p, keys) => call('peekTags', { path: p, keys }), onProgress: (a, b, p) => prog(a, b, path.basename(p)), cancelled: stop });
    for (const x of res.results) {
      const t = T()[x.id]; if (!t) continue;
      if (x.moved) { t.path = x.path; t.name = path.basename(x.path); }
      if (x.copied) t.copyTo = x.path;
      if (x.moved || (x.tagged && !x.copied)) await refresh(t);
      touch(t);
    }
    if (o.mode === 'move' && res.results.some((x) => x.moved) && !S().folders.some((f) => inside(o.dest, f))) { S().folders.push(o.dest); cfg.save(); }
    let lists = null;
    if (o.lists && !res.cancelled) {
      const ok = new Map(res.results.map((x) => [x.id, x.path])); const by = new Map();
      for (const op of pl.ops) { if (op.dup || !ok.has(op.id)) continue; const k = op.folders.join('\u0001'); (by.get(k) || by.set(k, { folders: op.folders, paths: [] }).get(k)).paths.push(ok.get(op.id)); }
      try { lists = exportNow([...by.values()]); S().listFiles = { ...S().listFiles, [S().djApp]: lists.files }; cfg.save(200); lists.files = undefined; } catch (e) { res.errors.push({ path: dj.APPS[S().djApp].name, error: 'No se pudieron crear las listas: ' + e.message }); }
    }
    lib.flush(); send('settings', pub());
    const linked = o.mode === 'move' && res.results.some((x) => x.moved) ? followCrates(before) : null;
    return { linked, done: res.done, skipped: res.skipped, errors: res.errors.slice(0, 200), nErrors: res.errors.length, cancelled: res.cancelled, lists, mode: o.mode, dest: o.dest, journal: jid };
  });
}
/* Mover canciones elegidas a mano, las veces que haga falta. */
async function moveTo(ids, to) {
  busy('scan', 'analyze', 'online', 'apply', 'undo');
  let dir = ''; const f = S().tree.find((x) => x.id === to);
  if (f && S().treeRoot) dir = path.join(S().treeRoot, ...f.path);
  else if (to === 'otra') { const r = TEST ? { filePaths: [path.join(TEST, 'otra')] } : await dialog.showOpenDialog(win, { title: 'Elegí a qué carpeta mover las canciones', properties: ['openDirectory', 'createDirectory'] }); dir = (r.filePaths && r.filePaths[0]) || ''; if (!dir) return null; }
  if (!dir) throw new Error('Elegí una carpeta');
  const win_ = process.env.SystemRoot; if (win_ && inside(dir, win_)) throw new Error('No se puede mover música dentro de la carpeta de Windows');
  await djClosed(); if (items(ids).some((x) => !fs.existsSync(x.t.path))) await scan();
  const pl = org.movePlan(items(ids).map((x) => x.t), dir, (p) => fs.existsSync(p)); if (!pl.ops.length) throw new Error('Esas canciones ya no están en su carpeta. Tocá «Volver a leer» en la Biblioteca');
  if (pl.ops.every((x) => x.same)) throw new Error('Ya están en esa carpeta');
  plan = null; const jid = new Date().toISOString().replace(/[:.]/g, '-'); const jf = path.join(D(), 'historial', jid + '.jsonl'); await fsp.mkdir(path.dirname(jf), { recursive: true });
  return job('apply', 'Moviendo canciones', async (prog, stop) => {
    const res = await org.execute(pl, { mode: 'move', dest: dir }, { journal: jf, writeTags: async () => {}, onProgress: (a, b, p) => prog(a, b, path.basename(p)), cancelled: stop });
    for (const x of res.results) { const t = T()[x.id]; if (!t || !x.moved) continue; t.path = x.path; t.name = path.basename(x.path); await refresh(t); touch(t); }
    const n = res.results.filter((x) => x.moved).length; if (n && !S().folders.some((x) => inside(dir, x))) { S().folders.push(dir); cfg.save(); }
    lib.flush(); send('settings', pub()); return { moved: n, dest: dir, errors: res.errors.slice(0, 50), linked: n ? followCrates() : null };
  });
}
/* Crates de Serato: que sigan a las canciones que cambiaron de carpeta. */
const bakDir = () => path.join(D(), 'respaldo-serato');
const baks = () => (fs.existsSync(bakDir()) ? fs.readdirSync(bakDir()).filter((f) => JID.test(f) && fs.existsSync(path.join(bakDir(), f, 'indice.json'))).sort() : []);
function seratoHomes() {
  const dirOf = dj.seratoDirs(musicDir(), S().seratoDir); if (process.platform !== 'win32') return [{ dir: dirOf(''), root: '/' }];
  const sys = dj.winDrive(musicDir()) || 'C'; const drives = new Set([sys, ...Object.values(T()).map((t) => dj.winDrive(t.path)), ...S().folders.map(dj.winDrive), dj.winDrive(S().dest || '')].filter(Boolean));
  return [...drives].map((d) => ({ dir: dirOf(d), root: `${d}:\\` })).filter((x) => fs.existsSync(x.dir));
}
function crates(dry) {
  const h = path.join(D(), 'historial'); const moves = [];
  for (const f of fs.existsSync(h) ? fs.readdirSync(h).filter((x) => x.endsWith('.jsonl')).sort() : []) for (const l of org.readJournal(path.join(h, f))) if (l.k === 'move' || (l.k === 'try' && l.op === 'move')) moves.push({ from: l.from, to: l.to });
  const homes = seratoHomes(); if (!homes.length || !homes.some((x) => fs.existsSync(x.dir))) throw new Error('No encontré la carpeta _Serato_. Elegila en Ajustes, Programa de DJ');
  const r = relink(homes, { moves, files: Object.values(T()).filter((t) => !t.missing).map((t) => ({ path: t.path, size: t.size })), home: app.getPath('home'), backup: path.join(bakDir(), new Date().toISOString().replace(/[:.]/g, '-')), dry });
  if (!dry) for (const b of baks().slice(0, -20)) fs.rmSync(path.join(bakDir(), b), { recursive: true, force: true });
  return { total: r.total, crates: r.crates, songs: r.songs, lost: r.lost.slice(0, 200), nLost: r.lost.length, away: r.away.length, errors: r.errors.slice(0, 20), backup: baks().length > 0 };
}
// Después de mover o deshacer. Si falla, la música ya quedó bien: solo se avisa.
// before: cómo estaban antes de mover, para comprobar que ningún crate haya perdido una canción.
function lookCrates() { if (S().djApp !== 'serato') return null; try { return crates(true); } catch { return null; } }
function followCrates(before) { if (S().djApp !== 'serato') return null; try { const r = crates(false); return { ...r, less: before ? Math.max(0, r.nLost - before.nLost) : 0 }; } catch (e) { return { failed: e.message }; } }
async function refresh(t) {
  try { const [x] = await call('readTags', [t.path]); const st = await fsp.stat(t.path); Object.assign(t, { tag: x.tag, cues: x.cues, plays: x.plays || 0, size: st.size, mtime: st.mtimeMs }); delete t.missing; } catch { /* se corrige en el próximo escaneo */ }
}
const JID = /^\d{4}-\d\d-\d\dT[\d-]+Z$/;
function history() {
  const d = path.join(D(), 'historial'); if (!fs.existsSync(d)) return [];
  const all = fs.readdirSync(d).filter((f) => f.endsWith('.jsonl')).sort().reverse().slice(0, 100).map((f) => {
    const l = org.readJournal(path.join(d, f)); const s = l[0] || {}; const e = l.find((x) => x.k === 'end') || {};
    return { id: f.slice(0, -6), at: s.at, mode: s.mode, dest: s.dest, moved: l.filter((x) => x.k === 'move').length, copied: l.filter((x) => x.k === 'copy').length, tagged: l.filter((x) => x.k === 'tags').length, errors: e.errors || 0, incomplete: !e.at, undone: l.some((x) => x.k === 'undone'), partial: (l.filter((x) => x.k === 'undone').pop() || {}).partial === true };
  });
  // Se deshace siempre de la más nueva a la más vieja: si no, se podrían mezclar archivos de distintas organizaciones.
  const top = all.find((x) => !x.undone && (x.moved || x.copied || x.tagged)); const firstUndone = all.findIndex((x) => x.partial);
  all.forEach((x, i) => { x.canUndo = x === top || (x.partial && i === firstUndone); });
  return all;
}
async function undo(id) {
  busy('scan', 'analyze', 'online', 'apply'); if (!JID.test(id)) throw new Error('Historial inválido');
  const f = path.join(D(), 'historial', id + '.jsonl'); const h = history().find((x) => x.id === id); if (!h || !h.canUndo) throw new Error('Primero hay que deshacer las organizaciones más nuevas');
  await djClosed();
  return job('undo', 'Deshaciendo', async (prog) => {
    const res = await org.undo(f, { writeTags: (p, patch) => call('writeTags', { path: p, patch }), trash: (p) => shell.trashItem(p), onProgress: (a, b) => prog(a, b) });
    fs.appendFileSync(f, JSON.stringify({ k: 'undone', at: Date.now(), partial: res.errors.length > 0 }) + '\n');
    const by = new Map(Object.values(T()).map((t) => [t.path, t]));
    for (const m of res.moved) { const t = T()[m.id]; if (t) { t.path = m.path; t.name = path.basename(m.path); await refresh(t); touch(t); } }
    for (const p of res.retagged) { const t = by.get(p); if (t) { await refresh(t); touch(t); } }
    for (const t of Object.values(T())) if (t.copyTo && !fs.existsSync(t.copyTo)) delete t.copyTo;
    lib.flush(); const linked = res.moved.length ? followCrates() : null;
    return { linked, restored: res.restored, kept: res.kept.length, errors: res.errors.slice(0, 100) };
  });
}

/* ---------- Repetidas ---------- */
let dupSig = '';
async function findDups() {
  const list = items().map(({ t, r }) => ({ t: { id: t.id, path: t.path, name: t.name, size: t.size, dur: t.dur, bitrate: t.bitrate, lossless: t.lossless, cues: t.cues, tag: t.tag, wave: t.an && t.an.wave ? path.join(waveDir(), t.id + '.bin') : '', an: t.an && { fp: t.an.fp, bpm: t.an.bpm } }, r: { key: r.key, artist: r.artist, title: r.title } }));
  // Si nada cambió desde la última búsqueda se reutiliza el resultado (en bibliotecas grandes tarda).
  const sig = crypto.createHash('sha1'); for (const { t, r } of list) sig.update(`${t.id}|${t.path}|${t.size}|${t.dur}|${t.cues}|${t.wave ? 1 : 0}|${r.key}|${t.an ? t.an.bpm + (t.an.fp || '').slice(0, 24) : ''}\n`); sig.update(String(lib.data.ignored.length));
  const now = sig.digest('hex'); if (now === dupSig) return dupGroups;
  dupGroups = await job('dups', 'Buscando repetidas', (prog) => call('duplicates', { items: list, ignored: lib.data.ignored }, (p) => prog(Math.round(p * 100), 100)));
  dupSig = now;
  for (const g of dupGroups) { const b = lib.data.best[g.id]; if (b && g.ids.includes(b)) g.best = b; }
  return dupGroups;
}
// Antes de borrar se comprueba que el archivo siga siendo el mismo que se revisó.
const toTrash = (list) => job('trash', 'Mandando a la papelera', async (prog) => {
  const errors = []; const gone = []; const used = new Set(evs.data.list.flatMap((e) => e.moments.flatMap((m) => m.tracks)));
  for (const [i, t] of list.entries()) {
    try {
      const st = await fsp.stat(t.path); if (st.size !== t.size || Math.abs(st.mtimeMs - t.mtime) > 2000) throw new Error('cambió');
      await shell.trashItem(t.path); if (used.has(t.id)) { evs.data.paths[t.path.toLowerCase()] = t.id; evs.save(); } delete T()[t.id]; gone.push(t.id); dropWaves(t);
    } catch (e) { errors.push(e.message === 'cambió' ? `${t.name} (cambió: tocá «Volver a leer»)` : t.name); }
    prog(i + 1, list.length, t.name);
  }
  lib.flush(); return { errors, gone };
});
async function trash(ids) {
  busy('scan', 'apply', 'undo');
  const list = ids.map((i) => T()[i]).filter(Boolean); if (!list.length) return { n: 0 };
  // Nunca se permite mandar a la papelera todas las copias de una canción.
  // Se comprueba en el disco, no en la lista: la copia que queda tiene que existir y ser otro archivo.
  const inode = (t) => { try { const s = fs.statSync(t.path, { bigint: true }); return s.isFile() && s.size > 0n ? `${s.dev}:${s.ino}` : ''; } catch { return ''; } };
  const grouped = new Set();
  for (const g of dupGroups) {
    const out = g.ids.filter((i) => ids.includes(i) && T()[i]); if (!out.length) continue; out.forEach((i) => grouped.add(i));
    const dying = new Set(out.map((i) => inode(T()[i])).filter(Boolean));
    if (!g.ids.some((i) => !ids.includes(i) && T()[i] && inode(T()[i]) && !dying.has(inode(T()[i])))) throw new Error(`No se encontró en el disco otra copia de «${g.artist} - ${g.title}». No se borró nada.`);
  }
  if (list.some((t) => !grouped.has(t.id))) throw new Error('Volvé a buscar las repetidas antes de borrar');
  const { response } = TEST ? { response: 1 } : await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancelar', 'Mandar a la papelera'], defaultId: 0, cancelId: 0, title: 'OrdenaMix', message: `¿Mandar ${list.length} ${list.length === 1 ? 'archivo' : 'archivos'} a la papelera?`, detail: 'Los podés recuperar desde la Papelera de reciclaje. En pendrives y algunos discos externos Windows no tiene papelera; en ese caso no se borra nada.', noLink: true });
  if (response !== 1) return { n: 0, cancelled: true };
  const { errors, gone } = await toTrash(list); const n = gone.length;
  const swap = {}; for (const g of dupGroups) { const k = T()[g.best] ? g.best : g.ids.find((i) => T()[i]); if (k) for (const i of g.ids) if (!T()[i]) swap[i] = k; }
  dupGroups = dupGroups.map((g) => ({ ...g, ids: g.ids.filter((i) => T()[i]) })).filter((g) => g.ids.length > 1);
  for (const g of dupGroups) if (!g.ids.includes(g.best)) g.best = g.ids[0];
  // En los eventos, la copia borrada se reemplaza por la que quedó.
  if (Object.keys(swap).length) { for (const e of evs.data.list) for (const m of e.moments) m.tracks = [...new Set(m.tracks.map((i) => swap[i] || i))]; evs.save(300); send('events', evs.data.list.map(evPub)); }
  lib.save(); send('gone', gone);
  return { n, errors, groups: dupGroups };
}

// Limpieza: manda a la papelera canciones dañadas, o viejas que ya no suenan. Siempre las elige la persona y siempre se confirma.
async function trashPicked(ids, kind) {
  busy('scan', 'apply', 'undo'); const year = new Date().getFullYear(); const state = (t) => health(t, res_(t).genre).level;
  const list = [...new Set(ids)].filter(known).map((i) => T()[i]).filter((t) => { if (kind === 'any') return true; if (kind === 'bad') return ['bad', 'warn'].includes(state(t)); const x = res_(t); return kind === 'old' && x.year && x.year <= year - 3 && !x.charts.length; });
  if (!list.length) throw new Error('No hay nada para borrar con esa selección');
  const inEv = list.filter((t) => evs.data.list.some((e) => e.moments.some((m) => m.tracks.includes(t.id)))).length; const cued = list.filter((t) => t.cues).length; const fine = kind === 'any' ? list.filter((t) => state(t) === 'ok').length : 0; const one = list.length === 1 ? resolve(list[0], S()) : null;
  const { response } = TEST ? { response: 1 } : await dialog.showMessageBox(win, { type: 'warning', buttons: ['Cancelar', 'Mandar a la papelera'], defaultId: 0, cancelId: 0, title: 'OrdenaMix', noLink: true, message: one ? `¿Mandar «${one.title || list[0].name}» a la papelera?` : `¿Mandar ${list.length} canciones a la papelera?`,
    detail: [fine && (one ? 'No le encontré ningún problema.' : `A ${fine} de ellas no les encontré ningún problema.`), inEv && `${inEv} ${inEv === 1 ? 'está' : 'están'} en tus eventos.`, cued && `${cued} ${cued === 1 ? 'tiene' : 'tienen'} cues de Serato.`, `Las podés recuperar desde la Papelera de reciclaje. ${dj.APPS[S().djApp].name} las va a mostrar como perdidas hasta que las saques.`].filter(Boolean).join('\n') });
  if (response !== 1) return { n: 0, cancelled: true };
  const { errors, gone } = await toTrash(list);
  dupGroups = dupGroups.map((g) => ({ ...g, ids: g.ids.filter((i) => T()[i]) })).filter((g) => g.ids.length > 1); for (const g of dupGroups) if (!g.ids.includes(g.best)) g.best = g.ids[0]; dupSig = '';
  lib.save(); send('gone', gone); return { n: gone.length, errors };
}

/* ---------- Eventos ---------- */
const known = (id) => own(T(), id);
const evPub = (e) => { const { files, app: a, copies, ...x } = e; return { ...x, sentTo: e.sentAt && a && own(dj.APPS, a) ? dj.APPS[a].name : '' }; };
const evGet = (id) => { const e = evs.data.list.find((x) => x.id === id); if (!e) throw new Error('Ese evento ya no existe'); return e; };
function evSave(raw) {
  const i = evs.data.list.findIndex((x) => raw && x.id === raw.id); const old = i >= 0 ? evs.data.list[i] : {};
  // Las canciones que hoy no están (disco desconectado, carpeta quitada) se conservan en el evento.
  const had = new Set((old.moments || []).flatMap((m) => m.tracks)); const e = EV.cleanEvent(raw, { newId, has: (id) => known(id) || had.has(id) });
  if (i < 0 && evs.data.list.length >= 500) throw new Error('Llegaste al máximo de 500 eventos');
  const n = { ...e, files: old.files || {}, copies: old.copies || {}, app: old.app || '', sentAt: old.sentAt || 0, created: old.created || Date.now(), edited: Date.now() };
  if (i < 0) evs.data.list.push(n); else evs.data.list[i] = n;
  evs.save(300); return evPub(n);
}
function evSuggest(raw, momentId, seed) {
  const e = EV.cleanEvent(raw, { newId, has: known });
  const list = items().map(({ t, r }) => ({ id: t.id, main: r.main, artist: r.artist, core: r.core, key: r.key, genre: r.genre, sub: r.sub, year: r.year, epoch: r.epoch, bpm: r.bpm, energy: r.energy, camelot: r.camelot, pop: r.pop, charts: r.charts, dur: t.dur, version: r.version, folder: (t.man || {}).folder || '' }));
  return EV.suggest({ event: e, momentId: typeof momentId === 'string' ? momentId : null, items: list, seed: int(seed, 1, 1e9) || 1, now: new Date() });
}
const live = (id) => (known(id) && !T()[id].missing && fs.existsSync(T()[id].path) ? T()[id].path : '');
async function evSend(id) {
  busy('scan', 'apply', 'undo'); await djClosed(); const e = evGet(id);
  const lists = EV.toLists(e, live); const total = (lists[0] && lists[0].paths.length) || 0; if (!total) throw new Error('El evento todavía no tiene canciones');
  const by = trackInfo(); const a = S().djApp;
  const r = dj.exportLists(a, lists, { info: (p) => by.get(p), outDir: path.join(TEST || app.getPath('documents'), 'OrdenaMix', 'Eventos'), musicDir: musicDir(), seratoDir: S().seratoDir, version: pkg.version, root: e.name, owned: (e.files && e.files[a]) || [] });
  if (!r.files.length) throw new Error('Serato no admite canciones en carpetas de red. Copialas a un disco de esta PC.');
  e.files = { ...e.files, [a]: r.files }; e.app = a; e.sentAt = Date.now(); evs.flush();
  const all = new Set(e.moments.flatMap((m) => m.tracks)).size; const net = r.skipped ? new Set(lists[0].paths.filter((p) => /^\\\\/.test(p))).size : 0;
  return { n: total - net, lost: all - total + net, name: r.root || e.name, how: r.how, where: dj.APPS[a].kind === 'serato' ? '' : r.where.join(', '), event: evPub(e) };
}
async function evCopy(id) {
  busy('scan', 'apply', 'undo'); const e = evGet(id);
  const r = TEST ? { filePaths: [path.join(TEST, 'pendrive')] } : await dialog.showOpenDialog(win, { title: 'Elegí el pendrive o la carpeta', properties: ['openDirectory', 'createDirectory'] });
  const dest = r.filePaths && r.filePaths[0]; if (!dest) return null;
  const plan_ = EV.copyPlan(e, (i) => { const p = live(i); if (!p) return undefined; const x = res_(T()[i]); return { path: p, artist: x.artist, title: x.title }; }, dest);
  if (!plan_.length) throw new Error('El evento todavía no tiene canciones');
  const need = plan_.reduce((a, x) => a + (T()[x.id].size || 0), 0); try { const s = await fsp.statfs(dest); if (s.bavail * s.bsize < need) throw new Error('No entra: hace falta más espacio en ese disco'); } catch (x) { if (/No entra/.test(x.message)) throw x; }
  return job('copy', 'Copiando el evento', async (prog, stop) => {
    let n = 0; let had = 0; const errors = []; const ok = [];
    // Si el evento ya se había copiado acá, las copias se renombran al orden nuevo; las que sobran van a «_Sacadas».
    const k = lower(dest); const prev = ((e.copies || {})[k] || []).filter((x) => { try { return fs.statSync(x.to).size === x.size; } catch { return false; } });
    const want = new Map(plan_.map((x) => [x.id + '|' + path.dirname(x.to), x])); const again = new Map(plan_.map((x) => [x.id, x])); const staged = [];
    for (const x of prev) { const w = want.get(x.id + '|' + path.dirname(x.to)) || again.get(x.id); if (w && w.to === x.to) { again.delete(x.id); continue; } const tmp = `${x.to}.ordenamix-parte`; try { fs.renameSync(x.to, tmp); staged.push({ tmp, x, w }); } catch { /* en uso: queda donde está */ } }
    for (const { tmp, x, w } of staged) { try { if (w && !fs.existsSync(w.to)) { fs.mkdirSync(path.dirname(w.to), { recursive: true }); fs.renameSync(tmp, w.to); } else { const top = path.join(dest, path.relative(dest, x.to).split(path.sep)[0], '_Sacadas'); fs.mkdirSync(top, { recursive: true }); let to = path.join(top, path.basename(x.to)); for (let q = 2; fs.existsSync(to); q++) to = path.join(top, `${q} - ${path.basename(x.to)}`); fs.renameSync(tmp, to); } } catch (err) { errors.push(`${path.basename(x.to)}: ${err.message}`); } }
    for (let i = 0; i < plan_.length && !stop(); i++) {
      const x = plan_[i];
      try { await fsp.mkdir(path.dirname(x.to), { recursive: true }); const s = fs.existsSync(x.to) && fs.statSync(x.to); if (s && s.size === T()[x.id].size) had++; else { await org.safeCopy(x.from, x.to); n++; } ok.push({ id: x.id, to: x.to, size: fs.statSync(x.to).size }); } catch (err) { errors.push(`${path.basename(x.to)}: ${err.message}`); if (err.code === 'ENOSPC') break; }
      prog(i + 1, plan_.length, path.basename(x.to));
    }
    const now = evs.data.list.find((x) => x.id === id); if (now) { now.copies = { ...now.copies, [k]: ok }; const ks = Object.keys(now.copies); if (ks.length > 10) delete now.copies[ks[0]]; evs.flush(); }
    return { n, had, errors: errors.slice(0, 50), dest };
  });
}

/* ---------- Ajustes ---------- */
const pub = () => ({ ...S(), listFiles: undefined, keys: { lastfm: !!secrets.lastfm, spotifyId: !!secrets.spotifyId, spotifySecret: !!secrets.spotifySecret } });
const str = (v, n) => String(v ?? '').replace(/[\u0000-\u001f]/g, '').trim().slice(0, n);
const int = (v, a, b) => { const n = Math.round(Number(v)); return Number.isFinite(n) && n ? Math.min(b, Math.max(a, n)) : 0; };
function setSettings(p) {
  const s = S();
  if ('newYears' in p) s.newYears = int(p.newYears, 1, 10) || 2;
  if ('classicAge' in p) s.classicAge = int(p.classicAge, 1, 60) || 20;
  s.classicAge = Math.max(s.classicAge, s.newYears); // lo nuevo nunca es clásico
  if ('slowMax' in p) s.slowMax = int(p.slowMax, 60, 130) || 95;
  if ('fastMin' in p) s.fastMin = Math.max(s.slowMax + 1, int(p.fastMin, 80, 200) || 120);
  for (const k of ['precise', 'trustTagBpm', 'trustTagGenre', 'welcomed', 'checkUpdates', 'lite']) if (k in p) s[k] = !!p[k];
  if ('country' in p && /^[a-z]{2}$/.test(p.country)) s.country = p.country;
  if ('theme' in p && ['auto', 'dark', 'light'].includes(p.theme)) { s.theme = p.theme; themeNow(p.theme); auth.store.data.theme = p.theme; auth.store.flush(); }
  if ('djApp' in p && own(dj.APPS, p.djApp)) s.djApp = p.djApp;
  if (Array.isArray(p.custom)) {
    s.custom = p.custom.slice(0, 200).map((c) => ({ id: /^[a-z0-9]{4,32}$/.test(c.id) ? c.id : newId(), name: str(c.name, 80), genres: (Array.isArray(c.genres) ? c.genres : []).slice(0, 30).map((g) => str(g, 60)), yearFrom: int(c.yearFrom, 1900, 2100), yearTo: int(c.yearTo, 1900, 2100), energyFrom: int(c.energyFrom, 1, 6), energyTo: int(c.energyTo, 1, 6), bpmFrom: int(c.bpmFrom, 40, 250), bpmTo: int(c.bpmTo, 40, 250), artist: str(c.artist, 80), version: str(c.version, 20), charts: !!c.charts })).filter((c) => c.name);
  }
  if (Array.isArray(p.tree)) {
    const seen = new Set();
    s.tree = p.tree.slice(0, 600).map((c) => ({ id: /^[a-z0-9]{4,32}$/.test(c.id) ? c.id : newId(), path: (Array.isArray(c.path) ? c.path : []).slice(0, 6).map((x) => safeName(str(x, 90), 90)), genres: (Array.isArray(c.genres) ? c.genres : []).slice(0, 30).map((g) => str(g, 60)), when: ['new', 'mid', 'classic'].includes(c.when) ? c.when : '', yearFrom: int(c.yearFrom, 1900, 2100), yearTo: int(c.yearTo, 1900, 2100) }))
      .filter((c) => { const k = c.path.join('\u0001').toLowerCase(); if (!c.path.length || seen.has(k)) return false; seen.add(k); return true; });
  }
  cfg.save(200); applyCharts();
  send('tracks', Object.values(T()).map(light)); return pub();
}
const secretFile = () => path.join(D(), 'claves.bin');
async function loadSecrets() { try { if (fs.existsSync(secretFile()) && await safeStorage.isAsyncEncryptionAvailable()) secrets = JSON.parse((await safeStorage.decryptStringAsync(fs.readFileSync(secretFile()))).result); } catch { secrets = {}; } }
async function setKeys(k) {
  if (!(await safeStorage.isAsyncEncryptionAvailable())) throw new Error('Windows no permite guardar la clave cifrada en esta PC');
  for (const n of ['lastfm', 'spotifyId', 'spotifySecret']) if (n in k) { const v = str(k[n], 80); if (v && !/^[A-Za-z0-9]{16,64}$/.test(v)) throw new Error('Esa clave no tiene el formato esperado'); secrets[n] = v; }
  fs.writeFileSync(secretFile(), await safeStorage.encryptStringAsync(JSON.stringify(secrets))); online.spToken = null; return pub();
}
function edit(ids, m) {
  const p = {};
  if ('genre' in m) { p.genre = str(m.genre, 60); p.sub = str(m.sub, 60); }
  if ('year' in m) p.year = int(m.year, 1900, new Date().getFullYear() + 1);
  if ('energy' in m) p.energy = int(m.energy, 1, 6);
  if ('bpm' in m) p.bpm = NUM(Number(m.bpm), 0, 300);
  if ('artist' in m) p.artist = str(m.artist, 200);
  if ('title' in m) p.title = str(m.title, 200);
  if ('folder' in m) p.folder = S().custom.some((c) => c.id === m.folder) ? m.folder : '';
  for (const id of ids) { const t = T()[id]; if (t) { t.man = { ...(t.man || {}), ...p }; for (const k of Object.keys(t.man)) if (!t.man[k]) delete t.man[k]; touch(t); } }
}
let found = null;
async function checkUpdate() { found = await updater.check(); return found ? { ...found } : { latest: true }; }
// Actualiza sin preguntar nada, en la misma carpeta, y vuelve a abrir la app.
const UPDATE_ARGS = ['--updated', '/S', '--force-run'];
async function installUpdate() {
  // Medir y buscar datos se pueden retomar después: se cortan solos para no trabar la actualización.
  busy('scan', 'apply', 'undo', 'copy'); for (const k of ['analyze', 'online']) if (jobs[k]) jobs[k].cancelled = true;
  if (!found || !found.canInstall) throw new Error('Esta versión se baja desde la página');
  const f = await job('update', 'Bajando la actualización', (prog, stop) => updater.download((a, b) => prog(Math.round(a / 1e6), Math.round(b / 1e6), 'MB'), stop));
  busy('scan', 'apply', 'undo', 'copy', 'dups'); flushAll(); await updater.verify(f.file);
  if (TEST) return { file: f.file };
  await new Promise((ok, no) => { const c = require('child_process').spawn(f.file, UPDATE_ARGS, { detached: true, stdio: 'ignore' }); c.once('error', () => no(new Error('Windows no dejó abrir el instalador. Bajalo desde la página de la versión.'))); c.once('spawn', () => { c.unref(); ok(); }); });
  // Se cierra sí o sí: con la app abierta, el instalador no puede reemplazar los archivos.
  setTimeout(() => { lab.close(); lens.close(); app.quit(); setTimeout(() => { flushAll(); app.exit(0); }, 2500); }, 900); return { started: true };
}

/* ---------- Usuarios ---------- */
const flushAll = () => { try { cfg && cfg.flush(); lib && lib.flush(); evs && evs.flush(); } catch { /* nada */ } };
// La barra de Windows va dentro de la app. Los botones siguen siendo los del sistema: conservan las guías de ventanas y la accesibilidad.
const barLook = () => ({ color: '#00000000', symbolColor: nativeTheme.shouldUseDarkColors ? '#f6f7f9' : '#0d1430', height: 51 });
const themeNow = (t) => { nativeTheme.themeSource = t === 'auto' ? 'system' : t === 'light' ? 'light' : 'dark'; };
nativeTheme.on('updated', () => { try { if (win && !win.isDestroyed()) win.setTitleBarOverlay(barLook()); } catch { /* sistema sin botones integrados */ } });
const sessFile = () => path.join(BASE(), 'sesion.bin'); let token = '';
async function openProfile(a) {
  me = a; await fsp.mkdir(D(), { recursive: true });
  cfg = new Store(path.join(D(), 'ajustes.json'), { ...DEFAULTS, folders: [], dest: '', djApp: 'serato', theme: 'dark', seratoDir: '', custom: [], tree: [], treeRoot: '', organize: null, welcomed: false, checkUpdates: true });
  clues = null; lib = new Library(path.join(D(), 'biblioteca.json'), { tracks: {}, charts: {}, ignored: [], best: {}, keep: {} });
  evs = new Store(path.join(D(), 'eventos.json'), { list: [], paths: {} });
  secrets = {}; await loadSecrets(); online.spToken = null; plan = null; dupGroups = []; dupSig = ''; auth.store.data.last = a.id; auth.store.data.theme = S().theme; auth.store.flush(); themeNow(S().theme);
  return { user: { id: a.id, name: a.name } };
}
async function keepSession(a) { try { if (!(await safeStorage.isAsyncEncryptionAvailable())) return; token = auth.remember(a); await fsp.writeFile(sessFile(), await safeStorage.encryptStringAsync(token)); } catch { token = ''; } }
async function dropSession() { if (token) auth.forget(token); token = ''; await fsp.rm(sessFile(), { force: true }); }
async function resumeSession() { try { const t = (await safeStorage.decryptStringAsync(await fsp.readFile(sessFile()))).result; const a = auth.resume(t); if (a) { token = t; await openProfile(a); } } catch { /* sin sesión guardada */ } }
const authApi = {
  session: () => ({ user: me ? { id: me.id, name: me.name } : null, accounts: auth.names(), last: auth.store.data.last || '', theme: auth.store.data.theme || 'dark', damaged: damaged || !!auth.store.data.lost, folder: damaged || auth.store.data.lost ? BASE() : '', had: !auth.list.length && fs.existsSync(path.join(BASE(), 'biblioteca.json')) }),
  signUp: async (n, p, keep) => { if (me) throw new Error('Cerrá la sesión primero'); const { account, code } = await auth.create(n, p, { adopt: !damaged && !auth.store.data.lost }); damaged = false; auth.store.data.lost = false; auth.store.flush(); if (keep) await keepSession(account); await openProfile(account); return { code }; },
  signIn: async (id, p, keep) => { if (me) throw new Error('Cerrá la sesión primero'); const a = await auth.login(String(id), p); await dropSession(); if (keep) await keepSession(a); await openProfile(a); return true; },
  recover: async (id, c, p) => { if (me) throw new Error('Cerrá la sesión primero'); const { account, code } = await auth.recover(String(id), c, p); await dropSession(); await openProfile(account); return { code }; },
};
async function signOut() {
  busy('scan', 'analyze', 'online', 'apply', 'undo', 'copy', 'dups'); await dropSession(); clearTimeout(dirtyTimer); dirtyTimer = null; dirty = new Set(); flushAll(); me = null; cfg = lib = evs = null; secrets = {}; plan = null; dupGroups = []; dupSig = ''; covers.clear(); coverBytes = 0; zooms.clear(); return true;
}
const EXT_OK = /^https:\/\/(?:www\.deezer\.com|music\.apple\.com|github\.com|www\.last\.fm|developer\.spotify\.com|open\.spotify\.com|www\.youtube\.com)\//;

/* ---------- Puerta entre la ventana y el sistema ---------- */
const isIds = (x) => x === null || x === undefined || (Array.isArray(x) && x.length <= 200000 && x.every((i) => typeof i === 'string' && /^[0-9a-f]{16}$/.test(i)));
const api = {
  state: () => ({ events: evs.data.list.map(evPub), templates: EV.TEMPLATES, settings: pub(), tracks: Object.values(T()).map(light), version: pkg.version, user: { id: me.id, name: me.name }, genres: GENRES, levels: Object.entries(org.LEVELS).map(([id, l]) => ({ id, name: l.name })), apps: Object.entries(dj.APPS).map(([id, a]) => ({ id, name: a.name, how: a.how, kind: a.kind })), year: new Date().getFullYear(), repo: pkg.repoSlug || '' }),
  addFolder: async () => { busy('scan'); const r = TEST ? { filePaths: [path.join(TEST, 'musica')] } : await dialog.showOpenDialog(win, { title: 'Elegí la carpeta con tu música', properties: ['openDirectory', 'multiSelections'] }); for (const f of r.filePaths || []) if (!S().folders.some((x) => lower(x) === lower(f))) S().folders.push(f); cfg.save(200); return pub(); },
  removeFolder: (f) => { busy('scan', 'apply', 'undo'); S().folders = S().folders.filter((x) => x !== f); const gone = []; const used = new Set(evs.data.list.flatMap((e) => e.moments.flatMap((m) => m.tracks))); for (const t of Object.values(T())) if (!S().folders.some((x) => inside(t.path, x))) { gone.push(t.id); if (used.has(t.id)) { evs.data.paths[t.path.toLowerCase()] = t.id; evs.save(); } delete T()[t.id]; dropWaves(t); } cfg.save(200); lib.save(); send('gone', gone); return pub(); },
  pickDest: async () => { const r = TEST ? { filePaths: [path.join(TEST, 'ordenada')] } : await dialog.showOpenDialog(win, { title: 'Elegí dónde crear las carpetas ordenadas', properties: ['openDirectory', 'createDirectory'] }); if (r.filePaths && r.filePaths[0]) { S().dest = r.filePaths[0]; cfg.save(200); } return pub(); },
  look: () => pub(),
  moveTo: (ids, to) => moveTo(ids || [], String(to)),
  cratesLook: () => { busy('apply', 'undo'); return crates(true); },
  cratesFix: async () => { busy('apply', 'undo', 'scan'); await djClosed(); return crates(false); },
  cratesBack: async () => { busy('apply', 'undo', 'scan'); await djClosed(); const l = baks(); if (!l.length) throw new Error('No hay ningún respaldo'); const d = path.join(bakDir(), l[l.length - 1]); const n = restore(d); fs.renameSync(path.join(d, 'indice.json'), path.join(d, 'usado.json')); return n; },
  readTree: async () => {
    const r = TEST ? { filePaths: [path.join(TEST, 'mias')] } : await dialog.showOpenDialog(win, { title: 'Elegí la carpeta que tiene adentro tus carpetas de música', properties: ['openDirectory'] }); const f = r.filePaths && r.filePaths[0]; if (!f) return pub();
    const t = mine.readTree(f, newId); if (!t.length) throw new Error('Esa carpeta no tiene otras carpetas adentro'); S().tree = t; S().treeRoot = f; if (!S().dest) S().dest = f; cfg.save(200); return pub();
  },
  useTreeRoot: () => { if (S().treeRoot) { S().dest = S().treeRoot; cfg.save(200); } return pub(); },
  pickSerato: async () => { const r = await dialog.showOpenDialog(win, { title: 'Elegí tu carpeta _Serato_', properties: ['openDirectory'] }); const f = r.filePaths && r.filePaths[0]; if (f) { if (!/^_serato_$/i.test(path.basename(f))) throw new Error('La carpeta tiene que llamarse _Serato_'); S().seratoDir = f; cfg.save(200); } return pub(); },
  scan: () => { busy('apply', 'undo'); return scan(); },
  analyze: (ids, force) => { busy('apply', 'undo'); return analyze(ids, !!force); },
  online: (ids, force) => { busy('apply', 'undo'); return lookup(ids, !!force); },
  cancel: (n) => { if (own(jobs, n)) jobs[n].cancelled = true; },
  dups: () => { busy('apply', 'undo', 'scan'); return findDups(); },
  bestDup: (gid, id) => { const g = dupGroups.find((x) => x.id === gid); if (g && g.ids.includes(id)) { g.best = id; lib.data.best[gid] = id; lib.save(); } },
  notDup: (ids) => { for (const a of ids) for (const b of ids) if (a < b) lib.data.ignored.push(`${a}~${b}`); lib.data.ignored = [...new Set(lib.data.ignored)]; dupGroups = dupGroups.filter((g) => !(g.ids.length === ids.length && g.ids.every((i) => ids.includes(i)))); lib.save(); return dupGroups; },
  trash: (ids) => trash(ids || []),
  peek: (o) => makePlan(o || {}, null, true), plan: (o, ids) => makePlan(o || {}, ids || null), apply: (id) => apply(id), history, undo: (id) => undo(String(id)),
  edit: (ids, m) => edit(ids || [], m || {}),
  chart: (k, a) => chart(charts.KINDS.includes(k) ? k : 'todos', String(a)),
  chartList: async (name) => { await djClosed(); const c = own(lib.data.charts, name) && lib.data.charts[name]; if (!c) throw new Error('Actualizá el ranking primero'); const l = items().filter(({ t }) => (t.charts || []).some((x) => x.name === name)).sort((a, b) => a.t.charts.find((x) => x.name === name).pos - b.t.charts.find((x) => x.name === name).pos); if (!l.length) throw new Error('No tenés ninguna de esas canciones'); return exportOnlyChart(name, l.map((x) => x.t.path)); },
  saveMissing: async (name, rows) => { const f = TEST ? { filePath: path.join(TEST, 'faltan.txt') } : await dialog.showSaveDialog(win, { defaultPath: 'Canciones que me faltan.txt', filters: [{ name: 'Texto', extensions: ['txt'] }] }); if (!f.filePath) return false; await fsp.writeFile(f.filePath, '\ufeff' + (Array.isArray(rows) ? rows : []).slice(0, 500).map((r) => str(r, 300)).join('\r\n'), 'utf8'); return true; },
  settings: (p) => { busy('apply', 'undo'); return setSettings(p || {}); }, keys: (k) => setKeys(k || {}),
  show: (id) => { const t = own(T(), id) && T()[id]; if (t) shell.showItemInFolder(t.path); },
  openDest: () => { if (S().dest && fs.existsSync(S().dest)) return shell.openPath(S().dest); return ''; },
  link: (u) => { if (typeof u === 'string' && EXT_OK.test(u)) return shell.openExternal(u); return null; },
  playing: (on) => { quiet = !!on; },
  update: () => checkUpdate(), updateInstall: () => installUpdate(),
  newCode: (p) => auth.newRecovery(me.id, p),
  signOut: () => signOut(), changePass: async (o, n) => { await auth.change(me.id, o, n); if (token) { await dropSession(); await keepSession(me); } return true; },
  trashPicked: (ids, k) => trashPicked(ids, k), keepSong: (ids, on) => { lib.data.keep = lib.data.keep || {}; for (const i of ids) if (known(i)) { if (on) lib.data.keep[i] = 1; else delete lib.data.keep[i]; touch(T()[i]); } },
  evSave: (e) => evSave(e), evSuggest: (e, m, s) => evSuggest(e, m, s), evSend: (id) => evSend(id), evCopy: (id) => evCopy(id),
  evDelete: (id) => { evGet(id); evs.data.list = evs.data.list.filter((x) => x.id !== id); evs.save(300); },
};
function exportOnlyChart(name, paths) {
  // Se agrega sin borrar lo demás: una lista aparte con el nombre del ranking.
  const a = dj.APPS[S().djApp];
  if (a.kind === 'serato') {
    const { crateBytes, seratoPath, seratoDirs } = dj; const dirOf = seratoDirs(TEST ? path.join(TEST, 'Music') : app.getPath('music'), S().seratoDir); const by = new Map();
    for (const p of paths) { const d = /^[a-z]:/i.test(p) ? p[0].toUpperCase() : ''; (by.get(d) || by.set(d, []).get(d)).push(seratoPath(p)); }
    for (const [d, ps] of by) { const dir = path.join(dirOf(d), 'Subcrates'); fs.mkdirSync(dir, { recursive: true }); fs.writeFileSync(path.join(dir, `Ranking ${name}.crate`), crateBytes(ps)); }
    return { app: a.name, how: a.how, n: paths.length };
  }
  const outDir = path.join(TEST || app.getPath('documents'), 'OrdenaMix', 'Rankings');
  const info = new Map(items().map(({ t, r }) => [t.path, { ...r, dur: t.dur }]));
  dj.writeM3u([{ folders: [`Ranking ${name}`], paths }], (p) => info.get(p), outDir, {});
  return { app: a.name, how: `La lista quedó en ${outDir}. Importala desde ${a.name}.`, n: paths.length };
}
ipcMain.handle('api', async (e, name, ...args) => {
  // Solo la ventana principal, con la página propia, puede pedir cosas.
  if (!win || e.sender !== win.webContents || !e.senderFrame || !e.senderFrame.url.startsWith('app://ui/')) return { error: 'No permitido' };
  if (Object.hasOwn(authApi, name)) { try { return { ok: await authApi[name](...args) }; } catch (err) { return { error: String((err && err.message) || err) }; } }
  if (!me) return { error: 'Iniciá sesión para seguir' };
  if (!Object.hasOwn(api, name)) return { error: 'Función desconocida' };
  if (['analyze', 'online', 'trash', 'edit', 'moveTo', 'notDup', 'trashPicked', 'keepSong'].includes(name) && !isIds(args[0])) return { error: 'Datos inválidos' };
  if (name === 'plan' && !isIds(args[1])) return { error: 'Datos inválidos' };
  try { return { ok: await api[name](...args) }; } catch (err) { return { error: String((err && err.message) || err) }; }
});

/* ---------- Ventana ---------- */
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.svg': 'image/svg+xml', '.png': 'image/png' };
const AUDIO = { '.mp3': 'audio/mpeg', '.m4a': 'audio/mp4', '.mp4': 'audio/mp4', '.aac': 'audio/aac', '.flac': 'audio/flac', '.wav': 'audio/wav', '.ogg': 'audio/ogg', '.opus': 'audio/ogg' };
// Tapas: se leen del archivo a medida que se ven; quedan unas pocas en memoria.
const covers = new Map(); let coverBytes = 0;
async function cover(t) {
  const k = `${t.id}:${t.mtime}`; if (covers.has(k)) return covers.get(k);
  const c = await call('cover', t.path, null, 'covers').catch(() => null);
  covers.set(k, c); coverBytes += c ? c.data.length : 0;
  while (coverBytes > 6e7 || covers.size > 3000) { const [k0, v0] = covers.entries().next().value; covers.delete(k0); coverBytes -= v0 ? v0.data.length : 0; }
  return c;
}
function serve(ses) {
  ses.protocol.handle('app', async (req) => {
    const u = new URL(req.url); const base = { ui: path.join(__dirname, 'ui'), analysis: path.join(__dirname, 'analysis') }[u.hostname];
    if (!base) return new Response('', { status: 404 });
    const f = path.normalize(path.join(base, decodeURIComponent(u.pathname)));
    if (!f.startsWith(base + path.sep) || !MIME[path.extname(f)]) return new Response('', { status: 404 });
    try { return new Response(await fsp.readFile(f), { headers: { 'Content-Type': MIME[path.extname(f)], 'X-Content-Type-Options': 'nosniff' } }); } catch { return new Response('', { status: 404 }); }
  });
  ses.protocol.handle('media', async (req) => {
    const mu = new URL(req.url);
    if (mu.hostname === 'cover') {
      const id = mu.pathname.slice(1); const c = own(T(), id) ? await cover(T()[id]) : null;
      return c ? new Response(c.data, { headers: { 'Content-Type': c.mime, 'X-Content-Type-Options': 'nosniff', 'Cache-Control': 'max-age=3600', 'Access-Control-Allow-Origin': 'app://ui' } }) : new Response('', { status: 404 });
    }
    if (mu.hostname === 'wave' || mu.hostname === 'zoom') {
      const id = mu.pathname.slice(1); if (!own(T(), id)) return new Response('', { status: 404 }); const t = T()[id]; let b = null;
      try { b = mu.hostname === 'zoom' ? await zoom(t) : t.an && t.an.wave ? await fsp.readFile(path.join(waveDir(), id + '.bin')) : null; } catch (x) { b = null; if (x.code === 'ENOENT' && t.an) { t.an.wave = 0; touch(t); } }
      return new Response(b || '', { status: b ? 200 : 404, headers: { 'Content-Type': 'application/octet-stream', 'Access-Control-Allow-Origin': 'app://ui' } });
    }
    if (mu.hostname !== 'track') return new Response('', { status: 404 });
    // Solo canciones de la biblioteca, por identificador: la ventana nunca ve ni pide rutas.
    const id = new URL(req.url).pathname.slice(1); const t = own(T(), id) && T()[id]; if (!t) return new Response('', { status: 404 });
    let st; try { st = await fsp.stat(t.path); } catch { return new Response('', { status: 404 }); }
    const h = { 'Content-Type': AUDIO[t.ext] || 'application/octet-stream', 'Accept-Ranges': 'bytes', 'Access-Control-Allow-Origin': '*' };
    const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.get('range') || '');
    let a = 0; let b = st.size - 1; let status = 200;
    if (m && (m[1] || m[2])) { if (m[1]) { a = +m[1]; if (m[2]) b = Math.min(b, +m[2]); } else a = Math.max(0, st.size - +m[2]); if (a > b) return new Response('', { status: 416, headers: { 'Content-Range': `bytes */${st.size}` } }); status = 206; h['Content-Range'] = `bytes ${a}-${b}/${st.size}`; }
    h['Content-Length'] = String(b - a + 1);
    return new Response(Readable.toWeb(fs.createReadStream(t.path, { start: a, end: b })), { status, headers: h });
  });
}
app.on('web-contents-created', (_e, c) => {
  c.setWindowOpenHandler(() => ({ action: 'deny' }));
  c.on('will-navigate', (ev) => ev.preventDefault());
  c.on('will-attach-webview', (ev) => ev.preventDefault());
});
app.whenReady().then(async () => {
  session.defaultSession.setPermissionRequestHandler((_w, _p, cb) => cb(false));
  session.defaultSession.setPermissionCheckHandler(() => false);
  // La ventana no tiene salida a internet: las consultas las hace solo el proceso principal, a una lista fija de sitios.
  session.defaultSession.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !/^(?:app|media|devtools|blob|data):/.test(d.url) }));
  for (const ss of [session.defaultSession, session.fromPartition('servicios')]) { ss.setSpellCheckerLanguages([]); ss.setSpellCheckerEnabled(false); }
  serve(session.defaultSession);
  const af = path.join(BASE(), 'cuentas.json'); const readable = (f) => { try { return Array.isArray(JSON.parse(fs.readFileSync(f, 'utf8')).accounts); } catch { return false; } };
  const users = path.join(BASE(), 'usuarios');
  damaged = ![af, af + '.bak'].some(readable) && ([af, af + '.bak'].some((f) => fs.existsSync(f)) || (fs.existsSync(users) && fs.readdirSync(users).length > 0));
  if (damaged) for (const f of [af, af + '.bak']) try { fs.copyFileSync(f, `${f}.danado-${Date.now()}`); } catch { /* no estaba */ }
  auth = new Auth(new Store(af, { accounts: [], last: '', theme: 'dark', lost: damaged }));
  startEngine(); startEngine('covers');
  const netSession = session.fromPartition('servicios');
  online = new Online({ fetch: (u, o) => netSession.fetch(u, o), userAgent: `OrdenaMix/${pkg.version} (${pkg.repoSlug ? 'https://github.com/' + pkg.repoSlug : 'app de escritorio para DJs'})`, keys: () => secrets, country: () => (cfg ? S().country : 'ar') });
  if (TEST && global.__mockFetch) online.fetch = global.__mockFetch;
  updater = new Updater({ fetch: TEST && global.__mockFetch ? global.__mockFetch : electronFetch(net, netSession), slug: pkg.repoSlug, current: pkg.version, dir: path.join(app.getPath('temp'), 'ordenamix-actualizacion'), portable: !!process.env.PORTABLE_EXECUTABLE_FILE, platform: TEST ? 'win32' : process.platform });
  Promise.resolve().then(() => updater.clean()).catch(() => {});
  themeNow(auth.store.data.theme); await resumeSession();
  Menu.setApplicationMenu(null);
  win = new BrowserWindow({ width: 1320, height: 860, minWidth: 980, minHeight: 640, show: false, backgroundColor: nativeTheme.shouldUseDarkColors ? '#0a0b0e' : '#e6eaf2', title: 'OrdenaMix', icon: path.join(__dirname, 'ui', 'icon.png'), titleBarStyle: 'hidden', titleBarOverlay: barLook(), webPreferences: { preload: path.join(__dirname, 'preload.js'), sandbox: true, contextIsolation: true, nodeIntegration: false, webviewTag: false, devTools: !app.isPackaged, spellcheck: false } });
  win.once('ready-to-show', () => win.show());
  win.on('close', (e) => {
    if (jobs.apply || jobs.undo || jobs.copy || jobs.trash) { e.preventDefault(); dialog.showMessageBox(win, { type: 'info', message: 'Todavía estoy moviendo o copiando archivos', detail: 'Esperá a que termine o tocá Cancelar en la barra de progreso.', buttons: ['Entendido'], noLink: true }); }
  });
  win.on('closed', () => { win = null; app.quit(); });
  win.loadURL('app://ui/index.html');
});
app.on('second-instance', () => { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
app.on('will-quit', () => { flushAll(); });
app.on('window-all-closed', () => app.quit());
