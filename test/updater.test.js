'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const crypto = require('crypto');
const { EventEmitter } = require('events');
const { Readable } = require('stream');
const { Updater, electronFetch, cleanNotes } = require('../src/core/updater');

const SLUG = 'dj/ordenamix';
const EXE = crypto.randomBytes(300000);
const sha = (b) => crypto.createHash('sha256').update(b).digest('hex');
const nameOf = (v) => `OrdenaMix-Instalador-${v}.exe`;
const CDN = 'https://release-assets.githubusercontent.com/abc?sig=1';

function tmp(t) { const d = fs.mkdtempSync(path.join(os.tmpdir(), 'om-upd-')); t.after(() => fs.rmSync(d, { recursive: true, force: true })); return d; }
function asset(v, name, body, extra) {
  return { name, size: body.length, state: 'uploaded', digest: `sha256:${sha(body)}`, browser_download_url: `https://github.com/${SLUG}/releases/download/v${v}/${name}`, ...extra };
}
const sumsOf = (v, exe = EXE) => Buffer.from(`${sha(exe)}  ${nameOf(v)}\r\n${'a'.repeat(64)}  OrdenaMix-Portable-${v}.exe\r\n`);
function release(v, { exe = {}, sums = {}, ...extra } = {}) {
  return { tag_name: `v${v}`, draft: false, prerelease: false, body: 'Novedades', assets: [asset(v, nameOf(v), EXE, exe), asset(v, 'SHA256SUMS.txt', sumsOf(v), sums), asset(v, `OrdenaMix-Portable-${v}.exe`, EXE)], ...extra };
}
function reply(body, { status = 200, url, headers, chunk = 65536 } = {}) {
  let i = 0;
  const stream = body instanceof ReadableStream ? body : new ReadableStream({ pull(c) { if (i >= body.length) c.close(); else { c.enqueue(new Uint8Array(body.subarray(i, i + chunk))); i += chunk; } } });
  const r = new Response(stream, { status, headers });
  Object.defineProperty(r, 'url', { value: url });
  return r;
}
// exe y sums pueden ser funciones para simular fallas.
function make(t, releases, { exe, sums, ...opt } = {}) {
  const calls = [];
  const fetch = async (u, o) => {
    calls.push({ u, o });
    if (u.startsWith('https://api.github.com/')) return typeof releases === 'function' ? releases(u, o) : reply(Buffer.from(JSON.stringify(releases)), { url: u });
    if (u.endsWith('SHA256SUMS.txt')) return sums ? sums(u, o) : reply(sumsOf(/\/v([\d.]+)\//.exec(u)[1]), { url: CDN });
    return exe ? exe(u, o) : reply(EXE, { url: CDN });
  };
  const u = new Updater({ fetch, slug: SLUG, current: '1.2.0', dir: path.join(tmp(t), 'act'), portable: false, platform: 'win32', ...opt });
  return Object.assign(u, { calls });
}
const left = (u) => { try { return fs.readdirSync(u.dir); } catch { return []; } };
async function failsClean(u, re, ...args) {
  const r = await u.check(); assert.equal(r.canInstall, true);
  let err; await assert.rejects(u.download(...args), (e) => { err = e; assert.match(e.message, re); return true; });
  assert.deepEqual(left(u), []); assert.equal(u.ready, null);
  return err;
}

test('updater: camino completo, baja, comprueba y verifica', async (t) => {
  const u = make(t, [release('1.3.0')]);
  assert.deepEqual(await u.check(), { version: '1.3.0', notes: 'Novedades', page: `https://github.com/${SLUG}/releases/tag/v1.3.0`, size: EXE.length, canInstall: true });
  assert.equal(u.calls[0].u, `https://api.github.com/repos/${SLUG}/releases?per_page=10`);
  const seen = [];
  const r = await u.download((d, n) => seen.push([d, n]));
  assert.equal(r.version, '1.3.0'); assert.equal(path.basename(r.file), nameOf('1.3.0'));
  assert.deepEqual(fs.readFileSync(r.file), EXE); assert.deepEqual(seen.at(-1), [EXE.length, EXE.length]);
  assert.deepEqual(await u.verify(r.file), r);
  await u.clean(); assert.equal(left(u).length, 1);
  const again = await u.download(); assert.notEqual(again.file, r.file); assert.equal(left(u).length, 1);
  await assert.rejects(u.verify(r.file));
});

test('updater: elige la versión más alta, acepta prereleases e ignora borradores y etiquetas raras', async (t) => {
  const odd = ['1.9.0', 'v9.0', 'v9.0.0-beta.1', 'v09.0.0', 'V9.0.0', 'v9.0.0.1', 'v9.0.0 ', 'v9.0.0\n', 'v../../9.0.0', 'v9999999.0.0', 'v٩.0.0', 9, null];
  const list = [release('1.9.0'), release('1.10.0', { prerelease: true }), release('1.2.9'), release('5.0.0', { draft: true }), release('6.0.0', { draft: 'false' }), null, 7, 'x', [], {},
    ...odd.map((tag_name) => release('9.0.0', { tag_name }))];
  assert.equal((await make(t, list).check()).version, '1.10.0');
  assert.equal((await make(t, list.toReversed()).check()).version, '1.10.0');
});

test('updater: nunca propone la misma versión ni una anterior', async (t) => {
  for (const v of ['1.2.0', '1.1.9', '0.99.99']) assert.equal(await make(t, [release(v)]).check(), null);
  assert.equal(await make(t, []).check(), null);
  const u = make(t, [release('1.3.0')]); await u.check(); u.current = '1.3.0';
  await assert.rejects(u.download(), /No hay una actualización/);
});

test('updater: 404 y sin repositorio dan null; lo demás es un error corto', async (t) => {
  assert.equal(await make(t, (u) => reply(Buffer.from('{}'), { status: 404, url: u })).check(), null);
  for (const slug of ['', undefined, 'x', 'a/b/c', 'a/..', '../b', 'a/b?x']) { const u = make(t, [release('1.3.0')], { slug }); assert.equal(await u.check(), null); assert.equal(u.calls.length, 0); }
  await assert.rejects(make(t, (u) => reply(Buffer.from('{}'), { status: 403, url: u })).check(), (e) => /esperar/.test(e.message) && !e.offline);
  await assert.rejects(make(t, (u) => reply(Buffer.from('{}'), { status: 500, url: u })).check(), /respondió 500/);
  for (const b of ['<html>', '{}', 'null', '']) await assert.rejects(make(t, (u) => reply(Buffer.from(b), { url: u })).check(), /inesperado/);
  await assert.rejects(make(t, (u) => reply(Buffer.alloc(9 * 1024 * 1024, 32), { url: u })).check(), /más grande/);
  await assert.rejects(make(t, [], { current: 'dev' }).check(), /versión actual/);
  await assert.rejects(make(t, [], {}).download(), /No hay una actualización/);
});

test('updater: sin internet, o si GitHub no contesta, marca offline', async (t) => {
  await assert.rejects(make(t, () => { throw new TypeError('net::ERR_INTERNET_DISCONNECTED'); }).check(), (e) => e.offline === true && /conexión/.test(e.message));
  await assert.rejects(make(t, () => new Promise(() => {}), { stall: 40 }).check(), (e) => e.offline === true && /tardó/.test(e.message));
  await assert.rejects(make(t, (u) => reply(new ReadableStream({}), { url: u }), { stall: 40 }).check(), (e) => e.offline === true);
});

test('updater: la respuesta tiene que venir de GitHub', async (t) => {
  const body = Buffer.from('[]');
  for (const url of ['https://evil.com/', 'https://github.com/x', 'http://api.github.com/', 'https://api.github.com.evil.com/', 'https://api.github.com:444/', 'https://a@api.github.com/']) await assert.rejects(make(t, () => reply(body, { url })).check(), /no permitido/);
  await assert.rejects(make(t, () => reply(body, { url: '' })).check(), /comprobar el origen/);
});

test('updater: solo se instala en Windows, no portable y con los archivos justos', async (t) => {
  const no = async (rel, opt) => { const u = make(t, [rel], opt); const r = await u.check(); assert.equal(r.version, '1.3.0'); assert.equal(r.canInstall, false); await assert.rejects(u.download(), /No hay una actualización/); };
  await no(release('1.3.0'), { platform: 'linux' }); await no(release('1.3.0'), { portable: true });
  // Con archivos que faltan o no son válidos, la versión no se anuncia ni se puede bajar.
  const hide = async (rel) => { const u = make(t, [rel]); assert.equal(await u.check(), null); await assert.rejects(u.download(), /No hay una actualización/); };
  const good = release('1.3.0').assets;
  for (const assets of [undefined, null, 'x', {}, [], [null, 1], [good[0]], [good[1]], [good[0], good[0], good[1]]]) await hide(release('1.3.0', { assets }));
  const base = `https://github.com/${SLUG}/releases/download/v1.3.0/`;
  for (const exe of [
    { name: nameOf('1.2.0') }, { name: `../${nameOf('1.3.0')}` }, { name: `..\\..\\${nameOf('1.3.0')}` }, { name: `C:\\Windows\\${nameOf('1.3.0')}` }, { name: nameOf('1.3.0') + ':ads' }, { name: [nameOf('1.3.0')] },
    { size: '5' }, { size: -1 }, { size: 0 }, { size: 1.5 }, { size: 401 * 1024 * 1024 }, { state: 'starter' },
    { digest: 'md5:abc' }, { digest: 5 }, { digest: '' },
    { browser_download_url: `https://github.com/otro/ordenamix/releases/download/v1.3.0/${nameOf('1.3.0')}` },
    { browser_download_url: `https://github.com/${SLUG}/releases/download/v1.1.0/${nameOf('1.3.0')}` },
    { browser_download_url: `${base}../../../../otro/x/${nameOf('1.3.0')}` }, { browser_download_url: `http://github.com/${SLUG}/releases/download/v1.3.0/${nameOf('1.3.0')}` }, { browser_download_url: `https://evil.com/${nameOf('1.3.0')}` }, { browser_download_url: null },
  ]) await hide(release('1.3.0', { exe }));
  await hide(release('1.3.0', { sums: { size: 70000 } }));
  assert.equal((await make(t, [release('1.3.0', { exe: { digest: null } })]).check()).canInstall, true);
});

test('updater: hash equivocado', async (t) => {
  const bad = Buffer.from(EXE); bad[1000] ^= 1;
  await failsClean(make(t, [release('1.3.0')], { exe: () => reply(bad, { url: CDN }) }), /no coincide con el original/);
  // GitHub dice una cosa y SHA256SUMS.txt otra
  await failsClean(make(t, [release('1.3.0', { exe: { digest: `sha256:${sha(bad)}` } })]), /de GitHub no coincide/);
  await failsClean(make(t, [release('1.3.0', { sums: { digest: `sha256:${sha(bad)}` } })]), /lista de comprobación/);
  const swap = (b) => ({ rel: release('1.3.0', { sums: { digest: null, size: b.length } }), sums: () => reply(b, { url: CDN }) });
  for (const txt of ['nada', `${sha(EXE)}  otro.exe`, `${sha(EXE)}  x/${nameOf('1.3.0')}`, `${sha(EXE)}  ${nameOf('1.3.0')}\n${sha(bad)}  ${nameOf('1.3.0')}`]) { const s = swap(Buffer.from(txt)); await failsClean(make(t, [s.rel], { sums: s.sums }), /Falta la comprobación/); }
});

test('updater: sitio no permitido después de redirigir', async (t) => {
  for (const url of ['https://evil.com/a.exe', 'http://release-assets.githubusercontent.com/a', 'https://raw.githubusercontent.com/a', 'file:///a']) {
    await failsClean(make(t, [release('1.3.0')], { exe: () => reply(EXE, { url }) }), /no permitido/);
    await failsClean(make(t, [release('1.3.0')], { sums: () => reply(sumsOf('1.3.0'), { url }) }), /no permitido/);
  }
  await failsClean(make(t, [release('1.3.0')], { exe: () => reply(EXE, { url: '' }) }), /comprobar el origen/);
});

test('updater: cortada, de más, con error o con otro tamaño anunciado', async (t) => {
  const go = (exe) => make(t, [release('1.3.0')], { exe });
  await failsClean(go(() => reply(EXE.subarray(0, 200000), { url: CDN })), /incompleta/);
  let sent = 0;
  await failsClean(go(() => reply(new ReadableStream({ pull(c) { sent += 65536; c.enqueue(new Uint8Array(65536)); } }), { url: CDN })), /más grande/);
  assert.ok(sent < EXE.length + 4 * 65536);
  await failsClean(go(() => reply(EXE, { url: CDN, headers: { 'content-length': '999' } })), /tamaño/);
  await failsClean(go(() => reply(EXE, { url: CDN, status: 404 })), /respondió 404/);
  await failsClean(go(() => reply(EXE, { url: CDN, status: 206 })), /respondió 206/);
  let n = 0;
  const e = await failsClean(go(() => reply(new ReadableStream({ pull(c) { if (n++) c.error(new Error('ECONNRESET')); else c.enqueue(new Uint8Array(10)); } }), { url: CDN })), /conexión/);
  assert.equal(e.offline, true);
});

test('updater: cancelar borra todo, aunque la descarga esté trabada', async (t) => {
  let stop = false; let signal;
  const a = await failsClean(make(t, [release('1.3.0')]), /cancelada/, () => { stop = true; }, () => stop);
  assert.equal(a.cancelled, true);
  stop = false; setTimeout(() => { stop = true; }, 60);
  const b = await failsClean(make(t, [release('1.3.0')], { exe: (_u, o) => { signal = o.signal; return reply(new ReadableStream({}), { url: CDN }); } }), /cancelada/, undefined, () => stop);
  assert.equal(b.cancelled, true); assert.equal(signal.aborted, true);
  const u = make(t, [release('1.3.0')]); await failsClean(u, /cancelada/, undefined, () => true); assert.equal(u.calls.length, 1);
  await failsClean(make(t, [release('1.3.0')]), /guardar/, () => { throw new Error('ventana cerrada'); });
  const again = await u.download(); assert.deepEqual(await u.verify(again.file), again);
});

test('updater: una sola descarga a la vez', async (t) => {
  const u = make(t, [release('1.3.0')]); await u.check();
  const p = u.download(); await assert.rejects(u.download(), /en curso/); await u.clean();
  assert.deepEqual(await u.verify((await p).file), await p);
});

test('updater: verify detecta cualquier cambio en el disco', async (t) => {
  const changes = [
    (f) => { const b = Buffer.from(EXE); b[5] ^= 1; fs.writeFileSync(f, b); }, (f) => fs.appendFileSync(f, 'x'), (f) => fs.rmSync(f),
    (f) => fs.writeFileSync(path.join(path.dirname(f), 'version.dll'), 'x'),
    (f) => { fs.renameSync(f, path.join(path.dirname(f), '..', 'x.exe')); fs.symlinkSync(path.join('..', 'x.exe'), f); },
  ];
  for (const change of process.platform === 'win32' ? changes.slice(0, -1) : changes) {
    const u = make(t, [release('1.3.0')]); await u.check(); const { file } = await u.download();
    change(file);
    await assert.rejects(u.verify(file), /cambió/); await assert.rejects(u.verify(file), /no es una actualización/); assert.equal(fs.existsSync(path.dirname(file)), false);
  }
  await assert.rejects(make(t, []).verify('/bin/sh'), /no es una actualización/);
});

test('updater: clean borra solo carpetas propias', async (t) => {
  const u = make(t, []); await u.clean();
  fs.mkdirSync(u.dir, { recursive: true });
  const own = `ordenamix-act-${'a'.repeat(32)}`;
  fs.mkdirSync(path.join(u.dir, own)); fs.writeFileSync(path.join(u.dir, own, 'x.exe'), 'x');
  fs.mkdirSync(path.join(u.dir, 'ordenamix-act-mio')); fs.mkdirSync(path.join(u.dir, 'musica')); fs.writeFileSync(path.join(u.dir, `ordenamix-act-${'b'.repeat(32)}`), 'x');
  await u.clean();
  assert.deepEqual(left(u).sort(), [`ordenamix-act-${'b'.repeat(32)}`, 'musica', 'ordenamix-act-mio'].sort());
});

test('updater: las notas quedan en texto plano', () => {
  assert.equal(cleanNotes('## Cambios\r\n\r\n* **Más** rápido\n- `Serato` ver [guía](https://x.com)\n\n\n\n> fin'), 'Cambios\n\n• Más rápido\n• Serato ver guía\n\nfin');
  for (const s of ['<img src=x onerror=alert(1)>', '<scr<script>ipt>alert(1)</scr</script>ipt>', '<[s](x)cript>', '<svg/onload=alert(1)', '<!-- <b> --><iframe\nsrc="x">', '![<b>](javascript:alert(1))']) assert.doesNotMatch(cleanNotes(s), /[<>]/);
  assert.equal(cleanNotes('a\u202Egpj.exe\u0000\u001b[31m\u200b'), 'agpj.exe[31m');
  for (const x of [null, undefined, 5, {}, ['<b>']]) assert.equal(cleanNotes(x), '');
  assert.ok(cleanNotes('🎵'.repeat(9000)).length <= 4000); assert.ok(cleanNotes('🎵'.repeat(9000)).isWellFormed()); assert.ok(cleanNotes('a' + '🎵'.repeat(9000)).isWellFormed());
  const t0 = Date.now(); for (const s of ['<!--', '[', '<a', '[](', '*', ' ', '\n ', '`']) cleanNotes(s.repeat(100000)); assert.ok(Date.now() - t0 < 3000);
});

test('updater: electronFetch revisa cada redirección y dice la dirección final', async () => {
  const net = (hops) => { const n = { asked: null, followed: [], aborted: false }; n.request = (o) => {
    n.asked = o; const q = new EventEmitter(); let i = 0;
    const next = () => { if (i < hops.length) q.emit('redirect', 302, 'GET', hops[i], {}); else q.emit('response', Object.assign(Readable.from([Buffer.from('hola')]), { statusCode: 200, headers: { 'content-length': '4', x: ['1', '2'] } })); };
    return Object.assign(q, { setHeader() {}, abort() { n.aborted = true; }, followRedirect() { n.followed.push(hops[i++]); setImmediate(next); }, end() { setImmediate(next); } });
  }; return n; };
  const good = net([CDN]); const r = await electronFetch(good, 's')('https://github.com/a', { headers: { a: 'b' } });
  assert.equal(r.url, CDN); assert.equal(await r.text(), 'hola'); assert.equal(good.asked.credentials, 'omit');
  const bad = net([CDN, 'https://evil.com/', CDN]);
  await assert.rejects(electronFetch(bad)('https://github.com/a'), /no permitido/); assert.deepEqual(bad.followed, [CDN]); assert.equal(bad.aborted, true);
  await assert.rejects(electronFetch(net(Array(9).fill(CDN)))('https://github.com/a'), /no permitido/);
  await assert.rejects(electronFetch(net([]))('http://github.com/a'), /no permitida/);
  const c = new AbortController(); const p = electronFetch(net([]))('https://github.com/a', { signal: c.signal }); c.abort(new Error('corte')); await assert.rejects(p, /corte/);
});
