import { eclipseEnabled } from '@/rendering/eclipse';
import { YardContacts } from '@/rendering/eclipseDepth';
import * as THREE from 'three';
import { RoomEnvironment } from 'three/examples/jsm/environments/RoomEnvironment.js';
import { instantiateShip } from '@/rendering/ships';
import { createRefit } from '@/rendering/refit';
import { finishHull } from '@/rendering/finish';
import type { ShipClassDef } from '@/data/types';
import { shipyardPose, type YardPose } from './shipyardPose';

export const lighting = {
  dock: { label: 'Dock light', key: 0xffefda, edge: 0x79bfff, fill: 0xbcd5ff, power: 2.45, rim: 3.6, sky: 0.34 },
  solar: { label: 'Solar rim', key: 0xffdab8, edge: 0xffac63, fill: 0x94bbff, power: 1.35, rim: 6.2, sky: 0.19 },
  blue: { label: 'Blue hour', key: 0x9acbff, edge: 0x55f5ff, fill: 0x6d7ebf, power: 1.35, rim: 4.8, sky: 0.14 },
  white: { label: 'Inspection', key: 0xffffff, edge: 0xffffff, fill: 0xffffff, power: 2.6, rim: 1.8, sky: 0.92 },
};
export type Lighting = keyof typeof lighting;

// Fixed views can reuse both projected silhouettes for all servo frames.
// Keep the envelope at its widest so limb movement never pumps the zoom.
function project(points: Float32Array, matrix: THREE.Matrix4) {
  const m = matrix.elements;
  let left = Infinity, right = -Infinity, top = -Infinity, bottom = Infinity;
  for (let i = 0; i < points.length; i += 3) {
    const x = points[i] * m[0] + points[i + 1] * m[1] + points[i + 2] * m[2];
    const y = points[i] * m[4] + points[i + 1] * m[5] + points[i + 2] * m[6];
    left = Math.min(left, x);
    right = Math.max(right, x);
    bottom = Math.min(bottom, y);
    top = Math.max(top, y);
  }
  return { left, right, top, bottom };
}
type Bounds = ReturnType<typeof project>;

// Battle templates share geometry, materials and a plating shader. Take a
// private copy for this context. No disposal or scaling reaches the original.
export class ShipyardScene {
  private renderer: THREE.WebGLRenderer;
  private scene = new THREE.Scene();
  private camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 10);
  private rig = new THREE.Group();
  private key = new THREE.DirectionalLight();
  private rim = new THREE.DirectionalLight();
  private fill = new THREE.DirectionalLight();
  private contacts?: YardContacts;
  private reflection?: THREE.WebGLRenderTarget;
  private materials = new Map<THREE.Material, THREE.Material>();
  private parts: THREE.BufferGeometry[] = [];
  private points = new Float32Array(0);
  private frame?: { yaw: number; tilt: number; base: Bounds; expanded?: Bounds };
  private metres = 0;
  private refit?: THREE.Group;
  private compareBase = false;
  private halos?: THREE.SpriteMaterial;
  private pose?: ReturnType<typeof shipyardPose>;
  private chargeLight?: THREE.PointLight;
  private chargeHalo?: THREE.Sprite;
  private chargeTint = 0;
  private readonly haloMap: THREE.CanvasTexture;

  constructor(
    private canvas: HTMLCanvasElement,
    context: WebGL2RenderingContext,
    shadows = true,
  ) {
    this.renderer = new THREE.WebGLRenderer({ canvas, context, antialias: true, alpha: true });
    this.renderer.setClearColor(0x000000, 0);
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.08;
    this.scene.add(this.rig, this.camera, new THREE.HemisphereLight(0xc3dbff, 0x514252, 0.42));
    // Lights orbit with the viewer so the side away from the key still reads.
    this.camera.add(this.key, this.rim, this.fill);
    this.key.position.set(-1.8, 4.8, 0.28);
    this.rim.position.set(2.6, 1.9, -7.2);
    this.fill.position.set(2.1, -1.2, 1.5);
    const card = document.createElement('canvas');
    card.width = card.height = 96;
    const ctx = card.getContext('2d')!;
    const gradient = ctx.createRadialGradient(48, 48, 0, 48, 48, 48);
    for (const [t, c] of [
      [0, '#ffffffff'],
      [0.12, '#ffffffb5'],
      [0.21, '#ffffff70'],
      [0.45, '#ffffff28'],
      [1, '#ffffff00'],
    ] as const)
      gradient.addColorStop(t, c);
    ctx.fillStyle = gradient;
    ctx.fillRect(0, 0, 96, 96);
    this.haloMap = new THREE.CanvasTexture(card);
    if (shadows) {
      this.renderer.shadowMap.enabled = true;
      this.renderer.shadowMap.type = THREE.PCFShadowMap;
      this.key.castShadow = true;
      const px = Math.min(this.renderer.capabilities.maxTextureSize, eclipseEnabled() ? 4096 : 2048);
      this.key.shadow.mapSize.set(px, px);
      Object.assign(this.key.shadow.camera, {
        near: 0.1,
        far: 15,
        left: -0.75,
        right: 0.75,
        top: 0.75,
        bottom: -0.75,
      });
      this.key.shadow.camera.updateProjectionMatrix();
      this.key.shadow.normalBias = 0.00052;
      this.key.shadow.bias = -0.000024;
      this.key.shadow.intensity = 0.8;
    }
    this.setLight('dock');
    if (context.getExtension('EXT_color_buffer_float')) {
      if (eclipseEnabled()) this.contacts = new YardContacts(this.renderer);
      const generator = new THREE.PMREMGenerator(this.renderer);
      const room = new RoomEnvironment();
      try {
        this.reflection = generator.fromScene(room, 0.04, 0.1, 100, { size: eclipseEnabled() ? 256 : 64 });
        this.scene.environment = this.reflection.texture;
      } finally {
        room.dispose();
        generator.dispose();
      }
    }
  }

  setLight(id: Lighting): void {
    const l = lighting[id];
    this.key.color.setHex(l.key);
    this.key.intensity = l.power;
    this.rim.color.setHex(l.edge);
    this.rim.intensity = l.rim;
    this.fill.color.setHex(l.fill);
    this.fill.intensity = id === 'white' ? 1.45 : 0.49;
    this.scene.environmentIntensity = l.sky;
  }

  private material = (source: THREE.Material): THREE.Material => {
    let local = this.materials.get(source);
    if (!local) {
      local = source.clone();
      local.onBeforeCompile = source.onBeforeCompile;
      local.customProgramCacheKey = source.customProgramCacheKey;
      this.materials.set(source, local);
    }
    return local;
  };

  private releaseHull(): void {
    this.frame = undefined;
    this.halos?.dispose();
    this.halos = undefined;
    this.pose = undefined;
    this.chargeLight?.dispose();
    this.chargeLight = undefined;
    this.chargeHalo?.material.dispose();
    this.chargeHalo = undefined;
    this.refit = undefined;
    this.rig.clear();
    for (const part of this.parts) part.dispose();
    this.parts.length = 0;
    this.points = new Float32Array(0);
  }

  select(ship: ShipClassDef): void {
    this.releaseHull();
    const built = instantiateShip(ship.id);
    const { group } = built;
    const box = new THREE.Box3().setFromObject(group, true);
    const size = box.getSize(new THREE.Vector3());
    const extent = Math.max(size.x, size.y, size.z);
    if (!(extent > 0 && size.z > 0)) throw new Error('Empty ship template');
    // Use the catalogue length even when the battle camera enlarges fighters.
    this.metres = (ship.lengthM.value * extent) / size.z;
    this.rig.scale.setScalar(1 / extent);
    box.getCenter(this.rig.position).multiplyScalar(-1 / extent);
    this.refit = createRefit(ship.id);
    group.add(this.refit);
    this.rig.add(group);
    this.rig.updateMatrixWorld(true);

    // Fitting to a rotated AABB wastes space on swept wings and long claws.
    // Cache vertices in the viewing frame once per class, then project just
    // two scalar components per vertex for exact orthographic framing.
    const vertices: number[] = [];
    const p = new THREE.Vector3();
    group.traverse((node) => {
      if (!(node instanceof THREE.Mesh)) return;
      const part = node.geometry.clone();
      this.parts.push(part);
      node.geometry = part;
      node.material = Array.isArray(node.material)
        ? node.material.map(this.material)
        : this.material(node.material);
      node.castShadow = !node.name.match(/windows|optic|lights|engine/);
      node.receiveShadow = node.castShadow;
      // Framing and scale follow the original catalogue hull in both views.
      if (node.parent === this.refit) return;
      const positions = part.getAttribute('position');
      for (let i = 0; i < positions.count; i++) {
        p.fromBufferAttribute(positions, i).applyMatrix4(node.matrixWorld);
        vertices.push(p.x, p.y, p.z);
      }
    });
    finishHull(group);
    this.points = Float32Array.from(vertices);
    this.pose = shipyardPose(group, ship);
    this.chargeTint = built.glowColor;
    if (ship.faction !== 'reaper' && built.engineNodes.length) {
      this.halos = new THREE.SpriteMaterial({
        map: this.haloMap,
        color: built.glowColor,
        transparent: true,
        blending: THREE.AdditiveBlending,
        depthWrite: false,
        toneMapped: false,
        opacity: 0.75,
      });
      built.engineNodes.forEach((point, i) => {
        const sp = new THREE.Sprite(this.halos);
        sp.position.copy(point);
        sp.position.z -= built.lengthUnits * 0.004;
        sp.scale.setScalar(
          (built.glowScales?.[i] ?? 1) * built.lengthUnits * (ship.role === 'fighter' ? 0.21 : 0.118),
        );
        this.refit!.add(sp);
      });
    }
    this.refit.visible = !this.compareBase;
  }

  get articulated() { return !!this.pose; }

  setPose(mode: YardPose) { this.pose?.set(mode); }

  advancePose(seconds: number, reduced: boolean): boolean {
    if (!this.pose) return false;
    const moving = this.pose.advance(seconds, reduced);
    const charge = this.pose.charge;
    // Only create local lighting on the first charge. No material shared
    // with the hull library or a second ship can acquire this glow.
    if (charge > 0 && !this.chargeHalo) {
      const eye = this.pose.rig.emitter!;
      const radius = Math.abs(eye.position.y) / .85;
      this.chargeLight = new THREE.PointLight(this.chargeTint, 0, .31, 2);
      this.chargeLight.position.z = radius * .62;
      this.chargeHalo = new THREE.Sprite(new THREE.SpriteMaterial({
        map: this.haloMap, color: this.chargeTint, transparent: true, toneMapped: false,
        blending: THREE.AdditiveBlending, depthWrite: false,
      }));
      this.chargeHalo.position.z = radius * .26;
      this.chargeHalo.scale.setScalar(radius * 2.6);
      eye.add(this.chargeLight, this.chargeHalo);
    }
    if (this.chargeHalo && this.chargeLight) {
      this.chargeLight.visible = this.chargeHalo.visible = charge > 0;
      this.chargeLight.intensity = charge * .016;
      this.chargeHalo.material.opacity = charge * .92;
    }
    return moving;
  }

  setOriginal(original: boolean) {
    this.compareBase = original;
    if (this.refit) this.refit.visible = !original;
  }

  draw(yaw: number, tilt: number, zoom: number): number {
    const { width, height } = this.canvas.getBoundingClientRect();
    if (!width || !height || !this.points.length) return 0;
    const limit = this.renderer.capabilities.maxTextureSize;
    const ratio = Math.min(
      window.devicePixelRatio || 1,
      limit / Math.max(width, height),
      Math.sqrt(9_000_000 / (width * height)),
    );
    const w = Math.max(1, Math.round(width * ratio)),
      h = Math.max(1, Math.round(height * ratio));
    if (this.canvas.width !== w || this.canvas.height !== h) this.renderer.setSize(w, h, false);

    const c = this.camera;
    // The fleet models use +Z forward, +Y dorsal. Retain yaw at the poles.
    c.rotation.set(-tilt, yaw, 0, 'YXZ');
    c.position.set(0, 0, 3).applyQuaternion(c.quaternion);
    c.updateMatrixWorld();
    if (!this.frame || this.frame.yaw !== yaw || this.frame.tilt !== tilt) {
      this.frame = { yaw, tilt, base: project(this.points, c.matrixWorld) };
    }
    let { left, right, top, bottom } = this.frame.base;
    const envelope = this.pose?.envelope;
    const framing = this.pose?.framing ?? 0;
    if (envelope && framing > 0) {
      const moving = this.frame.expanded ??= project(envelope, c.matrixWorld);
      left = THREE.MathUtils.lerp(left, Math.min(left, moving.left), framing);
      right = THREE.MathUtils.lerp(right, Math.max(right, moving.right), framing);
      top = THREE.MathUtils.lerp(top, Math.max(top, moving.top), framing);
      bottom = THREE.MathUtils.lerp(bottom, Math.min(bottom, moving.bottom), framing);
    }
    const aspect = width / height;
    const span = Math.max((right - left) / (aspect * 0.86), (top - bottom) / 0.84) / zoom;
    c.left = (left + right - span * aspect) / 2;
    c.right = c.left + span * aspect;
    c.bottom = (bottom + top - span) / 2;
    c.top = c.bottom + span;
    c.updateProjectionMatrix();
    if (this.contacts) this.contacts.draw(this.renderer,this.scene,c,w,h);
    else this.renderer.render(this.scene, c);
    return (this.metres * span) / this.canvas.clientHeight;
  }

  dispose(): void {
    this.releaseHull();
    for (const material of this.materials.values()) material.dispose();
    this.materials.clear();
    this.contacts?.dispose();
    this.reflection?.dispose();
    this.haloMap.dispose();
    this.key.shadow.dispose();
    this.scene.clear();
    this.renderer.dispose();
    this.renderer.forceContextLoss();
  }
}
