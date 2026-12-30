'use strict';
// Junta lo que se sabe de cada canción (manual, etiquetas, servicios, análisis) y decide los valores finales.
const { identify, norm } = require('./names');
const { pickGenre, artistHint } = require('./genres');

const ENERGY = ['', 'Chill', 'Suave', 'Media', 'Movida', 'Fuerte', 'Explosiva'];

const DEFAULTS = {
  newYears: 2, classicAge: 20, slowMax: 95, fastMin: 120,
  trustTagBpm: true, trustTagGenre: true, precise: true, country: 'ar',
};

// Subgéneros que son casi un género: si hay una pista más fina, se usa.
const WIDE = new Set(['House', 'Techno', 'Trap', 'EDM y Big Room', 'Rock alternativo', 'Urbano pop']);

const validYear = (y, now) => { const n = parseInt(y, 10); return n >= 1900 && n <= now + 1 ? n : 0; };

function resolveYear(t, now) {
  const man = validYear(t.man && t.man.year, now);
  if (man) return { year: man, from: 'manual' };
  const tag = validYear(t.tag && t.tag.year, now);
  const y = (t.on && t.on.years) || {};
  const online = Object.entries(y).map(([k, v]) => [k, validYear(v, now)]).filter(([, v]) => v);
  if (online.length) {
    // La fecha más vieja es la del estreno: las demás suelen ser compilados o reediciones.
    online.sort((a, b) => a[1] - b[1]);
    const [src, best] = online[0];
    if (!y.MusicBrainz && tag >= 1950 && tag < best) return { year: tag, from: 'etiqueta' };
    return { year: best, from: src };
  }
  return tag ? { year: tag, from: 'etiqueta' } : { year: 0, from: '' };
}

function epochOf(year, s, now) {
  if (!year) return { id: 'none', name: 'Sin año' };
  const newFrom = now - s.newYears + 1;
  const classicTo = now - Math.max(s.classicAge, s.newYears); // lo nuevo nunca es clásico
  if (year >= newFrom) return { id: 'new', name: s.newYears > 1 ? `Música nueva ${newFrom}-${now}` : `Música nueva ${now}` };
  if (year <= classicTo) return { id: 'classic', name: `Clásicos hasta ${classicTo}` };
  return { id: 'mid', name: `Intermedia ${classicTo + 1}-${newFrom - 1}` };
}

function speedOf(bpm, s) {
  if (!bpm) return { id: '', name: 'Sin BPM' };
  if (bpm < s.slowMax) return { id: 'slow', name: 'Lenta' };
  if (bpm >= s.fastMin) return { id: 'fast', name: 'Rápida' };
  return { id: 'mid', name: 'Media' };
}

// Leer nombre, artista y versión es lo más caro: se recuerda mientras no cambien los datos.
const seen = new WeakMap();
function who(t) {
  const c = seen.get(t); if (c && c.tag === t.tag && c.name === t.name && c.man === t.man) return c.id;
  const id = identify(t); seen.set(t, { tag: t.tag, name: t.name, man: t.man, id }); return id;
}

/** clue: pistas de la propia biblioteca (ver clues.js), opcional. */
function resolve(t, settings, now = new Date().getFullYear(), clue = null) {
  const s = { ...DEFAULTS, ...settings };
  const id = who(t);
  const man = t.man || {};
  const { year, from: yearFrom } = resolveYear(t, now);

  let genre = man.genre || ''; let sub = man.genre ? man.sub || '' : ''; let genreFrom = man.genre ? 'manual' : '';
  if (!genre) {
    const cands = [];
    if (s.trustTagGenre && t.tag && t.tag.genre) cands.push({ raw: t.tag.genre, weight: 3, source: 'etiqueta' });
    for (const g of (t.on && t.on.genres) || []) cands.push(g);
    const hint = artistHint(id.main);
    if (hint) cands.push({ raw: hint.sub || hint.genre, weight: 2.5, source: 'artista' });
    if (clue) cands.push(...clue.cands);
    const g = cands.length ? pickGenre(cands) : null;
    if (g) { genre = g.genre; sub = g.sub || ''; genreFrom = g.source; if (clue && (!sub || WIDE.has(sub))) sub = clue.sub(genre) || sub; }
  }

  const an = t.an || {};
  const tagBpm = Number(t.tag && t.tag.bpm) || 0;
  let bpm = Number(man.bpm) || 0; let bpmFrom = bpm ? 'manual' : '';
  if (!bpm && s.trustTagBpm && tagBpm >= 50 && tagBpm <= 220) { bpm = tagBpm; bpmFrom = 'etiqueta'; }
  // Con pulso muy irregular (baladas a piano, intros) el BPM medido no es confiable: mejor no inventarlo.
  if (!bpm && an.bpm && (an.bpmConfidence === undefined || an.bpmConfidence >= 0.2)) { bpm = an.bpm; bpmFrom = 'análisis'; }
  const energy = Number(man.energy) || an.energy || 0;
  const speed = !bpm && energy && energy <= 2 ? speedOf(1, s) : speedOf(bpm, s);
  return {
    ...id, year, yearFrom, epoch: epochOf(year, s, now), genre, sub, genreFrom,
    bpm: Math.round(bpm * 10) / 10, bpmFrom, speed, energy, energyName: ENERGY[energy] || 'Sin analizar',
    energyFrom: man.energy ? 'manual' : an.energy ? 'análisis' : '', camelot: an.camelot || '', musicKey: an.key || '',
    pop: (t.on && t.on.pop) || 0, charts: t.charts || [],
  };
}

const energyFolder = (e) => (e ? `${e} ${ENERGY[e]}` : 'Sin analizar');

module.exports = { ENERGY, DEFAULTS, resolve, who, epochOf, speedOf, energyFolder, norm };
