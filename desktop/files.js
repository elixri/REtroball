'use strict';
/* RETROBALL desktop - save / mod / data file access for the folders in Documents\RETROBALL (plain Node).
   Used by the Electron main process; the renderer talks to it through preload.js (window.RBDesktop). */
const path = require('path');
const fs = require('fs');
const paths = require('./paths');

const AUTOSAVE_NAME = 'RETROBALL autosave.ini';
const BACKUP_NAME = 'RETROBALL autosave - previous.ini';

function atomicWrite(file, text) {
  var tmp = file + '.tmp-' + process.pid + '-' + Date.now();
  fs.writeFileSync(tmp, text, 'utf8');
  fs.renameSync(tmp, file);
}
function readText(file) { return fs.readFileSync(file, 'utf8'); }

/* "Miami · Y1 W18" from the save text (myteam_id -> Teams.txt name, year, week); falls back to "". */
function teamNames(gameDir) {
  var map = {};
  try {
    var rows = readText(path.join(gameDir, 'Teams.txt')).split(/\r?\n/);
    var head = (rows.shift() || '').split('\t'), ui = head.indexOf('uid'), ni = head.indexOf('name');
    rows.forEach(function (r) { var c = r.split('\t'); if (ui >= 0 && ni >= 0 && c[ui]) map[String(c[ui]).trim()] = String(c[ni] || '').trim(); });
  } catch (e) {}
  return map;
}
function saveLabel(text, names) {
  if (!text) return '';
  var get = function (k) { var m = text.match(new RegExp('^' + k + '="?([^"\\r\\n]*)"?', 'm')); return m ? m[1].trim() : ''; };
  var team = names[get('myteam_id')] || '', year = get('year'), week = get('week');
  var out = [];
  if (team) out.push(team);
  if (year) out.push('Y' + year + (week ? ' W' + week : ''));
  return out.join(' · ');
}

function listSaves(l, gameDir) {
  var names = teamNames(gameDir), out = [];
  fs.readdirSync(l.saves).forEach(function (f) {
    if (!/^[^._].*\.(ini|txt|json)$/i.test(f)) return;
    var file = path.join(l.saves, f);
    try {
      var st = fs.statSync(file); if (!st.isFile()) return;
      var text = '', item = { name: f, size: st.size, mtime: st.mtimeMs, label: '', autosave: f === AUTOSAVE_NAME, backup: f === BACKUP_NAME };
      try { text = readText(file); } catch (e) {}
      item.label = saveLabel(text, names);
      out.push(item);
    } catch (e) {}
  });
  out.sort(function (a, b) {
    if (a.autosave !== b.autosave) return a.autosave ? -1 : 1; /* the autosave first */
    if (b.mtime !== a.mtime) return b.mtime - a.mtime; /* then newest first */
    return a.name < b.name ? -1 : a.name > b.name ? 1 : 0;
  });
  return out;
}
function readSave(l, name) { var n = paths.safeName(name, ['.ini', '.txt', '.json']); if (!n) return null; try { return readText(path.join(l.saves, n)); } catch (e) { return null; } }
function writeSave(l, name, text) {
  var n = paths.safeName(name, ['.ini', '.txt', '.json']); if (!n) return { ok: false, error: 'BAD NAME' };
  try { atomicWrite(path.join(l.saves, n), String(text || '')); return { ok: true, name: n }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
/* the autosave: into the file the player loaded (name), else RETROBALL autosave.ini - and the previous
   version of that default file is kept as a one-step backup */
function autosave(l, text, name) {
  if (!text || String(text).length < 20) return { ok: false, error: 'EMPTY SAVE' };
  if (name) { if (!paths.safeName(name, ['.ini', '.txt', '.json'])) return { ok: false, error: 'BAD NAME' }; return writeSave(l, name, text); }
  var file = path.join(l.saves, AUTOSAVE_NAME), prev = path.join(l.saves, BACKUP_NAME);
  try {
    if (fs.existsSync(file)) { try { fs.copyFileSync(file, prev); } catch (e) {} }
    atomicWrite(file, String(text || ''));
    return { ok: true, name: AUTOSAVE_NAME };
  } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
function deleteSave(l, name) { var n = paths.safeName(name, ['.ini', '.txt', '.json']); if (!n) return false; try { fs.unlinkSync(path.join(l.saves, n)); return true; } catch (e) { return false; } }
function saveCopy(l, name, text) {
  if (!text || String(text).length < 20) return { ok: false, error: 'NO GAME SAVE YET' };
  var n = paths.safeName(name && String(name).trim() ? (String(name).trim().toLowerCase().match(/\.(ini|txt|json)$/) ? name : name + '.ini') : '', ['.ini', '.txt', '.json']);
  if (!n) return { ok: false, error: 'NAME: LETTERS, NUMBERS, SPACE AND ( ) . , \' & # ! + - ONLY' };
  n = paths.uniqueName(l.saves, n);
  return writeSave(l, n, text);
}
function listMods(l, appRoot) {
  var out = [];
  [[l.mods, 'folder'], [path.join(appRoot, 'mods'), 'built-in']].forEach(function (pair) {
    try {
      fs.readdirSync(pair[0]).forEach(function (f) {
        if (!/^[^._].*\.js$/i.test(f)) return;
        if (out.some(function (m) { return m.name === f; })) return; /* your folder wins over the built-in one */
        out.push({ name: f, from: pair[1] });
      });
    } catch (e) {}
  });
  return out.sort(function (a, b) { return a.name < b.name ? -1 : a.name > b.name ? 1 : 0; });
}
function installMod(l, name, src) {
  var n = paths.safeName(name, ['.js']); if (!n) return { ok: false, error: 'BAD NAME' };
  try { atomicWrite(path.join(l.mods, n), String(src || '')); return { ok: true, name: n }; } catch (e) { return { ok: false, error: String(e && e.message || e) }; }
}
function removeMod(l, name) { var n = paths.safeName(name, ['.js']); if (!n) return false; try { fs.unlinkSync(path.join(l.mods, n)); return true; } catch (e) { return false; } }
module.exports = {
  AUTOSAVE_NAME: AUTOSAVE_NAME, BACKUP_NAME: BACKUP_NAME,
  listSaves: listSaves, readSave: readSave, writeSave: writeSave, autosave: autosave, deleteSave: deleteSave, saveCopy: saveCopy,
  listMods: listMods, installMod: installMod, removeMod: removeMod, saveLabel: saveLabel, teamNames: teamNames
};
