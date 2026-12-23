import * as T from 'three';

type P = [number, number, number];
type Station = [x: number, inner: number, outer: number, depth: number];
type Relay = T.Group & { setTime: (seconds: number) => void };

const tau = 2 * Math.PI;
const shell = 0x9caec7, bright = 0xc3d4ea, facet = 0x7088a4, rail = 0x415673;
const trench = 0x101c33, liner = 0x233654, ion = 0x55abff, ice = 0xc1f7ff;

// A strip of prismatic sections, with hard edges between facets. A batch
// holds the entire static casing or the parts on one rotating bearing.
class Panels {
  private xyz: number[] = [];
  private rgb: number[] = [];
  private faces: number[] = [];
  private palette = new Map<number, T.Color>();
  quad(a: P, b: P, c: P, d: P, paint: number) {
    const n = this.xyz.length / 3;
    let colour = this.palette.get(paint);
    if (!colour) this.palette.set(paint, colour = new T.Color(paint));
    this.xyz.push(...a,...b,...c,...d);
    for (let j=0; j<4; j++) this.rgb.push(colour.r,colour.g,colour.b);
    this.faces.push(n,n+1,n+2,n,n+2,n+3);
  }
  join(a: P[], b: P[], colours: number[]) {
    for (let i=0; i<a.length; i++) {
      const j=(i+1)%a.length;
      this.quad(a[i],a[j],b[j],b[i],colours[i%colours.length]);
    }
  }
  mesh(name: string, material: T.Material) {
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.xyz,3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.rgb,3));
    g.setIndex(this.faces);
    g.computeVertexNormals();
    g.computeBoundingSphere();
    const part = new T.Mesh(g, material);
    part.name = name;
    return part;
  }
}

function arc(batch: Panels, r: number, w: number, z: number, h: number,
  a: number, span: number, steps: number, cap: number, edge: number) {
  function section(angle: number): P[] {
    const point = (radius: number, height: number): P =>
      [radius*Math.cos(angle),radius*Math.sin(angle),height];
    return [point(r,z),point(r+w,z),point(r+w,z+h),point(r,z+h)];
  }
  let last = section(a);
  const end = (q: P[]) => batch.quad(q[0],q[1],q[2],q[3],edge);
  if (span < tau) end(last);
  for (let i=1; i<=steps; i++) {
    const next = section(a + span*i/steps);
    batch.join(last,next,[cap,edge]);
    last=next;
  }
  if (span < tau) end(last);
}

/** The surface uses the camera-facing normal to keep the hot centre visible
 * through the bearings from either direction. No time-dependent allocations. */
function fieldCore(seconds: {value: number}) {
  const material = new T.ShaderMaterial({
    uniforms: { seconds },
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 localN;
      void main() {
        localN = normalMatrix * normal;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `
      #include <common>
      #include <logdepthbuf_pars_fragment>
      uniform float seconds;
      varying vec3 localN;
      void main() {
        #include <logdepthbuf_fragment>
        vec2 p = localN.xy;
        float r = length(p);
        float a = r < .0001 ? 0. : atan(p.y, p.x);
        float swirl = a*3. - seconds*1.47 + 9.*r;
        // Broaden fine filaments in close-ups and fade them before the
        // pattern becomes subpixel in a distant battle view.
        float filaments = sin(32.*r + sin(swirl)*1.8 + cos(a*5.+seconds)*1.17 - seconds*1.7);
        float band = exp(-14.*filaments*filaments) * smoothstep(.14,.48,r)
                   * (1. - smoothstep(.01,.055,fwidth(r)));
        float fall = max(0.,1.-r*r);
        vec3 blue = vec3(.016, .19, .95) * (.71 + .28*sin(swirl)*r);
        blue += vec3(.1,.69,1.8) * (band + fall*fall);
        blue += vec3(4.,4.,2.) * exp(-14.*r*r) * (1.+.05*sin(seconds*2.));
        gl_FragColor = vec4(blue,1.);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }`,
  });
  const core = new T.Mesh(new T.SphereGeometry(41,48,24),material);
  core.name = 'Relay field core';
  return core;
}

/** The Charon gate is a long open fork. Two channelled accelerator rails
 * leave the circular throat on one side, a short split counterweight on the other.
 * Model origin stays at the site's visual centre and the core sits aft of it. */
export function makeCharonRelay(): Relay {
  const root = new T.Group() as Relay;
  root.name = 'charon-mass-relay';
  const cradle = new T.Group();
  cradle.position.set(-131,-16,0);
  cradle.rotation.z = .24;
  root.add(cradle);
  const metal = new Panels(), lamps = new Panels();
  const skin = new T.MeshStandardMaterial({
    vertexColors:true, side:T.DoubleSide, roughness:.38, metalness:.31, emissive:0x101b2c,
  });
  const shine = new T.MeshBasicMaterial({vertexColors:true, side:T.DoubleSide, toneMapped:false});

  // A hollow drum. Broad bevels wrap the outer edges, revealing two
  // recessed annular races and the three moving elements within.
  arc(metal,68,18,-19,38,0,tau,96,rail,liner);
  for (const face of [-1,1]) {
    arc(metal,67,11,19*face,11*face,0,tau,96,facet,rail);
    arc(lamps,67,.95,30*face,.4*face,0,tau,96,ion,ion);
    for (let i=0; i<24; i++) {
      const a=tau*i/24;
      arc(metal,73,10,18*face,(i%6 ? 11:14)*face,a+.008,tau/24-.016,4,i%6 ? shell:rail,facet);
      arc(lamps,69,1.2,30*face,.24*face,a+.025,tau/24-.12,3,i%3 ? ice:ion,ion);
    }
  }

  for (const sign of [-1,1]) {
    // The stepped flanks sit behind the lip of the bearing. A split
    // counterweight leaves a service channel through the stern.
    const rear: Station[] = [[-235,3,7,4],[-193,2,24,9],[-132,2,49,15],[-79,2,75,21],[-53,40,79,21]];
    const fork: Station[] = [[46,48,74,20],[72,21,67,24],[94,17,54,22],[169,17,51,19],
      [285,17,49,16],[398,17,46,13],[425,17,38,11],[447,17,27,8],[510,18,23,4]];
    const plate = (s: Station): P[] => {
      const [x,inside,outside,d] = s;
      const bevel=(outside-inside)*.17;
      const p=(y:number,z:number):P=>[x,sign*y,z*d];
      return [p(inside,.63), p(inside+bevel,1),p(outside-bevel,1),p(outside,.58),
        p(outside,-.58),p(outside-bevel,-1),p(inside+bevel,-1),p(inside,-.63)];
    };
    const end = (q:P[]) => {
      for (let k=0;k<3;k++) metal.quad(q[k],q[k+1],q[6-k],q[7-k],rail);
    };
    for (const path of [rear,fork]) {
      end(plate(path[0]));
      for (let n=1; n<path.length; n++) {
        const a=path[n-1], b=path[n];
        metal.join(plate(a),plate(b),[liner,rail,facet,rail,facet,rail,liner,trench]);
        const sample = (x:number, u:number, level:number, face:number): P => {
          const t=(x-a[0])/(b[0]-a[0]);
          const y=T.MathUtils.lerp(T.MathUtils.lerp(a[1],a[2],u), T.MathUtils.lerp(b[1],b[2],u),t);
          return [x,sign*y,T.MathUtils.lerp(a[3],b[3],t)*face + face*level];
        };
        // Long chamfered plates of different widths and depths. The recessed
        // blue windows and narrow service hatches follow the changing section.
        for (const face of [-1,1]) {
          const cladding=(l:number,r:number,u:number,v:number,h:number,col:number) => {
            const section=(x:number):P[]=>[
              sample(x,u,-1,face),sample(x,v,-1,face),
              sample(x,v-.027,h,face),sample(x,u+.027,h,face)];
            const s=section(l), t=section(r);
            metal.join(s,t,[trench,facet,col,liner]);
            for(const q of [s,t]) metal.quad(q[0],q[1],q[2],q[3],rail);
          };
          const count=Math.ceil((b[0]-a[0])/72);
          const len=(b[0]-a[0])/count;
          for(let i=0;i<count;i++) {
            const l=a[0]+len*i+.53, r=l+len-1.06;
            cladding(l,r,.13,.34,2.6, n===2 ? bright : facet);
            cladding(l,r,.51,.84,4.4, i%2 ? bright : shell);
            if (n!==1 && n!==path.length-1) cladding(l+3,r-2,.8,.92,2.2,rail);
            const rect=(x:number,w:number,u:number,v:number,h:number,c:number) =>
              lamps.quad(sample(x,u,h,face),sample(x,v,h,face),sample(x+w,v,h,face),sample(x+w,u,h,face),c);
            rect(l, len*.65,.365,.39,.22,ion);
            for (let k=0;k<8;k++) {
              if ((k+n)%5===2) continue;
              rect(l+k*len*.12,len*(k%3===0?.106:.045),.42,.48,.29,k%2 ? ice:ion);
            }
            rect(l+1,len*.3,.57,.58,4.63,bright);
          }
        }
        if(path===fork) {
          const [x,y,,d]=a, [X,Y,,D]=b;
          for(const f of [-1,1]) {
            lamps.quad([x,y*sign*.998,d*.2*f],[x,y*sign*.998,d*.48*f],
              [X,Y*sign*.998,D*.48*f],[X,Y*sign*.998,D*.2*f],ion);
          }
        }
      }
      end(plate(path[path.length-1]));
    }
    // A casing bridges the two short shoulders above the circular race.
    for (const face of [-1,1]) {
      const saddle=(x:number,y:number,w:number):P[]=>[
        [x,sign*(y-w),face*12],[x,sign*y,face*12],
        [x,sign*(y-2),face*23],[x,sign*(y-w),face*22]];
      metal.join(saddle(-75,76,11),saddle(-26,85,10),[rail,facet,shell,liner]);
      metal.join(saddle(20,85,10),saddle(78,63,12),[rail,facet,shell,liner]);
    }
    // Pair of tall aerials on the upper side only, set on flared feet.
    for(const [x,cap] of [[-33,134],[31,216]]) {
      const foot=(y:number,w:number):P[]=>[
        [x-w,y,sign*5],[x+w,y,sign*5],[x+w,y,sign*11],[x-w,y,sign*11]];
      metal.join(foot(71,7),foot(94,3.4),[rail,facet]);
      metal.join(foot(94,2.8),foot(cap,.86),[shell,rail]);
      const tip=foot(cap,.86);
      lamps.quad(tip[0],tip[1],tip[2],tip[3],ice);
      lamps.quad([x+1.5,93,sign*11.1],[x+2.4,93,sign*11.1],[x+.8,cap,sign*11.1],[x,cap,sign*11.1],ion);
    }
  }
  cradle.add(metal.mesh('Charon fork and bearing',skin),lamps.mesh('Rail channels',shine));

  // Each bearing is concentric. Non-overlapping radial bands permit the
  // oblique rotation without intersecting the core, shell or one another.
  const rotors = [43,51,59].map((radius,k) => {
    const part = new Panels();
    for (let i=0; i<3; i++) {
      const a=i*tau/3;
      arc(part,radius,5,-3,6,a,1.88,26,0x52669a,0x1c3164);
      arc(part,radius+.2,1.1,-3.15,6.3,a+.024,1.76,24,ice,ion);
      for (let j=0;j<7;j++) arc(part,radius+2.6,2,-3.18,6.36,a+j*.245,.195,3,
        j%3===1 ? ion:0x93a0c3,rail);
    }
    const rotor=part.mesh('Charon bearing '+(k+1),shine);
    cradle.add(rotor);
    return rotor;
  });
  const time = {value:0};
  cradle.add(fieldCore(time));
  const data = new Uint8Array(128*128*4);
  for(let i=0;i<128*128;i++) {
    const x=(i%128-63.5)/64, y=(Math.floor(i/128)-63.5)/64, f=Math.max(0,1-Math.hypot(x,y));
    data.set([61+160*f**8,129+120*f**5,255,Math.min(255,260*f**3+141*f**1.3*Math.exp(-70*Math.abs(y)))],i*4);
  }
  const map=new T.DataTexture(data,128,128);
  map.magFilter=map.minFilter=T.LinearFilter;
  map.needsUpdate=true;
  const glow = new T.Sprite(new T.SpriteMaterial({map,blending:T.AdditiveBlending,depthWrite:false,toneMapped:false}));
  glow.name='Charon corona';
  glow.scale.set(296,296,1);
  cradle.add(glow);
  root.setTime=(seconds:number)=>{
    time.value=seconds;
    rotors[0].rotation.set(seconds*.63+.83,.31,seconds*.42);
    rotors[1].rotation.set(.6,seconds*-.47-.51,seconds*-.62+.77);
    rotors[2].rotation.set(.33*Math.sin(seconds*.27+.35),-.15,seconds*.3+.22);
    glow.material.opacity=.78+.045*Math.sin(seconds*2.1);
  };
  root.setTime(0);
  return root;
}
