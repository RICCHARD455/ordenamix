'use strict';

const test = require('node:test');
const assert = require('node:assert/strict');
const { GENRES, ARTIST_HINTS, ID3V1, normalizeGenre, pickGenre, artistHint, _internals } = require('../src/core/genres.js');

const show = (r) => (r ? `${r.genre} > ${r.sub}` : null);
const norm = (raw) => show(normalizeGenre(raw));
const pick = (...cands) => show(pickGenre(cands.map(([source, weight, raw]) => ({ source, weight, raw }))));
const table = (fn, rows) => {
  for (const [input, expected] of rows) assert.equal(fn(input), expected, `entrada: ${JSON.stringify(input)}`);
};
const genreNames = new Set(GENRES.map((g) => g.name));
const isKnown = (genre, sub) => genreNames.has(genre) && (sub === null || GENRES.find((g) => g.name === genre).subs.includes(sub));

test('catálogo: forma, nombres únicos y aptos para carpetas de Windows', () => {
  assert.equal(genreNames.size, GENRES.length);
  for (const { name, subs } of GENRES) {
    assert.equal(new Set(subs).size, subs.length, name);
    for (const n of [name, ...subs]) {
      assert.doesNotMatch(n, /[<>:"/\\|?*\u0000-\u001f]|^\s|[\s.]$/, n);
    }
  }
  for (const g of ['Cuarteto', 'Cumbia', 'Reggaetón', 'Trap y Urbano', 'Dembow', 'Electrónica', 'Hip-Hop', 'Rock', 'Metal', 'Pop',
    'Disco y Funk', 'R&B y Soul', 'Salsa', 'Bachata', 'Merengue', 'Folklore', 'Tango', 'Latino', 'Baladas y Románticas',
    'Música brasileña', 'Regional mexicano', 'Reggae', 'Jazz', 'Blues', 'Clásica', 'Banda sonora', 'Infantil', 'Navidad',
    'Cristiana', 'Africana', 'Asiática', 'Vals']) assert.ok(genreNames.has(g), g);
});

test('catálogo: ningún alias apunta a dos géneros ni queda tapado por la lista de exclusión', () => {
  assert.deepEqual(_internals.CONFLICTS, []);
  for (const [alias, v] of _internals.INDEX) {
    assert.ok(!_internals.NOT_GENRES.has(alias), alias);
    const r = normalizeGenre(alias);
    assert.ok(r, alias);
    assert.equal(show(r), show(v), alias);
    assert.ok(r.specificity >= 0 && r.specificity <= 3);
  }
});

test('catálogo: cada nombre de género y subgénero vuelve a sí mismo', () => {
  for (const { name, subs } of GENRES) {
    assert.equal(normalizeGenre(name).genre, name);
    for (const s of subs) {
      assert.equal(norm(s), `${name} > ${s}`);
      assert.equal(norm(s.toUpperCase()), `${name} > ${s}`);
    }
  }
});

test('normalizeGenre: separadores y valores compuestos', () => {
  table(norm, [
    ['House / Tech House', 'Electrónica > Tech House'],
    ['Latin; Reggaeton', 'Reggaetón > null'],
    ['Reggaeton\u0000Pop', 'Reggaetón > null'],
    ['Pop, Cumbia Villera', 'Cumbia > Cumbia villera'],
    ['Dance & EDM', 'Electrónica > null'],
    ['Dance/Electronic', 'Electrónica > null'],
    ['Rap/Hip Hop', 'Hip-Hop > null'],
    ['Hip-Hop/Rap', 'Hip-Hop > null'],
    ['R&B/Soul', 'R&B y Soul > null'],
    ['Films/Games', 'Banda sonora > null'],
    ['Melodic House & Techno', 'Electrónica > Melodic House y Techno'],
    ['Techno (Peak Time / Driving)', 'Electrónica > Hard Techno'],
    ['Reggaeton - Old School', 'Reggaetón > Reggaetón old school'],
    ['Cumbia; old school', 'Cumbia > null'],
    ['Pop/Rock', 'Rock > Pop rock'],
  ]);
  assert.equal(norm(['Latin', 'Cuarteto']), 'Cuarteto > null');
});

test('normalizeGenre: alias en español e inglés, tipeos y formas pegadas', () => {
  table(norm, [
    ['Urbano latino', 'Trap y Urbano > null'],
    ['Música latina', 'Latino > null'],
    ['Electrónica', 'Electrónica > null'],
    ['electronica', 'Electrónica > null'],
    ['ELECTRONICA', 'Electrónica > null'],
    ['reggeton', 'Reggaetón > null'],
    ['regueton', 'Reggaetón > null'],
    ['Regguetón', 'Reggaetón > null'],
    ['ReggaetÃ³n', 'Reggaetón > null'],
    ['cumbias', 'Cumbia > null'],
    ['Cumbias Villeras Enganchadas', 'Cumbia > Cumbia villera'],
    ['cuartetto', 'Cuarteto > null'],
    ['Cuarteto Cordobés 2024', 'Cuarteto > null'],
    ['Lo mejor del cuarteto', 'Cuarteto > null'],
    ['Rock Nacional 80s', 'Rock > Rock nacional'],
    ['Argentine Rock', 'Rock > Rock nacional'],
    ['techhouse', 'Electrónica > Tech House'],
    ['Tech_House', 'Electrónica > Tech House'],
    ['Drum n Bass', 'Electrónica > Drum & Bass'],
    ['Drum and Bass', 'Electrónica > Drum & Bass'],
    ['DnB', 'Electrónica > Drum & Bass'],
    ["R'n'B", 'R&B y Soul > null'],
    ['kpop', 'Pop > K-Pop'],
    ['420', 'Cumbia > Cumbia 420'],
    ['R.K.T.', 'Reggaetón > RKT'],
    ['Baile Funk', 'Música brasileña > Funk carioca'],
    ['Vals de 15', 'Vals > null'],
    ['Traditional Mexicano', 'Regional mexicano > null'],
    ['Época festiva', 'Navidad > null'],
    ["Children's Music", 'Infantil > null'],
    ['Cumbia www.sitiodemusica.com', 'Cumbia > null'],
  ]);
});

test('normalizeGenre: formas numéricas de ID3v1', () => {
  assert.equal(ID3V1.length, 192);
  table(norm, [
    ['17', 'Rock > null'],
    ['(17)', 'Rock > null'],
    ['(17)Rock Nacional', 'Rock > Rock nacional'],
    ['(3)Tech House', 'Electrónica > Tech House'],
    ['(4)Eurodisco', 'Disco y Funk > Italo disco'],
    ['(86)', 'Latino > null'],
    ['113', 'Tango > null'],
    ['(147)', 'Pop > Synth-pop'],
    ['189', 'Electrónica > Dubstep y Bass'],
    ['(12)', null],
    ['12', null],
    ['(255)', null],
    ['(RX)', null],
  ]);
  for (let i = 0; i < ID3V1.length; i++) {
    const r = normalizeGenre(`(${i})`);
    if (r) assert.ok(!r.unknown && isKnown(r.genre, r.sub), `${i} ${ID3V1[i]}`);
  }
});

test('normalizeGenre: basura y etiquetas que no son géneros', () => {
  for (const raw of ['', '   ', null, undefined, '-', '???', 'Other', 'Otros', 'Unknown', 'Unknown Genre', 'Desconocido', 'Various',
    'Varios Artistas', 'Música', 'Music', 'Musica Mix DJ', 'Descargas', 'Descargar MP3 Gratis', 'www.sitiodemusica.com', 'http://x.com/house',
    'musicagratis.net', 'seen live', 'female vocalists', '80s', "90's", '1998', '2024', 'argentina', 'Spanish', 'France', 'Vocal',
    'Instrumental', 'Clásicos', 'Oldies', 'Remix', 'favorites', 'Swedish House Mafia', 'Los Palmeras', 'CON', '320 kbps',
    'this is by far the best rock song I ever heard']) {
    assert.equal(normalizeGenre(raw), null, `entrada: ${JSON.stringify(raw)}`);
  }
});

test('normalizeGenre: desconocidos verosímiles y entradas raras', () => {
  assert.deepEqual(normalizeGenre('  zydeco  '), { genre: 'Zydeco', sub: null, specificity: 1, unknown: true });
  assert.deepEqual(normalizeGenre('MÚSICA ZYDECO'), { genre: 'Música Zydeco', sub: null, specificity: 1, unknown: true });
  assert.doesNotMatch(normalizeGenre('Zydeco: "raro"?').genre, /[<>:"/\\|?*]/);
  assert.equal(norm('Zydeco; Salsa'), 'Salsa > null');
  assert.equal(normalizeGenre('constructor').unknown, true);
  assert.equal(normalizeGenre(17).genre, 'Rock');
  assert.doesNotThrow(() => normalizeGenre('('.repeat(5000) + 'rock '.repeat(5000)));
  assert.deepEqual(normalizeGenre('Cuarteto'), { genre: 'Cuarteto', sub: null, specificity: 2 });
});

test('pickGenre: lo genérico no le gana a lo concreto', () => {
  assert.equal(pick(['deezer', 1, ['Latin Music']], ['itunes', 1, 'Música latina'], ['lastfm', 0.5, ['cuarteto', 'argentina']]), 'Cuarteto > null');
  assert.equal(pick(['deezer', 1, ['Dance', 'Pop']], ['itunes', 1, 'Dance'], ['lastfm', 0.4, ['tech house', 'seen live']]), 'Electrónica > Tech House');
  assert.equal(pick(['itunes', 1, 'Urbano latino'], ['deezer', 1, ['Latin Music']], ['file', 0.4, 'RKT']), 'Reggaetón > RKT');
  assert.equal(pick(['deezer', 1, ['Rap/Hip Hop']], ['itunes', 1, 'Pop Latino'], ['file', 0.8, 'RKT']), 'Reggaetón > RKT');
  assert.equal(pick(['file', 1, 'House'], ['lastfm', 0.5, ['tech house', 'house']]), 'Electrónica > Tech House');
  assert.equal(pick(['deezer', 1, ['All', 'Pop', 'Reggaeton']]), 'Reggaetón > null');
  assert.equal(pick(['itunes', 1, 'Alternativa'], ['deezer', 0.7, ['Rock']], ['mb', 0.6, ['rock nacional', 'argentina', '80s']]), 'Rock > Rock nacional');
});

test('pickGenre: el cuarteto resiste que las plataformas lo llamen cumbia', () => {
  assert.equal(pick(['deezer', 1, ['Cumbia', 'Latin Music']], ['lastfm', 0.7, ['cuarteto', 'cumbia']]), 'Cuarteto > null');
  assert.equal(pick(['deezer', 1, ['Cumbia']], ['itunes', 1, 'Latin']), 'Cumbia > null');
  assert.equal(pick(['deezer', 1, ['Cumbia']], ['lastfm', 0.7, ['cumbia', 'cuarteto']]), 'Cumbia > null');
});

test('pickGenre: una mención marginal no desplaza al consenso', () => {
  assert.equal(pick(['deezer', 1, ['Pop']], ['itunes', 1, 'Pop'], ['lastfm', 0.5, ['pop', 'dance', '80s', 'female vocalists', 'american', 'madonna', 'love', 'party', 'disco']]), 'Pop > null');
  assert.equal(pick(['file', 1, 'Salsa'], ['itunes', 1, 'Salsa y tropical'], ['lastfm', 0.1, 'bachata']), 'Salsa > null');
});

test('pickGenre: etiquetas que no son géneros, pesos inválidos y entradas vacías', () => {
  assert.equal(pickGenre([]), null);
  assert.equal(pickGenre(undefined), null);
  assert.equal(pick(['lastfm', 1, ['argentina', 'seen live', '80s', 'La Mona Jimenez', 'mi artista']]), null);
  assert.equal(pick(['file', 0, 'Rock'], ['x', NaN, 'Jazz'], ['y', -1, 'Blues']), null);
  assert.equal(pickGenre([null, { raw: null, weight: 1, source: 'x' }]), null);
  assert.equal(pick(['deezer', 1, ['Latin Music']]), 'Latino > null');
});

test('pickGenre: informa la fuente y solo usa desconocidos como último recurso', () => {
  assert.deepEqual(pickGenre([{ raw: 'Latin', weight: 1, source: 'itunes' }, { raw: ['cuarteto'], weight: 0.6, source: 'lastfm' }]),
    { genre: 'Cuarteto', sub: null, source: 'lastfm' });
  assert.deepEqual(pickGenre([{ raw: 'Zydeco', weight: 1, source: 'file' }]), { genre: 'Zydeco', sub: null, source: 'file', unknown: true });
  assert.equal(pick(['file', 1, 'Zydeco'], ['deezer', 0.3, ['Jazz']]), 'Jazz > null');
  assert.equal(pick(['musicbrainz', 1, ['zydeco']]), null);
});

test('artistHint: variantes de escritura y colaboraciones', () => {
  table((a) => (artistHint(a) || {}).genre, [
    ["La K'onga", 'Cuarteto'], ['La K´onga', 'Cuarteto'], ['LA KONGA', 'Cuarteto'], ["Q' Lokura", 'Cuarteto'], ["Q'Lokura", 'Cuarteto'], ['Q’ Lokura', 'Cuarteto'],
    ['Carlos "La Mona" Jiménez', 'Cuarteto'], ['Damián Córdoba', 'Cuarteto'], ['Ulises Bueno feat. Alguien', 'Cuarteto'],
    ['Euge Quevedo y La Banda de Carlitos', 'Cuarteto'], ["La K'onga, Luck Ra", 'Cuarteto'], ['Rodrigo', 'Cuarteto'],
    ['L-Gante', 'Reggaetón'], ['Los Palmeras', 'Cumbia'], ['Damas Gratis', 'Cumbia'], ['Soda Stereo', 'Rock'],
    ['Ciro y los Persas', 'Rock'], ['El Cuarteto de Nos', 'Rock'], ['Piñón Fijo', 'Infantil'], ['Dread Mar I', 'Reggae'],
    ['Rodrigo Amarante', undefined], ['Olivia Rodrigo', undefined], ['Coldplay', undefined], ['constructor', undefined], ['', undefined], [null, undefined],
  ]);
  assert.deepEqual(artistHint('Los Palmeras'), { genre: 'Cumbia', sub: 'Cumbia santafesina' });
  assert.deepEqual(ARTIST_HINTS['los palmeras'], ['Cumbia', 'Cumbia santafesina']);
});

test('artistHint: todas las pistas apuntan a carpetas existentes y con clave normalizada', () => {
  for (const [name, [genre, sub]] of Object.entries(ARTIST_HINTS)) {
    assert.ok(isKnown(genre, sub), `${name}: ${genre}/${sub}`);
    assert.match(name, /^[a-z0-9]+( [a-z0-9]+)*$/);
    assert.deepEqual(artistHint(name), { genre, sub });
  }
});
