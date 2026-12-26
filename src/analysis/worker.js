'use strict';
importScripts('dsp.js', 'quality.js', 'wave.js');
onmessage = ({ data }) => {
  try {
    const ch = data.pcm; if (data.points) { postMessage({ n: data.n, v: { wave: WAVE.measure(ch, data.rate, data.points) } }); return; }
    let q = null; try { q = QUALITY.measure(ch, data.rate); } catch { q = null; }
    let mono = ch[0]; if (ch.length > 1) { mono = new Float32Array(ch[0].length); for (const c of ch) for (let i = 0; i < c.length; i++) mono[i] += c[i] / ch.length; }
    postMessage({ n: data.n, v: { ...DSP.analyze(mono, data.rate), q, wave: WAVE.measure(ch, data.rate, 1000) } });
  } catch (e) { postMessage({ n: data.n, e: String(e.message || e) }); }
};
