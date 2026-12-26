import { merge } from './geometry';
import * as THREE from 'three';
import type { ShipState } from '@/simulation/types';
import { isSurfaceGun, TRUNNION_KM } from '@/simulation/surface';
import { getShipTemplate } from './ships';

/**
 * What a surface gun stands on: a walled crater ten kilometres across, a
 * turning carriage, capacitor halls and the reactor domes that feed them. The
 * barrel is the gun's own hull, aimed by the simulation; this follows it round
 * and never affects it. When the gun dies its lights go out and the barrel
 * falls across the wall, and stays there.
 */
const KM = 10;
const UP = new THREE.Vector3(0, 1, 0);

interface Kit { rock: THREE.Material; armour: THREE.Material; dark: THREE.Material; light: THREE.Material; warn: THREE.Material; blue: THREE.Material; pit: THREE.Material }
interface Works { root: THREE.Group; carriage: THREE.Group; lights: THREE.Mesh[]; dead: boolean }

const lathe = (points: [number, number][], segments = 72) =>
  new THREE.LatheGeometry(points.map(([r, y]) => new THREE.Vector2(r, y)), segments);

/** Bulldozed regolith, not a machined ring. The inner lip is left true: the capacitor banks stand on it. */
function roughen(g: THREE.BufferGeometry): THREE.BufferGeometry {
  const p = g.getAttribute('position');
  for (let i = 0; i < p.count; i++) {
    const x = p.getX(i), z = p.getZ(i), r = Math.hypot(x, z), a = Math.atan2(x, z);
    const loose = THREE.MathUtils.smoothstep(r, 47, 66);
    p.setY(i, p.getY(i) + loose * (Math.sin(a * 11 + r * .21) * .7 + Math.sin(a * 29 - r * .4) * .55 + Math.sin(a * 5 + 1.3) * .9));
    const out = 1 + loose * .035 * (Math.sin(a * 7 + .6) + .6 * Math.sin(a * 17));
    p.setX(i, x * out); p.setZ(i, z * out);
  }
  g.computeVertexNormals();
  return g;
}

/** Grain for ground that has been dug and heaped: several sizes of mottling, no picture needed. */
function regolith(): THREE.DataTexture {
  const n = 256, data = new Uint8Array(n * n * 4);
  const hash = (x: number, y: number) => { const v = Math.sin(x * 127.1 + y * 311.7) * 43758.5453; return v - Math.floor(v); };
  const noise = (x: number, y: number, cells: number) => {
    const u = x / n * cells, v = y / n * cells, i = Math.floor(u), j = Math.floor(v), a = u - i, b = v - j;
    const s = a * a * (3 - 2 * a), t = b * b * (3 - 2 * b), at = (p: number, q: number) => hash(p % cells, q % cells);
    return (at(i, j) * (1 - s) + at(i + 1, j) * s) * (1 - t) + (at(i, j + 1) * (1 - s) + at(i + 1, j + 1) * s) * t;
  };
  for (let y = 0; y < n; y++) for (let x = 0; x < n; x++) {
    const v = .5 * noise(x, y, 8) + .3 * noise(x, y, 32) + .2 * noise(x, y, 128), k = (y * n + x) * 4;
    data[k] = data[k + 1] = data[k + 2] = Math.round(255 * (.55 + .45 * v)); data[k + 3] = 255;
  }
  const map = new THREE.DataTexture(data, n, n);
  map.wrapS = map.wrapT = THREE.RepeatWrapping; map.repeat.set(9, 1.6); map.colorSpace = THREE.SRGBColorSpace;
  map.magFilter = THREE.LinearFilter; map.minFilter = THREE.LinearMipmapLinearFilter; map.generateMipmaps = true; map.needsUpdate = true;
  return map;
}

export class SurfaceWorks {
  readonly group = new THREE.Group();
  private readonly foundation = new Map<THREE.Material, THREE.BufferGeometry>();
  private readonly works = new Map<string, Works>();
  private readonly geometry: Record<string, THREE.BufferGeometry> = {};
  private readonly kit: Kit = {
    rock: new THREE.MeshStandardMaterial({ color: 0x9a968e, roughness: 1, metalness: 0, map: regolith(), side: THREE.DoubleSide }),
    armour: new THREE.MeshStandardMaterial({ color: 0x4d565f, roughness: .5, metalness: .6, side: THREE.DoubleSide }),
    dark: new THREE.MeshStandardMaterial({ color: 0x23282e, roughness: .6, metalness: .6 }),
    light: new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x7cc4ff, emissiveIntensity: 2.2 }),
    warn: new THREE.MeshStandardMaterial({ color: 0x200606, emissive: 0xff3a24, emissiveIntensity: 2.6 }),
    blue: new THREE.MeshStandardMaterial({ color: 0x2360a8, roughness: .5, metalness: .3 }),
    pit: new THREE.MeshStandardMaterial({ color: 0x07090b, roughness: 1, metalness: 0 }),
  };
  private readonly yaw = new THREE.Quaternion();
  private readonly out = new THREE.Vector3();
  private readonly burnt = new THREE.MeshStandardMaterial({ color: 0x1b1a1b, roughness: .95, metalness: .3 });

  constructor() {
    this.group.name = 'surface-works';
    const g = this.geometry;
    // Out from the pit: floor, inner wall, terrace, crest, and a long outer slope that runs on underground.
    // The floor is above the ground outside: it is built up, not dug, all but the breech pit.
    g.wall = roughen(lathe([[108, -11], [96, -4.5], [84, -.6], [74, 2], [66, 4], [60, 5.4], [56, 5], [50, 1]], 180));
    // The fort: twelve faces of sloped plate round the pit, high enough to hide the breech from the ground.
    g.fort = lathe([[63, 1], [60, 6], [51, 12], [44, 12.6], [41, 10.5], [39, 9.6], [38, 1.4]], 12).toNonIndexed();
    g.fort.computeVertexNormals();
    g.floor = lathe([[39, 1.5], [31, 1.5], [30.6, 2.4], [0.01, 2.4]], 72);
    g.lamp = new THREE.TorusGeometry(31.2, .16, 4, 96).rotateX(Math.PI / 2).translate(0, 2.2, 0);
    g.table = lathe([[30, 2.2], [30, 4.6], [26, 6], [0.01, 6]], 12).toNonIndexed();
    g.table.computeVertexNormals();
    // The slot the breech swings down into.
    g.slot = new THREE.BoxGeometry(18.6, .5, 40).translate(0, 5.95, -6);
    // Cheeks either side of the trunnion: slabs, raked fore and aft.
    const cheek = new THREE.Shape([[-19, 0], [15, 0], [13, 6], [5.4, 19.4], [2.6, 21.6], [-3.6, 21.6], [-7, 18.6], [-17.4, 6]].map(([z, y]) => new THREE.Vector2(z, y)));
    g.tower = new THREE.ExtrudeGeometry(cheek, { depth: 4.4, bevelEnabled: true, bevelThickness: .5, bevelSize: .5, bevelSegments: 1, steps: 1 }).rotateY(-Math.PI / 2).translate(2.2, 4.4, 0);
    g.hub = new THREE.CylinderGeometry(4.6, 5.2, 1.7, 12).rotateZ(-Math.PI / 2).translate(3.1, TRUNNION_KM * KM, 0);
    g.stripe = new THREE.BoxGeometry(.3, .9, 15).translate(2.95, 9.4, -2);
    // Capacitor casemates let into the slope, each with a slit of light.
    const block = new THREE.Shape([[38.6, 9], [39.6, 14.6], [42, 15.4], [50.5, 13.6], [60, 6], [60, 2], [38.6, 2]].map(([z, y]) => new THREE.Vector2(z, y)));
    g.bank = new THREE.ExtrudeGeometry(block, { depth: 9, bevelEnabled: true, bevelThickness: .5, bevelSize: .4, bevelSegments: 1, steps: 1 }).rotateY(-Math.PI / 2).translate(4.5, 0, 0);
    g.fin = new THREE.BoxGeometry(.7, 1.6, 9).rotateX(.2).translate(0, 15.3, 45.6);
    g.port = new THREE.BoxGeometry(6.6, .3, .3).translate(0, 12.4, 38.7);
    // Close defence on the points of the wall: a low turret, twin barrels.
    g.gun = new THREE.CylinderGeometry(1.5, 2.6, 2.2, 6).translate(0, 13.4, 47.4);
    g.barrel = new THREE.CylinderGeometry(.22, .3, 7, 6).rotateX(Math.PI / 2 - .5).translate(0, 15.4, 50.8);
    g.dome = new THREE.SphereGeometry(9, 28, 10, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, .62, 1);
    g.collar = lathe([[13, -7], [10.6, .5], [9.2, 1.5], [8.8, 1.2]], 36);
    g.conduit = new THREE.CylinderGeometry(1.15, 1.15, 34, 8).rotateX(Math.PI / 2);
    g.mast = new THREE.CylinderGeometry(.16, .5, 15, 6).translate(0, 7, 0);
    g.beacon = new THREE.SphereGeometry(.42, 8, 6).translate(0, 14.8, 0);
  }

  private raise(ship: ShipState): Works {
    const { geometry: g, kit } = this;
    const root = new THREE.Group(), carriage = new THREE.Group(), lights: THREE.Mesh[] = [];
    root.name = 'emplacement:' + ship.id;
    const add = (to: THREE.Object3D, key: string, material: THREE.Material) => {
      const mesh = new THREE.Mesh(g[key], material);
      to.add(mesh);
      if (material === kit.light || material === kit.warn) lights.push(mesh);
      return mesh;
    };
    // Bake the stationary structures once. Every site shares the same five
    // foundation meshes, while its turntable and blackout state stay independent.
    if (!this.foundation.size) {
      add(root, 'wall', kit.rock);
      add(root, 'floor', kit.dark);
      add(root, 'fort', kit.armour);
      add(root, 'lamp', kit.light);
      for (let i = 0; i < 12; i++) {
        const bay = new THREE.Group();
        bay.rotation.y = (i + .5) / 12 * 2 * Math.PI;
        root.add(bay);
        if (i % 2) {
          add(bay, 'bank', i % 4 === 3 ? kit.dark : kit.armour);
          for (const x of [-3, -1, 1, 3]) add(bay, 'fin', kit.dark).position.x = x;
          add(bay, 'port', kit.light);
        } else {
          add(bay, 'gun', kit.dark);
          for (const x of [-.7, .7]) add(bay, 'barrel', kit.dark).position.x = x;
        }
      }
      // Reactors stand clear of the wall, each with its own berm, and feed the banks through the ground.
      for (const [angle, out] of [[.55, 122], [2.35, 128], [3.9, 120]] as const) {
        const site = new THREE.Group();
        site.position.set(Math.sin(angle) * out, -3, Math.cos(angle) * out);
        site.rotation.y = angle;
        root.add(site);
        add(site, 'collar', kit.rock); add(site, 'dome', kit.armour);
        const run = add(site, 'conduit', kit.dark); run.position.set(0, .6, -24);
        const mast = add(site, 'mast', kit.dark); mast.position.set(9, 0, 6);
        const beacon = add(site, 'beacon', kit.warn); beacon.position.copy(mast.position);
      }
      root.updateMatrixWorld(true);
      const parts = new Map<THREE.Material, THREE.BufferGeometry[]>();
      root.traverse(node => {
        if (!(node instanceof THREE.Mesh)) return;
        const list = parts.get(node.material) ?? [];
        list.push(node.geometry.clone().applyMatrix4(node.matrixWorld));
        parts.set(node.material, list);
      });
      for (const [material, geometries] of parts) this.foundation.set(material, merge(geometries));
      root.clear();
      lights.length = 0;
    }
    for (const [material, geometry] of this.foundation) {
      const piece = new THREE.Mesh(geometry, material);
      root.add(piece);
      if (material === kit.light || material === kit.warn) lights.push(piece);
    }
    add(carriage, 'table', kit.dark);
    add(carriage, 'slot', kit.pit);
    for (const side of [-1, 1]) {
      const cheek = new THREE.Group();
      cheek.position.x = side * 13.4;
      // A half turn would point the rake aft on one side, so the cheek is mirrored.
      cheek.scale.x = side;
      carriage.add(cheek);
      add(cheek, 'tower', kit.armour); add(cheek, 'hub', kit.dark); add(cheek, 'stripe', kit.blue);
    }
    carriage.name = 'turntable';
    root.add(carriage);
    this.group.add(root);
    const works = { root, carriage, lights, dead: false };
    this.works.set(ship.id, works);
    return works;
  }

  /** `down`: the gun's hull has gone, and what is left of it can be laid in its place. */
  update(ships: readonly ShipState[], centre: THREE.Vector3, down: (ship: ShipState) => boolean, alpha = 1): void {
    for (const ship of ships) {
      if (!isSurfaceGun(ship.classId)) continue;
      const works = this.works.get(ship.id) ?? this.raise(ship);
      const { root, carriage } = works;
      // Straight down from the trunnion to the ground.
      const out = this.out.set(ship.pos.x, ship.pos.y, ship.pos.z).multiplyScalar(KM).sub(centre);
      const height = out.length();
      out.divideScalar(height);
      root.quaternion.setFromUnitVectors(UP, out);
      root.position.copy(centre).addScaledVector(out, height - TRUNNION_KM * KM);
      if (ship.alive) {
        // The foundation follows the Moon, but the barrel is rendered in world
        // space. Match its interpolated bearing and rotate about the same pivot.
        const x = THREE.MathUtils.lerp(ship.prevHeading.x, ship.heading.x, alpha);
        const z = THREE.MathUtils.lerp(ship.prevHeading.z, ship.heading.z, alpha);
        const yaw = Math.abs(x) + Math.abs(z) > 1e-9 ? Math.atan2(x, z) : 0;
        carriage.quaternion.copy(root.quaternion).invert().multiply(this.yaw.setFromAxisAngle(UP, yaw));
        const h = TRUNNION_KM * KM;
        carriage.position.set(0, -h, 0).applyQuaternion(carriage.quaternion);
        carriage.position.y += h;
      } else if (!works.dead && down(ship)) this.fell(works, ship.classId);
    }
  }

  private fell(works: Works, classId: string): void {
    works.dead = true;
    for (const light of works.lights) light.visible = false;
    const wreck = getShipTemplate(classId).group.clone(true);
    wreck.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = this.burnt; });
    // Off its trunnions, the barrel lying over the wall and the breech in the pit.
    wreck.position.set(2, 7.5, 0);
    wreck.rotation.set(.02, .11, .34, 'YXZ');
    works.carriage.add(wreck);
    // One cheek has given way under it.
    for (const part of works.carriage.children) if (part.scale.x < 0) part.rotation.z += .16;
    works.carriage.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = this.burnt; });
  }

  clear(): void { this.group.clear(); this.works.clear(); }

  dispose(): void {
    this.clear();
    for (const g of this.foundation.values()) g.dispose();
    for (const g of Object.values(this.geometry)) g.dispose();
    (this.kit.rock as THREE.MeshStandardMaterial).map?.dispose();
    for (const m of [...Object.values(this.kit), this.burnt]) m.dispose();
  }
}
