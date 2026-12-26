'use strict';
importScripts('dsp.js');
onmessage = ({ data }) => {
  try { postMessage({ n: data.n, v: DSP.analyze(data.pcm, data.rate) }); } catch (e) { postMessage({ n: data.n, e: String(e.message || e) }); }
};
