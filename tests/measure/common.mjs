/*
 * Shared by the two measuring scripts: start the local server, parse arguments, small statistics.
 *
 * The scripts measure; they do not test. They write their results to the file named by --out
 * (default: a temporary folder) and never into the repository. The stored results that the
 * documentation quotes are in docs/measurements/.
 */
import { spawn } from 'node:child_process';
import { mkdtempSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

export const BASE = '/pages-subdirectory/';

export function argument(name, fallback = null) {
  const args = process.argv.slice(2);
  const at = args.indexOf(name);
  if (at >= 0 && at + 1 < args.length) return args[at + 1];
  const joined = args.find((arg) => arg.startsWith(`${name}=`));
  return joined ? joined.slice(name.length + 1) : fallback;
}

export const outFile = (name) => argument('--out') || join(mkdtempSync(join(tmpdir(), 'measure-')), name);

/** Start tests/serve.mjs on a port of its own; resolves with the address of the page and a function that stops the server. */
export async function startServer({ gzip = false } = {}) {
  const given = argument('--url');
  if (given) return { url: given.endsWith('/') ? given : `${given}/`, stop: () => {} };
  const port = Number(argument('--port', '4185')) + Number(gzip);
  if (!Number.isInteger(port) || port < 1 || port > 65535) throw new RangeError('Invalid measurement port.');
  const url = `http://127.0.0.1:${port}${BASE}`;
  const child = spawn(process.execPath, [fileURLToPath(new URL('../serve.mjs', import.meta.url))],
    { env: { ...process.env, PORT: String(port), BASE, GZIP: gzip ? '1' : '0' }, stdio: ['ignore', 'pipe', 'ignore'] });
  const stop = () => child.kill();
  try {
    // A successful HTTP response alone could come from a different process already on this port.
    await new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('Server start timed out.')), 15000);
      const done = (error) => { clearTimeout(timer); error ? reject(error) : resolve(); };
      let output = '';
      child.once('error', done);
      child.once('exit', () => done(new Error(`Could not start the measurement server on port ${port}.`)));
      child.stdout.setEncoding('utf8');
      child.stdout.on('data', chunk => {
        output += chunk;
        if (output.includes('Open ' + url)) done();
      });
    });
    const response = await fetch(url, { headers: { 'Accept-Encoding': 'gzip' }, signal: AbortSignal.timeout(15000) });
    const encoding = response.headers.get('content-encoding');
    await response.arrayBuffer();
    if (!response.ok || encoding !== (gzip ? 'gzip' : null)) {
      throw new Error(`Unexpected response or compression on port ${port}.`);
    }
    return { url, stop };
  } catch (error) {
    stop();
    throw error;
  }
}

export const median = (values) => {
  const sorted = [...values].sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[middle] : (sorted[middle - 1] + sorted[middle]) / 2;
};

export const round = (value, digits = 0) => Number(value.toFixed(digits));

/** Wait until the application has drawn its view. */
export async function ready(page) {
  await page.locator('#app:not([aria-busy])').waitFor();
  await page.locator('#view-h').waitFor();
}
