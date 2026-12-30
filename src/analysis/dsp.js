/*
 * OrdenaMix - análisis de audio (BPM, tonalidad, energía y huella acústica).
 * Sin dependencias. Funciona con require() y con importScripts() (global DSP).
 * Implementación propia basada en técnicas publicadas. Licencia MIT.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.DSP = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var SR = 22050; // frecuencia interna de trabajo
  var FFT_N = 1024;
  var HOP = 256;
  var FPS = SR / HOP;
  var MIN_SECONDS = 5; // por debajo no se estima el tempo
  var MAX_SECONDS = 12 * 60; // en sets largos se analiza el tramo central
  var HEAD_SECONDS = 180;
  var BPM_MIN = 65;
  var BPM_MAX = 185;

  // Huella: 16 bits por cuadro cada 80 ms, hasta 72 s => 1800 bytes => 2400 caracteres
  var FP_SR = SR / 4;
  var FP_WIN = 4096;
  var FP_HOP = 441;
  var FP_BITS = 16;
  var FP_MAX_FRAMES = 900;
  var FP_MIN_FRAMES = 36;
  var FP_MAX_LAG = 38; // unos 3 s
  // Umbral: recodificada, recortada o con otro volumen da > 0.8 en música normal;
  // canciones distintas dan < 0.3 y los remixes suelen quedar por debajo de 0.6.
  var SAME_RECORDING = 0.66;

  // ---------------------------------------------------------------- utilidades

  function clamp(x, a, b) { return x < a ? a : x > b ? b : x; }
  function ramp(x, a, b) { return clamp((x - a) / (b - a), 0, 1); }
  function round(x, d) { var k = Math.pow(10, d); return Math.round(x * k) / k; }

  // Copia saneada: sin NaN ni infinitos, y normalizada si la escala es absurda.
  function sanitize(x) {
    var n = x && x.length ? x.length : 0;
    var out = new Float32Array(n);
    var peak = 0;
    for (var i = 0; i < n; i++) {
      var v = x[i];
      if (!(v > -1e9 && v < 1e9)) v = 0;
      out[i] = v;
      if (v < 0) v = -v;
      if (v > peak) peak = v;
    }
    if (peak > 8) for (i = 0; i < n; i++) out[i] /= peak;
    return out;
  }

  // Remuestreo con sinc enventanado (tabla de fases, sin interpolar entre fases).
  function resample(x, from, to) {
    if (from === to || !x.length) return x;
    var ratio = from / to;
    var cutoff = Math.min(1, to / from) * 0.94;
    var half = Math.ceil(8 * Math.max(1, ratio));
    var taps = 2 * half;
    var phases = 128;
    var table = new Float32Array((phases + 1) * taps);
    for (var p = 0; p <= phases; p++) {
      var sum = 0;
      for (var t = 0; t < taps; t++) {
        var d = t - half + 1 - p / phases;
        var s = d === 0 ? cutoff : Math.sin(Math.PI * d * cutoff) / (Math.PI * d);
        var w = Math.abs(d) >= half ? 0 : 0.5 + 0.5 * Math.cos((Math.PI * d) / half);
        table[p * taps + t] = s * w;
        sum += s * w;
      }
      for (t = 0; t < taps; t++) table[p * taps + t] /= sum;
    }
    var n = Math.floor(x.length / ratio);
    var out = new Float32Array(n);
    for (var i = 0; i < n; i++) {
      var pos = i * ratio;
      var base = Math.floor(pos);
      var row = Math.round((pos - base) * phases) * taps;
      var start = base - half + 1;
      var acc = 0;
      if (start >= 0 && start + taps <= x.length) {
        for (t = 0; t < taps; t++) acc += x[start + t] * table[row + t];
      } else {
        for (t = 0; t < taps; t++) {
          var j = start + t;
          if (j >= 0 && j < x.length) acc += x[j] * table[row + t];
        }
      }
      out[i] = acc;
    }
    return out;
  }

  // FFT compleja radix-2 en el lugar.
  function FFT(n) {
    this.n = n;
    this.cos = new Float64Array(n / 2);
    this.sin = new Float64Array(n / 2);
    for (var i = 0; i < n / 2; i++) {
      this.cos[i] = Math.cos((2 * Math.PI * i) / n);
      this.sin[i] = Math.sin((2 * Math.PI * i) / n);
    }
    this.rev = new Uint32Array(n);
    for (i = 1; i < n; i++) this.rev[i] = (this.rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
    this.win = new Float32Array(n);
    for (i = 0; i < n; i++) this.win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / n);
    this.re = new Float64Array(n);
    this.im = new Float64Array(n);
  }

  FFT.prototype.run = function () {
    var n = this.n, re = this.re, im = this.im, rev = this.rev, C = this.cos, S = this.sin;
    var i, j, k, tr, ti;
    for (i = 0; i < n; i++) {
      j = rev[i];
      if (j > i) {
        tr = re[i]; re[i] = re[j]; re[j] = tr;
        ti = im[i]; im[i] = im[j]; im[j] = ti;
      }
    }
    for (var size = 2; size <= n; size <<= 1) {
      var h = size >> 1, step = n / size;
      for (k = 0; k < h; k++) {
        var c = C[k * step], s = S[k * step];
        for (i = k; i < n; i += size) {
          j = i + h;
          tr = re[j] * c + im[j] * s;
          ti = im[j] * c - re[j] * s;
          re[j] = re[i] - tr; im[j] = im[i] - ti;
          re[i] += tr; im[i] += ti;
        }
      }
    }
  };

  // Espectros de potencia de dos cuadros reales con una sola FFT compleja.
  FFT.prototype.pair = function (x, a, b, pa, pb) {
    var n = this.n, re = this.re, im = this.im, w = this.win, len = x.length;
    for (var i = 0; i < n; i++) {
      re[i] = a + i < len ? x[a + i] * w[i] : 0;
      im[i] = b + i < len ? x[b + i] * w[i] : 0;
    }
    this.run();
    for (i = 0; i <= n / 2; i++) {
      var j = (n - i) & (n - 1);
      var ar = re[i] + re[j], ai = im[i] - im[j];
      var br = im[i] + im[j], bi = re[j] - re[i];
      pa[i] = 0.25 * (ar * ar + ai * ai);
      pb[i] = 0.25 * (br * br + bi * bi);
    }
  };

  function eachSpectrum(x, size, hop, frames, cb) {
    var fft = new FFT(size);
    var pa = new Float32Array(size / 2 + 1), pb = new Float32Array(size / 2 + 1);
    for (var f = 0; f < frames; f += 2) {
      fft.pair(x, f * hop, (f + 1) * hop, pa, pb);
      cb(f, pa);
      if (f + 1 < frames) cb(f + 1, pb);
    }
  }

  // Nivel con doble umbral (ignora silencios e intros bajas). Devuelve RMS y dB.
  function gatedLevel(x) {
    var size = Math.round(0.4 * SR), blocks = [];
    for (var i = 0; i < x.length; i += size) {
      var e = 0, end = Math.min(x.length, i + size);
      for (var j = i; j < end; j++) e += x[j] * x[j];
      if (end - i > size / 4 || !blocks.length) blocks.push(e / (end - i));
    }
    var mean = 0, n = 0;
    for (i = 0; i < blocks.length; i++) if (blocks[i] > 1e-7) { mean += blocks[i]; n++; }
    if (!n) return { rms: 0, db: -70 };
    var gate = (mean / n) * 0.1;
    mean = 0; n = 0;
    for (i = 0; i < blocks.length; i++) if (blocks[i] > gate) { mean += blocks[i]; n++; }
    mean /= n;
    return { rms: Math.sqrt(mean), db: Math.max(-70, 10 * Math.log10(mean)) };
  }

  // --------------------------------------------------------- espectro y ataques

  // Bandas: lineales en graves y logarítmicas después.
  function bandEdges() {
    var edges = [1, 2, 3, 4, 5, 6, 7, 9, 11], f = 11;
    while (f < 500) { f = Math.max(f + 2, Math.round(f * 1.16)); edges.push(Math.min(f, 505)); }
    return edges;
  }

  function spectralFeatures(x, rms) {
    var frames = Math.max(1, Math.floor((x.length - FFT_N) / HOP) + 1);
    var edges = bandEdges(), nb = edges.length - 1;
    var binHz = SR / FFT_N;
    var group = new Uint8Array(nb), count = [0, 0, 0];
    for (var b = 0; b < nb; b++) {
      var hz = edges[b] * binHz;
      group[b] = hz < 150 ? 0 : hz < 2000 ? 1 : 2;
      count[group[b]]++;
    }
    var ref = 1 / (rms * rms * FFT_N * FFT_N * 0.375); // potencia total 1 = nivel medio del tema
    var flux = [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
    var power = [new Float32Array(frames), new Float32Array(frames), new Float32Array(frames)];
    var air = new Float32Array(frames);
    var prev = new Float32Array(nb), prev2 = new Float32Array(nb);
    var airBin = Math.round(4000 / binHz);
    eachSpectrum(x, FFT_N, HOP, frames, function (f, p) {
      var fl = [0, 0, 0], pw = [0, 0, 0], a = 0;
      for (var b = 0; b < nb; b++) {
        var e = 0;
        for (var k = edges[b]; k < edges[b + 1]; k++) e += p[k];
        e *= ref * 2;
        if (edges[b] >= airBin) a += e;
        var g = group[b];
        pw[g] += e;
        var y = Math.log(1 + 300 * e);
        // diferencia contra 2 cuadros atrás: más estable que un solo salto
        var d = f > 1 ? y - prev2[b] : 0;
        if (d > 0) fl[g] += d;
        prev2[b] = prev[b];
        prev[b] = y;
      }
      for (g = 0; g < 3; g++) { flux[g][f] = fl[g] / count[g]; power[g][f] = pw[g]; }
      air[f] = a;
    });
    return { frames: frames, flux: flux, power: power, air: air };
  }

  // Quita la media local y rectifica.
  function sharpen(env) {
    var n = env.length, half = Math.round(0.4 * FPS), out = new Float32Array(n);
    var acc = 0, lo = 0, hi = 0;
    for (var i = 0; i < n; i++) {
      while (hi < n && hi <= i + half) acc += env[hi++];
      while (lo < i - half) acc -= env[lo++];
      var v = env[i] - acc / (hi - lo);
      out[i] = v > 0 ? v : 0;
    }
    return out;
  }

  // ------------------------------------------------------------------- tempo

  function Correlator(a, b) {
    var n = a.length, ma = 0, mb = 0, i;
    for (i = 0; i < n; i++) { ma += a[i]; mb += b[i]; }
    ma /= n; mb /= n;
    this.a = new Float32Array(n); this.b = new Float32Array(n);
    var va = 0, vb = 0;
    for (i = 0; i < n; i++) {
      this.a[i] = a[i] - ma; this.b[i] = b[i] - mb;
      va += this.a[i] * this.a[i]; vb += this.b[i] * this.b[i];
    }
    this.norm = Math.sqrt(va * vb) / n;
    this.cache = new Map();
  }
  // Correlación normalizada (insesgada) en un retardo entero.
  Correlator.prototype.at = function (lag) {
    var v = this.cache.get(lag);
    if (v !== undefined) return v;
    var a = this.a, b = this.b, m = a.length - lag;
    v = 0;
    if (m > 0 && this.norm > 0) {
      for (var i = 0; i < m; i++) v += a[i] * b[i + lag];
      v = v / m / this.norm;
    }
    this.cache.set(lag, v);
    return v;
  };
  // Máximo cerca de un retardo fraccionario.
  Correlator.prototype.near = function (lag, tol) {
    var best = -1;
    for (var l = Math.max(0, Math.floor(lag - tol)); l <= Math.ceil(lag + tol); l++) {
      var v = this.at(l);
      if (v > best) best = v;
    }
    return best;
  };

  function tempoPrior(bpm) {
    var d = Math.log(bpm / 116) / Math.LN2;
    return Math.exp(-0.5 * d * d); // ancho: la octava se decide aparte
  }

  function combScore(ac, tau) {
    var w = [0, 1, 0.9, 0.35, 1, 0, 0.3, 0, 0.7], s = 0, tw = 0;
    for (var k = 1; k <= 8; k++) {
      if (!w[k] || k * tau > ac.a.length * 0.6) continue;
      s += w[k] * ac.near(k * tau, 0.5 + 0.12 * k);
      tw += w[k];
    }
    return tw ? s / tw : 0;
  }

  // Afina el período siguiendo picos cada vez más lejanos de la autocorrelación.
  function refinePeriod(ac, tau) {
    var n = ac.a.length, base = 0;
    var err = 1.0;
    for (var beats = 1; beats <= 256; beats *= 2) {
      var center = beats * tau;
      if (center > n * 0.5) break;
      var reach = Math.min(beats * err, tau * 0.22);
      var lo = Math.max(1, Math.floor(center - reach)), hi = Math.ceil(center + reach);
      var best = -1, arg = lo;
      for (var l = lo; l <= hi; l++) { var v = ac.at(l); if (v > best) { best = v; arg = l; } }
      if (beats === 4) base = best;
      if (best <= 0.02 || (beats > 4 && best < base * 0.45)) break;
      if (beats > 4 && (arg === lo || arg === hi) && reach < tau * 0.22) break;
      // interpolación parabólica del pico
      var y0 = Math.max(0, ac.at(arg - 1)), y1 = ac.at(arg), y2 = Math.max(0, ac.at(arg + 1));
      var den = y0 - 2 * y1 + y2;
      var pos = arg + (den < 0 ? clamp((0.5 * (y0 - y2)) / den, -0.5, 0.5) : 0);
      tau = pos / beats;
      err = Math.min(err, 0.6 / beats);
    }
    return tau;
  }

  function estimateTempo(spec) {
    var n = spec.frames;
    if (n < MIN_SECONDS * FPS * 0.97) return { bpm: 0, confidence: 0 };
    var low = sharpen(spec.flux[0]), mid = sharpen(spec.flux[1]), high = sharpen(spec.flux[2]);
    var all = new Float32Array(n), body = new Float32Array(n), peak = 0;
    for (var i = 0; i < n; i++) {
      body[i] = mid[i] + 0.6 * high[i];
      all[i] = low[i] + body[i];
      if (all[i] > peak) peak = all[i];
    }
    if (peak < 1e-3) return { bpm: 0, confidence: 0 };
    var ac = new Correlator(all, all);

    var best = null, step = 1.006;
    for (var bpm = BPM_MIN; bpm <= BPM_MAX; bpm *= step) {
      var s = combScore(ac, (60 * FPS) / bpm);
      var total = s * tempoPrior(bpm);
      if (!best || total > best.total) best = { bpm: bpm, total: total, comb: s };
    }
    if (!best || best.comb <= 0) return { bpm: 0, confidence: 0 };

    // Confusión 2:3 (frecuente en rock y drum & bass rápidos): si el tempo una vez
    // y media mayor explica mejor los ataques, es el bueno.
    if (best.bpm * 1.5 >= 128 && best.bpm * 1.5 <= BPM_MAX) {
      var t15 = (60 * FPS) / best.bpm / 1.5, c15 = 0;
      for (var z = -4; z <= 4; z++) c15 = Math.max(c15, combScore(ac, t15 * (1 + z * 0.003)));
      if (c15 > best.comb) best.bpm *= 1.5;
    }

    // Octava: en 4/4 el bombo y el redoblante alternan a un tiempo de distancia.
    // Si en la opción lenta ya alternan dentro de cada tiempo, o el bombo pega
    // igual de fuerte a mitad de tiempo, el tempo real es el doble.
    var slow = best.bpm, fast = best.bpm * 2;
    if (slow >= 128) { fast = slow; slow = fast / 2; }
    if (slow >= BPM_MIN * 0.98 && fast >= 128 && fast <= BPM_MAX) {
      var cross = new Correlator(low, body);
      var kick = new Correlator(low, low);
      var t = (60 * FPS) / slow;
      var alt = (cross.near(t / 2, 1.5) + cross.near(t * 1.5, 1.5)) / 2;
      var together = (cross.near(t, 1.5) + cross.near(0, 1.5)) / 2;
      var kickSlow = kick.near(t, 1.5), kickFast = kick.near(t / 2, 1.5);
      var vote = Math.log(Math.max(alt, 0.05) / Math.max(together, 0.05));
      if (kickSlow > 0.1) {
        vote += 0.6 * (clamp(kickFast / kickSlow, 0, 1.2) - 0.6);
        if (kickFast > 0.85 * kickSlow) vote += 0.15; // bombo en negras
      }
      if (fast > 177) vote -= 0.15; // 90 (cumbia, dembow) es mucho más común que 180
      best.bpm = vote > 0.1 ? fast : slow;
    }

    var tau = refinePeriod(ac, (60 * FPS) / best.bpm);
    var out = (60 * FPS) / tau;
    if (!(out > BPM_MIN * 0.97 && out < BPM_MAX * 1.03)) out = best.bpm;
    var conf = ramp(combScore(ac, tau), 0.03, 0.5);
    return { bpm: round(out, 1), confidence: round(conf, 3) };
  }

  // -------------------------------------------------------------- tonalidad

  var NAMES_MAJOR = ['C', 'Db', 'D', 'Eb', 'E', 'F', 'F#', 'G', 'Ab', 'A', 'Bb', 'B'];
  var NAMES_MINOR = ['Cm', 'C#m', 'Dm', 'Ebm', 'Em', 'Fm', 'F#m', 'Gm', 'Abm', 'Am', 'Bbm', 'Bm'];
  // Perfiles tonales de Krumhansl y Kessler (1982)
  var MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
  var MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

  function camelotOf(key) {
    var m = /^\s*([A-Ga-g])\s*([#b♯♭]?)\s*(.*)$/.exec(String(key == null ? '' : key));
    if (!m) return '';
    var mode = m[3].trim(), minor;
    if (/^(m|min|minor|menor)$/.test(mode.toLowerCase()) && mode !== 'M') minor = true;
    else if (mode === '' || /^(M|maj|major|mayor)$/i.test(mode)) minor = false;
    else return '';
    var pc = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 }[m[1].toUpperCase()];
    if (m[2] === '#' || m[2] === '♯') pc++;
    else if (m[2]) pc--;
    pc = (pc + 12) % 12;
    if (minor) pc = (pc + 3) % 12; // relativa mayor
    return (((pc * 7 + 7) % 12) + 1) + (minor ? 'A' : 'B');
  }

  function correlate(a, b) {
    var ma = 0, mb = 0, sab = 0, sa = 0, sb = 0, i;
    for (i = 0; i < 12; i++) { ma += a[i] / 12; mb += b[i] / 12; }
    for (i = 0; i < 12; i++) {
      var x = a[i] - ma, y = b[i] - mb;
      sab += x * y; sa += x * x; sb += y * y;
    }
    return sa > 0 && sb > 0 ? sab / Math.sqrt(sa * sb) : 0;
  }

  function estimateKey(y) {
    var none = { key: '', camelot: '' };
    var size = 4096, hop = 2048;
    var frames = Math.floor((y.length - size) / hop) + 1;
    if (frames < 2) return none;
    var hz = FP_SR / size, lo = Math.ceil(60 / hz), hi = Math.floor(1700 / hz);
    // histograma de alturas en pasos de 10 cents, para poder corregir la afinación
    var fine = new Float64Array(120);
    eachSpectrum(y, size, hop, frames, function (f, p) {
      var top = 0, k, sum = 0;
      for (k = lo; k <= hi; k++) { if (p[k] > top) top = p[k]; sum += p[k]; }
      if (sum < 1e-4) return;
      var local = [], total = 0;
      for (k = lo; k <= hi; k++) {
        if (p[k] <= p[k - 1] || p[k] < p[k + 1] || p[k] < top * 1e-3) continue;
        // el pico debe sobresalir de su entorno (descarta ruido y percusión)
        if (p[k] < 6 * 0.5 * (p[k - 4] + p[k + 4])) continue;
        var a = Math.log(p[k - 1] + 1e-20), b = Math.log(p[k]), c = Math.log(p[k + 1] + 1e-20);
        var den = a - 2 * b + c;
        var freq = (k + (den < 0 ? (0.5 * (a - c)) / den : 0)) * hz;
        var midi = 69 + (12 * Math.log(freq / 440)) / Math.LN2;
        var mag = Math.pow(p[k], 0.25);
        local.push(midi, mag);
        total += mag;
      }
      for (k = 0; k < local.length; k += 2) {
        fine[((Math.round(local[k] * 10) % 120) + 120) % 120] += local[k + 1] / total;
      }
    });
    var sx = 0, sy = 0, sumAll = 0;
    for (var i = 0; i < 120; i++) {
      var ang = (2 * Math.PI * (i % 10)) / 10;
      sx += fine[i] * Math.cos(ang); sy += fine[i] * Math.sin(ang); sumAll += fine[i];
    }
    if (!(sumAll > 0)) return none;
    var tune = (Math.atan2(sy, sx) / (2 * Math.PI)) * 10;
    var chroma = new Float64Array(12);
    for (i = 0; i < 120; i++) {
      var pos = (i - tune) / 10, near = Math.round(pos);
      chroma[((near % 12) + 12) % 12] += fine[i] * Math.max(0, 1 - 1.4 * Math.abs(pos - near));
    }
    var best = -2, bestPc = 0, bestMinor = false, rot = new Float64Array(12);
    for (var pc = 0; pc < 12; pc++) {
      for (i = 0; i < 12; i++) rot[i] = chroma[(i + pc) % 12];
      var M = correlate(rot, MAJOR), m = correlate(rot, MINOR);
      if (M > best) { best = M; bestPc = pc; bestMinor = false; }
      if (m > best) { best = m; bestPc = pc; bestMinor = true; }
    }
    if (best < 0.25) return none;
    var key = (bestMinor ? NAMES_MINOR : NAMES_MAJOR)[bestPc];
    return { key: key, camelot: camelotOf(key) };
  }

  // ------------------------------------------------------------------ energía

  function estimateEnergy(spec, level, tempo) {
    if (level.db <= -65) return { score: 0, energy: 1 };
    var n = spec.frames, block = Math.max(1, Math.round(5 * FPS));
    var starts = [];
    for (var s = 0; s < n; s += block) if (!starts.length || n - s > block * 0.6) starts.push(s);
    var rows = [];
    starts.forEach(function (from) {
      var to = Math.min(n, from + block), m = to - from;
      var pl = 0, pm = 0, ph = 0, pa = 0, fl = 0, fb = 0, dyn = 0;
      for (var i = from; i < to; i++) {
        var a = spec.power[0][i], b = spec.power[1][i], c = spec.power[2][i], t = a + b + c;
        pl += a; pm += b; ph += c; pa += spec.air[i];
        fl += spec.flux[0][i];
        fb += 0.5 * (spec.flux[1][i] + spec.flux[2][i]);
        dyn += Math.log10(t + 1e-6);
      }
      var tot = (pl + pm + ph) / m + 1e-9;
      rows.push({
        level: 10 * Math.log10(tot),
        lowShare: 10 * Math.log10(pl / m / tot + 1e-6),
        air: 10 * Math.log10(pa / m / tot + 1e-7),
        lowFlux: fl / m,
        bodyFlux: fb / m,
        density: (10 * dyn) / m - 10 * Math.log10(tot)
      });
    });
    var c = tempo.confidence, bpmTerm = ramp(tempo.bpm, 85, 150) * c;
    var loud = ramp(level.db, -32, -9);
    rows.forEach(function (r) {
      var bass = ramp(r.lowShare, -16, -4);
      r.kick = ramp(r.lowFlux, 0.08, 0.5) * bass;
      r.hits = ramp(r.bodyFlux, 0.04, 0.35);
      r.bright = ramp(r.air, -36, -12);
      r.full = ramp(r.density, -9, -1);
      // el tempo suma sólo si hay percusión que lo marque
      var pulse = (0.4 * c + 0.6 * bpmTerm) * ramp(Math.max(r.kick, 0.7 * r.hits), 0.05, 0.4);
      r.score = 100 * (0.18 * loud + 0.27 * r.kick + 0.2 * r.hits + 0.14 * r.bright +
        0.05 * r.full + 0.16 * pulse) * (0.6 + 0.4 * ramp(r.level, -14, -3));
    });
    // Manda la parte fuerte del tema: promedio del 60 % de tramos más intensos
    rows.sort(function (a, b) { return b.score - a.score; });
    var take = Math.max(1, Math.ceil(rows.length * 0.6)), score = 0;
    for (var i = 0; i < take; i++) score += rows[i].score / take;
    score = round(clamp(score, 0, 100), 1);
    var cuts = [18, 32, 45, 58, 72], e = 1;
    while (e < 6 && score >= cuts[e - 1]) e++;
    return { score: score, energy: e };
  }

  // ------------------------------------------------------------ huella acústica

  var B64 = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

  function toBase64(bytes) {
    var s = '';
    for (var i = 0; i < bytes.length; i += 3) {
      var left = bytes.length - i;
      var v = (bytes[i] << 16) | ((left > 1 ? bytes[i + 1] : 0) << 8) | (left > 2 ? bytes[i + 2] : 0);
      s += B64[v >> 18] + B64[(v >> 12) & 63] + (left > 1 ? B64[(v >> 6) & 63] : '=') + (left > 2 ? B64[v & 63] : '=');
    }
    return s;
  }

  var B64_REV = null;
  function fromBase64(s) {
    if (typeof s !== 'string') return new Uint8Array(0);
    if (!B64_REV) {
      B64_REV = new Int16Array(128).fill(-1);
      for (var i = 0; i < 64; i++) B64_REV[B64.charCodeAt(i)] = i;
    }
    var out = new Uint8Array(Math.floor((s.length * 3) / 4)), n = 0, acc = 0, bits = 0;
    for (i = 0; i < s.length; i++) {
      var ch = s.charCodeAt(i), v = ch < 128 ? B64_REV[ch] : -1;
      if (v < 0) { if (s[i] === '=') break; return new Uint8Array(0); }
      acc = ((acc << 6) | v) & 0xffffff;
      bits += 6;
      if (bits >= 8) { bits -= 8; out[n++] = (acc >> bits) & 255; }
    }
    return out.subarray(0, n);
  }

  // Bits = signo de la variación temporal de la diferencia entre bandas vecinas.
  function fingerprint(y, rms) {
    var none = { fp: '', frames: 0 };
    var chunk = 110, floor = rms * rms * FP_WIN * 4e-6 + 1e-9, gate = rms * rms * 0.0025, start = -1;
    for (var i = 0; i + chunk <= y.length; i += chunk) {
      var e = 0;
      for (var j = i; j < i + chunk; j++) e += y[j] * y[j];
      if (e / chunk > gate) { start = i; break; }
    }
    if (start < 0 || !(rms > 0)) return none;
    var x = start ? y.subarray(start) : y;
    var gap = 4; // cuadros entre las dos energías que se comparan
    var frames = Math.min(FP_MAX_FRAMES + gap, Math.floor((x.length - FP_WIN) / FP_HOP) + 1);
    if (frames - gap < 8) return none;
    var nb = FP_BITS + 1, edges = [], hz = FP_SR / FP_WIN;
    for (i = 0; i <= nb; i++) edges.push(Math.round((250 * Math.pow(2100 / 250, i / nb)) / hz));
    var hist = [], bytes = new Uint8Array((frames - gap) * 2);
    eachSpectrum(x, FP_WIN, FP_HOP, frames, function (f, p) {
      var cur = new Float64Array(nb);
      for (var b = 0; b < nb; b++) {
        var e = 0;
        for (var k = edges[b]; k < edges[b + 1]; k++) e += p[k];
        cur[b] = Math.log(e / (edges[b + 1] - edges[b]) + floor);
      }
      hist[f] = cur;
      if (f < gap) return;
      var old = hist[f - gap], word = 0;
      hist[f - gap] = null;
      for (b = 0; b < FP_BITS; b++) {
        if (cur[b] - cur[b + 1] - (old[b] - old[b + 1]) > 0) word |= 1 << b;
      }
      bytes[(f - gap) * 2] = word & 255;
      bytes[(f - gap) * 2 + 1] = word >> 8;
    });
    return { fp: toBase64(bytes), frames: frames - gap };
  }

  var POP = new Uint8Array(65536);
  for (var q = 1; q < 65536; q++) POP[q] = POP[q >> 1] + (q & 1);

  // Al buscar repetidas la misma huella se compara cientos de veces: se decodifica una sola.
  var decoded = new Map();
  function words(fp) {
    var hit = decoded.get(fp); if (hit) return hit;
    var b = fromBase64(fp), w = new Uint16Array(b.length >> 1);
    for (var i = 0; i < w.length; i++) w[i] = b[2 * i] | (b[2 * i + 1] << 8);
    if (decoded.size > 60000) decoded.clear();
    decoded.set(fp, w); return w;
  }

  // 0 = sin relación, 1 = idénticas. Se descuenta la coincidencia esperable por azar.
  function compareFingerprints(fpA, fpB) {
    var a = words(fpA), b = words(fpB);
    var shorter = Math.min(a.length, b.length);
    if (shorter < FP_MIN_FRAMES) return 0;
    var minOverlap = Math.max(FP_MIN_FRAMES - 8, Math.floor(shorter * 0.6));
    var best = 1, bestLag = 0;
    for (var lag = -FP_MAX_LAG; lag <= FP_MAX_LAG; lag++) {
      var from = Math.max(0, -lag), to = Math.min(a.length, b.length - lag);
      if (to - from < minOverlap) continue;
      var diff = 0;
      // Descarte rápido: si un tramo largo del principio ya difiere casi al azar, este desfase no es.
      var probe = to - from > 240 ? from + 120 : to;
      for (var i = from; i < probe; i++) diff += POP[a[i] ^ b[i + lag]];
      if (probe < to) {
        if (diff > 120 * FP_BITS * 0.44) continue;
        for (; i < to; i++) diff += POP[a[i] ^ b[i + lag]];
      }
      diff /= (to - from) * FP_BITS;
      if (diff < best) { best = diff; bestLag = lag; }
    }
    if (best >= 0.5) return 0;
    var f0 = Math.max(0, -bestLag), f1 = Math.min(a.length, b.length - bestLag), n = f1 - f0;
    var expected = 0;
    for (var bit = 0; bit < FP_BITS; bit++) {
      var ca = 0, cb = 0;
      for (i = f0; i < f1; i++) { ca += (a[i] >> bit) & 1; cb += (b[i + bestLag] >> bit) & 1; }
      expected += (ca * (n - cb) + cb * (n - ca)) / (n * n * FP_BITS);
    }
    if (expected < 0.05) return 0; // huellas casi constantes: no hay información
    return round(clamp(1 - best / expected, 0, 1), 4);
  }

  // ------------------------------------------------------------------ análisis

  function analyze(mono, sampleRate) {
    var empty = {
      bpm: 0, bpmConfidence: 0, key: '', camelot: '', energyScore: 0, energy: 1,
      loudness: -70, fp: '', fpFrames: 0
    };
    var rate = Number(sampleRate);
    if (!mono || !mono.length || !(rate >= 2000 && rate <= 768000)) return empty;
    // En archivos larguísimos se analiza el tramo central; la huella siempre
    // sale del comienzo.
    var max = Math.round(MAX_SECONDS * rate), main = mono, head = null;
    if (mono.length > max) {
      var from = Math.floor((mono.length - max) / 2);
      main = mono.slice(from, from + max);
      head = mono.slice(0, Math.round(HEAD_SECONDS * rate));
    }
    var x = resample(sanitize(main), rate, SR);
    if (!x.length) return empty;
    var level = gatedLevel(x);
    if (!(level.rms > 3e-4)) { empty.loudness = round(level.db, 1); return empty; }

    var y = resample(x, SR, FP_SR);
    var fp = fingerprint(head ? resample(resample(sanitize(head), rate, SR), SR, FP_SR) : y, level.rms);
    var spec = spectralFeatures(x, level.rms);
    var tempo = estimateTempo(spec);
    var key = estimateKey(y);
    var energy = estimateEnergy(spec, level, tempo);
    var out = {
      bpm: tempo.bpm, bpmConfidence: tempo.confidence, key: key.key, camelot: key.camelot,
      energyScore: energy.score, energy: energy.energy, loudness: round(level.db, 1),
      fp: fp.fp, fpFrames: fp.frames
    };
    return out;
  }

  return {
    analyze: analyze,
    compareFingerprints: compareFingerprints,
    camelotOf: camelotOf,
    SAME_RECORDING: SAME_RECORDING
  };
});
