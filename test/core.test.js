'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const os = require('os');
const path = require('path');
const N = require('../src/core/names');
const C = require('../src/core/classify');
const O = require('../src/core/organizer');
const D = require('../src/core/duplicates');
const J = require('../src/core/djapps');
const TG = require('../src/core/tags');
const { Online } = require('../src/core/online');

const tmp = () => fs.mkdtempSync(path.join(os.tmpdir(), 'ordenamix-'));
const S = C.DEFAULTS; const NOW = 2026;
const mk = (id, p, x = {}) => ({ id: String(id).padStart(16, '0'), path: p, name: path.basename(p), ext: path.extname(p), size: 10, dur: 200, bitrate: 320, tag: {}, ...x });
const it = (t) => ({ t, r: C.resolve(t, S, NOW) });

test('nombres: artista, título y versión', () => {
  const id = (name, tag = {}) => N.identify({ name, tag });
  assert.deepEqual([id('01 - Soda Stereo - De Musica Ligera (Official Video).mp3')].map((r) => [r.artist, r.core, r.version])[0], ['Soda Stereo', 'De Musica Ligera', 'Original']);
  assert.equal(id('x.mp3', { artist: 'Bad Bunny', title: 'Tití Me Preguntó (Extended Mix)' }).version, 'Extended');
  assert.equal(id('x.mp3', { artist: 'A', title: 'Tema (Tiësto Remix)' }).version, 'Remix');
  assert.equal(id('x.mp3', { artist: 'A', title: 'Tema (Radio Edit)' }).version, 'Original');
  assert.equal(id('x.mp3', { artist: 'A', title: 'Vivir Mi Vida' }).version, 'Original');
  assert.equal(id('x.mp3', { artist: 'A', title: 'Tema (En Vivo)' }).version, 'En vivo');
  assert.equal(id('a.mp3', { artist: 'Shakira', title: 'Hips (feat. Wyclef)' }).key, id('b.mp3', { artist: 'SHAKIRA, Wyclef', title: 'Hips' }).key);
  assert.notEqual(id('a.mp3', { artist: 'A', title: 'T (X Remix)' }).key, id('b.mp3', { artist: 'A', title: 'T (Y Remix)' }).key);
  assert.equal(id('x.mp3', { artist: 'Unknown Artist', title: 'Track 01' }).title, 'x');
});
test('nombres difíciles de DJ', () => {
  const id = (n) => { const r = N.identify({ name: n + '.mp3', tag: {} }); return [r.artist, r.title]; };
  assert.deepEqual(id('50 Cent - In Da Club'), ['50 Cent', 'In Da Club']); assert.deepEqual(id('2 Minutos - Ya No Sos Igual'), ['2 Minutos', 'Ya No Sos Igual']); assert.deepEqual(id('311 - Down'), ['311', 'Down']);
  assert.deepEqual(id('01 - La Mona Jimenez - Beso a Beso'), ['La Mona Jimenez', 'Beso a Beso']); assert.deepEqual(id('07. Ulises Bueno - Soy un Loco'), ['Ulises Bueno', 'Soy un Loco']); assert.deepEqual(id('128 - 8A - Fisher - Losing It'), ['Fisher', 'Losing It']); assert.deepEqual(id('01 - Tema Solo'), ['', 'Tema Solo']);
  assert.equal(id('Rodrigo - Soy Cordobés - Tema 3')[0], 'Rodrigo');
  const m = (a) => N.splitArtists(a)[0];
  for (const g of ['Earth, Wind & Fire', 'Simón y Garfunkel', 'AC/DC', 'Tyler, The Creator', 'Wisin & Yandel', 'Chano y Tan Biónica', 'Bob Marley & The Wailers']) assert.equal(m(g), g);
  assert.equal(m('Bad Bunny & Chencho Corleone'), 'Bad Bunny'); assert.equal(m('Tiësto x Karol G'), 'Tiësto'); assert.equal(m('Q\' Lokura, La K\'onga'), 'Q\' Lokura');
  assert.equal(N.sameArtist('Los Ángeles Azules', 'Los Ángeles Negros'), 0); assert.equal(N.sameArtist('Rodrigo', 'Rodrigo Tapari'), 0); assert.ok(N.sameArtist('La Mona Jiménez', 'Carlitos La Mona Jiménez') >= 0.85); assert.equal(N.sameArtist('La Banda de Carlitos', 'La Banda de Pepe'), 0);
});
test('repetidas sin audio medido quedan para revisar a mano', async () => {
  const g = await D.findDuplicates([mk(1, '/a/A - T.mp3', { dur: 0 }), mk(2, '/b/A - T.mp3', { dur: 0, size: 11 })].map(it)); assert.equal(g.length, 1); assert.equal(g[0].sure, false);
});
test('nombres seguros para Windows', () => {
  assert.equal(N.safeName('AC/DC: "Live"?'), 'AC DC Live');
  assert.equal(N.safeName('CON'), '_CON'); assert.equal(N.safeName('fin...'), 'fin'); assert.equal(N.safeName('..\\..\\Windows'), 'Windows'); assert.equal(N.safeName('   '), 'Sin nombre');
  assert.ok(!N.safeName('foto\u202egpj.exe').includes('\u202e'));
});
test('año: gana el estreno, no el compilado', () => {
  const y = (tag, years, man) => C.resolve({ name: 'x', tag: { year: tag }, on: { years }, man }, S, NOW).year;
  assert.equal(y(2007, { Deezer: 2007, MusicBrainz: 1990 }), 1990); assert.equal(y(1998, { Deezer: 2015 }), 1998); assert.equal(y(2020, {}), 2020); assert.equal(y(0, {}), 0); assert.equal(y(2007, { MusicBrainz: 1990 }, { year: 1991 }), 1991); assert.equal(y(9999, {}), 0);
});
test('época y velocidad', () => {
  assert.equal(C.epochOf(2026, S, NOW).name, 'Música nueva 2025-2026'); assert.equal(C.epochOf(2024, S, NOW).id, 'mid'); assert.equal(C.epochOf(2006, S, NOW).id, 'classic');
  assert.equal(C.speedOf(90, S).name, 'Lenta'); assert.equal(C.speedOf(128, S).name, 'Rápida');
});
const opts = (dest, x = {}) => ({ mode: 'copy', dest, levels: ['genre', 'year', 'energy'], newApart: true, dupMode: 'best', write: {}, exists: (p) => fs.existsSync(p), ...x });
test('plan: carpetas, repetidas, reglas propias y choques de nombre', async () => {
  const an = { energy: 5, bpm: 128 };
  const a = mk(1, '/m/a/Artista - Tema.mp3', { tag: { genre: 'House', year: 2010 }, an }); const b = mk(2, '/m/b/Artista - Tema.mp3', { bitrate: 128, tag: { genre: 'House', year: 2010 }, an });
  const n = mk(3, '/m/Q Lokura - Nueva.mp3', { size: 11, tag: { genre: 'Cuarteto', year: 2026 }, an }); const c = mk(4, '/m/X - Vals.mp3', { size: 12, tag: { genre: 'Vals', year: 1950 } });
  const list = [a, b, n, c].map(it); const g = await D.findDuplicates(list, { hash: async () => 'igual' });
  assert.equal(g.length, 1); assert.equal(g[0].best, a.id);
  const p = O.buildPlan(list, opts('/d', { custom: [{ id: 'abcd', name: 'Entrada', genres: ['Vals'] }, { id: 'vacia', name: 'Vacía' }] }), g); const f = Object.fromEntries(p.ops.map((x) => [x.id, x.folders.join('/')]));
  assert.equal(f[a.id], 'Electrónica/2010/5 Fuerte'); assert.equal(f[b.id], '_Repetidas/Artista - Tema'); assert.match(f[n.id], /^Música nueva 2025-2026\/Cuarteto/); assert.equal(f[c.id], 'Entrada');
  const q = O.buildPlan(list, opts('/d', { levels: [], dupMode: 'off', newApart: false }), []); assert.equal(new Set(q.ops.map((x) => x.to.toLowerCase())).size, 4);
});
test('repetidas: nunca junta remix con original ni nombres iguales con otra duración', async () => {
  const l = [mk(1, '/a/A - T.mp3'), mk(2, '/b/A - T (X Remix).mp3', { size: 11 }), mk(3, '/c/A - T.mp3', { size: 12, dur: 400 })].map(it);
  const g = await D.findDuplicates(l); assert.equal(g.filter((x) => x.sure).length, 0); assert.equal(g.length, 1);
});
for (const mode of ['copy', 'move']) {
  test(`${mode === 'copy' ? 'copiar' : 'mover'} y deshacer deja todo como estaba`, async () => {
    const T = tmp(); const src = path.join(T, 'o'); const dest = path.join(T, 'd'); fs.mkdirSync(src);
    const list = ['A - Uno.mp3', 'B - Dos.mp3'].map((n, i) => { const p = path.join(src, n); fs.writeFileSync(p, 'x'.repeat(i + 5)); return it(mk(i + 1, p, { size: i + 5, tag: { genre: 'Rock', year: 1999 } })); });
    const o = opts(dest, { mode }); const jf = path.join(T, 'j.jsonl'); const r = await O.execute(O.buildPlan(list, o), o, { journal: jf, writeTags: async () => null });
    assert.equal(r.done, 2); assert.equal(r.errors.length, 0); assert.ok(fs.existsSync(path.join(dest, 'Rock/1999/Sin analizar/A - Uno.mp3'))); assert.equal(fs.existsSync(path.join(src, 'A - Uno.mp3')), mode === 'copy');
    const trashed = []; const u = await O.undo(jf, { writeTags: async () => null, trash: async (p) => { trashed.push(p); fs.unlinkSync(p); } });
    assert.equal(u.errors.length, 0); assert.equal(fs.readFileSync(path.join(src, 'A - Uno.mp3'), 'utf8'), 'xxxxx'); assert.equal(fs.existsSync(dest), false); assert.equal(trashed.length, mode === 'copy' ? 2 : 0); fs.rmSync(T, { recursive: true });
  });
}
test('no pisa archivos que ya existen', async () => {
  const T = tmp(); fs.mkdirSync(path.join(T, 'd')); fs.writeFileSync(path.join(T, 'a.mp3'), 'nuevo'); fs.writeFileSync(path.join(T, 'd', 'a.mp3'), 'viejo');
  const o = opts(path.join(T, 'd'), { levels: [], newApart: false, mode: 'move' }); const p = O.buildPlan([it(mk(1, path.join(T, 'a.mp3')))], o); assert.match(p.ops[0].to, /a \(2\)\.mp3$/);
  await assert.rejects(O.safeMove(path.join(T, 'a.mp3'), path.join(T, 'd', 'a.mp3'))); assert.equal(fs.readFileSync(path.join(T, 'd', 'a.mp3'), 'utf8'), 'viejo'); fs.rmSync(T, { recursive: true });
});
test('una copia modificada después se conserva al deshacer', async () => {
  const T = tmp(); fs.writeFileSync(path.join(T, 'a.mp3'), 'hola'); const o = opts(path.join(T, 'd'), { levels: [] }); const jf = path.join(T, 'j'); const p = O.buildPlan([it(mk(1, path.join(T, 'a.mp3')))], o);
  await O.execute(p, o, { journal: jf, writeTags: async () => null }); fs.writeFileSync(p.ops[0].to, 'hola con cues');
  const u = await O.undo(jf, { writeTags: async () => null, trash: async () => assert.fail('no debía borrar') }); assert.equal(u.kept.length, 1); fs.rmSync(T, { recursive: true });
});
test('comentario: agrega la intensidad sin perder lo anterior ni repetirse', () => {
  const r = { energy: 5, energyName: 'Fuerte', speed: { id: 'fast', name: 'Rápida' } }; const w = { energy: true };
  const a = TG.buildTagPatch({ comment: 'mi nota' }, r, w).comment; assert.equal(a, 'Energía 5 (Fuerte) - Rápida | mi nota');
  assert.equal(TG.buildTagPatch({ comment: a, grouping: 'Energía 5 (Fuerte) - Rápida' }, { ...r, energy: 2, energyName: 'Suave' }, w).comment, 'Energía 2 (Suave) - Rápida | mi nota');
  assert.deepEqual(TG.buildTagPatch({ comment: a, grouping: 'mío' }, r, w), {});
});
test('Serato: formato de caja, rutas y respaldo de las cajas anteriores', () => {
  const b = J.crateBytes(['Users/Ana/Music/a.mp3']); assert.equal(b.subarray(0, 4).toString(), 'vrsn'); assert.equal(b.readUInt32BE(4), 0x38);
  assert.ok(b.includes(Buffer.from('6f74726b000000327074726b0000002a005500730065', 'hex'))); assert.equal(J.seratoPath('D:\\Música\\a b.mp3'), 'Música/a b.mp3');
  const T = tmp(); const go = () => J.exportLists('serato', [{ folders: ['Rock', '1999'], paths: ['/x/a.mp3'] }], { musicDir: T }); const sub = path.join(T, '_Serato_', 'Subcrates');
  fs.mkdirSync(sub, { recursive: true }); fs.writeFileSync(path.join(sub, 'Mía.crate'), 'no tocar'); go(); go();
  assert.deepEqual(fs.readdirSync(sub).sort(), ['Mía.crate', 'OrdenaMix%%Rock%%1999.crate', 'OrdenaMix%%Rock.crate', 'OrdenaMix.crate']); assert.equal(fs.readFileSync(path.join(sub, 'Mía.crate'), 'utf8'), 'no tocar'); fs.rmSync(T, { recursive: true });
});
test('rekordbox y M3U: contenido escapado', () => {
  assert.equal(J.fileLocation('C:\\Música\\A & B #1.mp3'), 'file://localhost/C:/M%C3%BAsica/A%20%26%20B%20%231.mp3');
  const T = tmp(); const r = J.exportLists('rekordbox', [{ folders: ['Rock & Pop'], paths: ['C:\\a.mp3'] }], { outDir: T, info: () => ({ title: '<b>"x"</b>', artist: 'A&B', bpm: 128, energy: 6 }) });
  const x = fs.readFileSync(r.files[0], 'utf8'); assert.ok(x.includes('Name="&lt;b&gt;&quot;x&quot;&lt;/b&gt;"')); assert.ok(x.includes('AverageBpm="128.00"')); assert.ok(x.includes('Name="Rock &amp; Pop"'));
  const m = J.exportLists('mixxx', [{ folders: ['A', 'B'], paths: ['C:\\a.mp3'] }], { outDir: T, info: () => ({ title: 'x\r\n#EXTM3U', artist: 'y' }) }); assert.match(m.files[0], /A - B\.m3u8$/); assert.equal(fs.readFileSync(m.files[0], 'utf8').split('\r\n').length, 4); fs.rmSync(T, { recursive: true });
});
test('servicios: solo sitios permitidos, y no confunde canciones', async () => {
  const seen = []; const o = new Online({ wait: async () => {}, userAgent: 'x', fetch: async (u) => { seen.push(new URL(u).hostname); return new Response(JSON.stringify(u.includes('/search') ? { data: [{ id: 1, title: 'Otra Cosa', artist: { name: 'A' }, album: { id: 1 } }] } : { recordings: [], results: [] })); } });
  await assert.rejects(o.json('https://malo.com/x')); await assert.rejects(o.json('http://api.deezer.com/x'));
  const r = N.identify({ name: 'x', tag: { artist: 'A', title: 'Tema' } }); const v = await o.lookup(r); assert.equal(v.ok, false); assert.ok(seen.every((h) => /deezer|musicbrainz|itunes/.test(h)));
  assert.equal(Online.match(r, 'A', 'Tema (Z Remix)'), 0.3); assert.ok(Online.match(r, 'A', 'Tema') >= 0.6); assert.equal(Online.match(r, 'Otro', 'Tema'), 0);
});
test('evento en Serato: respeta las cajas del usuario y reemplaza solo las propias', () => {
  const T = tmp(); const sub = path.join(T, '_Serato_', 'Subcrates'); fs.mkdirSync(sub, { recursive: true }); fs.writeFileSync(path.join(sub, 'Playlist sábado.crate'), 'mía');
  const go = (moments, owned) => J.exportLists('serato', [{ folders: [], paths: ['/x/a.mp3', '/x/b.mp3'] }, ...moments.map((m) => ({ folders: [m], paths: ['/x/a.mp3'] }))], { musicDir: T, root: 'Playlist sábado', owned });
  const a = go(['01 Previa', '02 Cierre'], []); assert.equal(a.root, 'Playlist sábado (OrdenaMix)'); assert.match(a.how, /«Playlist sábado \(OrdenaMix\)»/);
  const b = go(['01 Previa'], a.files); assert.equal(b.root, a.root);
  assert.deepEqual(fs.readdirSync(sub).sort(), ['Playlist sábado (OrdenaMix)%%01 Previa.crate', 'Playlist sábado (OrdenaMix).crate', 'Playlist sábado.crate']); assert.equal(fs.readFileSync(path.join(sub, 'Playlist sábado.crate'), 'utf8'), 'mía');
  J.exportLists('serato', [{ folders: ['Rock'], paths: ['/x/a.mp3'] }], { musicDir: T }); assert.equal(fs.existsSync(b.files[0]), true); fs.rmSync(T, { recursive: true });
});
test('eventos: nombres largos, repetidos y con % no pisan nada ajeno', () => {
  const T = tmp(); const sub = path.join(T, '_Serato_', 'Subcrates'); fs.mkdirSync(sub, { recursive: true }); const L = [{ folders: [], paths: ['/x/a.mp3'] }];
  for (const n of ['Casamiento de Maria Florencia y Juan Ignacio en Villa Maria', '100% %%% fiesta 50% % % % % % % % %']) {
    const first = J.exportLists('serato', L, { musicDir: T, root: n, owned: [] }).files[0]; fs.writeFileSync(first, 'mía');
    const r = J.exportLists('serato', L, { musicDir: T, root: n, owned: [] }); assert.notEqual(r.files[0], first); assert.equal(fs.readFileSync(first, 'utf8'), 'mía');
  }
  assert.equal(J.exportLists('serato', [{ folders: [], paths: ['\\\\nas\\a.mp3'] }], { musicDir: T, root: 'Red', owned: [] }).files.length, 0);
  for (const app of ['rekordbox', 'mixxx', 'virtualdj']) {
    const o = { outDir: path.join(T, app), info: () => ({}), root: 'Sab' }; const a = J.exportLists(app, L, { ...o, owned: [] }); const b = J.exportLists(app, L, { ...o, owned: [] }); assert.notEqual(a.files[0], b.files[0]);
    const c = J.exportLists(app, L, { ...o, root: 'Otro', owned: a.files }); assert.equal(fs.existsSync(a.files[0]), false); assert.equal(fs.existsSync(b.files[0]), true); assert.equal(fs.existsSync(c.files[0]), true);
  }
  fs.rmSync(T, { recursive: true });
});
test('cajas de dos usuarios no se pisan', () => {
  const T = tmp(); const L = (g) => [{ folders: [g], paths: ['/x/a.mp3'] }]; const a = J.exportLists('serato', L('Rock'), { musicDir: T }); const b = J.exportLists('serato', L('Pop'), { musicDir: T, root: 'OrdenaMix Ana', owned: [] });
  J.exportLists('serato', L('Pop2'), { musicDir: T, root: 'OrdenaMix Ana', owned: b.files }); assert.ok(a.files.every((f) => fs.existsSync(f))); J.exportLists('serato', L('Jazz'), { musicDir: T, owned: a.files });
  assert.deepEqual(fs.readdirSync(path.join(T, '_Serato_', 'Subcrates')).sort(), ['OrdenaMix Ana%%Pop2.crate', 'OrdenaMix Ana.crate', 'OrdenaMix%%Jazz.crate', 'OrdenaMix.crate']); fs.rmSync(T, { recursive: true });
});
