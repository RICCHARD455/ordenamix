'use strict';
/* Dibuja las ondas. Los datos salen del audio de cada canción: 3 bytes por punto (graves, medios, agudos). */
const W = (() => {
  const cache = new Map(); let pal = { e: [] }; let pos = () => -1; let track = (t) => t;
  function palette() {
    const s = getComputedStyle(document.documentElement); const g = (k) => s.getPropertyValue(k).trim();
    pal = { bars: g('--onda') === 'barras', low: g('--o1'), mid: g('--o2'), high: g('--o3'), on: g('--o-suena'), rest: g('--o-resto'), mini: g('--o-mini'), line: g('--texto'), off: g('--linea'), e: [0, 1, 2, 3, 4, 5, 6].map((n) => g('--e' + n)) };
    document.querySelectorAll('canvas.onda').forEach((c) => paint(c));
  }
  // Devuelve los datos si ya están; si no, undefined, y avisa cuando llegan. null: no hay onda.
  function load(t, kind, done) {
    if (!t || t.missing || (kind === 'wave' && !t.wave)) return null;
    const k = `${kind}/${t.id}/${t.wave}`; const c = cache.get(k);
    if (c && c.until && Date.now() > c.until) cache.delete(k); else if (c) { if (c.d === undefined) { if (done) c.w.add(done); return undefined; } cache.delete(k); cache.set(k, c); return c.d; }
    const e = { d: undefined, w: new Set(done ? [done] : []) }; cache.set(k, e);
    fetch(`media://${kind}/${t.id}`).then((r) => (r.ok ? r.arrayBuffer() : null)).then((b) => (b && b.byteLength ? new Uint8Array(b) : null), () => null).then((d) => { e.d = d; if (!d && kind === 'zoom') e.until = Date.now() + 15000; const w = [...e.w]; e.w.clear(); w.forEach((f) => f()); });
    if (cache.size > 1500) for (const [q, v] of cache) { if (v.d !== undefined) { cache.delete(q); break; } }
    return undefined;
  }
  function fit(c) {
    const r = window.devicePixelRatio || 1; const w = c.clientWidth; const ht = c.clientHeight; const x = c.getContext('2d');
    if (c.width !== Math.round(w * r) || c.height !== Math.round(ht * r)) { c.width = Math.round(w * r); c.height = Math.round(ht * r); }
    x.setTransform(r, 0, 0, r, 0, 0); x.clearRect(0, 0, w, ht); return [x, w, ht];
  }
  const near = (d, a, b, k) => { const n = d.length / 3; const i0 = Math.max(0, Math.min(n - 1, Math.floor(a * n))); const i1 = Math.max(i0 + 1, Math.min(n, Math.ceil(b * n))); let m = 0; let s = 0; for (let i = i0; i < i1; i++) { const v = k < 3 ? d[i * 3 + k] : Math.max(d[i * 3], d[i * 3 + 1], d[i * 3 + 2]); s += v; if (v > m) m = v; } return (m + s / (i1 - i0)) / 510; };
  function bars(x, w, ht, step, bw, val, col) {
    const by = new Map(); const n = Math.floor((w + step - bw) / step);
    for (let i = 0; i < n; i++) { const a = i * step; const c = col(a / w); let p = by.get(c); if (!p) by.set(c, p = new Path2D()); const y = Math.max(bw, val(a / w, (a + step) / w) * ht); p.roundRect(a, (ht - y) / 2, bw, y, bw / 2); }
    for (const [c, p] of by) { x.fillStyle = c; x.fill(p); }
  }
  function flat(x, w, ht) { x.fillStyle = pal.off; x.fillRect(0, ht / 2 - 1, w, 2); }
  // Onda entera de una canción
  function song(c) {
    const t = track(c.onda.t); const d = load(t, 'wave', c.redo || (c.redo = () => paint(c))); const [x, w, ht] = fit(c); if (!d) { flat(x, w, ht); return; }
    const p = pos(t.id);
    if (pal.bars) { const big = ht > 50; bars(x, w, ht, big ? 7 : 4.5, big ? 4 : 2.5, (a, b) => near(d, a, b, 3) ** 1.5, (u) => (p < 0 ? pal.mini : u < p ? pal.on : pal.rest)); return; }
    const S = 1.5; const lay = [[pal.low, 0, 1], [pal.mid, 1, 0.78], [pal.high, 2, 0.5]];
    for (const [col, k, f] of lay) { x.fillStyle = col; x.beginPath(); for (let a = 0; a < w; a += S) { const y = Math.max(1, near(d, a / w, (a + S) / w, k) ** 1.25 * f * ht); x.rect(a, (ht - y) / 2, S - 0.35, y); } x.fill(); }
    if (p >= 0) { x.globalCompositeOperation = 'destination-out'; x.globalAlpha = 0.62; x.fillRect(0, 0, p * w, ht); x.globalCompositeOperation = 'source-over'; x.globalAlpha = 1; x.fillStyle = pal.line; x.fillRect(Math.min(w - 2, p * w), 0, 2, ht); }
  }
  // Onda de cerca: corre por detrás de la aguja, como en el programa de DJ.
  const PXS = 110; const RATE = 75; const HEAD = 1 / 3;
  function zoom(c, t, time) {
    if (!c.clientWidth || !t) return; c.at = time; c.now = t; if (!c.redo) c.redo = () => { if (c.now) zoom(c, c.now, c.at); }; const z = load(t, 'zoom', c.redo); const [x, w, ht] = fit(c); const head = Math.round(w * HEAD);
    const d = z || load(t, 'wave', c.redo); const rate = z ? RATE : 1000 / (t.dur || 200);
    if (d) {
      const n = d.length / 3; const a = Math.max(0, Math.floor((time - head / PXS) * rate)); const b = Math.min(n, Math.ceil((time + (w - head) / PXS) * rate)); const bw = Math.max(1.1, PXS / rate - 0.35); if (!z) x.globalAlpha = 0.45;
      for (const [col, k, f] of [[pal.low, 0, 0.96], [pal.mid, 1, 0.72], [pal.high, 2, 0.42]]) { x.fillStyle = col; x.beginPath(); for (let i = a; i < b; i++) { const y = Math.max(1, (d[i * 3 + k] / 255) ** 1.15 * f * ht); x.rect(head + (i / rate - time) * PXS, (ht - y) / 2, bw, y); } x.fill(); }
      x.globalAlpha = 1;
    } else flat(x, w, ht);
    x.fillStyle = pal.line; x.fillRect(head - 1, 0, 2, ht);
  }
  // La noche entera: cada canción ocupa lo que dura y toma el color de su intensidad.
  function night(c) {
    const { segs, big } = c.onda; const total = segs.reduce((a, s) => a + s.d, 0); const [x, w, ht] = fit(c); if (!total) { flat(x, w, ht); return; }
    let u = 0; for (const s of segs) { s.a = u / total; u += s.d; s.b = u / total; }
    let i = 0; const at = (v) => { if (v < segs[i].a) i = 0; while (i < segs.length - 1 && v >= segs[i].b) i++; return segs[i]; };
    const again = c.redo || (c.redo = () => { if (c.wait) return; c.wait = true; requestAnimationFrame(() => { c.wait = false; paint(c); }); });
    bars(x, w, ht, big ? 6 : 4, big ? 3.5 : 2.2, (a, b) => { const s = at(a); if (!s.t) return 0; const d = load(track(s.t), 'wave', again); const k = 1 / (s.b - s.a); const v = d ? near(d, (a - s.a) * k, (b - s.a) * k, 3) ** 1.4 : 0.3; return v * (0.3 + 0.7 * ((s.t.energy || 2) / 6)); }, (a) => { const s = at(a); return s.t ? pal.e[s.t.energy] : pal.off; });
    for (const s of segs) if (s.t) { const p = pos(s.t.id); if (p >= 0) { x.fillStyle = pal.line; x.fillRect((s.a + (s.b - s.a) * p) * w - 1, 0, 2, ht); } }
  }
  function paint(c) { if (!c.isConnected || !c.clientWidth) return; if (c.onda.segs) night(c); else song(c); }
  const ro = new ResizeObserver((l) => l.forEach((e) => (e.target.onda ? paint(e.target) : e.target.again && e.target.again())));
  const make = (o, cls) => { const c = document.createElement('canvas'); c.className = `onda ${cls || ''}`; c.setAttribute('aria-hidden', 'true'); c.onda = o; if (o.t) c.dataset.id = o.t.id; ro.observe(c); return c; };
  return {
    palette, zoom, load, make, watch: (c) => ro.observe(c), use: (p, t) => { pos = p; track = t; }, clear: () => cache.clear(),
    refresh: (id) => { document.querySelectorAll('canvas.onda').forEach((c) => { if (c.dataset.id === id || (c.onda.segs && c.onda.segs.some((s) => s.t && s.t.id === id))) paint(c); }); },
  };
})();
