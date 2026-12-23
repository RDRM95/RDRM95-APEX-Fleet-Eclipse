import * as THREE from 'three';
import { eclipseEnabled } from './eclipse';

/**
 * Batched effect primitives. A battle keeps several hundred sparks and debris fragments alive at once; as
 * individual sprites and meshes each one was its own draw call (measured: about 700 sparks and 200 fragments in
 * 1,100 calls a frame at every fleet size). These draw each kind in one instanced call.
 */

// Never resend inactive storage. Several bursts may share a render
// frame, so replace the pending range rather than appending one per hit.
function uploadActive(attribute: THREE.InstancedBufferAttribute, count: number): void {
  if (!count) return;
  const length = count * attribute.itemSize;
  if (attribute.updateRanges.length === 1) attribute.updateRanges[0].count = length;
  else {
    attribute.clearUpdateRanges();
    attribute.addUpdateRange(0, length);
  }
  attribute.needsUpdate = true;
}

const SPARK_VERTEX = /* glsl */`
attribute vec4 centre;
attribute vec4 tint;
varying vec2 vUv;
varying vec4 vTint;
#ifdef ECLIPSE_SPARKS
  // For a streak xyz is its own short displacement. Expanding fire
  // pockets use stationary xyz seeds and a negative age code instead.
  // w = 2 marks an impact chip with its own hull-relative wake.
  attribute vec4 motion;
  varying vec3 vShape;
#endif
#include <common>
#include <logdepthbuf_pars_vertex>
void main() {
  vUv = uv;
  vTint = tint;
  // A camera-facing quad, as THREE.Sprite places it: offset in view space by the sprite's world size.
  vec4 mvPosition = modelViewMatrix * vec4(centre.xyz, 1.0);
  #ifdef ECLIPSE_SPARKS
    vShape = vec3(0., 0., motion.w);
    if (motion.w > 1.5) {
      vec3 axis = mat3(modelViewMatrix) * motion.xyz;
      // Suppress foreshortened tails. A fragment seen end on stays a
      // pinprick, with a well-defined basis even when its velocity is zero.
      vec2 projected = axis.xy + axis.z * mvPosition.xy / max(.001,-mvPosition.z);
      float len = length(projected);
      vec2 along = len > .00001 ? projected / len : vec2(1.,0.);
      vec2 across = vec2(-along.y,along.x);
      vShape.x = smoothstep(.01,.85,len / max(.001,centre.w));
      mvPosition.xyz -= axis * (1.-uv.x) * vShape.x;
      mvPosition.xy += (along*position.x + across*position.y * (1.-.26*vShape.x)) * centre.w;
    } else if (motion.w > 0.) {
      vec3 slip = mat3(modelViewMatrix) * motion.xyz;
      // Project the real displacement into the tangent plane. A particle
      // travelling straight towards us is a dot, never a sideways streak.
      vec2 tangent = slip.xy - mvPosition.xy * slip.z / min(-.001, mvPosition.z);
      float span = length(tangent);
      vec2 axis = span > .00001 ? tangent / span : vec2(1., 0.);
      vShape.x = min(3., span / max(.00001, centre.w));
      vec2 across = vec2(-axis.y, axis.x);
      mvPosition.xy += centre.w * (axis * (position.x - (1. - uv.x) * vShape.x) + across * position.y);
    } else {
      vShape.xy = fract(motion.xy * .157 + motion.z * vec2(.123, .589)) * 53.;
      mvPosition.xy += position.xy * centre.w;
    }
  #elif defined(RUPTURE)
    // A different orientation and expansion for each hot pocket. The
    // red channel carries its stable seed, green its cooling curve.
    float a = tint.r*37. + tint.g*.49;
    float s = sin(a), c = cos(a);
    mvPosition.xy += mat2(c,-s,s,c) * position.xy * centre.w;
    vTint.rgb = vec3(1.1, tint.g, tint.b);
  #else
    mvPosition.xy += position.xy * centre.w;
  #endif
  gl_Position = projectionMatrix * mvPosition;
  #include <logdepthbuf_vertex>
}
`;

const SPARK_FRAGMENT = /* glsl */`
uniform sampler2D map;
varying vec2 vUv;
varying vec4 vTint;
#include <common>
#include <logdepthbuf_pars_fragment>
#ifdef ECLIPSE_SPARKS
  varying vec3 vShape;
  float seed(vec2 p) {
    vec3 s = fract(p.xyx * vec3(.1031, .1030, .0973));
    s += dot(s, s.yzx + 33.33);
    return fract((s.x + s.y) * s.z);
  }
  float plumeNoise(vec2 p) {
    vec2 i = floor(p), f = fract(p);
    f = f * f * (3. - 2. * f);
    return mix(mix(seed(i), seed(i + vec2(1, 0)), f.x),
               mix(seed(i + vec2(0, 1)), seed(i + vec2(1, 1)), f.x), f.y);
  }
  // A hot turbulent interior expands inside a cooler broken envelope.
  // Its noise rides the puff as it drifts, with no per-pixel frame hash.
  vec4 fire(vec2 p, float t) {
    vec2 q = vShape.xy + p * (2.9 - .85 * t);
    float lobes = plumeNoise(q + vec2(t, -t));
    vec2 folds = mat2(1.8, 1.2, -1.2, 1.8) * q + lobes * .63;
    float curls = plumeNoise(folds - t * 1.7);
    float dust = plumeNoise(folds * 2.42 + curls);
    float density = (lobes * .53 + curls * .32 + dust * .15) - .5;
    float radius = length(p);
    float layer = .65 - radius + density * .6;
    float hot = smoothstep(.06, .58, layer + .25 * density - .21 * t);
    float edge = smoothstep(-.12, .15, layer) * (1. - smoothstep(.8, 1., radius));
    vec3 flame = mix(vec3(.78,.053,.006), vec3(2.6,1.2,.21), hot);
    flame += vec3(.37,.65,.87) * hot * hot * hot;
    return vec4(flame, edge * (.27 + .38 * hot) * (1. - .7 * t));
  }
  vec4 streak(vec2 uv) {
    // The head is exactly at the particle, and the incandescent wake
    // ends behind it. Preserve the head's width as the trail grows.
    vec2 p = uv - .5;
    p.x -= (1. - uv.x) * vShape.x;
    float aa = min(.14, length(fwidth(p)));
    float headWidth = .028 + .57 * aa;
    float head = exp2(-dot(p,p) / (headWidth * headWidth));
    float tail = max(0., -p.x) / (.34 + vShape.x);
    float cut = .015 + .32 * aa;
    float line = exp2(-p.y * p.y / (cut * cut) - 1590. * max(0., p.x) * max(0., p.x));
    float wake = line * (1. - smoothstep(.0, .87, tail));
    float halo = exp2(-107. * dot(p,p));
    return vec4(vec3(1.9,.56,.12) * wake + vec3(2.2,1.81,1.4) * head
              + vec3(.22,.091,.041) * halo, 1.);
  }
#endif
void main() {
  #include <logdepthbuf_fragment>
  gl_FragColor = vTint * texture2D(map, vUv);
  #ifdef ECLIPSE_SPARKS
    float resolved = 1. - smoothstep(.042, .14, length(fwidth(vUv)));
    if (vShape.z < 0. && resolved > 0.) {
      vec4 pocket = fire(vUv * 2. - 1., -vShape.z - 1.);
      // Preserve each batch's texture hue, notably the red Reaper debris.
      vec3 tint = textureLod(map, vec2(.61, .5), 0.).rgb;
      pocket.rgb = tint.r < .5 ? tint * .31 : pocket.rgb * tint;
      gl_FragColor = mix(gl_FragColor, pocket * vTint, resolved);
    } else if (vShape.z > 1.5) {
      float u = vUv.x;
      float d = abs(vUv.y-.5);
      float edge = 1.-smoothstep(.82,1.,u);
      float point = exp2(-145.*(u-.79)*(u-.79)-150.*d*d);
      float thread = exp2(-d*d*362.) * smoothstep(.0,.69,u);
      float vapour = exp2(-d*d*31.)*u*u;
      vec3 fire = mix(vec3(1.2,.10,.006),vec3(1.45,.61,.12),u);
      gl_FragColor = mix(gl_FragColor, vTint * vec4(fire + vec3(.8,1.3,1.86)*point,
                 (point*.84+thread*.78+vapour*.26)*edge),vShape.x);
    } else if (vShape.z > 0.) gl_FragColor = streak(vUv) * vTint;
  #endif
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
}
`;

/** Floats per spark in each instanced attribute. */
const STRIDE = 4;

/**
 * Additive camera-facing sprites that share one texture, drawn in one call. The shader follows three's own sprite
 * shader (view-space billboard, logarithmic depth, tone mapping and output colour space), so a batched spark is the
 * same picture as the `THREE.Sprite` it replaces. Fill it each frame: `begin`, `push` per spark, `commit`.
 */
export class SparkBatch {
  readonly mesh: THREE.Mesh<THREE.InstancedBufferGeometry, THREE.ShaderMaterial>;
  private readonly centres: Float32Array;
  private readonly tints: Float32Array;
  private readonly centreAttribute: THREE.InstancedBufferAttribute;
  private readonly tintAttribute: THREE.InstancedBufferAttribute;
  private readonly motion?: THREE.InstancedBufferAttribute;
  private used = 0;

  constructor(map: THREE.Texture, depthTest = true, readonly capacity = 1024, enhanced = eclipseEnabled(), rupture = false) {
    this.centres = new Float32Array(capacity * STRIDE);
    this.tints = new Float32Array(capacity * STRIDE);
    const geometry = new THREE.InstancedBufferGeometry();
    geometry.setAttribute('position', new THREE.Float32BufferAttribute([-0.5, -0.5, 0, 0.5, -0.5, 0, 0.5, 0.5, 0, -0.5, 0.5, 0], 3));
    geometry.setAttribute('uv', new THREE.Float32BufferAttribute([0, 0, 1, 0, 1, 1, 0, 1], 2));
    geometry.setIndex([0, 1, 2, 0, 2, 3]);
    this.centreAttribute = new THREE.InstancedBufferAttribute(this.centres, STRIDE).setUsage(THREE.DynamicDrawUsage);
    this.tintAttribute = new THREE.InstancedBufferAttribute(this.tints, STRIDE).setUsage(THREE.DynamicDrawUsage);
    geometry.setAttribute('centre', this.centreAttribute);
    geometry.setAttribute('tint', this.tintAttribute);
    if (enhanced && depthTest) {
      this.motion = new THREE.InstancedBufferAttribute(new Float32Array(capacity * STRIDE), STRIDE).setUsage(THREE.DynamicDrawUsage);
      geometry.setAttribute('motion', this.motion);
    }
    geometry.instanceCount = 0;
    const material = new THREE.ShaderMaterial({
      defines: this.motion ? { ECLIPSE_SPARKS: '' } : rupture ? { RUPTURE: 1 } : {},
      uniforms: { map: { value: map } }, vertexShader: SPARK_VERTEX, fragmentShader: SPARK_FRAGMENT,
      transparent: true, depthWrite: false, depthTest, blending: THREE.AdditiveBlending,
    });
    this.mesh = new THREE.Mesh(geometry, material);
    // Sparks are spread across the whole battle: one bounding volume would be meaningless.
    this.mesh.frustumCulled = false;
    // Additive layers commute with each other; drawing after the other transparent layers keeps the result
    // independent of where the batch's origin happens to sort.
    this.mesh.renderOrder = 5;
  }

  get count(): number { return this.used; }

  begin(): void { this.used = 0; }

  /** Add one spark: world position, world size, linear colour and opacity. Returns false when the batch is full. */
  push(x: number, y: number, z: number, scale: number, r: number, g: number, b: number, opacity: number,
    motion?: THREE.Vector3, elapsed = 0, life = 1, expanding = false, chip = false): boolean {
    if (this.used >= this.capacity) return false;
    const o = this.used * STRIDE;
    this.centres[o] = x; this.centres[o + 1] = y; this.centres[o + 2] = z; this.centres[o + 3] = scale;
    this.tints[o] = r; this.tints[o + 1] = g; this.tints[o + 2] = b; this.tints[o + 3] = opacity;
    if (this.motion) {
      if (!motion) this.motion.setXYZW(this.used, 0, 0, 0, 0);
      else if (chip) this.motion.setXYZW(this.used, motion.x * elapsed, motion.y * elapsed, motion.z * elapsed, 2);
      else if (expanding) this.motion.setXYZW(this.used, x - elapsed * motion.x, y - elapsed * motion.y, z - elapsed * motion.z, -1 - elapsed / life);
      else {
        const window = Math.min(.058, elapsed);
        this.motion.setXYZW(this.used, motion.x * window, motion.y * window, motion.z * window, 1);
      }
    }
    this.used++;
    return true;
  }

  commit(): void {
    this.mesh.geometry.instanceCount = this.used;
    uploadActive(this.centreAttribute, this.used);
    uploadActive(this.tintAttribute, this.used);
    if (this.motion) uploadActive(this.motion, this.used);
  }

  /** Geometry and material only: the texture belongs to whoever made it. */
  dispose(): void {
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
  }
}

/**
 * Debris fragments of one shape, drawn in one instanced call. Capacity doubles when it runs out, so a large battle
 * loses no fragments. Fill it each frame: `begin`, `push` per fragment, `commit`.
 */
export class FragmentBatch {
  mesh: THREE.InstancedMesh;
  private used = 0;

  constructor(private readonly geometry: THREE.BufferGeometry, private readonly material: THREE.Material, private readonly parent: THREE.Object3D, capacity = 128) {
    this.mesh = this.build(capacity);
  }

  private build(capacity: number): THREE.InstancedMesh {
    const mesh = new THREE.InstancedMesh(this.geometry, this.material, capacity);
    mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
    mesh.frustumCulled = false;
    mesh.count = 0;
    this.parent.add(mesh);
    return mesh;
  }

  get count(): number { return this.used; }
  get capacity(): number { return this.mesh.instanceMatrix.count; }

  begin(): void { this.used = 0; }

  push(matrix: THREE.Matrix4, tint?: THREE.Color): void {
    if (this.used >= this.capacity) {
      const old = this.mesh;
      const next = this.build(this.capacity * 2);
      (next.instanceMatrix.array as Float32Array).set(old.instanceMatrix.array as Float32Array);
      if (old.instanceColor) {
        next.setColorAt(0, new THREE.Color());
        (next.instanceColor!.array as Float32Array).set(old.instanceColor.array as Float32Array);
      }
      this.parent.remove(old);
      old.dispose();
      this.mesh = next;
    }
    if (tint) this.mesh.setColorAt(this.used, tint);
    this.mesh.setMatrixAt(this.used++, matrix);
  }

  commit(): void {
    this.mesh.count = this.used;
    uploadActive(this.mesh.instanceMatrix, this.used);
    if (this.mesh.instanceColor) uploadActive(this.mesh.instanceColor, this.used);
  }

  /** The instance buffers only: geometry and material are shared and belong to the owner. */
  dispose(): void {
    this.parent.remove(this.mesh);
    this.mesh.dispose();
  }
}
