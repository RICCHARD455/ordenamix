'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { Online } = require('../src/core/online');
const N = require('../src/core/names');
const { health } = require('../src/core/health');
const song = N.identify({ name: 'x', tag: { artist: 'Soda Stereo', title: 'De Música Ligera' } });
const make = (o = {}) => { const seen = []; const j = (x) => new Response(JSON.stringify(x));
  const on = new Online({ wait: async () => {}, userAgent: 'x', fetch: async (u) => { const h = new URL(u).hostname; seen.push(h); if (o.down && o.down.includes(h)) throw new Error('sin red');
    if (u.includes('deezer.com/search')) return j({ data: o.none ? [] : [{ id: 1, title: 'De Música Ligera', rank: 700000, artist: { name: 'Soda Stereo' }, album: { id: 9 } }] });
    if (u.includes('deezer.com/album')) return j({ release_date: '2007-01-01', genres: { data: [{ name: 'Rock' }] } });
    if (u.includes('/recording')) return j({ recordings: o.none ? [] : [{ score: 100, title: 'De Música Ligera', 'artist-credit': [{ name: 'Soda Stereo' }], 'first-release-date': '1990' }] });
    return j({ results: [] }); } }); return { on, seen }; };
test('servicios: la primera vuelta solo usa los rápidos y la segunda completa el año', async () => {
  const { on, seen } = make(); const a = await on.quick(song); assert.deepEqual([...new Set(seen)], ['api.deezer.com']); assert.equal(seen.length, 2); assert.equal(a.years.Deezer, 2007); assert.equal(a.pend, true);
  const b = await on.deep(song, a); assert.deepEqual(b.years, { Deezer: 2007, MusicBrainz: 1990 }); assert.equal(b.pend, false); assert.equal(b.pop, 70); assert.deepEqual(a.years, { Deezer: 2007 }); assert.ok(!seen.includes('itunes.apple.com'));
});
test('servicios: sin resultado, y sin red en la segunda vuelta', async () => {
  const x = make({ none: true }); const a = await x.on.quick(song); assert.equal(a.ok, false); assert.equal(a.pend, true); const b = await x.on.deep(song, a); assert.equal(b.ok, false); assert.ok(!b.pend); assert.ok(x.seen.includes('itunes.apple.com'));
  const y = make({ down: ['musicbrainz.org'] }); const c = await y.on.lookup(song); assert.equal(c.ok, true); assert.equal(c.partial, true); assert.equal(c.years.Deezer, 2007);
  await assert.rejects(make({ down: ['api.deezer.com'] }).on.quick(song));
});
test('salud: una movida que suena apagada se marca para revisar, una balada no', () => {
  const t = { ext: '.mp3', size: 8e6, bitrate: 320, dur: 200, name: 'a - b.mp3', tag: {}, an: { energy: 1, loudness: -14, realDur: 200, q: { cutoff: 20000 } } };
  assert.equal(health(t, 'Cuarteto').issues[0].code, 'weak'); assert.equal(health(t, 'Baladas y Románticas').level, 'ok'); assert.equal(health({ ...t, an: { ...t.an, energy: 4 } }, 'Cuarteto').level, 'ok'); assert.equal(health({ ...t, an: { ...t.an, loudness: -40 } }, 'Jazz').issues[0].text, 'Se escucha muy baja');
});
