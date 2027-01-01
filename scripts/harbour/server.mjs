import './runtime.mjs';
import { stripTypeScriptTypes } from 'node:module';
import { createServer } from 'node:http';
import { readFileSync } from 'node:fs';
import { spawn } from 'node:child_process';
import { fileURLToPath, pathToFileURL } from 'node:url';

const { Harbour, HZ } = await import('./session.mjs');
// Serve the existing Ground Builder basemap, with just its two imports.
// The deployed package needs neither the development server nor node_modules.
const { PIER } = await import('../../src/simulation/vancouver.ts');
const toJS = file => stripTypeScriptTypes(readFileSync(new URL('../../src/' + file, import.meta.url),'utf8'),{mode:'transform'});
const chartModules = new Map([
  ['/basemap.js', toJS('ui/screens/vancouverBasemap.ts')
    .replace('@/core/rng','./rng.js').replace('@/simulation/vancouver','./pier.js')],
  ['/rng.js', toJS('core/rng.ts')],
  ['/pier.js', 'export const PIER = ' + PIER + ';'],
]);
const assets = new Map([
  ['/', ['index.html','text/html; charset=utf-8']],
  ['/chart.js', ['chart.js','text/javascript; charset=utf-8']],
  ['/console.js', ['console.js','text/javascript; charset=utf-8']],
  ['/deck.css', ['deck.css','text/css; charset=utf-8']],
  ['/district.jpg', ['../../docs/vancouver-district.jpg','image/jpeg']],
  ['/relief.jpg', ['../../docs/halo/longsword.jpg','image/jpeg']],
]);

export function harbourServer() {
  let game = new Harbour(), epoch = 1, revision = 0, nativeSeen = -Infinity;
  let last = performance.now(), debt = 0;
  let generation = 0, cached, cacheKey;
  function pulse() {
    const now = performance.now();
    if (game.running) {
      debt += Math.min(250, now - last) * HZ * game.speed / 1000;
      while (debt >= 1 && game.running) { game.step(); debt--; }
    } else debt = 0;
    last = now;
  }
  const timer = setInterval(pulse, 8);
  timer.unref();
  function state() {
    const linked = performance.now() - nativeSeen < 1500;
    const key = [generation, game.sim.tick, linked].join('/');
    if (cacheKey !== key) {
      cacheKey = key;
      cached = JSON.stringify({...game.state(), epoch, revision:++revision, linked});
    }
    return cached;
  }
  function change(c) {
    if (c?.epoch !== epoch) throw Error('Battle changed. Try again.');
    switch (c.action) {
      case 'run':
        if (game.sim.finished || typeof c.on !== 'boolean') throw Error('Restart to play again');
        game.running = c.on;
        break;
      case 'step':
        if (game.running) throw Error('Pause before stepping');
        game.step();
        break;
      case 'speed':
        if (![.25, 1, 2, 4].includes(c.speed)) throw Error('Invalid speed');
        game.speed = c.speed;
        break;
      case 'select': game.select(c.ids); break;
      case 'move': case 'cover': case 'stop':
        if (game.playback) throw Error('Take command before issuing a new order');
        game.issue(c);
        break;
      case 'review': game = game.review(); debt = 0; epoch++; break;
      case 'branch': game.takeOver(); epoch++; break;
      case 'restart': game = new Harbour(); epoch++; break;
      case 'load': game = Harbour.restore(c.save); epoch++; break;
      default: throw Error('Unknown control');
    }
    if (!game.running) debt = 0;
    generation++;
  }
  const server = createServer(async (req,res) => {
    const host = '127.0.0.1:' + server.address().port;
    const origin = req.headers.origin;
    function reply(body, code=200, type='application/json') {
      res.writeHead(code, {'Content-Type':type, 'Cache-Control':'no-store',
        'Content-Security-Policy':"default-src 'self'; frame-ancestors 'none'; base-uri 'none'; object-src 'none'",
        'X-Content-Type-Options':'nosniff','Cross-Origin-Resource-Policy':'same-origin'});
      res.end(body);
    }
    if (req.headers.host !== host || (origin && origin !== 'http://' + host) ||
        req.headers['sec-fetch-site'] === 'cross-site') return reply('{}',403);
    const path = req.url;
    if (req.method === 'GET') {
      if (chartModules.has(path)) return reply(chartModules.get(path),200,'text/javascript; charset=utf-8');
      if (assets.has(path)) {
        const [file,type] = assets.get(path);
        try { return reply(readFileSync(new URL(file, import.meta.url)),200,type); }
        catch { return reply('{}',404); }
      }
      if (path === '/roster') return reply(JSON.stringify(game.roster));
      if (path === '/state' || path === '/native') {
        if (path === '/native') nativeSeen = performance.now();
        return reply(state());
      }
      if (path === '/checkpoint') return reply(JSON.stringify(game.save()));
    }
    if (path !== '/control' || req.method !== 'POST') return reply('{}',404);
    if (req.headers['content-type'] !== 'application/json' || req.headers['x-apex'] !== 'harbour')
      return reply('{}',403);
    try {
      let data = '';
      req.setEncoding('utf8');
      for await (const chunk of req) {
        data += chunk;
        if (data.length > 65536) return reply('{"error":"Checkpoint too large"}',413);
      }
      pulse();
      change(JSON.parse(data));
      return reply(state());
    } catch(e) {
      return reply(JSON.stringify({error:e.message}),400);
    }
  });
  server.on('close',()=>clearInterval(timer));
  return server;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const url = 'http://127.0.0.1:5198/';
  const server = harbourServer();
  server.on('error', e => {
    console.error(e.code === 'EADDRINUSE' ? 'Port 5198 is busy. Close the other Harbour Command window first.' : e.message);
    process.exitCode = 1;
  });
  server.listen(5198,'127.0.0.1',()=>{
    console.log('APEX Fleet  /  Harbour Command   ' + url + '\nKeep this console open. Ctrl+C ends the session.');
    if (process.argv.includes('--3d')) {
      const project = fileURLToPath(new URL('../../native/vancouver', import.meta.url));
      const viewer = name => {
        const child = spawn(name,['--path',project,'--','--live'],{stdio:'ignore'});
        child.once('error', () => {
          if (name === 'godot4') viewer('godot');
          else console.log('Godot was not found on PATH. You can open the project manually. The command map is available.');
        });
      };
      viewer('godot4');
    }
    if (process.platform === 'win32' && !process.argv.includes('--no-open')) {
      spawn('rundll32.exe',['url.dll,FileProtocolHandler',url],{stdio:'ignore'}).on('error',()=>console.log('Open ' + url));
    }
  });
}
