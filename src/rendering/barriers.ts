import * as THREE from 'three';
import { SHIP_CLASSES } from '@/data/ships';
import type { FactionId } from '@/data/types';
import { BarrierEnvelope } from './barrierEnvelope';
import { SCENE_COLOUR_GLSL, sceneDefines } from './sceneColour';
import { getShipTemplate, type BuiltShip } from './ships';
import { eclipseEnabled } from './eclipse';

export function buildBarrierGeometry(built: BuiltShip): THREE.BufferGeometry {
  return new BarrierEnvelope(built).geometry;
}

// Display-referred barrier light. Citadel fleets share a cool blue family.
// Alien fields take the colour of their own drive or carapace highlights.
const COLOURS: Partial<Record<FactionId, [number, number, number]>> = {
  alliance: [.27, .68, 1], turian: [.41, .6, 1], cerberus: [.52, .81, 1],
  geth: [.14, .9, 1], quarian: [.26, .84, .91], salarian: [.32, .96, .8],
  asari: [.56, .51, 1], reaper: [.52, .34, 1], prothean: [.94, .68, .34],
  covenant: [.62, .37, 1], sangheili: [.49, .58, 1], chaos: [1, .22, .24],
  axiom_guard: [1, .68, .23], skynet: [1, .28, .18], starfleet: [.21, .81, 1],
};

function shieldMaterial(hdr: boolean, eclipse: boolean): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      colour: { value: new THREE.Color() }, centre: { value: new THREE.Vector3() },
      radii: { value: new THREE.Vector3() }, extent: { value: 1 }, collapse: { value: 0 },
      flashScale: { value: 1 },
      impact: { value: new THREE.Vector3() }, age: { value: 0 }, opacity: { value: 0 },
      priorImpact: { value: new THREE.Vector3() }, priorAge: { value: 0 }, priorOpacity: { value: 0 },
    },
    // Ship materials use logarithmic depth. Their near side would otherwise
    // hide the front of the field, leaving only a halo against empty sky.
    vertexShader: `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      varying vec3 vP, vN, vV;
      #ifdef ECLIPSE_FIELD
        varying vec3 vHullNormal;
      #endif
      void main() {
        vP = position;
        vN = normalMatrix * normal;
        #ifdef ECLIPSE_FIELD
          vHullNormal = normal;
        #endif
        vec4 mv = modelViewMatrix * vec4(position, 1.0);
        vV = -mv.xyz;
        gl_Position = projectionMatrix * mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: `${SCENE_COLOUR_GLSL}
      #include <logdepthbuf_pars_fragment>
      uniform vec3 colour, centre, radii, impact, priorImpact;
      uniform float extent, collapse, age, opacity, priorAge, priorOpacity;
      varying vec3 vP, vN, vV;

      float bell(float x) { return exp(-min(x*x, 60.)); }
      vec3 unit(vec3 v) { return v / max(length(v), .00001); }

      #ifdef ECLIPSE_FIELD
      varying vec3 vHullNormal;
      uniform float flashScale;
      // Overlapping triangular lattices. The nearest point owns a hexagonal
      // cell. Derivatives fade the cell boundaries before they alias.
      vec2 cells(vec2 p) {
        const vec2 period = vec2(1.732051, 1.);
        vec2 a = mod(p + .5 * period, period) - .5 * period;
        vec2 b = mod(p, period) - .5 * period;
        vec2 q = dot(a,a) < dot(b,b) ? a : b;
        vec2 id = floor((p - q) * vec2(1.1547, 2.) + .5);
        vec3 h = fract(id.xyx * vec3(.1031, .1030, .0973));
        h += dot(h, h.yzx + 33.33);
        float seed = fract((h.x + h.y) * h.z);
        float border = .5 - max(abs(q.y), dot(abs(q), vec2(.866025, .5)));
        float pixel = max(.005, length(fwidth(p)));
        float resolved = 1. - smoothstep(.11, .36, pixel);
        float line = 1. - smoothstep(.0, .025 + pixel * .72, border);
        return vec2(line * (.38 + .62 * seed), seed - .5) * resolved;
      }
      // Blend in the ship's own frame, never screen space. The ripple and
      // the tear stay on the envelope even as an articulated hull turns.
      vec2 field(vec3 p) {
        vec3 w = vHullNormal * vHullNormal;
        w *= w;
        w *= w;
        w /= max(dot(w, vec3(1.)), .00001);
        return w.x * cells(p.zy) + w.y * cells(p.xz) + w.z * cells(p.xy);
      }
      #endif

      // The bright contact fades locally. A compression front and its slower
      // afterwave run around the curved field, never through the silhouette.
      vec4 pulse(vec3 at, float time, vec3 radial, float shimmer) {
        float arc = .5 * length(radial - unit((at - centre) / radii));
        float d = mix(length(vP - at) / extent, arc, .4);
        float travel = time * 1.78;
        float delta = d - travel + .006 * shimmer;
        float aa = clamp(fwidth(d), .001, .045);
        float leading = bell(delta / (.008 + aa));
        float halo = bell(delta / (.043 + aa));
        float echo = bell((d - travel * .8 + .008 * shimmer) / (.009 + aa));
        float core = bell(d / (.039 + aa)) * exp(-time * 6.);
        float spill = bell(d / .15) * exp(-time * 5.);
        float energy = (.45 * leading + .30 * halo + .28 * echo) * (1. + .27 * shimmer);
        vec3 hot = mix(colour, vec3(.84, .96, 1.), .82);
        vec3 glow = colour * (energy + spill * .57) + hot * (core * 1.9 + leading * .48);
        // The brief compression band occludes a little reflected light.
        // Additive light alone washes away on sunlit, white armour.
        float shadow = .40 * bell((delta + .012) / (.018 + aa)) + .23 * echo + .24 * spill;
        return vec4(glow, shadow);
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 radial = unit((vP - centre) / radii);
        float f = clamp(1. - abs(dot(unit(vN), unit(vV))), 0., 1.);
        float rim = f * f;
        float shimmer = sin(17.*radial.z - 11.*radial.y + 6.*age) *
                        sin(24.*radial.x + 13.*radial.y - 8.*age);
        vec4 pulseLight = pulse(impact, age, radial, shimmer) * opacity;
        if (priorOpacity > .001)
          pulseLight += pulse(priorImpact, priorAge, radial, shimmer) * priorOpacity;
        vec3 light = pulseLight.rgb;
        #ifdef ECLIPSE_FIELD
          vec2 cell = field((vP - centre) * (38. / extent));
          float front = clamp(pulseLight.a * 2.4, 0., 1.);
          light *= 1. + .52 * cell.y;
          light += mix(colour, vec3(.78, .98, 1.), .38) * cell.x * front * .87;
        #endif
        // Against the stars the grazing edge reads as one enclosing field.
        // Keep the field face thin so the plating remains legible through it.
        float base = .058 + .27 * f + .5 * rim + .35 * rim * rim;
        float charge = max(opacity, priorOpacity);
        float grazing = smoothstep(.74, .99, f);
        light += colour * base * charge * (1. + .10 * shimmer);
        light += vec3(.25, .41, .54) * grazing * charge;
        float extinction = min(.54, pulseLight.a);
        if (collapse > .5) {
          // Energy runs out from the final contact and the rim tears away.
          float d = .5 * length(radial - unit((impact - centre) / radii));
          float edge = d - 1.46 * age + .05 * shimmer;
          #ifdef ECLIPSE_FIELD
            edge += .12 * cell.y;
            light += colour * cell.x * charge * bell(edge / .085) * 1.8;
          #endif
          light += vec3(.82, .91, 1.) * (.58 * bell(edge / .058) + .38 * exp(-age * 15.)) * charge;
          float intact = smoothstep(-.17, -.025, edge);
          light *= intact;
          extinction *= intact;
        }
        #ifdef ECLIPSE_FIELD
          light *= flashScale;
          extinction *= flashScale;
        #endif
        gl_FragColor = additiveOut(min(light, vec3(1.)), 1.);
        gl_FragColor.a = extinction;
      }`,
    defines: eclipse ? { ...sceneDefines(hdr), ECLIPSE_FIELD: '' } : sceneDefines(hdr),
    transparent: true, depthWrite: false, side: THREE.FrontSide,
    blending: THREE.CustomBlending, blendSrc: THREE.OneFactor, blendDst: THREE.OneMinusSrcAlphaFactor,
  });
}

type BarrierMesh = THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
interface Shell {
  mesh: BarrierMesh;
  source: THREE.Object3D;
  life: number;
  duration: number;
  strength: number;
  priorStrength: number;
}

const MAX_SHELLS = 40;
const PULSE_SECONDS = .68;

/** One mesh per affected ship. A second pulse can finish travelling while the
 * next hit lights up another part of the same shell. Only hits reveal it. */
export class HullBarriers {
  hdr = false;
  readonly group = new THREE.Group();
  // Stay in the scene even when dark. Changing the scene's light count on
  // each impact would force Three to compile new hull programs mid-battle.
  readonly illumination = new THREE.Group();
  private readonly lights: THREE.PointLight[] = [];
  private readonly spot = new THREE.Vector3();
  private readonly previous = new Set<Shell>();
  private cache = new Map<string, BarrierEnvelope>();
  private active = new Map<string, Shell>();
  private pool: BarrierMesh[] = [];
  private inverse = new THREE.Matrix4();
  private origin = new THREE.Vector3();
  get activeCount(): number { return this.active.size; }
  get cachedClasses(): number { return this.cache.size; }

  constructor(private readonly eclipse = eclipseEnabled()) {
    if (!eclipse) return;
    for (let i = 0; i < 2; ++i) {
      const light = new THREE.PointLight(0xffffff, 0, 1, 1.5);
      light.name = 'barrier-contact';
      this.illumination.add(light);
      this.lights.push(light);
    }
  }

  private shape(classId: string): BarrierEnvelope {
    let shape = this.cache.get(classId);
    if (!shape) {
      shape = new BarrierEnvelope(getShipTemplate(classId));
      this.cache.set(classId, shape);
    }
    return shape;
  }

  prewarm(classId: string): void { this.shape(classId); }

  /** Return the rendered world-space contact without firing a pulse, e.g.
   * for a continuous beam. Passing the beam's endpoint as out is safe. */
  surface(classId: string, source: THREE.Object3D, position: THREE.Vector3, origin?: THREE.Vector3,
    out = new THREE.Vector3()): THREE.Vector3 {
    source.updateWorldMatrix(true, false);
    this.inverse.copy(source.matrixWorld).invert();
    const start = origin && this.origin.copy(origin).applyMatrix4(this.inverse);
    this.shape(classId).project(out.copy(position).applyMatrix4(this.inverse), start);
    return out.applyMatrix4(source.matrixWorld);
  }

  hit(id: string, classId: string, source: THREE.Object3D, position: THREE.Vector3, damage: number,
    collapse = false, origin?: THREE.Vector3): THREE.Vector3 | undefined {
    if ((!(damage > 0) && !collapse) || !source.visible) return;
    let shell = this.active.get(id);
    if (!shell && this.active.size >= MAX_SHELLS) return;
    const contact = this.surface(classId, source, position, origin);
    if (!shell) {
      const geometry = this.shape(classId).geometry;
      const mesh = this.pool.pop() ?? new THREE.Mesh(geometry, shieldMaterial(this.hdr, this.eclipse));
      mesh.geometry = geometry; mesh.matrixAutoUpdate = false; mesh.visible = true;
      this.group.add(mesh);
      shell = { mesh, source, life: 0, duration: 0, strength: 0, priorStrength: 0 };
      this.active.set(id, shell);
      const u = mesh.material.uniforms;
      geometry.boundingBox!.getCenter(u.centre.value);
      geometry.boundingBox!.getSize(u.radii.value).multiplyScalar(.5);
      u.extent.value = Math.max(.01, geometry.boundingSphere!.radius * 2);
      const faction = SHIP_CLASSES[classId].faction;
      u.colour.value.setRGB(...(COLOURS[faction] ?? COLOURS.alliance!));
      u.priorOpacity.value = 0;
      u.age.value = 0;
    }
    const u = shell.mesh.material.uniforms;
    const reuse = collapse && shell.life > 0;
    // Hold the first front until it has actually travelled. A volley of hits
    // within one tick should not erase the wave started by the previous tick.
    if (shell.life > 0 && u.age.value > .055) {
      u.priorImpact.value.copy(u.impact.value);
      u.priorAge.value = u.age.value;
      u.priorOpacity.value = u.opacity.value;
      shell.priorStrength = shell.strength;
    }
    if (reuse) contact.copy(u.impact.value).applyMatrix4(source.matrixWorld);
    else u.impact.value.copy(contact).applyMatrix4(this.inverse);
    shell.source = source;
    shell.duration = collapse ? .8 : PULSE_SECONDS;
    shell.life = shell.duration;
    shell.strength = collapse ? .98 : Math.min(.98, .56 + Math.sqrt(damage) / 68);
    u.collapse.value = collapse ? 1 : 0;
    u.age.value = 0;
    u.opacity.value = shell.strength;
    shell.mesh.matrix.copy(source.matrixWorld);
    shell.mesh.matrixWorldNeedsUpdate = true;
    return contact;
  }

  update(dt: number, eye?: THREE.Vector3, flashScale = 1): void {
    const elapsed = Math.max(0, dt);
    let first: Shell | undefined, second: Shell | undefined;
    let best = 0, next = 0;
    for (const [id, shell] of this.active) {
      shell.life -= elapsed;
      if (shell.life <= 0 || !shell.source.parent || !shell.source.visible) {
        shell.mesh.visible = false; this.group.remove(shell.mesh); this.pool.push(shell.mesh); this.active.delete(id);
        continue;
      }
      shell.source.updateWorldMatrix(true, false);
      shell.mesh.matrix.copy(shell.source.matrixWorld);
      shell.mesh.matrixWorldNeedsUpdate = true;
      const u = shell.mesh.material.uniforms;
      u.flashScale.value = flashScale;
      u.age.value = shell.duration - shell.life;
      u.opacity.value = shell.strength * (1 - THREE.MathUtils.smoothstep(u.age.value, .055, shell.duration));
      if (u.priorOpacity.value > 0) {
        u.priorAge.value += elapsed;
        u.priorOpacity.value = shell.priorStrength * (1 - THREE.MathUtils.smoothstep(u.priorAge.value, .055, PULSE_SECONDS));
      }
      if (this.eclipse && eye && u.age.value < .5) {
        // Angular size and residual energy. A small bias for retaining a
        // light stops adjacent, equally large contacts swapping each frame.
        const size = u.extent.value * shell.mesh.matrix.getMaxScaleOnAxis();
        this.spot.copy(u.impact.value).applyMatrix4(shell.mesh.matrix);
        const score = size * u.opacity.value * Math.exp(-7 * u.age.value) *
          (this.previous.has(shell) ? 1.18 : 1) / Math.max(.01, this.spot.distanceTo(eye));
        if (score > best) { second = first; next = best; first = shell; best = score; }
        else if (score > next) { second = shell; next = score; }
      }
    }
    if (!this.eclipse) return;
    this.previous.clear();
    this.light(this.lights[0], first, flashScale);
    this.light(this.lights[1], second, flashScale);
  }

  private light(light: THREE.PointLight, shell: Shell | undefined, flashScale: number): void {
    if (!shell) { light.intensity = 0; return; }
    this.previous.add(shell);
    const u = shell.mesh.material.uniforms;
    const size = u.extent.value * shell.mesh.matrix.getMaxScaleOnAxis();
    light.position.copy(u.impact.value).applyMatrix4(shell.mesh.matrix);
    light.color.copy(u.colour.value);
    light.distance = size * .34;
    light.intensity = .041 * size ** 1.5 * u.opacity.value * Math.exp(-7 * u.age.value) * flashScale;
  }

  clear(): void {
    for (const shell of this.active.values()) { shell.mesh.visible = false; this.group.remove(shell.mesh); this.pool.push(shell.mesh); }
    this.active.clear();
    this.previous.clear();
    for (const light of this.lights) light.intensity = 0;
  }

  dispose(): void {
    this.clear();
    for (const mesh of this.pool) mesh.material.dispose();
    this.pool = [];
    for (const shape of this.cache.values()) shape.geometry.dispose();
    this.cache.clear();
  }
}
