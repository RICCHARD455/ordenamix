'use strict';
// Rankings de varios servicios. Lee tablas públicas y las deja todas con la misma forma. Todo lo que llega se trata como texto.
const REGION = { es: new Intl.DisplayNames(['es'], { type: 'region' }), en: new Intl.DisplayNames(['en'], { type: 'region' }) };
const place = (c) => (c === 'global' ? 'Mundo' : c.toUpperCase());
const inEnglish = (c) => REGION.en.of(c.toUpperCase());
const clip = (s) => String(s == null ? '' : s).replace(/[\u0000-\u001f\u007f\ufeff]/g, '').trim().slice(0, 300);
const ENT = { amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ' };
const plain = (s) => clip(s.replace(/<[^>]*>/g, '').replace(/&(#x[0-9a-f]{1,6}|#\d{1,7}|[a-z]+);/gi, (m, e) => { if (e[0] !== '#') return ENT[e.toLowerCase()] || m; const n = e[1].toLowerCase() === 'x' ? parseInt(e.slice(2), 16) : +e.slice(1); return n > 31 && n < 0x110000 ? String.fromCodePoint(n) : ''; }));

// Tablas de kworb.net: reproducciones diarias de Spotify y vistas semanales de YouTube.
function readKworb(html) {
  const d = /(20\d{2})\/(\d{2})\/(\d{2})/.exec(html); const head = [...html.matchAll(/<th[^>]*>([^]*?)<\/th>/g)].map((m) => plain(m[1])); const col = head.findIndex((x) => x === 'Artist and Title' || x === 'Track'); const plays = head.indexOf('Streams');
  const rows = [];
  for (const [, tr] of html.matchAll(/<tr[^>]*>([^]*?)<\/tr>/g)) {
    const c = [...tr.matchAll(/<td[^>]*>([^]*?)(?=<td|<\/td>|$)/g)].map((m) => plain(m[1])); if (c.length < 5 || !/^\d{1,3}$/.test(c[0])) continue;
    const m = /^(.*?) - (.*)$/.exec(c[col < 0 ? 2 : col] || ''); if (!m || !m[2]) continue; const w = /\s*\(w\/ (.*)\)$/.exec(m[2]);
    const sp = /track\/([A-Za-z0-9]{22})/.exec(tr); const yt = /video\/([\w-]{11})(?![\w-])/.exec(tr);
    rows.push({ pos: +c[0], artist: m[1] + (w ? `, ${w[1]}` : ''), title: w ? m[2].slice(0, w.index) : m[2], year: 0, genres: [], plays: plays < 0 ? 0 : Number((c[plays] || '').replace(/[^\d]/g, '')) || 0,
      url: sp ? `https://open.spotify.com/track/${sp[1]}` : yt ? `https://www.youtube.com/watch?v=${yt[1]}` : '' });
  }
  return { date: d ? `${d[1]}-${d[2]}-${d[3]}` : '', rows };
}
function csv(text, each) {
  let f = []; let c = ''; let q = false; const end = () => { f.push(c); c = ''; const r = f; f = []; each(r); };
  for (let i = 0; i < text.length; i++) { const x = text[i]; if (q) { if (x !== '"') c += x; else if (text[i + 1] === '"') { c += '"'; i++; } else q = false; } else if (x === '"') q = true; else if (x === ',') { f.push(c); c = ''; } else if (x === '\n') end(); else if (x !== '\r') c += x; }
  if (c || f.length) end();
}
function readShazam(text) {
  const d = new Date(`${(/(\d{1,2} \w+ 20\d{2})/.exec(text) || [])[1]} UTC`); const rows = [];
  csv(text, (r) => { if (/^\d{1,3}$/.test(r[0]) && r[1] && r[2]) rows.push({ pos: +r[0], artist: clip(r[1]), title: clip(r[2]), year: 0, genres: [], url: '' }); });
  return { date: Number.isNaN(+d) ? '' : d.toISOString().slice(0, 10), rows };
}
// Archivo público con todas las semanas del Hot 100: interesa la última.
function readBillboard(text) {
  let head = null; let date = ''; let rows = [];
  csv(text, (r) => { if (!head) { head = Object.fromEntries(r.map((k, i) => [k, i])); if (!('chart_week' in head && 'title' in head && 'performer' in head && 'current_week' in head)) throw new Error('La tabla cambió de formato'); return; }
    const w = r[head.chart_week]; if (!/^\d{4}-\d\d-\d\d$/.test(w) || w < date) return; if (w > date) { date = w; rows = []; }
    const pos = +r[head.current_week]; if (pos > 0 && pos <= 100) rows.push({ pos, artist: clip(r[head.performer]).replace(/ (?:Featuring|With|Duet With) /i, ' feat. '), title: clip(r[head.title]), year: 0, genres: [], url: '' }); });
  return { date, rows: rows.sort((a, b) => a.pos - b.pos) };
}

const cc = (a) => (a === 'global' || /^[a-z]{2}$/.test(a) ? a : 'ar');
const SERVICES = {
  apple: { name: 'Apple Music', world: false, async get(on, c) { const d = await on.json(`https://rss.marketingtools.apple.com/api/v2/${c}/music/most-played/100/songs.json`); const u = new Date((d.feed && d.feed.updated) || NaN);
    return { date: Number.isNaN(+u) ? '' : u.toISOString().slice(0, 10), rows: ((d.feed && d.feed.results) || []).map((x, i) => ({ pos: i + 1, artist: clip(x.artistName), title: clip(x.name), year: parseInt(x.releaseDate, 10) || 0, genres: (x.genres || []).map((g) => String(g.name)).filter((g) => !/^m[uú]sic/i.test(g) || / /.test(g)), url: String(x.url || '') })) }; } },
  spotify: { name: 'Spotify', world: true, get: async (on, c) => readKworb(await on.text(`https://kworb.net/spotify/country/${c}_daily.html`)) },
  shazam: { name: 'Shazam', world: true, get: async (on, c) => readShazam(await on.text(`https://www.shazam.com/services/charts/csv/top-200/${c === 'global' ? 'world' : { cz: 'czech-republic', tr: 'turkey' }[c] || inEnglish(c).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/&/g, 'and').replace(/[^a-z]+/g, '-')}`)) },
  youtube: { name: 'YouTube', world: false, get: async (on, c) => readKworb(await on.text(`https://kworb.net/youtube/insights/${c === 'gb' ? 'uk' : c}.html`)) },
  lastfm: { name: 'Last.fm', world: true, key: 'lastfm', async get(on, c) { const k = on.keys().lastfm; if (!k) throw new Error('Falta tu clave de Last.fm en Ajustes');
    const d = await on.json(`https://ws.audioscrobbler.com/2.0/?format=json&limit=100&api_key=${encodeURIComponent(k)}&method=${c === 'global' ? 'chart.gettoptracks' : `geo.gettoptracks&country=${encodeURIComponent(inEnglish(c))}`}`);
    return { date: '', rows: [].concat((d.tracks && d.tracks.track) || []).map((x, i) => ({ pos: i + 1, artist: clip(x.artist && x.artist.name), title: clip(x.name), year: 0, genres: [], url: String(x.url || '') })) }; } },
};
const MIX = ['spotify', 'apple', 'youtube', 'shazam', 'lastfm'];

/** Un ranking. Devuelve { name, date, rows, parts, failed }. parts: los rankings sueltos que se bajaron de paso. */
async function chart(on, kind, arg, { key = (x) => `${x.artist}|${x.title}`.toLowerCase(), now = Date.now() } = {}) {
  if (kind === 'deezer') { const g = Number(arg) || 0; const d = await on.json(`https://api.deezer.com/chart/${g}/tracks?limit=100`); return { name: `Deezer ${g}`, date: '', rows: (d.data || []).map((x, i) => ({ pos: i + 1, artist: clip(x.artist && x.artist.name), title: clip(x.title), year: 0, genres: [], url: String(x.link || '') })) }; }
  if (kind === 'billboard') { const r = readBillboard(await on.text('https://raw.githubusercontent.com/utdata/rwd-billboard-data/main/data-out/hot-100-current.csv', 60e6)); if (!r.rows.length) throw new Error('Billboard no devolvió canciones'); return { name: 'Billboard Hot 100', ...r }; }
  const c = cc(String(arg));
  if (kind !== 'todos') {
    const s = SERVICES[kind]; if (!s) throw new Error('Ese ranking no existe'); if (c === 'global' && !s.world) throw new Error(`${s.name} no tiene ranking mundial. Elegí un país`);
    let r; try { r = await s.get(on, c); } catch (e) { if (/respondió 404/.test(e.message)) throw new Error(`${s.name} no publica ranking de ${c === 'global' ? 'todo el mundo' : REGION.es.of(c.toUpperCase())}`); throw e; }
    if (!r.rows.length) throw new Error(`${s.name} no devolvió canciones. Probá más tarde`); return { name: `${s.name} ${place(c)}`, date: r.date, rows: r.rows.slice(0, 200) };
  }
  // Todos juntos: suma más estar arriba y estar en varios servicios. Un ranking de hace más de tres semanas no cuenta.
  const use = MIX.filter((k) => (c !== 'global' || SERVICES[k].world) && (!SERVICES[k].key || on.keys()[SERVICES[k].key])); const failed = []; const parts = []; const got = await Promise.allSettled(use.map((k) => chart(on, k, c)));
  got.forEach((g, i) => { const n = SERVICES[use[i]].name; if (g.status !== 'fulfilled') { failed.push(n); return; } if (g.value.date && now - Date.parse(g.value.date) > 21 * 864e5) { failed.push(`${n} (desactualizado)`); return; } parts.push({ ...g.value, service: n }); });
  if (!parts.length) throw new Error('No respondió ningún servicio. Revisá tu conexión');
  const m = new Map();
  for (const p of parts) { const seen = new Set(); for (const x of p.rows.slice(0, 100)) { const k = key(x); if (!k || seen.has(k)) continue; seen.add(k); let o = m.get(k); if (!o) m.set(k, o = { ...x, plays: 0, score: 0, where: [] }); o.score += 100 / (x.pos + 9); o.where.push({ s: p.service, pos: x.pos }); o.year = o.year || x.year; o.url = o.url || x.url; if (!o.genres.length) o.genres = x.genres; if (p.service === 'Spotify') o.plays = x.plays || 0; } }
  const rows = [...m.values()].sort((a, b) => b.score - a.score).slice(0, 200).map(({ score, ...x }, i) => ({ ...x, pos: i + 1 }));
  return { name: `Todos ${place(c)}`, date: '', rows, parts, failed };
}

module.exports = { chart, readKworb, readShazam, readBillboard, KINDS: ['todos', 'billboard', 'deezer', ...Object.keys(SERVICES)] };
