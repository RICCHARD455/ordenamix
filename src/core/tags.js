'use strict';
// Lectura y escritura de etiquetas (MP3, M4A, FLAC, WAV, AIFF, OGG, OPUS, WMA) sin tocar cues ni grillas de Serato.
const fs = require('fs');
const path = require('path');
const crypto = require('crypto');
const TL = require('node-taglib-sharp');

const EXTS = new Set(['.mp3', '.m4a', '.aac', '.mp4', '.flac', '.wav', '.aif', '.aiff', '.ogg', '.opus', '.wma']);
const LOSSLESS = new Set(['.flac', '.wav', '.aif', '.aiff']);
TL.Id3v2Settings.defaultVersion = 3;

const clean = (s) => String(s ?? '').replace(/\u0000/g, '').trim();

function seratoCues(file) {
  // Cuenta cues y loops guardados por Serato (solo lectura) para preferir la copia ya trabajada.
  try {
    let raw = null;
    const id3 = file.getTag(TL.TagTypes.Id3v2, false);
    if (id3) {
      for (const f of id3.frames) {
        if (f.frameClassType === TL.Id3v2FrameClassType.AttachmentFrame && /Serato Markers2/.test(f.description || '')) raw = Buffer.from(f.data.toByteArray());
      }
      if (raw) raw = Buffer.from(raw.subarray(2).toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
    } else {
      const x = file.getTag(TL.TagTypes.Xiph, false); const ap = file.getTag(TL.TagTypes.Apple, false);
      const v = x ? x.getFieldFirstValue('SERATO_MARKERS_V2') : ap ? (ap.getItunesStrings('com.serato.dj', 'markersv2') || [])[0] : '';
      if (v) {
        const outer = Buffer.from(v.replace(/\s/g, ''), 'base64');
        const i = outer.indexOf('Serato Markers2\0');
        if (i >= 0) raw = Buffer.from(outer.subarray(i + 18).toString('latin1').replace(/[^A-Za-z0-9+/=]/g, ''), 'base64');
      }
    }
    if (!raw) return 0;
    const s = raw.toString('latin1');
    return (s.match(/CUE\0/g) || []).length + (s.match(/LOOP\0/g) || []).length;
  } catch { return 0; }
}

// Veces que se pasó en Serato, si el programa lo dejó guardado en el archivo.
function playCount(file) {
  try {
    let v = ''; const id3 = file.getTag(TL.TagTypes.Id3v2, false); const x = file.getTag(TL.TagTypes.Xiph, false); const ap = file.getTag(TL.TagTypes.Apple, false);
    if (id3) for (const f of id3.frames) { if (f.frameClassType === TL.Id3v2FrameClassType.UserTextInformationFrame && /^SERATO_PLAYCOUNT$/i.test(f.description || '')) v = (f.text || [])[0]; }
    if (!v && x) v = x.getFieldFirstValue('SERATO_PLAYCOUNT'); if (!v && ap) v = (ap.getItunesStrings('com.serato.dj', 'playcount') || [])[0];
    const n = parseInt(v, 10); return n > 0 && n < 1e6 ? n : 0;
  } catch { return 0; }
}

function readTags(p) {
  const ext = path.extname(p).toLowerCase();
  const out = { tag: {}, dur: 0, bitrate: 0, lossless: LOSSLESS.has(ext), cues: 0 };
  let f;
  try {
    f = TL.File.createFromPath(p, undefined, TL.ReadStyle.Average);
    const t = f.tag;
    out.tag = {
      artist: clean((t.performers || []).join(', ') || (t.albumArtists || []).join(', ')), title: clean(t.title), album: clean(t.album),
      genre: clean((t.genres || []).join('; ')), year: t.year || 0, bpm: t.beatsPerMinute || 0,
      comment: clean(t.comment), grouping: clean(t.grouping), key: clean(t.initialKey),
    };
    if (f.properties) {
      out.dur = Math.round((f.properties.durationMilliseconds || 0) / 100) / 10;
      out.bitrate = Math.round(f.properties.audioBitrate || 0);
    }
    out.cues = seratoCues(f); out.plays = playCount(f);
  } catch (e) { out.error = 'No se pudieron leer las etiquetas: ' + String(e.message || e).slice(0, 120); } finally { try { f && f.dispose(); } catch { /* nada */ } }
  return out;
}

const OWN = /^Energía \d(?: \([^)]*\))?(?: - (?:Lenta|Media|Rápida))?(?:\s*\|\s*)?/;
const energyText = (r) => `Energía ${r.energy} (${r.energyName})${r.speed.id ? ' - ' + r.speed.name : ''}`;

// Qué se va a escribir, según lo que el usuario eligió.
function buildTagPatch(cur, r, w) {
  const p = {};
  const cur_ = cur || {};
  if (w.energy && r.energy) {
    const txt = energyText(r);
    const rest = clean(cur_.comment).replace(OWN, '');
    const comment = rest ? `${txt} | ${rest}` : txt;
    if (comment !== cur_.comment) p.comment = comment;
    if ((!cur_.grouping || OWN.test(cur_.grouping)) && cur_.grouping !== txt) p.grouping = txt;
  }
  if (w.genre && r.genre) { const g = r.sub || r.genre; if (g !== cur_.genre) p.genre = g; }
  if (w.year && r.year && r.year !== cur_.year) p.year = r.year;
  if (w.bpm && r.bpm && !cur_.bpm) p.bpm = Math.round(r.bpm);
  if (w.names) {
    if (r.artist && !cur_.artist) p.artist = r.artist;
    if (r.title && !cur_.title) p.title = r.title;
  }
  return p;
}

const NO_WRITE = new Set(['.wma']); // la biblioteca de etiquetas daña los WMA al escribirlos

/* Huella de la parte de audio del archivo. Tiene que ser idéntica antes y después de escribir etiquetas. */
function audioDigest(p) {
  const fd = fs.openSync(p, 'r');
  try {
    const size = fs.fstatSync(fd).size;
    const at = (o, n) => { const b = Buffer.alloc(Math.max(0, Math.min(n, size - o))); fs.readSync(fd, b, 0, b.length, o); return b; };
    const hash = (from, to) => { const h = crypto.createHash('sha1'); for (let o = from; o < to; o += 1 << 20) h.update(at(o, Math.min(1 << 20, to - o))); return h.digest('hex'); };
    let start = 0; let b = at(0, 12);
    while (b.length >= 10 && b.toString('latin1', 0, 3) === 'ID3') { start += 10 + ((b[6] << 21) | (b[7] << 14) | (b[8] << 7) | b[9]) + (b[5] & 0x10 ? 10 : 0); b = at(start, 12); }
    const id = b.toString('latin1', 0, 4);
    if (id === 'fLaC') {
      let o = start + 4; for (;;) { const m = at(o, 4); if (m.length < 4) throw new Error('FLAC incompleto'); o += 4 + m.readUIntBE(1, 3); if (m[0] & 0x80) break; }
      return 'flac:' + hash(o, tail(size, at));
    }
    if (id === 'RIFF' || id === 'FORM') {
      const le = id === 'RIFF'; const parts = [];
      for (let o = start + 12; o + 8 <= size;) { const c = at(o, 8); const k = c.toString('latin1', 0, 4); const n = le ? c.readUInt32LE(4) : c.readUInt32BE(4); if (['data', 'SSND', 'fmt ', 'COMM'].includes(k)) parts.push(k + hash(o + 8, Math.min(size, o + 8 + n))); o += 8 + n + (n & 1); }
      return parts.join();
    }
    if (b.toString('latin1', 4, 8) === 'ftyp') {
      const parts = []; const mdat = []; let moov = null;
      for (let o = 0; o + 8 <= size;) {
        const c = at(o, 16); const k = c.toString('latin1', 4, 8); let n = c.readUInt32BE(0); let hd = 8; if (n === 1) { n = Number(c.readBigUInt64BE(8)); hd = 16; } else if (n === 0) n = size - o; if (n < hd) throw new Error('MP4 dañado');
        if (k === 'moof') throw new Error('este tipo de M4A (fragmentado) no admite escritura segura');
        if (k === 'mdat') { mdat.push(o + hd); parts.push(hash(o + hd, Math.min(size, o + n))); } if (k === 'moov') moov = at(o, n); o += n;
      }
      if (!moov || !mdat.length) throw new Error('M4A incompleto');
      // Las posiciones de los bloques de audio, medidas desde el comienzo de los datos, no pueden cambiar.
      for (const [k, w] of [['stco', 4], ['co64', 8]]) for (let i = moov.indexOf(k); i > 0; i = moov.indexOf(k, i + 4)) { const n = moov.readUInt32BE(i + 8); if (!n || i + 12 + n * w > moov.length) continue; const g = (j) => (w === 4 ? moov.readUInt32BE(i + 12 + j * 4) : Number(moov.readBigUInt64BE(i + 12 + j * 8))); parts.push(`${k}${n}:${g(0) - mdat[0]}:${g(n - 1) - mdat[0]}`); }
      return parts.join();
    }
    if (id === 'OggS') return ''; // Ogg vuelve a paginar todo; se controla por tamaño y reapertura
    // MP3 y AAC: desde el primer dato que no sea relleno hasta las etiquetas del final
    for (let c = at(start, 65536); c.length; c = at(start, 65536)) { let i = 0; while (i < c.length && !c[i]) i++; start += i; if (i < c.length) break; }
    return 'mpeg:' + hash(start, tail(size, at));
  } finally { fs.closeSync(fd); }
}
function tail(size, at) {
  let end = size; if (at(end - 128, 3).toString('latin1') === 'TAG') end -= 128;
  const ape = at(end - 32, 32); if (ape.toString('latin1', 0, 8) === 'APETAGEX') end -= ape.readUInt32LE(12) + (ape.readUInt32LE(20) & 0x80000000 ? 32 : 0);
  return end;
}

const GET = { artist: (t) => (t.performers || []).slice(), title: (t) => t.title || '', genre: (t) => (t.genres || []).slice(), year: (t) => t.year || 0, bpm: (t) => t.beatsPerMinute || 0, comment: (t) => t.comment || '', grouping: (t) => t.grouping || '' };
const SET = { artist: (t, v) => { t.performers = [].concat(v).filter(Boolean); }, title: (t, v) => { t.title = v || undefined; }, genre: (t, v) => { t.genres = [].concat(v).filter(Boolean); },
  year: (t, v, f) => { t.year = v || 0; if (!v) { const i = f.getTag(TL.TagTypes.Id3v2, false); if (i) for (const id of ['TDRC', 'TYER', 'TDAT', 'TIME']) if (TL.Id3v2FrameIdentifiers[id]) i.removeFrames(TL.Id3v2FrameIdentifiers[id]); } },
  bpm: (t, v) => { t.beatsPerMinute = v || 0; }, comment: (t, v) => { t.comment = v || undefined; }, grouping: (t, v) => { t.grouping = v || undefined; } };

// Valores actuales, para anotarlos en el historial ANTES de escribir.
function peekTags(p, keys) {
  const f = TL.File.createFromPath(p, undefined, TL.ReadStyle.None);
  try { const o = {}; for (const k of keys) if (Object.hasOwn(GET, k)) o[k] = GET[k](f.tag); return o; } finally { f.dispose(); }
}

// Trabaja sobre una copia temporal, comprueba que el audio sea idéntico y recién entonces reemplaza el original.
function writeTags(p, patch) {
  const keys = Object.keys(patch).filter((k) => Object.hasOwn(SET, k));
  if (!keys.length) return false;
  if (NO_WRITE.has(path.extname(p).toLowerCase())) throw new Error('los WMA no admiten escritura segura');
  const st = fs.statSync(p);
  const before = audioDigest(p);
  const tmp = path.join(path.dirname(p), `.~ordenamix-${process.pid}-${Date.now()}${path.extname(p)}`);
  let f;
  try {
    fs.copyFileSync(p, tmp, fs.constants.COPYFILE_EXCL);
    fs.chmodSync(tmp, 0o666);
    f = TL.File.createFromPath(tmp);
    for (const k of keys) SET[k](f.tag, patch[k], f);
    f.save(); f.dispose(); f = null;
    if (audioDigest(tmp) !== before) throw new Error('la escritura alteraba el audio, así que se descartó');
    if (fs.statSync(tmp).size < st.size * 0.5) throw new Error('el archivo quedó más chico de lo esperado');
    TL.File.createFromPath(tmp, undefined, TL.ReadStyle.None).dispose();
    const fd = fs.openSync(tmp, 'r+'); fs.fsyncSync(fd); fs.closeSync(fd);
    fs.renameSync(tmp, p);
    return true;
  } catch (e) {
    try { f && f.dispose(); } catch { /* nada */ }
    try { fs.unlinkSync(tmp); } catch { /* nada */ }
    throw e;
  }
}

// Tapa del disco: solo JPG, PNG o WebP de tamaño razonable, reconocidos por su contenido.
function readCover(p) {
  let f;
  try {
    f = TL.File.createFromPath(p, undefined, TL.ReadStyle.None);
    const pics = (f.tag.pictures || []).filter((x) => x.data && x.data.length > 200 && x.data.length < 6e6);
    if (!pics.length) return null;
    const b = Buffer.from((pics.find((x) => x.type === TL.PictureType.FrontCover) || pics[0]).data.toByteArray());
    const mime = b.readUInt32BE(0) === 0x89504e47 ? 'image/png' : b.readUInt16BE(0) === 0xffd8 ? 'image/jpeg' : b.toString('latin1', 0, 4) === 'RIFF' && b.toString('latin1', 8, 12) === 'WEBP' ? 'image/webp' : '';
    return mime ? { mime, data: new Uint8Array(b) } : null;
  } catch { return null; } finally { try { f && f.dispose(); } catch { /* nada */ } }
}

module.exports = { readCover, EXTS, LOSSLESS, NO_WRITE, readTags, writeTags, peekTags, audioDigest, buildTagPatch, energyText };
