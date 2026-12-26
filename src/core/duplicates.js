'use strict';
// Encuentra canciones repetidas: archivo idéntico, mismo audio con otro nombre, o mismo nombre.
const fs = require('fs');
const crypto = require('crypto');
const { norm } = require('./names');
const DSP = require('../analysis/dsp');

function hashFile(p) {
  return new Promise((res, rej) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(p, { highWaterMark: 1 << 20 }).on('data', (d) => h.update(d)).on('end', () => res(h.digest('hex'))).on('error', rej);
  });
}

// Puntaje de calidad: decide qué copia conviene conservar.
function quality(t) {
  let q = 0;
  if (t.lossless) q += 4000; else q += Math.min(t.bitrate || 0, 320) * 10;
  if (t.cues) q += 700; // tiene cues de Serato: vale más que un salto chico de calidad
  const g = t.tag || {};
  for (const k of ['artist', 'title', 'album', 'genre', 'year']) if (g[k]) q += 10;
  if (/\(\d+\)|copia|copy/i.test(t.name)) q -= 5;
  return q;
}

/** items: [{ t: track, r: resolved }] */
async function findDuplicates(items, { hash = hashFile, onProgress = () => {}, ignored = new Set() } = {}) {
  const n = items.length;
  const parent = items.map((_, i) => i);
  const why = new Map();
  const find = (i) => { while (parent[i] !== i) { parent[i] = parent[parent[i]]; i = parent[i]; } return i; };
  const pair = (a, b) => (items[a].t.id < items[b].t.id ? `${items[a].t.id}~${items[b].t.id}` : `${items[b].t.id}~${items[a].t.id}`);
  const join = (a, b, reason) => {
    if (ignored.has(pair(a, b))) return;
    why.set(a, reason); why.set(b, reason);
    parent[find(a)] = find(b);
  };

  // 1. Archivos idénticos
  const bySize = new Map();
  items.forEach((x, i) => { const k = x.t.size; if (k) (bySize.get(k) || bySize.set(k, []).get(k)).push(i); });
  for (const list of bySize.values()) {
    if (list.length < 2) continue;
    const seen = new Map();
    for (const i of list) {
      let h; try { h = await hash(items[i].t.path); } catch { continue; }
      if (seen.has(h)) join(i, seen.get(h), 'Archivo idéntico'); else seen.set(h, i);
    }
  }
  onProgress(0.2);

  // 2. Mismo nombre: si el audio coincide es segura; si no, queda como "posible"
  const possible = [];
  const byKey = new Map();
  items.forEach((x, i) => { if (x.r.key) (byKey.get(x.r.key) || byKey.set(x.r.key, []).get(x.r.key)).push(i); });
  const same = (a, b) => { const A = items[a].t.an; const B = items[b].t.an; return A && B && A.fp && B.fp ? DSP.compareFingerprints(A.fp, B.fp) >= DSP.SAME_RECORDING : null; };
  for (const list of byKey.values()) {
    if (list.length < 2) continue;
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        if (find(list[a]) === find(list[b])) continue;
        const dd = Math.abs((items[list[a]].t.dur || 0) - (items[list[b]].t.dur || 0));
        const s = same(list[a], list[b]);
        if (s === true && dd <= 12) join(list[a], list[b], 'Misma canción, distinta calidad o archivo');
        else if (s === null) { if (items[list[a]].t.dur > 0 && items[list[b]].t.dur > 0 && dd <= 3) possible.push([list[a], list[b], 'Mismo nombre y duración, sin comparar el audio']); else possible.push([list[a], list[b]]); }
        else possible.push([list[a], list[b]]);
      }
    }
  }
  onProgress(0.4);

  // 3. Mismo audio con otro nombre: se comparan solo candidatas de duración y tempo parecidos
  const withFp = items.map((x, i) => i).filter((i) => items[i].t.an && items[i].t.an.fp && items[i].t.dur > 20)
    .sort((a, b) => items[a].t.dur - items[b].t.dur);
  let tick = Date.now();
  for (let a = 0; a < withFp.length; a++) {
    const A = items[withFp[a]];
    for (let b = a + 1; b < withFp.length; b++) {
      const B = items[withFp[b]];
      if (B.t.dur - A.t.dur > 3) break;
      if (Math.abs((A.t.an.bpm || 0) - (B.t.an.bpm || 0)) > 1.5) continue;
      if (find(withFp[a]) === find(withFp[b])) continue;
      const sim = DSP.compareFingerprints(A.t.an.fp, B.t.an.fp);
      if (sim < DSP.SAME_RECORDING) continue;
      // Si las dos están bien identificadas y son temas o versiones distintas (remix, edit con percusión agregada), que decida la persona.
      if (sim < 0.75 || (A.r.key && B.r.key && A.r.key !== B.r.key)) possible.push([withFp[a], withFp[b], 'El audio es muy parecido, pero el nombre indica otra canción o versión']);
      else join(withFp[a], withFp[b], 'Mismo audio con otro nombre');
    }
    if (Date.now() - tick > 60) { onProgress(0.4 + (0.6 * a) / withFp.length); await new Promise((r) => setImmediate(r)); tick = Date.now(); }
  }

  const make = (list, sure, reason) => {
    const sorted = [...list].sort((a, b) => quality(items[b].t) - quality(items[a].t) || items[a].t.path.length - items[b].t.path.length);
    const best = items[sorted[0]];
    return { id: sorted.map((i) => items[i].t.id).sort()[0], sure, reason, best: best.t.id, ids: sorted.map((i) => items[i].t.id),
      artist: best.r.artist || 'Artista desconocido', title: best.r.title };
  };
  const groups = new Map();
  for (let i = 0; i < n; i++) { const r = find(i); (groups.get(r) || groups.set(r, []).get(r)).push(i); }
  const out = [];
  for (const list of groups.values()) if (list.length > 1) out.push(make(list, true, why.get(list[0])));
  const seenP = new Set();
  for (const [a, b, alike] of possible) {
    if (find(a) === find(b) || ignored.has(pair(a, b))) continue;
    if (alike) { const k = [find(a), find(b)].sort().join('~'); if (!seenP.has(k)) { seenP.add(k); out.push(make([a, b], false, alike)); } continue; }
    const k = items[a].r.key; if (seenP.has(k)) continue; seenP.add(k);
    const roots = new Map();
    for (const i of byKey.get(k)) if (!roots.has(find(i))) roots.set(find(i), i);
    out.push(make([...roots.values()], false, 'Mismo nombre, pero el audio es distinto (otra grabación o versión)'));
  }
  onProgress(1);
  return out.sort((a, b) => Number(b.sure) - Number(a.sure) || norm(a.artist).localeCompare(norm(b.artist)));
}

module.exports = { findDuplicates, quality, hashFile };
