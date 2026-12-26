'use strict';
// Nombres: limpiar, comparar y adivinar artista/título/versión a partir de etiquetas o del nombre de archivo.

const strip = (s) => String(s || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '');
const norm = (s) => strip(s).toLowerCase().replace(/&/g, ' y ').replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

// Agregados que no cambian la canción: se sacan para comparar y buscar.
const JUNK = /[([]\s*(?:[^()[\]]*\b(?:official|oficial|video\s*clip|videoclip|lyrics?|letra|audio|visuali[sz]er|remaster(?:ed|izad[oa])?|hd|hq|4k|\d{3}\s*kbps|free\s*download|explicit|clean|dirty|prod\.?|www\.[^()[\]]*|[a-z0-9-]+\.(?:com|net|org|ar)(?:\.\w+)?)\b[^()[\]]*)\s*[)\]]/giu;
const FEAT = /\s*[([]?\s*\b(?:feat|ft|featuring|con la participaci[oó]n de)\b\.?\s+([^()[\]]+)[)\]]?/iu;

const VERSIONS = [
  ['Mashup', /\b(?:mash\s*-?\s*up|bootleg|vs\.?)\b/i],
  ['Acapella', /\b(?:acap+el+a|a cappella)\b/i],
  ['Instrumental', /\b(?:instrumental|karaoke)\b/i],
  ['En vivo', /\b(?:en vivo|live|ao vivo|en directo|unplugged)\b/i],
  ['Extended', /\b(?:extended|club mix|12\s*(?:inch|")|intro(?:\s|-)?(?:outro|edit|mix|dj)|dj intro)\b/i],
  ['Remix', /\b(?:re-?mix|rmx|re-?edit|edit|re-?work|flip|vip(?:\s*mix)?|dub(?:\s*mix)?|versi[oó]n\s+\w+|\w+\s+mix)\b/i],
];
const NOT_REMIX = /\b(?:radio edit|original mix|single version|album version|main mix|radio mix|original)\b/i;

function detectVersion(title) {
  // Solo se mira lo que está entre paréntesis/corchetes o después de un guion final.
  const bits = [];
  const t = String(title || '');
  for (const m of t.matchAll(/[([]([^()[\]]+)[)\]]/g)) bits.push(m[1]);
  const dash = t.match(/\s[-–]\s([^-–()[\]]+)$/);
  if (dash) bits.push(dash[1]);
  if (/\bremix\b\s*$/i.test(t) && !bits.length) bits.push('remix');
  for (const [name, re] of VERSIONS) {
    for (const b of bits) {
      if (name === 'Remix' && NOT_REMIX.test(b) && !/\bremix\b/i.test(b)) continue;
      if (re.test(b)) return { name, detail: b.trim(), key: norm(b) };
    }
  }
  return { name: 'Original', detail: '', key: '' };
}

function cleanTitle(title) {
  return String(title || '').replace(/\u0000/g, '').replace(JUNK, ' ').replace(/\s*[|•]\s*(?:video|audio|letra|lyrics).*$/i, '')
    .replace(/[([]\s*[)\]]/g, ' ').replace(/\s{2,}/g, ' ').trim();
}

// Título sin versión ni invitados: "Titi Me Preguntó (Extended Mix) ft. X" -> "titi me pregunto"
function coreTitle(title) {
  const v = detectVersion(cleanTitle(title));
  let t = cleanTitle(title).replace(FEAT, ' ');
  t = t.replace(/[([][^()[\]]*[)\]]/g, (m) => {
    const inner = m.slice(1, -1);
    return (v.detail && norm(inner) === v.key) || NOT_REMIX.test(inner) || VERSIONS.some(([, re]) => re.test(inner)) ? ' ' : m;
  });
  if (v.detail) {
    const i = t.toLowerCase().lastIndexOf(v.detail.toLowerCase());
    if (i > 0 && /[-–]\s*$/.test(t.slice(0, i))) t = t.slice(0, i).replace(/\s*[-–]\s*$/, '');
  }
  t = t.replace(/\s[-–]\s(?:remaster(?:ed|izad[oa])?.*|\d{4}\s+remaster.*|radio edit|original mix|single version|album version)$/i, '');
  return t.replace(/\s{2,}/g, ' ').trim();
}

// Grupos cuyo nombre lleva «y», «&», coma o barra: no se parten.
const GROUPS = new Set(['Earth, Wind & Fire', 'Simon & Garfunkel', 'AC/DC', 'Tyler, The Creator', 'Mau y Ricky', 'La T y La M', 'Wisin & Yandel', 'Zion & Lennox', 'Alexis & Fido', 'Jowell & Randy', 'Chino y Nacho', 'Rodrigo y Gabriela', 'Jesse & Joy',
  'Above & Beyond', 'Dimitri Vegas & Like Mike', 'Kool & The Gang', 'Hall & Oates', 'Mumford & Sons', 'Chase & Status', 'Crosby, Stills & Nash', 'Emerson, Lake & Palmer', 'Blood, Sweat & Tears', 'Andy y Lucas', 'Cali y El Dandee', 'Chano y Tan Biónica',
  'Pachuco y La Tribu', 'Blank & Jones', 'Angus & Julia Stone', 'Nico & Vinz', 'Dan + Shay', 'Sergio & Eduardo', 'Pedro y Pablo', 'Vivencia y Sentimiento', 'Lucas y Alex', 'Sofi y Agus', 'Magic & Bird', 'Block & Crown', 'Matt & Kim', 'Aly & Fila', 'Gabriel & Dresden', 'Cosmic Gate',
  'Baby Rasta & Gringo', 'Hector & Tito', 'Lito & Polaco', 'RKM & Ken-Y', 'Angel & Khriz', 'Nigga & Flex', 'Nova & Jory', 'Magnate & Valentino', 'Yaga & Mackie', 'Tito y La Liga', 'Brooks & Dunn', 'Peter, Paul and Mary', 'Salt-N-Pepa', 'Us3', 'Siouxsie & The Banshees'].map((g) => norm(g).replace(/\band\b/g, 'y')));
const gkey = (s) => norm(s).replace(/\b(?:and|e)\b/g, 'y');
const WITH_BAND = /\s(?:&|y|and|e)\s+(?:the|los|las|la|el|su|sus|his|her)\s/i;
function splitArtists(artist) {
  const parts = String(artist || '').split(/\s*(?:;|\\|\0|\s\/\s|\s[x×]\s|\s[([]?feat\.?\s|\s[([]?ft\.?\s|\s[([]?featuring\s|\svs\.?\s|\scon\s)\s*/i);
  return parts.flatMap((p) => (GROUPS.has(gkey(p)) || (WITH_BAND.test(p) && !/,/.test(p)) ? [p] : p.split(/\s*(?:,|\s&\s|\sy\s)\s*/i))).map((s) => s.replace(/[)\]]$/, '').trim()).filter(Boolean);
}

function parseFilename(base) {
  let s = String(base || '').replace(/\.[a-z0-9]{2,5}$/i, '').replace(/_/g, ' ').replace(/\s{2,}/g, ' ').trim();
  s = s.replace(/^(?:y2mate(?:\.com)?|www\.\S+|\[[^\]]*\.(?:com|net|org)[^\]]*\])\s*[-–]?\s*/i, '');
  s = s.replace(/^\(?\d{1,3}(?:\)|\.)\s+/, '').replace(/^0\d\s+(?=\S)(?![-–])/, '');
  s = s.replace(/\s*\(\d\)$/, '').replace(/\s*-\s*copia(?:\s*\(\d+\))?$/i, '').replace(/\s*-\s*copy$/i, '');
  const parts = s.split(/\s+[-–—]\s+/);
  // Números de pista, BPM y tonos que muchos DJs ponen adelante: «128 - 8A - Artista - Tema»
  const lead = (x) => /^(?:\d{1,3}(?:[.,]\d+)?(?:\s*bpm)?|(?:1[0-2]|0?[1-9])[ab])$/i.test(x);
  while (parts.length > 2 && lead(parts[0])) parts.shift();
  if (parts.length === 2 && /^\d{1,2}$/.test(parts[0])) parts.shift();
  if (parts.length === 1) return { artist: '', title: parts[0].trim() };
  if (parts.length >= 2) return { artist: parts[0].trim(), title: parts.slice(1).join(' - ').trim() };
  return { artist: '', title: s };
}

const JUNK_VALUE = /^(?:unknown|desconocido|unknown artist|artista desconocido|various(?: artists)?|varios(?: artistas)?|va|track\s*\d*|pista\s*\d*|audiotrack.*|n\/?a|-|www\..*|.*\.(?:com|net|org|blogspot)(?:\.\w+)?)$/i;
const usable = (s) => { const t = String(s || '').replace(/\u0000/g, '').trim(); return t && !JUNK_VALUE.test(t) ? t : ''; };

// Artista y título "de verdad": manual > etiquetas > nombre de archivo.
function identify(track) {
  const f = parseFilename(track.name);
  const man = track.man || {};
  const tag = track.tag || {};
  let artist = man.artist || usable(tag.artist);
  let title = man.title || cleanTitle(usable(tag.title));
  if (!title) { title = cleanTitle(f.title); if (!artist) artist = usable(f.artist); }
  if (!artist) {
    const p = title.split(/\s+[-–—]\s+/);
    if (p.length >= 2 && !detectVersion(title).detail.length) { artist = p[0]; title = p.slice(1).join(' - '); } else artist = f.artist;
  } else if (!man.title) {
    // "Artista - Título" metido adentro del campo título
    const pre = title.split(/\s+[-–—]\s+/);
    if (pre.length >= 2 && norm(pre[0]) === norm(artist)) title = pre.slice(1).join(' - ');
  }
  artist = usable(artist);
  const version = detectVersion(title);
  const core = coreTitle(title);
  const main = splitArtists(artist)[0] || '';
  // Una edición apta para todo público no es una repetida de la original.
  const cleanCut = /[([][^()[\]]*\b(?:clean|limpia|censurad[oa])\b/i.test([man.title, tag.title, track.name].join(' '));
  version.key = [version.key, cleanCut ? 'clean' : ''].filter(Boolean).join(' ');
  return { artist, title, main, core, version: version.name, versionDetail: version.detail, versionKey: version.key,
    key: norm(main) && norm(core) ? `${norm(main)}|${norm(core)}|${version.key}` : '' };
}

const RESERVED = /^(?:con|prn|aux|nul|com\d|lpt\d)(?:\.|$)/i;
// Nombre válido en Windows (carpeta o archivo, sin extensión).
function safeName(s, max = 100) {
  let t = String(s || '').normalize('NFC').replace(/[<>:"/\\|?*\u0000-\u001f\u007f]/g, ' ').replace(/[\u200b-\u200f\u202a-\u202e\u2066-\u2069]/g, '')
    .replace(/%%+/g, '%').replace(/\s{2,}/g, ' ').trim();
  if ([...t].length > max) t = [...t].slice(0, max).join('');
  t = t.replace(/[. ]+$/, '').replace(/^[. ]+/, '').trim();
  if (!t) t = 'Sin nombre';
  if (RESERVED.test(t)) t = '_' + t;
  return t;
}

// Parecido simple entre textos (0..1) por palabras compartidas.
function similar(a, b) {
  const A = new Set(norm(a).split(' ').filter(Boolean)); const B = new Set(norm(b).split(' ').filter(Boolean));
  if (!A.size || !B.size) return 0;
  let n = 0; for (const w of A) if (B.has(w)) n++;
  const word = (2 * n) / (A.size + B.size);
  return norm(a).replace(/ /g, '') === norm(b).replace(/ /g, '') ? 1 : word;
}

// ¿Es el mismo artista? Ignora artículos y palabras de relleno, pero no confunde «Ángeles Azules» con «Ángeles Negros».
const FILL = new Set(['los', 'las', 'la', 'el', 'lo', 'the', 'grupo', 'banda', 'orquesta', 'dj', 'y', 'de', 'del', 'and']);
function sameArtist(a, b) {
  const na = norm(a); const nb = norm(b); if (!na || !nb) return 0;
  if (na.replace(/ /g, '') === nb.replace(/ /g, '')) return 1;
  const wa = na.split(' ').filter((w) => !FILL.has(w)); const wb = nb.split(' ').filter((w) => !FILL.has(w));
  if (!wa.length || !wb.length) return 0;
  const A = new Set(wa); const B = new Set(wb); let n = 0; for (const w of A) if (B.has(w)) n++;
  const min = Math.min(A.size, B.size);
  if (n === A.size && n === B.size) return 0.95;
  return n === min && min >= 2 ? 0.88 : (2 * n) / (A.size + B.size) >= 0.85 ? 0.86 : 0;
}

module.exports = { sameArtist, strip, norm, cleanTitle, coreTitle, detectVersion, splitArtists, parseFilename, identify, safeName, similar, usable };
