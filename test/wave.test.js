'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const W = require('../src/analysis/wave');
const R = 44100; const tone = (f, s, a = 0.8) => Float32Array.from({ length: s * R }, (_, i) => a * Math.sin((2 * Math.PI * f * i) / R));
const mean = (w, b) => { let t = 0; for (let i = b; i < w.length; i += 3) t += w[i]; return t / (w.length / 3); };
test('onda: cada banda responde a lo suyo', () => {
  const l = W.measure([tone(60, 2)], R, 100); const m = W.measure([tone(800, 2)], R, 100); const h = W.measure([tone(9000, 2)], R, 100);
  assert.equal(l.length, 300); assert.ok(mean(l, 0) > mean(l, 1) && mean(l, 0) > mean(l, 2) * 5); assert.ok(mean(m, 1) > mean(m, 0) * 5 && mean(m, 1) > mean(m, 2)); assert.ok(mean(h, 2) > mean(h, 1) && mean(h, 2) > mean(h, 0) * 5);
});
test('onda: sigue el volumen y aguanta entradas raras', () => {
  const x = tone(60, 2); for (let i = 0; i < R; i++) x[i] *= 0.1; const w = W.measure([x, x], R, 100); assert.ok(w[30] < w[210] / 3);
  assert.ok(W.measure([new Float32Array(R)], R, 50).every((v) => v === 0)); assert.equal(W.measure([], R, 50).length, 150); assert.equal(W.measure([new Float32Array([NaN, Infinity, 1])], R, 50).length, 150);
});
