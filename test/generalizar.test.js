'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const O = require('../src/core/organizer');
const { GENRES } = require('../src/core/genres');
let n = 0; const mk = (genre, sub, k) => Array.from({ length: k }, () => ({ t: { id: `i${++n}`, path: `/m/${n}.mp3`, size: 1, tag: {} }, r: { genre, sub, year: 2000, energy: 3, epoch: { id: 'mid', name: 'x' }, speed: { name: 'x' }, title: `t${n}`, artist: 'a', main: 'a', version: 'Original' } }));
const count = (items, o, groups) => { const p = O.buildPlan(items, { mode: 'copy', dest: '/d', levels: ['genre', 'sub'], dupMode: 'best', ...o }, groups); const c = {}; for (const x of p.ops) { const k = x.folders.join('/'); c[k] = (c[k] || 0) + 1; } return [c, p]; };
test('generalizar: la tabla usa géneros que existen', () => { const all = new Set(GENRES.map((g) => g.name)); for (const [a, l] of Object.entries(O.RELATED)) for (const x of [a, ...l]) assert.ok(all.has(x), x); });
test('generalizar: lo chico va con lo parecido más grande y el subgénero chico queda suelto', () => {
  const l = [...mk('Rock', 'Rock nacional', 12), ...mk('Rock', 'Grunge', 2), ...mk('Blues', 'Blues rock', 2), ...mk('Jazz', '', 3), ...mk('Infantil', '', 1), ...mk('', '', 2)];
  const [c, p] = count(l, { few: 5 }); assert.deepEqual(c, { 'Rock/Rock nacional': 12, Rock: 4, Jazz: 3, Infantil: 1, 'Sin género': 2 }); assert.deepEqual(p.joined, [{ from: 'Blues', to: 'Rock', n: 2 }]); assert.equal(p.loose, 2); assert.equal(l[14].r.genre, 'Blues');
  assert.deepEqual(count(l, {})[0], { 'Rock/Rock nacional': 12, 'Rock/Grunge': 2, 'Blues/Blues rock': 2, Jazz: 3, Infantil: 1, 'Sin género': 2 });
  assert.deepEqual(count(l, { few: 5, levels: ['genre'] })[0], { Rock: 16, Jazz: 3, Infantil: 1, 'Sin género': 2 });
});
test('generalizar: no encadena: una balada no termina en electrónica', () => {
  assert.deepEqual(count([...mk('Electrónica', '', 20), ...mk('Pop', '', 2), ...mk('Baladas y Románticas', '', 1)], { few: 5 })[0], { 'Electrónica': 20, Pop: 2, 'Baladas y Románticas': 1 });
});
test('generalizar: uniones a mano, empates y repetidas que no cuentan', () => {
  assert.deepEqual(count([...mk('Metal', 'Thrash y Speed metal', 6), ...mk('Rock', '', 3)], { join: { Metal: 'Rock' } })[0], { 'Rock/Metal': 6, Rock: 3 });
  assert.deepEqual(count([...mk('Blues', '', 2), ...mk('Jazz', '', 2)], { few: 5 })[0], { Blues: 2, Jazz: 2 });
  const l = [...mk('Blues', '', 3), ...mk('Rock', '', 9)]; const [c] = count(l, { few: 3 }, [{ sure: true, ids: [l[0].t.id, l[1].t.id], best: l[0].t.id, artist: 'a', title: 'b' }]); assert.deepEqual(c, { Rock: 11, '_Repetidas/a - b': 1 });
});
