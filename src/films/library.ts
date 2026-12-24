import type { App } from '@/ui/app';
import { el,fmtTime } from '@/ui/dom';
import { CHAPTERS,FEATURES,PROLOGUE,PREMISE,findChapter,numberOf,nextChapter,buildChapter,type Chapter } from './chronicle';
import type { Cut } from '@/director/live';
import { arrivalAt } from '@/scenarios/arrival';
import { createArrivalSequence } from '@/rendering/arrivalSequence';
import { FilmTitles } from './titles';
import { FilmMatte } from '@/ui/director/matte';
import { FilmRecorder } from '@/ui/director/recorder';
import { freshSeed } from '@/core/rng';
import './library.css';

export interface FilmPage {
  id?:string;
  seed?:number;
  titles?:boolean;
  autoplay?:boolean;
  report?:{name:string; seconds:number; cuts:Cut[]; ended:boolean; id:string; seed:number};
}

function downloadLog(report:NonNullable<FilmPage['report']>){
  const a=el('a',{download:'APEX-'+report.id+'-s'+report.seed+'-cuts.json'});
  a.href=URL.createObjectURL(new Blob([JSON.stringify({clock:'simulation seconds',...report},null,2)],{type:'application/json'}));
  a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
}

// Reuse the timed asteroid sequence, including its exact impact window.
// This viewing is a historical re-enactment, never a win in the player's log.
function bahak(app:App,chapter:Chapter,page:FilmPage,record:boolean,done:(seconds:number,cuts:Cut[],complete:boolean)=>void){
  const host=el('div',{class:'wf-intercept'});
  let running=true,recording=false,started=false,elapsed=0,prior=0,disposed=false;
  const events=new AbortController();
  const back=el('button',{onclick:()=>finish(false)},'‹  War films');
  const pause=el('button',{onclick:()=>{running=!running;pause.textContent=running?'Pause':'Resume';}},'Pause');
  const capture=el('button',{onclick:()=>{if(recorder.recording)recorder.stop();else recorder.start('03-bahak');}},'Record');
  const root=el('section',{class:'screen wf-bahak'},[host,el('div',{class:'wf-burn'},[back,pause,capture])]);
  const scene=createArrivalSequence(host,app.prefs.graphics.quality==='low');
  const recorder=new FilmRecorder(scene.renderer.domElement,m=>app.toast(m));
  const matte=new FilmMatte(),titles=page.titles?new FilmTitles():undefined;
  function cleanup(){
    if(disposed)return;
    disposed=true;events.abort();recorder.dispose();matte.dispose();titles?.dispose();scene.dispose();
  }
  function finish(complete:boolean){if(disposed)return;cleanup();done(elapsed,[],complete);}
  function draw(now:number){
    if(disposed)return;
    if(!root.isConnected){cleanup();return;}
    const previous=elapsed;
    if(prior&&running&&!document.hidden)elapsed+=Math.max(0,Math.min(.25,(now-prior)/1000));
    prior=now;
    if(!started||elapsed!==previous){
      const state=arrivalAt(elapsed-20,-2.5);
      if(previous<20&&elapsed>=20)app.playUi('reaper_beam');
      if(previous<22.5&&elapsed>=22.5)app.playUi('nuclear_external');
      scene.update(state);matte.draw(scene.renderer,true);
      titles?.draw(scene.renderer,{chapter,elapsed,banner:elapsed>=23?{since:23,heading:'BAHAK  /  AFTER ACTION',line:'One quarter lost   ·   Six months won'}:undefined},true);
      if(!started&&record)recorder.start('03-bahak');
      started=true;
      if(recorder.recording)recorder.present();
    }
    if(recording!==recorder.recording){recording=recorder.recording;capture.textContent=recording?'Stop recording':'Record';}
    if(elapsed>=chapter.seconds){finish(true);return;}
    requestAnimationFrame(draw);
  }
  window.addEventListener('keydown',e=>{
    if(e.repeat)return;
    if(e.key==='Escape')finish(false);
    else if(e.key===' '&&!(e.target instanceof HTMLButtonElement)){e.preventDefault();pause.click();}
    else if(e.shiftKey&&e.key.toLowerCase()==='i')capture.click();
  },{signal:events.signal});
  app.ui.replaceChildren(root);
  requestAnimationFrame(draw);
}

export function playFilm(app:App,chapter:Chapter,page:FilmPage,record=false){
  const seed=page.seed??52;
  const done=(seconds:number,cuts:Cut[],complete:boolean)=>{
    const next=nextChapter(chapter.id);
    const resume={...page,seed,id:chapter.id,report:{name:chapter.name,id:chapter.id,seconds,seed,cuts,ended:complete}};
    if(complete&&page.autoplay&&!record&&next){
      // Free the prior renderer, then yield once to let the browser present
      // the transition before loading the next chapter.
      app.show('war_films',{...resume,id:next.id});
      const view=app.ui.firstElementChild;
      requestAnimationFrame(()=>{
        if(app.screen==='war_films'&&view?.isConnected)playFilm(app,next,{...page,id:next.id},false);
      });
    }else app.show('war_films',resume);
  };
  if(chapter.id==='bahak'){bahak(app,chapter,page,record,done);return;}
  app.startBattle(buildChapter(chapter,seed),{replay:true});
  app.battle?.studio.playChapter(chapter,record,page.titles!==false,(run,ended)=>done(run.elapsed,run.cuts,ended));
}

export function renderWarFilms(app:App,initial:FilmPage={}){
  let c=findChapter(initial.id??'muster');
  const heading=el('h1'), detail=el('p'), location=el('div',{class:'wf-loc'});
  const tip=el('small',{class:'wf-tip'});
  const rail=el('nav',{'aria-label':'Successful Refuse chapters'});
  const timeline=el('div',{class:'wf-timeline'});
  const seed=el('input',{type:'number','aria-label':'Film seed',min:1,max:4294967295,required:true,value:initial.seed??52});
  const labels=el('input',{type:'checkbox',checked:initial.titles!==false,'data-film':'titles'});
  const series=el('input',{type:'checkbox',checked:!!initial.autoplay,'data-film':'series'});
  const art=el('div',{class:'wf-cover','aria-hidden':'true'});
  const backstory=el('dialog',{class:'wf-origin','aria-label':'The first warning'},[
    el('small',{},'1800s CE   /   EDEN PRIME'),el('h2',{},'The first warning'),el('p',{},PROLOGUE),el('p',{},PREMISE),
    el('p',{},'The long lifespan and early awakening belong to this alternate timeline. Here the First Defence of Earth is only the beginning. The war lasts another nine years.'),
    el('button',{onclick:()=>backstory.close()},'Back to films'),
  ]);
  const start=(record:boolean,fromStart=false)=>{
    if(!seed.reportValidity())return;
    const entry=fromStart?CHAPTERS[0]:c;
    const page={id:entry.id,seed:seed.valueAsNumber,titles:labels.checked,autoplay:!record&&(fromStart||(series.checked&&!FEATURES.includes(entry)))};
    playFilm(app,entry,page,record);
  };
  const play=el('button',{class:'wf-play','data-film':'watch',onclick:()=>start(false)});
  const film=el('button',{class:'wf-record','data-film':'record',onclick:()=>start(true),
    title:'Save this chapter only. Recording ends at the cut or at the browser capture limit.'},'●   Record chapter');
  film.disabled=typeof MediaRecorder==='undefined'||typeof HTMLCanvasElement.prototype.captureStream!=='function';
  const command=el('button',{'data-film':'command',onclick:()=>{
    if(c.id==='bahak')app.show('arrival');
    else if(seed.reportValidity())app.startBattle(buildChapter(c,seed.valueAsNumber));
  }},'Take command');
  const all=[...CHAPTERS,...FEATURES];
  const items=all.map(chapter=>el('button',{'data-film-id':chapter.id,onclick:()=>choose(chapter)},[
    el('small',{},numberOf(chapter.id)),el('span',{},chapter.name),el('time',{},chapter.year)]));
  const act:Record<string,string>={citadel:'I    /    The warning',kharshan:'II   /    Holding the line',horizon:'III  /    The long war',charon:'IV   /    All routes to Sol'};
  for(const [i,chapter]of CHAPTERS.entries()){
    if(act[chapter.id])rail.append(el('div',{},act[chapter.id]));
    rail.append(items[i]);
  }
  // Long cuts stand apart from the nineteen. Play all never enters them.
  rail.append(el('div',{},'Features    /    Long cuts'),...items.slice(CHAPTERS.length));
  function choose(chapter:Chapter){
    c=chapter;
    items.forEach(b=>b.setAttribute('aria-current',String(b.dataset.filmId===c.id)));
    art.dataset.place=c.place;art.dataset.chapter=c.id;
    heading.textContent=c.name;
    location.textContent=numberOf(c.id)+'  /  '+c.year+' CE   ·   '+c.sector;
    detail.textContent=c.line;
    tip.textContent=(c.id==='bahak'?'Timed intercept   ·   Esc to return':'Live simulation   ·   Esc to take over')+
      '   ·   Shift + I to start or stop a take   ·   Keep the tab visible';
    const feature=FEATURES.includes(c);
    series.disabled=feature;
    play.textContent=feature?'▶   Watch film':series.checked?'▶   Watch from here':'▶   Watch chapter';
    film.textContent=feature?'●   Record film':'●   Record chapter';
    command.textContent=c.id==='bahak'?'Time the intercept':'Take command';
    const cues:[number,string][]=[];
    if(c.id==='bahak') cues.push([0,'Aratoht clear'],[17.5,'Final burn'],[20,'FTL exit'],[22.5,'Impact']);
    else{
      const config=buildChapter(c,52);
      for(const f of config.fleets)if(f.arrivalTime)cues.push([f.arrivalTime,f.name]);
      cues.sort((a,b)=>a[0]-b[0]);
      if(!cues.length)cues.push([0,'Opening formation']);
    }
    timeline.replaceChildren(el('b',{},fmtTime(c.seconds)+(c.seconds%1?'.5':'')+'  /  FILM LENGTH'),...cues.map(([t,name])=>
      el('span',{title:name},[el('time',{},fmtTime(t)+(t%1?'.5':'')),name])));
  }
  series.onchange=()=>choose(c);
  const last=initial.report, next=last&&nextChapter(last.id);
  const root=el('section',{class:'screen wf-page'},[
    el('header',{},[el('button',{onclick:()=>app.show('menu')},'‹  Operations'),el('b',{},'APEX   /   WAR FILMS'),
      el('button',{'data-film':'prologue',onclick:()=>backstory.showModal()},'1800s   /   Prologue'),
      el('button',{'data-film':'all',onclick:()=>start(false,true)},'Play all 19')]),
    el('div',{class:'wf-columns'},[rail,el('article',{},[art,
      el('div',{class:'wf-info'},[
        el('div',{class:'wf-kicker'},'SUCCESSFUL REFUSE  /  '+CHAPTERS.length+' CHAPTERS'),
        location,heading,detail,timeline,
        el('div',{class:'wf-controls'},[play,film,command]),
        el('div',{class:'wf-options'},[
          el('label',{},[labels,' Film titles']),el('label',{},[series,' Play next automatically']),
          el('label',{},['Seed ',seed]),el('button',{title:'Randomise seed',onclick:()=>seed.value=String(freshSeed())},'↻'),
        ]),
        tip,
      ]),
    ])]),
    last?el('footer',{},[el('span',{},(last.ended?'Finished':'Stopped')+'  /  '+last.name+'  ·  '+fmtTime(last.seconds)),
      last.cuts.length?el('button',{'data-film':'log',onclick:()=>downloadLog(last)},'Save shot log'):null,
      next?el('button',{'data-film':'next',onclick:()=>{choose(next);items[all.indexOf(next)].scrollIntoView({block:'nearest'});}},'Next   /   '+next.name+'  ›'):null]):null,
    backstory,
  ]);
  choose(c);
  requestAnimationFrame(()=>items[all.indexOf(c)]?.scrollIntoView({block:'nearest'}));
  return root;
}
