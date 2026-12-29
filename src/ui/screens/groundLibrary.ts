import { groundPreset, haloPreset, readGroundSetup, planCost, type GroundSetup } from '@/scenarios/groundBattle';
import { el } from '../dom';

const key='apex.ground.layouts.v1';
const draftKey='apex.ground.draft.v1';

export function saveDraft(setup:GroundSetup){
  try{localStorage.setItem(draftKey,JSON.stringify(setup));}catch{/* File export still works in private mode. */}
}
export function lastDraft(){
  try{return readGroundSetup(JSON.parse(localStorage.getItem(draftKey)??'null'));}catch{return;}
}

export function groundLibrary(current:GroundSetup,apply:(setup:GroundSetup)=>void){
  const dialog=el('dialog',{class:'gb-library','aria-label':'Ground layouts'});
  const feedback=el('p',{role:'status'});
  const name=el('input',{value:current.name,maxLength:48,'aria-label':'Layout name'});
  const button=(label:string,fn:()=>void)=>el('button',{onclick:fn},label);
  const saved=el('div',{class:'gb-saved'});
  const load=(data:GroundSetup)=>{
    dialog.close();apply(readGroundSetup(data));
  };
  const layout=()=>({...current,name:name.value.trim()||'Vancouver defence'});
  let entries:GroundSetup[]=[],readable=true;
  try{
    entries=JSON.parse(localStorage.getItem(key)??'[]').map(readGroundSetup);
  }catch{
    readable=false;feedback.textContent='Local layouts unavailable. Use file import and export.';
  }
  function store(list:GroundSetup[]){
    if(!readable)return;
    try{
      localStorage.setItem(key,JSON.stringify(list));
      entries=list;showEntries();
    }catch{feedback.textContent='Storage is full or blocked. Export a file to keep your layout.';}
  }
  function showEntries(){
    saved.replaceChildren(...entries.map(s=>{
      const remove=button('Delete',()=>{
        if(remove.textContent!=='Confirm'){remove.textContent='Confirm';return;}
        store(entries.filter(e=>e!==s));
      });
      return el('div',{},[el('span',{},[el('b',{},s.name),el('small',{},s.plan.units.length+' units  /  '+planCost(s.plan.units)+' pts  /  seed '+s.seed)]),
        button('Load',()=>load(s)),remove]);
    }));
    if(!entries.length)saved.append(el('p',{},'No layouts saved in this browser yet.'));
  }
  const save=button('Save layout',()=>{
    const data=layout();
    const other=entries.filter(e=>e.name!==data.name);
    if(other.length!==entries.length && save.textContent!=='Replace saved?'){
      save.textContent='Replace saved?';return;
    }
    store([data,...other]);
    if(entries[0]===data)load(data);
  });
  save.className='gb-primary';save.disabled=!readable;
  name.oninput=()=>save.textContent='Save layout';
  function download(){
    const data=layout();
    const link=el('a',{download:(data.name.replace(/[^\w-]+/g,'-')||'Vancouver')+'.ground.json',
      href:URL.createObjectURL(new Blob([JSON.stringify(data,null,2)],{type:'application/json'}))});
    link.click();setTimeout(()=>URL.revokeObjectURL(link.href),10000);
  }
  const file=el('input',{type:'file',hidden:true,accept:'.json,application/json'});
  file.onchange=async()=>{
    const f=file.files?.[0];if(!f)return;
    try{
      if(f.size>100000)throw new Error();
      const layout=readGroundSetup(JSON.parse(await f.text()));
      if(dialog.open)load(layout);
    }catch{feedback.textContent='Could not read that layout. Choose a valid Vancouver ground JSON file.';}
    file.value='';
  };
  const draft=lastDraft();
  showEntries();
  dialog.append(el('header',{},[el('strong',{},'Ground layouts'),button('Close',()=>dialog.close())]),
    el('section',{},[name,save]),
    el('h3',{},'Starting formations'),
    el('section',{},[
      ...(['west','east','harbour'] as const).map((area,i)=>button(['West End','East Bank','Harbour'][i],
        ()=>load(groundPreset(current.seed,area)))),
      button('Halo · Joint relief',()=>load(haloPreset(current.seed))),
      button('Empty map',()=>load({...current,name:'New defence',plan:{...current.plan,units:[]}})),
      draft&&JSON.stringify(draft)!==JSON.stringify(current)?button('Last draft',()=>load(draft)):null,
    ]),
    el('h3',{},'Saved on this device'),saved,
    el('section',{},[button('Import JSON',()=>file.click()),button('Export JSON',download),file]),feedback);
  dialog.onclose=()=>dialog.remove();
  return dialog;
}
