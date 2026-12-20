import * as T from 'three';
import type { EnvironmentBuild } from './environment';

/** Disk covers a fraction of the cosine-weighted hemisphere seen by a
 * downward-facing plate. The illuminated fraction follows a Lambert sphere. */
export function orbitalLight(radius: number, distance: number, cosPhase: number, solarRadius = .009): { bounce:number; sunlight:number } {
  if (!(radius > 0 && distance > radius)) return {bounce:0, sunlight:1};
  const projected = radius / distance;
  const cos = T.MathUtils.clamp(cosPhase,-1,1);
  const phase = Math.acos(cos);
  const irradiance = (Math.sin(phase)+(Math.PI-phase)*cos) / Math.PI;
  const offset = Math.PI - phase - Math.asin(projected);
  return {bounce: projected*projected*irradiance, sunlight: T.MathUtils.smoothstep(offset,-solarRadius,solarRadius)};
}

/** Shadow only solid surfaces. Lamps, fields, glow cards and thrusters
 * must never stamp a rectangle onto the vessel carrying them. */
export function solarHull(root:T.Object3D) {
  root.traverse(part=>{
    if (!(part instanceof T.Mesh)) return;
    const material = Array.isArray(part.material) ? part.material : [part.material];
    const solid = material.some(m=>m.isMeshStandardMaterial && !m.transparent && m.depthWrite);
    part.castShadow = part.receiveShadow = solid;
  });
}

/** One close, moving orthographic map, independent of fleet size.
 * Focus is based on angular size in this frame, not simulation targeting. */
export class SolarRig {
  private sky:T.HemisphereLight;
  private direction = new T.Vector3();
  private previous?: T.Object3D;
  private hull?: T.Object3D;
  private length = 1;
  private best = 0;
  private readonly intensity: number;
  private readonly rim = new T.Vector3();
  constructor(renderer:T.WebGLRenderer, scene:T.Scene, private sun:T.DirectionalLight) {
    this.intensity=sun.intensity;
    renderer.shadowMap.enabled=true;
    renderer.shadowMap.type=T.PCFShadowMap;
    const limit = Math.min(renderer.capabilities.maxTextureSize,4096);
    sun.castShadow=true;
    sun.shadow.mapSize.set(limit,limit);
    sun.shadow.radius=2.2;
    sun.shadow.autoUpdate=false;
    this.sky = new T.HemisphereLight(0x83c3ff,0x111425,0);
    scene.add(this.sky);
  }
  begin() {this.hull=undefined;this.best=.046}
  offer(hull:T.Object3D, length:number, distanceSquared:number, tracked:boolean, camera:T.PerspectiveCamera) {
    if(length <= 0) return;
    const projected=length / Math.sqrt(Math.max(.000001,distanceSquared));
    if(projected < .025) return;
    const point=this.rim.copy(hull.position).applyMatrix4(camera.matrixWorldInverse);
    if(point.z > length*.5) return;
    const offAxis=Math.min(1, (point.x**2+point.y**2)/Math.max(.001,distanceSquared));
    const score = projected * (tracked ? 1.65 : 1) * (hull===this.previous ? 1.23 : 1) * (1-.45*offAxis);
    if(score<=this.best)return;
    this.best=score;this.length=length;this.hull=hull;
  }
  update(env:EnvironmentBuild,eye:T.Vector3) {
    const focus=this.hull?.position ?? eye;
    const {sun,sky}=this;
    const shadow=sun.shadow;
    const span=Math.max(.01,this.length);
    // Rebase the light around the close ship. Keeping the star direction fixed
    // while following its centre stabilises the shadow on long tracking shots.
    sun.target.position.copy(focus);
    sun.position.copy(focus).addScaledVector(env.sunDirection,span*2.5);
    this.previous=this.hull;
    shadow.needsUpdate=!!this.hull || !shadow.map;
    shadow.intensity=this.hull ? .87 * T.MathUtils.smoothstep(this.best,.046,.105) : 0;
    if(shadow.needsUpdate) {
      const edge=span*.81;
      Object.assign(shadow.camera,{near:span*.12,far:span*4,left:-edge,right:edge,top:edge,bottom:-edge});
      shadow.camera.updateProjectionMatrix();
      shadow.normalBias=span*.00043;
      shadow.bias=-.000035;
    }
    if (!env.planet) {
      sky.intensity=0;sun.intensity=this.intensity;
      return;
    }
    const centre=this.direction.copy(env.planet.position).sub(focus);
    const radius=(env.planet.geometry as T.SphereGeometry).parameters?.radius ?? 0;
    const distance=centre.length();
    sky.position.copy(centre.normalize());
    const light=orbitalLight(radius,distance,-centre.dot(env.sunDirection));
    const air=(env.planet.material as T.ShaderMaterial).uniforms?.air?.value;
    if(air?.isVector3) sky.color.setRGB(.23+air.x*.86,.28+air.y*.77,.33+air.z*.74);
    sky.intensity=light.bounce * 1.18;
    sun.intensity=this.intensity * (.04+.96*light.sunlight);
  }
  dispose() {this.sun.shadow.dispose();this.previous=this.hull=undefined}
}
