'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const path = require('path');
const { GENRES } = require('../src/core/genres');
const { safeName, norm } = require('../src/core/names');
const E = require('../src/core/events');

const hex = (n) => n.toString(16).padStart(16, '0');
const ids = () => { let n = 0xabc000; return () => hex(n++); };
const NOW = new Date(2026, 5, 15);
let auto = 1;
const song = (o = {}) => { const n = o.n || auto++; return { id: hex(n), main: `Artista ${n}`, artist: `Artista ${n}`, core: `Tema ${n}`, key: `artista ${n}|tema ${n}|`, genre: 'Cuarteto', sub: '', year: 2020, epoch: { id: 'mid' }, bpm: 120, energy: 4, camelot: '8A', pop: 50, charts: [], dur: 200, version: 'Original', folder: '', ...o }; };
const many = (n, f = () => ({})) => Array.from({ length: n }, (_, i) => song(f(i)));
const mom = (o = {}) => ({ id: hex(0xf00), name: 'Set', minutes: 60, genres: [], energyFrom: 0, energyTo: 0, yearFrom: 0, yearTo: 0, tracks: [], ...o });
const ev = (...moments) => ({ id: hex(1), name: 'Fiesta', date: '', place: '', notes: '', moments: moments.map((m, i) => mom({ id: hex(0xf00 + i), ...m })) });
const run = (event, items, o = {}) => E.suggest({ event, items, now: NOW, ...o });
const map = (items) => new Map(items.map((x) => [x.id, x]));
const secs = (list, by) => list.reduce((a, id) => a + by.get(id).dur, 0);

test('plantillas: géneros del catálogo, nombres de carpeta válidos y energías en orden', () => {
  const names = new Set(GENRES.flatMap((g) => [g.name, ...g.subs]));
  assert.deepEqual(E.TEMPLATES.map((t) => t.id), ['blanco', 'boliche', 'casamiento', 'quince', 'cumple', 'corporativo']);
  for (const t of E.TEMPLATES) {
    for (const m of t.moments) {
      for (const g of m.genres) assert.ok(names.has(g), `${t.id}/${m.name}: ${g}`);
      assert.equal(safeName(m.name), m.name);
      assert.ok(m.energyFrom <= m.energyTo && m.energyTo <= 6 && m.minutes > 0);
    }
    const c = E.cleanEvent({ name: t.name, moments: t.moments }, { newId: ids() });
    c.moments.forEach((m, i) => { for (const k of Object.keys(t.moments[i])) assert.deepEqual(m[k], t.moments[i][k]); });
  }
  assert.deepEqual(E.TEMPLATES[0].moments, [{ name: 'Set', minutes: 120, genres: [], energyFrom: 0, energyTo: 0 }]);
});

test('cleanEvent: rechaza lo que no es un evento', () => {
  for (const x of [null, undefined, 5, 'x', [], {}, { name: '' }, { name: ' \u0000\n ' }, { name: {} }, { name: ['a'] }]) assert.throws(() => E.cleanEvent(x, {}), /evento/);
  assert.throws(() => E.cleanEvent(JSON.parse('{"__proto__":{"name":"x"}}'), {}), /nombre/);
  assert.throws(() => E.cleanEvent(Object.create({ name: 'heredado' }), {}), /nombre/);
});

test('cleanEvent: tipos equivocados y basura', () => {
  const r = E.cleanEvent({ id: '../x', name: `  Fies\u0000ta\n${'é'.repeat(200)}`, date: '2026-02-30', place: 9, notes: 'a\r\nb\u0007', evil: 1,
    moments: [null, 4, [], { id: hex(5), name: 7, minutes: '45', genres: 'x', energyFrom: 5, energyTo: 2, yearFrom: 2010, yearTo: 1990, tracks: { length: 9 } },
      { id: hex(5), minutes: Infinity, genres: [1, '  ', 'Cumbia', 'Cumbia', 'x'.repeat(100)], energyFrom: 3, energyTo: 0, yearFrom: 12, yearTo: 1e9, tracks: [hex(1), hex(1), 'Z', hex(2), null] }] }, { newId: ids(), has: (id) => id !== hex(2) });
  assert.match(r.id, /^[0-9a-f]{16}$/);
  assert.ok(r.name.length <= 80 && r.name.startsWith('Fies ta'));
  assert.deepEqual([r.date, r.place, r.notes, 'evil' in r], ['', '9', 'a\nb', false]);
  const [a, b] = r.moments;
  assert.equal(r.moments.length, 2);
  assert.deepEqual([a.id, a.name, a.minutes, a.genres, a.energyFrom, a.energyTo, a.yearFrom, a.yearTo, a.tracks], [hex(5), '7', 45, [], 2, 5, 1990, 2010, []]);
  assert.notEqual(a.id, b.id);
  assert.deepEqual([b.name, b.minutes, b.genres.length, b.energyFrom, b.energyTo, b.yearFrom, b.yearTo, b.tracks], ['Momento', 60, 2, 3, 0, 0, 0, [hex(1)]]);
  assert.equal(b.genres[1].length, 60);
  assert.equal({}.name, undefined);
});

test('cleanEvent: límites, idempotencia y arreglos enormes', () => {
  const big = new Array(4e9); big[0] = hex(3);
  const t0 = Date.now();
  const r = E.cleanEvent({ name: '😀'.repeat(60), date: '2028-02-29', notes: 'x'.repeat(1e6), moments: Array.from({ length: 500 }, (_, i) => ({ minutes: i ? 9999 : -5, genres: big, tracks: i ? big : Array.from({ length: 5000 }, (_v, k) => hex(k)) })) }, { newId: () => 'malo' });
  assert.ok(Date.now() - t0 < 1000);
  assert.ok(r.name.length <= 80 && r.name.isWellFormed());
  assert.deepEqual([r.date, r.notes.length, r.moments.length, r.moments[0].tracks.length, r.moments[0].minutes, r.moments[1].minutes], ['2028-02-29', 1000, 40, 2000, 0, 720]);
  assert.equal(new Set(r.moments.map((m) => m.id)).size, 40);
  assert.deepEqual(E.cleanEvent(r, {}), r);
  assert.equal(E.cleanEvent({ name: 'x', moments: 'no' }).moments.length, 1);
  const same = E.cleanEvent({ name: 'x', moments: [{}, {}, {}] }, { newId: () => hex(7) });
  assert.equal(new Set(same.moments.map((m) => m.id)).size, 3);
});

test('harmonic', () => {
  for (const [a, b] of [['8A', '8A'], ['8A', '9A'], ['8A', '7a'], ['8A', '8B'], ['12A', '1A'], ['01B', '12B'], ['', '8A'], [undefined, null], ['13A', '2A']]) assert.equal(E.harmonic(a, b), true, `${a} ${b}`);
  for (const [a, b] of [['8A', '10A'], ['8A', '9B'], ['1A', '11A'], ['12A', '1B']]) assert.equal(E.harmonic(a, b), false, `${a} ${b}`);
});

test('suggest: llena hasta los minutos descontando lo que hay, sin pasarse', () => {
  const items = many(200, (i) => ({ dur: 150 + (i * 37) % 200 })); const by = map(items);
  const e = ev({ minutes: 60, tracks: [items[0].id, items[1].id] });
  const r = run(e, items)[e.moments[0].id];
  const total = secs(r, by) + items[0].dur + items[1].dur;
  assert.ok(total <= 3600 && total > 3480, String(total));
  assert.ok(!r.includes(items[0].id) && new Set(r).size === r.length);
  assert.deepEqual(run(ev({ minutes: 0 }), items), { [hex(0xf00)]: [] });
  assert.deepEqual(run(ev({ minutes: 5, tracks: [items[0].id, items[2].id, items[4].id] }), items), { [hex(0xf00)]: [] });
  assert.equal(run(ev({ minutes: 3 }), many(5, () => ({ dur: 210 })))[hex(0xf00)].length, 1);
});

test('suggest: ni repetidas, ni otra versión, ni otra copia, en todo el evento', () => {
  const base = many(12);
  const items = base.flatMap((x, i) => [x, { ...x, id: hex(0x9000 + i), version: 'Remix', key: `${x.key}remix` }, { ...x, id: hex(0xa000 + i), core: x.core.toUpperCase() }]);
  const by = map(items);
  const e = ev({ minutes: 20, tracks: [hex(0x9000)] }, { minutes: 20 }, { minutes: 60 });
  const r = run(e, items); const got = Object.values(r).flat();
  assert.equal(got.length, 11);
  assert.equal(new Set(got.map((id) => norm(by.get(id).core))).size, 11);
  assert.ok(!got.some((id) => norm(by.get(id).core) === norm(base[0].core)));
  assert.ok(got.every((id) => by.get(id).version === 'Original'));
  const one = run(e, items, { momentId: e.moments[1].id });
  assert.deepEqual(Object.keys(one), [e.moments[1].id]);
  assert.deepEqual(run(e, items, { momentId: 'nada' }), {});
});

test('suggest: respeta género o subgénero y años; nunca afloja el género', () => {
  const items = [...many(5, () => ({ genre: 'Cumbia', sub: 'Cumbia villera' })), ...many(5, () => ({ genre: 'Cumbia', sub: 'Cumbia 420' })), ...many(50, () => ({ genre: 'Rock' })), ...many(3, () => ({ genre: 'Cumbia', sub: 'Cumbia villera', year: 1999 })), ...many(3, () => ({ genre: 'Cumbia', sub: 'Cumbia villera', year: 0 }))];
  const by = map(items); const id = hex(0xf00);
  assert.equal(run(ev({ genres: ['Cumbia villera'], yearFrom: 2010 }), items)[id].length, 5);
  assert.equal(run(ev({ genres: ['cumbia'], yearTo: 2000 }), items)[id].length, 3);
  assert.ok(run(ev({ genres: ['Cumbia'] }), items)[id].every((x) => by.get(x).genre === 'Cumbia'));
  assert.deepEqual(run(ev({ genres: ['Inventado'] }), items)[id], []);
});

test('suggest: sin géneros evita infantiles, hablado, herramientas y Navidad fuera de diciembre', () => {
  const items = [...many(3, () => ({ genre: 'Infantil' })), ...many(3, () => ({ genre: 'Herramientas DJ' })), ...many(3, () => ({ genre: 'Humor y Hablado', sub: 'Humor' })), ...many(3, () => ({ genre: 'Navidad' })), ...many(3, () => ({ genre: '' }))];
  const by = map(items); const id = hex(0xf00); const g = (r) => new Set(r[id].map((x) => by.get(x).genre));
  assert.deepEqual([...g(run(ev({}), items))], ['']);
  assert.deepEqual([...g(run(ev({}), items, { now: new Date(2026, 11, 26) }))].sort(), ['', 'Navidad']);
  assert.deepEqual([...g(run({ ...ev({}), date: '2027-03-01' }, items, { now: new Date(2026, 11, 26) }))], ['']);
  assert.deepEqual([...g(run(ev({ genres: ['Navidad', 'Infantil'] }), items))].sort(), ['Infantil', 'Navidad']);
});

test('suggest: energía, primero el rango, después un punto, después sin analizar', () => {
  const id = hex(0xf00); const mk = (energy, n) => many(n, () => ({ energy }));
  const a = mk(4, 40); const b = mk(3, 10); const c = mk(1, 10); const d = mk(0, 10);
  const items = [...d, ...c, ...b, ...a]; let by = map(items);
  const lv = (its, m) => { by = map(its); return run(ev(m), its)[id].map((x) => by.get(x).energy); };
  assert.deepEqual([...new Set(lv(items, { minutes: 60, energyFrom: 4, energyTo: 5 }))], [4]);
  const short = lv([...d.slice(0, 2), ...c, ...b, ...a.slice(0, 3)], { minutes: 60, energyFrom: 4, energyTo: 5 });
  assert.deepEqual([4, 3, 0, 1].map((x) => short.filter((y) => y === x).length), [3, 10, 2, 0]);
});

test('suggest: saltea duraciones raras, acapellas e instrumentales; aguanta datos rotos', () => {
  const good = song();
  const items = [good, song({ dur: 59 }), song({ dur: 901 }), song({ dur: undefined }), song({ version: 'Acapella' }), song({ version: 'Instrumental' }), null, {}, { id: hex(0xeee) }];
  assert.deepEqual(run(ev({}), items), { [hex(0xf00)]: [good.id] });
  const bare = { id: hex(0xeef), dur: 200 };
  assert.deepEqual(run(ev({}), [bare]), { [hex(0xf00)]: [bare.id] });
  assert.deepEqual(E.suggest({ event: null, items: null }), {});
  assert.deepEqual(run(ev({}), []), { [hex(0xf00)]: [] });
});

const REPE = (seq) => seq.filter((x, i) => seq.slice(Math.max(0, i - 3), i).some((y) => y.artist === x.artist)).length;
test('suggest: separa al mismo artista cuando se puede', () => {
  const items = many(120, (i) => ({ main: `Banda ${i % 8}`, artist: `Banda ${i % 8}`, pop: i % 8 === 0 ? 100 : 20, bpm: 100 + (i * 7) % 60, energy: 1 + i % 6 }));
  const by = map(items);
  for (let seed = 1; seed < 20; seed++) {
    const e = ev({ minutes: 90 }, { minutes: 45 }); const r = run(e, items, { seed });
    assert.equal(REPE(e.moments.flatMap((m) => r[m.id]).map((x) => by.get(x))), 0, `semilla ${seed}`);
  }
  assert.equal(run(ev({ minutes: 20 }), many(20, () => ({ main: 'Uno', artist: 'Uno' })))[hex(0xf00)].length, 6);
});

test('suggest: equilibra géneros y los agrupa en tandas', () => {
  const G = ['Cuarteto', 'Cumbia', 'Reggaetón'];
  const items = many(900, (i) => ({ genre: i < 700 ? G[0] : i < 800 ? G[1] : G[2], energy: 3 + i % 4, pop: (i * 31) % 100, bpm: 90 + (i * 13) % 50 })); const by = map(items);
  for (let seed = 1; seed < 10; seed++) {
    const seq = run(ev({ minutes: 150, genres: G }), items, { seed })[hex(0xf00)].map((x) => by.get(x));
    for (const g of G) { const n = seq.filter((x) => x.genre === g).length; assert.ok(n >= 13 && n <= 17, `${g} ${n}`); }
    const runs = []; for (const x of seq) { if (runs.length && runs.at(-1).g === x.genre) runs.at(-1).n++; else runs.push({ g: x.genre, n: 1 }); }
    assert.ok(runs.every((r) => r.n >= 4 && r.n <= 6), JSON.stringify(runs));
    const third = Math.floor(seq.length / 3); const avg = (l) => l.reduce((a, x) => a + x.energy, 0) / l.length;
    assert.ok(avg(seq.slice(0, third)) < avg(seq.slice(-third)), 'sube la energía');
  }
});

test('suggest: lo que el momento ya tiene cuenta para el equilibrio', () => {
  const a = many(30); const b = many(30, () => ({ genre: 'Cumbia' })); const by = map([...a, ...b]);
  const r = run(ev({ minutes: 60, genres: ['Cuarteto', 'Cumbia'], tracks: a.slice(0, 8).map((x) => x.id) }), [...a, ...b])[hex(0xf00)];
  assert.ok(r.filter((x) => by.get(x).genre === 'Cumbia').length >= 8);
});

test('suggest: mezcla suave de BPM y tono dentro de la tanda', () => {
  const items = [[90, '8A'], [180, '8A'], [92, '9A'], [130, '3B'], [128, '3B'], [126, '2B']].map(([bpm, camelot]) => song({ bpm, camelot }));
  const by = map(items);
  const seq = run(ev({ minutes: 20 }), items)[hex(0xf00)].map((x) => by.get(x));
  assert.equal(seq.length, 6);
  assert.equal(seq.filter((x, i) => i && (x.bpm > 120 && x.bpm < 140) !== (seq[i - 1].bpm > 120 && seq[i - 1].bpm < 140)).length, 1);
});

test('suggest: prefiere populares, y la semilla cambia el resultado de forma repetible', () => {
  const items = many(500, (i) => ({ pop: i % 100, charts: i % 100 > 90 ? [{ pos: 1 }] : [] })); const by = map(items); const id = hex(0xf00);
  const a = run(ev({}), items)[id];
  assert.deepEqual(run(ev({}), items)[id], a);
  assert.deepEqual(run(ev({}), [...items].reverse())[id], a);
  assert.notDeepEqual([...run(ev({}), items, { seed: 2 })[id]].sort(), [...a].sort());
  assert.ok(a.reduce((s, x) => s + by.get(x).pop, 0) / a.length > 70);
});

test('suggest: un momento amplio no le saca la música a uno específico', () => {
  const items = [...many(4, () => ({ genre: 'Vals', pop: 100 })), ...many(100, () => ({ genre: 'Pop', pop: 10 }))];
  const e = ev({ minutes: 60 }, { minutes: 13, genres: ['Vals'] });
  assert.equal(run(e, items)[e.moments[1].id].length, 3);
});

test('suggest: 20.000 canciones y 10 momentos en menos de un segundo, sin tocar la entrada', () => {
  const G = GENRES; const items = many(20000, (i) => { const g = G[(i * 7) % G.length]; return { main: `Artista ${i % 3000}`, artist: `Artista ${i % 3000}`, genre: g.name, sub: g.subs[i % (g.subs.length || 1)] || '', energy: i % 7, bpm: 70 + (i * 11) % 110, camelot: `${1 + i % 12}${i % 2 ? 'A' : 'B'}`, pop: (i * 17) % 101, dur: 120 + (i * 29) % 240 }; });
  const wed = E.cleanEvent({ name: 'Boda', moments: E.TEMPLATES[2].moments }, { newId: ids() });
  const long = ev(...Array.from({ length: 10 }, () => ({ minutes: 720 })));
  const copy = JSON.stringify([wed, items[5]]); const by = map(items);
  run(wed, items);
  for (const [name, e] of [['casamiento', wed], ['10 x 12 h', long]]) {
    const t0 = performance.now(); const r = run(e, items); const ms = performance.now() - t0;
    console.log(`# ${name}: ${Math.round(ms)} ms, ${Object.values(r).flat().length} canciones, ${e.moments.reduce((a, m) => a + REPE(r[m.id].map((x) => by.get(x))), 0)} artistas cerca`);
    assert.ok(ms < 1000, `${ms} ms`);
    const got = Object.values(r).flat(); assert.equal(new Set(got).size, got.length);
    for (const m of e.moments) assert.ok(secs(r[m.id], by) <= m.minutes * 60 && secs(r[m.id], by) > m.minutes * 60 - 240, m.name);
  }
  assert.equal(JSON.stringify([wed, items[5]]), copy);
});

test('stats', () => {
  const by = map([song({ n: 0x71, dur: 100.4 }), song({ n: 0x72, dur: 'x' })]); const get = (id) => by.get(id);
  const e = ev({ tracks: [hex(0x71), hex(0x72)] }, { tracks: [hex(0x71), hex(0x73)] });
  assert.deepEqual(E.stats(e.moments[0], get), { count: 2, seconds: 100, missing: 0 });
  assert.deepEqual(E.stats(e, get), { count: 4, seconds: 201, missing: 1 });
  assert.deepEqual(E.stats(null, get), { count: 0, seconds: 0, missing: 0 });
});

test('toLists', () => {
  const p = (id) => (id === hex(3) ? '' : `C:\\m\\${parseInt(id, 16)}.mp3`);
  const e = ev({ name: 'Recepción', tracks: [hex(1), hex(3), hex(2)] }, { name: 'Vacío', tracks: [hex(3)] }, { name: 'Baile: 1/2', tracks: [hex(2), hex(4)] });
  assert.deepEqual(E.toLists(e, p), [{ folders: [], paths: [p(hex(1)), p(hex(2)), p(hex(4))] }, { folders: ['01 Recepción'], paths: [p(hex(1)), p(hex(2))] }, { folders: ['03 Baile 1 2'], paths: [p(hex(2)), p(hex(4))] }]);
  assert.deepEqual(E.toLists(ev({ tracks: [hex(1)] }, {}), p), [{ folders: [], paths: [p(hex(1))] }]);
  assert.deepEqual(E.toLists(ev({}), p), [{ folders: [], paths: [] }]);
});

test('copyPlan: nombres seguros, cortos y únicos', () => {
  const T = { [hex(1)]: { path: 'C:\\m\\a.MP3', artist: 'AC/DC', title: '¿Qué? <x>: "y"...' }, [hex(2)]: { path: '/m/sin titulo.flac', artist: '', title: '' }, [hex(3)]: { path: '/m/z.mp3', artist: '😀'.repeat(200), title: '../'.repeat(99) + 'é'.repeat(300) }, [hex(4)]: { path: '' } };
  const get = (id) => T[id]; const dest = path.join(path.sep, 'out');
  const one = E.copyPlan({ ...ev({ tracks: [hex(1), hex(9), hex(4), hex(2)] }), name: 'CON' }, get, dest);
  assert.deepEqual(one, [{ id: hex(1), from: T[hex(1)].path, to: path.join(dest, '_CON', '001 - AC DC - ¿Qué x y.MP3') }, { id: hex(2), from: T[hex(2)].path, to: path.join(dest, '_CON', '002 - sin titulo.flac') }]);
  const e = { ...ev({ name: '😀'.repeat(30), tracks: [hex(3), hex(1)] }, { name: '..', tracks: [hex(3)] }), name: '..\\..\\' + 'ñ'.repeat(74) };
  const two = E.copyPlan(e, get, dest);
  assert.equal(two.length, 3);
  assert.equal(new Set(two.map((x) => x.to.toLowerCase())).size, 3);
  for (const { to } of two) {
    const rel = path.relative(dest, to); const parts = rel.split(path.sep);
    assert.ok(rel.length < 180, String(rel.length)); assert.equal(parts.length, 3); assert.ok(rel.isWellFormed());
    for (const c of parts) assert.equal(safeName(c, 255), c);
  }
  assert.ok(two[2].to.includes(`${path.sep}02 `));
});
