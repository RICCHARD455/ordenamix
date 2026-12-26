'use strict';
// Hilo aparte para lo pesado, así la ventana no se traba.
const { parentPort } = require('worker_threads');
const { readTags, writeTags, peekTags, readCover, audioDigest } = require('./tags');
const { findDuplicates } = require('./duplicates');

const api = {
  digest: (p) => { try { return audioDigest(p); } catch { return ''; } },
  cover: (p) => readCover(p),
  readTags: (paths) => paths.map((p) => readTags(p)),
  writeTags: ({ path, patch }) => writeTags(path, patch),
  peekTags: ({ path, keys }) => peekTags(path, keys),
  duplicates: ({ items, ignored }, progress) => findDuplicates(items, { ignored: new Set(ignored), onProgress: progress }),
};
parentPort.on('message', async ({ n, fn, arg }) => {
  try { parentPort.postMessage({ n, ok: true, v: await api[fn](arg, (p) => parentPort.postMessage({ n, p })) }); } catch (e) { parentPort.postMessage({ n, ok: false, e: String(e.message || e) }); }
});
