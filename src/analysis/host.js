'use strict';
// Ventana oculta: decodifica el audio con el motor de Chromium y lo pasa al analizador.
const RATE = 44100; // hace falta la calidad completa para detectar malas descargas
const workers = Array.from({ length: Math.max(2, Math.min(6, (navigator.hardwareConcurrency || 4) - 2)) }, () => new Worker('worker.js'));
let n = 0; const wait = new Map();
workers.forEach((w) => { w.onmessage = ({ data }) => { const p = wait.get(data.n); wait.delete(data.n); if (data.e) p.no(new Error(data.e)); else p.ok(data.v); }; });
const run = (pcm, points) => new Promise((ok, no) => { n++; wait.set(n, { ok, no }); workers[n % workers.length].postMessage({ n, pcm, points, rate: RATE }, pcm.map((c) => c.buffer)); });

// Chromium no abre AIFF: se arma un WAV con las mismas muestras.
function aiffToWav(ab) {
  const v = new DataView(ab); const id = (o) => String.fromCharCode(v.getUint8(o), v.getUint8(o + 1), v.getUint8(o + 2), v.getUint8(o + 3));
  if (id(0) !== 'FORM') return ab;
  let o = 12; let ch = 0; let bits = 0; let rate = 0; let comp = 'NONE'; let ds = 0; let dl = 0;
  while (o + 8 <= v.byteLength) {
    const k = id(o); const len = v.getUint32(o + 4); const b = o + 8;
    if (k === 'COMM') { ch = v.getUint16(b); bits = v.getUint16(b + 6); const e = v.getUint16(b + 8) & 0x7fff; rate = v.getUint32(b + 10) * 2 ** (e - 16383 - 31); if (len >= 22) comp = id(b + 18); }
    if (k === 'SSND') { ds = b + 8 + v.getUint32(b); dl = Math.min(len - 8, v.byteLength - ds); }
    o = b + len + (len & 1);
  }
  if (!ds || ![16, 24, 32].includes(bits) || !['NONE', 'twos', 'sowt'].includes(comp)) throw new Error('Formato AIFF no compatible');
  const B = bits / 8; dl -= dl % (B * ch); const out = new ArrayBuffer(44 + dl); const w = new DataView(out);
  const s = (p, t) => [...t].forEach((c, i) => w.setUint8(p + i, c.charCodeAt(0)));
  s(0, 'RIFF'); w.setUint32(4, 36 + dl, true); s(8, 'WAVEfmt '); w.setUint32(16, 16, true); w.setUint16(20, 1, true); w.setUint16(22, ch, true);
  w.setUint32(24, rate, true); w.setUint32(28, rate * ch * B, true); w.setUint16(32, ch * B, true); w.setUint16(34, bits, true); s(36, 'data'); w.setUint32(40, dl, true);
  const src = new Uint8Array(ab, ds, dl); const dst = new Uint8Array(out, 44);
  if (comp === 'sowt') dst.set(src); else for (let i = 0; i < dl; i += B) for (let j = 0; j < B; j++) dst[i + j] = src[i + B - 1 - j];
  return out;
}

async function analyze(job) {
  const res = await fetch(`media://track/${job.id}`);
  if (!res.ok) throw new Error('No se pudo abrir el archivo');
  let ab = await res.arrayBuffer();
  if (/^\.aif/.test(job.ext)) ab = aiffToWav(ab);
  let buf;
  try { buf = await new OfflineAudioContext(1, 1, RATE).decodeAudioData(ab); } catch { throw new Error('El audio está dañado o el formato no es compatible'); }
  const pcm = []; for (let c = 0; c < Math.min(2, buf.numberOfChannels); c++) pcm.push(buf.getChannelData(c).slice());
  const dur = buf.duration; buf = null;
  return { ...(await run(pcm, job.points < 0 ? Math.round(dur * 75) : job.points)), dur };
}
window.host.onJob(async (job) => {
  try { window.host.done(job.key, await analyze(job), null); } catch (e) { window.host.done(job.key, null, String(e.message || e)); }
});
window.host.ready();
