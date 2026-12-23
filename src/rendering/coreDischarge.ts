import * as THREE from 'three';

/** An expelled drive field, in hull axes. A thin, buckled sheet of ionised
 * material separates from the wreck. Jets vent on opposite sides at the
 * fractures. No screen-facing sprite, pressure sphere, or gameplay event. */
const LIMIT = 24;
const TAU = 2 * Math.PI;

function dischargeGeometry() {
  const g = new THREE.InstancedBufferGeometry();
  const vertices: number[] = [], indices: number[] = [];
  function strip(kind: number, cells: number) {
    const base = vertices.length / 3;
    for (let i = 0; i <= cells; ++i) {
      vertices.push(i / cells, -1, kind, i / cells, 1, kind);
      const j = base + 2 * i;
      if (i) indices.push(j-2, j-1, j, j, j-1, j+1);
    }
  }
  strip(0, 144);
  // Two crossing ribbons per vent give the jet a volume along either axis.
  for (let k = 1; k <= 4; ++k) strip(k, 16);
  // Different trajectories rather than a rigid crown of streaks.
  for (let k = 5; k < 41; ++k) strip(k, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(vertices, 3));
  g.setIndex(indices);
  g.instanceCount = 0;
  return g;
}

const vs = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 centreSize;
attribute vec4 rotation;
attribute vec4 phase;
varying vec4 surface;
varying vec3 state;
vec3 rotateField(vec3 v) {
  return v + 2.0 * cross(rotation.xyz, cross(rotation.xyz,v) + rotation.w*v);
}
float hash1(float x) { return fract(sin(x*17.43)*3452.46); }
void main(){
  float u=position.x, y=position.y, k=position.z;
  float t=phase.x, seed=phase.y, organic=phase.z;
  float energy=phase.w;
  vec3 p;
  float a=u*6.2831853 + seed;
  float reach=0.036+0.95*(1.-pow(max(0.,1.-t),3.15));
  float layer;
  if(k<0.5) {
    // The front breaks into lobes along the hull's own magnetic equator.
    float fold=sin(5.*a+seed+1.4*t)+.5*sin(13.*a+seed-2.*t)+.28*cos(21.*a-seed);
    float radius=reach*(.98+.015*fold+.042*cos(3.*a)) + (.047+.078*t)*y;
    p=vec3(radius*cos(a), reach*(.028*fold+.058*sin(2.*a))+.04*y, .82*radius*sin(a));
    layer=0.;
  } else if(k<4.5) {
    float side=k<2.5?1.:-1.;
    float d=side*(.02+u*(.23+.55*reach))*(side>0.?1.:.76);
    float w=(.024+.085*u+.035*t)*y;
    p=vec3(.13*d+.018*sin(a*1.5)*u,d,.25*d+.03*u*sin(a*1.75));
    p+=mod(k,2.)<.5?vec3(w,0.,0.):vec3(0.,0.,w);
    layer=1.;
    energy*=1.-smoothstep(.11,.58,t);
    u=abs(d);
  } else {
    float rnd=hash1(k+seed);
    a=k*2.3999632+seed;
    vec3 direction=normalize(vec3(cos(a),1.26*(rnd-.5),sin(a)));
    float distanceOut=(.43+hash1(k+seed+1.))*t+.05;
    vec3 width=normalize(cross(direction,vec3(0.,1.,0.)));
    p=direction*(distanceOut - (1.-u)*min(distanceOut,.04+.098*rnd))
      + width*y*(.0018+.0034*rnd)*(1.2-t);
    layer=2.;
    energy*=.5+.8*rnd;
  }
  surface=vec4(layer<.5?a:u,y,layer,energy);
  state=vec3(t,organic,seed);
  vec4 mvPosition=modelViewMatrix*vec4(centreSize.xyz + centreSize.w*rotateField(p),1.);
  gl_Position=projectionMatrix*mvPosition;
  #include <logdepthbuf_vertex>
}`;

const fs = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
varying vec4 surface;
varying vec3 state;
void main(){
  #include <logdepthbuf_fragment>
  float x=surface.x, y=surface.y, layer=surface.z;
  float t=state.x, organic=state.y, seed=state.z;
  vec3 cold=mix(vec3(.102,.32,1.15),vec3(1.32,.034,.012),organic);
  vec3 hot=mix(vec3(.58,1.28,2.14),vec3(2.06,.57,.16),organic);
  vec3 c;
  if(layer<.5){
    float braid=sin(7.*x+seed+1.62*t)+.53*cos(17.*x-3.*t)+.38*sin(39.*x+seed);
    float noise=.55+.45*cos(21.*x+seed+1.1*sin(43.*x+5.*t));
    float w=y-.24*braid;
    float aa=max(.043,fwidth(w)*.53);
    float front=(1.-smoothstep(.0,aa*2.1,abs(w)))*(.043/aa);
    float vapor=exp2(-5.*w*w)*(.19+.16*noise);
    float veil=1.-smoothstep(.0,.8,abs(w+.24));
    float filaments=.5+.5*cos(74.*x+.85*braid+4.*y);
    // A second, lagging layer tears into cooler trailing eddies.
    float lag=w+.34+.11*noise+.07*braid;
    float wisps=exp2(-21.*lag*lag)*(.16+.47*filaments)*smoothstep(.05,.33,t);
    c=(hot*front*(.68+.7*noise)+cold*(vapor*1.26+wisps+.32*veil*filaments))*
      (.016+smoothstep(-.62,1.34,braid))*(1.-smoothstep(.65,1.,abs(y)));
  } else if(layer<1.5){
    float fil=.5+.5*sin(34.*y+9.*sin(7.*x-12.*t)+seed);
    float knot=.6+.4*cos(39.*x-32.*t+2.3*y);
    c=(hot*exp2(-31.*y*y)+cold*(.3+.43*fil)*exp2(-6.*y*y))
      *knot*(1.-smoothstep(.01,.22+.44*t,x));
  } else {
    c=mix(vec3(.82,.13,.025),hot,.85*x)*(x*x)*exp2(-3.8*y*y);
  }
  gl_FragColor=vec4(c*surface.w*(1.-smoothstep(.018,1.,t)),1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

function attribute() {
  return new THREE.InstancedBufferAttribute(new Float32Array(LIMIT * 4), 4)
    .setUsage(THREE.DynamicDrawUsage);
}

export class CoreDischarges {
  private readonly centres = attribute();
  private readonly rotations = attribute();
  private readonly phases = attribute();
  private readonly events = Array.from({ length: LIMIT }, () => ({
    centre: new THREE.Vector3(), velocity: new THREE.Vector3(), orientation: new THREE.Quaternion(),
    size: 0, age: 0, life: 0, seed: 0, organic: false, born: false,
  }));
  private serial = 0;
  readonly mesh = new THREE.Mesh(dischargeGeometry(), new THREE.ShaderMaterial({
    vertexShader: vs, fragmentShader: fs, side: THREE.DoubleSide, transparent: true,
    blending: THREE.AdditiveBlending, depthWrite: false, forceSinglePass: true,
  }));
  constructor() {
    this.mesh.geometry.setAttribute('centreSize', this.centres);
    this.mesh.geometry.setAttribute('rotation', this.rotations);
    this.mesh.geometry.setAttribute('phase', this.phases);
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.name = 'Drive field discharge';
    this.mesh.renderOrder = 6;
  }
  start(pos: THREE.Vector3, velocity: THREE.Vector3, hull: THREE.Quaternion, length: number, organic: boolean): void {
    const slot = this.events.find(p => p.age >= p.life);
    if (!slot || !(length > 0)) return;
    slot.centre.copy(pos);
    slot.velocity.copy(velocity);
    slot.orientation.copy(hull);
    slot.age = 0;
    slot.life = (organic ? 1.42 : 1.12) + Math.min(.58, .018 * length);
    slot.organic = organic;
    slot.seed = ((++this.serial * .61803398875) % 1) * TAU;
    slot.size = length * (organic ? .67 : .92);
    slot.born = true;
  }
  update(dt: number, flash: number): void {
    let n = 0;
    for (const p of this.events) {
      if (p.age >= p.life) continue;
      if (!p.born) {
        p.age += dt;
        if (p.age >= p.life) continue;
        p.centre.addScaledVector(p.velocity, dt);
      }
      p.born = false;
      const c = p.centre, q = p.orientation;
      this.centres.setXYZW(n, c.x, c.y, c.z, p.size);
      this.rotations.setXYZW(n, q.x, q.y, q.z, q.w);
      this.phases.setXYZW(n, p.age / p.life, p.seed, Number(p.organic), flash);
      ++n;
    }
    this.mesh.visible = n > 0;
    this.mesh.geometry.instanceCount = n;
    if (n) this.centres.needsUpdate = this.rotations.needsUpdate = this.phases.needsUpdate = true;
  }
  clear(): void {
    for (const p of this.events) p.life = 0;
    this.mesh.geometry.instanceCount = this.serial = 0;
    this.mesh.visible = false;
  }
}
