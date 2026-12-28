import { Rng } from '@/core/rng';
import { PIER } from '@/simulation/vancouver';

export interface VancouverMapCamera { w:number; h:number; cx:number; cz:number; scale:number }
type Context=CanvasRenderingContext2D;

// Map artwork is in metres with north at +Z. Keep the backing paths independent
// of display density and zoom. One neighbourhood covers 990 m of city.
const block=165, size=block*6;
const roofColours=['#253d4a','#284759','#2d5063','#34586b','#406577'];
const districts=new Map<number,BlockPaths>();
class BlockPaths {
  shadows=new Path2D();
  bases=new Path2D();
  roofs=roofColours.map(()=>new Path2D());
  parapets=new Path2D();
  vents=new Path2D();
  details=new Path2D();
  canopies=new Path2D();
}

/** The same per-parcel seed and dimensions used by VancouverCity. A single
 * roof outline suffices here, irrespective of the number of render decks. */
function district(bx:number,bz:number) {
  const key=(bx+16)*64+bz;
  let tile=districts.get(key);
  if(tile)return tile;
  tile=new BlockPaths();
  districts.set(key,tile);
  for(let ix=bx*6;ix<bx*6+6;ix++)for(let iz=bz*6;iz<bz*6+6;iz++){
    const x=ix*block,z=iz*block,ax=Math.abs(x);
    if ((ax<800&&z>-4600&&z<3200)||(z>1900&&z<3300)) continue;
    if (x>0&&x<1300&&z>500&&z<1500) continue;
    if (Math.hypot(ax-1500,z+900)<204||Math.hypot(ax-2100,z-400)<204) continue;
    const rng=new Rng(Math.imul(ix+520,13441)^Math.imul(iz+17,270013));
    const intensity=Math.exp(-((ax-1700)**2/270e4+z*z/850e4))
      +.53*Math.exp(-((x+800)**2+(z-4100)**2)/170e4)
      +.48*Math.exp(-((x-4100)**2+(z-1500)**2)/245e4)
      +.36*Math.exp(-((x+3800)**2+(z+2900)**2)/350e4);
    const height=.12+rng.next()*.32+intensity*(.17+Math.pow(rng.next(),1.73)*3.23);
    if ((ax>=2600||z<=-2400||z>=2000)&&rng.chance(.09))continue;
    const w=rng.range(52,113),d=rng.range(48,112);
    rng.int(1,6); // facade finish
    const shape=rng.next(), round=height>=1.05&&shape<.17, spire=height>=1.05&&shape>=.17&&shape<.39;
    const yaw=rng.chance(.27)?rng.range(-.24,.24):0;
    const sin=Math.sin(yaw),cos=Math.cos(yaw);
    const footprint=(path:Path2D,frac:number,dx=0,dz=0)=>{
      const a=frac*w/2,b=frac*d/2,px=x+dx,pz=z+dz;
      if(round){
        path.moveTo(px+a*cos,pz-a*sin);
        path.ellipse(px,pz,a,b,-yaw,0,Math.PI*2);
      } else if(spire) {
        for(let k=0;k<6;k++){
          const u=a*Math.cos(k*Math.PI/3),v=b*Math.sin(k*Math.PI/3);
          if(k===0)path.moveTo(px+u*cos+v*sin,pz-u*sin+v*cos);
          else path.lineTo(px+u*cos+v*sin,pz-u*sin+v*cos);
        }
      } else {
        path.moveTo(px-a*cos-b*sin,pz+a*sin-b*cos);
        path.lineTo(px+a*cos-b*sin,pz-a*sin-b*cos);
        path.lineTo(px+a*cos+b*sin,pz-a*sin+b*cos);
        path.lineTo(px-a*cos+b*sin,pz+a*sin+b*cos);
      }
      path.closePath();
    };
    const shift=Math.min(38,5+height*10);
    footprint(tile.shadows,1.04,-.56*shift,-shift);
    if(height>1.16)tile.bases.rect(x-65,z-65,130,130);
    const shade=Math.min(4,Math.floor(height*1.55+rng.next()));
    if(height>1.05&&shape>.67)tile.bases.rect(x+w*.46-12,z-13-d*.355,25,d*.71);
    footprint(tile.roofs[shade],1);
    footprint(tile.parapets,1);
    if(height>1.16&&shape>.3){
      footprint(tile.vents,.57);
      footprint(tile.details,.51,0,2);
    }else if(height>.6&&height<1.28){
      tile.vents.rect(x-6,z-8,20,16);
      tile.details.rect(x-6,z-5,20,13);
      tile.canopies.rect(x-28,z-d*.5-6,56,11);
    }else if(rng.chance(.5)){
      for(let k=0;k<3;k++)tile.vents.rect(x-w*.31+k*7,z+d*.14,5,9);
    }
    if(height>2.35)tile.canopies.rect(x-3,z-3,6,6);
  }
  return tile;
}

function streetGrid(g:Context,s:number,x0:number,x1:number,z0:number,z1:number){
  const roads=new Path2D(), avenues=new Path2D(), stripes=new Path2D();
  const step=(v:number)=>Math.floor(v/block)*block+block*.5;
  for(let x=step(x0);x<=x1;x+=block){
    const path=[7.5,9.5,12.5].includes(Math.abs(x)/block)?avenues:roads;
    path.moveTo(x,z0);path.lineTo(x,z1);
    if(s>.42){
      for(let z=step(z0);z<=z1;z+=block){
        for(const side of [-1,1]){
          stripes.rect(x-8,z+side*16-2,16,4);
          stripes.rect(x+side*16-2,z-8,4,16);
        }
      }
    }
  }
  for(let z=step(z0);z<=z1;z+=block){
    const path=Math.round(z/block-.5)%3===0?avenues:roads;
    path.moveTo(x0,z);path.lineTo(x1,z);
  }
  g.lineWidth=27;g.strokeStyle='#385769';g.stroke(avenues);
  g.lineWidth=19;g.strokeStyle='#0d202d';g.stroke(roads);g.stroke(avenues);
  g.lineWidth=1.55;g.strokeStyle='#4b778a';g.stroke(avenues);
  if(s>.42){
    g.fillStyle='#304c5d';g.fill(stripes);
    g.lineWidth=.95;g.strokeStyle='#385468';g.setLineDash([7,7]);g.stroke(roads);g.setLineDash([]);
  }
}

function blocks(g:Context,s:number,x0:number,x1:number,z0:number,z1:number) {
  const first=(n:number)=>Math.max(-7,Math.floor((n-90)/size));
  const last=(n:number)=>Math.min(6,Math.floor((n+90)/size));
  for(let i=first(x0);i<=last(x1);i++)for(let j=first(z0);j<=last(z1);j++){
    const tile=district(i,j);
    g.fillStyle='#223b4b';g.fill(tile.bases);
    g.fillStyle='#0a1a26bd';g.fill(tile.shadows);
    for(let tone=0;tone<tile.roofs.length;tone++){
      g.fillStyle=roofColours[tone];g.fill(tile.roofs[tone]);
    }
    g.lineWidth=Math.max(1,.65/s);g.strokeStyle='#92c7db42';g.stroke(tile.parapets);
    if(s>.085){g.fillStyle='#10273885';g.fill(tile.vents);}
    if(s>.31){
      g.lineWidth=1;g.strokeStyle='#6e9eb56e';g.stroke(tile.vents);
      g.fillStyle='#406377';g.fill(tile.details);
      g.fillStyle='#78a5b4';g.fill(tile.canopies);
    }
  }
}

function rectangle(g:Context,x:number,z:number,w:number,d:number,fill:string) {
  g.fillStyle=fill;g.fillRect(x-w/2,z-d/2,w,d);
}
function circle(g:Context,x:number,z:number,r:number,fill:string) {
  g.fillStyle=fill;g.beginPath();g.arc(x,z,r,0,Math.PI*2);g.fill();
}

// Depth contours bend out into the harbour under the northern crossing.
// Trace once in world space to keep the curves steady while panning.
let soundings:Path2D|undefined;
function contours() {
  if(soundings)return soundings;
  const lines=new Path2D();
  for(const side of [-1,1])for(let i=0;i<11;i++){
    const offset=20+i*42;
    lines.moveTo(side*(750-offset),-4600);
    for(let z=-4500;z<=1900;z+=100){
      const px=side*(750-offset+(3+offset*.12)*(.82*Math.sin(z*.005+side)+.31*Math.sin(z*.014+i*.2)));
      lines.lineTo(px,z);
    }
    lines.quadraticCurveTo(side*(750-offset),2000+offset,side*850,2000+offset);
    lines.bezierCurveTo(side*1700,2000+offset,side*2800,2000+offset*.7,side*9000,2000+offset);
  }
  return soundings=lines;
}

function water(g:Context,s:number,x0:number,x1:number) {
  const channel=g.createLinearGradient(-750,0,750,0);
  channel.addColorStop(0,'#103f55');
  channel.addColorStop(.32,'#062137');
  channel.addColorStop(.54,'#061d31');
  channel.addColorStop(1,'#10435a');
  g.fillStyle=channel;g.fillRect(-750,-4600,1500,6601);
  const shelf=g.createLinearGradient(0,2000,0,3200);
  shelf.addColorStop(0,'#103f55');shelf.addColorStop(.27,'#08243a');
  shelf.addColorStop(.6,'#061d31');shelf.addColorStop(1,'#103848');
  g.fillStyle=shelf;g.fillRect(x0,2000,x1-x0,1200);
  const mouth=g.createRadialGradient(0,2000,0,0,2000,750);
  mouth.addColorStop(0,'#061d31');mouth.addColorStop(.52,'#062137ee');mouth.addColorStop(1,'#061d3100');
  g.fillStyle=mouth;g.fillRect(-750,2000,1500,750);
  g.lineWidth=.7/s;g.strokeStyle='#58bad433';g.stroke(contours());
}

function shoreline(g:Context,side:number,s:number) {
  const edge=750*side;
  rectangle(g,edge+side*11,-1300,22,6600,'#385867');
  rectangle(g,edge,-1300,1.4/s,6600,'#7ec9da');
  rectangle(g,side*3400,2000,5300,1.4/s,'#7ec9da');
  if(s>.27)for(let k=0;k<62;k++){
    const z=k*61-2000;
    if((side>0&&z>570&&z<1430)||Math.abs(z+920)<54||Math.abs(z+500)<155)continue;
    circle(g,side*764,z,5,k%3?'#204147':'#addcf0');
  }
  for(const z of [-1900,-1500,-1100,-700,0,400,800,1200]) {
    if(side>0&&z>=400)continue;
    const reach=110+(Math.abs(z/4)%133);
    const mid=edge-side*reach*.5;
    rectangle(g,mid,z-15,reach,70,'#061c30');
    rectangle(g,mid,z,reach,65,'#375769');
    rectangle(g,mid,z+26,reach,6,'#6f9bad');
    rectangle(g,edge-side*reach*.34,z,reach*.5,38,'#183444');
    rectangle(g,edge-side*reach*.34,z+1,reach*.44,25,'#466c7b');
    for(const end of [-1,1])rectangle(g,edge-side*reach,z+end*24,10,10,'#82bace');
    if(s>.27)for(let k=0;k<3;k++)rectangle(g,edge-side*reach*(k+.4)/3,z-51,25,11,'#345e70');
  }
}

// Stone or plated islands interrupt the normal street grid. Amber hatch
// marks exactly the non-buildable footprints of the occupied landmarks.
function reserve(g:Context,s:number,x:number,z:number,r:number,height?:number) {
  const b=height?height/2:r;
  g.beginPath();
  if(height) g.rect(x-r,z-b,2*r,2*b);
  else g.arc(x,z,r,0,2*Math.PI);
  g.fillStyle='#293840';g.fill();
  g.lineWidth=.88/s;g.strokeStyle='#d3b68d99';g.stroke();
  g.save();
  g.clip();
  g.beginPath();
  for(let t=-r-b;t<=r+b;t+=Math.max(14,5/s)){
    g.moveTo(x+t-b,z-b);g.lineTo(x+t+b,z+b);
  }
  g.strokeStyle='#f8c68d4c';g.stroke();
  g.restore();
}

function landmarks(g:Context,s:number) {
  for(const side of [-1,1]){
    const x=side*1500;
    reserve(g,s,x,-900,190);
    rectangle(g,x,-900,280,256,'#263e4c');
    for(let i=-1;i<=1;i++){
      const px=x+i*69*side,pz=-879+i*21;
      rectangle(g,px,pz,63,121,'#597689');
      rectangle(g,px,pz+15,42,82,'#385360');
      rectangle(g,px,pz+53,63,9,'#99bdc7');
    }
    const tx=side*2100;
    reserve(g,s,tx,400,140);
    g.save();g.translate(tx,400);
    for(let k=0;k<5;k++){
      rectangle(g,0,0,183-13*k,183-13*k,k%2?'#4e7081':'#273e4d');
      g.rotate(.21);
    }
    g.restore();
    circle(g,tx,400,61,'#7592a1');circle(g,tx,400,47,'#223b4a');
    circle(g,tx,400,34,'#557284');
  }
  reserve(g,s,1200,700,95);
  circle(g,1200,700,87,'#678a99');circle(g,1200,700,67,'#233c4d');circle(g,1200,700,55,'#638b9a');

  reserve(g,s,895,1000,200,840);
  rectangle(g,890,1000,390,800,'#223e50');
  for(let i=0;i<5;i++){
    const z=688+i*154;
    g.beginPath();g.moveTo(708,z-70);g.lineTo(819,z+8);g.lineTo(708,z+70);
    g.fillStyle='#8fb3c3';g.fill();
    g.beginPath();g.moveTo(1033,z-70);g.lineTo(819,z+8);g.lineTo(1033,z+70);
    g.fillStyle='#698ea4';g.fill();
    g.beginPath();g.moveTo(708,z+70);g.lineTo(819,z+8);g.lineTo(1033,z+70);
    g.fillStyle='#4d7182';g.fill();
  }
}

function harbour(g:Context,s:number){
  for(const z of [1850,-2750]){
    rectangle(g,0,z-38,1640,43,'#031522b5');
    rectangle(g,0,z,1700,49,'#6693a8');
    rectangle(g,0,z,1700,35,'#163246');
    rectangle(g,0,z,1700,Math.max(.7/s,2),'#3f6479');
    for(const side of [-1,1])for(const bank of [-1,1]){
      rectangle(g,side*570,z+bank*21,25,22,'#a7d2e3');
      rectangle(g,side*760,z+bank*21,65,11,'#87abc2');
    }
  }
  const z=(PIER-.5)*1000;
  rectangle(g,-332,z-22,412,188,'#041727');
  rectangle(g,-686,z,330,66,'#3c657a');
  rectangle(g,-575,z,83,70,'#6a94a7');
  rectangle(g,-332,z,408,188,'#4b8195');
  rectangle(g,-332,z,400,174,'#102f42');
  for(let i=0;i<3;i++){
    const x=-206-126*i;
    circle(g,x,z,54,'#173e55');
    g.strokeStyle='#7ad5eb';g.lineWidth=Math.max(2,.88/s);
    for(let j=0;j<4;j++){
      const phase=j*Math.PI*.5;
      g.beginPath();g.arc(x,z,50,phase+.1,phase+1.47);g.stroke();
    }
    rectangle(g,x,z-68,26,9,'#e7ad6d');
  }
}

function grid(g:Context,s:number,x0:number,x1:number,z0:number,z1:number) {
  const pitch=s<.19?500:s<.6?250:100;
  const lines=new Path2D(),ticks=new Path2D();
  for(let x=Math.ceil(x0/pitch)*pitch;x<=x1;x+=pitch){
    lines.moveTo(x,z0);lines.lineTo(x,z1);
    for(let z=Math.ceil(z0/pitch)*pitch;z<=z1;z+=pitch){
      ticks.moveTo(x-3/s,z);ticks.lineTo(x+3/s,z);
      ticks.moveTo(x,z-3/s);ticks.lineTo(x,z+3/s);
    }
  }
  for(let z=Math.ceil(z0/pitch)*pitch;z<=z1;z+=pitch){
    lines.moveTo(x0,z);lines.lineTo(x1,z);
  }
  g.lineWidth=.72/s;g.strokeStyle='#a1e3fa1a';g.stroke(lines);
  g.strokeStyle='#a1e3fa52';g.stroke(ticks);
}

/** Draw the static chart, without deployment markers. Coordinates are
 * city kilometres. The caller owns pixel ratio, camera and raster caching. */
export function drawVancouverMap(g:Context,camera:VancouverMapCamera) {
  const {w,h,cx,cz,scale}=camera;
  if (!(w>0&&h>0&&scale>=1) || !Number.isFinite(w+h+cx+cz+scale))return;
  const s=scale/1000;
  const x0=cx*1000-w/(2*s),x1=x0+w/s,z0=cz*1000-h/(2*s),z1=z0+h/s;
  g.save();
  g.translate(w/2-cx*scale,h/2+cz*scale);g.scale(s,-s);
  // Water covers the ends of the streets. This avoids a full-size alpha
  // clip on every parcel when the viewport includes more than one shore.
  g.fillStyle='#1c3241';g.fillRect(x0,z0,x1-x0,z1-z0);
  streetGrid(g,s,x0,x1,z0,z1);
  blocks(g,s,x0,x1,z0,z1);
  water(g,s,x0,x1);
  shoreline(g,-1,s);shoreline(g,1,s);
  harbour(g,s);
  landmarks(g,s);
  grid(g,s,x0,x1,z0,z1);
  g.restore();

  g.save();
  g.textAlign='center';g.textBaseline='middle';g.lineJoin='round';
  function label(text:string,x:number,z:number,colour:string,large=false) {
    const px=w*.5+(x-cx)*scale,py=h*.5-(z-cz)*scale;
    if (px<5||px>w-5||py<4||py>h-4)return;
    const font=large?Math.min(16,Math.max(11,scale*.089)):10.5;
    g.font=large?'600 '+font+'px "Barlow Condensed",sans-serif':'500 '+font+'px "IBM Plex Mono",monospace';
    g.letterSpacing=large?'2.5px':'1px';
    const span=g.measureText(text).width;
    if (span>w||px<span*.45||px>w-span*.45)return;
    g.strokeStyle='#071826dc';g.lineWidth=4;g.strokeText(text,px,py);
    g.fillStyle=colour;g.fillText(text,px,py);
  }
  label('WEST END',-1.93,.94,'#b3ccda',true);
  label('EAST BANK',1.93,.94,'#b3ccda',true);
  if (scale>89) label('BURRARD INLET',0,.83,'#74b5ce',true);
  if (scale>100) label('LIFT TERMINAL',-.332,-1.12,'#8cd9ee');
  if (scale>165) {
    label('CANADA PLACE',.895,1.51,'#b4ced9');
    label('NORTH CROSSING',0,1.73,'#8fb6c9');
    if(scale>360) label('HARBOUR CENTRE',1.2,.555,'#b4ced9');
  }
  g.restore();
}
