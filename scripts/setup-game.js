#!/usr/bin/env node
/* Cross-platform setup: downloads the Retro Bowl game runtime (New Star Games' compiled
   GameMaker HTML5 build, as repackaged by https://github.com/8bitCAP/Retro-Bowl "Retro Bowl
   Plus", ~v1.5.57 web build) into ./html5game/, which is git-ignored. Uses only Node built-ins
   and the GitHub API, so it works on Windows / macOS / Linux without bash, curl or tar.
   Usage: npm run setup   (or: node scripts/setup-game.js). Optional: set GITHUB_TOKEN to
   avoid the anonymous API rate limit (60 requests/hour; one run needs ~35). */
'use strict';
const https = require('https');
const fs = require('fs');
const path = require('path');
const tls = require('tls');

/* Trust Node's built-in roots plus the OS certificate bundle (corporate proxies, sandboxed
   environments and some Linux distros ship CAs Node doesn't know about). */
const SYSTEM_CA_BUNDLES = ['/etc/ssl/certs/ca-certificates.crt', '/etc/pki/tls/certs/ca-bundle.crt', '/etc/ssl/cert.pem', '/usr/local/share/ca-certificates/ca-certificates.crt'];
const CA = tls.rootCertificates.slice();
for (const file of SYSTEM_CA_BUNDLES) {
  try { CA.push(fs.readFileSync(file, 'utf8')); break; } catch (e) { /* not present */ }
}

const OWNER = '8bitCAP';
const REPO = 'Retro-Bowl';
const REF = 'main';
const SRC_DIR = 'rb/html5game';   // where the runtime lives upstream
const DIR = 'html5game';          // where we put it (index.html loads html5game/RetroBowl.js)
const ROOT = path.resolve(__dirname, '..');
const DEST = path.join(ROOT, DIR);

function get(url, opts) {
  opts = opts || {};
  return new Promise((resolve, reject) => {
    const headers = {
      'User-Agent': 'retroball-setup',
      'Accept': opts.raw ? 'application/vnd.github.raw' : 'application/vnd.github+json',
    };
    if (process.env.GITHUB_TOKEN) headers.Authorization = 'Bearer ' + process.env.GITHUB_TOKEN;
    const req = https.get(url, { headers, ca: CA }, (res) => {
      if (res.statusCode >= 300 && res.statusCode < 400 && res.headers.location) {
        res.resume();
        return get(res.headers.location, opts).then(resolve, reject);
      }
      if (res.statusCode !== 200) {
        res.resume();
        let msg = 'HTTP ' + res.statusCode + ' for ' + url;
        if (res.statusCode === 403 || res.statusCode === 429) {
          msg += '\n  GitHub API rate limit reached. Wait an hour, or set GITHUB_TOKEN (Settings > Developer settings > Personal access tokens) and retry.';
        }
        return reject(new Error(msg));
      }
      const chunks = [];
      res.on('data', (c) => chunks.push(c));
      res.on('end', () => {
        const buf = Buffer.concat(chunks);
        if (opts.raw) {
          const type = String(res.headers['content-type'] || '');
          if (/json/.test(type)) { // API returned JSON envelope despite raw Accept: decode base64 body
            try { return resolve(Buffer.from(JSON.parse(buf.toString('utf8')).content, 'base64')); } catch (e) { return reject(e); }
          }
          return resolve(buf);
        }
        try { resolve(JSON.parse(buf.toString('utf8'))); } catch (e) { reject(e); }
      });
    });
    req.on('error', reject);
  });
}

async function main() {
  if (fs.existsSync(path.join(DEST, 'RetroBowl.js'))) {
    console.log(DIR + '/ already present — nothing to do.');
    return;
  }
  console.log('Downloading ' + OWNER + '/' + REPO + '@' + REF + ':' + SRC_DIR + '/ from GitHub ...');
  const tree = await get('https://api.github.com/repos/' + OWNER + '/' + REPO + '/git/trees/' + REF + '?recursive=1');
  const files = tree.tree.filter((e) => e.type === 'blob' && e.path.indexOf(SRC_DIR + '/') === 0);
  if (!files.length) throw new Error('No ' + DIR + '/ files found upstream.');
  fs.mkdirSync(DEST, { recursive: true });
  let total = 0;
  for (const f of files) {
    const data = await get('https://api.github.com/repos/' + OWNER + '/' + REPO + '/git/blobs/' + f.sha, { raw: true });
    const out = path.join(DEST, f.path.slice(SRC_DIR.length + 1));
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, data);
    total += data.length;
    console.log('  ' + f.path + '  (' + (data.length / 1024).toFixed(0) + ' KB)');
  }
  // Upstream's bundle ends with a stray `cpd;` statement (ReferenceError). Remove it; the
  // player-speed patch that followed it lives in mod-menu.js instead.
  const bundle = path.join(DEST, 'RetroBowl.js');
  let src = fs.readFileSync(bundle, 'utf8');
  if (/\ncpd;\n/.test(src)) {
    fs.writeFileSync(bundle, src.replace(/\ncpd;\n/, '\n;\n'));
    console.log('  stripped stray "cpd;" line from RetroBowl.js');
  }
  console.log('Done: ' + files.length + ' files, ' + (total / 1024 / 1024).toFixed(1) + ' MB in ' + DIR + '/. Now run: npm start');
}

main().catch((e) => { console.error('setup failed: ' + e.message); process.exit(1); });
