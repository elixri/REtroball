'use strict';
/* RETROBALL desktop - the app://retroball "server": builds index.html exactly like scripts/serve.js does
   (build stamp, mod list, data-pack list) and maps URL paths to files (plain Node, no Electron).
     /index.html            -> the repository's index.html with the lists injected (local game files, no CDN)
     /mods/<file>.js        -> your Mods folder first, then the built-in mods/
     /data/<file>.txt       -> your Data folder first, then the built-in data/
     mod-menu.js, /html5game/*, /saves/*, favicon   -> those files of the app folder (nothing else of the app
                              folder is served: no desktop/, scripts/, standalone/, package.json, .git ...)
   Nothing outside the app folder is served; ".." and absolute paths are rejected. */
const path = require('path');
const fs = require('fs');

const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
  '.ini': 'text/plain; charset=utf-8', '.woff': 'font/woff', '.woff2': 'font/woff2', '.ttf': 'font/ttf'
};
const MOD_RE = /^[^._].*\.js$/i, DATA_RE = /^[^._].*\.txt$/i;
/* opts.html5game: where the game runtime lives (the repository's html5game/ in dev, resources/html5game in the
   packaged app) */

function listDir(dir, re) {
  try { return fs.readdirSync(dir).filter(function (f) { return re.test(f); }).sort(); } catch (e) { return []; }
}
/* union of your folder and the built-in one; your file wins on the same name */
function union(userDir, builtinDir, re) {
  var out = listDir(userDir, re);
  listDir(builtinDir, re).forEach(function (f) { if (out.indexOf(f) < 0) out.push(f); });
  return out.sort();
}
function buildIndex(appRoot, user, build) {
  var mods = union(user.mods, path.join(appRoot, 'mods'), MOD_RE).map(function (f) { return '"/mods/' + encodeURIComponent(f) + '?v=' + build + '"'; }).join(',');
  var data = union(user.data, path.join(appRoot, 'data'), DATA_RE).map(function (f) { return JSON.stringify(f) + ':"/data/' + encodeURIComponent(f) + '?v=' + build + '"'; }).join(',');
  return {
    html: fs.readFileSync(path.join(appRoot, 'index.html'), 'utf8')
      .replace(/__BUILD__/g, build)
      .replace('__MODS_LIST__', 'window.JAX_MODS=[' + mods + '];')
      .replace('__DATA_LIST__', 'window.JAX_DATA=' + (data ? '{' + data + '}' : '{}') + ';'),
    mods: mods ? mods.split(',').length : 0, data: data ? data.split('",').length : 0
  };
}
/* -> { file, mime } or null (404) */
function resolve(appRoot, user, pathname, opts) {
  var gameDir = (opts && opts.html5game) || path.join(appRoot, 'html5game');
  var p = String(pathname || '/');
  try { p = decodeURIComponent(p); } catch (e) { return null; }
  if (p.indexOf('\\') >= 0 || p.indexOf('\0') >= 0 || p.split('/').indexOf('..') >= 0) return null;
  if (/^\/(desktop|scripts|standalone|\.git|node_modules|desktop-dist)(\/|$)/.test(p)) return null; /* not part of the game */
  var file = null;
  if (p === '/mods/' + path.basename(p) && /^\/mods\/[^/]+$/.test(p)) {
    var mf = path.basename(p);
    if (!MOD_RE.test(mf)) return null;
    var uf = path.join(user.mods, mf); file = fs.existsSync(uf) ? uf : path.join(appRoot, 'mods', mf);
  } else if (/^\/data\/[^/]+$/.test(p)) {
    var df = path.basename(p);
    if (!DATA_RE.test(df)) return null;
    var ud = path.join(user.data, df); file = fs.existsSync(ud) ? ud : path.join(appRoot, 'data', df);
  } else {
    if (p === '/') p = '/index.html';
    /* only the game's own files: the page, the mod menu, the bundled runtime, the starter save */
    if (!(p === '/index.html' || p === '/mod-menu.js' || p === '/favicon.ico' || /^\/(html5game|saves)\/.+/.test(p))) return null;
    var root = /^\/html5game\//.test(p) ? gameDir : appRoot;
    var rel = root === gameDir ? p.replace(/^\/html5game/, '') : p;
    file = path.normalize(path.join(root, rel));
    if (file !== root && file.indexOf(root + path.sep) !== 0) return null; /* stay inside its folder */
  }
  try { if (!fs.statSync(file).isFile()) return null; } catch (e) { return null; }
  return { file: file, mime: MIME[path.extname(file).toLowerCase()] || 'application/octet-stream' };
}
module.exports = { buildIndex: buildIndex, resolve: resolve, MIME: MIME, union: union };
