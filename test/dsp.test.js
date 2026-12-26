'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const vm = require('node:vm');
const file = path.join(__dirname, '..', 'src', 'analysis', 'dsp.js');
const DSP = require(file);

// ---------------------------------------------------------------- sintetizador
const SR = 22050;
const hz = (midi) => 440 * 2 ** ((midi - 69) / 12);
function noise(seed) {
  let s = seed;
  return () => ((s = (Math.imul(s, 1664525) + 1013904223) >>> 0) / 2 ** 31) - 1;
}
function render(seconds, sr, fn) {
  return Float32Array.from({ length: Math.round(seconds * sr) }, (_, i) => fn(i / sr));
}
function mix(out, hit, at, gain) {
  const from = Math.round(at);
  for (let i = 0; i < hit.length && from + i < out.length; i++) out[from + i] += hit[i] * gain;
}
function tone(freq, seconds, decay, harmonics, sr) {
  return render(seconds, sr, (t) => {
    let v = 0;
    for (let k = 1; k <= harmonics && k * freq < sr * 0.45; k++) v += Math.sin(2 * Math.PI * k * freq * t) / k;
    return v * Math.exp(-decay * t);
  });
}
const AM = [[57, 60, 64], [53, 57, 60], [55, 59, 62], [57, 60, 64]];
const CM = [[60, 64, 67], [57, 60, 64], [53, 57, 60], [55, 59, 62]];
const eighths = [0, 0.5, 1, 1.5, 2, 2.5, 3, 3.5];
const sixteenths = Array.from({ length: 16 }, (_, i) => i / 4);
const off = [0.5, 1.5, 2.5, 3.5];

function song(o) {
  const { bpm, seconds = 40, sr = SR, seed = 1, chords = AM, kick = [], snare = [], hat = [], bass = [],
    lead = [], pad = 0, drive = 0, gain = 0.7, kickDecay = 9, jitter = 0 } = o;
  const out = new Float32Array(Math.round(seconds * sr));
  const rnd = noise(seed);
  const pick = noise(seed + 99);
  const K = render(0.4, sr, (t) => Math.sin(2 * Math.PI * (48 * t + 3.1 * (1 - Math.exp(-35 * t)))) * Math.exp(-kickDecay * t));
  const S = render(0.2, sr, (t) => (rnd() + 0.4 * Math.sin(2 * Math.PI * 190 * t)) * Math.exp(-22 * t));
  let last = 0;
  const H = render(0.08, sr, (t) => { const w = rnd(); const v = w - last; last = w; return v * Math.exp(-60 * t); });
  const cache = new Map();
  const note = (midi, dur, dec, harm) => {
    const id = `${midi}/${dur}/${dec}`;
    if (!cache.has(id)) cache.set(id, tone(hz(midi), dur, dec, harm, sr));
    return cache.get(id);
  };
  const beat = (60 / bpm) * sr;
  for (let bar = 0; bar * 4 * beat < out.length; bar++) {
    const chord = chords[bar % chords.length];
    const at = (b) => (bar * 4 + b) * beat + jitter * pick() * sr;
    for (const b of kick) mix(out, K, at(b), 0.55);
    for (const b of snare) mix(out, S, at(b), 0.4);
    for (const b of hat) mix(out, H, at(b), 0.2);
    for (const b of bass) mix(out, note(chord[0] - 24, 0.35, 5, 6), at(b), 0.18);
    for (const b of lead) mix(out, note(chord[Math.floor((pick() + 1) * 1.499)] + 12, 0.4, 6, 8), at(b), 0.25);
    if (pad) {
      const len = (4 * beat) / sr;
      for (const m of chord) {
        const f = hz(m);
        mix(out, render(len, sr, (t) => Math.min(1, t / 0.4, (len - t) / 0.4) * Math.sin(2 * Math.PI * f * t)), bar * 4 * beat, pad);
      }
    }
  }
  let peak = 0;
  for (const v of out) peak = Math.max(peak, Math.abs(v));
  return out.map((v) => gain * (drive ? Math.tanh((v / peak) * drive) : v / peak));
}

const four = [0, 1, 2, 3];
const styles = {
  ballad: { chords: CM, pad: 0.25, lead: four, gain: 0.35 },
  pop: { chords: CM, kick: [0, 2], snare: [1, 3], hat: eighths, bass: [0, 2], lead: four, pad: 0.1 },
  cumbia: { kick: [0, 2], snare: [1, 3], hat: [0, 0.5, 0.75, 1, 1.5, 1.75, 2, 2.5, 2.75, 3, 3.5, 3.75], bass: [0, 1, 1.5, 2, 3, 3.5], lead: off },
  dembow: { kick: four, snare: [0.75, 1.5, 2.75, 3.5], hat: eighths, bass: [0, 1.5, 2, 3.5], lead: [0, 1.5, 2.75], drive: 1.5, gain: 0.8 },
  house: { kick: four, snare: [1, 3], hat: eighths, bass: off, lead: [0, 0.75, 1.5, 2.5], drive: 1.5, gain: 0.9 },
  techno: { chords: [AM[0]], kick: four, snare: [1, 3], hat: sixteenths, bass: sixteenths.filter((b) => b % 1), lead: [0, 0.25, 0.75, 1.5, 2, 2.25, 2.75, 3.5], drive: 4, gain: 0.95, kickDecay: 6 },
  dnb: { kick: [0, 2.5], snare: [1, 3], hat: eighths, bass: [0, 2.5], lead: [0, 1.5], drive: 2, gain: 0.9 }
};
const make = (style, bpm, extra) => song({ ...styles[style], bpm, ...extra });

// --------------------------------------------------------------------- pruebas
test('BPM con error menor a 0.3 y energía acorde al estilo', () => {
  const cases = [
    ['cumbia', 90, 3, 5], ['dembow', 95, 4, 5], ['dembow', 100, 4, 5], ['pop', 110, 3, 4],
    ['house', 125, 4, 5], ['house', 128.4, 4, 5], ['techno', 140, 6, 6], ['dnb', 174, 5, 6]
  ];
  for (const [style, bpm, lo, hi] of cases) {
    const r = DSP.analyze(make(style, bpm), SR);
    assert.ok(Math.abs(r.bpm - bpm) <= 0.3, `${style} ${bpm}: dio ${r.bpm}`);
    assert.ok(r.bpmConfidence > 0.5 && r.bpmConfidence <= 1, `${style} confianza ${r.bpmConfidence}`);
    assert.ok(r.energy >= lo && r.energy <= hi, `${style} ${bpm}: energía ${r.energy} (${r.energyScore})`);
    assert.ok(r.energyScore >= 0 && r.energyScore <= 100);
  }
});

test('balada tranquila: energía 1-2, y tolera ejecución humana', () => {
  assert.ok(DSP.analyze(make('ballad', 72), SR).energy <= 2);
  const r = DSP.analyze(make('pop', 104, { jitter: 0.008 }), SR);
  assert.ok(Math.abs(r.bpm - 104) < 1, `dio ${r.bpm}`);
});

test('un master bajo no hunde la energía de un tema fuerte', () => {
  const x = make('techno', 135);
  const loud = DSP.analyze(x, SR);
  const quiet = DSP.analyze(x.map((v) => v * 0.2), SR);
  assert.ok(quiet.energy >= 5, `energía ${quiet.energy}`);
  assert.equal(quiet.bpm, loud.bpm);
  assert.ok(Math.abs(loud.loudness - quiet.loudness - 13.98) < 0.2);
});

test('el breakdown y un corte fuera de fase no mueven el tempo', () => {
  const x = make('house', 126.5, { seconds: 60 });
  const calm = make('ballad', 126.5, { seconds: 60 });
  const y = x.slice();
  y.set(calm.subarray(25 * SR, 35 * SR), 25 * SR);
  y.set(x.subarray(10 * SR + 4111, 30 * SR + 4111), 35 * SR);
  const r = DSP.analyze(y, SR);
  assert.ok(Math.abs(r.bpm - 126.5) <= 0.3, `dio ${r.bpm}`);
});

test('otras frecuencias de muestreo', () => {
  for (const sr of [16000, 44100, 48000]) {
    const r = DSP.analyze(make('house', 124, { sr, seconds: 20 }), sr);
    assert.ok(Math.abs(r.bpm - 124) <= 0.3, `${sr}: ${r.bpm}`);
    assert.equal(r.camelot, '8A', `${sr}`);
  }
});

test('tonalidad y Camelot', () => {
  const up = (chords, n) => chords.map((c) => c.map((m) => m + n));
  assert.equal(DSP.analyze(make('ballad', 80, { seconds: 24 }), SR).key, 'C');
  assert.equal(DSP.analyze(make('ballad', 80, { seconds: 24, chords: up(CM, 3) }), SR).key, 'Eb');
  const i_iv_v = [[57, 60, 64], [62, 65, 69], [52, 56, 59], [57, 60, 64]];
  assert.equal(DSP.analyze(make('ballad', 80, { seconds: 24, chords: i_iv_v }), SR).key, 'Am');
  assert.equal(DSP.analyze(make('ballad', 80, { seconds: 24, chords: up(i_iv_v, 2) }), SR).camelot, '10A');

  const table = {
    Am: '8A', C: '8B', Em: '9A', G: '9B', Abm: '1A', 'G#m': '1A', B: '1B', 'F#m': '11A', Dbm: '12A',
    E: '12B', Bbm: '3A', 'A♯m': '3A', Eb: '5B', 'D minor': '7A', 'F# major': '2B', 'La': '', '': ''
  };
  for (const [key, camelot] of Object.entries(table)) assert.equal(DSP.camelotOf(key), camelot, key);
  assert.equal(DSP.camelotOf(null), '');
});

test('huella: misma grabación contra canciones distintas', () => {
  const x = make('house', 125, { seconds: 80 });
  const a = DSP.analyze(x, SR);
  assert.ok(a.fp.length <= 2560);
  assert.equal(a.fpFrames, 900);
  assert.equal(DSP.compareFingerprints(a.fp, a.fp), 1);

  const same = {
    volumen: x.map((v) => v * 0.3),
    saturada: x.map((v) => Math.max(-0.9, Math.min(0.9, v * 1.5))),
    recorte: x.subarray(Math.round(1.96 * SR)),
    silencio: Float32Array.from([...new Float32Array(Math.round(1.7 * SR)), ...x])
  };
  // códec con pérdida simulado: paso bajo, ruido y desfasaje de codificador
  const rnd = noise(5);
  let s = 0;
  same.codec = x.subarray(1105).map((v) => (s += 0.6 * (v - s)) + 0.004 * rnd());
  for (const [name, y] of Object.entries(same)) {
    const v = DSP.compareFingerprints(a.fp, DSP.analyze(y, SR).fp);
    assert.ok(v >= DSP.SAME_RECORDING, `${name}: ${v}`);
  }

  const other = {
    'otra melodía, misma batería': make('house', 125, { seconds: 80, seed: 77 }),
    'otros acordes': make('house', 125, { seconds: 80, chords: CM, seed: 3 }),
    remix: make('house', 125, { seconds: 80, kick: [0, 1.5, 2], lead: [0.5, 1.25, 2, 3] }),
    techno: make('techno', 125, { seconds: 80 }),
    pop: make('pop', 125, { seconds: 80 })
  };
  for (const [name, y] of Object.entries(other)) {
    const v = DSP.compareFingerprints(a.fp, DSP.analyze(y, SR).fp);
    assert.ok(v < DSP.SAME_RECORDING, `${name}: ${v}`);
  }
});

test('huellas vacías o corruptas no rompen', () => {
  const fp = DSP.analyze(make('pop', 100, { seconds: 10 }), SR).fp;
  for (const bad of ['', null, undefined, 42, '%%%', 'AAAA', 'ñandú']) {
    assert.equal(DSP.compareFingerprints(fp, bad), 0);
    assert.equal(DSP.compareFingerprints(bad, bad), 0);
  }
  const zeros = 'A'.repeat(2400);
  assert.equal(DSP.compareFingerprints(zeros, zeros), 0);
});

test('entradas difíciles: silencio, muy cortas, NaN, saturadas', () => {
  const check = (r) => {
    for (const k of ['bpm', 'bpmConfidence', 'energyScore', 'energy', 'loudness', 'fpFrames']) {
      assert.ok(Number.isFinite(r[k]), `${k} = ${r[k]}`);
    }
    assert.ok(Number.isInteger(r.energy) && r.energy >= 1 && r.energy <= 6);
    assert.ok(r.bpmConfidence >= 0 && r.bpmConfidence <= 1);
    assert.equal(typeof r.fp, 'string');
    return r;
  };
  for (const x of [null, new Float32Array(0), new Float32Array(1), new Float32Array(SR * 10), new Float32Array(SR * 8).fill(NaN)]) {
    const r = check(DSP.analyze(x, SR));
    assert.deepEqual([r.bpm, r.energy, r.key, r.fp], [0, 1, '', '']);
  }
  for (const rate of [0, NaN, undefined, -1]) assert.equal(check(DSP.analyze(new Float32Array(99), rate)).bpm, 0);
  const x = make('house', 125, { seconds: 20 });
  for (const n of [1, 100, 1023, 1025, 5000, SR, 4 * SR]) assert.equal(check(DSP.analyze(x.subarray(0, n), SR)).bpm, 0);
  const holes = x.map((v, i) => (i % 5000 === 0 ? NaN : i % 7001 === 0 ? Infinity : v));
  assert.ok(Math.abs(check(DSP.analyze(holes, SR)).bpm - 125) <= 0.3);
  const clipped = check(DSP.analyze(x.map((v) => Math.max(-1, Math.min(1, v * 20))), SR));
  assert.ok(Math.abs(clipped.bpm - 125) <= 0.3, `saturada: ${clipped.bpm}`);
  check(DSP.analyze(x.map((v) => v * 32768), SR));
  check(DSP.analyze(new Float32Array(SR * 6).fill(1), SR));
});

test('no modifica la entrada y es rápida con 4 minutos', () => {
  const part = make('house', 128, { seconds: 60 });
  const x = new Float32Array(part.length * 4);
  for (let i = 0; i < 4; i++) x.set(part, i * part.length);
  const copy = x.slice();
  const t = performance.now();
  DSP.analyze(x, SR);
  const ms = performance.now() - t;
  assert.deepEqual(x, copy);
  // el objetivo es < 1500 ms; margen amplio para máquinas de CI cargadas
  assert.ok(ms < 5000, `tardó ${ms} ms`);
});

test('funciona como script de Web Worker (global DSP)', () => {
  const ctx = vm.createContext({});
  vm.runInContext('var self = this;', ctx);
  vm.runInContext(fs.readFileSync(file, 'utf8'), ctx);
  assert.equal(vm.runInContext("DSP.camelotOf('Am')", ctx), '8A');
  assert.equal(vm.runInContext('DSP.analyze(new Float32Array(50000), 22050).energy', ctx), 1);
  assert.equal(vm.runInContext('typeof DSP.compareFingerprints', ctx), 'function');
});
