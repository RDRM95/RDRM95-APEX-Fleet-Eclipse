// Eclipse checks one public channel. Only the browser player can be updated.
// The launcher, native programs, command files and browser storage are never updated.
import { createHash, randomUUID } from 'node:crypto';
import { mkdir, readFile, readdir, rename, unlink, writeFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';

const repo = 'RDRM95/RDRM95-APEX-Fleet-Eclipse';
const channel = 'eclipse-live';
const filename = 'APEX Fleet - Eclipse.html';
const root = dirname(fileURLToPath(import.meta.url));
const digest = bytes => createHash('sha256').update(bytes).digest('hex');
const cacheRoot = dir => join(dir,'.apex-updates','eclipse');
const stamp = m => 'Build '+String(m.build).padStart(2,'0')+'  /  '+m.revision;

function manifest(data, bundled = false) {
  const m = JSON.parse(data);
  if (m?.format !== 1 || (m.channel !== channel && !(bundled && m.channel === 'eclipse-preview')) || !Number.isSafeInteger(m.build) || m.build < 2 ||
      typeof m.revision !== 'string' || !/^[0-9a-f]{12}$/.test(m.revision) ||
      !Number.isSafeInteger(m.bytes) || m.bytes < 1 || m.bytes > 96 * 1024 * 1024 ||
      typeof m.sha256 !== 'string' || !/^[0-9a-f]{64}$/.test(m.sha256)) throw Error('Invalid Eclipse release details');
  return m;
}

function verify(m, html) {
  const head = html.toString('utf8',0,2048);
  if (html.length !== m.bytes || digest(html) !== m.sha256 ||
      !head.includes('name="eclipse-source" content="'+m.revision+'"') ||
      !head.includes('name="apex-build" content="'+String(m.build).padStart(2,'0')+'"'))
    throw Error('Eclipse player failed verification');
  return { manifest:m, html };
}

async function request(fetchImpl,url,limit,ms) {
  const response = await fetchImpl(url, { signal:AbortSignal.timeout(ms), redirect:'error',
    cache:'no-store',headers:{'User-Agent':'APEX-Fleet-Eclipse/1.1'} });
  if (!response.ok) {
    await response.body?.cancel();
    throw Error('GitHub returned HTTP '+response.status);
  }
  const parts=[];
  let bytes=0;
  for await (const chunk of response.body) {
    bytes+=chunk.length;
    if (bytes>limit) throw Error('Unexpected download size');
    parts.push(chunk);
  }
  return Buffer.concat(parts);
}

// Resolve the branch once. An intervening release cannot mix the index
// from one revision with the HTML from another.
async function checkRelease(current,fetchImpl,log) {
  const ref = JSON.parse(await request(fetchImpl,'https://api.github.com/repos/'+repo+'/git/ref/heads/'+channel,32768,4500));
  const commit = ref?.object?.sha;
  if (ref?.object?.type!=='commit' || typeof commit!=='string' || !/^[a-f0-9]{40}$/.test(commit))
    throw Error('Invalid Eclipse channel head');
  const base='https://raw.githubusercontent.com/'+repo+'/'+commit+'/';
  const m=manifest(await request(fetchImpl,base+'release.json',8192,4500));
  if (current) {
    const c=current.manifest;
    if (m.build<c.build || (m.build===c.build && (m.sha256!==c.sha256 || m.revision!==c.revision || m.bytes!==c.bytes)))
      throw Error('Ignored older or conflicting release');
    if (m.build===c.build) return current;
  }
  log('Downloading '+stamp(m)+' ('+(m.bytes/1048576).toFixed(1)+' MiB)…');
  return verify(m,await request(fetchImpl,base+encodeURIComponent(filename),m.bytes,90000));
}

async function local(dir,slot) {
  const cache=cacheRoot(dir);
  const bundled=slot==='bundled';
  const m=manifest(await readFile(bundled ? join(dir,'release.json') : join(cache,slot+'.json')), bundled);
  return verify(m,await readFile(bundled ? join(dir,filename) : join(cache,m.sha256+'.html')));
}

async function atomic(path,bytes) {
  const temp=path+'.'+randomUUID()+'.tmp';
  try {
    await writeFile(temp,bytes,{flag:'wx'});
    await rename(temp,path);
  } finally { await unlink(temp).catch(()=>{}); }
}

async function save(dir,next,current) {
  const cache=cacheRoot(dir);
  await mkdir(cache,{recursive:true});
  const pointer=m=>join(cache,m.sha256+'.html');
  await atomic(pointer(next.manifest),next.html);
  verify(next.manifest,await readFile(pointer(next.manifest)));
  // The original game remains in the ZIP folder. If the old game came from
  // the cache, preserve its pointer before changing the active one.
  if (current?.slot && current.slot!=='bundled')
    await atomic(join(cache,'previous.json'),JSON.stringify(current.manifest));
  await atomic(join(cache,'current.json'),JSON.stringify(next.manifest));
  const keep=new Set([next.manifest.sha256,current?.manifest.sha256]);
  for (const key of await readdir(cache).catch(()=>[])) {
    if (/^[0-9a-f]{64}\.html$/.test(key) && !keep.has(key.slice(0,64)))
      await unlink(join(cache,key)).catch(()=>{});
  }
}

export async function loadGame({dir=root,mode='normal',fetchImpl=fetch,log=console.log}={}) {
  if (mode==='bundled') return local(dir,'bundled');
  // The preview is an explicit, local playtest. Do not replace the live cache
  // or select a cached live build if someone starts the Node file directly.
  try {
    const info=manifest(await readFile(join(dir,'release.json')),true);
    if (info.channel==='eclipse-preview') return local(dir,'bundled');
  } catch (err) { if (err.code && err.code!=='ENOENT') throw err; }
  const read=async slot=>{
    try { return { ...await local(dir,slot),slot }; }
    catch (err) { if (err.code!=='ENOENT') log('Ignoring '+slot+' copy: '+err.message); }
  };
  let current=await read('current');
  if (mode==='previous' || !current) {
    const previous=await read('previous');
    if (mode==='previous') return previous ?? local(dir,'bundled');
    current=previous;
  }
  if (!current) current=await read('bundled');
  if (mode==='normal') {
    try {
      log('Checking GitHub for Eclipse releases…');
      const next=await checkRelease(current,fetchImpl,log);
      if (next!==current) {
        await save(dir,next,current);
        log('Updated and verified.');
      } else log('Up to date.');
      return next;
    } catch(error) {
      log('Update unavailable. '+error.message);
    }
  }
  if (!current) throw Error('No verified player available. Extract a fresh Eclipse live ZIP.');
  log('Using the verified local player.');
  return current;
}

export function serverFor(html,port=5196) {
  return createServer((req,res)=>{
    if (req.headers.host!=='127.0.0.1:'+port || !['GET','HEAD'].includes(req.method) || req.url.split('?')[0]!=='/') {
      res.writeHead(404).end();
      return;
    }
    res.writeHead(200,{
      'Content-Type':'text/html; charset=utf-8','Content-Length':html.length,
      'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
      'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY',
    });
    res.end(req.method==='HEAD' ? undefined : html);
  });
}

async function main() {
  const args=new Set(process.argv.slice(2));
  const mode=['bundled','previous','offline'].find(name=>args.has('--'+name)) ?? 'normal';
  const {manifest:m,html}=await loadGame({mode});
  console.log('APEX Fleet ECLIPSE  |  '+stamp(m));
  if (args.has('--check')) return;
  const server=serverFor(html);
  server.on('error',error=>{
    console.error(error.code==='EADDRINUSE'?'Close the other Eclipse launcher before starting this copy.':error.message);
    process.exitCode=1;
  });
  server.listen(5196,'127.0.0.1',()=>{
    const url='http://127.0.0.1:5196/';
    console.log(url+'  |  Keep this window open. Press Ctrl+C to stop.');
    if (process.platform==='win32' && !args.has('--no-open'))
      spawn('explorer.exe',[url],{stdio:'ignore'}).on('error',()=>console.log('Open '+url+' in your browser.'));
  });
}
if (process.argv[1] && resolve(process.argv[1])===fileURLToPath(import.meta.url)) {
  main().catch(e=>{ console.error(e.message); process.exitCode=1; });
}
