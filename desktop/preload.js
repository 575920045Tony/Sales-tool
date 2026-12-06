'use strict';

/* 预加载桥：把渲染进程的存储请求转发到主进程，落到 EXE 同级的真实本地文件。
   页面侧通过 window.bxfs 访问；浏览器直开时该对象不存在，自动回退 IndexedDB。 */
const { contextBridge, ipcRenderer } = require('electron');

const sync = (op, ...args) => ipcRenderer.sendSync('bx:sync', op, ...args);
const asyncCall = (op, ...args) => ipcRenderer.invoke('bx:async', op, ...args);

contextBridge.exposeInMainWorld('bxfs', {
  ok: true,
  info: () => sync('info'),
  cfgGet: (key) => sync('cfgGet', key),
  cfgSet: (key, value) => asyncCall('cfgSet', key, value),
  metaGet: () => sync('metaGet'),
  metaSet: (meta) => asyncCall('metaSet', meta),
  bookList: () => sync('bookList'),
  bookGet: (id) => sync('bookGet', id),
  bookSet: (id, obj) => asyncCall('bookSet', id, obj),
  bookDel: (id) => asyncCall('bookDel', id),
  attPut: (id, base64) => asyncCall('attPut', id, base64),
  attGet: (id) => sync('attGet', id),
  attClear: () => asyncCall('attClear'),
  docList: (brand) => sync('docList', brand),
  docThumb: (brand, name) => sync('docThumb', brand, name),
  docRelink: (brand, name) => sync('docRelink', brand, name),
  docPick: (brand) => asyncCall('docPick', brand),
  imgPick: () => asyncCall('imgPick'),
  docOpen: (brand, name) => asyncCall('docOpen', brand, name)
});
