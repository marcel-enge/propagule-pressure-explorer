/*
 * Minimal static file server for local viewing and for the browser tests.
 *
 * It serves the repository root under a path prefix, the way GitHub Pages
 * serves a project site at https://<account>.github.io/<repository>/.
 * Anything outside the prefix answers 404, so an absolute path such as
 * "/assets/app.js" in the page would fail here exactly as it would on Pages.
 *
 *   node tests/serve.mjs                    -> http://127.0.0.1:4173/pages-subdirectory/
 *   PORT=8000 BASE=/ node tests/serve.mjs   -> http://127.0.0.1:8000/
 *   GZIP=1 node tests/serve.mjs             -> text files are sent compressed to clients that accept gzip, as
 *                                              static hosts do (used by tests/measure/performance.mjs)
 *
 * No dependencies. Node.js 18 or later.
 */
import { createServer } from 'node:http';
import { gzipSync } from 'node:zlib';
import { readFile, stat } from 'node:fs/promises';
import { extname, join, normalize, resolve, sep } from 'node:path';
import { fileURLToPath } from 'node:url';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const port = Number(process.env.PORT || 4173);
const base = `/${(process.env.BASE ?? '/pages-subdirectory/').replace(/^\/+|\/+$/g, '')}/`.replace('//', '/');
const gzip = process.env.GZIP === '1';
const COMPRESSIBLE = /^(text\/|application\/json|image\/svg)/;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.csv': 'text/csv; charset=utf-8',
  '.txt': 'text/plain; charset=utf-8',
  '.md': 'text/markdown; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.woff2': 'font/woff2',
};

const server = createServer(async (request, response) => {
  const send = (status, body, type = 'text/plain; charset=utf-8') => {
    const headers = { 'Content-Type': type, 'Cache-Control': 'no-store' };
    if (gzip && status === 200 && COMPRESSIBLE.test(type) && /\bgzip\b/.test(request.headers['accept-encoding'] || '')) {
      body = gzipSync(body, { level: 6 });
      headers['Content-Encoding'] = 'gzip';
      headers.Vary = 'Accept-Encoding';
    }
    response.writeHead(status, headers);
    response.end(request.method === 'HEAD' ? undefined : body);
  };
  try {
    const { pathname } = new URL(request.url, 'http://localhost');
    if (!['GET', 'HEAD'].includes(request.method)) return send(405, 'Method not allowed');
    if (pathname === base.slice(0, -1)) {            // "/prefix" -> "/prefix/", as Pages does
      response.writeHead(301, { Location: base });
      return response.end();
    }
    if (!pathname.startsWith(base)) return send(404, 'Not found (outside the site prefix)');

    const relative = normalize(decodeURIComponent(pathname.slice(base.length)));
    let file = join(root, relative);
    if (file !== root && !file.startsWith(root + sep)) return send(403, 'Forbidden');
    if ((await stat(file)).isDirectory()) file = join(file, 'index.html');
    send(200, await readFile(file), TYPES[extname(file).toLowerCase()] || 'application/octet-stream');
  } catch {
    send(404, 'Not found');
  }
});

server.listen(port, '127.0.0.1', () => {
  console.log(`Serving ${root}`);
  console.log(`Open http://127.0.0.1:${port}${base}`);
});
