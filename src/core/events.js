'use strict';
// Eventos: plantillas, validación, sugerencia de canciones por momento, y salida a listas o carpetas.
const path = require('path');
const crypto = require('crypto');
const { safeName, norm } = require('./names');

// ---------------------------------------------------------------- Plantillas
const M = (name, minutes, energyFrom, energyTo, genres = []) => ({ name, minutes, genres, energyFrom, energyTo });
const RETRO = ['Pop 80s y 90s', 'Disco', 'Rock nacional', 'Rock en español', 'Eurodance', 'Fiesta latina'];
const CARIOCA = ['Carnaval carioca', 'Samba', 'Axé', 'Funk carioca', 'Fiesta latina'];
const TEMPLATES = [
  { id: 'blanco', name: 'En blanco', moments: [M('Set', 120, 0, 0)] },
  { id: 'boliche', name: 'Boliche', moments: [
    M('Warm up', 90, 2, 4, ['Deep House', 'Latin House', 'Nu Disco', 'Pop latino', 'Reggaetón comercial']),
    M('Principal', 120, 4, 5, ['Reggaetón', 'RKT', 'Cachengue', 'Cumbia 420', 'Cuarteto']),
    M('Pico', 75, 5, 6, ['Tech House', 'EDM y Big Room', 'Guaracha', 'RKT', 'Techengue']),
    M('Cierre', 45, 3, 5, ['Cuarteto', 'Cumbia', 'Reggaetón old school']),
  ] },
  { id: 'casamiento', name: 'Casamiento', moments: [
    M('Recepción', 90, 1, 3, ['Chill Out y Lounge', 'Bossa nova', 'Smooth jazz', 'Pop acústico', 'Deep House']),
    M('Entrada', 10, 3, 6, ['Pop', 'Pop rock', 'EDM y Big Room']),
    M('Cena', 75, 1, 3, ['Baladas y Románticas', 'Pop latino', 'Soul', 'Bossa nova', 'Pop acústico']),
    M('Vals', 15, 0, 0, ['Vals']),
    M('Tanda clásicos y retro', 40, 3, 5, RETRO),
    M('Tanda cumbia', 40, 3, 5, ['Cumbia']),
    M('Tanda cuarteto', 45, 4, 6, ['Cuarteto']),
    M('Tanda reggaetón', 45, 4, 6, ['Reggaetón', 'Dembow']),
    M('Tanda electrónica', 35, 4, 6, ['House', 'Tech House', 'EDM y Big Room', 'Electro House']),
    M('Cierre', 30, 3, 6, ['Cuarteto', 'Cumbia', 'Rock nacional']),
  ] },
  { id: 'quince', name: 'Quinceañera', moments: [
    M('Recepción', 60, 2, 3, ['Pop latino', 'Pop argentino', 'Urbano pop', 'Tropical House']),
    M('Entrada', 10, 3, 6, ['Pop', 'Dance pop', 'EDM y Big Room']),
    M('Cena', 60, 1, 3, ['Pop latino', 'Pop acústico', 'Baladas y Románticas', 'Reggaetón romántico']),
    M('Vals', 20, 0, 0, ['Vals']),
    M('Tanda reggaetón y RKT', 50, 4, 6, ['Reggaetón', 'RKT', 'Cachengue']),
    M('Tanda cuarteto', 40, 4, 6, ['Cuarteto']),
    M('Tanda cumbia', 35, 3, 5, ['Cumbia', 'Cumbia 420']),
    M('Tanda clásicos y retro', 25, 3, 5, RETRO),
    M('Tanda electrónica', 35, 4, 6, ['EDM y Big Room', 'Tech House', 'Guaracha', 'Techengue']),
    M('Carnaval carioca', 30, 4, 6, CARIOCA),
    M('Cierre', 30, 3, 6, ['Cuarteto', 'Reggaetón', 'Cumbia']),
  ] },
  { id: 'cumple', name: 'Cumpleaños', moments: [
    M('Recepción', 60, 2, 3, ['Pop latino', 'Rock nacional', 'Pop 80s y 90s', 'Reggae']),
    M('Comida', 60, 1, 3, ['Pop latino', 'Rock en español', 'Baladas y Románticas', 'Folklore']),
    M('Tanda clásicos y retro', 35, 3, 5, RETRO),
    M('Tanda cumbia', 40, 3, 5, ['Cumbia']),
    M('Tanda cuarteto', 45, 4, 6, ['Cuarteto']),
    M('Tanda reggaetón', 40, 4, 6, ['Reggaetón', 'RKT']),
    M('Cierre', 30, 3, 6, ['Cuarteto', 'Cumbia']),
  ] },
  { id: 'corporativo', name: 'Corporativo', moments: [
    M('Recepción', 60, 1, 2, ['Chill Out y Lounge', 'Smooth jazz', 'Bossa nova', 'Deep House']),
    M('Presentación', 15, 3, 5, ['Pop rock', 'Electro House', 'House']),
    M('Cena', 75, 1, 3, ['Soul', 'Pop acústico', 'Bossa nova', 'Pop latino']),
    M('After', 60, 3, 4, ['Nu Disco', 'House', 'Funk', 'Pop 80s y 90s']),
    M('Baile', 75, 4, 6, ['Pop 80s y 90s', 'Cuarteto', 'Cumbia', 'Reggaetón comercial']),
    M('Cierre', 20, 2, 4, ['Pop latino', 'Rock nacional']),
  ] },
];

// ---------------------------------------------------------------- Validación
const HEX = /^[0-9a-f]{16}$/;
const isId = (x) => typeof x === 'string' && x.length === 16 && HEX.test(x);
const isObj = (x) => !!x && typeof x === 'object' && !Array.isArray(x);
// Solo propiedades propias: nada heredado de un __proto__ armado a mano.
const own = (o, k) => (Object.hasOwn(o, k) ? o[k] : undefined);
const arr = (x) => (Array.isArray(x) ? x : []);
// eslint-disable-next-line no-control-regex
const CTRL = /[\u0000-\u001f\u007f-\u009f\u200b\u200e\u200f\u2028-\u202e\u2066-\u2069\ufeff]+/g;
const cut = (s, max) => s.slice(0, max).replace(/[\ud800-\udbff]$/, '').trim();

function text(x, max, multiline = false) {
  if (typeof x !== 'string' && !(typeof x === 'number' && Number.isFinite(x))) return '';
  let s = String(x).slice(0, max * 4).toWellFormed();
  if (multiline) s = s.replace(/\r\n?/g, '\n').split('\n').map((l) => l.replace(CTRL, ' ')).join('\n');
  else s = s.replace(CTRL, ' ').replace(/\s{2,}/g, ' ');
  return cut(s.trim(), max);
}
function int(x, min, max, def) {
  if (typeof x !== 'number' && (typeof x !== 'string' || !x.trim() || x.length > 20)) return def;
  const n = Math.round(Number(x));
  return Number.isFinite(n) ? Math.min(max, Math.max(min, n)) || 0 : def;
}
const yearOf = (x) => { const n = int(x, 0, 9999, 0); return n >= 1900 && n <= 2100 ? n : 0; };
// 0 es «sin límite»: solo se dan vuelta si los dos extremos están puestos.
const range = (a, b) => (a && b && a > b ? [b, a] : [a, b]);

function validDate(x) {
  const m = typeof x === 'string' && x.length === 10 && /^(\d{4})-(\d\d)-(\d\d)$/.exec(x);
  if (!m || +m[1] < 1900) return '';
  const d = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return d.getUTCMonth() === m[2] - 1 && d.getUTCDate() === +m[3] ? x : '';
}

function cleanEvent(raw, { newId, has } = {}) {
  if (!isObj(raw)) throw new Error('El evento no es válido.');
  const name = text(own(raw, 'name'), 80);
  if (!name) throw new Error('Ponele un nombre al evento.');
  const fresh = (used) => {
    for (let i = 0; i < 5 && typeof newId === 'function'; i++) { const id = newId(); if (isId(id) && !(used && used.has(id))) return id; }
    let id; do id = crypto.randomBytes(8).toString('hex'); while (used && used.has(id));
    return id;
  };
  const ids = new Set();
  const cleanMoment = (m) => {
    let id = own(m, 'id');
    if (!isId(id) || ids.has(id)) id = fresh(ids);
    ids.add(id);
    const genres = new Set();
    const rg = arr(own(m, 'genres'));
    for (let i = 0; i < Math.min(rg.length, 300) && genres.size < 30; i++) { const g = typeof rg[i] === 'string' ? text(rg[i], 60) : ''; if (g) genres.add(g); }
    const tracks = new Set();
    const rt = arr(own(m, 'tracks'));
    for (let i = 0; i < Math.min(rt.length, 20000) && tracks.size < 2000; i++) if (isId(rt[i]) && !tracks.has(rt[i]) && (typeof has !== 'function' || has(rt[i]))) tracks.add(rt[i]);
    const [energyFrom, energyTo] = range(int(own(m, 'energyFrom'), 0, 6, 0), int(own(m, 'energyTo'), 0, 6, 0));
    const [yearFrom, yearTo] = range(yearOf(own(m, 'yearFrom')), yearOf(own(m, 'yearTo')));
    return { id, name: text(own(m, 'name'), 60) || 'Momento', minutes: int(own(m, 'minutes'), 0, 720, 60), genres: [...genres], energyFrom, energyTo, yearFrom, yearTo, tracks: [...tracks] };
  };
  const moments = [];
  const rm = arr(own(raw, 'moments'));
  for (let i = 0; i < Math.min(rm.length, 400) && moments.length < 40; i++) if (isObj(rm[i])) moments.push(cleanMoment(rm[i]));
  if (!moments.length) moments.push(cleanMoment({}));
  const id = own(raw, 'id');
  return { id: isId(id) ? id : fresh(), name, date: validDate(own(raw, 'date')), place: text(own(raw, 'place'), 80), notes: text(own(raw, 'notes'), 1000, true), moments };
}

// ---------------------------------------------------------------- Mezcla armónica
function parseKey(c) {
  const m = /^\s*0?(1[0-2]|[1-9])\s*([AB])\s*$/i.exec(typeof c === 'string' ? c : '');
  return m ? { n: +m[1], l: m[2].toUpperCase() } : null;
}
function matchKeys(a, b) {
  if (!a || !b) return true;
  if (a.n === b.n) return true;
  const d = Math.abs(a.n - b.n);
  return a.l === b.l && (d === 1 || d === 11);
}
const harmonic = (a, b) => matchKeys(parseKey(a), parseKey(b));

// ---------------------------------------------------------------- Sugerencias
const MIN_DUR = 60; const MAX_DUR = 900;
const STOP = 120; // si falta menos que esto, el momento está lleno
const TANDA = 6; // largo máximo de una tanda
// Sin géneros elegidos no se ofrecen (Navidad se agrega fuera de diciembre).
const NOT_ANY = new Set(['Infantil', 'Herramientas DJ', 'Humor y Hablado', 'Cristiana', 'Clásica'].map(norm));
const XMAS = new Set(['Navidad', 'Villancicos'].map(norm));
const SKIP_VERSION = new Set(['acapella', 'instrumental']);
const VERSION_BONUS = { original: 0.15, extended: 0.1, 'en vivo': -0.2 };

function hash(s, h = 0x811c9dc5) {
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 0x01000193);
  return h >>> 0;
}
function mix(a, b) { // azar 0..1 estable para (canción, semilla)
  let h = Math.imul(a ^ b, 0x9e3779b1); h ^= h >>> 15; h = Math.imul(h, 0x85ebca6b); h ^= h >>> 13; h = Math.imul(h, 0xc2b2ae35); h ^= h >>> 16;
  return (h >>> 0) / 4294967296;
}
const num = (x) => (Number.isFinite(+x) ? +x : 0);

// Todas las versiones y copias de una canción comparten identidad.
function songKey(it) {
  const core = norm(it.core);
  if (core) return `${norm(it.main || it.artist)}|${core}`;
  const k = typeof it.key === 'string' ? it.key.split('|') : [];
  return k[0] && k[1] ? `${k[0]}|${k[1]}` : `#${it.id}`;
}

function prepare(items) {
  const cache = new Map();
  const nc = (s) => { const k = String(s || ''); let v = cache.get(k); if (v === undefined) cache.set(k, v = norm(k)); return v; };
  const byId = new Map();
  for (const it of arr(items)) {
    if (!it || !it.id || byId.has(it.id)) continue;
    const song = songKey(it);
    const version = nc(it.version);
    const dur = num(it.dur);
    byId.set(it.id, { id: it.id, song, h: hash(song), dur, artist: nc(it.main || it.artist), genre: nc(it.genre), sub: nc(it.sub), year: num(it.year), bpm: num(it.bpm),
      energy: Math.min(6, Math.max(0, num(it.energy))), key: parseKey(it.camelot), ok: dur >= MIN_DUR && dur <= MAX_DUR && !SKIP_VERSION.has(version),
      base: 0.55 * Math.min(1, Math.max(0, num(it.pop) / 100)) + (arr(it.charts).length ? 0.25 : 0) + (VERSION_BONUS[version] || 0) });
  }
  return byId;
}

function groupOf(x, wanted) {
  if (!wanted.size) return x.genre || '-';
  return x.sub && wanted.has(x.sub) ? x.sub : x.genre && wanted.has(x.genre) ? x.genre : '';
}

// 0 = dentro del rango, 1 = a un punto, 2 = sin analizar, -1 = no va
function tierOf(e, from, to) {
  if (!from && !to) return 0;
  if (!e) return 2;
  const lo = from || 1; const hi = to || 6;
  return e >= lo && e <= hi ? 0 : e >= lo - 1 && e <= hi + 1 ? 1 : -1;
}

// Reparte `need` segundos entre géneros emparejando con lo que cada uno ya tiene.
function share(groups, need) {
  let lo = 0; let hi = need + Math.max(0, ...groups.map((g) => g.held));
  const at = (l) => groups.map((g) => Math.min(g.supply, Math.max(0, l - g.held)));
  for (let i = 0; i < 40; i++) { const mid = (lo + hi) / 2; if (at(mid).reduce((a, b) => a + b, 0) < need) lo = mid; else hi = mid; }
  return at(hi);
}

function plan(m, i, all, byId, seed, xmas) {
  const wanted = new Set(arr(m.genres).map((g) => norm(g)).filter(Boolean));
  const [ef, et] = range(int(m.energyFrom, 0, 6, 0), int(m.energyTo, 0, 6, 0));
  const [yf, yt] = range(yearOf(m.yearFrom), yearOf(m.yearTo));
  const held = arr(m.tracks).map((id) => byId.get(id)).filter(Boolean);
  const s = hash(`${seed}/${i}`);
  const tiers = [[], [], []]; let supply = 0;
  for (const x of all) {
    const g = groupOf(x, wanted);
    if (!g) continue;
    if (!wanted.size && (NOT_ANY.has(x.genre) || NOT_ANY.has(x.sub) || (!xmas && (XMAS.has(x.genre) || XMAS.has(x.sub))))) continue;
    if ((yf || yt) && (!x.year || (yf && x.year < yf) || (yt && x.year > yt))) continue;
    const t = tierOf(x.energy, ef, et);
    if (t < 0) continue;
    tiers[t].push({ x, g, t, score: x.base + 0.45 * mix(x.h, s) });
    if (!t) supply += x.dur;
  }
  const need = int(m.minutes, 0, 720, 0) * 60 - held.reduce((a, x) => a + Math.max(0, x.dur), 0);
  return { m, wanted, held, s, tiers, need, supply, picks: [] };
}

function choose(p, used) {
  let rem = p.need;
  const { picks, wanted } = p;
  const time = new Map(); // segundos por género, con lo que ya tenía el momento
  for (const x of p.held) { const g = groupOf(x, wanted); if (g) time.set(g, (time.get(g) || 0) + x.dur); }
  const artists = new Map();
  for (const x of p.held) if (x.artist) artists.set(x.artist, (artists.get(x.artist) || 0) + 1);
  const add = (c) => {
    picks.push(c); used.add(c.x.song); rem -= c.x.dur;
    time.set(c.g, (time.get(c.g) || 0) + c.x.dur);
    if (c.x.artist) artists.set(c.x.artist, (artists.get(c.x.artist) || 0) + 1);
  };
  let spare = [];
  for (const tier of p.tiers) {
    if (rem < STOP) break;
    // Una sola versión por canción: la de más puntaje.
    tier.sort((a, b) => b.score - a.score || (a.x.id < b.x.id ? -1 : 1));
    const seen = new Set(); const groups = new Map(); let total = 0; let n = 0;
    for (const c of tier) {
      if (used.has(c.x.song) || seen.has(c.x.song)) continue;
      seen.add(c.x.song); total += c.x.dur; n++;
      let g = groups.get(c.g);
      if (!g) groups.set(c.g, g = { id: c.g, list: [], supply: 0, held: time.get(c.g) || 0 });
      g.list.push(c); g.supply += c.x.dur;
    }
    if (!n) continue;
    const avg = total / n;
    // Cuántos géneros entran sin que las tandas queden de una o dos canciones.
    const mine = new Set(picks.map((c) => c.g));
    const rank = (g) => (wanted.size ? mix(hash(g.id), p.s) : 1 - mix(hash(g.id), p.s) ** (avg / g.supply));
    const order = [...groups.values()].map((g) => ({ g, r: rank(g) }))
      .sort((a, b) => mine.has(b.g.id) - mine.has(a.g.id) || (wanted.size ? a.g.held - b.g.held : 0) || a.r - b.r).map((o) => o.g);
    const max = Math.max(1, Math.floor(rem / avg / (wanted.size ? 3 : 5)));
    const on = []; let sum = 0;
    for (const g of order) { if (on.length >= max && sum >= rem) break; on.push(g); sum += g.supply; }
    const quota = share(on, rem);
    const cap = Math.max(1, Math.ceil(rem / avg / on.length / TANDA)); // una vez por tanda y artista
    const take = (g, target, limit) => {
      let got = 0;
      for (const c of g.list) {
        if (rem < STOP || got >= target - avg / 2) break;
        if (used.has(c.x.song) || c.x.dur > rem || (c.x.artist && (artists.get(c.x.artist) || 0) >= limit)) continue;
        add(c); got += c.x.dur;
      }
      return got;
    };
    on.forEach((g, i) => { let left = quota[i]; for (const l of [cap, cap * 2, Infinity]) { if (left <= avg / 2) break; left -= take(g, left, l); } });
    // Lo que quedó sin llenar por redondeo va a los géneros con menos tiempo.
    for (const l of [cap, cap * 2, Infinity]) {
      for (let more = true; more && rem >= STOP;) {
        more = false;
        for (const g of [...on].sort((a, b) => (time.get(a.id) || 0) - (time.get(b.id) || 0))) if (take(g, avg / 2 + 1, l)) { more = true; break; }
      }
    }
    // Un momento muy corto igual lleva una canción, aunque se pase un poco.
    if (!picks.length && !p.held.length && rem > 0) { const c = tier.find((o) => !used.has(o.x.song) && o.x.dur <= Math.max(p.need * 1.5, 240)); if (c) add(c); }
    spare = spare.concat(on.flatMap((g) => g.list));
    if (tier.some((c) => !used.has(c.x.song) && seen.has(c.x.song))) break; // sobra música de este nivel: no hace falta aflojar
  }
  p.spare = spare; p.left = Math.max(0, rem);
}

function bpmGap(a, b) {
  if (!(a > 0) || !(b > 0)) return 0.06;
  const d = Math.abs(Math.log2(a / b));
  return Math.min(d, Math.abs(d - 1) + 0.02);
}
const REPEAT = 50;
function step(prev, x) {
  let c = Math.min(0.6, bpmGap(prev.bpm, x.bpm)) * 10;
  if (!matchKeys(prev.key, x.key)) c += 0.8;
  if (prev.energy && x.energy) { const d = x.energy - prev.energy; c += d < 0 ? -d * 2 : d > 1 ? (d - 1) * 0.3 : 0; }
  return c;
}
function repeats(seq, i) { // cuántas de las 3 anteriores son del mismo artista
  const a = seq[i] && seq[i].artist; let n = 0;
  if (a) for (let k = Math.max(0, i - 3); k < i; k++) if (seq[k].artist === a) n++;
  return n;
}

// Mejor orden de una tanda (hasta 6 canciones) a continuación de `seq`: prueba todos, podando.
function bestOrder(seq, list) {
  const work = seq.slice(-3); const base = work.length; const used = list.map(() => false);
  let best = Infinity; let out = list;
  const go = (cost) => {
    if (cost >= best) return;
    if (work.length === base + list.length) { best = cost; out = work.slice(base); return; }
    for (let i = 0; i < list.length; i++) {
      if (used[i]) continue;
      const prev = work[work.length - 1];
      used[i] = true; work.push(list[i]);
      go(cost + (prev ? step(prev, list[i]) : 0) + REPEAT * repeats(work, work.length - 1));
      work.pop(); used[i] = false;
    }
  };
  go(0);
  return out;
}

// Cambia canciones por otras casi igual de buenas del mismo género que enganchen mejor con las vecinas.
function polish(p, seq, start, used, where) {
  const info = new Map(p.picks.map((c) => [c.x.id, c]));
  const near = new Map(); // las mejores que quedaron afuera, por género
  for (const c of p.spare) {
    if (used.has(c.x.song)) continue;
    if (!near.has(c.g)) near.set(c.g, []);
    if (near.get(c.g).length < 80) near.get(c.g).push(c);
  }
  for (let turn = 0; turn < 2; turn++) for (let i = start; i < seq.length; i++) {
    const old = info.get(seq[i].id); const prev = seq[i - 1]; const next = seq[i + 1];
    const cost = (c) => (prev ? step(prev, c.x) : 0) + (next ? step(c.x, next) : 0) - 5 * c.score;
    const clash = (a) => { if (a) for (let k = Math.max(0, i - 3); k <= Math.min(seq.length - 1, i + 3); k++) if (k !== i && seq[k].artist === a) return true; return false; };
    let best = old; let min = cost(old) - 0.05;
    for (const c of near.get(old.g) || []) {
      if (used.has(c.x.song) || c.t > old.t || c.x.dur > old.x.dur + p.left || c.x.dur < old.x.dur - 30 || clash(c.x.artist)) continue;
      const v = cost(c); if (v < min) { min = v; best = c; }
    }
    if (best === old) continue;
    p.left += old.x.dur - best.x.dur; seq[i] = best.x;
    used.delete(old.x.song); used.add(best.x.song); info.set(best.x.id, best); where.set(best.x.id, best.g);
    near.get(old.g).push(old);
  }
}

function arrange(p, before, used) {
  const groups = new Map();
  for (const c of p.picks) { if (!groups.has(c.g)) groups.set(c.g, []); groups.get(c.g).push(c.x); }
  const where = new Map(p.picks.map((c) => [c.x.id, c.g]));
  const e = (x) => x.energy || 3.5;
  let runs = [];
  for (const [g, list] of groups) {
    list.sort((a, b) => e(a) - e(b) || a.bpm - b.bpm || (a.id < b.id ? -1 : 1));
    const k = Math.ceil(list.length / TANDA);
    for (let i = 0; i < k; i++) { const part = list.slice(Math.round(i * list.length / k), Math.round((i + 1) * list.length / k)); runs.push({ g, part, e: part.reduce((a, x) => a + e(x), 0) / part.length }); }
  }
  runs.sort((a, b) => a.e - b.e || mix(hash(a.g), p.s) - mix(hash(b.g), p.s));
  let seq = before.slice(-3); const start = seq.length;
  let last = seq.length ? groupOf(seq[seq.length - 1], p.wanted) : '';
  while (runs.length) {
    // La de menor energía que cambie de género, sin dejar un género acumulado para el final.
    const left = new Map(); for (const r of runs) left.set(r.g, (left.get(r.g) || 0) + 1);
    const full = [...left].find(([g, n]) => g !== last && n > runs.length / 2);
    const r = runs.find((x) => (full ? x.g === full[0] : x.g !== last)) || runs[0];
    runs = runs.filter((x) => x !== r); last = r.g;
    seq = seq.concat(bestOrder(seq, r.part));
  }
  polish(p, seq, start, used, where);
  // Artistas que quedaron pegados: cambiar de lugar dentro del género, o por otra canción parecida.
  const bad = (i, j = i) => { // repeticiones alrededor de las posiciones i y j, sin contar dos veces
    let n = 0; const [a, b] = i < j ? [i, j] : [j, i]; const end = seq.length - 1;
    for (let k = a; k <= Math.min(end, a + 3); k++) n += repeats(seq, k);
    for (let k = Math.max(b, a + 4); k <= Math.min(end, b + 3); k++) n += repeats(seq, k);
    return n;
  };
  for (let turn = 0; turn < 3; turn++) for (let i = start; i < seq.length; i++) {
    if (!repeats(seq, i)) continue;
    let fix = -1; let gain = 0;
    for (let j = start; j < seq.length; j++) {
      if (j === i || where.get(seq[j].id) !== where.get(seq[i].id)) continue;
      const was = bad(i, j); const far = Math.abs(e(seq[i]) - e(seq[j])) * 0.1;
      [seq[i], seq[j]] = [seq[j], seq[i]];
      const g = was - bad(i, j) - far;
      [seq[i], seq[j]] = [seq[j], seq[i]];
      if (g > gain + 1e-9 && g > 0.4) { gain = g; fix = j; }
    }
    if (fix >= 0) [seq[i], seq[fix]] = [seq[fix], seq[i]];
    if (!repeats(seq, i)) continue;
    const old = seq[i]; const was = bad(i);
    for (const c of p.spare) {
      if (c.g !== where.get(old.id) || used.has(c.x.song) || c.x.dur > old.dur || Math.abs(e(c.x) - e(old)) > 1) continue;
      seq[i] = c.x;
      if (bad(i) < was) { used.delete(old.song); used.add(c.x.song); where.set(c.x.id, c.g); break; }
      seq[i] = old;
    }
  }
  return seq.slice(start);
}

function suggest({ event, momentId = null, items, seed = 1, now } = {}) {
  const moments = arr(event && event.moments).filter(isObj);
  const byId = prepare(items);
  const used = new Set();
  for (const m of moments) for (const id of arr(m.tracks)) { const x = byId.get(id); if (x) used.add(x.song); }
  const all = [...byId.values()].filter((x) => x.ok && !used.has(x.song));
  // Manda la fecha del evento; si no tiene, la de hoy.
  const date = validDate(event && event.date);
  const xmas = date ? date.slice(5, 7) === '12' : new Date(now === undefined || now === null ? Date.now() : now).getMonth() === 11;
  const plans = new Map();
  moments.forEach((m, i) => { if (momentId === null || momentId === undefined || m.id === momentId) plans.set(m, plan(m, i, all, byId, seed, xmas)); });
  // Elige primero el momento con menos música para que otro más amplio no se la saque.
  for (const p of [...plans.values()].filter((x) => x.need > 0).sort((a, b) => a.supply / a.need - b.supply / b.need)) choose(p, used);
  const out = Object.create(null); let tail = [];
  for (const m of moments) {
    const heldNow = arr(m.tracks).map((id) => byId.get(id)).filter(Boolean);
    tail = tail.concat(heldNow).slice(-3);
    const p = plans.get(m);
    if (!p) continue;
    const seq = p.picks.length ? arrange(p, tail, used) : [];
    out[m.id] = seq.map((x) => x.id);
    tail = tail.concat(seq).slice(-3);
  }
  return { ...out };
}

// ---------------------------------------------------------------- Totales y salida
function stats(x, get) {
  const lists = x && Array.isArray(x.moments) ? x.moments.map((m) => arr(m && m.tracks)) : [arr(x && x.tracks)];
  const r = { count: 0, seconds: 0, missing: 0 };
  for (const l of lists) for (const id of l) { r.count++; const it = get(id); if (it) r.seconds += Math.max(0, num(it.dur)); else r.missing++; }
  r.seconds = Math.round(r.seconds);
  return r;
}

// safeName cuenta caracteres; Windows cuenta unidades UTF-16.
const fit = (s, max) => { const t = safeName(s, max); return t.length <= max ? t : cut(t, max).replace(/[. ]+$/, '') || 'Sin nombre'; };
const folderOf = (m, i) => `${String(i + 1).padStart(2, '0')} ${fit((m && m.name) || 'Momento', 40)}`;

function toLists(event, pathOf) {
  const parts = arr(event && event.moments).map((m, i) => ({ folders: [folderOf(m, i)], paths: [...new Set(arr(m && m.tracks).map((id) => pathOf(id)).filter(Boolean))] })).filter((l) => l.paths.length);
  const root = { folders: [], paths: [...new Set(parts.flatMap((l) => l.paths))] };
  return parts.length > 1 ? [root, ...parts] : [root];
}

const MAX_REL = 179;
function copyPlan(event, get, destDir) {
  const moments = arr(event && event.moments);
  const ev = fit((event && event.name) || 'Evento', 60);
  const out = []; const taken = new Set();
  moments.forEach((m, i) => {
    const dir = moments.length > 1 ? path.join(ev, folderOf(m, i)) : ev;
    let n = 0;
    for (const id of arr(m && m.tracks)) {
      const it = get(id);
      if (!it || !it.path) continue;
      const file = path.win32.basename(String(it.path)); // entiende / y \
      const x = /\.[a-z0-9]{1,8}$/i.exec(file); const ext = x ? x[0] : '';
      const artist = String(it.artist || '').trim(); const title = String(it.title || '').trim() || file.slice(0, file.length - ext.length);
      const name = [artist && fit(artist, 35), fit(title, 100)].filter(Boolean).join(' - ');
      const room = Math.min(120, MAX_REL - dir.length - 1 - ext.length);
      let rel;
      do { n++; rel = path.join(dir, fit(`${String(n).padStart(3, '0')} - ${name}`, room) + ext); } while (taken.has(rel.toLowerCase()));
      taken.add(rel.toLowerCase());
      out.push({ id, from: it.path, to: path.join(destDir, rel) });
    }
  });
  return out;
}

module.exports = { TEMPLATES, cleanEvent, harmonic, suggest, stats, toLists, copyPlan };
