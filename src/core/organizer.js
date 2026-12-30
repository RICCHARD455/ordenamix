'use strict';
// Arma el plan de carpetas (sin tocar nada), lo ejecuta y lo deshace.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const { safeName } = require('./names');
const { energyFolder } = require('./classify');
const { buildTagPatch, NO_WRITE } = require('./tags');
const { hashFile } = require('./duplicates');
const mine = require('./myfolders');

const DUP_FOLDER = '_Repetidas';
const LEVELS = {
  genre: { name: 'Género', of: (r) => r.genre || 'Sin género' },
  sub: { name: 'Subgénero', of: (r) => r.sub || null },
  year: { name: 'Año', of: (r) => (r.year ? String(r.year) : 'Sin año') },
  decade: { name: 'Década', of: (r) => (r.year ? `Años ${Math.floor(r.year / 10) * 10}` : 'Sin año') },
  epoch: { name: 'Época (nueva, intermedia, clásico)', of: (r) => r.epoch.name },
  energy: { name: 'Intensidad', of: (r) => energyFolder(r.energy) },
  speed: { name: 'Velocidad (lenta, media, rápida)', of: (r) => r.speed.name },
  artist: { name: 'Artista', of: (r) => r.main || 'Artista desconocido' },
  version: { name: 'Versión (original, remix, extended)', of: (r) => r.version },
};

// Con quién se junta un género cuando hay pocas canciones, del más parecido al menos. Los que no figuran quedan en su carpeta.
const RELATED = {
  Blues: ['Rock', 'R&B y Soul'], Metal: ['Rock'], Rock: ['Metal'], 'Country y Folk': ['Rock'], Reggae: ['Rock'], Jazz: ['Blues', 'R&B y Soul'], 'R&B y Soul': ['Disco y Funk', 'Hip-Hop', 'Pop'], 'Disco y Funk': ['R&B y Soul', 'Electrónica'],
  'Hip-Hop': ['Trap y Urbano'], 'Trap y Urbano': ['Reggaetón', 'Hip-Hop'], Dembow: ['Reggaetón', 'Trap y Urbano'], 'Reggaetón': ['Trap y Urbano'], Salsa: ['Merengue', 'Bachata', 'Latino'], Bachata: ['Salsa', 'Merengue', 'Latino'], Merengue: ['Salsa', 'Bachata', 'Latino'],
  Latino: ['Pop', 'Reggaetón'], 'Regional mexicano': ['Latino'], 'Flamenco y Rumba': ['Latino'], 'Música brasileña': ['Latino'], Tango: ['Folklore'], Vals: ['Clásica'], 'Baladas y Románticas': ['Pop', 'Latino'], Pop: ['Latino', 'Rock'], Africana: ['Música del mundo'], 'Asiática': ['Música del mundo'],
};

/** Género y subgénero de CARPETA de cada canción. Lo que dice la canción no cambia. */
function generalize(items, o) {
  const join = o.join || {}; const few = o.few || 0; const size = new Map(); const add = (m, k, n = 1) => m.set(k, (m.get(k) || 0) + n);
  const hand = (g) => (Object.hasOwn(join, g) ? join[g] : g);
  for (const { r } of items) if (r.genre) add(size, hand(r.genre));
  // Solo va con uno que tenga música suficiente para quedar con carpeta propia: así no se encadenan uniones raras.
  const to = new Map(); const joined = [];
  for (const [g, n] of size) { if (n >= few) continue; const x = (RELATED[g] || []).find((q) => (size.get(q) || 0) >= few); if (x) { to.set(g, x); joined.push({ from: g, to: x, n }); } }
  const end = (g) => to.get(g) || g;
  const out = new Map(); const subs = new Map(); const key = (x) => `${x.genre}\u0001${x.sub}`;
  for (const { t, r } of items) { const g = r.genre && hand(r.genre); const e = g && end(g); const x = { genre: e, sub: e === r.genre ? r.sub : e === g ? r.genre : '' }; out.set(t.id, x); if (x.sub) add(subs, key(x)); }
  let loose = 0; for (const x of out.values()) if (x.sub && subs.get(key(x)) < few) { x.sub = ''; loose++; }
  return { of: out, joined: joined.sort((a, b) => b.n - a.n), loose };
}

const EMPTY = new Set(['Sin año', 'Sin BPM', 'Sin analizar', 'Sin género', 'Artista desconocido']);
/**
 * Profundidad a medida: una carpeta se divide solo si tiene muchas canciones, y no se crean carpetas con dos o tres temas sueltos.
 * list: [{ id, r }] ya con su género de carpeta. Devuelve Map(id -> carpetas).
 */
function deepFolders(list, levels, { max = 40, min = 5 } = {}) {
  const out = new Map();
  const split = (l, i, at) => {
    if (i >= levels.length || (i && l.length <= max)) { for (const x of l) out.set(x.id, at); return; }
    const by = new Map(); const rest = []; const put = (k, x) => (by.get(k) || by.set(k, []).get(k)).push(x);
    for (const x of l) { const v = LEVELS[levels[i]].of(x.r); if (!v || (i && EMPTY.has(v))) rest.push(x); else put(v, x); }
    if (i) {
      for (const [k, b] of [...by]) if (b.length < min) { by.delete(k); rest.push(...b); }
      if (levels[i] === 'year') { // los años con pocas canciones se juntan por década
        const dec = new Map(); for (const x of rest) if (x.r.year) { const k = LEVELS.decade.of(x.r); (dec.get(k) || dec.set(k, []).get(k)).push(x); }
        for (const [k, b] of dec) if (b.length >= min) { by.set(k, b); const s = new Set(b); for (let j = rest.length - 1; j >= 0; j--) if (s.has(rest[j])) rest.splice(j, 1); }
      }
      if (by.size === 1 && !rest.length) { split(l, i + 1, at); return; } // una sola carpeta adentro no ordena nada
    }
    for (const [k, b] of by) split(b, i + 1, [...at, k]);
    if (rest.length) split(rest, i + 1, at);
  };
  split(list, 0, []); return out;
}

function matchesRule(r, c) {
  const inR = (v, a, b) => (!a && !b) || (v && (!a || v >= a) && (!b || v <= b));
  if (c.genres && c.genres.length && !c.genres.includes(r.genre) && !c.genres.includes(r.sub)) return false;
  if (!inR(r.year, c.yearFrom, c.yearTo) || !inR(r.energy, c.energyFrom, c.energyTo) || !inR(r.bpm, c.bpmFrom, c.bpmTo)) return false;
  if (c.artist && !r.artist.toLowerCase().includes(String(c.artist).toLowerCase())) return false;
  if (c.version && r.version !== c.version) return false;
  if (c.charts && !(r.charts && r.charts.length)) return false;
  // Una carpeta sin ninguna condición es manual: solo recibe lo que se le asigne a mano.
  return !!((c.genres && c.genres.length) || c.yearFrom || c.yearTo || c.energyFrom || c.energyTo || c.bpmFrom || c.bpmTo || c.artist || c.version || c.charts);
}

function foldersFor(t, r, o, gen) {
  const custom = o.custom || [];
  const manual = t.man && t.man.folder && custom.find((c) => c.id === t.man.folder);
  const c = manual || custom.find((x) => matchesRule(r, x));
  if (c) return [c.name];
  if (o.scheme === 'mine') return mine.place(gen && gen.genre !== r.genre ? { ...r, ...gen } : r, o.tree, o);
  const out = [];
  let levels = o.levels;
  if (r.epoch.id === 'new' && o.newApart) { out.push(r.epoch.name); levels = levels.filter((l) => l !== 'epoch'); }
  if (r.epoch.id === 'classic' && o.classicApart) { out.push(r.epoch.name); levels = levels.filter((l) => l !== 'epoch'); }
  for (const l of levels) { const v = LEVELS[l] && LEVELS[l].of(gen ? { ...r, ...gen } : r); if (v) out.push(v); }
  return out;
}

/** items: [{t, r}], groups: salida de findDuplicates */
function buildPlan(items, o, groups = []) {
  const byId = new Map(items.map((x) => [x.t.id, x]));
  const own = o.scheme === 'mine'; if (own) o = { ...o, few: 0 };
  // Lo que la persona ya puso en una de sus carpetas no se le cambia de lugar.
  const stay = new Map(); if (own) for (const { t } of items) { const a = mine.already(t.path, o.dest, o.tree) || mine.already(t.path, o.treeRoot, o.tree); if (a && (a.manual || (o.keep !== false && a.filed))) stay.set(t.id, a); }
  const byHand = (id) => stay.has(id) && stay.get(id).manual;
  const dup = new Map();
  if (o.dupMode !== 'off') {
    for (const g of groups) {
      if (!g.sure) continue;
      const ids = g.ids.filter((id) => byId.has(id));
      if (ids.length < 2) continue;
      const best = ids.includes(g.best) ? g.best : ids[0];
      const folder = safeName(`${g.artist} - ${g.title}`, 90);
      for (const id of ids) if ((o.dupMode === 'all' || id !== best) && !byHand(id)) dup.set(id, folder);
    }
  }
  const gen = generalize(items.filter((x) => !dup.has(x.t.id)), o);
  let deep = new Map();
  if (o.smart && !own) {
    const groups_ = new Map(); // cada carpeta aparte (nueva, clásicos) se divide por su lado
    for (const { t, r } of items) {
      if (dup.has(t.id)) continue; const f = foldersFor(t, r, { ...o, levels: [] }); const c = (o.custom || []).length && !f.length ? '' : f[0] || '';
      if (c && c !== r.epoch.name) continue; (groups_.get(c) || groups_.set(c, []).get(c)).push({ id: t.id, r: { ...r, ...gen.of.get(t.id) } });
    }
    for (const [c, l] of groups_) { const m = deepFolders(l, o.levels.filter((x) => LEVELS[x] && !(c && x === 'epoch')), o); for (const [id, f] of m) deep.set(id, c ? [c, ...f] : f); }
  }
  const used = new Set();
  const ops = [];
  let bytes = 0;
  for (const { t, r } of items) {
    const isDup = dup.has(t.id);
    const folders = (isDup ? [DUP_FOLDER, dup.get(t.id)]  : stay.has(t.id) && !(t.man && t.man.folder) ? stay.get(t.id).at : deep.get(t.id) || foldersFor(t, r, o, gen.of.get(t.id))).map((f) => safeName(f, 90));
    const ext = path.extname(t.path);
    const base = o.rename && r.title && !isDup ? safeName((r.artist ? `${r.artist} - ` : '') + r.title, 120) : safeName(path.basename(t.path, ext), 150);
    const dir = o.mode === 'lists' ? '' : path.join(o.dest, ...folders);
    let to = t.path; let already = false;
    if (o.mode !== 'lists') {
      const srcKey = path.resolve(t.path).toLowerCase();
      for (let i = 1; ; i++) {
        to = path.join(dir, `${base}${i > 1 ? ` (${i})` : ''}${ext}`);
        const k = to.toLowerCase();
        if (o.mode === 'copy' && t.copyTo && t.copyTo.toLowerCase() === k && !used.has(k) && o.exists && o.exists(to)) { already = true; break; }
        if (!used.has(k) && (k === srcKey || !o.exists || !o.exists(to, t))) break;
        if (i > 9999) throw new Error('Demasiados archivos con el mismo nombre');
      }
      used.add(to.toLowerCase());
    }
    const same = already || path.resolve(to).toLowerCase() === path.resolve(t.path).toLowerCase();
    // Con "copiar", los originales no se tocan nunca: las etiquetas van solo a la copia.
    const patch = o.write && !NO_WRITE.has(ext.toLowerCase()) && !isDup && !already && !(same && o.mode === 'copy') ? buildTagPatch(t.tag, r, o.write) : {};
    ops.push({ id: t.id, from: t.path, to, folders, dup: isDup, same, already, patch, size: t.size });
    if (!same) bytes += t.size || 0;
  }
  return { ops, bytes, dups: dup.size, kept: stay.size, joined: !own && o.levels.includes('genre') ? gen.joined : [], loose: !own && o.levels.includes('sub') ? gen.loose : 0 };
}

/** Mover canciones puntuales a una carpeta, sin tocar sus datos. */
function movePlan(tracks, dir, exists) {
  const used = new Set();
  return { ops: tracks.map((t) => {
    const ext = path.extname(t.path); const base = path.basename(t.path, ext); const from = path.resolve(t.path).toLowerCase(); let to;
    for (let i = 1; ; i++) { to = path.join(dir, `${base}${i > 1 ? ` (${i})` : ''}${ext}`); const k = path.resolve(to).toLowerCase(); if (!used.has(k) && (k === from || !exists(to))) break; }
    used.add(path.resolve(to).toLowerCase()); return { id: t.id, from: t.path, to, folders: [], same: path.resolve(to).toLowerCase() === from, patch: {} };
  }) };
}

function summarize(plan) {
  const root = { name: '', n: 0, kids: {} };
  for (const op of plan.ops) {
    let node = root; node.n++;
    for (const f of op.folders) { node = node.kids[f] || (node.kids[f] = { name: f, n: 0, kids: {} }); node.n++; }
  }
  return root;
}

async function safeCopy(from, to) {
  const tmp = `${to}.ordenamix-parte`;
  await fsp.copyFile(from, tmp);
  const [a, b] = await Promise.all([fsp.stat(from), fsp.stat(tmp)]);
  if (a.size !== b.size) { await fsp.unlink(tmp); throw new Error('La copia quedó incompleta'); }
  const fh = await fsp.open(tmp, 'r+'); await fh.sync(); await fh.close();
  if (fs.existsSync(to)) { await fsp.unlink(tmp); throw new Error('Ya existe un archivo con ese nombre'); }
  await fsp.rename(tmp, to);
  try { await fsp.utimes(to, a.atime, a.mtime); } catch { /* nada */ }
}

async function safeMove(from, to, hash = hashFile) {
  if (fs.existsSync(to)) throw new Error('Ya existe un archivo con ese nombre');
  try { await fsp.rename(from, to); } catch (e) {
    if (e.code !== 'EXDEV') throw e;
    // Otro disco: copiar, comprobar byte a byte y recién ahí borrar el original.
    await safeCopy(from, to);
    const [h1, h2] = await Promise.all([hash(from), hash(to)]);
    if (h1 !== h2) { await fsp.unlink(to); throw new Error('La copia no coincide con el original'); }
    await fsp.unlink(from);
  }
}

async function makeDirs(dir, log) {
  const missing = [];
  let d = dir;
  while (!fs.existsSync(d)) { missing.unshift(d); const up = path.dirname(d); if (up === d) break; d = up; }
  await fsp.mkdir(dir, { recursive: true });
  for (const m of missing) log({ k: 'dir', path: m });
}

/** Ejecuta el plan y anota cada paso en el historial ANTES y DESPUÉS de hacerlo. */
async function execute(plan, o, { journal, writeTags, peekTags = async () => ({}), onProgress = () => {}, cancelled = () => false }) {
  const fd = fs.openSync(journal, 'a');
  const log = (x) => { fs.writeSync(fd, JSON.stringify(x) + '\n'); };
  const res = { done: 0, skipped: 0, errors: [], results: [], cancelled: false };
  try {
    log({ k: 'start', at: Date.now(), mode: o.mode, dest: o.dest, total: plan.ops.length });
    for (let i = 0; i < plan.ops.length; i++) {
      if (cancelled()) { res.cancelled = true; break; }
      const op = plan.ops[i];
      try {
        const st = await fsp.stat(op.from);
        if (!st.isFile()) throw new Error('No es un archivo');
        const tagged = Object.keys(op.patch || {}).length > 0;
        const moving = !op.same && o.mode !== 'lists';
        if (moving) {
          await makeDirs(path.dirname(op.to), log);
          log({ k: 'try', id: op.id, op: o.mode, from: op.from, to: op.to });
          if (o.mode === 'move') fs.fsyncSync(fd); // el historial tiene que quedar en el disco antes de tocar el original
          if (o.mode === 'move') await safeMove(op.from, op.to); else await safeCopy(op.from, op.to);
          log({ k: o.mode, id: op.id, from: op.from, to: op.to });
        }
        // En modo "listas" los archivos no se mueven; las etiquetas solo se tocan si el usuario lo pidió.
        const target = moving || op.already ? op.to : op.from;
        if (tagged) {
          try {
            log({ k: 'tags', id: op.id, path: target, old: await peekTags(target, Object.keys(op.patch)) });
            await writeTags(target, op.patch);
          } catch (e) { log({ k: 'notags', path: target }); res.errors.push({ path: target, error: 'Etiquetas: ' + e.message }); }
        }
        if (moving && o.mode === 'copy') { const s2 = await fsp.stat(op.to); log({ k: 'stat', to: op.to, size: s2.size, mtime: s2.mtimeMs }); }
        if (moving || tagged) res.done++; else res.skipped++;
        res.results.push({ id: op.id, path: target, moved: moving && o.mode === 'move', copied: moving && o.mode === 'copy', tagged });
      } catch (e) {
        res.errors.push({ path: op.from, error: e.code === 'ENOENT' ? 'El archivo ya no está' : e.code === 'EBUSY' || e.code === 'EPERM' ? 'Está en uso o sin permiso (cerrá el programa de DJ)' : e.code === 'ENOSPC' ? 'No hay más espacio en el disco' : e.message });
        if (e.code === 'ENOSPC') { res.cancelled = true; break; }
      }
      onProgress(i + 1, plan.ops.length, op.to);
    }
    log({ k: 'end', at: Date.now(), done: res.done, errors: res.errors.length });
  } finally { fs.closeSync(fd); }
  return res;
}

const readJournal = (file) => fs.readFileSync(file, 'utf8').split('\n').filter(Boolean).map((l) => { try { return JSON.parse(l); } catch { return null; } }).filter(Boolean);

/** Deshace en orden inverso. trash(path) manda a la papelera; nunca se borra definitivo. */
async function undo(journal, { writeTags, trash, onProgress = () => {} }) {
  const lines = readJournal(journal);
  const copyMode = (lines[0] || {}).mode === 'copy';
  const stats = new Map(lines.filter((l) => l.k === 'stat').map((l) => [l.to, l]));
  const notWritten = new Set(lines.filter((l) => l.k === 'notags').map((l) => l.path)); // no se llegaron a escribir
  const finished = new Set(lines.filter((l) => l.k === 'copy' || l.k === 'move').map((l) => l.to));
  const res = { restored: 0, kept: [], errors: [], moved: [], retagged: [] };
  for (let i = lines.length - 1; i >= 0; i--) {
    const l = lines[i];
    try {
      if (l.k === 'tags' && !copyMode) { if (!notWritten.has(l.path) && fs.existsSync(l.path)) { await writeTags(l.path, l.old); res.retagged.push(l.path); res.restored++; } } else if (l.k === 'move' || (l.k === 'try' && l.op === 'move' && !finished.has(l.to) && fs.existsSync(l.to) && !fs.existsSync(l.from))) {
        if (!fs.existsSync(l.to)) { if (fs.existsSync(l.from)) continue; throw new Error('El archivo ya no está donde se había dejado'); }
        await fsp.mkdir(path.dirname(l.from), { recursive: true });
        await safeMove(l.to, l.from); res.restored++; res.moved.push({ id: l.id, path: l.from });
      } else if (l.k === 'copy' && fs.existsSync(l.to)) {
        const s = stats.get(l.to); const now = await fsp.stat(l.to);
        const untouched = s && now.size === s.size && Math.abs(now.mtimeMs - s.mtime) < 2500;
        // Si la copia cambió después (cues nuevos, por ejemplo) o el original ya no está, se conserva.
        if (untouched && fs.existsSync(l.from)) { await trash(l.to); res.restored++; } else res.kept.push(l.to);
      } else if (l.k === 'dir') { try { await fsp.rmdir(l.path); } catch { /* no está vacía */ } }
    } catch (e) { res.errors.push({ path: l.to || l.path, error: e.message }); }
    onProgress(lines.length - i, lines.length);
  }
  return res;
}

module.exports = { deepFolders, movePlan, RELATED, generalize, LEVELS, DUP_FOLDER, buildPlan, summarize, execute, undo, readJournal, matchesRule, foldersFor, safeMove, safeCopy };
