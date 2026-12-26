/* Onda de la canción en tres bandas (graves, medios, agudos). 3 bytes por punto. */
(function (root, make) { if (typeof module === 'object' && module.exports) module.exports = make(); else root.WAVE = make(); })(typeof self !== 'undefined' ? self : this, function () {
  'use strict';
  function measure(ch, rate, points) {
    const n = ch.length ? ch[0].length : 0; points = Math.max(1, Math.min(points | 0, 200000)); const out = new Uint8Array(points * 3); if (!n) return out;
    const kl = 1 - Math.exp((-2 * Math.PI * 180) / rate); const kh = 1 - Math.exp((-2 * Math.PI * 2500) / rate); const step = n / points;
    const v = new Float32Array(points * 3); let l1 = 0; let l2 = 0; let h1 = 0; let top = 0; const two = ch.length > 1;
    for (let p = 0; p < points; p++) {
      const a = Math.floor(p * step); const b = Math.min(n, Math.max(a + 1, Math.floor((p + 1) * step))); let L = 0; let M = 0; let H = 0;
      for (let i = a; i < b; i++) {
        let x = two ? (ch[0][i] + ch[1][i]) * 0.5 : ch[0][i]; if (!(x > -4 && x < 4)) x = 0;
        l1 += kl * (x - l1); l2 += kl * (l1 - l2); h1 += kh * (x - h1); const m = h1 - l2; const t = x - h1; L += l2 * l2; M += m * m; H += t * t;
      }
      const k = b - a; if (k < 1) continue; v[p * 3] = Math.sqrt(L / k); v[p * 3 + 1] = Math.sqrt(M / k); v[p * 3 + 2] = Math.sqrt(H / k) * 1.5; top = Math.max(top, v[p * 3], v[p * 3 + 1], v[p * 3 + 2]);
    }
    if (top < 1e-4) return out;
    for (let i = 0; i < v.length; i++) out[i] = Math.round(255 * Math.pow(v[i] / top, 0.8));
    return out;
  }
  return { measure };
});
