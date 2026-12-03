'use strict';
/* RETROBALL desktop - Electron main process.
   Loads the game (index.html?local: the bundled html5game/ instead of the CDN) over the private app://retroball
   scheme, and gives the page file access to ONE folder only: Documents\RETROBALL (Saves / Mods / Data).
   Run:  npm run desktop        Build: npm run dist:win   (see README.md, "Desktop app") */
const { app, BrowserWindow, protocol, ipcMain, shell, dialog } = require('electron');
const path = require('path');
const fs = require('fs');
const paths = require('./paths');
const files = require('./files');
const server = require('./server');

const APP_ROOT = path.resolve(__dirname, '..'); /* dev: the repository; packaged: resources/app */
/* the game runtime: the repository's html5game/ when running from source, resources/html5game in the packaged
   app (electron-builder copies it as extraResources, so the git-ignored folder is always in the build) */
const RES_DIR = process.resourcesPath || ''; /* Electron only: the resources folder of the installed app */
const GAME_DIR = RES_DIR && fs.existsSync(path.join(RES_DIR, 'html5game', 'RetroBowl.js')) ? path.join(RES_DIR, 'html5game') : path.join(APP_ROOT, 'html5game');
const OPTS = { html5game: GAME_DIR };
const SCHEME = 'app', HOST = 'retroball';
const BUILD = 'd' + Date.now().toString(36);
let user = null, win = null;

/* app:// must behave like a normal secure web origin (XHR / fetch / localStorage / workers) */
protocol.registerSchemesAsPrivileged([{ scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, corsEnabled: true, stream: true } }]);

function userLayout() {
  if (!user) user = paths.ensure(paths.layout(paths.userRoot(app.getPath('documents'))));
  return user;
}
function safeArgs(args, count) { return Array.isArray(args) ? args.slice(0, count) : []; }
/* every handler answers { ok: false, error } instead of throwing, whatever the page sends */
function guard(fallback, fn) {
  return function () { try { return fn.apply(this, arguments); } catch (e) { return typeof fallback === 'function' ? fallback(e) : fallback; } };
}
const FAIL = function (e) { return { ok: false, error: 'BAD REQUEST' }; };

function registerIpc() {
  ipcMain.handle('rb:paths', guard(null, function () { var l = userLayout(); return { root: l.root, saves: l.saves, mods: l.mods, data: l.data }; }));
  ipcMain.handle('rb:version', guard(null, function () { return { app: app.getVersion(), electron: process.versions.electron }; }));
  ipcMain.handle('rb:saves:list', guard([], function () { return files.listSaves(userLayout(), GAME_DIR); }));
  ipcMain.handle('rb:saves:read', guard(null, function (ev, name) { return files.readSave(userLayout(), String(name)); }));
  ipcMain.handle('rb:saves:copy', guard(FAIL, function (ev, name, text) {
    var a = safeArgs([name, text], 2);
    return files.saveCopy(userLayout(), String(a[0] || ''), typeof a[1] === 'string' ? a[1] : '');
  }));
  ipcMain.handle('rb:saves:delete', guard(false, function (ev, name) { return files.deleteSave(userLayout(), String(name)); }));
  ipcMain.handle('rb:saves:autosave', guard(FAIL, function (ev, name, text) {
    var a = safeArgs([name, text], 2);
    return files.autosave(userLayout(), typeof a[1] === 'string' ? a[1] : '', typeof a[0] === 'string' ? a[0] : '');
  }));
  ipcMain.handle('rb:mods:list', guard([], function () { return files.listMods(userLayout(), APP_ROOT); }));
  ipcMain.handle('rb:mods:install', guard(FAIL, function (ev, name, src) {
    var a = safeArgs([name, src], 2);
    return files.installMod(userLayout(), String(a[0] || ''), typeof a[1] === 'string' ? a[1] : '');
  }));
  ipcMain.handle('rb:mods:remove', guard(false, function (ev, name) { return files.removeMod(userLayout(), String(name)); }));
  ipcMain.handle('rb:open', guard('', function (ev, which) {
    var l = userLayout(), dir = which === 'mods' ? l.mods : which === 'data' ? l.data : which === 'root' ? l.root : l.saves;
    try { fs.mkdirSync(dir, { recursive: true }); } catch (e) {}
    return shell.openPath(dir);
  }));
}
function registerProtocol() {
  protocol.handle(SCHEME, async function (request) {
    var url;
    try { url = new URL(request.url); } catch (e) { return new Response('bad url', { status: 400 }); }
    if (url.host !== HOST) return new Response('not found', { status: 404 });
    if (request.method !== 'GET' && request.method !== 'HEAD') return new Response('method not allowed', { status: 405 });
    var headers = { 'Cache-Control': 'no-cache', 'Access-Control-Allow-Origin': '*' };
    try {
      if (url.pathname === '/index.html' || url.pathname === '/') {
        var built = server.buildIndex(APP_ROOT, userLayout(), BUILD);
        headers['Content-Type'] = MIME_HTML;
        return new Response(request.method === 'HEAD' ? null : built.html, { status: 200, headers: headers });
      }
      var r = server.resolve(APP_ROOT, userLayout(), url.pathname, OPTS);
      if (!r) return new Response('Not found: ' + url.pathname, { status: 404, headers: { 'Content-Type': 'text/plain' } });
      headers['Content-Type'] = r.mime;
      var body = request.method === 'HEAD' ? null : fs.readFileSync(r.file);
      return new Response(body, { status: 200, headers: headers });
    } catch (e) {
      return new Response('Server error', { status: 500 });
    }
  });
}
const MIME_HTML = server.MIME['.html'];

function createWindow() {
  if (!fs.existsSync(path.join(GAME_DIR, 'RetroBowl.js'))) {
    dialog.showErrorBox('RETROBALL - game files missing', 'The game runtime was not found in ' + GAME_DIR + '\n\nRun "npm run setup" in the RETROBALL folder first (it downloads html5game/), then start again.');
    app.quit(); return;
  }
  win = new BrowserWindow({
    width: 1280, height: 720, minWidth: 480, minHeight: 270, title: 'RETROBALL', autoHideMenuBar: true, backgroundColor: '#000000',
    icon: fs.existsSync(path.join(__dirname, 'icon.png')) ? path.join(__dirname, 'icon.png') : undefined,
    webPreferences: { preload: path.join(__dirname, 'preload.js'), contextIsolation: true, nodeIntegration: false, sandbox: true, spellcheck: false }
  });
  win.setMenuBarVisibility(false);
  win.loadURL(SCHEME + '://' + HOST + '/index.html?local'); /* ?local = the bundled game files, never the CDN */
  win.webContents.setWindowOpenHandler(function (d) { if (/^https?:/i.test(d.url)) shell.openExternal(d.url); return { action: 'deny' }; });
  win.webContents.on('will-navigate', function (e, u) { if (!u.startsWith(SCHEME + '://' + HOST + '/')) { e.preventDefault(); if (/^https?:/i.test(u)) shell.openExternal(u); } });
  /* the game's "save as file" buttons download a file: ask where to put it (default: the Saves folder) */
  win.webContents.session.on('will-download', function (e, item) {
    var dir = userLayout().saves;
    var opts = { title: 'Save Retro Bowl save', defaultPath: path.join(dir, item.getFilename()), filters: [{ name: 'Retro Bowl save', extensions: ['ini', 'json', 'txt'] }] };
    dialog.showSaveDialog(win, opts).then(function (r) { if (!r.canceled && r.filePath) item.setSavePath(r.filePath); else item.cancel(); });
  });
  win.on('closed', function () { win = null; });
}

const gotLock = app.requestSingleInstanceLock();
if (!gotLock) { app.quit(); } else {
  app.on('second-instance', function () { if (win) { if (win.isMinimized()) win.restore(); win.focus(); } });
  app.whenReady().then(function () {
    userLayout(); registerIpc(); registerProtocol(); createWindow();
    app.on('activate', function () { if (BrowserWindow.getAllWindows().length === 0) createWindow(); });
  });
}
app.on('window-all-closed', function () { app.quit(); });
