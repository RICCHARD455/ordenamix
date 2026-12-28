'use strict';
/* Dibuja las ondas. Los datos salen del audio de cada canción: 3 bytes por punto (graves, medios, agudos). */
const W = (() => {
  const cache = new Map(); let pal = { e: [] }; let pos = () => -1; let track = (t) => t; let ver = 0; const decks = [];
  function palette() {
    const s = getComputedStyle(document.documentElement); const g = (k) => s.getPropertyValue(k).trim();
    pal = { bars: g('--onda') === 'barras', low: g('--o1'), mid: g('--o2'), high: g('--o3'), on: g('--o-suena'), rest: g('--o-resto'), mini: g('--o-mini'), line: g('--texto'), off: g('--linea'), e: [0, 1, 2, 3, 4, 5, 6].map((n) => g('--e' + n)) };
    ver++; document.querySelectorAll('canvas.onda').forEach((c) => { c.kept = null; paint(c); }); decks.forEach((d) => d.redo());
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
  function body(x, w, ht, d, col) {
    if (pal.bars) { const big = ht > 50; bars(x, w, ht, big ? 7 : 4.5, big ? 4 : 2.5, (a, b) => near(d, a, b, 3) ** 1.5, () => col); return; }
    const S = 1.5; for (const [cl, k, f] of [[pal.low, 0, 1], [pal.mid, 1, 0.78], [pal.high, 2, 0.5]]) { x.fillStyle = cl; x.beginPath(); for (let a = 0; a < w; a += S) { const y = Math.max(1, near(d, a / w, (a + S) / w, k) ** 1.25 * f * ht); x.rect(a, (ht - y) / 2, S - 0.35, y); } x.fill(); }
  }
  // Copia guardada de un dibujo, para no rehacerlo mientras avanza la aguja.
  function keep(c, key, w, ht, make2) { if (c.kept && c.kept.key === key) return c.kept.l; const q = window.devicePixelRatio || 1; const l = make2.map((f) => { const o = new OffscreenCanvas(Math.max(1, Math.round(w * q)), Math.max(1, Math.round(ht * q))); const x = o.getContext('2d'); x.scale(q, q); f(x); return o; }); c.kept = { key, l }; return l; }
  function song(c) {
    const t = track(c.onda.t); const d = load(t, 'wave', c.redo || (c.redo = () => paint(c))); const [x, w, ht] = fit(c); if (!d) { flat(x, w, ht); return; }
    const p = pos(t.id); if (p < 0) { c.kept = null; body(x, w, ht, d, pal.mini); return; }
    const [rest, on] = keep(c, `${ver}/${t.id}/${t.wave}/${c.width}x${c.height}`, w, ht, [(y) => body(y, w, ht, d, pal.rest), (y) => { if (!pal.bars) y.globalAlpha = 0.34; body(y, w, ht, d, pal.on); }]);
    const cut = Math.round(p * c.width); x.setTransform(1, 0, 0, 1, 0, 0); if (cut < c.width) x.drawImage(rest, cut, 0, c.width - cut, c.height, cut, 0, c.width - cut, c.height); if (cut > 0) x.drawImage(on, 0, 0, cut, c.height, 0, 0, cut, c.height);
    if (!pal.bars) { x.fillStyle = pal.line; x.fillRect(Math.min(c.width - 3, cut), 0, 3, c.height); }
  }
  // Onda de cerca. Se dibuja una sola vez, por tramos de 8 segundos, y la placa de video la desplaza: sin trabajo en cada cuadro.
  const PXS = 110; const RATE = 75; const TRAMO = 8;
  class Deck {
    constructor(cls) {
      this.el = document.createElement('div'); this.el.className = `cerca ${cls || ''}`; this.el.setAttribute('aria-hidden', 'true'); this.tape = document.createElement('div'); this.tape.className = 'cinta'; const pin = document.createElement('i'); this.el.append(this.tape, pin);
      this.t = null; this.time = 0; this.on = false; this.tiles = new Map(); this.anim = null; this.redo = () => { this.wipe(); this.feed(); }; this.el.again = () => this.feed(); ro.observe(this.el);
    }
    wipe() { this.tape.replaceChildren(); this.tiles.clear(); }
    set(t) { this.t = t; this.time = 0; this.wipe(); if (this.anim) this.anim.cancel(); this.anim = null; if (!t) return; const d = Math.max(1, t.dur || 600) + 5; this.anim = this.tape.animate([{ transform: 'translateX(0)' }, { transform: `translateX(${-d * PXS}px)` }], { duration: d * 1000, fill: 'both' }); this.anim.pause(); this.feed(); }
    // Sigue al audio: solo corrige si se separó más de lo que se nota.
    sync(time, on) {
      this.time = time; const a = this.anim; if (!a) return; if (!on || Math.abs((a.currentTime || 0) - time * 1000) > 70) a.currentTime = time * 1000;
      if (on !== this.on) { this.on = on; if (on) a.play(); else { a.pause(); a.currentTime = time * 1000; } } this.feed();
    }
    feed() {
      const w = this.el.clientWidth; const ht = this.el.clientHeight; if (!w || !this.t) return; const z = load(this.t, 'zoom', this.redo); const d = z || load(this.t, 'wave', this.redo); const rate = z ? RATE : 1000 / (this.t.dur || 200);
      const src = `${z ? 'z' : 'w'}${ht}`; if (src !== this.src) { this.src = src; this.wipe(); } if (!d) return;
      const a = Math.max(0, Math.floor((this.time - w / 3 / PXS) / TRAMO)); const b = Math.min(Math.floor(d.length / 3 / rate / TRAMO), Math.floor((this.time + (w * 2) / 3 / PXS) / TRAMO) + 1);
      for (const [i, c] of this.tiles) if (i < a - 1 || i > b + 1) { c.remove(); this.tiles.delete(i); }
      for (let i = a; i <= b; i++) if (!this.tiles.has(i)) { const c = this.draw(d, rate, i, ht, !z); this.tiles.set(i, c); this.tape.append(c); }
    }
    draw(d, rate, i, ht, soft) {
      const q = Math.min(2, window.devicePixelRatio || 1); const W0 = TRAMO * PXS; const c = document.createElement('canvas'); c.width = Math.round(W0 * q); c.height = Math.round(ht * q); c.style.left = `${i * W0}px`; c.style.width = `${W0}px`; const x = c.getContext('2d'); x.scale(q, q); if (soft) x.globalAlpha = 0.45;
      const n = d.length / 3; const from = Math.floor(i * TRAMO * rate); const to = Math.min(n, Math.ceil((i + 1) * TRAMO * rate)); const bw = Math.max(1.1, PXS / rate - 0.35);
      for (const [col, k, f] of [[pal.low, 0, 0.96], [pal.mid, 1, 0.72], [pal.high, 2, 0.42]]) { x.fillStyle = col; x.beginPath(); for (let p = from; p < to; p++) { const y = Math.max(1, (d[p * 3 + k] / 255) ** 1.15 * f * ht); x.rect((p / rate - i * TRAMO) * PXS, (ht - y) / 2, bw, y); } x.fill(); }
      return c;
    }
  }
  // La noche entera: cada canción ocupa lo que dura y toma el color de su intensidad.
  function night(c) {
    const { segs, big } = c.onda; const total = segs.reduce((a, s) => a + s.d, 0); const [x, w, ht] = fit(c); if (!total) { flat(x, w, ht); return; }
    let u = 0; for (const s of segs) { s.a = u / total; u += s.d; s.b = u / total; }
    const live = segs.find((g) => g.t && pos(g.t.id) >= 0); const all = (x2) => {
      let i = 0; const at = (v) => { if (v < segs[i].a) i = 0; while (i < segs.length - 1 && v >= segs[i].b) i++; return segs[i]; };
      const again = c.redo || (c.redo = () => { if (c.wait) return; c.wait = true; requestAnimationFrame(() => { c.wait = false; c.stale = true; paint(c); }); });
      bars(x2, w, ht, big ? 6 : 4, big ? 3.5 : 2.2, (a, b) => { const s = at(a); if (!s.t) return 0; const d = load(track(s.t), 'wave', again); const k = 1 / (s.b - s.a); const v = d ? near(d, (a - s.a) * k, (b - s.a) * k, 3) ** 1.4 : 0.3; return v * (0.3 + 0.7 * ((s.t.energy || 2) / 6)); }, (a) => { const s = at(a); return s.t ? pal.e[s.t.energy] : pal.off; });
    };
    if (!live) { c.kept = null; all(x); return; }
    if (c.stale) { c.kept = null; c.stale = false; } const [base] = keep(c, `${ver}/${c.width}x${c.height}`, w, ht, [all]); x.drawImage(base, 0, 0, w, ht);
    for (const s of segs) if (s.t) { const p = pos(s.t.id); if (p >= 0) { x.fillStyle = pal.line; x.fillRect((s.a + (s.b - s.a) * p) * w - 1, 0, 2, ht); } }
  }
  function paint(c) { if (!c.isConnected || !c.clientWidth) return; if (c.onda.segs) night(c); else song(c); }
  const ro = new ResizeObserver((l) => l.forEach((e) => (e.target.onda ? paint(e.target) : e.target.again && e.target.again())));
  const make = (o, cls) => { const c = document.createElement('canvas'); c.className = `onda ${cls || ''}`; c.setAttribute('aria-hidden', 'true'); c.onda = o; if (o.t) c.dataset.id = o.t.id; ro.observe(c); return c; };
  return {
    palette, load, make, deck: (cls) => { const d = new Deck(cls); decks.push(d); return d; }, use: (p, t) => { pos = p; track = t; }, clear: () => cache.clear(),
    refresh: (id) => { document.querySelectorAll('canvas.onda').forEach((c) => { if (c.dataset.id === id || (c.onda.segs && c.onda.segs.some((s) => s.t && s.t.id === id))) paint(c); }); },
  };
})();
