'use strict';
// Encuentra canciones repetidas. Ante la duda, no lo es: la decisión queda para la persona.
const fs = require('fs');
const crypto = require('crypto');
const { norm } = require('./names');
const DSP = require('../analysis/dsp');
const { compareShapes } = require('../analysis/shape');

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

const readWave = async (t) => { try { return t.wave ? await fs.promises.readFile(t.wave) : null; } catch { return null; } };
const SURE_FP = 0.82; // misma grabación en otro formato o calidad da 0,86 o más; una remasterizada ronda 0,78 y va a revisión
const SURE_SHAPE = 0.7; // canciones distintas no pasan de 0,4
const SURE_SECONDS = 3;

/**
 * items: [{ t: track, r: resolved }]. Segura = archivo idéntico, o mismo nombre + mismo comienzo + misma duración + misma onda de punta a punta.
 * Todo lo demás es «para revisar» y nunca se aparta solo.
 */
async function findDuplicates(items, { hash = hashFile, wave = readWave, onProgress = () => {}, ignored = new Set() } = {}) {
  const links = items.map(() => new Map()); // pares seguros: [otra] -> motivo
  const waves = new Map();
  const waveOf = async (i) => { if (!waves.has(i)) { if (waves.size > 400) waves.clear(); waves.set(i, await wave(items[i].t)); } return waves.get(i); };
  const pair = (a, b) => (items[a].t.id < items[b].t.id ? `${items[a].t.id}~${items[b].t.id}` : `${items[b].t.id}~${items[a].t.id}`);
  const link = (a, b, reason) => { if (ignored.has(pair(a, b))) return; links[a].set(b, reason); links[b].set(a, reason); };

  // 1. Archivos idénticos
  const bySize = new Map();
  items.forEach((x, i) => { const k = x.t.size; if (k) (bySize.get(k) || bySize.set(k, []).get(k)).push(i); });
  for (const list of bySize.values()) {
    if (list.length < 2) continue;
    const seen = new Map();
    for (const i of list) {
      let h; try { h = await hash(items[i].t.path); } catch { continue; }
      const eq = seen.get(h) || seen.set(h, []).get(h); for (const j of eq) link(i, j, 'Archivo idéntico'); eq.push(i);
    }
  }
  onProgress(0.2);

  // 2. Mismo nombre: es segura solo si coincide el audio completo
  const possible = [];
  const byKey = new Map();
  items.forEach((x, i) => { if (x.r.key) (byKey.get(x.r.key) || byKey.set(x.r.key, []).get(x.r.key)).push(i); });
  const judge = async (a, b) => {
    const A = items[a].t; const B = items[b].t; const dd = A.dur > 0 && B.dur > 0 ? Math.abs(A.dur - B.dur) : null;
    if (!(A.an && B.an && A.an.fp && B.an.fp)) return { why: dd !== null && dd <= SURE_SECONDS ? 'Mismo nombre y duración, sin comparar el audio' : 'Mismo nombre, sin comparar el audio' };
    const sim = DSP.compareFingerprints(A.an.fp, B.an.fp);
    if (sim < DSP.SAME_RECORDING) return { why: 'Mismo nombre, pero el audio es distinto (otra grabación o versión)' };
    if (dd === null || dd > SURE_SECONDS) return { why: 'Empiezan igual, pero duran distinto (puede ser otra versión o una cortada)' };
    const s = compareShapes(await waveOf(a), await waveOf(b), A.dur, B.dur);
    if (!s) return { why: 'Empiezan igual, pero falta comparar la canción entera' };
    if (s.worst < SURE_SHAPE) return { why: 'Empiezan igual, pero después cambian (otra versión)' };
    return sim >= SURE_FP ? { sure: true } : { why: 'Muy parecidas, pero no idénticas (puede ser otra mezcla o un remaster)' };
  };
  for (const list of byKey.values()) {
    for (let a = 0; a < list.length; a++) {
      for (let b = a + 1; b < list.length; b++) {
        if (links[list[a]].has(list[b])) continue;
        const v = await judge(list[a], list[b]);
        if (v.sure) link(list[a], list[b], 'Misma canción: coincide el audio de punta a punta'); else possible.push([list[a], list[b], v.why]);
      }
    }
  }
  onProgress(0.4);

  // 3. Mismo audio con otro nombre: nunca es segura, lo decide la persona
  const withFp = items.map((x, i) => i).filter((i) => items[i].t.an && items[i].t.an.fp && items[i].t.dur > 20)
    .sort((a, b) => items[a].t.dur - items[b].t.dur);
  let tick = Date.now();
  for (let a = 0; a < withFp.length; a++) {
    const A = items[withFp[a]];
    for (let b = a + 1; b < withFp.length; b++) {
      const B = items[withFp[b]];
      if (B.t.dur - A.t.dur > SURE_SECONDS) break;
      if (Math.abs((A.t.an.bpm || 0) - (B.t.an.bpm || 0)) > 1.5) continue;
      if (links[withFp[a]].has(withFp[b]) || (A.r.key && A.r.key === B.r.key)) continue;
      if (DSP.compareFingerprints(A.t.an.fp, B.t.an.fp) < SURE_FP) continue;
      const s = compareShapes(await waveOf(withFp[a]), await waveOf(withFp[b]), A.t.dur, B.t.dur);
      if (s && s.worst < SURE_SHAPE) continue; // empiezan igual pero son otra cosa
      possible.push([withFp[a], withFp[b], 'Suenan igual, pero tienen otro nombre']);
    }
    if (Date.now() - tick > 60) { onProgress(0.4 + (0.6 * a) / withFp.length); await new Promise((r) => setImmediate(r)); tick = Date.now(); }
  }

  const byQuality = (a, b) => quality(items[b].t) - quality(items[a].t) || items[a].t.path.length - items[b].t.path.length;
  const make = (list, sure, reason) => {
    const sorted = [...list].sort(byQuality); const best = items[sorted[0]];
    return { id: sorted.map((i) => items[i].t.id).sort()[0], sure, reason, best: best.t.id, ids: sorted.map((i) => items[i].t.id),
      artist: best.r.artist || 'Artista desconocido', title: best.r.title };
  };
  // Un grupo se arma solo si TODAS coinciden entre sí: que A se parezca a B y B a C no alcanza para juntar A con C.
  const group = new Map(); const out = [];
  for (const i of items.map((_, k) => k).sort(byQuality)) {
    if (group.has(i) || !links[i].size) continue;
    const list = [i]; for (const j of [...links[i].keys()].sort(byQuality)) if (!group.has(j) && list.every((k) => links[k].has(j))) list.push(j);
    if (list.length < 2) continue;
    const g = make(list, true, list.slice(1).map((j) => links[i].get(j)).sort((x, y) => (x === 'Archivo idéntico') - (y === 'Archivo idéntico'))[0]);
    for (const j of list) group.set(j, g.id); out.push(g);
  }
  const root = (i) => group.get(i) || items[i].t.id; const seen = new Set();
  for (const [a, b, reason] of possible) {
    const k = [root(a), root(b)].sort().join('~'); if (root(a) === root(b) || ignored.has(pair(a, b)) || seen.has(k)) continue;
    seen.add(k); out.push(make([a, b], false, reason));
  }
  onProgress(1);
  return out.sort((a, b) => Number(b.sure) - Number(a.sure) || norm(a.artist).localeCompare(norm(b.artist)));
}

module.exports = { findDuplicates, quality, hashFile };
