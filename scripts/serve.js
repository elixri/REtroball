#!/usr/bin/env node
/* Zero-dependency static server for RETROBALL.
   - gzip for text assets (the GameMaker runtime is ~4 MB raw, ~1 MB gzipped)
   - Cache-Control: no-cache + ETag: the browser may keep files but must revalidate, so
     reloads get cheap 304s (first load ~3 MB gz, reloads ~0) and nothing stale is ever served
   - correct MIME types for .js/.ogg/.txt (GameMaker loads all of them)
   Usage: node scripts/serve.js   (PORT env overrides 8000) */
'use strict';
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const ROOT = path.resolve(__dirname, '..');
const PORT = parseInt(process.env.PORT || '8000', 10);
const MIME = {
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css; charset=utf-8',
  '.json': 'application/json', '.txt': 'text/plain; charset=utf-8', '.svg': 'image/svg+xml',
  '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.ico': 'image/x-icon',
  '.webp': 'image/webp', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.m4a': 'audio/mp4',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.txt', '.svg']);
const gzCache = new Map(); // file -> { mtime, buffer }

function gzipBuffer(filePath, mtime, cb) {
  const hit = gzCache.get(filePath);
  if (hit && hit.mtime === mtime) return cb(hit.buffer);
  const chunks = [];
  fs.createReadStream(filePath).pipe(zlib.createGzip({ level: 6 }))
    .on('data', (c) => chunks.push(c))
    .on('end', () => {
      const buffer = Buffer.concat(chunks);
      if (buffer.length > 0) gzCache.set(filePath, { mtime, buffer });
      cb(buffer);
    })
    .on('error', cb);
}

/* Build stamp injected into index.html (?v=__BUILD__ on the script tags). Changes on every server
   start, so hosted previews / proxies that cache by URL can never serve a stale mod-menu.js or
   game bundle after an update. */
const BUILD = 'b' + Date.now().toString(36);

/* Open mod platform: every mods/*.js is listed into index.html (in file-name order) and loaded
   after mod-menu.js. Prefix a file name with 00-, 10- ... to control the order. */
const MODS_DIR = path.join(ROOT, 'mods');
/* Data packs: every data/*.txt replaces the game's own text file of that name (Teams.txt, uniforms_*.txt,
   Schedule17.txt, Names_*.txt, Colleges.txt, Language*.txt, ...) - fetched by the page into Jax.data. */
const DATA_DIR = path.join(ROOT, 'data');
function dataFiles() {
  let names = [];
  try { names = fs.readdirSync(DATA_DIR).filter((f) => /^[^._].*\.txt$/i.test(f)).sort(); } catch (e) { /* no data folder */ }
  const out = names.map((f) => JSON.stringify(f) + ':"/data/' + encodeURIComponent(f) + '?v=' + BUILD + '"').join(',');
  return out ? '{' + out + '}' : '{}';
}
function modScripts() {
  let names = [];
  try { names = fs.readdirSync(MODS_DIR).filter((f) => /^[^._].*\.js$/i.test(f)).sort(); } catch (e) { /* no mods folder */ }
  return names.map((f) => '"/mods/' + encodeURIComponent(f) + '?v=' + BUILD + '"').join(',');
}

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    if (urlPath === '/index.html') {
      const mods = modScripts();
      const buf = Buffer.from(fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8')
        .replace(/__BUILD__/g, BUILD)
        .replace('__MODS_LIST__', 'window.JAX_MODS=[' + mods + '];')
        .replace('__DATA_LIST__', 'window.JAX_DATA=' + dataFiles() + ';'));
      const headers = {
        'Content-Type': 'text/html; charset=utf-8',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'Vary': 'Accept-Encoding',
        'ETag': '"' + BUILD + '"',
      };
      const gzip = /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (gzip) headers['Content-Encoding'] = 'gzip';
      if (req.headers['if-none-match'] === headers['ETag']) { res.writeHead(304, headers); return res.end(); }
      res.writeHead(200, headers);
      if (req.method === 'HEAD') return res.end();
      res.end(gzip ? zlib.gzipSync(buf) : buf);
      console.log(`${new Date().toISOString()} ${req.method} /index.html ${BUILD}${gzip ? ' (gzip)' : ''} mods=${mods ? mods.split(',').length : 0}`);
      return;
    }
    const filePath = path.normalize(path.join(ROOT, urlPath));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found: ' + urlPath); }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        'Access-Control-Allow-Origin': '*',
        'Vary': 'Accept-Encoding',
        'ETag': '"' + st.size.toString(16) + '-' + Math.floor(st.mtimeMs).toString(16) + '"',
      };
      const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (gzip) headers['Content-Encoding'] = 'gzip';
      if (req.headers['if-none-match'] === headers['ETag']) {
        res.writeHead(304, headers); res.end();
        console.log(`${new Date().toISOString()} ${req.method} ${urlPath} 304`);
        return;
      }
      if (req.method === 'HEAD') { res.writeHead(200, headers); return res.end(); }
      const send = (body) => { res.writeHead(200, headers); res.end(body); };
      if (gzip) {
        gzipBuffer(filePath, st.mtimeMs, (bufOrErr) => {
          if (Buffer.isBuffer(bufOrErr)) return send(bufOrErr);
          res.writeHead(500); res.end('Server error');
        });
      } else {
        res.writeHead(200, headers);
        fs.createReadStream(filePath).on('error', () => res.destroy()).pipe(res);
      }
      console.log(`${new Date().toISOString()} ${req.method} ${urlPath} ${gzip ? '(gzip)' : ''}`);
    });
  } catch (e) {
    res.writeHead(500); res.end('Server error');
  }
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`RETROBALL serving ${ROOT}  build ${BUILD}`);
  console.log(`  local:  http://localhost:${PORT}`);
  console.log(`  (gzip on, no caching — Ctrl+C to stop)`);
});
