import * as THREE from 'three';
import type { ChronicleDirector } from './direction';
import { numberOf } from './chronicle';

// Only a small strip of text is rasterised, once per new caption. It is
// composed into the WebGL canvas after the matte, so recordings and stills
// get exactly what the film viewer sees, without the theatre controls.
export class FilmTitles {
  private readonly scene=new THREE.Scene();
  private readonly lens=new THREE.OrthographicCamera(-1,1,1,-1,0,2);
  private readonly ink=new THREE.MeshBasicMaterial({transparent:true,depthWrite:false,depthTest:false,toneMapped:false});
  private readonly strip=new THREE.Mesh(new THREE.PlaneGeometry(2,2),this.ink);
  private readonly canvas=document.createElement('canvas');
  private key='';
  constructor(){
    this.canvas.width=1664;this.canvas.height=216;
    const map=new THREE.CanvasTexture(this.canvas);
    map.colorSpace=THREE.SRGBColorSpace;
    map.minFilter=THREE.LinearFilter;map.generateMipmaps=false;
    this.ink.map=map;this.lens.position.z=1;this.scene.add(this.strip);
  }
  draw(renderer:THREE.WebGLRenderer,run:Pick<ChronicleDirector,'chapter'|'banner'|'elapsed'>,bars:boolean){
    const {width,height}=renderer.domElement;
    if(!width||!height)return;
    const {chapter,elapsed}=run;
    // The historical record is explicitly separate from the outcome of a
    // particular running simulation. Neither card sets a result or a win.
    let banner=run.banner;
    if(chapter.id==='citadel'&&elapsed>=5.6&&elapsed<10.2&&(!banner||banner.since<2.5))
      banner={since:5.6,heading:'APEX RECORD  /  EDEN PRIME  /  1800s CE',line:'Javik woke three centuries early'};
    if(chapter.id==='second-earth'&&elapsed>=chapter.seconds-5)
      banner={since:chapter.seconds-5,heading:'APEX EPILOGUE  /  EARTH  /  2195 CE',line:'Sol held. The cycle ended here.'};
    const arrival=banner&&elapsed>=banner.since?banner:undefined;
    const time=arrival?elapsed-arrival.since:elapsed;
    const card=arrival&&arrival.heading.startsWith('APEX');
    // A commander's move carries its own heading: whose order it is, and what.
    const staff=arrival&&/^(FLEET COMMAND|HOSTILE MOVEMENT)/.test(arrival.heading);
    const hostile=arrival&&arrival.heading.startsWith('HOSTILE');
    const hold=arrival&&!card?2.95:4.6;
    if(time<0||time>=hold)return;
    const label=arrival?arrival.heading:chapter.year+' CE   /   '+chapter.sector;
    const title=arrival?arrival.line:chapter.name;
    const key=label+'|'+title;
    if(this.key!==key){
      const ctx=this.canvas.getContext('2d')!;
      const w=this.canvas.width,h=this.canvas.height;
      ctx.clearRect(0,0,w,h);
      const shade=ctx.createLinearGradient(0,0,w,0);
      shade.addColorStop(0,'#021022ba');shade.addColorStop(.6,'#03101a70');shade.addColorStop(1,'#04172a00');
      ctx.fillStyle=shade;ctx.fillRect(0,0,w,h);
      const accent=hostile?'#ff8f6b':arrival&&!card?'#9cdeff':'#ffbf69';
      ctx.fillStyle=accent;ctx.fillRect(0,24,6,163);
      ctx.font='500 33px "IBM Plex Mono", monospace';
      ctx.fillText((card||staff?'':(arrival?'CONTACT':('APEX  '+numberOf(chapter.id)))+'   /   ')+label.toUpperCase(),44,69,w-100);
      ctx.font='600 77px "Barlow Condensed", sans-serif';ctx.fillStyle='#f2faff';
      ctx.fillText(title.toUpperCase(),42,158,w-125);
      this.ink.map!.needsUpdate=true;this.key=key;
    }
    const a=Math.min(1,time/.42,(hold-time)/.65);
    this.ink.opacity=a*a*(3-2*a);
    const size=Math.min(.78,Math.max(.4,height/width*.81));
    const h=size*width/height*this.canvas.height/this.canvas.width;
    const inset=bars?Math.max(0,1-width/height/2.39):0;
    this.strip.scale.set(size,h,1);
    this.strip.position.set(-.9+size,-.91+inset+h,0);
    const previous=renderer.autoClear;renderer.autoClear=false;
    try{renderer.render(this.scene,this.lens);}finally{renderer.autoClear=previous;}
  }
  dispose(){this.strip.geometry.dispose();this.ink.map?.dispose();this.ink.dispose();}
}
