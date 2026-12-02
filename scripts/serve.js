#!/usr/bin/env node
/* Zero-dependency static server for RETROBALL.
   - gzip for text assets (the GameMaker runtime is ~4 MB raw, ~1 MB gzipped)
   - Cache-Control: no-store so hosted previews never serve stale files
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

const server = http.createServer((req, res) => {
  let urlPath;
  try {
    urlPath = decodeURIComponent((req.url || '/').split('?')[0]);
    if (urlPath.endsWith('/')) urlPath += 'index.html';
    const filePath = path.normalize(path.join(ROOT, urlPath));
    if (!filePath.startsWith(ROOT)) { res.writeHead(403); return res.end('Forbidden'); }
    fs.stat(filePath, (err, st) => {
      if (err || !st.isFile()) { res.writeHead(404, { 'Content-Type': 'text/plain' }); return res.end('Not found: ' + urlPath); }
      const ext = path.extname(filePath).toLowerCase();
      const headers = {
        'Content-Type': MIME[ext] || 'application/octet-stream',
        'Cache-Control': 'no-store',
        'Access-Control-Allow-Origin': '*',
      };
      const gzip = COMPRESSIBLE.has(ext) && /\bgzip\b/.test(req.headers['accept-encoding'] || '');
      if (gzip) headers['Content-Encoding'] = 'gzip';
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
  console.log(`RETROBALL serving ${ROOT}`);
  console.log(`  local:  http://localhost:${PORT}`);
  console.log(`  (gzip on, no caching — Ctrl+C to stop)`);
});
