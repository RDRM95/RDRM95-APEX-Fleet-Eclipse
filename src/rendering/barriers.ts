import { shieldStyle } from './visualWeight';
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
      energy: { value: 0 }, spread: { value: 0 }, priorSpread: { value: 0 },
      incident: { value: new THREE.Vector3() }, priorIncident: { value: new THREE.Vector3() },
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
      uniform vec3 colour, centre, radii, impact, priorImpact, incident, priorIncident;
      uniform float extent, collapse, age, opacity, priorAge, priorOpacity, spread, priorSpread;
      varying vec3 vP, vN, vV;

      uniform float energy;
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

      // Measure radial distance from a strike in hull units. A second,
      // transverse test keeps a hit on the far flank from painting this one.
      vec4 pulse(vec3 at, vec3 bearing, float time, float width, float broken, vec3 radial, float rim) {
        vec3 offset = (vP - at) / extent;
        float arc = .5 * length(radial - unit((at - centre) / radii));
        // A grazing strike runs farther along its incoming bearing,
        // shearing across the curved hull instead of expanding as a disk.
        // No bearing (e.g. area effects) retains the radial response.
        float axial = dot(offset,bearing);
        float chord = sqrt(max(0., dot(offset,offset) - .37 * axial * axial));
        float d = (chord + .058*arc - .14*axial) / max(width, .001);
        float aa = clamp(fwidth(d), .003, .14);
        // The unstruck surface contributes exactly zero colour and opacity.
        if (d >= 1.0 || arc > .91) return vec4(0.);
        float mask = (1. - smoothstep(.48,1.,d)) * (1. - smoothstep(.62,.91,arc));
        float resolved = 1. - smoothstep(.035,.13,aa);
        float grain = sin(dot(offset,vec3(53.,-69.,127.)) + time*11.) *
                      sin(dot(offset,vec3(86.,107.,-45.)) - time*7.) * resolved;
        float front = .06 + (1. - exp(-time * 6.4)) * .81;
        float phase = d - front + .013 * grain + broken * .066 * grain;
        // A cold refracting edge, a narrow trailing caustic and a
        // slower field wash. Dampen fine detail below a pixel.
        float arcLight = bell(phase / (.014 + aa));
        float haze = bell(phase / (.104 + aa));
        float wake = bell((phase + .071 + .036*grain) / (.012 + aa));
        float flash = bell(d / (.123 + aa)) * exp(-time * 12.);
        float surface = bell(d / .66) * exp(-time * 5.3);
        vec3 cold = mix(colour, vec3(.79,.94,1.), .69);
        float forward = clamp(.5 + .5*axial / max(.0001,length(offset)),0.,1.);
        float crest = .54 + .38*forward + .18*grain;
        vec3 light = colour * (.33*haze + .37*wake + (.43 + rim*.86)*surface)
                   + cold * (1.24*flash + crest*arcLight);
        // A diffuse blue-green patch spreads along the hull. Keep the
        // exact same contact, occlusion, prior hit and rupture masks.
        if (energy > .5) {
          float field = bell(d / (.17 + front * .63)) * (.85 + .15 * grain);
          light = vec3(.25,1.,.85) * (field * (.68 + rim * .5) + .36 * haze)
                + vec3(.8,.97,1.) * (flash * 1.2 + .54 * arcLight);
        }
        float dim = .42 * bell((phase + .046) / (.056 + aa)) + .22 * wake + .18 * surface;
        if (broken > .5) {
          // The centre is punched out first. A short ragged edge runs off
          // the surface, revealing the live armour under the fracture.
          float tear = sin(dot(offset,vec3(-159.,131.,201.)) - grain * 2.) * resolved;
          float edge = d - time * 4.55 + .046 * grain + .016 * tear;
          float seam = bell(edge / (.033 + aa));
          float failure = smoothstep(-.22,.62,tear + grain);
          light = light*(.44 + .36*failure) + cold * seam * (.36 + .62*failure);
          mask *= smoothstep(-.062,.0,edge);
        }
        return vec4(light * (1. + grain * .14), dim) * mask;
      }
      void main() {
        #include <logdepthbuf_fragment>
        vec3 radial = unit((vP - centre) / radii);
        float rim = clamp(1. - abs(dot(unit(vN),unit(vV))),0.,1.);
        #ifdef ECLIPSE_FIELD
          // Evaluate derivatives before any non-uniform discard. These cells
          // can only modulate the local energy that survives the contact mask.
          vec2 cell = field((vP - centre) * (64. / extent));
        #endif
        vec4 result = pulse(impact,incident,age,spread,collapse,radial,rim*rim) * opacity;
        if (priorOpacity > .001)
          result += pulse(priorImpact,priorIncident,priorAge,priorSpread,0.,radial,rim*rim) * priorOpacity;
        if (max(max(result.r,result.g),max(result.b,result.a)) < .0001) discard;
        float extinction = min(.6, result.a);
        vec3 light = result.rgb;
        #ifdef ECLIPSE_FIELD
          float front = clamp(result.a * 2.4 + collapse * result.b * .55, 0., 1.);
          light *= 1. + .52 * cell.y;
          light += mix(colour, vec3(.78, .98, 1.), .38) * cell.x * front * .87;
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
const PULSE_SECONDS = .41;
const TEAR_SECONDS = .23;

/** Radius of the response as a fraction of envelope length. No fleet-wide
 * flash, even for the largest AU impact. */
export function fieldReach(drain: number, failed: boolean): number {
  const yieldScale = Math.log2(1 + Math.max(0, drain)) / 16;
  return Math.min(.39, .085 + .225 * yieldScale * yieldScale + (failed ? .078 : 0));
}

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
  private warmMaterial?: THREE.ShaderMaterial;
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

  prewarm(classId: string, warmHull?: THREE.Group): void {
    const { geometry } = this.shape(classId);
    if (!warmHull || this.warmMaterial) return;
    // All hull classes use the same shader variant. Submit one real draw
    // alongside the temporary damage hulls, before combat starts. Retain
    // only the material so Three keeps the program until the view is freed.
    const material = this.warmMaterial = shieldMaterial(this.hdr, this.eclipse);
    material.colorWrite = false;
    material.uniforms.radii.value.setScalar(1);
    const mesh = new THREE.Mesh(geometry, material);
    mesh.name = 'barrier-warmup';
    mesh.frustumCulled = false;
    warmHull.add(mesh);
  }

  /** Use only existing geometry for a cheap, conservative plating estimate.
   * Avoid template loading or warming a new class under heavy fire. */
  inset(classId: string, source: THREE.Object3D, point: THREE.Vector3): boolean {
    if (!this.cache.has(classId)) return false;
    this.surface(classId, source, point, undefined, point).lerp(source.position, .18);
    return true;
  }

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
      u.energy.value = shieldStyle(faction) === 'energy' ? 1 : 0;
      u.colour.value.setRGB(...(COLOURS[faction] ?? COLOURS.alliance!));
      u.priorOpacity.value = 0;
      u.age.value = 0;
    }
    const u = shell.mesh.material.uniforms;
    const reuse = collapse && damage === 0 && shell.life > 0;
    // Hold the first front until it has actually travelled. A volley of hits
    // within one tick should not erase the wave started by the previous tick.
    if (collapse) {
      u.priorOpacity.value = 0;
    } else if (shell.life > 0 && u.age.value > .055 && !u.collapse.value) {
      u.priorSpread.value = u.spread.value;
      u.priorImpact.value.copy(u.impact.value);
      u.priorIncident.value.copy(u.incident.value);
      u.priorAge.value = u.age.value;
      u.priorOpacity.value = u.opacity.value;
      shell.priorStrength = shell.strength;
    }
    if (reuse) contact.copy(u.impact.value).applyMatrix4(source.matrixWorld);
    else {
      u.impact.value.copy(contact).applyMatrix4(this.inverse);
      // surface() has converted the incoming origin to this frame. Store
      // that direction locally, so the wave follows a turning hull.
      if (origin) u.incident.value.subVectors(u.impact.value, this.origin).normalize();
      else u.incident.value.set(0,0,0);
    }
    shell.source = source;
    // A separate barriers_down event may carry zero drain. Preserve the
    // previous strike's footprint as the field peels open.
    const reach = fieldReach(damage, collapse);
    u.spread.value = reuse ? Math.max(u.spread.value, reach) : reach;
    shell.duration = collapse ? TEAR_SECONDS : PULSE_SECONDS;
    shell.life = shell.duration;
    shell.strength = collapse ? .98 : Math.min(.98, .56 + Math.sqrt(damage) / 68);
    u.collapse.value = collapse ? 1 : 0;
    u.age.value = 0;
    u.opacity.value = shell.strength;
    shell.mesh.matrix.copy(source.matrixWorld);
    shell.mesh.matrixWorldNeedsUpdate = true;
    return contact;
  }

  /** A direct hull strike must not relight a field or extend its lifetime.
   * Let the final outward fracture finish. Extinguish any stale normal pulse. */
  exposed(id: string): void {
    const shell = this.active.get(id);
    if (!shell || shell.mesh.material.uniforms.collapse.value > .5) return;
    shell.mesh.visible = false;
    this.group.remove(shell.mesh);
    this.pool.push(shell.mesh);
    this.active.delete(id);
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
      if (this.eclipse && eye) {
        // Angular size and residual energy. A small bias for retaining a
        // light stops adjacent, equally large contacts swapping each frame.
        const reach = u.spread.value * u.extent.value * shell.mesh.matrix.getMaxScaleOnAxis();
        this.spot.copy(u.impact.value).applyMatrix4(shell.mesh.matrix);
        const score = reach * u.opacity.value * Math.exp(-7 * u.age.value) *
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
    const reach = u.spread.value * u.extent.value * shell.mesh.matrix.getMaxScaleOnAxis();
    light.position.copy(u.impact.value).applyMatrix4(shell.mesh.matrix);
    light.color.copy(u.colour.value);
    light.distance = reach;
    light.intensity = .22 * reach ** 1.5 * u.opacity.value * Math.exp(-7 * u.age.value) * flashScale;
  }

  clear(): void {
    for (const shell of this.active.values()) { shell.mesh.visible = false; this.group.remove(shell.mesh); this.pool.push(shell.mesh); }
    this.active.clear();
    this.previous.clear();
    for (const light of this.lights) light.intensity = 0;
  }

  dispose(): void {
    this.clear();
    this.warmMaterial?.dispose();
    this.warmMaterial = undefined;
    for (const mesh of this.pool) mesh.material.dispose();
    this.pool = [];
    for (const shape of this.cache.values()) shape.geometry.dispose();
    this.cache.clear();
  }
}
