'use strict';
// Listas para programas de DJ: acá solo se crean archivos propios. (Lo único que corrige archivos de Serato es relink.js, con respaldo.)
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { safeName } = require('./names');

const ROOT = 'OrdenaMix';

/* ---------- Serato: archivos .crate ---------- */
const u16be = (s) => { const b = Buffer.from(s, 'utf16le'); b.swap16(); return b; };
const rec = (tag, body) => { const h = Buffer.alloc(8); h.write(tag, 0, 'latin1'); h.writeUInt32BE(body.length, 4); return Buffer.concat([h, body]); };
const COLS = ['song', 'artist', 'bpm', 'key', 'genre', 'year', 'comment', 'grouping', 'length', 'added'];

function crateBytes(paths) {
  const parts = [rec('vrsn', u16be('1.0/Serato ScratchLive Crate')),
    rec('osrt', Buffer.concat([rec('tvcn', u16be('key')), rec('brev', Buffer.from([0]))])),
    ...COLS.map((c) => rec('ovct', Buffer.concat([rec('tvcn', u16be(c)), rec('tvcw', u16be('0'))]))),
    ...paths.map((p) => rec('otrk', rec('ptrk', u16be(p))))];
  return Buffer.concat(parts);
}

const winDrive = (p) => (/^[a-zA-Z]:[\\/]/.test(p) ? p[0].toUpperCase() : '');
const seratoPath = (p) => p.replace(/^[a-zA-Z]:/, '').replace(/\\/g, '/').replace(/^\/+/, '');

// En el disco del sistema la carpeta está en Música; en los demás, en la raíz del disco.
function seratoDirs(musicDir, override) {
  const home = override || path.join(musicDir, '_Serato_');
  const sys = winDrive(musicDir) || 'C';
  return (drive) => (!drive || drive === sys ? home : `${drive}:\\_Serato_`);
}

// Primer nombre libre: «X», «X (OrdenaMix)», «X (OrdenaMix 2)»…
function freeName(base, taken) { let n = base; for (let i = 0; taken(n) && i < 99; i++) n = i ? `${base} (OrdenaMix ${i + 1})` : `${base} (OrdenaMix)`; return n; }
const keySet = (l) => new Set((l || []).map((f) => path.resolve(f).toLowerCase()));
const retire = (owned, files) => { const k = keySet(files); for (const f of owned || []) if (!k.has(path.resolve(f).toLowerCase())) { try { fs.unlinkSync(f); } catch { /* ya no estaba */ } } };

// owned: archivos que la app creó antes para esta misma lista. Sin owned se usa el prefijo propio de OrdenaMix.
function writeSerato(lists, { musicDir, override, root = ROOT, owned = null }) {
  const dirOf = seratoDirs(musicDir, override);
  const mine = keySet(owned);
  root = safeName(root.replace(/%/g, ' pct '), 40);
  if (owned) {
    // Si el usuario ya tenía una caja propia con ese nombre, no se toca: la nueva lleva otro nombre.
    const drives = new Set(lists.flatMap((l) => l.paths.filter((p) => !/^\\\\/.test(p)).map(winDrive)));
    root = freeName(root, (n) => [...drives].some((d) => { const dir = path.join(dirOf(d), 'Subcrates'); return fs.existsSync(dir) && fs.readdirSync(dir).some((f) => { const k = f.toLowerCase(); const r = n.toLowerCase(); return (k === `${r}.crate` || k.startsWith(`${r}%%`)) && !mine.has(path.resolve(dir, f).toLowerCase()); }); }));
  }
  let skipped = 0;
  const crates = new Map();
  const put = (drive, name) => { const k = drive + '|' + name; if (!crates.has(k)) crates.set(k, { drive, name, paths: [] }); return crates.get(k); };
  for (const l of lists) {
    const cut = (n) => [root, ...l.folders.map((s) => safeName(s, n).replace(/%/g, ' pct'))];
    let segs = cut(60); for (let n = 50; segs.join('%%').length > 180 && n >= 15; n -= 5) segs = cut(n);
    for (const p of l.paths) {
      if (/^\\\\/.test(p)) { skipped++; continue; } // las carpetas de red no funcionan en Serato
      const d = winDrive(p);
      for (let i = 1; i < segs.length; i++) put(d, segs.slice(0, i).join('%%'));
      put(d, segs.join('%%')).paths.push(seratoPath(p));
    }
  }
  // Primero se escriben todas las cajas nuevas; recién después se apartan las viejas.
  const fresh = []; const cleared = new Set();
  for (const c of crates.values()) {
    const dir = path.join(dirOf(c.drive), 'Subcrates'); fs.mkdirSync(dir, { recursive: true }); cleared.add(dir);
    const file = path.join(dir, `${c.name}.crate`);
    fs.writeFileSync(file + '.tmp', crateBytes([...new Set(c.paths)])); fresh.push(file);
  }
  const done = new Set(fresh.map((f) => path.resolve(f).toLowerCase()));
  const old = owned ? owned.filter((f) => fs.existsSync(f)) : [...cleared].flatMap((dir) => fs.readdirSync(dir).filter((f) => f.endsWith('.crate') && (f === `${ROOT}.crate` || f.startsWith(`${ROOT}%%`))).map((f) => path.join(dir, f)));
  // Nada que no sea propio se pisa, pase lo que pase con los nombres.
  const olds = new Set(old.map((f) => path.resolve(f).toLowerCase()));
  for (const f of fresh) if (fs.existsSync(f) && !olds.has(path.resolve(f).toLowerCase())) { for (const x of fresh) fs.rmSync(x + '.tmp', { force: true }); throw new Error(`Ya existe una caja llamada «${path.basename(f, '.crate')}» en Serato. Cambiá el nombre.`); }
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  for (const f of old) { const bak = path.join(path.dirname(path.dirname(f)), 'OrdenaMix respaldo', stamp); fs.mkdirSync(bak, { recursive: true }); fs.renameSync(f, path.join(bak, path.basename(f))); }
  for (const f of fresh) fs.renameSync(f + '.tmp', f);
  // Las cajas de un disco desconectado se recuerdan para retirarlas cuando vuelva.
  const away = (owned || []).filter((f) => !done.has(path.resolve(f).toLowerCase()) && !fs.existsSync(path.dirname(f)));
  const written = [...fresh, ...away];
  return { files: written, where: [...cleared], count: fresh.length, root, skipped };
}

/* ---------- rekordbox: XML ---------- */
const xml = (s) => String(s ?? '').replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\ufffe\uffff]/g, '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;').replace(/\n/g, ' ');
function fileLocation(p) {
  if (/^[a-zA-Z]:[\\/]/.test(p)) return 'file://localhost/' + p.replace(/\\/g, '/').split('/').map((s, i) => (i === 0 ? s : encodeURIComponent(s))).join('/');
  return 'file://localhost' + pathToFileURL(p).pathname;
}
const KIND = { '.mp3': 'MP3 File', '.m4a': 'M4A File', '.aac': 'AAC File', '.mp4': 'M4A File', '.flac': 'FLAC File', '.wav': 'WAV File', '.aif': 'AIFF File', '.aiff': 'AIFF File' };
const COLORS = ['', '0x00FF00', '0x25FDE9', '0xFFFF00', '0xFFA500', '0xFF007F', '0xFF0000'];

function tree(lists) {
  const root = { kids: new Map(), paths: [] };
  for (const l of lists) { let n = root; for (const f of l.folders) { if (!n.kids.has(f)) n.kids.set(f, { kids: new Map(), paths: [] }); n = n.kids.get(f); } n.paths.push(...l.paths); }
  return root;
}

function writeRekordbox(lists, info, outDir, version, root = ROOT, owned = null) {
  root = safeName(root, 80);
  const target = (n) => path.join(outDir, `${n} para rekordbox.xml`);
  if (owned) { const mine = keySet(owned); root = freeName(root, (n) => fs.existsSync(target(n)) && !mine.has(path.resolve(target(n)).toLowerCase())); }
  const ids = new Map(); const rows = [];
  for (const l of lists) for (const p of l.paths) {
    if (ids.has(p)) continue;
    const id = ids.size + 1; ids.set(p, id);
    const x = info(p) || {}; const ext = path.extname(p).toLowerCase();
    rows.push(`    <TRACK TrackID="${id}" Name="${xml(x.title)}" Artist="${xml(x.artist)}" Album="${xml(x.album)}" Grouping="${xml(x.grouping)}" Genre="${xml(x.sub || x.genre)}" Kind="${KIND[ext] || 'MP3 File'}" Size="${x.size || 0}" TotalTime="${Math.round(x.dur || 0)}" Year="${x.year || 0}"${x.bpm ? ` AverageBpm="${x.bpm.toFixed(2)}"` : ''} BitRate="${x.bitrate || 0}" Comments="${xml(x.comment)}" Tonality="${xml(x.musicKey)}"${x.energy ? ` Colour="${COLORS[x.energy]}"` : ''} Location="${xml(fileLocation(p))}"/>`);
  }
  const node = (name, n, ind) => {
    const pad = ' '.repeat(ind); const leaf = (nm, ps, i) => `${' '.repeat(i)}<NODE Name="${xml(nm)}" Type="1" KeyType="0" Entries="${ps.length}">\n${ps.map((p) => `${' '.repeat(i + 2)}<TRACK Key="${ids.get(p)}"/>`).join('\n')}\n${' '.repeat(i)}</NODE>`;
    const ps = [...new Set(n.paths)];
    if (!n.kids.size) return leaf(name, ps, ind);
    const kids = [...n.kids].map(([k, v]) => node(k, v, ind + 2)); if (ps.length) kids.unshift(leaf(root === ROOT ? `${name} (sueltas)` : `${name} (completa)`, ps, ind + 2));
    return `${pad}<NODE Type="0" Name="${xml(name)}" Count="${kids.length}">\n${kids.join('\n')}\n${pad}</NODE>`;
  };
  const doc = `<?xml version="1.0" encoding="UTF-8"?>\n<DJ_PLAYLISTS Version="1.0.0">\n  <PRODUCT Name="OrdenaMix" Version="${version}" Company=""/>\n  <COLLECTION Entries="${ids.size}">\n${rows.join('\n')}\n  </COLLECTION>\n  <PLAYLISTS>\n    <NODE Type="0" Name="ROOT" Count="1">\n${node(root, tree(lists), 6)}\n    </NODE>\n  </PLAYLISTS>\n</DJ_PLAYLISTS>\n`;
  fs.mkdirSync(outDir, { recursive: true });
  const file = target(root);
  fs.writeFileSync(file + '.tmp', doc, 'utf8'); fs.renameSync(file + '.tmp', file); retire(owned, [file]);
  return { files: [file], where: [outDir], count: lists.length, root };
}

/* ---------- Listas M3U8: VirtualDJ, Traktor, Mixxx, djay, Engine y cualquier otro ---------- */
function writeM3u(lists, info, outDir, { nested = true, ext = 'm3u8', root = '', owned = [] } = {}) {
  if (root) { const mine = keySet(owned); root = freeName(safeName(root, 60), (n) => { const f = path.join(outDir, `${n}.${ext}`); const d = path.join(outDir, n); return (fs.existsSync(f) && !mine.has(path.resolve(f).toLowerCase())) || (fs.existsSync(d) && ![...mine].some((x) => x.startsWith(path.resolve(d).toLowerCase() + path.sep))); }); }
  const files = []; const used = new Set();
  for (const l of lists) {
    const segs = (root ? [root, ...l.folders] : l.folders).map((s) => safeName(s, 60)); if (!segs.length) segs.push('Todo');
    const dir = nested ? path.join(outDir, ...segs.slice(0, -1)) : outDir;
    const base = nested ? segs[segs.length - 1] : safeName(segs.join(' - '), 140);
    fs.mkdirSync(dir, { recursive: true });
    let file = path.join(dir, `${base}.${ext}`); for (let i = 2; used.has(file.toLowerCase()); i++) file = path.join(dir, `${base} (${i}).${ext}`);
    used.add(file.toLowerCase());
    const body = ['#EXTM3U', ...[...new Set(l.paths)].flatMap((p) => { const x = info(p) || {}; return [`#EXTINF:${Math.round(x.dur || 0)},${`${x.artist || ''} - ${x.title || path.basename(p)}`.replace(/[\r\n]/g, ' ')}`, p]; })].join('\r\n') + '\r\n';
    fs.writeFileSync(file, (ext === 'm3u' ? '\ufeff' : '') + body, 'utf8'); files.push(file);
  }
  if (root) retire(owned, files);
  return { files, where: [outDir], count: files.length, root };
}

const APPS = {
  serato: { name: 'Serato DJ', kind: 'serato', proc: /serato dj/i, how: 'Abrí Serato: la caja «OrdenaMix» aparece a la izquierda, con las subcajas adentro. Si una canción muestra datos viejos, arrastrala al botón de volver a leer etiquetas (Files > Re-scan File Info).' },
  rekordbox: { name: 'rekordbox', kind: 'rekordbox', proc: /^rekordbox/i, how: 'En rekordbox: Preferencias > Avanzado > Base de datos > rekordbox xml > Biblioteca importada, y elegí el archivo «OrdenaMix para rekordbox.xml». Después abrí «rekordbox xml» en el árbol y arrastrá las listas a Listas de reproducción. Si no lo ves, activalo en Preferencias > Vista > Diseño.' },
  virtualdj: { name: 'VirtualDJ', kind: 'm3u', ext: 'm3u', proc: /virtualdj/i, how: 'En VirtualDJ: buscá la carpeta de las listas en el explorador, clic derecho y «Set as favorite». Las subcarpetas aparecen adentro.' },
  traktor: { name: 'Traktor', kind: 'm3u', ext: 'm3u', proc: /traktor/i, how: 'En Traktor: arrastrá las listas .m3u sobre Playlists en el árbol, o clic derecho en Playlists > Import Playlist.' },
  engine: { name: 'Engine DJ', kind: 'rekordbox', proc: /engine dj/i, how: 'En Engine DJ: Preferencias > Library > Integration, activá Rekordbox Library. Después Import > Rekordbox > Select XML y elegí «OrdenaMix para rekordbox.xml». También podés arrastrar la carpeta ordenada sobre una lista: las subcarpetas pasan a ser listas.' },
  djay: { name: 'djay Pro', kind: 'm3u', proc: /^djay/i, how: 'En djay Pro: My Files > + y elegí la carpeta ordenada. djay no tiene una importación oficial de listas, así que conviene copiar o mover y navegar por carpetas.' },
  mixxx: { name: 'Mixxx', kind: 'm3u', nested: false, proc: /mixxx/i, how: 'En Mixxx: clic derecho en Listas de reproducción > Importar lista, y elegí todas las .m3u8 juntas.' },
  otro: { name: 'Otro programa', kind: 'm3u', proc: null, how: 'Importá las listas .m3u8 desde tu programa.' },
};

function exportLists(app, lists, { info, outDir, musicDir, seratoDir, version = '1.0.0', root, owned }) {
  const a = APPS[app] || APPS.otro;
  const full = lists.filter((l) => l.paths.length);
  const res = a.kind === 'serato' ? writeSerato(full, { musicDir, override: seratoDir, root, owned }) : a.kind === 'rekordbox' ? writeRekordbox(full, info, outDir, version, root, owned) : writeM3u(full, info, outDir, { nested: a.nested, ext: a.ext, root, owned });
  return { ...res, app: a.name, how: res.root ? a.how.replace(/«OrdenaMix( para rekordbox\.xml)?»/g, (_m, x) => `«${res.root}${x || ''}»`) : a.how };
}

module.exports = { winDrive, APPS, exportLists, writeM3u, seratoDirs, crateBytes, seratoPath, fileLocation, ROOT };
