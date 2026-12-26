'use strict';
const { contextBridge, ipcRenderer } = require('electron');
const CH = ['tracks', 'gone', 'job', 'settings', 'events'];
contextBridge.exposeInMainWorld('mix', {
  call: async (name, ...args) => { const r = await ipcRenderer.invoke('api', name, ...args); if (r.error) throw new Error(r.error); return r.ok; },
  on: (ch, fn) => { if (CH.includes(ch)) ipcRenderer.on(ch, (_e, x) => fn(x)); },
});
