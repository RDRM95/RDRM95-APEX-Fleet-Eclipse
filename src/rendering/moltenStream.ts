import * as THREE from 'three';
import { eclipseEnabled } from './eclipse';

// The simulation owns both endpoints of the material in flight. A single
// instance carries a ribbon, a hot leading edge and a contact spray.
// The two flares are independent. Neither is inferred from target proximity.
const vertex = /* glsl */`
#include <common>
#include <logdepthbuf_pars_vertex>
attribute vec4 originRadius;
attribute vec4 tipFlags;
varying vec3 local;
varying vec3 packet;
void main() {
  vec3 a = (viewMatrix * vec4(originRadius.xyz, 1.)).xyz;
  vec3 b = (viewMatrix * vec4(tipFlags.xyz, 1.)).xyz;
  float style = position.z;
  float radius = originRadius.w;
  local = position;
  packet = vec3(length(b-a), tipFlags.w, radius);
  vec3 eye;
  if (style < .5) {
    eye = mix(a,b,position.x);
    // Segment normal in projection space also works when the source is
    // behind the lens or the viewer looks along a nearly axial stream.
    vec2 axis = b.xy * -a.z - a.xy * -b.z;
    float span = length(axis);
    vec2 transverse = span > .00001 ? vec2(-axis.y,axis.x) / span : vec2(0.,1.);
    eye.xy += transverse * position.y * max(radius, -eye.z * .0039 / projectionMatrix[1][1]);
  } else {
    eye = style < 1.5 ? a : b;
    float size = max(radius * 2.4, -eye.z * .0045 / projectionMatrix[1][1]);
    eye.xy += position.xy * size;
  }
  gl_Position = projectionMatrix * vec4(eye,1.);
  #include <logdepthbuf_vertex>
}`;

const fragment = /* glsl */`
#include <common>
#include <logdepthbuf_pars_fragment>
uniform float seconds;
uniform float strength;
varying vec3 local;
varying vec3 packet;
void main() {
  #include <logdepthbuf_fragment>
  float connected = step(1.5,packet.y);
  float struck = step(.5, mod(floor(packet.y + .5),2.));
  vec3 light;
  if (local.z < .5) {
    // World-distance texture. Transport the narrow white-gold knots down
    // the jet, leaving darker, broken red edges between them.
    float d = local.x * packet.x;
    float wave = d * .54 - seconds * 38.;
    float knots = .5 + .5 * cos(wave + .42 * sin(.41 * wave));
    float glints = .5 + .5 * cos(wave * 2.63 - seconds * 4.);
    float clump = smoothstep(.08,.65,knots * .76 + glints * .24);
    float y = abs(local.y + .048 * sin(.74 * wave) + .012 * cos(4.4 * wave));
    float edge = 1. - smoothstep(.1,1.,abs(local.y));
    float strand = exp2(-15. * y);
    float core = exp2(-108. * y * y) * (.12 + clump * .93 + glints * .28);
    float spray = exp2(-33. * abs(y - .17 - .077 * glints)) * glints;
    light = vec3(1.,.021,.002) * (.17 * edge * edge + strand * 1.07 + spray * 1.43)
          + vec3(1.,.235,.049) * core * 1.46 + vec3(1.,.85,.5) * core * core * .53;
    float fleck = exp2(-58. * abs(local.y - .26 * sin(.1 * wave))) * smoothstep(.63,.98,glints);
    light += vec3(1.,.39,.12) * fleck;
    #ifdef ECLIPSE_STREAM
      // Distinct rivulets of shed material, increasingly separated at
      // the head. Attenuate fine detail once it occupies less than a pixel.
      float resolve = 1. - smoothstep(.54, 2.73, fwidth(wave));
      float phase = wave * .35 + .31 * sin(wave * 1.4);
      float spread = .15 + .23 * local.x;
      vec2 strands = local.y - spread * vec2(sin(phase), -.71 * cos(phase + .56));
      vec2 hot = exp2(-385. * strands * strands);
      float drops = hot.x * smoothstep(.4, .95, glints) + hot.y * knots;
      light += vec3(1.,.135,.016) * drops * resolve * .93;
      light += vec3(.49,.033,.005) * exp2(-14. * y * y) * (.4 + .6 * knots);
      // A subpixel jet should be a steady copper line, not temporal noise.
      light = mix(vec3(1.48,.26,.075) * exp2(-43. * local.y * local.y), light, .35 + .65 * resolve);
    #endif
    light *= (.36 + .64 * clump) * mix(.0,1.,max(connected,smoothstep(0.,.083,local.x)));
  } else {
    float r = length(local.xy);
    float halo = exp2(-6. * r) * (1. - smoothstep(.55,1.,r));
    float white = exp2(-35. * r * r);
    if (local.z < 1.5) {
      light = (vec3(1.,.034,.01) * halo * 3.2 + vec3(1.,.51,.18) * white) * connected;
    } else {
      float theta = atan(local.y,local.x + .00001);
      float jets = .5 + .5 * sin(13. * theta + 1.5 * sin(7. * theta + seconds * 17.));
      float sparks = smoothstep(.89,1.,jets) * (1. - smoothstep(.0,.85,r))
                   * (.5 + .5 * cos(28. * r - seconds * 49. + 3. * theta));
      light = vec3(1.,.105,.017) * halo * (1. + 4. * struck) +
              vec3(1.,.59,.21) * (white + sparks) * struck * 2.4;
      #ifdef ECLIPSE_STREAM
        // Only an actual strike throws off a fan of cooling droplets.
        float ray = theta * 17. + sin(theta * 12. + seconds * 1.7);
        float spray = smoothstep(.91,1.,cos(ray)) * (1. - smoothstep(.09,.9,r));
        float ember = smoothstep(.49, .96, sin(r * 24. - seconds * 19. + 2. * theta));
        light += vec3(1.7,.31,.07) * spray * ember * struck;
      #endif
    }
  }
  gl_FragColor = vec4(light * strength,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}`;

export class MoltenStreams {
  private readonly geometry = new THREE.InstancedBufferGeometry();
  private readonly material = new THREE.ShaderMaterial({
    defines: eclipseEnabled() ? { ECLIPSE_STREAM: '' } : {},
    uniforms: { seconds: { value: 0 }, strength: { value: 1 } },
    vertexShader: vertex, fragmentShader: fragment,
    blending: THREE.AdditiveBlending, transparent: true, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  });
  readonly mesh = new THREE.Mesh(this.geometry, this.material);
  private origins!: THREE.InstancedBufferAttribute;
  private tips!: THREE.InstancedBufferAttribute;
  private count = 0;
  constructor() {
    const p: number[] = [], indices: number[] = [];
    for (let j = 0; j < 3; j++) {
      const k = p.length / 3, left = j === 0 ? 0 : -1;
      p.push(left,-1,j, 1,-1,j, 1,1,j, left,1,j);
      indices.push(k,k+1,k+2, k,k+2,k+3);
    }
    this.geometry.setAttribute('position', new THREE.Float32BufferAttribute(p,3));
    this.geometry.setIndex(indices);
    this.mesh.name = 'molten-streams';
    this.mesh.frustumCulled = false;
    this.mesh.visible = false;
    this.mesh.renderOrder = 4;
    this.resize(32);
  }
  private resize(capacity: number): void {
    const buffer = () => new THREE.InstancedBufferAttribute(new Float32Array(capacity * 4),4)
      .setUsage(THREE.DynamicDrawUsage);
    this.geometry.dispose();
    this.geometry.setAttribute('originRadius', this.origins = buffer());
    this.geometry.setAttribute('tipFlags', this.tips = buffer());
  }
  begin(max: number, time: number, reduced = false): void {
    if (max > this.origins.count) this.resize(THREE.MathUtils.ceilPowerOfTwo(max));
    this.count = 0;
    this.material.uniforms.seconds.value = time;
    this.material.uniforms.strength.value = reduced ? .47 : .94;
  }
  add(start: THREE.Vector3, end: THREE.Vector3, width: number, detached: boolean, hit: boolean): void {
    if (start.distanceToSquared(end) < 1e-8) return;
    this.origins.setXYZW(this.count, start.x, start.y, start.z, width);
    this.tips.setXYZW(this.count++, end.x, end.y, end.z, (detached ? 0 : 2) + Number(hit));
  }
  end(): void {
    this.geometry.instanceCount = this.count;
    this.mesh.visible = this.count > 0;
    if (!this.count) return;
    for (const attribute of [this.origins, this.tips]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,this.count * 4);
      attribute.needsUpdate = true;
    }
  }
  dispose(): void {
    this.mesh.removeFromParent();
    this.geometry.dispose();
    this.material.dispose();
  }
}
