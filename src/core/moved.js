'use strict';
// Reconoce canciones que alguien cambió de carpeta por fuera de la app: mismo nombre y tamaño, en la carpeta más parecida.
const path = require('path');
const key = (p, size) => `${path.basename(p).toLowerCase()}|${size}`;
const dirs = (p) => path.dirname(p).toLowerCase().split(/[\\/]/).filter(Boolean);
const tail = (a, b) => { let n = 0; while (n < a.length && n < b.length && a[a.length - 1 - n] === b[b.length - 1 - n]) n++; return n; };

/** lost: canciones que ya no están; found: archivos sin dueño. Las dos con { path, size }. Devuelve Map(archivo -> canción). */
function pairMoved(lost, found) {
  const by = new Map(); for (const f of found) { const k = key(f.path, f.size); (by.get(k) || by.set(k, []).get(k)).push(f); }
  const opts = [];
  for (const t of lost) { const d = dirs(t.path); for (const f of by.get(key(t.path, t.size)) || []) opts.push({ t, f, n: tail(d, dirs(f.path)) }); }
  opts.sort((a, b) => b.n - a.n); const out = new Map(); const used = new Set();
  for (const { t, f } of opts) if (!used.has(t) && !out.has(f)) { used.add(t); out.set(f, t); }
  return out;
}
module.exports = { pairMoved };
