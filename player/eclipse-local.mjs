// Optional offline alternative to file://. No remote channel, no writes, no
// directory browsing. Serve only the verified file from this package.
import { readFile } from 'node:fs/promises';
import { createServer } from 'node:http';
import { createHash } from 'node:crypto';
import { spawn } from 'node:child_process';

const host = '127.0.0.1', port = 5196;
const html = await readFile(new URL('./APEX Fleet - Eclipse.html',import.meta.url));
const expected = (await readFile(new URL('./SHA256SUMS.txt',import.meta.url),'utf8'))
  .split(/\r?\n/).find(s=>s.endsWith('  APEX Fleet - Eclipse.html'))?.slice(0,64);
if (!expected || createHash('sha256').update(html).digest('hex') !== expected)
  throw new Error('Eclipse file check failed. Extract a fresh copy of the game.');
const server = createServer((req,res)=>{
  if (req.headers.host !== host+':'+port || !['GET','HEAD'].includes(req.method) || req.url.split('?')[0] !== '/') {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200,{
    'Content-Type':'text/html; charset=utf-8','Content-Length':html.length,
    'Cache-Control':'no-store','X-Content-Type-Options':'nosniff',
    'Cross-Origin-Resource-Policy':'same-origin','X-Frame-Options':'DENY',
  });
  res.end(req.method === 'HEAD' ? undefined : html);
});
server.on('error',error=>{
  console.error(error.code==='EADDRINUSE'?'Port 5196 is busy. Close the other Eclipse launcher, or open the HTML directly.':error.message);
  process.exitCode=1;
});
server.listen(port,host,()=>{
  const url='http://'+host+':'+port+'/';
  console.log('APEX Fleet ECLIPSE 1.1.0  |  Offline  |  '+url);
  console.log('Keep this window open while playing. Press Ctrl+C to stop.');
  if (process.platform==='win32' && !process.argv.includes('--no-open')) {
    spawn('explorer.exe',[url],{stdio:'ignore'}).on('error',()=>console.log('Open '+url+' in your browser.'));
  }
});
