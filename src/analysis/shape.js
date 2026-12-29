'use strict';
// Compara la forma de la canción ENTERA (la onda en tres bandas) para confirmar que dos audios son la misma grabación.
// La huella solo mira el comienzo: dos temas o versiones pueden arrancar igual y después ser otra cosa.
const STEP = 0.5; // segundos por punto

// Volumen de cada banda, cada medio segundo.
function curve(wave, dur) {
  const pts = Math.floor(wave.length / 3); const n = Math.floor(dur / STEP); const out = [new Float64Array(n), new Float64Array(n), new Float64Array(n)];
  for (let i = 0; i < n; i++) {
    const at = ((i + 0.5) / n) * pts - 0.5; const a = Math.max(0, Math.min(pts - 1, Math.floor(at))); const b = Math.min(pts - 1, a + 1); const f = Math.max(0, at - a);
    for (let k = 0; k < 3; k++) out[k][i] = wave[a * 3 + k] * (1 - f) + wave[b * 3 + k] * f;
  }
  return out;
}
function corr(x, y, from, to, lag) {
  let n = 0; let sx = 0; let sy = 0; let xx = 0; let yy = 0; let xy = 0;
  for (let i = from; i < to; i++) { const j = i + lag; if (j < 0 || j >= y.length) continue; const a = x[i]; const b = y[j]; n++; sx += a; sy += b; xx += a * a; yy += b * b; xy += a * b; }
  if (n < 12) return null;
  const vx = xx / n - (sx / n) ** 2; const vy = yy / n - (sy / n) ** 2;
  if (vx < 9 && vy < 9) return Math.abs(sx / n - sy / n) < 25 ? null : 0; // las dos planas: no dice nada
  return vx < 1e-6 || vy < 1e-6 ? 0 : (xy / n - (sx / n) * (sy / n)) / Math.sqrt(vx * vy);
}
/** { all, worst } de -1 a 1 (worst: la parte que menos coincide), o null si no hay con qué comparar. */
function compareShapes(wa, wb, da, db) {
  if (!wa || !wb || wa.length < 300 || wb.length < 300 || !(da > 20) || !(db > 20)) return null;
  const A = curve(wa, da); const B = curve(wb, db); const n = A[0].length;
  const at = (from, to, lag) => { let s = 0; let c = 0; for (let k = 0; k < 3; k++) { const v = corr(A[k], B[k], from, to, lag); if (v !== null) { s += v; c++; } } return c ? s / c : null; };
  let all = null; let lag = 0;
  for (let l = -10; l <= 10; l++) { const v = at(0, n, l); if (v !== null && (all === null || v > all)) { all = v; lag = l; } }
  if (all === null) return null;
  let worst = all; const parts = 4;
  for (let p = 0; p < parts; p++) { let v = null; for (const d of [-1, 0, 1]) { const x = at(Math.floor((p * n) / parts), Math.floor(((p + 1) * n) / parts), lag + d); if (x !== null && (v === null || x > v)) v = x; } if (v !== null) worst = Math.min(worst, v); }
  return { all, worst };
}
module.exports = { compareShapes };
