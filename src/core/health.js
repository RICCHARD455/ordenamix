'use strict';
// Estado de cada canción: dañada, incompleta o de mala calidad. Función pura.
// Ante la duda no acusa: un falso aviso puede hacer que se borre un buen tema.
const LOSSY = new Set(['.mp3', '.m4a', '.mp4', '.aac', '.ogg', '.opus', '.wma']);
const PCM = new Set(['.wav', '.aif', '.aiff', '.flac']);
const CBR = new Set([8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112]); // por debajo de 128
const LOW = { '.mp3': 112, '.m4a': 72, '.mp4': 72, '.aac': 72, '.ogg': 72, '.wma': 72, '.opus': 48 };
// Solo estos errores hablan del archivo; el resto (WMA, sets, tiempo, memoria) no dice nada de él.
const BROKEN = /dañad|corrupt|decod|no se puede abrir/i;
// Material de DJ que es corto o termina de golpe a propósito
const TOOL = /\b(intros?|outros?|loops?|samples?|fx|sfx|efectos?|jingles?|drops?|separador(es)?|cortinas?|acapp?ell?as?|a capp?ella|transici[oó]n(es)?|transitions?|tools?|beats?|breaks?|scratch|stems?|edits?|skits?|interludio|interlude|pistas?|sirenas?|sirens?|voces|vocals?|locuci[oó]n|saludos?|spots?|tags?|shots?)\b/i;

const num = (x) => (Number.isFinite(x) && x > 0 ? x : 0);
const time = (s) => { const t = Math.round(s); return `${Math.floor(t / 60)}:${String(t % 60).padStart(2, '0')}`; };
const soundsLike = (hz) => (hz < 12500 ? 64 : hz < 15700 ? 96 : 128);

// Géneros que casi nunca suenan tranquilos: si uno da «Chill», conviene escucharlo.
const LIVELY = new Set(['Cuarteto', 'Cumbia', 'Reggaetón', 'Electrónica', 'Disco y Funk']);

function health(track, genre = '') {
  const t = track || {}; const an = t.an || {}; const q = an.q || null; const tag = t.tag || {};
  const ext = String(t.ext || '').toLowerCase(); const size = num(t.size); const kbps = num(t.bitrate); const real = num(an.realDur); const dur = num(t.dur);
  const issues = []; const add = (level, code, text) => issues.push({ code, level, text });
  const done = (known) => ({ level: issues.some((i) => i.level === 'bad') ? 'bad' : issues.length ? 'warn' : known ? 'ok' : 'unknown', issues });

  if (t.size === 0) { add('bad', 'empty', 'El archivo está vacío'); return done(); }
  if (an.error) {
    // ALAC y AIFF comprimido están sanos, pero el motor de audio no los abre
    const exotic = /^\.(m4a|mp4)$/.test(ext) ? t.lossless || kbps > 400 || !kbps : /^\.(aiff?|wma)$/.test(ext);
    // Si ni siquiera se leen los encabezados está roto; si se leen, puede ser un formato raro que otro programa sí abre.
    if (BROKEN.test(an.error) && !exotic) { if (dur) add('warn', 'unopened', 'No la pude abrir. Escuchala antes de borrarla'); else add('bad', 'broken', 'No se puede abrir: el archivo está dañado'); return done(); }
  }

  const label = `${t.name || ''} ${tag.title || ''} ${tag.genre || ''} ${tag.grouping || ''}`.replace(/_/g, ' ');
  const tool = TOOL.test(label);
  const song = !!(tag.artist && tag.title) || / [-–] /.test(t.name || '');

  // Duración de los encabezados contra la que realmente suena
  let cut = false;
  if (real && dur - real >= 8 && real < dur * 0.92) {
    // En un MP3 variable sin índice la duración es una cuenta sobre el tamaño y suele estar mal
    const guessed = (ext === '.mp3' || ext === '.aac') && size && kbps && Math.abs((size * 8) / 1000 / dur / kbps - 1) < 0.06;
    if (!guessed) { cut = true; add('bad', 'truncated', `Está cortada: dura ${time(real)} y debería durar ${time(dur)}`); } else if (kbps && (size * 8) / 1000 / real > 420) { cut = true; add('warn', 'truncated', `Puede estar cortada: suena ${time(real)} de ${time(dur)}`); }
  }
  const len = real || dur;
  if (!cut && len >= 29 && len <= 30.8 && song && !tool) add('bad', 'preview', 'Parece un adelanto de 30 segundos');

  if (q) {
    if (q.silent >= 0.9) { add('bad', 'silent', 'Es casi todo silencio'); return done(true); }
    if (q.silent >= 0.5 && len >= 60) add('warn', 'silence', 'Más de la mitad es silencio');
    else if (q.maxGap >= 8) add('warn', 'gap', `Tiene ${Math.round(q.maxGap)} segundos de silencio en el medio`);
    else if (q.tailSilence >= 15) add('warn', 'tail', `Termina con ${Math.round(q.tailSilence)} segundos de silencio`);
    else if (q.headSilence >= 8) add('warn', 'head', `Arranca con ${Math.round(q.headSilence)} segundos de silencio`);
    if (q.oneSide) add('warn', 'oneSide', 'Suena de un solo lado');
    if (q.glitches >= 3) add('warn', 'glitches', 'Tiene cortes en el medio');
    if (q.cutEnd && !cut && !tool && len >= 45 && !issues.length) add('warn', 'cutEnd', 'Termina de golpe: puede estar incompleta');
    if (q.clip >= 0.03) add('warn', 'clip', 'Está muy saturada: suena distorsionada');
  }

  if (!issues.length && !tool && an.energy === 1) {
    if (an.loudness <= -32) add('warn', 'weak', 'Se escucha muy baja');
    else if (LIVELY.has(genre)) add('warn', 'weak', `Suena demasiado tranquila para ser ${genre}. Escuchala antes de borrarla`);
  }

  // Calidad: primero lo que declara, después si el sonido lo desmiente
  const lossless = PCM.has(ext) || (t.lossless && !LOSSY.has(ext));
  const eff = Math.max(kbps, !cut && real && size && ext === '.mp3' ? (size * 8) / 1000 / real : 0);
  const old = num(tag.year) > 0 && tag.year <= 1985; // muchas cintas remasterizadas tienen un corte propio
  const low = LOW[ext] || 0;
  if (kbps && low && eff < low * 1.03) {
    const variable = ext === '.mp3' && !CBR.has(Math.round(kbps)) && kbps > 70; // VBR de música tranquila
    if (!variable && !(q && ext === '.mp3' && q.cutoff >= 15700)) add('warn', 'low', `Calidad baja: ${Math.round(kbps)} kbps`);
  } else if (q && q.wall && q.cutoff > 0 && !old) {
    if (lossless && q.cutoff <= 17300) add('warn', 'fake', `Dice ser ${ext.slice(1).toUpperCase()}, pero suena como un MP3 de ${soundsLike(q.cutoff)}`);
    else if (ext === '.mp3' && ((kbps >= 250 && q.cutoff <= 17300) || (kbps >= 185 && q.cutoff <= 15700))) add('warn', 'fake', `Dice ${Math.round(kbps)} kbps, pero suena como ${soundsLike(q.cutoff)}`);
  }
  return done(!!q);
}

module.exports = { health };
