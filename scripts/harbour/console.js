import { Chart } from './chart.js';

const el=id=>document.getElementById(id);
const text=(id,t)=>{if(el(id).textContent!==t) el(id).textContent=t};
const pad=i=>String(i).padStart(2,'0');
const time=t=>pad(Math.floor(t/60))+':'+pad(Math.floor(t%60))+'.'+pad(Math.round(t*100)%100);
let s,roster,chart,shown='',lastAlert,online=true,logKey='',initialised=false;
const live=ids=>ids.filter(i=>s.frame[i]?.[6]);
function notice(message){
  clearTimeout(lastAlert);text('notice',message);el('notice').hidden=false;
  lastAlert=setTimeout(()=>el('notice').hidden=true,3200);
}
async function fetchJSON(url,data){
  const r=await fetch(url,data===undefined?{}:{method:'POST',headers:{'Content-Type':'application/json','X-Apex':'harbour'},body:JSON.stringify(data)});
  const result=await r.json();
  if(!r.ok)throw Error(result.error||'Request failed');
  return result;
}
// Serialise controls without silently dropping quick selections or clicks.
// Keep the original epoch so a delayed click cannot affect a new battle.
let pending=Promise.resolve();
function send(action,payload={}){
  if(!s || !online)return notice('Reconnect to Harbour Command first');
  const command={action,...payload,epoch:s.epoch};
  pending=pending.then(async()=>{
    try {apply(await fetchJSON('/control',command))}
    catch(e){notice(e.message)}
  });
  return pending;
}
function choose(i,add){
  let ids=[i];
  if(add){
    const chosen=live(s.focus);
    ids=chosen.includes(i)?chosen.filter(k=>k!==i):chosen.concat(i);
    if(!ids.length)ids=[i];
  }
  return send('select',{ids});
}
function mapEvent(type,p,add){
  if(type==='select')return choose(p,add);
  if(s.replay)return notice('Take command before issuing a new order');
  if(s.result)return;
  const ids=live(s.focus);
  if(!ids.length)return notice('Select a surviving squad first');
  send('move',{ids,x:p[0],z:p[1]});
}
const groups=[];
function teams(){
  const ids=s.teams.map(t=>t.i);
  const add=(root,title,handler)=>{
    const b=document.createElement('button');b.textContent=title;b.onclick=handler;root.append(b);return b;
  };
  for(const [label,indices] of [['West',ids.slice(0,3)],['East',ids.slice(3,6)],['UNSC',ids.slice(6)]]){
    const row=document.createElement('div');row.className='group';
    const group=add(row,label,()=>send('select',{ids:live(indices)}));
    group.className='groupName';group.title='Select all surviving '+label+' squads';
    const buttons=indices.map(i=>{
      const b=add(row,pad(ids.indexOf(i)+1),e=>choose(i,e.shiftKey));
      b.id='sq'+i; b.setAttribute('aria-label',roster[i].name);
      return [b,i];
    });
    groups.push({indices,group,buttons});el('teams').append(row);
  }
}
function apply(next){
  if(s && next.revision<=s.revision)return;
  const newRound=next.epoch!==s?.epoch;
  s=next;
  if(!groups.length)teams();
  if(newRound){shown='';el('briefing').hidden=true;el('tip').hidden=true}
  chart.update(s);
  if(newRound)chart.reset('district');
  const chosen=live(s.focus);
  const active=s.teams.filter(t=>t.status!=='lost').length;
  const allied=s.frame.filter((r,i)=>r[6]&&roster[i].team==='A').length;
  const enemies=s.frame.filter((r,i)=>r[6]&&roster[i].team==='B').length;
  for(const {group,buttons,indices} of groups){
    group.disabled=!live(indices).length;
    for(const [b,i] of buttons){
      const status=s.teams.find(t=>t.i===i).status;
      b.title=roster[i].name+' · '+status;
      b.disabled=!s.frame[i][6];b.classList.toggle('walking',['moving','seeking'].includes(status));
      b.setAttribute('aria-pressed',String(chosen.includes(i)));
    }
  }
  const selected=s.teams.filter(t=>chosen.includes(t.i));
  const one=chosen.length===1?selected[0]:null;
  const statuses=Array.from(new Set(selected.map(t=>t.status)));
  const current=statuses.length===1?({cover:'In cover',moving:'Moving',blocked:'Blocked',exposed:'Exposed',seeking:'Seeking'})[statuses[0]]:chosen.length?'Mixed':'Lost';
  text('who',one?roster[one.i].name:chosen.length?chosen.length+' squads selected':'Select a new squad');
  text('status',current);
  let help='Click a street on the same bank to move. Pause to review the route.';
  if(!active)help='No ground squads remain. The surviving defenders will continue.';
  else if(!chosen.length)help='Your selection was lost. Choose a surviving team.';
  else if(statuses.includes('blocked'))help='No open route for at least one squad. Choose another street.';
  else if(statuses.includes('exposed'))help='A squad has stopped in the open. Use Find cover to return to a kerb.';
  else if(one?.path)help=one.metres+' m to cover · About '+one.eta+' s. '+(one.eta>(s.limit-s.tick)/s.hz?'The last flight may leave first.':'The solid line follows the streets.');
  else if(selected.some(t=>t.goal && t.status!=='cover'))help=s.running?'Dashes mark destinations. Pause to check the route.':'Each square marks a reserved spot. Choose one squad for its ETA.';
  if(s.replay)help='Replaying recorded orders. Take command to pause here and choose a new route.';
  el('take').hidden=!s.replay;
  if(s.result)help='The operation is over. Save the outcome or restart.';
  text('instruction',help);
  for(const id of ['stop','cover'])el(id).disabled=!chosen.length||!!s.result||s.replay;
  el('find').disabled=!chosen.length;
  text('survivors',active+' / '+s.teams.length+' alive');
  text('numOrders',s.orders+' order'+(s.orders===1?'':'s'));
  text('allies',pad(allied));text('enemy',pad(enemies));
  text('clock',time(s.tick/s.hz));text('mode',s.result?'Complete':s.replay?(s.running?'Replay':'Review'):s.running?'Running':s.tick?'Paused':'Ready');
  text('counter',s.flights+' / 3 clear');
  el('elapsed').value=s.tick;el('elapsed').max=s.limit;
  document.querySelectorAll('.rail i').forEach((e,i)=>e.classList.toggle('clear',i<s.flights));
  text('play',s.result?'Results':s.running?'Pause':s.tick?'Resume':'Start battle');
  el('play').classList.toggle('on',s.running);
  el('step').disabled=s.running||!!s.result;
  el('speed').value=s.speed===.25?'.25':String(s.speed);
  const key=JSON.stringify(s.log);
  if(key!==logKey){
    logKey=key;
    el('log').replaceChildren(...s.log.map(e=>{
      const li=document.createElement('li'), stamp=document.createElement('time');
      li.className=e.kind;stamp.textContent=time(e.t/s.hz).slice(0,5);
      li.append(stamp,document.createTextNode(e.text));return li;
    }));
  }
  if(s.result&&shown!==s.epoch){
    const win=s.result.winner==='A';
    text('outcome',win?'Vancouver held':'Terminal lost');
    text('reason',s.result.reason);
    text('scores',allied+' allies left · '+active+' squads survived'+(win&&active>=6?' · Commendation earned':''));
    el('briefing').hidden=false;shown=s.epoch;
  }
  text('native',s.linked?'3D viewer linked':'3D viewer ↗');
}
function dialog(which,cb){
  const [title,body,ok]={
    branch:['Take command here?','The battle will stay paused. Your next orders replace the rest of this replay.','Take command'],
    reset:['Restart the battle?','The current run will be lost. Download a save first to keep it.','Restart'],
    load:['Restore checkpoint?','This replaces the current run and pauses at the saved tick.','Restore'],
    guide:['Field guide','','Close'],godot:['Live 3D viewer','','Close']
  }[which];
  for(const id of ['guide','godot'])el(id).hidden=id!==which;
  text('confirmText',body);text('dialogTitle',title);text('ok',ok);
  el('cancel').hidden=!cb;
  const modal=el('modal');modal.returnValue='';
  modal.onclose=()=>{if(modal.returnValue==='ok')cb?.()};
  modal.showModal();
}
function setup(){
  el('play').onclick=()=>s.result?el('briefing').hidden=false:send('run',{on:!s.running});
  el('step').onclick=()=>send('step');
  el('speed').onchange=e=>send('speed',{speed:Number(e.target.value)});
  el('reset').onclick=()=>dialog('reset',()=>send('restart'));
  el('again').onclick=()=>send('restart');
  el('review').onclick=()=>send('review');
  el('take').onclick=async()=>{
    if(s.running)await send('run',{on:false});
    if(s.replay&&!s.running)dialog('branch',()=>send('branch'));
  };
  el('inspect').onclick=()=>el('briefing').hidden=true;
  el('help').onclick=()=>dialog('guide');
  el('native').onclick=()=>dialog('godot');
  el('find').onclick=()=>chart.focus();
  for(const id of ['stop','cover'])el(id).onclick=()=>send(id,{ids:live(s.focus)});
  for(const id of ['district','wide'])el(id).onclick=()=>chart.reset(id);
  el('plus').onclick=()=>chart.zoom(1.5);el('minus').onclick=()=>chart.zoom(1/1.5);
  el('save').onclick=async()=>{
    try {
      const record=await fetchJSON('/checkpoint');
      const a=document.createElement('a');a.href=URL.createObjectURL(new Blob([JSON.stringify(record)],{type:'application/json'}));
      a.download='Joint-Relief-tick-'+record.tick+'.json';a.click();setTimeout(()=>URL.revokeObjectURL(a.href),1500);
    }catch(e){notice(e.message)}
  };
  el('load').onclick=()=>el('upload').click();
  el('upload').onchange=async e=>{
    const file=e.target.files[0];e.target.value='';
    if(!file)return;
    if(file.size>65536)return notice('Choose a Harbour Command checkpoint under 64 KB');
    try{const save=JSON.parse(await file.text());dialog('load',()=>send('load',{save}))}
    catch{notice('Cannot read this checkpoint')}
  };
  window.onkeydown=e=>{
    if(e.repeat||el('modal').open||e.target.tagName==='SELECT'||!s||e.ctrlKey||e.altKey||e.metaKey)return;
    if(e.code==='Space'){e.preventDefault();el('play').click()}
    if(e.key==='.')el('step').click();
    if(e.key==='Escape')chart.reset('district');
  };
}
async function refresh(){
  try {
    if(!chart){
      roster=await fetchJSON('/roster');
      chart=new Chart(el('chart'),roster,mapEvent);
    }
    const data=await fetchJSON('/state');
    if(!online){s=null;online=true}
    apply(data);
    if(!initialised){setup();initialised=true}
    text('link','APEX  /  '+s.hz+' Hz   ·   Local');
  }catch(e){
    if(online)console.error('Harbour Command',e);
    online=false;
    text('link','Connection lost · Retrying');
  }
  setTimeout(refresh,online?(s.running?42:180):1200);
}
refresh();
