'use strict';
// Reconecta los crates de Serato con las canciones que cambiaron de carpeta.
// Solo se cambia la ruta de lo que ya no existe donde el crate dice; el resto del archivo queda byte por byte igual.
// Serato 3 lee estos archivos al abrir; Serato 4 los vuelve a importar si cambiaron mientras estaba cerrado.
const fs = require('fs');
const path = require('path');
const { seratoPath, winDrive } = require('./djapps');

const DB = 'database V2';
const de16 = (b) => { const c = Buffer.from(b); c.swap16(); return c.toString('utf16le'); };
const en16 = (s) => { const b = Buffer.from(s, 'utf16le'); b.swap16(); return b; };
const rec = (tag, body) => { const h = Buffer.alloc(8); h.write(tag, 0, 'latin1'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };

// Partes de un archivo de Serato: [etiqueta, contenido]. Si algo no cierra se descarta el archivo entero.
function parts(buf) {
  const out = []; let i = 0;
  while (i < buf.length) {
    if (i + 8 > buf.length) throw new Error('formato desconocido');
    const tag = buf.toString('latin1', i, i + 4); const n = buf.readUInt32BE(i + 4); if (!/^[\x20-\x7e]{4}$/.test(tag) || i + 8 + n > buf.length) throw new Error('formato desconocido');
    out.push([tag, buf.subarray(i + 8, i + 8 + n)]); i += 8 + n;
  }
  return out;
}
const FIELD = { crate: 'ptrk', db: 'pfil' };
/** Devuelve { buf, changed, lost[] }. find(ruta de Serato) -> ruta nueva, '' (está bien) o null (no se encontró). */
function rewrite(buf, kind, find) {
  const top = parts(buf); if (!top.length || top[0][0] !== 'vrsn') throw new Error('formato desconocido');
  const f = FIELD[kind]; const have = new Set(); let changed = 0; const lost = [];
  const rows = top.map(([tag, body]) => {
    if (tag !== 'otrk') return { tag, body };
    const sub = parts(body); const p = sub.find((x) => x[0] === f); if (!p || p[1].length % 2) return { tag, body };
    const at = de16(p[1]); const to = find(at); if (to === null) lost.push(at); if (!to) have.add(at.toLowerCase()); return { tag, body, sub, at, to };
  });
  const out = [];
  for (const r of rows) {
    if (!r.to) { out.push(rec(r.tag, r.body)); continue; }
    changed++; const k = r.to.toLowerCase(); if (have.has(k)) continue; // la canción ya figura con la ruta nueva
    have.add(k); out.push(rec('otrk', Buffer.concat(r.sub.map(([t, b]) => rec(t, t === f ? en16(r.to) : b)))));
  }
  return { buf: changed ? Buffer.concat(out) : buf, changed, lost };
}

/** moves: [{from,to}] de todo el historial; files: rutas actuales de la biblioteca. */
function finder({ moves, files, exists, root }) {
  const key = (p) => path.normalize(p).toLowerCase(); const next = new Map(); const add = (a, b) => { const k = key(a); (next.get(k) || next.set(k, []).get(k)).push(b); };
  for (const m of moves) { add(m.from, m.to); add(m.to, m.from); }
  const byName = new Map(); for (const f of files) { const k = path.basename(f).toLowerCase(); (byName.get(k) || byName.set(k, []).get(k)).push(f); }
  const memo = new Map();
  return (abs) => {
    const k0 = key(abs); if (memo.has(k0)) return memo.get(k0);
    let hit = '';
    if (!exists(abs)) {
      hit = null; const seen = new Set([k0]); const q = [abs];
      while (q.length && !hit) for (const n of [...(next.get(key(q.shift())) || [])].reverse()) { if (seen.has(key(n))) continue; seen.add(key(n)); if (exists(n)) { hit = n; break; } q.push(n); }
      if (!hit) { const c = (byName.get(path.basename(abs).toLowerCase()) || []).filter(exists); const good = c.filter((f) => !/[\\/]_Repetidas[\\/]/i.test(f)); const l = good.length ? good : c; if (l.length === 1) hit = l[0]; }
    }
    memo.set(k0, hit); return hit;
  };
}

/** dirs: [{ dir: carpeta _Serato_, root: raíz del disco («C:\\» o «/») }] */
function relink(dirs, { moves, files, backup, exists = fs.existsSync, dry = false }) {
  const find = finder({ moves, files, exists }); const res = { crates: 0, songs: 0, lost: new Set(), away: new Set(), errors: [], files: [] }; const jobs = []; const fixed = new Set();
  for (const { dir, root } of dirs) {
    const sub = path.join(dir, 'Subcrates'); const list = fs.existsSync(sub) ? fs.readdirSync(sub).filter((f) => /\.crate$/i.test(f)).map((f) => [path.join(sub, f), 'crate']) : [];
    if (fs.existsSync(path.join(dir, DB))) list.push([path.join(dir, DB), 'db']);
    const look = (p) => {
      if (/^[a-z][a-z0-9+.-]+:/i.test(p) && !/^[a-z]:/i.test(p)) return ''; // canción de streaming: no tiene archivo
      const abs = path.join(root, p); const to = find(abs); if (!to) return to; if (winDrive(to) !== winDrive(root)) { res.away.add(to); return ''; } fixed.add(abs.toLowerCase()); return seratoPath(to);
    };
    for (const [file, kind] of list) {
      try { const old = fs.readFileSync(file); const r = rewrite(old, kind, look); if (kind === 'crate') for (const x of r.lost) res.lost.add(path.basename(x)); if (r.changed) { jobs.push({ file, dir, kind, buf: r.buf }); if (kind === 'crate') res.crates++; } } catch (e) { res.errors.push({ path: path.basename(file), error: e.message }); }
    }
  }
  res.songs = fixed.size; res.lost = [...res.lost]; res.away = [...res.away];
  if (dry || !jobs.length) return res;
  // Primero el respaldo completo de todo lo que se va a tocar; recién después se escribe.
  const note = []; fs.mkdirSync(backup, { recursive: true });
  jobs.forEach((j, i) => { const b = `${i}-${path.basename(j.file)}`; fs.copyFileSync(j.file, path.join(backup, b)); note.push({ file: j.file, copy: b }); });
  fs.writeFileSync(path.join(backup, 'indice.json'), JSON.stringify(note, null, 1));
  const done = [];
  try { for (const j of jobs) { fs.writeFileSync(j.file + '.ordenamix', j.buf); fs.renameSync(j.file + '.ordenamix', j.file); done.push(j.file); } } catch (e) {
    try { fs.rmSync(jobs[done.length].file + '.ordenamix', { force: true }); } catch { /* nada */ } restore(backup); throw new Error(`No se pudo escribir en la carpeta de Serato y quedó todo como estaba (${e.code || e.message})`);
  }
  res.files = done; return res;
}
/** Vuelve los archivos de Serato a como estaban antes de reconectar. */
function restore(backup) {
  const l = JSON.parse(fs.readFileSync(path.join(backup, 'indice.json'), 'utf8'));
  for (const x of l) { fs.copyFileSync(path.join(backup, path.basename(x.copy)), x.file + '.ordenamix'); fs.renameSync(x.file + '.ordenamix', x.file); }
  return l.length;
}
module.exports = { relink, restore, rewrite, finder, parts };
