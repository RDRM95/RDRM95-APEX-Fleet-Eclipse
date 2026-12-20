// The whole game in one HTML file: open it in a browser by double-click, no server, no install, no network.
//
//   node scripts/standalone-build.mjs [outFile]
//
// The ordinary build is an index.html that loads scripts by URL, which a browser refuses to do from a file on
// disk. Here the application is built as one script and written into the page, with its style sheet; the
// simulation worker's script is carried in the page too and started from a Blob. Saves are kept by the browser
// for that file's location, as for any page.
import { build } from 'vite';
import { execFileSync } from 'node:child_process';
import { mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const root = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
const out = path.resolve(process.argv[2] ?? path.join(root, 'dist-standalone', 'APEX Fleet - Eclipse.html'));
const work = path.join(root, 'dist-standalone', '.build');
const version = JSON.parse(readFileSync(path.join(root, 'package.json'), 'utf8')).version;

rmSync(work, { recursive: true, force: true });
await build({
  root,
  configFile: false,
  base: './',
  logLevel: 'warn',
  define: { __APP_VERSION__: JSON.stringify(version) },
  resolve: { alias: { '@': path.join(root, 'src') } },
  build: {
    target: 'es2022', sourcemap: false, outDir: work, emptyOutDir: true, chunkSizeWarningLimit: 4000,
    assetsInlineLimit: 1e8, cssCodeSplit: false, modulePreload: false,
    rollupOptions: { output: { inlineDynamicImports: true } },
  },
});

const assets = path.join(work, 'assets');
const files = readdirSync(assets);
const one = (test, what) => {
  const found = files.filter(test);
  if (found.length !== 1) throw new Error(`expected one ${what}, found ${found.length}: ${found.join(', ')}`);
  return found[0];
};
const mainName = one((f) => /^index-.*\.js$/.test(f), 'application script');
const workerName = one((f) => /^simWorker-.*\.js$/.test(f), 'worker script');
const cssName = one((f) => f.endsWith('.css'), 'style sheet');
const others = files.filter((f) => ![mainName, workerName, cssName].includes(f));
if (others.length) throw new Error(`the build has files this script does not carry: ${others.join(', ')}`);

let main = readFileSync(path.join(assets, mainName), 'utf8');
const worker = readFileSync(path.join(assets, workerName), 'utf8');
const css = readFileSync(path.join(assets, cssName), 'utf8');

// The application starts its worker as a module, by URL. From a file on disk a module worker cannot be loaded
// even from a Blob, and a classic one can; the worker is built as a plain script, so start it as one.
if (/^\s*(import|export)\s/m.test(worker.slice(0, 400))) throw new Error('the worker script is a module; it cannot be started from a Blob as a classic worker');
const escaped = workerName.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const start = new RegExp(`new Worker\\((?:(?!new Worker\\().){0,200}?${escaped}(?:(?!new Worker\\().){0,200}?\\{\\s*type\\s*:\\s*["']module["']\\s*\\}\\s*\\)`, 'g');
const count = (main.match(start) ?? []).length;
if (count !== 1) throw new Error(`expected the application script to start its worker once in the form known, found ${count}`);
main = main.replace(start, 'new Worker(globalThis.__simWorkerUrl)');
if (main.includes(workerName)) throw new Error('a reference to the worker file remains in the application script');

// Inside a <script> element the text may not contain "</script" or "<!--".
const safe = (js) => js.replace(/<\/script/gi, '<\\/script').replace(/<!--/g, '<\\!--');
const starter = `(()=>{const b=atob(document.getElementById('sim-worker-source').textContent.trim());const u=new Uint8Array(b.length);for(let i=0;i<b.length;i++)u[i]=b.charCodeAt(i);globalThis.__simWorkerUrl=URL.createObjectURL(new Blob([u],{type:'text/javascript'}));})();`;

let revision = 'source-archive';
try {
  const git = (...args) => execFileSync('git', args, { cwd: root, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] }).trim();
  const sha = git('rev-parse', '--short=12', 'HEAD');
  revision = sha + (git('status', '--porcelain', '--', 'src', 'scripts', 'index.html', 'package*.json') ? '-modified' : '');
} catch { /* Source ZIPs have no Git metadata. */ }
let html = readFileSync(path.join(work, 'index.html'), 'utf8')
  .replace('name="eclipse-source" content="development"', () => 'name="eclipse-source" content="' + revision + '"');
html = html.replace(/\s*<script type="module"[^>]*src="[^"]*"[^>]*><\/script>/g, '')
  .replace(/\s*<link rel="modulepreload"[^>]*>/g, '')
  .replace(/\s*<link rel="stylesheet"[^>]*>/g, '');
if (/assets\//.test(html)) throw new Error('the page still refers to a file under assets/');
html = html.replace('</head>', () => `  <style>\n${css.replace(/<\/style/gi, '<\\/style')}\n</style>\n  </head>`);
html = html.replace('</body>', () => `  <script type="application/octet-stream" id="sim-worker-source">${Buffer.from(worker, 'utf8').toString('base64')}</script>\n`
  + `    <script>${starter}</script>\n    <script type="module">\n${safe(main)}\n</script>\n  </body>`);

mkdirSync(path.dirname(out), { recursive: true });
writeFileSync(out, html);
rmSync(work, { recursive: true, force: true });
console.log(`${path.relative(root, out)}: ${(html.length / 1e6).toFixed(2)} MB (version ${version})`);
