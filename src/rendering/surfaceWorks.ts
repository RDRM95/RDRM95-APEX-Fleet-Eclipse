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

interface Kit { rock: THREE.Material; armour: THREE.Material; dark: THREE.Material; light: THREE.Material }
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

export class SurfaceWorks {
  readonly group = new THREE.Group();
  private readonly works = new Map<string, Works>();
  private readonly geometry: Record<string, THREE.BufferGeometry> = {};
  private readonly kit: Kit = {
    rock: new THREE.MeshStandardMaterial({ color: 0x4d4b48, roughness: 1, metalness: 0 }),
    armour: new THREE.MeshStandardMaterial({ color: 0x626b73, roughness: .62, metalness: .45 }),
    dark: new THREE.MeshStandardMaterial({ color: 0x2b3036, roughness: .7, metalness: .55 }),
    light: new THREE.MeshStandardMaterial({ color: 0x0a1420, emissive: 0x7cc4ff, emissiveIntensity: 2.2 }),
  };
  private readonly out = new THREE.Vector3();
  private readonly burnt = new THREE.MeshStandardMaterial({ color: 0x1b1a1b, roughness: .95, metalness: .3 });

  constructor() {
    this.group.name = 'surface-works';
    const g = this.geometry;
    // Out from the pit: floor, inner wall, terrace, crest, and a long outer slope that runs on underground.
    // The floor is above the ground outside: it is built up, not dug, all but the breech pit.
    g.wall = roughen(lathe([[104, -11], [92, -4.5], [80, -.6], [70, 2], [61, 5], [54, 7.8], [49, 8.2], [46.5, 6.4], [39, 6.2], [38, 1.4], [36, 1]], 180));
    g.floor = lathe([[38, 1.5], [31, 1.5], [30.6, 2.4], [0.01, 2.4]], 72);
    g.rim = new THREE.TorusGeometry(38.6, .55, 6, 96).rotateX(Math.PI / 2).translate(0, 6.5, 0);
    g.lamp = new THREE.TorusGeometry(30.4, .22, 4, 96).rotateX(Math.PI / 2).translate(0, 2.7, 0);
    g.table = lathe([[29, 2.2], [29, 3.6], [24, 4.4], [0.01, 4.4]], 48);
    // Barrel towers either side of the trunnion.
    const tower = new THREE.CylinderGeometry(3.6, 8.2, 19, 4, 1).rotateY(Math.PI / 4).scale(.62, 1, 1.25);
    g.tower = tower.translate(0, 13, 0);
    g.hub = new THREE.CylinderGeometry(4.3, 4.3, 5.4, 20).rotateZ(Math.PI / 2).translate(0, TRUNNION_KM * KM, 0);
    g.stay = new THREE.BoxGeometry(2.2, 17, 2).rotateX(.86).translate(0, 10, -11);
    g.bank = new THREE.BoxGeometry(6.4, 3.6, 5.2).translate(0, 7.8, 42.6);
    g.fin = new THREE.BoxGeometry(.5, 4.6, 4.4).translate(0, 8.2, 42.6);
    g.port = new THREE.BoxGeometry(3.6, .35, .3).translate(0, 8.4, 39.9);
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
      if (material === kit.light) lights.push(mesh);
      return mesh;
    };
    add(root, 'wall', kit.rock);
    add(root, 'floor', kit.dark);
    add(root, 'rim', kit.armour);
    add(root, 'lamp', kit.light);
    for (let i = 0; i < 16; i++) {
      const bay = new THREE.Group();
      bay.rotation.y = (i + .5) / 16 * 2 * Math.PI;
      root.add(bay);
      add(bay, 'bank', i % 4 === 3 ? kit.dark : kit.armour);
      if (i % 2) for (const x of [-2.4, 0, 2.4]) add(bay, 'fin', kit.dark).position.x = x;
      add(bay, 'port', kit.light);
    }
    // Reactors stand clear of the wall, each with its own berm, and feed the banks through the ground.
    for (const [angle, out] of [[.55, 118], [2.35, 124], [3.9, 116]] as const) {
      const site = new THREE.Group();
      site.position.set(Math.sin(angle) * out, -3, Math.cos(angle) * out);
      site.rotation.y = angle;
      root.add(site);
      add(site, 'collar', kit.rock); add(site, 'dome', kit.armour);
      const run = add(site, 'conduit', kit.dark); run.position.set(0, .6, -24);
      const mast = add(site, 'mast', kit.dark); mast.position.set(9, 0, 6);
      const beacon = add(site, 'beacon', kit.light); beacon.position.copy(mast.position);
    }
    add(carriage, 'table', kit.armour);
    for (const side of [-1, 1]) {
      add(carriage, 'tower', kit.armour).position.x = side * 11.6;
      add(carriage, 'hub', kit.dark).position.x = side * 11.4;
      add(carriage, 'stay', kit.dark).position.x = side * 11.6;
    }
    root.add(carriage);
    this.group.add(root);
    const works = { root, carriage, lights, dead: false };
    this.works.set(ship.id, works);
    return works;
  }

  /** `down`: the gun's hull has gone, and what is left of it can be laid in its place. */
  update(ships: readonly ShipState[], centre: THREE.Vector3, down: (ship: ShipState) => boolean): void {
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
        if (Math.hypot(ship.heading.x, ship.heading.z) > .02) carriage.rotation.y = Math.atan2(ship.heading.x, ship.heading.z);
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
    works.carriage.children.forEach((part, i) => { if (part !== wreck && i % 3 === 1) part.rotation.z += .16; });
    works.carriage.traverse(o => { if ((o as THREE.Mesh).isMesh) (o as THREE.Mesh).material = this.burnt; });
  }

  clear(): void { this.group.clear(); this.works.clear(); }

  dispose(): void {
    this.clear();
    for (const g of Object.values(this.geometry)) g.dispose();
    for (const m of [...Object.values(this.kit), this.burnt]) m.dispose();
  }
}
