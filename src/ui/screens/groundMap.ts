import { groundRadius, GROUND_EDGE, type GroundKind, type GroundVariant, type MapPoint } from '@/simulation/groundPlan';
import { PIER } from '@/simulation/vancouver';
import { drawVancouverMap, type VancouverMapCamera } from './vancouverBasemap';
import { CONTACT, groundIcon, type HaloPost } from '../sol';
import { el } from '../dom';

const glyphs:Record<GroundKind|HaloPost,string>={
  unscSquad:'M2 7 12 1 22 7V12L12 6 2 12ZM5 12 12 8 19 12V16L12 12 5 16ZM10 16H14V22H10Z',
  kestrel:'M1 4H5V10H1ZM19 4H23V10H19ZM1 15H5V21H1ZM19 15H23V21H19ZM7 5 10 2H14L17 5V20H7ZM9 8V11H15V8Z',
  veil:'M12 4 16 10 12 17 8 10ZM7 4Q-3 14 8 21L10 17Q4 13 7 4ZM17 4Q27 14 16 21L14 17Q20 13 17 4Z',
  infantry:'M3 9 12 3 21 9V13L12 7 3 13ZM3 16 12 10 21 16V20L12 14 3 20Z',
  rover:'M2 7H5V21H2ZM19 7H22V21H19ZM7 9H10V2H14V9H17V20H7Z',
  bastion:'M12 1 21 5V12L19 17 12 23 5 17 3 12V5ZM12 5 6 8V12L8 16 12 19Z',
  artillery:'M4 14H7L18 2 21 5 11 15V18H18V21H3V18H5Z M5 11 14 2 16 4 7 13Z',
  silo:'M9 7 12 1 15 7V14L18 18H6L9 14ZM3 20H21V22H3Z',
  hades:'M2 10 5 4 8 10V19H2ZM9 7 12 1 15 7V19H9ZM16 10 19 4 22 10V19H16Z',
  tower:'M10 1H14V11L19 7V12L16 15 21 21H3L8 15 5 12V7L10 11Z',
};
const paths=new Map<GroundKind|HaloPost,Path2D>();
export function insignia(kind:GroundKind|HaloPost){
  const node=el('i');
  node.innerHTML='<svg viewBox="0 0 24 24" aria-hidden="true"><path fill="currentColor" fill-rule="evenodd" d="'+glyphs[kind]+'"/></svg>';
  return node;
}

export interface Mark extends MapPoint {kind:GroundKind;variant?:GroundVariant;yaw?:number}
type Pixel={x:number;y:number};
export type Box={a:MapPoint;b:MapPoint};
export function inside(p:MapPoint,{a,b}:Box){
  return (p.x-a.x)*(p.x-b.x)<=0 && (p.z-a.z)*(p.z-b.z)<=0;
}

/** Only invalidate terrain on a camera change. Pointer and order updates
 * redraw the small symbol layer once per frame, even while painting. */
export class GroundMap {
  private base=el('canvas',{'aria-hidden':'true'});
  canvas=el('canvas',{'aria-label':'Vancouver deployment map',tabIndex:0});
  private camera:VancouverMapCamera={cx:0,cz:0,w:0,h:0,scale:1};
  private level=1;
  private frame=0;
  private dirty=true;
  private observer:ResizeObserver;
  private panStart?:{cx:number;cz:number;x:number;y:number};
  host:HTMLElement;
  onChange?:()=>void;
  constructor(private overlay:(g:CanvasRenderingContext2D)=>void){
    const zoom=(v:number,label:string,title:string)=>el('button',{title,'aria-label':title,onclick:()=>this.zoom(v)},label);
    this.host=el('div',{class:'gb-map'},[this.base,this.canvas,el('div',{class:'gb-zoom'},[
      zoom(1.42,'+','Zoom in'),zoom(0,'⌖','Fit district'),zoom(1/1.42,'−','Zoom out')])]);
    this.canvas.oncontextmenu=e=>e.preventDefault();
    this.canvas.onwheel=e=>{
      e.preventDefault();
      if(!this.panStart)this.zoom(Math.exp(-e.deltaY*.0016),this.world(e));
    };
    this.observer=new ResizeObserver(()=>{
      if(!this.host.isConnected){this.dispose();return;}
      this.resize();
    });
    this.observer.observe(this.host);
  }
  dispose(){this.observer.disconnect();cancelAnimationFrame(this.frame);this.frame=0;}
  private resize(){
    const {clientWidth:w,clientHeight:h}=this.host;
    if(!w||!h)return;
    const dpr=Math.min(window.devicePixelRatio*this.host.getBoundingClientRect().width/w,1.75);
    for(const layer of [this.canvas,this.base]){
      layer.width=w*dpr;layer.height=h*dpr;
      layer.getContext('2d',layer===this.base?{alpha:false,willReadFrequently:true}:undefined)!.setTransform(dpr,0,0,dpr,0,0);
    }
    Object.assign(this.camera,{w,h});
    this.zoom(1);
  }
  get scale(){return this.camera.scale;}
  point(p:MapPoint):Pixel{
    const {cx,cz,w,h,scale}=this.camera;
    return {x:w/2+(p.x-cx)*scale,y:h/2-(p.z-cz)*scale};
  }
  world(e:MouseEvent):MapPoint{
    const {cx,cz,w,h,scale}=this.camera, rect=this.canvas.getBoundingClientRect();
    return {x:cx+((e.clientX-rect.x)/rect.width-.5)*w/scale,z:cz-((e.clientY-rect.y)/rect.height-.5)*h/scale};
  }
  zoom(by:number,anchor?:MapPoint){
    const c=this.camera;
    if(!by){this.level=1;c.cx=c.cz=0;}
    else this.level=Math.max(1,Math.min(12,this.level*by));
    const s=c.scale;
    c.scale=this.level*Math.max(1,Math.min((c.w-38)/5.4,(c.h-32)/3.9));
    if(anchor){c.cx+=(anchor.x-c.cx)*(1-s/c.scale);c.cz+=(anchor.z-c.cz)*(1-s/c.scale);}
    this.changed();
  }
  private changed(){
    const c=this.camera;
    const clamp=(x:number,d:number)=>Math.sign(x)*Math.min(Math.abs(x),Math.max(0,d));
    c.cx=clamp(c.cx,2.9-c.w/(2*c.scale));c.cz=clamp(c.cz,2.15-c.h/(2*c.scale));
    this.dirty=true;this.onChange?.();this.draw();
  }
  startPan(e:PointerEvent){
    this.panStart={cx:this.camera.cx,cz:this.camera.cz,x:e.clientX,y:e.clientY};
    this.canvas.setPointerCapture(e.pointerId);
    this.canvas.classList.add('panning');
  }
  get panning(){return !!this.panStart}
  pan(e:MouseEvent){
    const s=this.panStart;if(!s)return;
    const rect=this.canvas.getBoundingClientRect();
    this.camera.cx=s.cx-(e.clientX-s.x)*this.camera.w/(this.scale*rect.width);
    this.camera.cz=s.cz+(e.clientY-s.y)*this.camera.h/(this.scale*rect.height);
    this.changed();
  }
  endPan(){this.panStart=undefined;this.canvas.classList.remove('panning');}
  hit(items:Mark[],e:MouseEvent){
    const p=this.world(e);
    let best=-1,d=Infinity;
    items.forEach((post,i)=>{
      const dist=Math.hypot(p.x-post.x,p.z-post.z);
      if(dist<d && dist<=Math.max(12/this.scale,groundRadius(post.kind,post.variant))){best=i;d=dist;}
    });
    return best;
  }
  draw(){
    if(this.frame)return;
    this.frame=requestAnimationFrame(()=>{
      this.frame=0;
      const {w,h}=this.camera;
      if(!w||!h||!this.host.isConnected)return;
      if(this.dirty){this.drawBase();this.dirty=false;}
      const g=this.canvas.getContext('2d')!;
      g.clearRect(0,0,w,h);g.save();this.overlay(g);g.restore();
    });
  }
  private drawBase(){
    const g=this.base.getContext('2d')!;
    g.save();drawVancouverMap(g,this.camera);g.restore();
    const {w,h,scale}=this.camera,edge=GROUND_EDGE;
    g.save();g.strokeStyle='#85dcf18c';g.lineWidth=1;
    const corner=this.point({x:-edge.x,z:edge.z});
    g.fillStyle='#020d1c67';
    g.beginPath();g.rect(0,0,w,h);g.rect(corner.x,corner.y,edge.x*scale*2,edge.z*scale*2);g.fill('evenodd');
    for(const sign of [-1,1]){
      const p=this.point({x:sign*edge.shore,z:edge.z});
      g.strokeRect(p.x,p.y,sign*(edge.x-edge.shore)*scale,2*edge.z*scale);
    }
    const a=this.point({x:-edge.shore,z:PIER});
    g.translate(a.x,a.y);g.strokeStyle='#ff996e';g.setLineDash([5,5]);
    g.beginPath();g.moveTo(0,0);g.lineTo(2*edge.shore*scale,0);g.stroke();
    g.fillStyle='#0a1827';g.fillRect(edge.shore*scale-39,-9,78,18);
    g.font='bold 11px monospace';g.fillStyle='#ffb886';g.textAlign='center';
    g.fillText('EVAC LINE',edge.shore*scale,4);
    g.restore();
    const m=[1000,500,250,100,50,25].find(n=>n*scale<105000)??25;
    const width=m*scale/1000;
    g.save();g.translate(13,h-14);
    g.fillStyle='#03111fdf';g.fillRect(-7,-16,width+70,25);
    g.fillStyle='#cde6f3';g.fillRect(0,0,width,2);g.fillRect(0,-4,1,5);g.fillRect(width,-4,1,5);
    g.font='11px monospace';g.fillText(m+' m',width+8,2);g.restore();
    g.save();g.translate(w-25,28);g.fillStyle='#def8ff';g.font='bold 12px monospace';
    g.fillText('N',-4,-5);g.beginPath();g.moveTo(0,0);g.lineTo(-5,14);g.lineTo(0,10);g.lineTo(5,14);g.fill();g.restore();
  }
  mark(g:CanvasRenderingContext2D,m:Mark,selected=false,tint?:string){
    const {x,y}=this.point(m),r=groundRadius(m.kind,m.variant)*this.scale;
    const small=m.kind==='infantry',s=small?Math.min(11,Math.max(6,this.scale*.045)):m.kind==='tower'?13:10;
    const key=groundIcon(m.kind,m.variant);
    const colour=tint||CONTACT[key].tint;
    if(x<-r-20||y<-r-20||x>this.camera.w+r+20||y>this.camera.h+r+20)return;
    g.save();g.translate(x,y);
    function circle(radius:number){g.beginPath();g.arc(0,0,radius,0,Math.PI*2);}
    if(r>s+1){circle(r);g.fillStyle=colour+'21';g.fill();g.strokeStyle=colour+'99';g.stroke();}
    if(selected){circle(s+4);g.lineWidth=1.6;g.strokeStyle='#ffffff';g.stroke();}
    circle(s+1);g.fillStyle='#031220';g.fill();g.strokeStyle=colour;g.lineWidth=1.45;g.stroke();
    g.fillStyle=colour;
    if(m.yaw!==undefined){
      g.save();g.rotate(m.yaw);g.beginPath();g.moveTo(0,-s-7);g.lineTo(3.6,-s-2);g.lineTo(-3.6,-s-2);g.fill();g.restore();
    }
    let path=paths.get(key);if(!path)paths.set(key,path=new Path2D(glyphs[key]));
    g.scale(s/13,s/13);g.translate(-12,-12);g.fill(path,'evenodd');g.restore();
  }
  box(g:CanvasRenderingContext2D,box:Box){
    const a=this.point(box.a),b=this.point(box.b);
    g.save();g.fillStyle='#6adaff24';g.strokeStyle='#a3edff';g.setLineDash([5,3]);
    g.fillRect(a.x,a.y,b.x-a.x,b.y-a.y);g.strokeRect(a.x,a.y,b.x-a.x,b.y-a.y);g.restore();
  }
}
