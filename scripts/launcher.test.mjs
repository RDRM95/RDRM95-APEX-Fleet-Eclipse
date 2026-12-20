import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { get } from 'node:http';
import { join } from 'node:path';
import { test } from 'node:test';
import { loadGame, serve } from './launcher.mjs';

const repo = 'RDRM95/APEX-Fleet-NextGen';
const refURL = `https://api.github.com/repos/${repo}/git/ref/heads/atlas-live`;
const digest = (bytes) => createHash('sha256').update(bytes).digest('hex');

function release(sequence, script = sequence) {
  const files = new Map([
    ['index.html', Buffer.from(`<!doctype html><title>APEX ${sequence}</title><link rel="stylesheet" href="/assets/ui.css"><script type="module" src="/assets/main.js"></script>`)],
    ['assets/main.js', Buffer.from(`console.log("Flight ${script}");`)],
    ['assets/ui.css', Buffer.from('body { background: #030917; }')],
  ]);
  const manifest = {
    format: 1, channel: 'atlas-live', source: digest('source-' + sequence).slice(0, 40), sequence,
    files: [...files].map(([path, data]) => ({ path, bytes: data.length, sha256: digest(data) })),
  };
  // The commit publishing the compiled files is distinct from the source commit.
  const sha = digest('published-' + sequence).slice(0, 40);
  return { manifest, files, sha, raw: `https://raw.githubusercontent.com/${repo}/${sha}/` };
}

async function starter(t) {
  const root = await mkdtemp(join(tmpdir(), 'APEX Fleet (Test) '));
  t.after(() => rm(root, { recursive: true, force: true }));
  const game = release(1);
  await mkdir(join(root, 'game', 'assets'), { recursive: true });
  await writeFile(join(root, 'game.json'), JSON.stringify(game.manifest));
  for (const [path, bytes] of game.files) await writeFile(join(root, 'game', path), bytes);
  return root;
}

// Only known in-memory routes return data. Record calls outside the launcher so
// fallback handling cannot swallow a failed network assertion.
async function start(root, { mode = 'normal', live, failPath, corruptPath } = {}) {
  const requests = [];
  const fetchImpl = async (url) => {
    const address = String(url);
    requests.push(address);
    if (!live) throw new Error('Network disconnected');
    if (address === refURL) return Response.json({ object: { type: 'commit', sha: live.sha } });
    if (address === live.raw + 'game.json') return Response.json(live.manifest);
    for (const [path, bytes] of live.files) {
      if (address !== live.raw + 'game/' + path) continue;
      if (path === failPath) return new Response('Service unavailable', { status: 503 });
      const body = Buffer.from(bytes);
      if (path === corruptPath) body[0] ^= 1; // Correct byte count, wrong digest.
      return new Response(body);
    }
    return new Response('Missing', { status: 404 });
  };
  const game = await loadGame({ root, mode, fetchImpl, log: () => {} });
  return { game, requests };
}

function expectRelease({ game }, expected) {
  assert.equal(game.manifest.channel, 'atlas-live');
  assert.equal(game.manifest.sequence, expected.manifest.sequence);
  assert.equal(game.manifest.source, expected.manifest.source);
  assert.deepEqual(game.files, expected.files);
}

async function local(root, mode, expected) {
  const loaded = await start(root, { mode });
  assert.deepEqual(loaded.requests, []);
  expectRelease(loaded, expected);
}

test('first launch works with only the bundled game and no network', async (t) => {
  const root = await starter(t);
  const loaded = await start(root);
  assert.ok(loaded.requests.includes(refURL));
  expectRelease(loaded, release(1));
  for (const mode of ['offline', 'previous', 'bundled']) await local(root, mode, release(1));
});

test('pin downloads to the live commit, reuse unchanged bytes and skip an unchanged release', async (t) => {
  const root = await starter(t);
  const live = release(2);
  const updated = await start(root, { live });
  expectRelease(updated, live);
  assert.deepEqual(updated.requests.slice(0, 2), [refURL, live.raw + 'game.json']);
  assert.deepEqual(updated.requests.slice(2).sort(), [live.raw + 'game/assets/main.js', live.raw + 'game/index.html']);
  const repeat = await start(root, { live });
  expectRelease(repeat, live);
  assert.deepEqual(repeat.requests, [refURL]);

  const next = release(3, 2);
  const refreshed = await start(root, { live: next });
  expectRelease(refreshed, next);
  assert.deepEqual(refreshed.requests, [refURL, next.raw + 'game.json', next.raw + 'game/index.html']);
});

test('an older live commit cannot downgrade a verified update and manual recovery is reversible', async (t) => {
  const root = await starter(t);
  const second = release(2), current = release(4);
  expectRelease(await start(root, { live: second }), second);
  await local(root, 'previous', release(1));
  expectRelease(await start(root, { live: current }), current);
  const stale = release(3);
  const loaded = await start(root, { live: stale });
  expectRelease(loaded, current);
  assert.ok(!loaded.requests.some(url => url.startsWith(stale.raw + 'game/')));
  await local(root, 'previous', second);
  await local(root, 'bundled', release(1));
  await local(root, 'offline', current);
  expectRelease(await start(root), current);
});

for (const fault of ['failPath', 'corruptPath']) {
  test(`a failed update (${fault}) leaves the last complete build playable and can be retried`, async (t) => {
    const root = await starter(t);
    const working = release(2), live = release(3);
    expectRelease(await start(root, { live: working }), working);
    const loaded = await start(root, { live, [fault]: 'assets/main.js' });
    assert.ok(loaded.requests.includes(live.raw + 'game/assets/main.js'));
    expectRelease(loaded, working);
    await local(root, 'offline', working);
    expectRelease(await start(root, { live }), live);
    await local(root, 'previous', working);
  });
}

test('reject malformed manifests and unsafe Windows paths before fetching any file', async (t) => {
  const cases = {
    'unknown format': m => { m.format = 2; },
    'wrong update channel': m => { m.channel = 'convergence-live'; },
    'untagged game': m => { delete m.channel; },
    'invalid source revision': m => { m.source = 'feature/atlas-overhaul'; },
    'noninteger sequence': m => { m.sequence = 2.5; },
    'missing entry page': m => { m.files.shift(); },
    'missing script': m => { m.files.splice(1, 1); },
    'duplicate filename': m => { m.files.push({ ...m.files[1] }); },
    'negative size': m => { m.files[1].bytes = -1; },
    'invalid SHA-256': m => { m.files[1].sha256 = 'not-a-digest'; },
  };
  for (const path of ['../escape.js', '/assets/bad.js', 'assets/../outside.js', 'assets/..\\x.js',
    'C:/temp/bad.js', 'assets/file:stream.js', 'assets/MAIN.js', 'assets/NUL.js']) {
    cases[path] = m => { m.files.push({ ...m.files[1], path }); };
  }
  for (const [label, change] of Object.entries(cases)) {
    await t.test(label, async (sub) => {
      const root = await starter(sub);
      const live = release(2);
      change(live.manifest);
      const loaded = await start(root, { live });
      assert.deepEqual(loaded.requests, [refURL, live.raw + 'game.json']);
      expectRelease(loaded, release(1));
    });
  }
});

test('a corrupt cached asset falls back offline, then repairs on the next connected launch', async t => {
  const root = await starter(t);
  const previous = release(2), live = release(3);
  expectRelease(await start(root, { live: previous }), previous);
  expectRelease(await start(root, { live }), live);
  const key = digest(live.files.get('assets/main.js')) + '.js';
  await writeFile(join(root, '.apex-updates', 'atlas', 'files', key), 'damaged bytes');
  await local(root, 'offline', previous);
  expectRelease(await start(root, { live }), live);
  await local(root, 'offline', live);
  await local(root, 'previous', previous);
});

test('an untrusted GitHub ref or a rate limit never becomes a download URL', async t => {
  const root = await starter(t);
  for (const response of [
    Response.json({ object: { type: 'commit', sha: '../../other-repo' } }),
    Response.json({ object: { type: 'blob', sha: 'a'.repeat(40) } }),
    new Response('Too many requests', { status: 429 }),
  ]) {
    const requests = [];
    const game = await loadGame({ root, log: () => {}, fetchImpl: async (url, opts) => {
      requests.push([url, opts.redirect]);
      return response;
    } });
    assert.deepEqual(requests, [[refURL, 'error']]);
    expectRelease({ game }, release(1));
  }
});

test('source-only installation downloads a verified game once and then works offline', async t => {
  const root = await mkdtemp(join(tmpdir(), 'APEX source '));
  t.after(() => rm(root, { recursive: true, force: true }));
  await assert.rejects(start(root), /No verified local game/);
  const live = release(5);
  const first = await start(root, { live });
  expectRelease(first, live);
  assert.equal(first.requests.length, 2 + live.files.size);
  await local(root, 'offline', live);
});

test('Atlas ignores valid newer builds in the parent cache and preserves its files', async t => {
  const root = await starter(t);
  const live = release(2);
  expectRelease(await start(root, { live }), live);
  // A second launcher owns the parent cache. Its metadata must never win,
  // even when it has a higher build number and points at valid game bytes.
  const other = release(20);
  const parent = join(root, '.apex-updates');
  await mkdir(join(parent, 'files'), { recursive: true });
  for (const [path, bytes] of other.files) {
    const ext = path.slice(path.lastIndexOf('.'));
    await writeFile(join(parent, 'files', digest(bytes) + ext), bytes);
  }
  const pointer = JSON.stringify({ manifest: other.manifest, commit: other.sha });
  await writeFile(join(parent, 'current.json'), pointer);
  await local(root, 'offline', live);
  expectRelease(await start(root, { live: release(3) }), release(3));
  assert.equal(await readFile(join(parent, 'current.json'), 'utf8'), pointer);
  for (const [path, bytes] of other.files) {
    const ext = path.slice(path.lastIndexOf('.'));
    assert.deepEqual(await readFile(join(parent, 'files', digest(bytes) + ext)), bytes);
  }
  await local(root, 'previous', live);
});

test('Atlas never touches Convergence updates or falls back to a bundled copy from another edition', async t => {
  const root = await starter(t);
  const other = release(20);
  other.manifest.channel = 'convergence-live';
  const sibling = join(root, '.apex-updates', 'convergence');
  const untouched = JSON.stringify({ manifest: other.manifest, commit: other.sha });
  await mkdir(join(sibling, 'files'), { recursive: true });
  // The other edition's checksums are valid, so the channel alone must keep it out.
  for (const [path, bytes] of other.files) {
    const ext = path.slice(path.lastIndexOf('.'));
    await writeFile(join(sibling, 'files', digest(bytes) + ext), bytes);
    await writeFile(join(root, 'game', path), bytes);
  }
  await writeFile(join(sibling, 'current.json'), untouched);
  await writeFile(join(root, 'game.json'), JSON.stringify(other.manifest));
  await assert.rejects(start(root, { mode: 'bundled' }), /No verified local game/);
  await assert.rejects(start(root, { mode: 'offline' }), /No verified local game/);

  const live = release(2);
  expectRelease(await start(root, { live }), live);
  await local(root, 'offline', live);
  const cached = JSON.parse(await readFile(join(root, '.apex-updates', 'atlas', 'current.json'), 'utf8'));
  assert.equal(cached.manifest.channel, 'atlas-live');
  assert.equal(await readFile(join(sibling, 'current.json'), 'utf8'), untouched);
});

test('the local server accepts the dedicated Atlas save origin and advertises the verified channel', async t => {
  const game = release(1);
  const server = serve(() => game);
  await new Promise((resolve, reject) => server.once('error', reject).listen(0, '127.0.0.1', resolve));
  t.after(() => new Promise(resolve => server.close(resolve)));
  const request = (host) => new Promise((resolve, reject) => {
    get({ hostname: '127.0.0.1', port: server.address().port, headers: { Host: host }, path: '/?profile=local-gpu' }, res => {
      res.resume();
      res.on('end', () => resolve(res));
    }).on('error', reject);
  });
  const page = await request('127.0.0.1:5194');
  assert.equal(page.statusCode, 200);
  assert.equal(page.headers['x-apex-source'], game.manifest.source);
  assert.equal(page.headers['x-apex-channel'], 'atlas-live');
  for (const port of [5186, 5192]) assert.equal((await request('127.0.0.1:' + port)).statusCode, 403);
});
