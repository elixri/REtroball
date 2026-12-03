'use strict';
/* RETROBALL desktop - preload: the only bridge between the game page and the files on your PC.
   Exposes window.RBDesktop (promise-based); the web code (mod-menu.js) uses it when it exists and falls back
   to the browser behaviour otherwise. No Node access is given to the page itself. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('RBDesktop', {
  isDesktop: true,
  paths: function () { return ipcRenderer.invoke('rb:paths'); },
  version: function () { return ipcRenderer.invoke('rb:version'); },
  listSaves: function () { return ipcRenderer.invoke('rb:saves:list'); },
  readSave: function (name) { return ipcRenderer.invoke('rb:saves:read', String(name)); },
  saveCopy: function (name, text) { return ipcRenderer.invoke('rb:saves:copy', String(name), String(text)); },
  deleteSave: function (name) { return ipcRenderer.invoke('rb:saves:delete', String(name)); },
  autosave: function (name, text) { return ipcRenderer.invoke('rb:saves:autosave', String(name || ''), String(text || '')); },
  listMods: function () { return ipcRenderer.invoke('rb:mods:list'); },
  installMod: function (name, src) { return ipcRenderer.invoke('rb:mods:install', String(name), String(src)); },
  removeMod: function (name) { return ipcRenderer.invoke('rb:mods:remove', String(name)); },
  openFolder: function (which) { return ipcRenderer.invoke('rb:open', String(which || 'saves')); }
});
