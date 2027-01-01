import { drawVancouverMap } from './basemap.js';
// Orthographic projection of the Vancouver district in city metres.
// The painted city is context only. Simulation positions and routes are authoritative.
const ice='#74e6ff', gold='#ffcf72', red='#ff6866';
const pad = n=> String(n).padStart(2,'0');
const TAU=Math.PI*2;
export class Chart {
  constructor(canvas,roster,send) {
    this.el=canvas;this.roster=roster;this.send=send;
    this.ctx=canvas.getContext('2d',{alpha:false});
    this.base=document.createElement('canvas');
    this.tip=document.querySelector('#tip');
    this.preset='district';
    this.w=0;this.h=0;
    new ResizeObserver(()=>this.resize()).observe(canvas);
    this.resize();
    this.bind();
  }
  resize(){
    this.w=this.el.clientWidth;this.h=this.el.clientHeight;
    this.dpr=Math.min(devicePixelRatio,2);
    for(const c of [this.el,this.base]){
      c.width=Math.round(this.w*this.dpr);c.height=Math.round(this.h*this.dpr);
      c.getContext('2d').setTransform(this.dpr,0,0,this.dpr,0,0);
    }
    if(this.preset) this.reset(this.preset);
    else this.paintBase();
  }
  reset(preset){
    const all=preset==='wide';
    const points=all && this.s ? this.s.frame.filter(a=>a[6]) : [];
    const x=points.map(a=>a[0]),z=points.map(a=>a[2]);
    const x0=Math.min(-2700,...x),x1=Math.max(2700,...x);
    const z0=Math.min(-1950,...z),z1=Math.max(1950,...z);
    this.k=Math.min((this.w-52)/(x1-x0),(this.h-48)/(z1-z0));
    this.cx=(x0+x1)/2;this.cz=(z0+z1)/2;
    this.paintBase(preset);
  }
  project(x,z){return [this.w*.5+(x-this.cx)*this.k,this.h*.5-(z-this.cz)*this.k]}
  unproject(x,y){return [this.cx+(x-this.w*.5)/this.k,this.cz-(y-this.h*.5)/this.k]}
  zoom(by,x=this.w/2,y=this.h/2){
    const [a,b]=this.unproject(x,y);
    this.k=Math.max(Math.min(this.w,this.h)/16500,Math.min(this.k*by,1.5));
    const [c,d]=this.unproject(x,y);
    this.cx+=a-c;this.cz+=b-d;
    this.paintBase();
  }
  focus(){
    const rows=this.s.focus.map(i=>this.s.frame[i]).filter(r=>r[6]);
    if (!rows.length)return;
    this.cx=rows.reduce((a,r)=>a+r[0],0)/rows.length;
    this.cz=rows.reduce((a,r)=>a+r[2],0)/rows.length;
    this.k=Math.min(.65,...rows.map(r=>Math.min(this.w/(Math.abs(r[0]-this.cx)*2+420),
      this.h/(Math.abs(r[2]-this.cz)*2+420))));
    this.paintBase();
  }
  paintBase(preset=''){
    this.preset=preset;
    for(const id of ['district','wide'])document.getElementById(id).setAttribute('aria-pressed',String(id===preset));
    this.cx=Math.max(-8000,Math.min(8000,this.cx));this.cz=Math.max(-9000,Math.min(9000,this.cz));
    const c=this.base.getContext('2d'), {w,h,k}=this;
    if(w<1 || h<1 || k<=0)return;
    const [ox,oy]=this.project(0,0);
    drawVancouverMap(c,{w,h,cx:this.cx/1000,cz:this.cz/1000,scale:k*1000});
    c.save();
    c.fillStyle='#01112130';c.fillRect(0,0,w,h);
    c.translate(ox,oy);c.scale(k,-k);
    c.setLineDash([4/k,6/k]);c.lineWidth=1/k;c.strokeStyle='#82b4c8a0';
    for(const side of [-1,1])c.strokeRect(770*side,-1950,1930*side,3900);
    const gate=this.s?.gate??-420;
    c.setLineDash([8/k,5/k]);c.strokeStyle='#ffbf65b8';
    c.beginPath();c.moveTo(-2700,gate);c.lineTo(2700,gate);c.stroke();
    c.restore();
    c.textBaseline='middle';
    const scale=[10,20,50,100,200,500,1000,2000].filter(m=>m*k<=100).at(-1)||10;
    c.fillStyle='#9ab5c9';c.fillRect(19,h-20,scale*k,1);
    for(const x of [19,19+scale*k])c.fillRect(x,h-23,1,7);
    c.fillStyle='#afc5d8';c.font='10px Consolas,monospace';c.textAlign='left';
    c.fillText(scale+' m',19,h-32);
    c.textAlign='center';c.fillText('N',w-30,22);
    c.beginPath();c.moveTo(w-30,32);c.lineTo(w-36,48);c.lineTo(w-30,44);c.lineTo(w-24,48);c.closePath();c.fill();
    this.draw();
  }
  update(s) {
    this.s=s;
    if(this.preset==='wide' && this.s.frame.some(r=>{
      if(!r[6])return false;
      const [x,y]=this.project(r[0],r[2]);return x<8||y<8||x>this.w-8||y>this.h-8;
    }))this.reset('wide');
    else this.draw();
  }
  draw(){
    const {s,ctx:c,w,h,roster}=this;
    if(!s||!this.base.width||!this.base.height)return;
    c.drawImage(this.base,0,0,w,h);
    this.hits=[];
    const project=(x,z)=>this.project(x,z);
    function line(x,z,x1,z1,col,width=1){
      c.beginPath();c.moveTo(...project(x,z));c.lineTo(...project(x1,z1));c.strokeStyle=col;c.lineWidth=width;c.stroke();
    }
    for(const t of s.teams)if(t.goal && ['moving','seeking'].includes(t.status)){
      const on=s.focus.includes(t.i);
      const row=s.frame[t.i], path=t.path??[[row[0],row[2]],t.goal];
      c.beginPath();for(const p of path)c.lineTo(...project(...p));
      c.lineWidth=on?2:1;c.strokeStyle=on?gold:ice;
      if(!t.path)c.setLineDash([4,5]);c.stroke();c.setLineDash([]);
      const [x,y]=project(...t.goal);c.strokeRect(x-4,y-4,8,8);
    }
    for(const a of s.streams){
      line(a[0],a[2],a[3],a[5],'#ff43364d',5);
      line(a[0],a[2],a[3],a[5],'#ff806a',1.4);
    }
    for(const a of s.effects){
      if(a[1]==='trail')line(a[2],a[4],a[5],a[7],a[8]?gold:ice,1);
      else {
        const t=(s.tick-a[0])/19;
        c.beginPath();c.arc(...project(a[2],a[4]),3+t*20,0,TAU);
        c.strokeStyle='rgba(255,167,101,'+(1-t)+')';c.lineWidth=1.8;c.stroke();
      }
    }
    // Keep infantry on top and pickable even below an aircraft.
    const indices=this.roster.map((_,i)=>i).sort((a,b)=>priority(a)-priority(b));
    for (const i of indices){
      const u=this.roster[i],r=s.frame[i];
      if(!r[6])continue;
      const [x,y]=project(r[0],r[2]);
      if(x<-24||x>w+24||y<-24||y>h+24)continue;
      const squad=u.groundKind==='infantry', hostile=u.team==='B', on=s.focus.includes(i);
      const colour=on?gold:hostile?red:u.groundKind&&!squad?'#9ebad1':ice;
      const thin=this.k<.09;
      const size=squad?(thin?(on?6:4.5):on?12:this.k<.13?8:10)
        :hostile?(u.role==='reaper_capital'?12:7)*(thin?.7:1):u.groundKind?(thin?2.5:4):thin?4:6;
      c.save();c.translate(x,y);
      c.strokeStyle='#05131f';c.lineWidth=2.5;c.fillStyle=colour;
      c.lineJoin='round';
      if(squad){
        if(on){c.beginPath();c.arc(0,0,size+4,0,TAU);c.strokeStyle=gold;c.lineWidth=1.4;c.stroke()}
        c.beginPath();c.arc(0,0,size,0,TAU);c.strokeStyle='#00101a';c.lineWidth=2.5;c.stroke();c.fill();
        c.font='bold '+(size<9?9:11)+'px Arial';c.textAlign='center';c.textBaseline='middle';
        c.fillStyle='#051623';if(!thin)c.fillText(pad(this.teamsIndex(i)+1),0,.5);
      }else if(u.groundKind){
        c.rotate(Math.PI/4);c.strokeRect(-size,-size,size*2,size*2);c.fillRect(-size,-size,size*2,size*2);
        if(!thin && u.groundKind==='tower'){c.lineWidth=1;c.strokeStyle=colour;c.strokeRect(-7,-7,14,14)}
      }else{
        c.rotate(Math.atan2(r[3],r[5]));
        c.beginPath();c.moveTo(0,-size-2);c.lineTo(size,size);c.lineTo(0,size*.42);c.lineTo(-size,size);c.closePath();
        c.stroke();c.fill();
        if(hostile && r[8]){
          c.beginPath();c.arc(0,0,size+3,.1,Math.PI-.1);
          c.strokeStyle=red;c.lineWidth=1.4;c.stroke();
        }
      }
      c.restore();
      this.hits.push({x,y,i,r:Math.max(9,size+4),squad});
    }
    const visible=this.hits.length,total=s.frame.filter(a=>a[6]).length;
    document.querySelector('#meter').textContent=visible+' / '+total+' in view';
    function priority(i){return s.focus.includes(i)?4:roster[i].groundKind==='infantry'?3:roster[i].team==='B'?2:roster[i].groundKind?0:1}
  }
  teamsIndex(i){return this.s.teams.findIndex(t=>t.i===i)}
  bind(){
    const canvas=this.el;
    const coords=e=>{const r=canvas.getBoundingClientRect();return [e.clientX-r.left,e.clientY-r.top]};
    const hit=(x,y)=>this.hits?.map(p=>({...p,d:Math.hypot(x-p.x,y-p.y)}))
      .filter(p=>p.d<=p.r).sort((a,b)=>Number(b.squad)-Number(a.squad)||a.d-b.d)[0];
    let drag;
    canvas.addEventListener('wheel',e=>{
      e.preventDefault();this.tip.hidden=true;this.zoom(e.deltaY<0?1.26:1/1.26,...coords(e));
    },{passive:false});
    canvas.onpointerdown=e=>{
      if(!this.s || !e.isPrimary || e.button!==0)return;
      canvas.setPointerCapture(e.pointerId);
      const [x,y]=coords(e);drag={x,y,cx:this.cx,cz:this.cz,pan:false};this.tip.hidden=true;
    };
    canvas.onpointermove=e=>{
      if(!e.isPrimary||!this.s)return;
      const [x,y]=coords(e);
      if(drag){
        if(Math.hypot(x-drag.x,y-drag.y)>5)drag.pan=true;
        if(drag.pan){this.cx=drag.cx-(x-drag.x)/this.k;this.cz=drag.cz+(y-drag.y)/this.k;this.paintBase()}
        return;
      }
      const spot=hit(x,y);
      this.tip.hidden=!spot;
      if(spot){
        const i=spot.i;
        this.tip.textContent=this.roster[i].name+'  ·  '+Math.round(100*this.s.frame[i][7])+'%';
        this.tip.style.left=Math.min(x+14,this.w-this.tip.offsetWidth-8)+'px';
        this.tip.style.top=Math.max(5,y-47)+'px';
      }
    };
    canvas.onpointerleave=()=>this.tip.hidden=true;
    canvas.onpointercancel=()=>drag=null;
    canvas.onpointerup=e=>{
      if(!drag||!e.isPrimary)return;
      const pan=drag.pan;drag=null;
      if(pan)return;
      const [x,y]=coords(e), spot=hit(x,y);
      if(spot?.squad){this.send('select',spot.i,e.shiftKey);return}
      this.send('move',this.unproject(x,y).map(Math.round));
    };
  }
}
