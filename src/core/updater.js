'use strict';
// Busca versiones nuevas en GitHub, baja el instalador y lo comprueba. Nunca lo ejecuta: eso lo decide quien usa esta clase.
// La app no está firmada: la confianza es HTTPS + la cuenta de GitHub del proyecto. El SHA-256 detecta archivos dañados
// o cambiados después de publicar, pero no protege si alguien toma el control del repositorio.
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { Readable } = require('stream');

const API = 'api.github.com';
const HOSTS = new Set(['github.com', 'objects.githubusercontent.com', 'release-assets.githubusercontent.com', API]);
const MAX_EXE = 400 * 1024 * 1024;
const MAX_SUMS = 64 * 1024;
const MAX_JSON = 8 * 1024 * 1024;
const MAX_NOTES = 4000;
const SUMS = 'SHA256SUMS.txt';
const FOLDER = /^ordenamix-act-[0-9a-f]{32}$/;
const SLUG = /^[A-Za-z0-9](?:[A-Za-z0-9-]{0,38})\/(?!\.{1,2}$)[A-Za-z0-9._-]{1,100}$/;
const NUM = '(0|[1-9]\\d{0,5})';
const VERSION = new RegExp(`^${NUM}\\.${NUM}\\.${NUM}$`);

class UpdateError extends Error {
  constructor(message, extra) { super(message); this.name = 'UpdateError'; Object.assign(this, extra); }
}

const parse = (v) => { const m = typeof v === 'string' && v.length < 24 ? VERSION.exec(v) : null; return m ? m.slice(1).map(Number) : null; };
const compare = (a, b) => a[0] - b[0] || a[1] - b[1] || a[2] - b[2];

function allowed(url, hosts = HOSTS) {
  try {
    const u = new URL(url);
    return u.protocol === 'https:' && hosts.has(u.hostname) && !u.port && !u.username && !u.password;
  } catch { return false; }
}

// Deja las notas en texto plano: sin HTML, sin caracteres de control ni los que invierten el sentido del texto.
function cleanNotes(raw) {
  if (typeof raw !== 'string') return '';
  let s = raw.slice(0, 16000).toWellFormed().replace(/\r\n?|[\u2028\u2029]/g, '\n')
    .replace(/[\u0000-\u0008\u000b-\u001f\u007f-\u009f\u061c\u200b\u200e\u200f\u202a-\u202e\u2060-\u206f\ufeff]/g, '');
  s = s.replace(/<!--[\s\S]*?-->/g, '').replace(/<\/?[a-z][^<>]*>/gi, '')
    .replace(/!?\[([^[\]\n]*)\]\([^()\n]*\)/g, '$1')
    .replace(/^[ \t]*#{1,6}[ \t]+/gm, '').replace(/^[ \t]*>[ \t]?/gm, '').replace(/^([ \t]*)[*+-][ \t]+/gm, '$1• ')
    .replace(/\*\*|__|`+/g, '')
    .replace(/</g, '‹').replace(/>/g, '›')
    .replace(/[ \t]+$/gm, '').replace(/\n{3,}/g, '\n\n').trim();
  return s.length > MAX_NOTES ? s.slice(0, MAX_NOTES - 1).toWellFormed().replace(/\ufffd$/, '').trimEnd() + '…' : s;
}

function digestOf(a) {
  if (a.digest === undefined || a.digest === null) return '';
  const m = typeof a.digest === 'string' && /^sha256:([0-9a-f]{64})$/i.exec(a.digest);
  return m ? m[1].toLowerCase() : null;
}

function hashFile(file) {
  return new Promise((ok, no) => {
    const h = crypto.createHash('sha256');
    fs.createReadStream(file).on('error', no).on('data', (d) => h.update(d)).on('end', () => ok(h.digest('hex')));
  });
}

class Updater {
  constructor({ fetch, slug, current, dir, portable = false, platform = process.platform, stall = 60000 }) {
    this.fetch = fetch; this.slug = typeof slug === 'string' && SLUG.test(slug) ? slug : ''; this.current = current;
    this.dir = dir; this.portable = portable; this.platform = platform; this.stall = stall;
    this.found = null; this.ready = null; this.active = '';
  }

  newer(v) { const c = parse(this.current); const n = parse(v); return !!(c && n && compare(n, c) > 0); }

  async check() {
    this.found = null;
    if (!this.slug) return null;
    if (!parse(this.current)) throw new UpdateError('La versión actual no es válida');
    const txt = await this.get(`https://${API}/repos/${this.slug}/releases?per_page=10`, {
      hosts: new Set([API]), max: MAX_JSON, missing: null,
      headers: { Accept: 'application/vnd.github+json', 'X-GitHub-Api-Version': '2022-11-28' },
    });
    if (txt === null) return null;
    let list;
    try { list = JSON.parse(txt.toString('utf8')); } catch { list = null; }
    if (!Array.isArray(list)) throw new UpdateError('GitHub respondió algo inesperado');

    let best = null;
    for (const r of list.slice(0, 100)) {
      if (!r || typeof r !== 'object' || r.draft !== false || typeof r.tag_name !== 'string' || r.tag_name[0] !== 'v') continue;
      const version = r.tag_name.slice(1);
      // GitHub tarda unos minutos en armar los archivos: hasta que estén, esa versión no se anuncia.
      if (!this.asset(r.assets, version, `OrdenaMix-Instalador-${version}.exe`, MAX_EXE) || !this.asset(r.assets, version, SUMS, MAX_SUMS)) continue;
      if (this.newer(version) && (!best || compare(parse(version), parse(best.version)) > 0)) best = { version, r };
    }
    if (!best) return null;
    const { version, r } = best;
    const exe = this.asset(r.assets, version, `OrdenaMix-Instalador-${version}.exe`, MAX_EXE);
    const sums = this.asset(r.assets, version, SUMS, MAX_SUMS);
    const canInstall = this.platform === 'win32' && !this.portable && !!exe && !!sums;
    if (canInstall) this.found = { version, exe, sums };
    return { version, notes: cleanNotes(r.body), page: `https://github.com/${this.slug}/releases/tag/v${version}`, size: exe ? exe.size : 0, canInstall };
  }

  // El nombre y la dirección se arman acá; lo que dice GitHub solo se compara.
  asset(list, version, name, max) {
    const same = (Array.isArray(list) ? list : []).filter((a) => a && typeof a === 'object' && a.name === name);
    if (same.length !== 1) return null;
    const a = same[0]; const url = `https://github.com/${this.slug}/releases/download/v${version}/${name}`;
    const digest = digestOf(a);
    if (typeof a.browser_download_url !== 'string' || a.browser_download_url.toLowerCase() !== url.toLowerCase()) return null;
    if (!Number.isSafeInteger(a.size) || a.size <= 0 || a.size > max || digest === null) return null;
    if (a.state !== undefined && a.state !== 'uploaded') return null;
    return { name, url, size: a.size, digest };
  }

  async download(onProgress = () => {}, isCancelled = () => false) {
    if (this.active) throw new UpdateError('Ya hay una descarga en curso');
    const f = this.found;
    if (!f || !this.newer(f.version)) throw new UpdateError('No hay una actualización para instalar');
    const folder = path.join(this.dir, `ordenamix-act-${crypto.randomBytes(16).toString('hex')}`);
    this.active = folder; this.ready = null;
    let fh = null;
    try {
      await this.clean();
      const sums = await this.get(f.sums.url, { max: f.sums.size, exact: true, isCancelled });
      if (f.sums.digest && crypto.createHash('sha256').update(sums).digest('hex') !== f.sums.digest) throw new UpdateError('La lista de comprobación no coincide');
      const sha = Updater.sumFor(sums.toString('utf8'), f.exe.name);
      if (f.exe.digest && f.exe.digest !== sha) throw new UpdateError('La comprobación de GitHub no coincide');

      await fsp.mkdir(this.dir, { recursive: true });
      await fsp.mkdir(folder, { mode: 0o700 });
      const file = path.join(folder, f.exe.name);
      fh = await fsp.open(file, 'wx', 0o600);
      const h = crypto.createHash('sha256'); let last = 0;
      await this.get(f.exe.url, { max: f.exe.size, exact: true, isCancelled, sink: async (chunk, done) => {
        h.update(chunk);
        await fh.appendFile(chunk);
        if (done === f.exe.size || Date.now() - last > 100) { last = Date.now(); onProgress(done, f.exe.size); }
      } });
      await fh.sync(); await fh.close(); fh = null;
      if (h.digest('hex') !== sha) throw new UpdateError('El archivo bajado no coincide con el original');
      if (isCancelled()) throw new UpdateError('Descarga cancelada', { cancelled: true });
      this.ready = { file, version: f.version, sha, size: f.exe.size };
      return { file, version: f.version };
    } catch (e) {
      if (fh) await fh.close().catch(() => {});
      await Updater.drop(folder);
      if (e instanceof UpdateError) throw e;
      throw new UpdateError(e && e.code === 'ENOSPC' ? 'No hay espacio en el disco' : 'No se pudo guardar la actualización', { cause: e });
    } finally { this.active = ''; }
  }

  // Se llama justo antes de ejecutar: vuelve a leer el archivo del disco.
  async verify(file) {
    const r = this.ready;
    if (!r || file !== r.file || !this.newer(r.version)) throw new UpdateError('Ese archivo no es una actualización comprobada');
    let ok = false;
    try {
      const folder = path.dirname(file); const [d, st, names] = await Promise.all([fsp.lstat(folder), fsp.lstat(file), fsp.readdir(folder)]);
      // Un archivo de más en la carpeta (por ejemplo una DLL) podría cargarse junto con el instalador.
      ok = d.isDirectory() && st.isFile() && st.size === r.size && names.length === 1 && await hashFile(file) === r.sha;
    } catch { ok = false; }
    if (ok) return { file, version: r.version };
    this.ready = null;
    await Updater.drop(path.dirname(file));
    throw new UpdateError('La actualización cambió después de bajarla. Bajala de nuevo');
  }

  // Borra carpetas de actualizaciones anteriores; no toca la que se está bajando ni la que ya está lista.
  async clean() {
    let list;
    try { list = await fsp.readdir(this.dir, { withFileTypes: true }); } catch { return; }
    const keep = new Set([this.active, this.ready && path.dirname(this.ready.file)]);
    for (const d of list) {
      const p = path.join(this.dir, d.name);
      if (d.isDirectory() && FOLDER.test(d.name) && !keep.has(p)) await Updater.drop(p);
    }
  }

  static async drop(p) { await fsp.rm(p, { recursive: true, force: true, maxRetries: 3, retryDelay: 100 }).catch(() => {}); }

  static sumFor(txt, name) {
    const hits = [];
    for (const l of txt.replace(/^\ufeff/, '').split(/\r?\n/)) {
      const m = /^([0-9a-f]{64}) [ *](.+)$/i.exec(l);
      if (m && m[2] === name) hits.push(m[1].toLowerCase());
    }
    if (hits.length !== 1) throw new UpdateError('Falta la comprobación del instalador');
    return hits[0];
  }

  // GET con límite de tamaño, corte por inactividad y cancelación. Con `sink` no guarda nada en memoria.
  async get(url, { hosts = HOSTS, max, exact = false, headers = {}, sink, isCancelled = () => false, missing }) {
    if (!allowed(url, hosts)) throw new UpdateError('Dirección no permitida');
    const ctl = new AbortController(); let seen = Date.now(); let stop; let reader = null; let complete = false;
    const stopped = new Promise((_, no) => { stop = (e) => { no(e); ctl.abort(e); }; });
    stopped.catch(() => {});
    const tick = () => {
      try {
        if (isCancelled()) stop(new UpdateError('Descarga cancelada', { cancelled: true }));
        else if (Date.now() - seen > this.stall) stop(new UpdateError('GitHub tardó demasiado en responder', { offline: true }));
      } catch (e) { stop(e); }
    };
    const net = async (fn) => {
      try { return await Promise.race([stopped, fn()]); } catch (e) {
        if (e instanceof UpdateError) throw e;
        throw new UpdateError('No hay conexión con GitHub', { offline: true, cause: e });
      }
    };
    const timer = setInterval(tick, Math.min(200, this.stall));
    try {
      if (isCancelled()) throw new UpdateError('Descarga cancelada', { cancelled: true });
      const res = await net(async () => this.fetch(url, { method: 'GET', redirect: 'follow', credentials: 'omit', cache: 'no-store',
        headers: { 'User-Agent': `OrdenaMix/${this.current}`, ...headers }, signal: ctl.signal }));
      if (res.body) reader = res.body.getReader();
      // Sin dirección final no se puede saber quién respondió (pasa con el fetch de Electron: usar electronFetch).
      if (!res.url) throw new UpdateError('No se pudo comprobar el origen de la descarga');
      if (!allowed(res.url, hosts)) throw new UpdateError('La descarga vino de un sitio no permitido');
      if (res.status === 404 && missing !== undefined) return missing;
      if (res.status === 403 || res.status === 429) throw new UpdateError('GitHub pidió esperar un rato. Probá más tarde');
      if (res.status !== 200) throw new UpdateError(`GitHub respondió ${res.status}`);
      const len = res.headers.get('content-length');
      if (exact && len !== null && !res.headers.get('content-encoding') && Number(len) !== max) throw new UpdateError('El tamaño de la descarga no coincide');
      const parts = []; let done = 0;
      while (reader) {
        const r = await net(() => reader.read());
        if (r.done) break;
        seen = Date.now(); done += r.value.byteLength;
        if (done > max) throw new UpdateError('La descarga es más grande de lo esperado');
        if (sink) await sink(r.value, done); else parts.push(r.value);
        seen = Date.now();
        if (isCancelled()) throw new UpdateError('Descarga cancelada', { cancelled: true });
      }
      if (exact && done !== max) throw new UpdateError('La descarga quedó incompleta');
      complete = true;
      return sink ? done : Buffer.concat(parts);
    } finally {
      clearInterval(timer);
      if (!complete) { ctl.abort(); if (reader) reader.cancel().catch(() => {}); }
    }
  }
}

// El fetch de Electron devuelve `url` vacío y no deja ver las redirecciones. Este sí: revisa cada salto antes de seguirlo.
function electronFetch(net, session) {
  return (url, { headers = {}, signal } = {}) => new Promise((ok, no) => {
    if (!allowed(url)) { no(new UpdateError('Dirección no permitida')); return; }
    if (signal && signal.aborted) { no(signal.reason); return; }
    let at = url; let hops = 0;
    const req = net.request({ url, session, method: 'GET', redirect: 'manual', credentials: 'omit', cache: 'no-store' });
    for (const [k, v] of Object.entries(headers)) req.setHeader(k, v);
    const abort = () => { no(signal.reason); req.abort(); };
    if (signal) signal.addEventListener('abort', abort, { once: true });
    req.on('redirect', (_status, _method, next) => {
      if (!allowed(next) || ++hops > 5) { no(new UpdateError('La descarga vino de un sitio no permitido')); req.abort(); return; }
      at = next; req.followRedirect();
    });
    req.on('error', no);
    req.on('response', (m) => {
      try {
        const h = new Headers();
        for (const [k, v] of Object.entries(m.headers)) for (const x of [].concat(v)) h.append(k, x);
        const empty = [204, 205, 304].includes(m.statusCode);
        const res = new Response(empty ? null : Readable.toWeb(m), { status: m.statusCode, headers: h });
        Object.defineProperty(res, 'url', { value: at });
        ok(res);
      } catch (e) { no(e); req.abort(); }
    });
    req.end();
  });
}

module.exports = { Updater, UpdateError, electronFetch, cleanNotes };
