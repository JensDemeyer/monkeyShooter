'use strict';

const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const crypto = require('crypto');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
};
const COMPRESSIBLE = new Set(['.html', '.js', '.css', '.json', '.svg']);

/**
 * Kleine statische server: bestanden blijven in het geheugen (ververst zodra ze op schijf wijzigen),
 * worden één keer gecomprimeerd en gaan met een ETag de deur uit, zodat een herlaad een 304 oplevert.
 */
function createStatic(root) {
  const cache = new Map();

  async function load(file, stat) {
    const hit = cache.get(file);
    if (hit && hit.mtimeMs === stat.mtimeMs && hit.size === stat.size) return hit;
    const raw = await fs.promises.readFile(file);
    const ext = path.extname(file);
    const entry = {
      mtimeMs: stat.mtimeMs,
      size: stat.size,
      raw,
      gz: COMPRESSIBLE.has(ext) && raw.length > 800 ? zlib.gzipSync(raw, { level: 9 }) : null,
      etag: `"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"`,
      type: MIME[ext] || 'application/octet-stream',
    };
    cache.set(file, entry);
    return entry;
  }

  return async function serve(req, res, urlPath) {
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405, { Allow: 'GET, HEAD' }).end();
      return;
    }
    let file = path.normalize(path.join(root, urlPath));
    if (file !== root && !file.startsWith(root + path.sep)) {
      res.writeHead(403).end('Forbidden');
      return;
    }
    let entry = null;
    try {
      let stat = await fs.promises.stat(file);
      if (stat.isDirectory()) {
        if (!urlPath.endsWith('/')) {
          res.writeHead(301, { Location: `${urlPath}/` }).end();
          return;
        }
        file = path.join(file, 'index.html');
        stat = await fs.promises.stat(file);
      }
      if (stat.isFile()) entry = await load(file, stat);
    } catch {
      entry = null;
    }
    if (!entry) {
      res.writeHead(404, { 'Content-Type': 'text/plain; charset=utf-8' }).end('Niet gevonden');
      return;
    }
    const headers = { 'Content-Type': entry.type, 'Cache-Control': 'no-cache', ETag: entry.etag, Vary: 'Accept-Encoding' };
    if (req.headers['if-none-match'] === entry.etag) {
      res.writeHead(304, headers).end();
      return;
    }
    let body = entry.raw;
    if (entry.gz && /\bgzip\b/.test(req.headers['accept-encoding'] || '')) {
      body = entry.gz;
      headers['Content-Encoding'] = 'gzip';
    }
    headers['Content-Length'] = body.length;
    res.writeHead(200, headers);
    res.end(req.method === 'HEAD' ? undefined : body);
  };
}

module.exports = { createStatic };
