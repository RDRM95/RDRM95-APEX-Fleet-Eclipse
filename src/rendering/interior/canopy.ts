import * as T from 'three';

type Point = readonly [number,number,number];
const steel=0x384d64, enamel=0x7d93a6, seal=0x090f1b, navy=0x152536, blue=0x1464a2;
const ice=0x7de5ff, amber=0xffac4c;

/** A seat-sized, head-independent foreground. Bake the bevels, catches,
 * vent ribs and inlays into two vertex-coloured batches on first visit. */
export class AllianceCanopy {
  readonly camera = new T.PerspectiveCamera(66,16/9,.035,10);
  readonly scene = new T.Scene();
  readonly shell = new T.Group();
  private readonly key = new T.DirectionalLight(0xfff2de,1.85);
  private readonly panels = new T.MeshStandardMaterial({vertexColors:true, roughness:.45,metalness:.44,side:T.DoubleSide});
  private readonly strips = new T.MeshBasicMaterial({vertexColors:true,side:T.DoubleSide,toneMapped:false});
  active = false;
  constructor(environment: T.Texture | null) {
    this.scene.environment = environment;
    this.scene.environmentIntensity = .4;
    const fill = new T.DirectionalLight(0x77d4ff,1.25);
    fill.position.set(.4,-.6,.6);
    this.scene.add(this.shell, this.key, fill, new T.HemisphereLight(0xcde3ff,0x54749a,1.35));
    const batches = [{xyz:[] as number[],rgb:[] as number[]},{xyz:[] as number[],rgb:[] as number[]}];
    for (const sign of [-1,1]) {
      function rail(a: Point,b: Point,width:number,depth:number,paint:number,lit=false) {
        const {xyz,rgb}=batches[lit?1:0];
        const colour=new T.Color(paint);
        const start=new T.Vector3(...a), end=new T.Vector3(...b);
        const axis=end.clone().sub(start).normalize();
        const cross=new T.Vector3(-axis.y,axis.x,0).normalize();
        const face=axis.clone().cross(cross);
        const vertices:T.Vector3[]=[];
        for(const p of [start,end]) for(const [h,v] of [[-.74,1],[.74,1],[1,.64],[1,-.64],[.74,-1],[-.74,-1],[-1,-.64],[-1,.64]]){
          const q=p.clone().addScaledVector(cross,h*width*.5).addScaledVector(face,v*depth*.5);
          q.x*=sign;
          vertices.push(q);
        }
        function tri(a:number,b:number,c:number) {
          for(const i of [a,b,c]){
            const v=vertices[i];
            xyz.push(v.x,v.y,v.z);
            rgb.push(colour.r,colour.g,colour.b);
          }
        }
        for(let j=0;j<8;j++){
          const k=(j+1)%8;
          tri(j,k,j+8); tri(j+8,k,k+8);
          if(j>0 && j<7){tri(0,k,j);tri(8,j+8,k+8);}
        }
      }
      // The side windows sweep aft. A turned head sees the inner face of
      // the spar and the next window, while the flight data stays head-up.
      const arch:Point[]=[[.43,.71,-.82],[.72,.51,-.90],[.91,.19,-.98],[.94,-.25,-.96],[.80,-.43,-.87]];
      for(let i=1;i<arch.length;i++){
        const a=arch[i-1],b=arch[i];
        const sample=(u:number,dx=0,dz=0):Point=>[a[0]+(b[0]-a[0])*u+dx,a[1]+(b[1]-a[1])*u,a[2]+(b[2]-a[2])*u+dz];
        rail(sample(-.05),sample(1.05),.094,.074,seal);
        rail(sample(-.01,0,.018),sample(1.01,0,.018),.078,.066,steel);
        rail(sample(.035,0,.052),sample(.965,0,.052),.05,.022,navy);
        rail(sample(.06,-.025,.055),sample(.94,-.025,.055),.009,.008,enamel);
        rail(sample(.08,-.011,.066),sample(.92,-.011,.066),.005,.003,blue);
        for(let j=0;j<3;j++)rail(sample(.15+.07*j,0,.067),sample(.195+.07*j,0,.067),.006,.005,i===4?amber:ice,true);
        for(const j of [.02,.98]) rail(sample(j-.027,0,.057),sample(j+.027,0,.057),.074,.024,steel);
      }
      rail([.93,-.25,-.97],[.75,-.31,.33],.14,.16,navy);
      rail([.72,.51,-.9],[.58,.42,.12],.093,.12,steel);
      rail([.66,.43,-.03],[.72,-.36,.09],.096,.105,seal);
      rail([.65,.43,-.03],[.71,-.36,.09],.076,.1,steel);
      rail([.65,.39,-.03],[.71,-.35,.09],.033,.105,blue);
      // An inclined glare shield below the nose. The recessed stripe and
      // segmented telltales remain visible around the projected consoles.
      rail([0,-.69,-1.1],[.61,-.60,-1.04],.19,.18,seal);
      rail([.55,-.592,-1.05],[.99,-.367,-.91],.19,.18,navy);
      rail([0,-.575,-1.04],[.545,-.5,-.99],.041,.09,steel);
      rail([.532,-.504,-.99],[1.03,-.292,-.89],.057,.099,steel);
      rail([0,-.57,-.98],[.51,-.498,-.93],.018,.02,seal);
      rail([.013,-.571,-.968],[.21,-.543,-.948],.004,.004,ice,true);
      rail([.17,-.587,-.965],[.54,-.536,-.927],.018,.016,navy);
      rail([.175,-.587,-.954],[.51,-.54,-.919],.003,.004,blue);
      rail([.79,-.35,-.90],[.97,-.274,-.854],.036,.018,seal);
      for (let i=0;i<8;i++){
        const x=.795+.021*i, y=-.353+.009*i, z=-.887+.0055*i;
        rail([x,y,z],[x+.008,y+.015,z],.007,.005,i<2 ? ice : steel,i<2);
      }
      rail([.525,-.5,-.932],[1.01,-.294,-.82],.023,.015,seal);
      rail([.55,-.487,-.918],[.82,-.373,-.86],.006,.005,ice,true);
      rail([.75,-.43,-.86],[.88,-.35,-.81],.075,.04,blue);
      rail([.815,-.39,-.814],[.88,-.349,-.784],.026,.026,amber,true);
      for(let i=0;i<9;i++){
        const x=.24+i*.028,y=-.566+i*.004;
        rail([x,y,-.908],[x+.007,y+.009,-.907],.006,.004,i<2?amber:enamel,i<2);
      }
    }
    for (const [i,batch] of batches.entries()){
      const geometry=new T.BufferGeometry();
      geometry.setAttribute('position',new T.Float32BufferAttribute(batch.xyz,3));
      geometry.setAttribute('color',new T.Float32BufferAttribute(batch.rgb,3));
      geometry.computeVertexNormals();
      this.shell.add(new T.Mesh(geometry,i===0?this.panels:this.strips));
    }
  }

  update(camera:T.PerspectiveCamera,yaw:number,pitch:number,sun:T.Vector3) {
    this.active=true;
    this.camera.fov=camera.fov;
    this.camera.aspect=camera.aspect;
    this.camera.rotation.set(pitch,-yaw,0,'YXZ');
    this.camera.updateProjectionMatrix();
    this.shell.scale.x=T.MathUtils.clamp(camera.aspect/(16/9),.73,1.18);
    this.key.position.copy(sun);
  }
  dispose(){
    this.shell.children.forEach(mesh=>(mesh as T.Mesh).geometry.dispose());
    this.panels.dispose();
    this.strips.dispose();
  }
}
