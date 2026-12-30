'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const os = require('os'); const path = require('path');
const M = require('../src/core/myfolders'); const O = require('../src/core/organizer'); const J = require('../src/core/djapps'); const R = require('../src/core/relink'); const D = require('../src/core/duplicates');
const { epochOf, DEFAULTS } = require('../src/core/classify');
const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'omx-'));
const tree = () => { let n = 0; const T = tmp(); for (const d of ['CUARTETO/CUARTEO 2026', 'CUARTETO/CUARTETO 2025', 'CUARTETO/CUARTETO 2026', 'CUARTETO/CUARTETO CLASICO', 'CUMBIA/2025', 'CUMBIA/CLASICOS', 'ELECTRONICA/FUNK HOUSE', 'ELECTRONICA/TECH HOUSE 2024', 'ELECTRONICA/TECH HOUSE CLASICOS', 'ENTRADA XV', 'REGGAETON/REGGAETON 2024', 'REGGAETON/REGGAETON CLASICOS', 'REGGAETON/REGGAETON NO TAN VIEJO', 'TRAP, RAP/RAP', 'TRAP, RAP/TRAP 2025', '_Repetidas/x']) fs.mkdirSync(path.join(T, d), { recursive: true }); const t = M.readTree(T, () => `id${n++}`); fs.rmSync(T, { recursive: true }); return t; };
const song = (genre, year, sub = '', S = DEFAULTS) => ({ genre, sub, year, epoch: epochOf(year, { ...DEFAULTS, ...S }, 2026) });
const at = (r, o) => M.place(r, tree(), o).join('/');

test('mis carpetas: cada canción va a la que corresponde por el nombre de la carpeta', () => {
  assert.equal(at(song('Cuarteto', 2026)), 'CUARTETO/CUARTETO 2026'); assert.equal(at(song('Cuarteto', 1999)), 'CUARTETO/CUARTETO CLASICO'); assert.equal(at(song('Cumbia', 2025, 'Cumbia villera')), 'CUMBIA/2025');
  assert.equal(at(song('Reggaetón', 2020)), 'REGGAETON/REGGAETON NO TAN VIEJO'); assert.equal(at(song('Hip-Hop', 2001)), 'TRAP, RAP/RAP'); assert.equal(at(song('Trap y Urbano', 2025, 'Trap argentino')), 'TRAP, RAP/TRAP 2025'); assert.equal(at(song('Electrónica', 2010, 'Funky House')), 'ELECTRONICA/FUNK HOUSE');
  assert.equal(at(song('Salsa', 1990)), '_Otros/Salsa'); assert.equal(at(song('Cumbia', 0)), 'CUMBIA'); assert.ok(!tree().some((f) => f.path[0] === '_Repetidas')); assert.equal(M.hasRule(tree().find((f) => f.path[0] === 'ENTRADA XV')), false);
});
test('mis carpetas: años que faltan y clásicos a gusto de cada uno', () => {
  assert.equal(at(song('Cumbia', 2026)), 'CUMBIA/2026'); assert.equal(at(song('Electrónica', 2026, 'Tech House')), 'ELECTRONICA/TECH HOUSE 2026'); assert.equal(at(song('Cumbia', 2026), { grow: false }), 'CUMBIA'); assert.equal(at(song('Cuarteto', 2015)), 'CUARTETO/CUARTETO NO TAN VIEJO'); assert.equal(at(song('Cumbia', 2015)), 'CUMBIA/NO TAN VIEJO'); assert.equal(at(song('Cuarteto', 2015), { grow: false }), 'CUARTETO/CUARTETO CLASICO'); assert.equal(at(song('Cuarteto', 2015, '', { classicAge: 8 })), 'CUARTETO/CUARTETO CLASICO');
  const S = { newYears: 2, classicAge: 2 }; assert.equal(epochOf(2025, S, 2026).id, 'new'); assert.equal(epochOf(2024, S, 2026).id, 'classic'); assert.equal(at(song('Reggaetón', 2020, '', S)), 'REGGAETON/REGGAETON CLASICOS'); assert.equal(at(song('Reggaetón', 2024, '', S)), 'REGGAETON/REGGAETON 2024');
  assert.equal(epochOf(2025, { newYears: 3, classicAge: 1 }, 2026).id, 'new');
});
test('mis carpetas: no saca lo que ya está ubicado ni aparta lo elegido a mano', () => {
  const mk = (id, p, r) => ({ t: { id, path: p, name: path.basename(p), size: 1, dur: 200, tag: {} }, r: { artist: 'A', title: id, main: 'A', ...r } });
  const l = [mk('a', '/m/ENTRADA XV/a.mp3', song('Cumbia', 2025)), mk('b', '/m/CUARTETO/CUARTETO 2025/b.mp3', song('Cuarteto', 1990)), mk('c', '/m/CUMBIA/c.mp3', song('Cumbia', 2025)), mk('d', '/otra/d.mp3', song('Cumbia', 2025))];
  const o = { scheme: 'mine', tree: tree(), mode: 'move', dest: '/m', levels: ['genre'], dupMode: 'best', few: 5, exists: () => false }; const g = [{ sure: true, ids: ['d', 'a'], best: 'd', artist: 'A', title: 'x' }];
  const f = (p) => Object.fromEntries(p.ops.map((x) => [x.id, x.folders.join('/')])); const p = O.buildPlan(l, o, g);
  assert.deepEqual(f(p), { a: 'ENTRADA XV', b: 'CUARTETO/CUARTETO 2025', c: 'CUMBIA/2025', d: 'CUMBIA/2025' }); assert.equal(p.kept, 2); assert.equal(p.ops[0].same, true); assert.equal(f(O.buildPlan(l, { ...o, keep: false }, g)).b, 'CUARTETO/CUARTETO CLASICO');
});

const u16 = (s) => { const b = Buffer.from(s, 'utf16le'); b.swap16(); return b; }; const rec = (t, b) => { const h = Buffer.alloc(8); h.write(t, 0, 'latin1'); h.writeUInt32BE(b.length, 4); return Buffer.concat([h, b]); };
const listed = (b, f = 'ptrk') => R.parts(b).filter((x) => x[0] === 'otrk').map((x) => { const c = Buffer.from(R.parts(x[1]).find((y) => y[0] === f)[1]); c.swap16(); return c.toString('utf16le'); });
test('Serato: los crates siguen a las canciones movidas, con respaldo para volver atrás', () => {
  const T = tmp(); const S = path.join(T, '_Serato_'); const sub = path.join(S, 'Subcrates'); fs.mkdirSync(sub, { recursive: true }); const p = (x) => path.join(T, x); const s = (x) => J.seratoPath(p(x));
  for (const f of ['n/uno.mp3', 'n/Dos ñandú.mp3', 'quieta.mp3', 'n/suelta.mp3', 'x/doble.mp3', 'y/doble.mp3']) { fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), 'x'); }
  const crate = J.crateBytes([s('v/uno.mp3'), s('v/Dos ñandú.mp3'), s('quieta.mp3'), s('v/suelta.mp3'), s('v/doble.mp3'), s('v/nada.mp3'), s('n/uno.mp3')]); const file = path.join(sub, 'Sábado%%Cuarteto.crate'); fs.writeFileSync(file, crate);
  const db = Buffer.concat([rec('vrsn', u16('2.0/Serato Scratch LIVE Database')), rec('otrk', Buffer.concat([rec('ttyp', u16('mp3')), rec('pfil', u16(s('v/uno.mp3'))), rec('uadd', Buffer.from([0, 0, 0, 9]))])), rec('zzzz', Buffer.from([1, 2, 3]))]); fs.writeFileSync(path.join(S, 'database V2'), db);
  fs.writeFileSync(path.join(sub, 'Rota.crate'), 'no es un crate'); const good = path.join(sub, 'Bien.crate'); fs.writeFileSync(good, J.crateBytes([s('quieta.mp3')])); const t0 = fs.statSync(good).mtimeMs;
  const o = { moves: [{ from: p('v/uno.mp3'), to: p('medio/uno.mp3') }, { from: p('medio/uno.mp3'), to: p('n/uno.mp3') }, { from: p('v/Dos ñandú.mp3'), to: p('n/Dos ñandú.mp3') }], files: ['n/suelta.mp3', 'x/doble.mp3', 'y/doble.mp3'].map(p), backup: path.join(T, 'resp') };
  const dirs = [{ dir: S, root: path.parse(T).root }]; const dry = R.relink(dirs, { ...o, dry: true }); assert.equal(dry.crates, 1); assert.equal(dry.songs, 3); assert.ok(fs.readFileSync(file).equals(crate));
  const r = R.relink(dirs, o); assert.deepEqual(listed(fs.readFileSync(file)), ['n/Dos ñandú.mp3', 'quieta.mp3', 'n/suelta.mp3', 'v/doble.mp3', 'v/nada.mp3', 'n/uno.mp3'].map(s)); assert.deepEqual(r.lost.sort(), ['doble.mp3', 'nada.mp3']); assert.equal(r.errors.length, 1);
  const now = fs.readFileSync(path.join(S, 'database V2')); assert.deepEqual(listed(now, 'pfil'), [s('n/uno.mp3')]); assert.ok(now.includes(rec('uadd', Buffer.from([0, 0, 0, 9])))); assert.ok(now.includes(rec('zzzz', Buffer.from([1, 2, 3])))); assert.equal(fs.statSync(good).mtimeMs, t0);
  assert.equal(R.relink(dirs, { ...o, dry: true }).crates, 0); R.restore(o.backup); assert.ok(fs.readFileSync(file).equals(crate)); assert.ok(fs.readFileSync(path.join(S, 'database V2')).equals(db)); fs.rmSync(T, { recursive: true });
});

test('repetidas: solo es segura si coincide el audio completo; lo demás se revisa a mano', async () => {
  let s = 7; const rnd = () => (s = (s * 1664525 + 1013904223) >>> 0) / 2 ** 32; const fp = () => Buffer.from(Array.from({ length: 1800 }, () => Math.floor(rnd() * 256))).toString('base64'); const wave = () => Buffer.from(Array.from({ length: 3000 }, () => Math.floor(rnd() * 200)));
  const F = fp(); const W = wave(); const W2 = Buffer.concat([W.subarray(0, 750), wave().subarray(750)]); const waves = { a: W, b: W, c: W2, d: W, e: W };
  const x = (id, key, o = {}) => ({ t: { id, path: `/m/${id}.mp3`, name: `${id}.mp3`, size: id.charCodeAt(0), dur: 200, bitrate: 320, an: { fp: F, bpm: 100 }, ...o }, r: { key, artist: 'A', title: 'T' } });
  const run = async (l, o = {}) => (await D.findDuplicates(l, { hash: async (p) => p, wave: async (t) => waves[t.id] || null, ...o })).map((g) => [g.sure, g.ids.slice().sort().join('')]);
  assert.deepEqual(await run([x('a', 'k'), x('b', 'k')]), [[true, 'ab']]); // misma canción en otro archivo
  assert.deepEqual(await run([x('a', 'k'), x('c', 'k')]), [[false, 'ac']]); // empieza igual y después cambia
  assert.deepEqual(await run([x('a', 'k'), x('d', 'k', { dur: 209 })]), [[false, 'ad']]); // dura distinto
  assert.deepEqual(await run([x('a', 'k'), x('z', 'k')]), [[false, 'az']]); // sin onda no se da por segura
  assert.deepEqual(await run([x('a', 'k'), x('b', '')]), [[false, 'ab']]); assert.deepEqual(await run([x('a', 'k'), x('b', 'otra')]), [[false, 'ab']]); assert.deepEqual(await run([x('a', 'k'), x('c', 'otra')]), []);
  assert.deepEqual((await run([x('a', 'k'), x('b', 'k'), x('e', 'k')], { ignored: new Set(['a~e']) })).filter((g) => g[0]), [[true, 'ab']]); // no encadena
});
test('mover a mano: no pisa archivos y se puede repetir', async () => {
  const T = tmp(); const p = (x) => path.join(T, x); for (const f of ['a/x.mp3', 'b/x.mp3', 'n/x.mp3']) { fs.mkdirSync(path.dirname(p(f)), { recursive: true }); fs.writeFileSync(p(f), f); }
  const go = async (l, d) => { const pl = O.movePlan(l, p(d), fs.existsSync); const r = await O.execute(pl, { mode: 'move', dest: p(d) }, { journal: p('h.jsonl'), writeTags: async () => {} }); assert.equal(r.errors.length, 0); return r.results.map((x) => ({ id: x.id, path: x.path })); };
  let l = await go([{ id: '1', path: p('a/x.mp3') }, { id: '2', path: p('b/x.mp3') }], 'n'); assert.deepEqual(l.map((x) => path.basename(x.path)), ['x (2).mp3', 'x (3).mp3']); l = await go(l, 'otra'); l = await go(l, 'a');
  assert.deepEqual(l.map((x) => fs.readFileSync(x.path, 'utf8')), ['a/x.mp3', 'b/x.mp3']); assert.equal(fs.readFileSync(p('n/x.mp3'), 'utf8'), 'n/x.mp3'); assert.equal(O.movePlan(l, p('a'), fs.existsSync).ops.every((x) => x.same), true); fs.rmSync(T, { recursive: true });
});
test('carpetas movidas con el Explorador: se reconocen aunque el nombre se repita', () => {
  const { pairMoved } = require('../src/core/moved'); const L = [{ id: 1, path: '/m/Rock/A/Intro.mp3', size: 5 }, { id: 2, path: '/m/Pop/B/Intro.mp3', size: 5 }, { id: 3, path: '/m/Pop/x.mp3', size: 9 }];
  const F = [{ path: '/m/ORG/Pop/B/Intro.mp3', size: 5 }, { path: '/m/ORG/Rock/A/Intro.mp3', size: 5 }, { path: '/m/ORG/Pop/x.mp3', size: 8 }];
  assert.deepEqual([...pairMoved(L, F)].map(([f, t]) => [t.id, f.path]).sort(), [[1, '/m/ORG/Rock/A/Intro.mp3'], [2, '/m/ORG/Pop/B/Intro.mp3']]);
});
test('Serato: encuentra lo movido por la app y después a mano, y lo que viene de otra PC', () => {
  const here = new Set(['/m/ORG/Rock/A/Uno.mp3', '/m/ORG/Pop/B/Intro.mp3', '/m/ORG/_Repetidas/B/Intro.mp3', '/m/ORG/Pop/01.mp3', '/m/ORG/Pop/Otra canción.mp3'].map((p) => path.normalize(p)));
  const find = R.finder({ moves: [{ from: '/v/uno original.mp3', to: '/m/Rock/A/Uno.mp3' }], files: [...here], exists: (p) => here.has(path.normalize(p)) }); const n = (p) => (p === null ? null : path.normalize(p));
  assert.equal(n(find('/v/uno original.mp3')), path.normalize('/m/ORG/Rock/A/Uno.mp3')); assert.equal(n(find('/z/B/Intro.mp3')), path.normalize('/m/ORG/Pop/B/Intro.mp3')); assert.equal(find('/z/q/01.mp3'), null); assert.equal(n(find('/z/q/Otra canción.mp3')), path.normalize('/m/ORG/Pop/Otra canción.mp3')); assert.equal(find('/m/ORG/Pop/01.mp3'), '');
  const f2 = R.finder({ moves: [], files: [], home: 'C:\\Users\\Ana', exists: (p) => p === 'C:\\Users\\Ana\\Music\\a.mp3' }); assert.equal(f2('C:\\Users\\Viejo\\Music\\a.mp3'), 'C:\\Users\\Ana\\Music\\a.mp3');
});
