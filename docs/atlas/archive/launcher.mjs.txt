// The player needs only Node. All game code runs in the browser, never in this process.
import { createHash, randomUUID } from 'node:crypto';
import { createServer } from 'node:http';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { dirname, extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const repo = 'RDRM95/APEX-Fleet-NextGen';
export const channel = 'atlas-live';
const ref = 'https://api.github.com/repos/' + repo + '/git/ref/heads/' + channel;
const cacheRoot = root => join(root, '.apex-updates', 'atlas');
const sha = /^[a-f0-9]{40}$/;
const MiB = 1024 * 1024;
const mime = new Map(Object.entries({
  '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8', '.woff2': 'font/woff2', '.woff': 'font/woff',
  '.webp': 'image/webp', '.png': 'image/png', '.jpg': 'image/jpeg', '.svg': 'image/svg+xml',
  '.json': 'application/json', '.wasm': 'application/wasm', '.ogg': 'audio/ogg', '.mp3': 'audio/mpeg',
}));

export function validateManifest(m) {
  if (m?.format !== 1 || m.channel !== channel || typeof m.source !== 'string' || !sha.test(m.source) ||
      !Number.isSafeInteger(m.sequence) || m.sequence < 1 ||
      !Array.isArray(m.files) || m.files.length > 1024) {
    throw Error('Invalid or unsupported APEX build manifest');
  }
  const paths = new Set();
  let total = 0;
  for (const { path, bytes, sha256 } of m.files) {
    if (typeof path !== 'string' ||
        (path !== 'index.html' && (!/^assets\/[a-zA-Z0-9_-]{1,160}\.[a-z0-9]+$/.test(path) ||
          /^assets\/(con|prn|aux|nul|com[0-9]|lpt[0-9])\./i.test(path) || extname(path) === '.html')) ||
        !mime.has(extname(path)) || paths.has(path.toLowerCase()) ||
        !Number.isSafeInteger(bytes) || bytes <= 0 || bytes > 32 * MiB ||
        typeof sha256 !== 'string' || !/^[a-f0-9]{64}$/.test(sha256)) {
      throw Error('Invalid file in APEX build manifest');
    }
    paths.add(path.toLowerCase());
    total += bytes;
  }
  if (total > 128 * MiB || !paths.has('index.html') || !m.files.some(f => f.path.endsWith('.js'))) {
    throw Error('Incomplete or oversized APEX build');
  }
  return m;
}

export const digest = data => createHash('sha256').update(data).digest('hex');
const cacheName = file => file.sha256 + extname(file.path);
function verify(file, data) {
  if (data.length !== file.bytes || digest(data) !== file.sha256) {
    throw Error('Checksum failed for ' + file.path);
  }
  return data;
}

async function request(fetchImpl, url, limit, signal) {
  const response = await fetchImpl(url, {
    headers: { 'User-Agent': 'APEX-Fleet-Atlas-Launcher/1' },
    redirect: 'error', cache: 'no-store', signal,
  });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('GitHub returned HTTP ' + response.status);
  }
  let size = 0;
  const parts = [];
  for await (const part of response.body) {
    size += part.length;
    if (size > limit) throw Error('GitHub response exceeded the expected size');
    parts.push(part);
  }
  return Buffer.concat(parts);
}

async function atomicWrite(path, data) {
  const temp = path + '.' + randomUUID() + '.tmp';
  try {
    await writeFile(temp, data, { flag: 'wx' });
    await rename(temp, path);
  } finally {
    await unlink(temp).catch(() => {});
  }
}

// Load and check the entire small build before serving any of it. Even if the disk
// cache later changes, an open session continues using these exact bytes.
async function readLocal(root, name) {
  const bundled = name === 'bundled';
  const cache = cacheRoot(root);
  const path = bundled ? join(root, 'game.json') : join(cache, name + '.json');
  const meta = JSON.parse(await readFile(path, 'utf8'));
  const manifest = validateManifest(bundled ? meta : meta.manifest);
  const files = new Map();
  for (const file of manifest.files) {
    const local = bundled ? join(root, 'game', file.path) : join(cache, 'files', cacheName(file));
    files.set(file.path, verify(file, await readFile(local)));
  }
  return { manifest, files, commit: bundled ? null : meta.commit };
}

async function saveBuild(root, next, current) {
  const cache = cacheRoot(root);
  const folder = join(cache, 'files');
  await mkdir(folder, { recursive: true });
  const keep = new Set();
  for (const file of next.manifest.files) {
    const key = cacheName(file);
    keep.add(key);
    const path = join(folder, key);
    try {
      verify(file, await readFile(path));
    } catch {
      await atomicWrite(path, next.files.get(file.path));
    }
  }
  // The previous pointer and all its data remain usable across a power loss.
  const record = ({ manifest, commit }) => JSON.stringify({ manifest, commit });
  if (current?.commit && current.manifest.sequence !== next.manifest.sequence) {
    await atomicWrite(join(cache, 'previous.json'), record(current));
  }
  await atomicWrite(join(cache, 'current.json'), record(next));

  // Only prune our content-addressed files. Never remove a player's directory.
  try {
    const previous = JSON.parse(await readFile(join(cache, 'previous.json'), 'utf8'));
    for (const file of validateManifest(previous.manifest).files) keep.add(cacheName(file));
  } catch (error) {
    if (error.code !== 'ENOENT') return;
  }
  for (const key of await readdir(folder).catch(() => [])) {
    if (/^[0-9a-f]{64}\.[a-z0-9]+$/.test(key) && !keep.has(key)) {
      await unlink(join(folder, key)).catch(() => {});
    }
  }
}

async function checkGitHub(fetchImpl, current, log) {
  const head = JSON.parse(await request(fetchImpl, ref, 32 * 1024, AbortSignal.timeout(5000)));
  const commit = head?.object?.sha;
  if (head?.object?.type !== 'commit' || typeof commit !== 'string' || !sha.test(commit)) {
    throw Error('Invalid GitHub revision');
  }
  if (commit === current?.commit) return current;

  // Resolve the branch once. A publish halfway through cannot mix two builds.
  const base = 'https://raw.githubusercontent.com/' + repo + '/' + commit + '/';
  const deadline = AbortSignal.timeout(60000);
  const get = (path, size) => request(fetchImpl, base + path, size,
    AbortSignal.any([deadline, AbortSignal.timeout(15000)]));
  const manifest = validateManifest(JSON.parse(await get('game.json', 256 * 1024)));
  if (current && (manifest.sequence < current.manifest.sequence ||
      (manifest.sequence === current.manifest.sequence && manifest.source !== current.manifest.source))) {
    throw Error('Ignoring an older or conflicting GitHub build');
  }
  const reusable = new Map(current?.manifest.files.map(f => [f.sha256, current.files.get(f.path)]));
  const files = new Map();
  const pending = [];
  for (const file of manifest.files) {
    const local = reusable.get(file.sha256);
    if (local) files.set(file.path, verify(file, local));
    else pending.push(file);
  }
  if (pending.length) log('Downloading ' + pending.length + ' changed game file(s) for build ' + manifest.sequence + '...');
  for (let i = 0; i < pending.length; i += 4) {
    await Promise.all(pending.slice(i, i + 4).map(async file => {
      const data = await get('game/' + file.path, file.bytes);
      files.set(file.path, verify(file, data));
    }));
  }
  return { manifest, files, commit };
}

export async function loadGame({ root, mode = 'normal', fetchImpl = globalThis.fetch, log = console.log }) {
  const sources = mode === 'bundled' ? ['bundled'] :
    mode === 'previous' ? ['previous', 'bundled', 'current'] : ['current', 'previous', 'bundled'];
  let current;
  for (const name of sources) {
    try {
      current = await readLocal(root, name);
      break;
    } catch (error) {
      if (error.code !== 'ENOENT') log('Skipping damaged ' + name + ' build. ' + error.message);
    }
  }
  if (mode === 'normal') {
    log('Checking GitHub for APEX Fleet Atlas updates...');
    try {
      const next = await checkGitHub(fetchImpl, current, log);
      if (next !== current) {
        await saveBuild(root, next, current);
        log('Verified build ' + next.manifest.sequence + '.');
      } else log('Already up to date.');
      return next;
    } catch (error) {
      log('Update unavailable. ' + error.message);
      if (current) log('Starting the last verified local build.');
    }
  }
  if (!current) throw Error('No verified local game. Connect to GitHub or extract the complete atlas-live ZIP.');
  return current;
}

const host = '127.0.0.1';
const port = 5194;
const address = 'http://' + host + ':' + port + '/?profile=local-gpu';
export function serve(getGame) {
  return createServer((req, res) => {
    if (req.headers.host !== host + ':' + port || !['GET', 'HEAD'].includes(req.method)) {
      res.writeHead(403).end();
      return;
    }
    const game = getGame();
    if (!game) {
      res.writeHead(503, { 'Retry-After': '1' }).end('Starting APEX Fleet...');
      return;
    }
    const path = req.url.split('?')[0];
    const key = path === '/' ? 'index.html' : path.slice(1);
    const data = game.files.get(key);
    if (!data) {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200, {
      'Content-Type': mime.get(extname(key)), 'Content-Length': data.length,
      'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff',
      'Cross-Origin-Resource-Policy': 'same-origin', 'X-Frame-Options': 'DENY',
      'Content-Security-Policy': "default-src 'self'; img-src 'self' data: blob:; style-src 'self' 'unsafe-inline'; " +
        "worker-src 'self' blob:; object-src 'none'; frame-ancestors 'none'; base-uri 'none'; form-action 'none'",
      'X-APEX-Source': game.manifest.source, 'X-APEX-Channel': game.manifest.channel,
    });
    res.end(req.method === 'HEAD' ? undefined : data);
  });
}

async function main() {
  const mode = (process.argv[2] || '--normal').replace(/^--/, '');
  if (!['normal', 'offline', 'previous', 'bundled'].includes(mode)) throw Error('Use --offline, --previous or --bundled.');
  const root = dirname(dirname(fileURLToPath(import.meta.url)));
  let game;
  const server = serve(() => game);
  try {
    // Reserve our save origin before updating, so two launchers never race.
    await new Promise((ready, reject) => server.once('error', reject).listen(port, host, ready));
    game = await loadGame({ root, mode });
    console.log('APEX Fleet Atlas build ' + game.manifest.sequence + '  (' + game.manifest.source.slice(0, 8) + ')');
    console.log('Local GPU ready at ' + address);
    console.log('Keep this window open while playing. Close it to stop the game server.');
    if (process.platform === 'win32' && process.env.BROWSER !== 'none') {
      const browser = spawn(process.env.ComSpec || 'cmd.exe', ['/d', '/c', 'start', '', address], { stdio: 'ignore' });
      browser.on('error', () => console.log('Open the address above in your browser.'));
    }
  } catch (error) {
    server.close();
    if (error.code === 'EADDRINUSE') throw Error('Port 5194 is busy. Close the other Atlas window before relaunching.');
    throw error;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch(error => { console.error(error.message); process.exitCode = 1; });
}
