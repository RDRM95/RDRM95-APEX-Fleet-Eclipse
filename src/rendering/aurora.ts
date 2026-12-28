import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ShipState } from '@/simulation/types';
import { CITY_PIVOT, cityGun } from '@/simulation/vancouver';
import { KM } from './geometry';

// The rotating upper assembly is a normal fleet entity. Everything beneath the
// socket shares two draw calls across all four sites, even in the close camera.
const height = CITY_PIVOT * KM;
function tower() {
  const stone: T.BufferGeometry[] = [], light: T.BufferGeometry[] = [];
  const ice = 0x85ecff, ochre = 0xd78839, chalk = 0xbec9ce, dark = 0x17273a;
  const tint = (input: T.BufferGeometry, color: number, lit = false) => {
    const g = input.index ? input.toNonIndexed() : input;
    const rgb = new T.Color(color);
    const colors = new T.BufferAttribute(new Float32Array(g.getAttribute('position').count * 3), 3);
    for (let i = 0; i < colors.count; i++) colors.setXYZ(i, rgb.r, rgb.g, rgb.b);
    g.setAttribute('color', colors);
    g.deleteAttribute('uv');
    (lit ? light : stone).push(g);
  };
  function ring(top: number, bottom: number, y: number, h: number, tone: number, lit=false) {
    tint(new T.CylinderGeometry(top,bottom,h,16).translate(0,y,0),tone,lit);
  }
  function plate(angle: number, radius: number, y: number, w: number, h: number, d: number, tone: number, lit=false, lean=0) {
    tint(new T.BoxGeometry(w,h,d).rotateX(lean).translate(0,y,radius).rotateY(angle),tone,lit);
  }
  ring(1.23,1.44,.11,.22,0x43536a);
  ring(.93,1.2,.32,.25,dark);
  ring(.78,.91,.84,.93,0x526274);
  ring(.63,.8,1.49,.45,dark);
  ring(.749,.749,1.482,.165,0x102134);
  for(let i=0;i<32;i++){
    const a=i*Math.PI/16;
    plate(a,.751,1.51,.094,.021,.012,i%5 ? 0x82ccef : 0xffd39f,true);
    plate(a,.761,1.447,.118,.012,.021,i%4 ? 0x6696c5 : 0xff9338,true);
  }
  ring(.86,.62,1.74,.29,chalk);
  ring(.88,.88,1.91,.1,dark);
  ring(.88,.88,1.975,.032,ice,true);
  ring(.62,.83,2.055,.14,0x657991);
  ring(.52,.53,height-.15,.32,dark);
  for(let i=0;i<8;i++){
    const a=i*Math.PI/4;
    plate(a,1.01,.75,.39,1.33,.24,chalk,false,-.35);
    plate(a,1.14,.775,.22,1.15,.022,0x294968,false,-.35);
    plate(a,1.09,.965,.046,.58,.032,ice,true,-.35);
    for(const side of [-1,1]){
      plate(a+side*.099,1.113,.91,.015,.76,.043,0x6983a1,false,-.35);
      plate(a+side*.12,.77,1.72,.069,.51,.067,0x3c4e66,false,.3);
    }
    for(let k=0;k<4;k++){
      plate(a,1.272-.012*k,.424+.033*k,.126,.019,.019,0x899fb6,false,-.35);
    }
    plate(a,.83,1.32,.42,.09,.33,ochre);
    plate(a,.94,1.39,.31,.036,.078,0xffab56,true);
    const b=a+Math.PI/8;
    plate(b,1.17,.32,.285,.38,.34,0x697584);
    plate(b,1.34,.35,.215,.20,.022,dark);
    for(let j=0;j<3;j++){
      plate(b,1.36,.30+j*.05,.19,.012,.02,0x8cade0,true);
      plate(b,.872,1.03+j*.09,.23,.025,.04,0xf5cf8e,true);
    }
    plate(a,.84,1.92,.15,.23,.079,0x334463);
    plate(a,.882,1.94,.085,.082,.019,ochre);
    plate(a,.888,1.855,.15,.021,.021,0x9ed8f6,true);
    plate(b,1.27,.538,.021,.047,.021,0xff6043,true);
  }
  return [mergeGeometries(stone,false), mergeGeometries(light,false)];
}

export class Aurora {
  readonly group = new T.Group();
  private readonly posts: ShipState[];
  private readonly towers: T.InstancedMesh;
  private readonly windows: T.InstancedMesh;
  private readonly lit = new T.MeshBasicMaterial({vertexColors:true});
  private readonly metal = new T.MeshStandardMaterial({vertexColors:true,metalness:.31,roughness:.58});
  private readonly color = new T.Color();
  private lastTime = -1;
  constructor(ships: readonly ShipState[]) {
    this.posts = ships.filter(cityGun);
    const [body, glass] = tower();
    this.towers = new T.InstancedMesh(body,this.metal,this.posts.length);
    this.windows = new T.InstancedMesh(glass,this.lit,this.posts.length);
    this.group.name = 'Aurora · Vancouver planetary defence';
    this.group.add(this.towers,this.windows);
    const m = new T.Matrix4();
    this.posts.forEach((s,i)=>{
      m.makeTranslation(s.pos.x*KM,0,s.pos.z*KM);
      this.towers.setMatrixAt(i,m);
      this.windows.setMatrixAt(i,m);
    });
    this.update(0);
  }
  update(time: number){
    if (time===this.lastTime) return;
    this.lastTime=time;
    for(let i=0;i<this.posts.length;i++){
      const s=this.posts[i];
      const reload = s.weapons[0];
      const ready = 1-T.MathUtils.clamp(reload.cooldown/reload.def.cooldown,0,1);
      const firing = s.stats.shotsFired && ready<.12;
      if (s.alive) this.color.setScalar((firing ? 1.8 : .35) + ready*.8);
      else this.color.setRGB(.18+.075*Math.sin(12*time+i),.02,.006);
      this.windows.setColorAt(i,this.color);
      this.towers.setColorAt(i,this.color.setScalar(s.alive ? 1 : .26));
    }
    if(this.windows.instanceColor) this.windows.instanceColor.needsUpdate=true;
    if(this.towers.instanceColor) this.towers.instanceColor.needsUpdate=true;
  }
  dispose(){
    this.group.removeFromParent();
    for(const mesh of [this.towers,this.windows]){mesh.geometry.dispose();mesh.dispose();}
    this.lit.dispose();
    this.metal.dispose();
  }
}
