// Run with Node 24. No TypeScript tooling or network access needed.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { harbourServer } from './server.mjs';
const { Harbour, HZ } = await import('./session.mjs');
const fixture = JSON.parse(readFileSync(new URL('../../native/vancouver/relief.json', import.meta.url)));
const until = (game,tick) => { while(!game.sim.finished && game.sim.tick < tick) game.step(); };
const active = game => game.sim.ships.filter(s => s.alive && !s.escaped && s.side === 'A').length;
const team = n => fixture.units.findIndex(u=>u.groundKind==='infantry' && u.name.endsWith(String(n).padStart(2,'0')));
const intervention = {action:'move',ids:[team(2)],x:-1180,z:240};

test('the live integration matches every recorded body and casualty through 20 s, then runs to the last flight',()=>{
  const h = new Harbour();
  assert.deepEqual(h.roster,fixture.units);
  assert.equal(HZ,fixture.ticksPerSecond);
  for (const [i, frame] of fixture.frames.entries()) {
    until(h, i * HZ / fixture.fps);
    assert.deepEqual(h.state().frame, frame, 'frame ' + i);
  }
  until(h, h.limit);
  const end=h.state();
  assert.equal(end.flights,3);
  assert.equal(end.tick,1800);
  assert.equal(end.result.winner,'A');
  assert.equal(active(h),21);
  assert.equal(end.teams.filter(t=>t.status!=='lost').length,4);
  h.step();
  assert.deepEqual(h.state(),end);
  assert.throws(()=>h.issue(intervention));
});

test('move, pause, reserve cover, restore from input, then compare the full second half and outcome',()=>{
  const a=new Harbour();
  a.issue(intervention);
  const route=a.state().teams[1];
  assert.equal(route.status,'moving');
  assert.deepEqual(route.goal,[-1177,245]);
  assert.deepEqual(route.path.at(-1),route.goal);
  assert.ok(route.metres>=400 && route.metres<410);
  until(a,239);
  const save=JSON.parse(JSON.stringify(a.save()));
  const b=Harbour.restore(save);
  assert.deepEqual(a.state(),b.state());
  for(let tick=240;tick<=a.limit;tick+=20){
    until(a,tick);until(b,tick);assert.deepEqual(a.state(),b.state());
  }
  until(a,a.limit);until(b,b.limit);
  assert.equal(active(a),25);
  assert.equal(a.state().teams.filter(t=>t.status!=='lost').length,6);
  assert.equal(a.state().result.winner,'A');
  assert.deepEqual(a.state(),b.state());
  assert.deepEqual(a.sim.events,b.sim.events);
});

test('group destinations, stopped and returning teams, same-tick order history and atomic validation',()=>{
  const h=new Harbour(), ids=[team(7),team(8),team(9)];
  h.issue({action:'move',ids,x:-1910,z:700});
  const goals=h.state().teams.filter(t=>ids.includes(t.i)).map(t=>t.goal);
  assert.ok(goals.every(Boolean));
  assert.equal(new Set(goals.map(String)).size,3);
  until(h,20);
  h.issue({action:'stop',ids});
  assert.equal(h.state().teams[6].status,'exposed');
  h.issue({action:'cover',ids});
  assert.equal(h.state().teams[6].status,'moving');
  const before=h.save();
  for (const invalid of [{x:1200},{x:22},{x:-3000},{x:NaN},{z:Infinity},{ids:[]},{ids:[team(11)]},
    {ids:[0]},{ids:[team(2),team(2)]},{ids:[team(2),team(4)]},{action:'bad'}]) {
    assert.throws(()=>h.issue({...intervention,...invalid}));
    assert.deepEqual(h.save(),before);
  }
  assert.deepEqual(Harbour.restore(before).state(),h.state());
  assert.throws(()=>Harbour.restore(null));
  for (const invalid of [{tick:2000},{tick:-1},{seed:0},{orders:[null]},{orders:Array(257).fill({})},
    {orders:[{...intervention,tick:2},{...intervention,tick:1}]}]) assert.throws(()=>Harbour.restore({...before,...invalid}));
});

test('review applies all orders exactly once at the original tick, then lets a second run branch safely',()=>{
  const a=new Harbour();
  a.issue(intervention);
  until(a,44);
  a.issue({action:'stop',ids:[team(2)]});
  a.issue({action:'cover',ids:[team(2)]});
  until(a,1800);
  const review=a.review();
  assert.equal(review.orders.length,1);
  until(review,43);
  assert.equal(review.orders.length,1);
  until(review,44);
  assert.equal(review.orders.length,3);
  until(review,1800);
  assert.deepEqual(review.state(),a.state());
  assert.deepEqual(review.sim.events,a.sim.events);
  const retry=a.review();
  until(retry,35);
  retry.takeOver();
  assert.equal(retry.running,false);
  assert.equal(retry.state().replay,false);
  retry.issue({action:'stop',ids:[team(2)]});
  until(retry,45);
  assert.equal(retry.orders.length,2);
  assert.equal(a.orders.length,3);
  assert.deepEqual(retry.state(),Harbour.restore(retry.save()).state());
});

test('both clients share one paused session, reject stale inputs and leave the battle intact on failed import', async t=>{
  const server=harbourServer();
  await new Promise(ready=>server.listen(0,'127.0.0.1',ready));
  t.after(()=>server.close());
  const get=(path,init)=>fetch('http://127.0.0.1:'+server.address().port+path,init);
  const send=(action,payload={},epoch=1)=>get('/control',{method:'POST',headers:{'Content-Type':'application/json','X-Apex':'harbour'},body:JSON.stringify({epoch,action,...payload})});
  assert.equal((await get('/state',{headers:{origin:'https://example.org'}})).status,403);
  assert.equal((await get('/control',{method:'POST'})).status,403);
  assert.equal((await get('/server.mjs')).status,404);
  for (const path of ['/','/district.jpg','/relief.jpg','/chart.js','/console.js','/deck.css','/basemap.js','/rng.js','/pier.js']) {
    const response=await get(path);
    assert.equal(response.status,200, path);
    if(path.endsWith('.js')) assert.doesNotMatch(await response.text(),/from ['"]@\//);
    else assert.ok((await response.arrayBuffer()).byteLength>0);
  }
  assert.equal((await get('/native').then(r=>r.json())).linked,true);
  assert.equal((await send('move',intervention)).status,200);
  assert.equal((await send('step').then(r=>r.json())).tick,1);
  const save=await get('/checkpoint').then(r=>r.json());
  assert.equal((await send('load',{save:{...save,tick:9000}})).status,400);
  assert.deepEqual(await get('/checkpoint').then(r=>r.json()),save);
  assert.equal((await send('restart').then(r=>r.json())).tick,0);
  assert.equal((await send('step')).status,400);
  assert.equal((await send('load',{save},2).then(r=>r.json())).tick,1);
  assert.deepEqual(await get('/checkpoint').then(r=>r.json()),save);
});
