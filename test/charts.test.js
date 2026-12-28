'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Online } = require('../src/core/online');
const C = require('../src/core/charts');
const KW = (d, rows, h = 'Artist and Title') => `<span>${d}</span><table><thead><tr><th class="np">Pos</th><th>P+</th><th>${h}</th><th>Days</th><th>Pk</th><th>(x?)</th><th>Streams</th></tr></thead><tbody>${rows.map(([p, t, s]) => `<tr><td class="np">${p}</td><td>=</td><td class="text mp"><div>${t}</div></td><td>7</td><td>1</td><td>(x1)</td><td>${s}</td></tr>`).join('')}</tbody></table>`;
const SP = KW('2026/12/26', [[1, '<a href="../artist/x.html">Anuel AA</a> - <a href="../track/4uLU6hMCjMI75M1A2tKUQC.html">Neblina</a> (w/ <a>Ovy</a>)', '194,697'], [2, '<a>A &amp; B</a> - <a>Tema &#39;X&#39;</a>', '10']]);
const SZ = '\ufeff"Monday, 28 December 2026 [performance over the past 7 days]"\nRank,Artist,Title\n1,"A & B","Tema \'X\'"\n2,"C, D","Di ""hola"""\n';
const BB = 'chart_week,current_week,title,performer,last_week\n2026-12-19,1,Vieja,Z,1\n2026-12-26,2,"Uno, Dos",Y Featuring W,1\n2026-12-26,1,Primera,X,1\n2021-01-01,1,Antigua,Q,1\n';
const now = Date.parse('2026-12-28');
const net = (map, seen = []) => new Online({ wait: async () => {}, userAgent: 'x', fetch: async (u) => { seen.push(u); for (const [k, v] of Object.entries(map)) if (u.includes(k)) return typeof v === 'number' ? new Response('', { status: v }) : new Response(v); return new Response('', { status: 404 }); } });
test('rankings: lee las tablas de cada servicio', () => {
  const k = C.readKworb(SP); assert.equal(k.date, '2026-12-26'); assert.deepEqual([k.rows[0].artist, k.rows[0].title, k.rows[0].plays, k.rows[0].url], ['Anuel AA, Ovy', 'Neblina', 194697, 'https://open.spotify.com/track/4uLU6hMCjMI75M1A2tKUQC']); assert.deepEqual([k.rows[1].artist, k.rows[1].title], ['A & B', "Tema 'X'"]);
  assert.equal(C.readKworb(KW('2026/11/12', [[1, 'P - Q', '5']], 'Track')).rows[0].title, 'Q');
  const s = C.readShazam(SZ); assert.equal(s.date, '2026-12-28'); assert.deepEqual([s.rows[1].artist, s.rows[1].title], ['C, D', 'Di "hola"']);
  const b = C.readBillboard(BB); assert.equal(b.date, '2026-12-26'); assert.deepEqual(b.rows.map((x) => [x.pos, x.artist, x.title]), [[1, 'X', 'Primera'], [2, 'Y feat. W', 'Uno, Dos']]); assert.throws(() => C.readBillboard('a,b\n1,2\n'), /formato/);
});
test('rankings: «Todos» premia estar en varios y descarta lo viejo y lo que falla', async () => {
  const on = net({ 'spotify/country/ar': SP, 'top-200/argentina': SZ, 'youtube/insights/ar': KW('2026/11/12', [[1, 'P - Q', '5']], 'Track'), 'marketingtools': 500 });
  const r = await C.chart(on, 'todos', 'ar', { now }); assert.equal(r.name, 'Todos AR'); assert.equal(r.rows[0].title, "Tema 'X'"); assert.deepEqual(r.rows[0].where, [{ s: 'Spotify', pos: 2 }, { s: 'Shazam', pos: 1 }]); assert.deepEqual(r.failed.sort(), ['Apple Music', 'YouTube (desactualizado)']); assert.equal(r.parts.length, 2); assert.ok(!('score' in r.rows[0]));
});
test('rankings: países raros, sin ranking y textos ajenos', async () => {
  const seen = []; const on = net({ 'top-200/dominican-republic': SZ }, seen); assert.equal((await C.chart(on, 'shazam', 'do')).name, 'Shazam DO');
  await assert.rejects(C.chart(on, 'spotify', 'ar'), /no publica ranking de Argentina/); await assert.rejects(C.chart(on, 'apple', 'global'), /ranking mundial/); await assert.rejects(C.chart(on, 'lastfm', 'ar'), /clave/); await assert.rejects(C.chart(on, 'raro', 'ar'));
  await C.chart(on, 'shazam', '../../x').catch(() => {}); assert.ok(seen.every((u) => !u.includes('..')));
  assert.equal(C.readKworb(KW('2026/12/26', [[1, '<script>x</script>&lt;b&gt;A - B', '1']])).rows[0].artist, 'x<b>A');
});
