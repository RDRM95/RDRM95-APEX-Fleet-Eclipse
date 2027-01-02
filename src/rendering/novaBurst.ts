import * as THREE from 'three';

// One indexed draw even when multiple fleets commit on the same tick.
// A pair of thin annuli keeps the large, empty middle of the wave off
// the fragment shader. Only the small central glow uses a full quad.
const CAPACITY = 4;
const LIFETIME = 3.2;
const vertex = `
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute vec4 field;
  attribute float age;
  uniform float brightness;
  varying vec2 uvLocal;
  varying vec3 meta;

  void main() {
    vec3 eye = (viewMatrix * vec4(field.xyz, 1.)).xyz;
    float radius = field.w;
    float rangeToEye = length(eye);
    float kind = position.z;
    float power = brightness * (1. - smoothstep(1.1, ${LIFETIME}, age));
    vec2 p = position.xy;
    uvLocal = p;
    vec3 toward = rangeToEye > .001 ? -eye / rangeToEye : vec3(0.,0.,1.);
    if (kind < .5) {
      // Project the hot face slightly in front of the centre. Limit
      // its apparent size and luminance when looking out from inside.
      float extent = radius * (.32 + .45 * smoothstep(.0,.85,age));
      eye += toward * min(.23 * radius, .32 * rangeToEye);
      eye.xy += p * vec2(1.9,1.) * min(extent, .6 * rangeToEye / projectionMatrix[1][1]);
      power *= (.18 + .82 * smoothstep(.05,.85,rangeToEye/radius));
    } else if (kind < 2.5) {
      // First the equatorial sheet, then a rippling violet limb.
      float echo = kind - 1.;
      float t = max(0., age - .18 * echo);
      float reach = 1. - pow(max(0.,1. - t / (1.9 + echo * .45)),3.);
      float a = p.x;
      float fold = sin(7.*a + 1.4*t) + .5 * sin(15.*a - t) + .3 * sin(31.*a + t);
      float r = radius * (.065 + .935 * reach) * (1. + p.y * (.15 + .11*echo) + fold * .009);
      vec2 arc = vec2(cos(a),sin(a));
      if (kind < 1.5) {
        vec3 rim = vec3(.985*arc.x, .174*arc.x + .025*fold, arc.y);
        eye += mat3(viewMatrix) * rim * r;
      } else {
        vec3 tangent = normalize(cross(abs(toward.y) < .99 ? vec3(0,1,0) : vec3(1,0,0), toward));
        eye += r * (arc.x * tangent + arc.y * cross(toward, tangent));
      }
      power *= smoothstep(0.,.08,t) * max(.04, .51 + .31*fold + .13*sin(a*4.-t));
    } else {
      // A deterministic fan of narrow, world-space trails. Each
      // strip faces the lens across its width, but moves in 3D.
      float i = kind - 3.;
      float s = fract(i * .618034);
      float y = s * 1.9 - .95;
      float az = i * 2.24;
      vec3 axis = mat3(viewMatrix) * vec3(vec2(cos(az),sin(az))*sqrt(1.-y*y), y);
      vec3 across = cross(axis, toward);
      float speed = .34 + .66 * fract(i * .3721);
      float head = speed * (1. - exp(-2.2 * age));
      float trail = mix(.21, .94, smoothstep(.15,1.45,age));
      eye += radius * (axis * head * mix(trail,1.,p.y) + (.004 + .011*s*s) * p.x * across);
      power *= (.25 + .75 * s) * (1. - smoothstep(.2,.85 + s,age));
    }
    meta = vec3(kind,age,power);
    gl_Position = projectionMatrix * vec4(eye,1.);
    #include <logdepthbuf_vertex>
  }`;

const fragment = `
  #include <common>
  #include <logdepthbuf_pars_fragment>
  varying vec2 uvLocal;
  varying vec3 meta;
  void main() {
    #include <logdepthbuf_fragment>
    vec3 ice = vec3(.58,.92,1.);
    vec3 blue = vec3(.055,.47,1.);
    vec3 violet = vec3(.43,.17,1.);
    vec2 p = uvLocal;
    float age = meta.y;
    vec3 light;
    if (meta.x < .5) {
      float feather = 1. - smoothstep(.62,1.,length(p));
      p.x *= 1.9;
      float r = length(p);
      float flare = exp(-2.6*abs(p.x) - 92.*abs(p.y)) * exp(-2.6*age);
      float a = atan(p.y,p.x+.00001);
      float haze = sin(7.*a - 9.*r + age) + .45*sin(13.*a + 3.*age);
      float rays = pow(max(.0,.5+.5*sin(41.*a + 3.*sin(13.*a) + 1.3*haze)),3.);
      float fan = .14*(.3+rays)*exp(-4.1*r)*smoothstep(.0,.11,r)*exp(-1.1*age);
      float star = exp(-56.*r*r - 2.4*age);
      float halo = exp((-6.4+.55*haze)*r - 1.3*age);
      light = feather * (ice * (3.1*star + 1.3*flare + fan) + blue * (1.6*halo + fan));
    } else if (meta.x < 2.5) {
      float a = p.x;
      float curl = sin(a*22. + age + 4.*sin(a*5. + age));
      float grain = .5 + .5*sin(a*67. - 2.*age + 3.*curl);
      float echo = meta.x - 1.;
      float ridge = p.y + (.03+.05*echo) * curl;
      float line = 1. - smoothstep(.0,.064 + min(.21,fwidth(ridge)),abs(ridge));
      float haze = exp(-3.5*abs(ridge)) * (1.-smoothstep(.68,1.,abs(p.y)));
      float plume = sin(a*41. + ridge*4. + 2.*curl);
      float veil = exp(-6.*abs(ridge + .26 + .14*plume)) * grain;
      vec3 colour = mix(blue,violet,echo);
      float textureLight = .48 + .35*grain + .17*curl;
      light = colour * (.62*haze + .55*veil + .24*plume*grain*haze) +
              mix(colour,ice,.55) * line * textureLight * (2. - 1.3*echo);
    } else {
      light = mix(blue,ice,p.y) * pow(max(p.y,0.),2.1) * exp(-4.*abs(p.x));
    }
    gl_FragColor = vec4(light, meta.z);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }`;

function geometry() {
  const g = new THREE.InstancedBufferGeometry();
  const points: number[] = [], indices: number[] = [];
  function strip(kind: number, n: number, x0: number, x1: number, y0: number, y1: number) {
    for (let i = 0; i <= n; i++) {
      const j = points.length / 3;
      const x = x0 + (x1 - x0) * i / n;
      points.push(x, y0, kind, x, y1, kind);
      if (i) indices.push(j-2, j-1, j, j, j-1, j+1);
    }
  }
  strip(0, 1, -1, 1, -1, 1);
  strip(1, 160, 0, 2*Math.PI, -1, 1);
  strip(2, 160, 0, 2*Math.PI, -1, 1);
  for (let i = 0; i < 64; i++) strip(3+i, 1, -1, 1, 0, 1);
  g.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
  g.setIndex(indices);
  g.instanceCount = 0;
  return g;
}

export class NovaBurst {
  private readonly fields = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY * 4), 4);
  private readonly ages = new THREE.InstancedBufferAttribute(new Float32Array(CAPACITY), 1).setUsage(THREE.DynamicDrawUsage);
  readonly mesh = new THREE.Mesh(geometry(), new THREE.ShaderMaterial({
    vertexShader: vertex, fragmentShader: fragment, uniforms: { brightness: { value: 1 } },
    transparent: true, blending: THREE.AdditiveBlending, depthWrite: false,
    side: THREE.DoubleSide, forceSinglePass: true,
  }));

  constructor(private readonly hdr = false) {
    this.mesh.name = 'NOVA • expanding field';
    this.mesh.geometry.setAttribute('field', this.fields).setAttribute('age', this.ages);
    this.mesh.frustumCulled = this.mesh.visible = false;
    this.mesh.renderOrder = 9;
  }

  /** The queue is ordered oldest first. The one shared mesh never grows. */
  burst(at: THREE.Vector3, radius: number) {
    const g = this.mesh.geometry;
    if (g.instanceCount === CAPACITY) this.retire(1);
    const slot = g.instanceCount++;
    this.fields.setXYZW(slot, at.x, at.y, at.z, radius);
    this.ages.setX(slot, 0);
    this.fields.needsUpdate = this.ages.needsUpdate = true;
    this.mesh.visible = true;
  }

  private retire(n: number) {
    this.fields.array.copyWithin(0, n * 4);
    this.ages.array.copyWithin(0, n);
    this.mesh.geometry.instanceCount -= n;
    this.fields.needsUpdate = true;
    this.mesh.visible = this.mesh.geometry.instanceCount > 0;
  }

  /** Advance on BattleView's combat clock, including post-battle decay. */
  update(dt: number, brightness: number) {
    if (!this.mesh.visible) return;
    // With bloom, attenuation happens before the filmic curve lifts the dim light.
    this.mesh.material.uniforms.brightness.value = this.hdr ? brightness * brightness : brightness;
    if (!dt) return;
    let expired = 0;
    for (let i = 0; i < this.mesh.geometry.instanceCount; i++) {
      const age = this.ages.getX(i) + dt;
      this.ages.setX(i, age);
      if (age >= LIFETIME) expired++;
    }
    if (expired) this.retire(expired);
    this.ages.needsUpdate = true;
  }

  dispose() {
    this.mesh.removeFromParent();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}
