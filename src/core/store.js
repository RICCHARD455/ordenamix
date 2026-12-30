'use strict';
// Guarda datos en JSON de forma atómica, con una copia de respaldo por si se corta la luz.
const fs = require('fs');
const path = require('path');

class Store {
  constructor(file, def) {
    this.file = file; this.timer = null; this.data = def; this.cost = 0;
    for (const f of [file, file + '.bak']) {
      try { const d = JSON.parse(fs.readFileSync(f, 'utf8')); if (d && typeof d === 'object') { this.data = { ...def, ...d }; break; } } catch { /* se prueba el respaldo */ }
    }
  }
  // Una biblioteca enorme tarda en escribirse: cuanto más pesa, más se espacia, para no trabar la PC.
  save(delay = Math.min(90000, Math.max(1500, this.cost * 40))) { if (!this.timer) this.timer = setTimeout(() => this.flush(), delay); }
  flush() {
    clearTimeout(this.timer); this.timer = null; const t0 = Date.now();
    fs.mkdirSync(path.dirname(this.file), { recursive: true });
    const tmp = this.file + '.tmp';
    const fd = fs.openSync(tmp, 'w'); fs.writeSync(fd, JSON.stringify(this.data)); fs.fsyncSync(fd); fs.closeSync(fd);
    try { if (fs.existsSync(this.file)) fs.copyFileSync(this.file, this.file + '.bak'); } catch { /* nada */ }
    fs.renameSync(tmp, this.file); this.cost = Date.now() - t0;
  }
}

/**
 * Biblioteca: en vez de reescribir todo el archivo (100 MB o más) en cada cambio, anota solo las canciones que cambiaron
 * en «.cambios» y junta todo de vez en cuando. Repetir una anotación no hace daño, así que un corte de luz no la rompe.
 */
class Library extends Store {
  constructor(file, def, { limit = 24e6 } = {}) {
    super(file, def); this.log = file + '.cambios'; this.limit = limit; this.changed = new Set(); this.logSize = 0;
    let text = ''; try { text = fs.readFileSync(this.log, 'utf8'); } catch { /* sin cambios pendientes */ }
    for (const line of text.split('\n')) {
      if (!line) continue; let x; try { x = JSON.parse(line); } catch { continue; } // renglón cortado
      if (x.t) this.data.tracks[x.t.id] = x.t; else if (x.d) for (const id of x.d) delete this.data.tracks[id]; else if (x.m) Object.assign(this.data, x.m);
    }
    // Si quedó un renglón a medio escribir, el próximo empieza en uno nuevo.
    this.logSize = Buffer.byteLength(text); this.torn = !!text && !text.endsWith('\n');
    this.ids = new Set(Object.keys(this.data.tracks)); this.meta = this.metaText(); this.whole = !fs.existsSync(file);
  }
  metaText() { const { tracks, ...m } = this.data; return JSON.stringify(m); }
  mark(id) { this.changed.add(id); this.save(); }
  save(delay = 3000) { if (!this.timer) this.timer = setTimeout(() => this.flush(), delay); }
  flush() {
    clearTimeout(this.timer); this.timer = null;
    if (this.whole || this.logSize > this.limit) { this.compact(); return; }
    const T = this.data.tracks; const out = [];
    for (const id of this.changed) if (Object.hasOwn(T, id)) { out.push(JSON.stringify({ t: T[id] })); this.ids.add(id); }
    const gone = []; for (const id of this.ids) if (!Object.hasOwn(T, id)) gone.push(id);
    if (gone.length) { out.push(JSON.stringify({ d: gone })); for (const id of gone) this.ids.delete(id); }
    const m = this.metaText(); if (m !== this.meta) out.push(JSON.stringify({ m: JSON.parse(m) }));
    if (!out.length) return;
    const buf = Buffer.from((this.torn ? '\n' : '') + out.join('\n') + '\n'); const fd = fs.openSync(this.log, 'a');
    try { fs.writeSync(fd, buf); fs.fsyncSync(fd); } finally { fs.closeSync(fd); }
    this.torn = false; this.logSize += buf.length; this.changed.clear(); this.meta = m;
  }
  compact() {
    super.flush(); fs.rmSync(this.log, { force: true }); this.logSize = 0; this.torn = false; this.whole = false; this.changed.clear(); this.ids = new Set(Object.keys(this.data.tracks)); this.meta = this.metaText();
  }
}
module.exports = { Store, Library };
