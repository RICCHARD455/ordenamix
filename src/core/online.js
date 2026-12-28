'use strict';
// Consulta servicios de música públicos. Solo salen a internet el artista y el título: nunca archivos, rutas ni datos del usuario.
const { norm, coreTitle, detectVersion, similar, splitArtists, sameArtist } = require('./names');

const HOSTS = {
  'api.deezer.com': 105, 'itunes.apple.com': 3100, 'rss.marketingtools.apple.com': 500, 'musicbrainz.org': 1100,
  'ws.audioscrobbler.com': 250, 'accounts.spotify.com': 500, 'api.spotify.com': 350, 'api.github.com': 1000,
};
const SAME_YEAR = new Set(['Original', 'Extended', 'Instrumental', 'Acapella']);

class Online {
  constructor({ fetch, userAgent, keys = () => ({}), country = () => 'ar', wait } = {}) {
    this.fetch = fetch; this.ua = userAgent; this.keys = keys; this.country = country;
    this.next = {}; this.down = {}; this.fails = {}; this.cache = new Map(); this.spToken = null;
    this.wait = wait || ((ms) => new Promise((r) => setTimeout(r, ms)));
  }

  async json(url, opt = {}, attempt = 0) {
    const u = new URL(url);
    if (u.protocol !== 'https:' || !(u.hostname in HOSTS)) throw new Error('Dirección no permitida');
    if (this.down[u.hostname] > Date.now()) throw new Error('Servicio en pausa');
    const now = Date.now();
    const at = Math.max(now, this.next[u.hostname] || 0);
    this.next[u.hostname] = at + HOSTS[u.hostname];
    if (at > now) await this.wait(at - now);
    let res;
    try {
      res = await this.fetch(u.href, { method: opt.method || 'GET', body: opt.body, redirect: 'error', credentials: 'omit',
        headers: { Accept: 'application/json', 'User-Agent': this.ua, ...(opt.headers || {}) }, signal: AbortSignal.timeout(15000) });
    } catch (e) { this.fail(u.hostname); throw e; }
    if ((res.status === 429 || res.status === 503 || res.status === 403) && attempt < 3) {
      const ra = Math.min(60, Number(res.headers.get('retry-after')) || 0);
      const pause = Math.max(ra * 1000, 2000 * 2 ** attempt);
      this.next[u.hostname] = Date.now() + pause;
      return this.json(url, opt, attempt + 1);
    }
    if (!res.ok) { if (res.status !== 404) this.fail(u.hostname); throw new Error(`${u.hostname} respondió ${res.status}`); }
    const txt = await res.text();
    if (txt.length > 8e6) throw new Error('Respuesta demasiado grande');
    const data = JSON.parse(txt);
    if (data && data.error && data.error.code === 4 && attempt < 3) { this.next[u.hostname] = Date.now() + 5000; return this.json(url, opt, attempt + 1); }
    this.fails[u.hostname] = 0;
    return data;
  }

  fail(h) { this.fails[h] = (this.fails[h] || 0) + 1; if (this.fails[h] >= 6) { this.down[h] = Date.now() + 5 * 60000; this.fails[h] = 0; } }

  async cached(key, fn) {
    if (this.cache.has(key)) return this.cache.get(key);
    const p = fn(); this.cache.set(key, p);
    if (this.cache.size > 6000) this.cache.delete(this.cache.keys().next().value);
    try { return await p; } catch (e) { this.cache.delete(key); throw e; }
  }

  // ¿El resultado es de verdad la misma canción?
  static match(r, artist, title, dur) {
    const v = detectVersion(title); const vr = SAME_YEAR.has(r.version) ? 'Original' : r.version;
    const vv = SAME_YEAR.has(v.name) ? 'Original' : v.name;
    const a = Math.max(sameArtist(artist, r.main), sameArtist(artist, r.artist), ...splitArtists(artist).map((x) => sameArtist(x, r.main)));
    const t = similar(coreTitle(title), r.core);
    if (a < 0.85 || t < 0.75) return 0;
    if (vv !== vr) return 0.3; // misma canción, otra versión: sirve para el género, no para el año
    if (vv === 'Remix' && r.versionKey && v.key && similar(r.versionKey, v.key) < 0.5) return 0.3;
    const d = dur && r.dur ? Math.abs(dur - r.dur) : 0;
    return (a + t) / 2 - (d > 60 ? 0.1 : 0);
  }

  async deezer(r, deep = false) {
    const clean = (s) => s.replace(/["\\]/g, ' ');
    let q = `artist:"${clean(r.main)}" track:"${clean(r.core)}"`;
    let d = await this.json(`https://api.deezer.com/search?limit=15&q=${encodeURIComponent(q)}`);
    if (!(d.data || []).length) d = await this.json(`https://api.deezer.com/search?limit=15&q=${encodeURIComponent(`${clean(r.main)} ${clean(r.core)}`)}`);
    const hits = (d.data || []).map((x) => ({ x, m: Online.match(r, x.artist && x.artist.name, x.title, x.duration) })).filter((h) => h.m > 0);
    if (!hits.length) return null;
    hits.sort((a, b) => b.m - a.m || (b.x.rank || 0) - (a.x.rank || 0));
    const out = { source: 'Deezer', genres: [], pop: Math.round(Math.max(...hits.map((h) => h.x.rank || 0)) / 10000), url: hits[0].x.link };
    // El álbum trae el género y la fecha juntos, y queda guardado para las otras canciones del mismo disco.
    const album = (id) => this.cached('dz:' + id, () => this.json(`https://api.deezer.com/album/${id}`));
    const use = [hits[0], ...hits.slice(1).filter((h) => h.m >= 0.6).slice(0, deep ? 1 : 0)]; const years = [];
    for (const h of use) {
      const id = Number(h.x.album && h.x.album.id); if (!id) continue; const al = await album(id); if (h === hits[0]) out.genres = ((al.genres && al.genres.data) || []).map((g) => String(g.name));
      const y = parseInt(al.release_date, 10); if (h.m >= 0.6 && y > 1900) years.push(y);
    }
    if (years.length) out.year = Math.min(...years);
    return out;
  }

  async itunes(r) {
    const c = /^[a-z]{2}$/.test(this.country()) ? this.country() : 'us';
    const d = await this.json(`https://itunes.apple.com/search?entity=song&limit=25&country=${c}&term=${encodeURIComponent(`${r.main} ${r.core}`)}`);
    const hits = (d.results || []).map((x) => ({ x, m: Online.match(r, x.artistName, x.trackName, (x.trackTimeMillis || 0) / 1000) })).filter((h) => h.m > 0);
    if (!hits.length) return null;
    const years = hits.filter((h) => h.m >= 0.6).map((h) => parseInt(h.x.releaseDate, 10)).filter((y) => y > 1900);
    hits.sort((a, b) => b.m - a.m);
    return { source: 'Apple Music', year: years.length ? Math.min(...years) : 0, genres: [...new Set(hits.slice(0, 3).map((h) => h.x.primaryGenreName).filter(Boolean))], url: hits[0].x.trackViewUrl };
  }

  async musicbrainz(r) {
    const esc = (s) => s.replace(/["\\]/g, ' ');
    const d = await this.json(`https://musicbrainz.org/ws/2/recording?fmt=json&limit=50&query=${encodeURIComponent(`recording:"${esc(r.core)}" AND artist:"${esc(r.main)}"`)}`);
    const art = (x) => (x['artist-credit'] || []).map((a) => a.name).join(', ');
    const hits = (d.recordings || []).map((x) => ({ x, m: x.score >= 80 && !x.video ? Online.match(r, art(x), x.title + (x.disambiguation ? ` (${x.disambiguation})` : ''), (x.length || 0) / 1000) : 0 })).filter((h) => h.m > 0);
    if (!hits.length) return null;
    const years = hits.filter((h) => h.m >= 0.6).map((h) => parseInt(h.x['first-release-date'], 10)).filter((y) => y > 1900);
    const tags = hits.flatMap((h) => (h.x.tags || []).map((t) => t.name));
    const out = { source: 'MusicBrainz', year: years.length ? Math.min(...years) : 0, genres: [...new Set(tags)].slice(0, 6), artistGenres: [] };
    const aid = hits[0].x['artist-credit'] && hits[0].x['artist-credit'][0] && hits[0].x['artist-credit'][0].artist && hits[0].x['artist-credit'][0].artist.id;
    if (/^[0-9a-f-]{36}$/.test(aid || '')) {
      try {
        const a = await this.cached('mb:' + aid, () => this.json(`https://musicbrainz.org/ws/2/artist/${aid}?fmt=json&inc=genres`));
        out.artistGenres = (a.genres || []).sort((x, y) => y.count - x.count).slice(0, 4).map((g) => g.name);
      } catch { /* sin géneros de artista */ }
    }
    return out;
  }

  async lastfm(r) {
    const key = this.keys().lastfm; if (!key) return null;
    const base = `https://ws.audioscrobbler.com/2.0/?format=json&autocorrect=1&api_key=${encodeURIComponent(key)}&artist=${encodeURIComponent(r.main)}`;
    const d = await this.json(`${base}&method=track.getInfo&track=${encodeURIComponent(r.core)}`);
    const t = d.track; if (!t) return null;
    let tags = [].concat((t.toptags && t.toptags.tag) || []).map((x) => x.name);
    if (!tags.length) {
      const a = await this.cached('lf:' + norm(r.main), () => this.json(`${base}&method=artist.getTopTags`));
      tags = [].concat((a.toptags && a.toptags.tag) || []).slice(0, 5).map((x) => x.name);
    }
    return { source: 'Last.fm', genres: tags.slice(0, 5), plays: Number(t.playcount) || 0 };
  }

  async spotify(r) {
    const k = this.keys(); if (!k.spotifyId || !k.spotifySecret) return null;
    if (!this.spToken || this.spToken.exp < Date.now()) {
      const t = await this.json('https://accounts.spotify.com/api/token', { method: 'POST', body: 'grant_type=client_credentials',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded', Authorization: 'Basic ' + Buffer.from(`${k.spotifyId}:${k.spotifySecret}`).toString('base64') } });
      this.spToken = { v: t.access_token, exp: Date.now() + (t.expires_in - 60) * 1000 };
    }
    const d = await this.json(`https://api.spotify.com/v1/search?type=track&limit=10&q=${encodeURIComponent(`artist:${r.main} track:${r.core}`)}`, { headers: { Authorization: 'Bearer ' + this.spToken.v } });
    const hits = ((d.tracks && d.tracks.items) || []).filter(Boolean).map((x) => ({ x, m: Online.match(r, (x.artists || []).map((a) => a.name).join(', '), x.name, x.duration_ms / 1000) })).filter((h) => h.m >= 0.6);
    if (!hits.length) return null;
    const ys = hits.map((h) => parseInt(h.x.album && h.x.album.release_date, 10)).filter((y) => y > 1900);
    return { source: 'Spotify', year: ys.length ? Math.min(...ys) : 0, genres: [], pop: Math.max(...hits.map((h) => h.x.popularity || 0)) };
  }

  // Se busca en dos vueltas: primero los servicios rápidos, para ver año y género enseguida; después los lentos.
  async gather(list) {
    const errors = []; const got = await Promise.all(list.map(([n, f]) => f().catch((e) => { errors.push(`${n}: ${e.message}`); return null; }))); return { parts: got.filter(Boolean), errors };
  }

  static merge(on, parts) {
    const W = { Deezer: 1, 'Apple Music': 1.2, MusicBrainz: 2, 'Last.fm': 2, Spotify: 1 };
    const o = { ok: true, years: { ...on.years }, genres: [...(on.genres || [])], sources: [...(on.sources || [])], pop: on.pop || 0, plays: on.plays || 0, at: Date.now() };
    for (const p of parts) {
      if (!o.sources.includes(p.source)) o.sources.push(p.source);
      if (p.year) o.years[p.source] = p.year;
      if (p.genres && p.genres.length) o.genres.push({ raw: p.genres.map(String), weight: W[p.source], source: p.source });
      if (p.artistGenres && p.artistGenres.length) o.genres.push({ raw: p.artistGenres, weight: 1.2, source: p.source });
      o.pop = Math.max(o.pop, p.pop || 0); o.plays = Math.max(o.plays, p.plays || 0);
    }
    return o;
  }

  /** Primera vuelta. `pend` avisa que falta la segunda. */
  async quick(r, { precise = true } = {}) {
    if (!r.main || !r.core) return { ok: false, reason: 'Falta el artista o el título' };
    const { parts, errors } = await this.gather([['Deezer', () => this.deezer(r, !precise)], ['Last.fm', () => this.lastfm(r)], ['Spotify', () => this.spotify(r)]]);
    if (!parts.length) {
      if (errors.length) { const e = new Error(errors.join('; ')); e.network = true; throw e; }
      return { ok: false, reason: 'Todavía no apareció', pend: true, at: Date.now() };
    }
    const o = Online.merge({}, parts); o.partial = errors.length > 0; o.pend = precise || !Object.keys(o.years).length || !o.genres.length; return o;
  }

  /** Segunda vuelta: MusicBrainz confirma el año original. Apple admite pocas consultas, así que se usa solo si falta algo. */
  async deep(r, on, { precise = true } = {}) {
    const a = precise ? await this.gather([['MusicBrainz', () => this.musicbrainz(r)]]) : { parts: [], errors: [] };
    let o = a.parts.length ? Online.merge(on, a.parts) : on; let errors = a.errors;
    if (!o.ok || !Object.keys(o.years || {}).length || !(o.genres || []).length) { const b = await this.gather([['Apple Music', () => this.itunes(r)]]); errors = [...errors, ...b.errors]; if (b.parts.length) o = Online.merge(o, b.parts); }
    if (!o.ok && errors.length) { const e = new Error(errors.join('; ')); e.network = true; throw e; }
    if (!o.ok) return { ok: false, reason: 'No apareció en ningún servicio', at: Date.now() };
    return { ...o, partial: !!on.partial || errors.length > 0, pend: false, at: Date.now() };
  }

  async lookup(r, opt) { const on = await this.quick(r, opt); return on.pend ? this.deep(r, on, opt) : on; }

  async chart(kind, arg) {
    if (kind === 'apple') {
      const c = /^[a-z]{2}$/.test(arg) ? arg : 'ar';
      const d = await this.json(`https://rss.marketingtools.apple.com/api/v2/${c}/music/most-played/100/songs.json`);
      return ((d.feed && d.feed.results) || []).map((x, i) => ({ pos: i + 1, artist: String(x.artistName), title: String(x.name), year: parseInt(x.releaseDate, 10) || 0,
        genres: (x.genres || []).map((g) => g.name).filter((g) => !/^m[uú]sic/i.test(g) || / /.test(g)), url: x.url }));
    }
    const d = await this.json(`https://api.deezer.com/chart/${Number(arg) || 0}/tracks?limit=100`);
    return (d.data || []).map((x, i) => ({ pos: i + 1, artist: String(x.artist && x.artist.name), title: String(x.title), year: 0, genres: [], url: x.link }));
  }
}

module.exports = { Online, HOSTS };
