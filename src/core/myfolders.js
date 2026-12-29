'use strict';
// Las carpetas de la persona, tal como las tiene armadas: se leen los nombres, se adivina qué va en cada una y se puede corregir.
const fs = require('fs');
const path = require('path');
const { norm } = require('./names');
const { normalizeGenre } = require('./genres');

const OTHERS = '_Otros';
const SKIP = /^(?:[._$]|system volume information$|serato)/i; // incluye _Repetidas, _Serato_, _Otros
const CLASSIC = /\b(?:clasic[oa]s?|classics?|viej[oa]s?|old school|retro)\b/;
const MID = /\b(?:no tan (?:viej[oa]s?|nuev[oa]s?|clasic[oa]s?)|intermedi[oa]s?)\b/;
const NEW = /\b(?:nuev[oa]s?|novedades|estrenos?|actual(?:es)?|new)\b/;
const known = (s) => { const g = s.trim() && normalizeGenre(s); return g && !g.unknown ? g : null; };
// «Trap» a secas es el género entero, no solo ese subgénero; y el rap latino también es rap.
const asGenres = (g, text) => { if (/^rap$/.test(text)) return ['Hip-Hop', 'Rap latino', 'Rap argentino']; if (g.sub === 'Trap') return ['Trap y Urbano']; return [g.sub || g.genre]; };

/** Qué va en una carpeta según su nombre. parent: regla de la que la contiene. */
function guess(name, parent = null) {
  let s = norm(name); const rule = { genres: [], when: '', yearFrom: 0, yearTo: 0 };
  const range = s.match(/\b((?:19|20)\d\d)\s+(?:a\s+)?((?:19|20)\d\d)\b/); const one = s.match(/\b((?:19|20)\d\d)s?\b/);
  if (range) { rule.yearFrom = Math.min(range[1], range[2]); rule.yearTo = Math.max(range[1], range[2]); } else if (one) { rule.yearFrom = Number(one[1]); rule.yearTo = /\d{4}s\b/.test(s) ? rule.yearFrom + 9 : rule.yearFrom; } else if (MID.test(s)) rule.when = 'mid'; else if (CLASSIC.test(s)) rule.when = 'classic'; else if (NEW.test(s)) rule.when = 'new';
  s = s.replace(/\b(?:19|20)\d\ds?\b/g, ' ').replace(MID, ' ').replace(CLASSIC, ' ').replace(NEW, ' ').replace(/\s+/g, ' ').trim();
  const inside = parent && parent.genres.length ? parent.genres : null; const found = new Set();
  const fits = (g) => !inside || !g || parent.wide.has(g.genre);
  const whole = known(s); const parts = String(name).split(/[,/+&]| y /i).map((x) => norm(x).replace(/\b(?:19|20)\d\ds?\b/g, '').trim()).filter(Boolean);
  if (parts.length > 1 && parts.every((x) => known(x))) for (const x of parts) for (const g of asGenres(known(x), x)) found.add(g);
  else if (whole && fits(whole)) for (const g of asGenres(whole, s)) found.add(g);
  else if (inside) for (const w of s.split(' ')) { const g = known(w); if (g && fits(g)) { for (const x of asGenres(g, w)) found.add(x); } } // «Funk House» adentro de Electrónica es House
  const dated = !!(rule.when || rule.yearFrom);
  if (!found.size && inside && dated) for (const g of inside) found.add(g); // «2026» adentro de Cumbia
  rule.genres = [...found]; if (!found.size && s && !dated) return { genres: [], when: '', yearFrom: 0, yearTo: 0 };
  return rule;
}
const wideOf = (genres) => new Set(genres.map((g) => { const k = known(g); return k ? k.genre : g; }));

/** Lee solo los NOMBRES de las carpetas, hasta 4 niveles. */
function readTree(root, newId) {
  const out = [];
  const walk = (dir, at, parent) => {
    let list; try { list = fs.readdirSync(dir, { withFileTypes: true }); } catch { return; }
    for (const d of list.filter((x) => x.isDirectory() && !SKIP.test(x.name)).sort((a, b) => a.name.localeCompare(b.name, 'es', { numeric: true }))) {
      if (out.length >= 400) return;
      const rule = guess(d.name, parent); const p = [...at, d.name]; out.push({ id: newId(), path: p, ...rule });
      if (p.length < 4) walk(path.join(dir, d.name), p, { ...rule, wide: wideOf(rule.genres) });
    }
  };
  walk(root, [], null); return out;
}

const hasRule = (f) => !!(f.genres.length || f.when || f.yearFrom || f.yearTo);
const last = (f) => f.path[f.path.length - 1];
const timed = (f) => !!(f.when || f.yearFrom || f.yearTo);
const single = (f) => f.yearFrom && f.yearFrom === f.yearTo;
const byGenre = (f, r) => (!f.genres.length ? 1 : r.sub && f.genres.includes(r.sub) ? 4 : r.genre && f.genres.includes(r.genre) ? 2 : 0);
const byTime = (f, r) => {
  if (f.yearFrom || f.yearTo) return r.year && (!f.yearFrom || r.year >= f.yearFrom) && (!f.yearTo || r.year <= f.yearTo) ? (single(f) ? 1.4 : 1.2) : 0;
  return !f.when ? 0.5 : r.epoch.id === f.when ? 1 : 0;
};
// A igualdad de reglas gana la que tiene bien escrito el género: «CUARTETO 2026» antes que «CUARTEO 2026».
const spelled = (f) => { const n = ` ${norm(f.path[f.path.length - 1])} `; return f.path.length > 1 && n.includes(` ${norm(f.path[0])} `) ? 0.05 : 0; };
const score = (f, r) => { const g = byGenre(f, r); const t = byTime(f, r); return g && t ? g + t + f.path.length * 0.1 + spelled(f) : 0; };
const top = (list, f) => { let best = null; let max = 0; for (const x of list) { const v = f(x); if (v > max) { max = v; best = x; } } return best; };

/** Carpetas (como lista) para una canción. grow: crear los años que faltan con el mismo nombre. */
function place(r, tree, { grow = true } = {}) {
  const usable = tree.filter(hasRule); const best = top(usable, (f) => score(f, r));
  if (best && timed(best)) return best.path;
  if (r.year) {
    // No hay carpeta para ese año: lo más viejo que tus carpetas de año va a clásicos; lo demás estrena carpeta.
    const like = usable.filter((f) => byGenre(f, r) && timed(f) && (!best || byGenre(f, r) >= byGenre(best, r))); const years = like.filter(single);
    const classic = top(like.filter((f) => f.when === 'classic'), (f) => byGenre(f, r) + spelled(f));
    if (classic && r.epoch.id !== 'new' && (!years.length || r.year < Math.min(...years.map((f) => f.yearFrom)))) {
      // Si la persona usa «no tan viejo» en algún género, los que no lo tienen lo estrenan con el mismo estilo de nombre.
      const mid = grow && r.epoch.id === 'mid' && usable.find((f) => f.when === 'mid'); const word = mid && last(mid).match(/no\s+tan\s+\p{L}+|intermedi[oa]s?/iu);
      if (word) { const p = [...classic.path]; const n = p[p.length - 1].replace(/cl[aá]sic[oa]s?|viej[oa]s?/iu, word[0]); if (n !== p[p.length - 1]) { p[p.length - 1] = n; return p; } }
      return classic.path;
    }
    const model = grow && top(years, (f) => byGenre(f, r) + spelled(f) + f.yearFrom / 1e5);
    if (model) { const p = [...model.path]; p[p.length - 1] = p[p.length - 1].replace(String(model.yearFrom), String(r.year)); return p; }
  }
  return best ? best.path : [OTHERS, r.genre || 'Sin género'];
}

/** Si la canción ya está en una de las carpetas, dónde. root: carpeta que contiene a todas. */
function already(file, root, tree) {
  if (!root) return null;
  const rel = path.relative(root, path.dirname(file)); if (!rel || rel.startsWith('..') || path.isAbsolute(rel)) return null;
  const at = rel.split(path.sep); const low = at.map((x) => x.toLowerCase());
  const hit = tree.filter((f) => f.path.length <= at.length && f.path.every((x, i) => x.toLowerCase() === low[i])).sort((a, b) => b.path.length - a.path.length)[0];
  if (!hit) return null;
  const manual = !hasRule(hit); const kids = tree.some((f) => f.path.length > hit.path.length && hit.path.every((x, i) => x === f.path[i]));
  return { at, manual, filed: manual || !kids };
}
module.exports = { OTHERS, guess, readTree, place, already, hasRule };
