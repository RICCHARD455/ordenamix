'use strict';
// Pistas que ya están en la PC: las carpetas de la persona, el nombre de la canción y los otros temas del mismo artista.
// No usa internet. Una pista nunca le gana a lo cargado a mano y cada una dice de dónde salió.
const { identify, norm, splitArtists } = require('./names');
const { normalizeGenre, pickGenre } = require('./genres');

// Carpetas que arma la propia app: usarlas sería repetir lo que ya se había decidido.
const OWN = /^(?:sin (?:genero|ano|bpm|analizar)|artista desconocido|intermedia \d{4} \d{4}|clasicos hasta \d{4}|musica nueva \d{4}(?: \d{4})?|[1-6] (?:chill|suave|media|movida|fuerte|explosiva)|lenta|media|rapida|repetidas|otros)$/;
const EPOCH = /\b(?:no tan (?:viej|nuev)[oa]s?|clasic[oa]s?|classics?|viej[oa]s?|nuev[oa]s?|retro|hits?|exitos|lo mejor(?: de)?|temas?|musica|canciones|playlist|mix|set|varios|varias|remix(?:es)?|top)\b/g;
const YEAR = /\b(?:19[5-9]\d|20[0-4]\d)\b/g;
const cache = new Map();
const known = (s) => { if (!s) return null; if (cache.has(s)) return cache.get(s); const g = normalizeGenre(s); const v = g && !g.unknown ? g : null; if (cache.size > 40000) cache.clear(); cache.set(s, v); return v; };

/** Lo que dice el camino de carpetas: { genre, sub, clean } o null. El año no se usa: medido con música real, acertaba 3 de cada 10. */
function folderClue(segs) {
  const n = segs.map(norm); if (n.some((s) => OWN.test(s))) return null;
  let base = null; let sub = ''; let clean = false;
  segs.forEach((raw, i) => {
    const text = n[i].replace(YEAR, ' ').replace(EPOCH, ' ').replace(/\s+/g, ' ').trim(); const g = known(text);
    const exact = text.split(' ').length <= 3;
    if (g && g.specificity > 0 || (g && exact)) {
      if (!base || (base.specificity === 0 && g.specificity > 0)) { base = g; sub = g.sub || ''; clean = exact; } else if (g.genre === base.genre && g.sub) { sub = g.sub; clean = clean || exact; }
    }
  });
  return base ? { genre: base.genre, sub, clean } : null;
}

// Géneros que, si aparecen en el título, hablan de la canción y no de otra cosa.
const TITLE = /\b(?:rkt|cachengue|cumbia(?: (?:villera|santafesina|420))?|cuarteto|guaracha|aleteo|techengue|reggaeton|dembow|bachata|merengue|tech house|afro house|deep house|progressive house|hard techno|minimal|techno|house|trance|drum and bass|dubstep|phonk|chacarera|chamame|zamba|salsa|funk brasil(?:eno)?|brazilian funk)\b/g;
function titleClue(t) {
  const text = [(t.tag && t.tag.title) || '', t.name || ''].join(' | '); const loud = (text.match(/[([][^()[\]]*[)\]]|\s-\s[^|()[\]]*$/g) || []).map(norm).join(' ');
  const a = loud.match(TITLE); if (a && /\b(?:remix|version|mix|edit|rkt|cumbia|cuarteto|guaracha|cachengue|techengue)\b/.test(loud)) return { raw: a[0], weight: 2.2 };
  const b = norm(text).match(/\b(?:rkt|cachengue|guaracha|techengue|cumbia (?:villera|santafesina|420))\b/); return b ? { raw: b[0], weight: 1.6 } : null;
}

const top = (m) => { let k = ''; let n = 0; let all = 0; for (const [a, b] of m) { all += b; if (b > n) { n = b; k = a; } } return { k, n, share: all ? n / all : 0 }; };
const add = (m, k) => m.set(k, (m.get(k) || 0) + 1);
const dirOf = (p) => p.slice(0, Math.max(p.lastIndexOf('/'), p.lastIndexOf('\\'), 0));

/** Aprende de toda la biblioteca. Devuelve una función: canción -> { cands, sub(genre) }. */
function buildClues(tracks, { trustTagGenre = true, id = identify } = {}) {
  const dirs = new Map(); const artists = new Map(); const own = new Map();
  for (const t of tracks) {
    const d = dirOf(t.path); let f = dirs.get(d);
    if (!f) { f = { clue: folderClue(d.split(/[\\/]/)), yes: 0, no: 0 }; dirs.set(d, f); }
    const c = []; if (t.man && t.man.genre) c.push({ raw: t.man.sub || t.man.genre, weight: 9, source: 'manual' }); if (trustTagGenre && t.tag && t.tag.genre) c.push({ raw: t.tag.genre, weight: 3, source: 'etiqueta' }); if (t.on && t.on.genres) c.push(...t.on.genres);
    const g = c.length ? pickGenre(c) : null; const x = g && !g.unknown ? g : null; own.set(t, { f, x });
    if (f.clue && x && x.genre !== 'Pop' && x.genre !== 'Latino') { if (x.genre === f.clue.genre) f.yes++; else f.no++; }
  }
  // Una carpeta cuyo nombre no coincide con lo que tiene adentro no sirve de pista.
  for (const f of dirs.values()) if (f.clue && f.yes + f.no >= 8 && f.yes / (f.yes + f.no) < 0.35) f.clue = null;
  for (const [t, { f, x }] of own) {
    const g = x || f.clue; if (!g) continue; const main = norm(id(t).main); if (!main) continue;
    let a = artists.get(main); if (!a) { a = { g: new Map(), s: new Map() }; artists.set(main, a); } add(a.g, g.genre); if (g.sub) add(a.s, `${g.genre}\u0001${g.sub}`);
  }
  const learned = new Map();
  for (const [k, a] of artists) { const g = top(a.g); if (g.n < 2 || g.share < 0.7) continue; const s = top(a.s); const [sg, sn] = s.k.split('\u0001'); learned.set(k, { genre: g.k, sub: sg === g.k && s.n >= 2 && s.share >= 0.6 ? sn : '', n: g.n }); }
  const ofArtist = (t) => { const i = id(t); const hit = learned.get(norm(i.main)); if (hit) return hit; for (const a of splitArtists(i.artist).slice(1, 4)) { const x = learned.get(norm(a)); if (x && x.n >= 4) return { ...x, sub: '' }; } return null; };
  return (t) => {
    const f = (dirs.get(dirOf(t.path)) || {}).clue || null; const a = ofArtist(t); const w = titleClue(t); const cands = [];
    if (f) cands.push({ raw: f.sub || f.genre, weight: f.clean ? 2.4 : 1.4, source: 'carpeta' }); if (w) cands.push({ ...w, source: 'título' }); if (a) cands.push({ raw: a.sub || a.genre, weight: 1.5, source: 'artista' });
    return { cands, sub: (genre) => (f && f.genre === genre && f.sub) || (a && a.genre === genre && a.sub) || '' };
  };
}
module.exports = { buildClues, folderClue, titleClue };
