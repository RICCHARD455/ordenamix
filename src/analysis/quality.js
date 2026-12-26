/*
 * OrdenaMix - calidad del audio (corte de agudos, silencios, saturación, cortes y fallas).
 * Sin dependencias. Funciona con require() y con importScripts() (global QUALITY).
 * Implementación propia. Mide, no juzga: las reglas están en src/core/health.js. Licencia MIT.
 */
(function (root, factory) {
  'use strict';
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.QUALITY = factory();
})(typeof self !== 'undefined' ? self : this, function () {
  'use strict';

  var BLOCK_SECONDS = 0.005;
  var SILENCE = 0.001; // -60 dBFS de pico
  var SILENCE_MIN = 0.05; // una pausa más corta no cuenta como silencio

  // Espectro
  var FFT_N = 2048;
  var MAX_FRAMES = 480;
  var BAND = 8; // bins por banda: unos 172 Hz a 44100
  var PCT = 0.93; // la banda "tiene energía" si la tiene al menos el 7 % de los cuadros fuertes
  var WALL_DROP = 27; // dB que tiene que caer en ~500 Hz
  var WALL_MIN_HZ = 5000;
  var WALL_MAX_HZ = 20600; // más arriba es el filtro normal de cualquier grabación digital
  var FLOOR_DB = -92; // por banda, 0 dB = seno a fondo de escala

  // Cortes y ráfagas
  var DROP_MAX = 0.2;
  var DROP_ZERO = 5e-5;
  var LOUD = 0.05;

  function round(x, d) { var k = Math.pow(10, d); return Math.round(x * k) / k; }
  function num(v) { return v > -1e9 && v < 1e9 ? v : 0; } // NaN e infinitos => 0

  function percentile(list, p) {
    if (!list.length) return 0;
    var s = Float64Array.from(list).sort();
    return s[Math.min(s.length - 1, Math.floor(p * s.length))];
  }

  function makeFFT(n) {
    var cos = new Float64Array(n / 2), sin = new Float64Array(n / 2), rev = new Uint32Array(n);
    var i;
    for (i = 0; i < n / 2; i++) { cos[i] = Math.cos((2 * Math.PI * i) / n); sin[i] = Math.sin((2 * Math.PI * i) / n); }
    for (i = 1; i < n; i++) rev[i] = (rev[i >> 1] >> 1) | (i & 1 ? n >> 1 : 0);
    return function (re, im) {
      var i, j, t;
      for (i = 0; i < n; i++) {
        j = rev[i];
        if (j > i) { t = re[i]; re[i] = re[j]; re[j] = t; t = im[i]; im[i] = im[j]; im[j] = t; }
      }
      for (var size = 2; size <= n; size <<= 1) {
        var h = size >> 1, step = n / size;
        for (var k = 0; k < h; k++) {
          var c = cos[k * step], s = sin[k * step];
          for (i = k; i < n; i += size) {
            j = i + h;
            var tr = re[j] * c + im[j] * s, ti = im[j] * c - re[j] * s;
            re[j] = re[i] - tr; im[j] = im[i] - ti;
            re[i] += tr; im[i] += ti;
          }
        }
      }
    };
  }

  // Recorrido por bloques de 5 ms: pico (de todos los canales) y energía por canal.
  function scan(chans, n, size) {
    var blocks = Math.ceil(n / size);
    var peak = new Float32Array(blocks), power = new Float32Array(blocks);
    var energy = [], top = 0;
    for (var c = 0; c < chans.length; c++) {
      var x = chans[c], total = 0;
      for (var b = 0; b < blocks; b++) {
        var end = Math.min(n, (b + 1) * size), hi = 0, lo = 0, sum = 0;
        for (var i = b * size; i < end; i++) {
          var v = x[i];
          if (v > hi) hi = v; else if (v < lo) lo = v;
          sum += v * v;
        }
        if (!(sum < 1e9)) { // NaN, infinitos o basura: se repasa con cuidado
          hi = lo = sum = 0;
          for (i = b * size; i < end; i++) {
            v = num(x[i]);
            if (v > hi) hi = v; else if (v < lo) lo = v;
            sum += v * v;
          }
        }
        if (-lo > hi) hi = -lo;
        if (hi > peak[b]) peak[b] = hi;
        power[b] += sum / (end - b * size);
        total += sum;
      }
      energy.push(total);
    }
    for (b = 0; b < blocks; b++) { if (peak[b] > top) top = peak[b]; power[b] /= chans.length; }
    return { peak: peak, power: power, energy: energy, top: top, blocks: blocks };
  }

  function silences(s, size, n, rate) {
    var min = Math.ceil((SILENCE_MIN * rate) / size), total = 0, head = 0, tail = 0, gap = 0, from = -1;
    for (var b = 0; b <= s.blocks; b++) {
      if (b < s.blocks && s.peak[b] < SILENCE) { if (from < 0) from = b; continue; }
      if (from < 0) continue;
      var len = Math.min(n, b * size) - from * size;
      if (from === 0) head = len;
      if (b === s.blocks) tail = len;
      if (b - from >= min) {
        total += len;
        if (from > 0 && b < s.blocks && len > gap) gap = len;
      }
      from = -1;
    }
    return { silent: total / n, head: head / rate, tail: tail / rate, gap: gap / rate };
  }

  // Perfil de agudos: nivel alto (percentil) de cada banda en los cuadros con señal.
  function spectrum(chans, n, rate, s, size) {
    if (n < FFT_N) return null;
    var fft = makeFFT(FFT_N), win = new Float64Array(FFT_N), i, f, b;
    for (i = 0; i < FFT_N; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / FFT_N);
    var frames = Math.min(MAX_FRAMES, Math.max(1, Math.floor(n / FFT_N)));
    var hop = frames > 1 ? (n - FFT_N) / (frames - 1) : 0;
    var starts = [], levels = [];
    for (f = 0; f < frames; f++) {
      var at = Math.floor(f * hop), lv = 0;
      for (b = Math.floor(at / size); b < s.blocks && b * size < at + FFT_N; b++) lv += s.power[b];
      starts.push(at); levels.push(lv);
    }
    var min = Math.max(percentile(levels, 0.9) * 0.01, 1e-6);
    var bands = Math.floor(FFT_N / 2 / BAND), rows = [];
    var L = chans[0], R = chans[chans.length > 1 ? 1 : 0];
    var re = new Float64Array(FFT_N), im = new Float64Array(FFT_N);
    var scale = 1 / Math.pow(FFT_N / 4, 2) / 4;
    for (f = 0; f < frames; f++) {
      if (levels[f] < min) continue;
      at = starts[f];
      for (i = 0; i < FFT_N; i++) { re[i] = num(L[at + i]) * win[i]; im[i] = num(R[at + i]) * win[i]; }
      fft(re, im); // |X(k)|² + |X(-k)|² = 2 (|L|² + |R|²)
      var row = new Float64Array(bands);
      for (b = 0; b < bands; b++) {
        var acc = 0;
        for (i = Math.max(1, b * BAND); i < (b + 1) * BAND; i++) {
          var j = FFT_N - i;
          acc += re[i] * re[i] + im[i] * im[i] + re[j] * re[j] + im[j] * im[j];
        }
        row[b] = 10 * Math.log10(acc * scale + 1e-16);
      }
      rows.push(row);
    }
    if (rows.length < 8) return null;
    var out = new Float64Array(bands), col = new Float64Array(rows.length);
    for (b = 0; b < bands; b++) {
      for (f = 0; f < rows.length; f++) col[f] = rows[f][b];
      out[b] = percentile(col, PCT);
    }
    return { level: out, hz: (rate / FFT_N) * BAND };
  }

  // Pared: todo lo que hay por encima queda muy por debajo de lo que hay justo antes.
  function findCutoff(sp) {
    var L = sp.level, n = L.length, i;
    var above = new Float64Array(n + 4).fill(-160); // máximo desde la banda i hasta arriba
    for (i = n - 2; i >= 0; i--) above[i] = Math.max(above[i + 1], L[i]);
    var best = 0, edge = 0;
    for (i = 4; i < n - 3; i++) {
      var hz = i * sp.hz;
      if (hz < WALL_MIN_HZ || hz > WALL_MAX_HZ) continue;
      var before = Math.min(L[i - 1], L[i - 2], L[i - 3]);
      var drop = before - Math.max(above[i + 2], FLOOR_DB - 18);
      if (drop > best) { best = drop; edge = i; }
    }
    if (best >= WALL_DROP) return { cutoff: edge * sp.hz, wall: true };
    for (i = n - 2; i > 0 && L[i] < FLOOR_DB; i--);
    return { cutoff: i > 0 ? Math.min((i + 1) * sp.hz, n * sp.hz) : 0, wall: false };
  }

  // Saturación: crestas chatas. Una cresta natural de entrada s y largo L sube
  // s·L/4; si subió mucho menos, está recortada.
  function clipping(chans, n, s, size) {
    var ref = 0.97 * Math.min(1, s.top), count = 0;
    if (ref < 0.25) return 0;
    for (var c = 0; c < chans.length; c++) {
      var x = chans[c], done = 2;
      for (var b = 0; b < s.blocks; b++) {
        if (s.peak[b] < ref) continue;
        var i = Math.max(done, b * size), end = Math.min(n - 2, (b + 1) * size);
        while (i < end) {
          var v = x[i], sign = v < 0 ? -1 : 1;
          if (!(v * sign >= ref)) { i++; continue; }
          var from = i, hi = 0;
          while (i < n - 2 && x[i] * sign >= ref) { if (x[i] * sign > hi) hi = x[i] * sign; i++; }
          var len = i - from;
          if (len < 3) continue;
          var slope = (Math.abs(x[from - 1] - x[from - 2]) + Math.abs(x[i] - x[i + 1])) / 2;
          var rise = hi - (x[from - 1] + x[i]) * sign / 2;
          if (rise < 0.45 * slope * (len + 1) / 4 + 1e-4) count += len;
        }
        done = i;
      }
    }
    return Math.min(1, count / (n * chans.length));
  }

  function meanPower(s, a, b) {
    var sum = 0, k = 0;
    for (var i = Math.max(0, a); i < Math.min(s.blocks, b); i++) { sum += s.power[i]; k++; }
    return k ? sum / k : 0;
  }

  // Cortes a cero de 5 a 200 ms con borde brusco, y ráfagas de ruido a todo volumen.
  function glitches(chans, n, rate, s, size) {
    var count = 0, near = Math.ceil(0.05 / BLOCK_SECONDS), b, i, c;
    var maxDrop = Math.round(DROP_MAX * rate), minDrop = Math.round(0.005 * rate);
    function quiet(i) {
      for (var c = 0; c < chans.length; c++) if (Math.abs(num(chans[c][i])) > DROP_ZERO) return false;
      return true;
    }
    function jump(i, j) {
      var m = 0;
      for (var c = 0; c < chans.length; c++) m = Math.max(m, Math.abs(num(chans[c][i]) - num(chans[c][j])));
      return m;
    }
    var next = 0;
    for (b = near; b < s.blocks - near; b++) {
      if (b * size < next) continue;
      // un corte de 5 ms deja en cero al menos un punto de control de cada medio bloque
      i = b * size;
      if (!quiet(i) || !quiet(i + 8 < n ? i + 8 : i)) {
        i += size >> 1;
        if (!quiet(i) || !quiet(Math.min(n - 1, i + 8))) continue;
      }
      var a = i, z = i;
      while (a > 0 && i - a <= maxDrop && quiet(a - 1)) a--;
      while (z < n && z - a <= maxDrop && quiet(z)) z++;
      next = z;
      if (z - a < minDrop || z - a > maxDrop || a < 1 || z >= n) continue;
      var before = Math.sqrt(meanPower(s, Math.floor(a / size) - near, Math.floor(a / size)));
      var after = Math.sqrt(meanPower(s, Math.ceil(z / size), Math.ceil(z / size) + near));
      if (before < LOUD || after < LOUD) continue;
      if (jump(a - 1, a) + jump(z, z - 1) > 0.5 * Math.min(before, after)) count++;
    }
    // Ráfagas: muy por encima de lo que hay a cada lado, y sin relación entre muestras vecinas
    var maxLen = Math.round(DROP_MAX / BLOCK_SECONDS);
    for (b = 1; b < s.blocks - 1; b++) {
      if (s.power[b] < 0.16 || s.peak[b] < 0.95 || s.power[b] < 9 * s.power[b - 1] && s.power[b] < 9 * meanPower(s, b - 3, b - 1)) continue;
      for (i = b; i < s.blocks && s.power[i] >= 0.1; i++);
      if (i - b <= maxLen && i < s.blocks - 1 && s.power[i + 1] * 9 < s.power[b]) {
        for (c = 0; c < chans.length; c++) {
          var x = chans[c], e = 0, d = 0;
          for (var k = b * size + 1; k < i * size; k++) { var v = num(x[k]), w = v - num(x[k - 1]); e += v * v; d += w * w; }
          if (e > 0 && d > 1.2 * e) { count++; break; }
        }
      }
      b = i;
    }
    return count;
  }

  // ¿El final cae justo donde tocaba el golpe siguiente? (loops y edits de DJ)
  function endsOnBeat(s) {
    var len = Math.min(s.blocks - 1, Math.round(16 / BLOCK_SECONDS)), base = s.blocks - len;
    var on = new Float64Array(len + 1), i, k, p;
    for (i = 4; i < len; i++) {
      var d = Math.sqrt(meanPower(s, base + i, base + i + 3)) - Math.sqrt(meanPower(s, base + i - 4, base + i - 1));
      on[i] = d > 0 ? d : 0;
    }
    var wide = new Float64Array(len + 1); // máximo en ±20 ms
    for (i = 0; i <= len; i++) for (k = -4; k <= 4; k++) if (on[i + k] > wide[i]) wide[i] = on[i + k];
    // Pulso de los últimos segundos: el período con los golpes más concentrados
    var top = 0, beat = 0;
    for (p = 60; p <= 200; p++) { // 0,3 a 1 s
      var beats = Math.min(12, Math.floor((len - 4) / p));
      if (beats < 4) break;
      var best = 0, mean = 0;
      for (var ph = 0; ph < p; ph += 2) {
        var sum = 0;
        for (k = 1; k <= beats; k++) sum += wide[len - k * p + ph];
        if (sum > best) best = sum;
        mean += sum;
      }
      mean /= Math.ceil(p / 2);
      if (mean > 0 && best / mean > top) { top = best / mean; beat = p; }
    }
    if (top < 1.5) return false; // sin pulso claro
    beats = Math.min(12, Math.floor((len - 4) / beat));
    for (best = 0, ph = 0; ph < beat; ph++) {
      for (sum = 0, k = 1; k <= beats; k++) sum += wide[len - k * beat + ph];
      if (sum > best) best = sum;
      if (ph === 0) var atEnd = sum;
    }
    return atEnd > 0.6 * best;
  }

  // Final brusco: suena parejo y a pleno hasta la última muestra.
  function cutsAtEnd(s, size, n, rate) {
    var sec = Math.round(1 / BLOCK_SECONDS), last = s.blocks;
    if (n < 12 * rate) return false;
    if (n % size) last--; // último bloque incompleto
    var loud = [];
    for (var b = 0; b + sec <= last; b += sec) loud.push(meanPower(s, b, b + sec));
    var usual = percentile(loud, 0.5);
    var end = meanPower(s, last - 6, last);
    if (usual < 1e-4 || s.peak[s.blocks - 1] < SILENCE) return false;
    if (end < 0.3 * usual) return false; // a más de 5 dB del nivel normal ya se estaba yendo
    if (meanPower(s, last - 2, last) < 0.2 * usual) return false;
    var a = meanPower(s, last - 6 * sec, last - 3 * sec), z = meanPower(s, last - sec, last);
    if (z < 0.6 * a || z < 0.5 * usual) return false; // se va apagando
    if (meanPower(s, last - 40, last) < 0.35 * z) return false; // cola de un golpe final
    return !endsOnBeat(s);
  }

  function measure(channels, sampleRate) {
    var out = {
      cutoff: 0, wall: false, silent: 1, headSilence: 0, tailSilence: 0, maxGap: 0,
      cutEnd: false, clip: 0, oneSide: false, glitches: 0
    };
    var rate = Number(sampleRate), chans = [], n = Infinity;
    for (var c = 0; channels && c < channels.length; c++) {
      if (channels[c] && channels[c].length) { chans.push(channels[c]); n = Math.min(n, channels[c].length); }
    }
    if (!chans.length || !(rate >= 2000 && rate <= 768000)) return out;
    var size = Math.max(4, Math.round(rate * BLOCK_SECONDS));
    var s = scan(chans, n, size);
    var q = silences(s, size, n, rate);
    out.silent = round(q.silent, 4);
    out.headSilence = round(q.head, 2);
    out.tailSilence = round(q.tail, 2);
    out.maxGap = round(q.gap, 2);
    if (s.top < SILENCE) { out.silent = 1; return out; }
    var sp = spectrum(chans, n, rate, s, size);
    if (sp) { var cut = findCutoff(sp); out.cutoff = Math.round(cut.cutoff); out.wall = cut.wall; }
    if (chans.length === 2) {
      var hi = Math.max(s.energy[0], s.energy[1]) / n, lo = Math.min(s.energy[0], s.energy[1]) / n;
      out.oneSide = hi > 1e-5 && lo < 1e-7 && lo < hi * 1e-5;
    }
    out.clip = round(clipping(chans, n, s, size), 5);
    out.cutEnd = cutsAtEnd(s, size, n, rate);
    out.glitches = glitches(chans, n, rate, s, size);
    return out;
  }

  return { measure: measure };
});
