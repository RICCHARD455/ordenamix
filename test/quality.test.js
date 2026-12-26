'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('fs');
const path = require('path');
const vm = require('vm');
const Q = require('../src/analysis/quality');
const { health } = require('../src/core/health');

const SR = 44100;
const rng = (seed) => { let r = seed; return () => (r = (r * 16807) % 2147483647) / 2147483647; };

// Tema sintético: acorde, bombo y platillo con agudos hasta el tope.
function song(sec, { bpm = 124, seed = 7, hat = 0.2 } = {}) {
  const n = Math.round(sec * SR); const x = new Float32Array(n); const rnd = rng(seed); const B = (60 / bpm) * SR;
  for (let i = 0; i < n; i++) {
    const t = i / SR; const k = (i % B) / SR; const h = ((i + B / 2) % B) / SR;
    x[i] = 0.1 * (Math.sin(1382 * t) + Math.sin(1740 * t) + Math.sin(2073 * t)) + 0.5 * Math.exp(-9 * k) * Math.sin(314 * k)
      + hat * (rnd() * 2 - 1) * Math.exp(-25 * h) + 0.01 * (rnd() * 2 - 1);
  }
  return x;
}
// Pasabajos FIR: con muchos coeficientes es una pared, como la de los codificadores.
function lowpass(x, hz, taps) {
  const half = taps >> 1; const w = new Float64Array(taps); let sum = 0;
  for (let i = 0; i < taps; i++) { const d = i - half; w[i] = (d ? Math.sin((2 * Math.PI * hz * d) / SR) / (Math.PI * d) : (2 * hz) / SR) * (0.42 - 0.5 * Math.cos((2 * Math.PI * i) / (taps - 1)) + 0.08 * Math.cos((4 * Math.PI * i) / (taps - 1))); sum += w[i]; }
  const out = new Float32Array(x.length);
  for (let i = half; i < x.length - half; i++) { let a = 0; for (let j = 0; j < taps; j++) a += x[i + j - half] * w[j]; out[i] = a / sum; }
  return out;
}
const pole = (x, hz) => { const a = 1 - Math.exp((-2 * Math.PI * hz) / SR); let y = 0; return x.map((v) => (y += a * (v - y))); };
const base = song(20.2);
const M = (x, y) => Q.measure([x, y || x], SR);

test('calidad: un tema sano no tiene nada raro', () => {
  const q = M(base);
  assert.equal(q.wall, false); assert.ok(q.cutoff > 20000, String(q.cutoff));
  assert.deepEqual([q.silent, q.maxGap, q.oneSide, q.glitches, q.clip], [0, 0, false, 0, 0]);
});

test('calidad: detecta la pared de los codificadores y no un filtro suave', () => {
  const short = base.subarray(0, 8 * SR);
  for (const hz of [11000, 16000, 19000]) {
    const q = M(lowpass(short, hz, 401));
    assert.equal(q.wall, true, `${hz}`); assert.ok(Math.abs(q.cutoff - hz) < 500, `${hz} -> ${q.cutoff}`);
  }
  for (const hz of [4000, 8000, 12000]) assert.equal(M(pole(pole(short, hz), hz)).wall, false, `suave ${hz}`);
  const piano = new Float32Array(8 * SR).map((_, i) => 0.3 * Math.exp(-((i / SR) % 1) * 3) * Math.sin((2764 * i) / SR));
  assert.equal(M(piano).wall, false);
});

test('calidad: silencios, un solo lado y saturación', () => {
  const x = base.slice(); x.fill(0, 0, 2 * SR); x.fill(0, 8 * SR, 11 * SR); x.fill(0, x.length - SR);
  const q = M(x);
  assert.ok(Math.abs(q.headSilence - 2) < 0.05 && Math.abs(q.maxGap - 3) < 0.05 && Math.abs(q.tailSilence - 1) < 0.05, JSON.stringify(q));
  assert.ok(Math.abs(q.silent - 6 / 20.2) < 0.01); assert.equal(q.cutEnd, false);
  assert.equal(M(base, new Float32Array(base.length)).oneSide, true);
  assert.equal(M(base, base.map((v) => v * 0.02)).oneSide, false);
  assert.equal(Q.measure([base], SR).oneSide, false);
  assert.ok(M(base.map((v) => Math.max(-1, Math.min(1, v * 6)))).clip > 0.03);
  const sub = new Float32Array(5 * SR).map((_, i) => Math.sin((251 * i) / SR));
  assert.equal(M(sub).clip, 0, 'un grave puro a tope no está saturado');
});

test('calidad: final brusco, pero no fades, golpes finales ni loops', () => {
  assert.equal(M(base).cutEnd, true);
  const fade = base.slice(); for (let i = 0; i < 2 * SR; i++) fade[fade.length - 1 - i] *= i / (2 * SR);
  assert.equal(M(fade).cutEnd, false);
  const hit = base.slice(); for (let i = 0; i < SR; i++) hit[hit.length - SR + i] *= Math.exp((-6 * i) / SR);
  assert.equal(M(hit).cutEnd, false);
  for (const bpm of [84, 95, 110, 128, 140, 174]) assert.equal(M(song((32 * 60) / bpm, { bpm })).cutEnd, false, `loop ${bpm}`);
});

test('calidad: cortes digitales y ráfagas', () => {
  const x = base.slice(); for (const [at, ms] of [[3.13, 20], [6.31, 60], [9.47, 120], [12.77, 40]]) x.fill(0, at * SR | 0, (at + ms / 1000) * SR | 0);
  const g = M(x).glitches; assert.ok(g >= 3 && g <= 4, String(g));
  const y = base.map((v) => v * 0.4); const rnd = rng(3); for (const at of [4.2, 8.4]) for (let i = 0; i < 2200; i++) y[(at * SR | 0) + i] = rnd() * 2 - 1;
  assert.equal(M(y).glitches, 2);
  // compuerta rítmica con bordes suaves: es un efecto, no una falla
  const z = base.map((v, i) => { const p = (i % 11025) / 11025; return v * (p < 0.5 ? Math.min(1, p * 40, (0.5 - p) * 40) : 0); });
  assert.equal(M(z).glitches, 0);
});

test('calidad: entradas raras y velocidad', () => {
  for (const bad of [null, [], [new Float32Array(0)], [new Float32Array(3)], [new Float32Array(SR)]]) assert.equal(Q.measure(bad, SR).cutoff, 0);
  assert.equal(Q.measure([new Float32Array(SR)], SR).silent, 1);
  for (const n of [1, 50, 221, 3000, 30000]) assert.ok(Number.isFinite(M(base.subarray(0, n)).silent));
  const x = base.slice(); x.fill(NaN, 1000, 3000); x[5000] = Infinity;
  for (const v of Object.values(M(x))) assert.ok(typeof v === 'boolean' || Number.isFinite(v));
  assert.equal(Q.measure([base], NaN).cutoff, 0);
  const long = new Float32Array(240 * SR); for (let i = 0; i < long.length; i += base.length) long.set(base.subarray(0, Math.min(base.length, long.length - i)), i);
  const t0 = performance.now(); M(long, long.slice()); const ms = performance.now() - t0;
  assert.ok(ms < 2500, `tardó ${ms} ms`);
});

test('calidad: funciona como script global en un worker', () => {
  const ctx = vm.createContext({}); vm.runInContext('var self = this;' + fs.readFileSync(path.join(__dirname, '../src/analysis/quality.js'), 'utf8'), ctx);
  assert.equal(typeof ctx.QUALITY.measure, 'function');
});

const good = { cutoff: 20000, wall: true, silent: 0, headSilence: 0, tailSilence: 0, maxGap: 0, cutEnd: false, clip: 0, oneSide: false, glitches: 0 };
const tr = (x = {}, q = {}, an = {}) => { const dur = x.dur || 220; const bitrate = x.bitrate || 320; return { ext: '.mp3', name: 'A - B.mp3', tag: { artist: 'A', title: 'B' }, dur, bitrate, size: dur * bitrate * 125, lossless: false, an: { realDur: dur, q: { ...good, ...q }, ...an }, ...x }; };
const codes = (t) => { const h = health(t); return h.level + ':' + h.issues.map((i) => i.code).join(','); };

test('estado: canciones sanas', () => {
  assert.equal(codes(tr()), 'ok:');
  assert.equal(codes(tr({ bitrate: 128 }, { cutoff: 16500 })), 'ok:');
  assert.equal(codes(tr({ bitrate: 165 }, { cutoff: 17200 })), 'ok:', 'VBR V4');
  assert.equal(codes(tr({ bitrate: 192 }, { cutoff: 18600 })), 'ok:');
  assert.equal(codes(tr({}, { cutoff: 9000, wall: false })), 'ok:', 'piano o grabación vieja');
  assert.equal(codes(tr({ tag: { artist: 'A', title: 'B', year: 1974 } }, { cutoff: 15500 })), 'ok:');
  assert.equal(codes(tr({ ext: '.m4a', bitrate: 256 }, { cutoff: 16500 })), 'ok:');
  assert.equal(codes(tr({ ext: '.opus', bitrate: 96 })), 'ok:');
  assert.equal(codes(tr({ dur: 30, name: 'A - Intro.mp3' })), 'ok:');
  assert.equal(codes(tr({ dur: 389, bitrate: 32, size: 1555000 }, {}, { realDur: 70 })), 'ok:', 'VBR sin índice: la duración del encabezado no vale');
});

test('estado: dañadas y de mala calidad', () => {
  const h = health(tr({ size: 2880000 }, {}, { realDur: 72 }));
  assert.equal(h.level, 'bad'); assert.equal(h.issues[0].text, 'Está cortada: dura 1:12 y debería durar 3:40');
  assert.equal(codes(tr({}, {}, { q: null, error: 'El audio está dañado o el formato no es compatible' })), 'warn:unopened');
  assert.equal(codes(tr({ dur: 0 }, {}, { q: null, error: 'El audio está dañado o el formato no es compatible' })), 'bad:broken');
  assert.equal(codes(tr({ size: 0 })), 'bad:empty');
  assert.equal(codes(tr({ dur: 30 })), 'bad:preview');
  assert.equal(codes(tr({}, { silent: 0.97 })), 'bad:silent');
  assert.equal(health(tr({}, { cutoff: 16500 })).issues[0].text, 'Dice 320 kbps, pero suena como 128');
  assert.equal(codes(tr({ ext: '.flac', bitrate: 900, lossless: true }, { cutoff: 16500 })), 'warn:fake');
  assert.equal(health(tr({ bitrate: 96 }, { cutoff: 15200 })).issues[0].text, 'Calidad baja: 96 kbps');
  assert.equal(codes(tr({}, { oneSide: true, glitches: 4, clip: 0.06 })), 'warn:oneSide,glitches,clip');
  assert.equal(codes(tr({}, { cutEnd: true })), 'warn:cutEnd');
  assert.equal(codes(tr({}, { maxGap: 12 })), 'warn:gap');
});

test('estado: lo que no se puede analizar no se acusa', () => {
  for (const error of ['Los WMA no se pueden analizar', 'Dura más de 25 minutos (parece un set)', 'Archivo demasiado grande', 'Tardó demasiado', 'El archivo hizo fallar el analizador', 'No se pudo abrir el archivo']) assert.equal(codes(tr({ an: { error } })), 'unknown:', error);
  assert.equal(codes(tr({ ext: '.m4a', bitrate: 850, an: { error: 'El audio está dañado o el formato no es compatible' } })), 'unknown:', 'ALAC');
  assert.equal(codes(tr({ an: undefined })), 'unknown:');
  assert.equal(codes(tr({ an: undefined, bitrate: 64 })), 'warn:low');
  assert.equal(health(undefined).level, 'unknown'); assert.equal(health({}).level, 'unknown');
});
