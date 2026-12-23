import {test} from 'node:test';
import assert from 'node:assert/strict';
import {createHash} from 'node:crypto';
import {mkdtemp,readFile,writeFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {loadGame,serverFor} from './eclipse-local.mjs';

const filename='APEX Fleet - Eclipse.html';
function fixture(build) {
  const revision=build.toString(16).padStart(12,'0');
  const html=Buffer.from('<meta name="apex-build" content="'+String(build).padStart(2,'0')+'"><meta name="eclipse-source" content="'+revision+'">');
  return {meta:{format:1,build,channel:'eclipse-live',sha256:createHash('sha256').update(html).digest('hex'),bytes:html.length,revision},html};
}
async function setup(t) {
  const dir=await mkdtemp(join(tmpdir(),'apex eclipse '));
  t.after(()=>rm(dir,{force:true,recursive:true}));
  const original=fixture(2);
  await writeFile(join(dir,'release.json'),JSON.stringify(original.meta));
  await writeFile(join(dir,filename),original.html);
  const calls=[];
  let next=original;
  const sha='c'.repeat(40);
  const raw='https://raw.githubusercontent.com/RDRM95/RDRM95-APEX-Fleet-Eclipse/'+sha+'/';
  const fetchImpl=async(url,options)=>{
    calls.push(url);
    assert.equal(options.redirect,'error');
    assert.ok(options.signal);
    if (url==='https://api.github.com/repos/RDRM95/RDRM95-APEX-Fleet-Eclipse/git/ref/heads/eclipse-live')
      return Response.json({object:{type:'commit',sha}});
    if (url===raw+'release.json') return Response.json(next.meta);
    if (url===raw+encodeURIComponent(filename)) return new Response(next.html);
    throw Error('Unexpected network request');
  };
  const log=[];
  return {dir,calls,log,publish:x=>{next=x;},start:async(mode='normal',impl=fetchImpl)=>
    (await loadGame({dir,mode,fetchImpl:impl,log:m=>log.push(m)})).manifest.build};
}
test('same build only downloads metadata, offline modes make no requests',async t=>{
  const s=await setup(t);
  assert.equal(await s.start(),2);
  assert.equal(await s.start('offline'),2);
  assert.equal(await s.start('bundled'),2);
  assert.equal(await s.start('previous'),2);
  assert.equal(s.calls.length,2);
  assert.ok(s.log.includes('Up to date.'));
});
test('exact revision, two upgrades, previous, then offline and damaged-cache recovery',async t=>{
  const s=await setup(t);
  s.publish(fixture(3));
  assert.equal(await s.start(),3);
  assert.equal(await s.start('previous'),2);
  assert.equal(await s.start('offline'),3);
  assert.equal(await s.start(),3);
  assert.equal(s.calls.length,5);
  const four=fixture(4);
  s.publish(four);
  assert.equal(await s.start(),4);
  assert.equal(await s.start('previous'),3);
  assert.equal(await s.start('bundled'),2);
  await writeFile(join(s.dir,'.apex-updates','eclipse',four.meta.sha256+'.html'),'broken');
  assert.equal(await s.start('offline'),3);
  assert.equal(await s.start(),4);
  assert.equal(await s.start('previous'),3);
  assert.deepEqual(await readFile(join(s.dir,filename)),fixture(2).html);
});
test('corrupt, wrong channel, oversized, truncated or misleading updates leave the cache intact',async t=>{
  const s=await setup(t);
  s.publish(fixture(3));
  assert.equal(await s.start(),3);
  const four=fixture(4);
  for (const patch of [{format:5},{bytes:1},{bytes:1e9},{build:2},{build:3},{build:5},{channel:'atlas-live'},
    {sha256:'0'.repeat(64)},{revision:'not-a-rev'},{revision:'1'.repeat(12)}]) {
    s.publish({...four,meta:{...four.meta,...patch}});
    assert.equal(await s.start(),3);
  }
  s.publish({...four,html:four.html.subarray(0,20)});
  assert.equal(await s.start(),3);
  assert.equal(await s.start('normal',async()=>{throw Error('offline');}),3);
  assert.equal(await s.start('normal',async()=>new Response('',{status:403})),3);
  assert.equal(await s.start('normal',async()=>Response.json({object:{type:'blob',sha:'0'.repeat(40)}})),3);
  assert.equal(await s.start('offline'),3);
});
test('preview runs independently even next to a live cache and cannot arrive via live updates',async t=>{
  const s=await setup(t), preview=fixture(4);
  preview.meta.channel='eclipse-preview';
  s.publish(fixture(3));
  assert.equal(await s.start(),3);
  s.publish(preview);
  assert.equal(await s.start(),3);
  const requests=s.calls.length;
  await writeFile(join(s.dir,'release.json'),JSON.stringify(preview.meta));
  await writeFile(join(s.dir,filename),preview.html);
  assert.equal(await s.start(),4);
  assert.equal(await s.start('bundled'),4);
  assert.equal(s.calls.length,requests);
  await writeFile(join(s.dir,filename),'damaged');
  await assert.rejects(s.start(),/failed verification/);
});
test('bad bundle fails closed offline and recovers through the real update path',async t=>{
  const s=await setup(t);
  await writeFile(join(s.dir,filename),'broken');
  await assert.rejects(s.start('offline'),/No verified player/);
  assert.equal(await s.start(),2);
  assert.equal(s.calls.length,3);
});
test('the HTTP server exposes the verified document only',async t=>{
  const html=fixture(2).html;
  const server=serverFor(html);
  await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
  t.after(()=>server.close());
  const {request}=await import('node:http');
  const send=(path,method='GET',host='127.0.0.1:5196')=>new Promise((ok,fail)=>{
    const req=request({hostname:'127.0.0.1',port:server.address().port,path,method,headers:{Host:host}},res=>{
      let body='';
      res.on('data',chunk=>{body+=chunk;});
      res.on('end',()=>ok([res.statusCode,body]));
    });
    req.on('error',fail);req.end();
  });
  assert.deepEqual(await send('/'),[200,html.toString()]);
  assert.deepEqual(await send('/?profile=local-gpu','HEAD'),[200,'']);
  assert.deepEqual(await send('/release.json'),[404,'']);
  assert.deepEqual(await send('/','POST'),[404,'']);
  assert.deepEqual(await send('/','GET','other.test'),[404,'']);
});
