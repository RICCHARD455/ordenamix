'use strict';
const { contextBridge, ipcRenderer } = require('electron');
contextBridge.exposeInMainWorld('host', {
  ready: () => ipcRenderer.send('host:ready'),
  done: (id, v, e) => ipcRenderer.send('host:done', id, v, e),
  onJob: (fn) => ipcRenderer.on('host:job', (_e, j) => fn(j)),
});
