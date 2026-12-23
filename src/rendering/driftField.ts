import * as THREE from 'three';
import { Rng } from '@/core/rng';

/** Cold armour left after the articulated wreck and short-lived VFX are gone.
 * A FIFO of releases, never references to the simulation or to ship models.
 * Motion is analytic so paused frames and camera changes cannot move debris. */
export const DRIFT_CAPACITY = 4096;
export const DRIFT_SECONDS = 120;

// Closed, bent spar with bevels, a sheared end and a narrower broken tip.
function spar() {
  const top = [
    [-.48,.36,-.5], [.24,.5,-.45], [.5,.26,-.26], [.31,.33,.43], [-.15,.48,.5], [-.5,.29,.12],
  ];
  const bottom = top.map(([x, y, z]) => [x * .86, -y, z * .95]);
  const pos: number[] = [], edge: number[] = [];
  const tri = (a:number[], b:number[], c:number[], rim:number) => {
    pos.push(...a,...b,...c); edge.push(rim,rim,rim);
  };
  for (let i=0;i<6;i++) {
    const j=(i+1)%6;
    // Looking down from +Y, reverse the XZ winding on the upper plate.
    if (i>0 && i<5) {
      tri(top[0],top[j],top[i],0);
      tri(bottom[0],bottom[i],bottom[j],0);
    }
    tri(top[i], top[j], bottom[j], i===0 || i===3 ? 1 : .12);
    tri(top[i], bottom[j], bottom[i], i===0 || i===3 ? .7 : .22);
  }
  const g = new THREE.InstancedBufferGeometry();
  g.setAttribute('position',new THREE.Float32BufferAttribute(pos,3));
  g.setAttribute('fracture',new THREE.Float32BufferAttribute(edge,1));
  g.computeVertexNormals();
  g.instanceCount = 0;
  return g;
}

const vertexShader = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
uniform float clock;
attribute float fracture;
attribute vec4 originBirth, driftLength, axisRate, profile;
varying vec3 metal;
varying vec3 plate;
varying float fade;
void main(){
  float age = max(0., clock-originBirth.w);
  if(age>=profile.w) { gl_Position=vec4(2.,2.,2.,1.); return; }
  float angle=age*axisRate.w + 8.*profile.x;
  vec3 a=axisRate.xyz;
  float c=cos(angle), s=sin(angle);
  float organic=step(0.,profile.z);
  vec3 scales=vec3(profile.xy,1.);
  vec3 p=position*scales;
  // The folded plates of a Reaper follow a shallow carapace arch.
  float bend=mix(.04,.42,organic);
  p.y+=bend*(.25-p.z*p.z);
  vec3 n=normal/scales;
  n.z+=2.*bend*p.z*n.y;
  n=normalize(n);
  plate=vec3(position.x,position.z,organic);
  p=p*c + cross(a,p)*s + a*dot(a,p)*(1.-c);
  n=n*c + cross(a,n)*s + a*dot(a,n)*(1.-c);
  vec3 location=originBirth.xyz + age*driftLength.xyz + p*driftLength.w;
  vec4 mvPosition=modelViewMatrix*vec4(location,1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <logdepthbuf_vertex>
  // Soft sky bounce and a cool rim along rolled armour. Charred Reaper
  // carapace is darker and carries a warmer red-hot tear for a few seconds.
  float rim=1.-abs(dot(normalMatrix*n,normalize(-mvPosition.xyz)));
  float light=.47+.43*dot(n,vec3(.36,.8,-.48));
  vec3 alloy=mix(vec3(.175,.221,.26),vec3(.08,.07,.096),organic);
  vec3 hot=mix(vec3(1.7,.46,.088),vec3(1.9,.08,.015),organic);
  metal=alloy*(light+.65*rim*rim)+hot*abs(profile.z)*fracture*exp2(-.38*age);
  fade=smoothstep(.0,6.,profile.w-age);
}`;

const fragmentShader = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec3 metal;
varying vec3 plate;
varying float fade;
void main(){
  #include <logdepthbuf_fragment>
  if(fade<1. && fract(52.982*fract(dot(gl_FragCoord.xy, vec2(.06711,.00584))))>fade) discard;
  // Reveal seams only on close passes. Distance filtering prevents
  // subpixel ribs from shimmering as the camera crosses the debris.
  float rib=plate.y*mix(3.,6.,plate.z) + plate.z*plate.x*plate.x;
  float footprint=max(.008,fwidth(rib));
  float seam=1.-smoothstep(.035,.035+footprint,abs(fract(rib)-.5));
  float wear=1.-smoothstep(.09,.45,footprint);
  gl_FragColor=vec4(metal*(1.-.62*seam*wear),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function attribute() {
  return new THREE.InstancedBufferAttribute(new Float32Array(DRIFT_CAPACITY*4),4).setUsage(THREE.DynamicDrawUsage);
}

export class DriftField {
  private readonly clock = {value:0};
  private readonly origin = attribute();
  private readonly velocity = attribute();
  private readonly spin = attribute();
  private readonly profile = attribute();
  private readonly buffers = [this.origin,this.velocity,this.spin,this.profile];
  private cursor = 0;
  private dirty = 0;
  private until = 0;
  readonly mesh = new THREE.Mesh(spar(),new THREE.ShaderMaterial({
    uniforms:{clock:this.clock}, vertexShader, fragmentShader,
  }));
  constructor() {
    this.mesh.name='Drifting armour';
    this.mesh.geometry.setAttribute('originBirth',this.origin);
    this.mesh.geometry.setAttribute('driftLength',this.velocity);
    this.mesh.geometry.setAttribute('axisRate',this.spin);
    this.mesh.geometry.setAttribute('profile',this.profile);
    this.mesh.frustumCulled=false;
    this.mesh.visible=false;
  }
  release(at: THREE.Vector3, velocity: THREE.Vector3, length:number, reaper:boolean, seed:string, heat=1) {
    if (!(length>0)) return;
    const rng=new Rng('cold:'+seed);
    const count=length<1 ? 1 : length<5 ? 2 : 4;
    for (let i=0;i<count;i++) {
      const index=this.cursor;
      this.cursor=(index+1)%DRIFT_CAPACITY;
      const y=rng.range(-1,1), r=Math.sqrt(1-y*y), angle=rng.range(0,Math.PI*2);
      const x=r*Math.cos(angle), z=r*Math.sin(angle);
      const offset=length*rng.range(.016,.094), speed=length*rng.range(.009,.038);
      const size=length*(i===0 ? rng.range(.16,.235) : rng.range(.048,.125));
      this.origin.setXYZW(index,at.x+offset*x,at.y+offset*y,at.z+offset*z,this.clock.value);
      this.velocity.setXYZW(index,velocity.x+speed*x,velocity.y+speed*y,velocity.z+speed*z,size);
      this.spin.setXYZW(index,z,x,y,rng.range(.14,.73)/Math.sqrt(.45+size));
      const life=DRIFT_SECONDS*rng.range(.7,1);
      // Sign encodes the hull family, magnitude the remaining edge heat.
      const edge=Math.max(.001,Math.min(1,heat));
      this.profile.setXYZW(index,rng.range(.21,.66),rng.range(.075,.23),reaper?edge:-edge,life);
      this.until=Math.max(this.until,this.clock.value+life);
      this.dirty=Math.min(DRIFT_CAPACITY,this.dirty+1);
    }
  }
  update(dt:number) {
    if(!this.dirty && !this.mesh.visible) return;
    this.clock.value+=dt;
    if(this.clock.value>=this.until) { this.clear(); return; }
    if(!this.dirty) return;
    // Only upload new births. At most two contiguous ranges across a wrap.
    for(const buffer of this.buffers){
      // Multiple simulation updates may land before the next render. Keep
      // everything the renderer has yet to acknowledge without growing a list.
      let pending=this.dirty;
      for (const range of buffer.updateRanges) pending+=range.count/4;
      pending=Math.min(DRIFT_CAPACITY,pending);
      const start=(this.cursor-pending+DRIFT_CAPACITY)%DRIFT_CAPACITY;
      const first=Math.min(pending,DRIFT_CAPACITY-start);
      buffer.clearUpdateRanges();
      buffer.addUpdateRange(start*4,first*4);
      if(pending>first) buffer.addUpdateRange(0,(pending-first)*4);
      buffer.needsUpdate=true;
    }
    this.mesh.geometry.instanceCount=Math.min(DRIFT_CAPACITY,this.mesh.geometry.instanceCount+this.dirty);
    this.dirty=0;
    this.mesh.visible=true;
  }
  clear(){
    this.mesh.visible=false;
    this.mesh.geometry.instanceCount=0;
    for(const buffer of this.buffers) buffer.clearUpdateRanges();
    this.clock.value=this.cursor=this.dirty=this.until=0;
  }
}
