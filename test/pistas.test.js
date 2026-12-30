'use strict';
const test = require('node:test'); const assert = require('node:assert/strict'); const fs = require('fs'); const os = require('os'); const path = require('path');
const { buildClues, folderClue } = require('../src/core/clues'); const { resolve } = require('../src/core/classify'); const O = require('../src/core/organizer'); const { Library } = require('../src/core/store');
let n = 0; const song = (p, artist, title, tag = {}) => ({ id: `s${n++}`, path: p, name: p.split(/[\\/]/).pop(), size: 1, tag: { artist, title, ...tag } });

test('pistas: el género sale de las carpetas de la persona y de los otros temas del artista', () => {
  const l = [song('C:\\M\\MUSICA MOVIDA\\CUARTETO\\DALE Q VA\\a.mp3', 'Banda Zzz', 'A'), song('C:\\M\\MUSICA MOVIDA\\CUARTETO\\DALE Q VA\\b.mp3', 'Banda Zzz', 'B'), song('C:\\M\\Descarga 7\\c.mp3', 'Banda Zzz', 'C'), song('C:\\M\\ELECTRONICA\\TECH HOUSE\\TECH HOUSE 2020\\d.mp3', 'Nadie', 'D'), song('C:\\M\\Descarga 7\\e.mp3', 'Otro', 'E'), song('C:\\M\\ELECTRONICA\\TECH HOUSE\\f.mp3', 'X', 'F', { genre: 'House' })];
  const c = buildClues(l); const g = (i) => { const r = resolve(l[i], {}, 2026, c(l[i])); return [r.genre, r.sub, r.genreFrom]; };
  assert.deepEqual(g(0), ['Cuarteto', '', 'carpeta']); assert.deepEqual(g(2), ['Cuarteto', '', 'artista']); assert.deepEqual(g(3), ['Electrónica', 'Tech House', 'carpeta']); assert.deepEqual(g(4).slice(0, 2), ['', '']); assert.deepEqual(g(5).slice(0, 2), ['Electrónica', 'Tech House']);
  assert.equal(resolve({ ...l[0], man: { genre: 'Rock' } }, {}, 2026, c(l[0])).genre, 'Rock'); assert.equal(resolve(l[3], {}, 2026, c(l[3])).year, 0);
});
test('pistas: ignora las carpetas que armó la app y las que mienten', () => {
  assert.equal(folderClue(['M', 'Rock', 'Intermedia 2007-2024', 'Media']), null); assert.equal(folderClue(['M', 'Sin género', 'Sin año']), null); assert.equal(folderClue(['M', 'CUMBIA', '2025']).genre, 'Cumbia'); assert.deepEqual([folderClue(['CUMBIA', 'CUMBIA RKT']).genre, folderClue(['CUMBIA', 'CUMBIA RKT']).sub], ['Cumbia', 'Cumbia RKT']);
  const l = Array.from({ length: 10 }, (_, i) => song(`/m/ROCK/${i}.mp3`, `A${i}`, 'x', { genre: 'Cuarteto' })); l.push(song('/m/ROCK/z.mp3', 'Z', 'z')); assert.equal(buildClues(l)(l[10]).cands.length, 0);
});
test('profundidad: divide donde hay mucho y no deja carpetas de uno o dos temas', () => {
  const l = []; const add = (k, genre, sub, year, main) => { for (let i = 0; i < k; i++) l.push({ id: `p${l.length}`, r: { genre, sub, year, main, epoch: { name: 'x' }, energy: 3 } }); };
  add(60, 'Electrónica', 'House', 2020, 'A'); add(30, 'Electrónica', 'Techno', 2021, 'B'); add(2, 'Electrónica', 'Trance', 2021, 'C'); add(3, 'Blues', 'Delta', 1950, 'D');
  const c = {}; for (const f of O.deepFolders(l, ['genre', 'sub', 'artist'], { max: 20, min: 5 }).values()) c[f.join('/')] = (c[f.join('/')] || 0) + 1;
  assert.deepEqual(c, { 'Electrónica/House': 60, 'Electrónica/Techno': 30, 'Electrónica': 2, Blues: 3 });
  const y = [1981, 1983, 1985, 1987, 1988, 1995].map((v, i) => ({ id: `y${i}`, r: { genre: 'Rock', year: v } })); const d = {}; for (const f of O.deepFolders(y, ['genre', 'year'], { max: 3, min: 5 }).values()) d[f.join('/')] = (d[f.join('/')] || 0) + 1; assert.deepEqual(d, { 'Rock/Años 1980': 5, Rock: 1 });
});
test('biblioteca: anota solo lo que cambió y se recupera de un corte', () => {
  const T = fs.mkdtempSync(path.join(os.tmpdir(), 'omx-')); const f = path.join(T, 'b.json'); const def = () => ({ tracks: {}, best: {} }); const open = () => new Library(f, def());
  const a = open(); for (let i = 0; i < 50; i++) a.data.tracks[`t${i}`] = { id: `t${i}`, v: 0 }; a.flush(); const size = fs.statSync(f).size;
  a.data.tracks.t3.v = 9; a.mark('t3'); delete a.data.tracks.t4; a.data.best.x = 't3'; a.flush(); assert.equal(fs.statSync(f).size, size); assert.ok(fs.statSync(f + '.cambios').size < 200);
  fs.appendFileSync(f + '.cambios', '{"t":{"id":"t5","v'); const b = open(); assert.equal(b.data.tracks.t3.v, 9); assert.ok(!b.data.tracks.t4); assert.equal(b.data.best.x, 't3'); assert.equal(b.data.tracks.t5.v, 0);
  b.data.tracks.t6.v = 7; b.mark('t6'); b.flush(); const c = open(); assert.equal(c.data.tracks.t6.v, 7); assert.equal(Object.keys(c.data.tracks).length, 49); c.compact(); assert.ok(!fs.existsSync(f + '.cambios')); assert.equal(open().data.tracks.t3.v, 9); clearTimeout(a.timer); clearTimeout(b.timer); fs.rmSync(T, { recursive: true });
});
