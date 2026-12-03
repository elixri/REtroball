'use strict';
/* RETROBALL desktop - folder layout and file-name rules (plain Node, no Electron: also used by the tests).
   Everything the game writes on your PC lives in one folder (Documents\RETROBALL by default, or %RETROBALL_HOME%):
     Saves\   save files (.ini)      Mods\   mod files (.js)      Data\   data packs (.txt)
   The app also ships its own mods/ and data/ (the ones from the repository); a file in your folder with the
   same name wins over the built-in one. */
const path = require('path');
const fs = require('fs');
const os = require('os');

function userRoot(documentsDir) {
  if (process.env.RETROBALL_HOME) return path.resolve(process.env.RETROBALL_HOME);
  return path.join(documentsDir || path.join(os.homedir(), 'Documents'), 'RETROBALL');
}
function layout(root) {
  return { root: root, saves: path.join(root, 'Saves'), mods: path.join(root, 'Mods'), data: path.join(root, 'Data') };
}
const README_TXT = [
  'RETROBALL - your files', '',
  'Saves\\   save files (.ini). RETROBALL autosave.ini is written by the game after every save;',
  '         the start screen lists every file here - LOAD picks one, and "Save a copy" makes a named one.',
  'Mods\\    mod files (.js), same format as the built-in mods. Drop a file in, restart the game.',
  'Data\\    data packs (.txt) that replace the game\'s own text files (Teams.txt, Names_*.txt, ...).',
  '', 'Delete a file here to remove it from the game. Keep this folder as your backup.', ''
].join('\r\n');
function ensure(l) {
  [l.root, l.saves, l.mods, l.data].forEach(function (d) { try { fs.mkdirSync(d, { recursive: true }); } catch (e) {} });
  try { const r = path.join(l.root, 'README.txt'); if (!fs.existsSync(r)) fs.writeFileSync(r, README_TXT, 'utf8'); } catch (e) {}
  return l;
}
/* A file name the app accepts: plain characters, no path separators, no "..", one of the allowed extensions.
   Anything else is rejected (never silently rewritten into a different name). */
const NAME_RE = /^[A-Za-z0-9][A-Za-z0-9 _().,'&#!+\[\]-]{0,79}$/;
function safeName(name, exts) {
  if (typeof name !== 'string') return null;
  var n = name.trim();
  if (!n || /[\\/:*?"<>|\x00-\x1f]/.test(n) || n.indexOf('..') >= 0 || !NAME_RE.test(n)) return null;
  var ext = path.extname(n).toLowerCase();
  if (exts && exts.indexOf(ext) < 0) return null;
  return n;
}
/* "retroball-save-2026-12-03 (1).ini" style unique name when a name is taken */
function uniqueName(dir, name) {
  var ext = path.extname(name), base = path.basename(name, ext), n = name, i = 1;
  while (fs.existsSync(path.join(dir, n))) { n = base + ' (' + i + ')' + ext; i++; }
  return n;
}
module.exports = { userRoot: userRoot, layout: layout, ensure: ensure, safeName: safeName, uniqueName: uniqueName };
