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
module.exports = { Store };
