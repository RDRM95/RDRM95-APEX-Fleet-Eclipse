import { attitudeOffset, hullAttitude, turnBank } from './attitude';
import * as THREE from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { ShipState } from '@/simulation/types';
import { KM } from './geometry';
import { DETAIL_MESH_NAMES, type LodLevel } from './lod';
import { getShipTemplate } from './ships';
import { finishHull } from './finish';
import { indexBatch } from './batchIndex';
import { fleetSurface } from './fleetScale';

interface Part { mesh: THREE.InstancedMesh; detail: boolean; }
interface Batch {
  capacity: number;
  parts: Part[];
  streams: Part[];
  distant?: THREE.InstancedMesh | null;
  trail?: THREE.InstancedMesh;
}
const IDENTITY = new THREE.Vector3(1, 1, 1);

/** GPU batches reuse the same original hull geometry/materials as close-up ships.
 * Simulation ships keep their IDs, transforms and weapons. Only their rendering
 * representation changes. Instances have no separate scene-graph hierarchy.
 */
export class InstancedFleet {
  readonly group = new THREE.Group();
  private readonly fleetMaterial = new THREE.MeshLambertMaterial({ vertexColors: true, side: THREE.DoubleSide });
  private batches = new Map<string, Batch>();
  private measuredShips?: readonly ShipState[];
  private measuredShipCount = -1;
  private readonly pos = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly quat = new THREE.Quaternion();
  private readonly matrix = new THREE.Matrix4();
  private readonly trailScale = new THREE.Vector3(1,1,1);
  private trailsEnabled = true;
  configure(quality: 'low'|'medium'|'high'|'ultra'): void { this.trailsEnabled = quality !== 'low'; }

  private createBatch(classId: string, capacity: number): Batch {
    const template = getShipTemplate(classId);
    finishHull(template.group);
    template.group.updateMatrixWorld(true);
    const parts: Part[] = [];

    // A model may contain dozens of separate meshes using the same faction
    // material. Merge those *once per class*, before instancing, so 5,000
    // ships incur draw calls per material rather than per decorative plate.
    // Hero ships continue to use their original unmodified scene hierarchy.
    type GeometryGroup = {
      geometries: THREE.BufferGeometry[];
      material: THREE.Material | THREE.Material[];
      detail: boolean;
      name: string;
    };
    const groups = new Map<string, GeometryGroup>();
    let standalone = 0;
    template.group.traverse(obj => {
      const source = obj as THREE.Mesh;
      if (!source.isMesh) return;
      // A template may carry hidden stand-in layers next to the parts they stand in for (the Reaper rig keeps
      // static limbs hidden behind its articulated ones). Only what the template shows belongs in a batch:
      // merging the hidden layers too drew every instanced Reaper with two sets of limbs.
      for (let o: THREE.Object3D | null = source; o && o !== template.group; o = o.parent) if (!o.visible) return;
      const geometry = source.geometry.clone();
      geometry.applyMatrix4(source.matrixWorld);
      const material = source.material;
      const detail = DETAIL_MESH_NAMES.has(source.name);
      const hasMorphs = Object.keys(geometry.morphAttributes).length !== 0;
      const signature = Object.entries(geometry.attributes)
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([name, attr]) => name + ':' + attr.itemSize + ':' + attr.normalized + ':' + attr.constructor.name)
        .join('|');
      // Multi-material and morphing meshes must remain independent. The
      // geometry signature guards mergeGeometries against incompatible data.
      const key = Array.isArray(material) || hasMorphs
        ? 'standalone:' + standalone++
        : material.uuid + ':' + detail + ':' + !!geometry.index + ':' + signature;
      let group = groups.get(key);
      if (!group) {
        group = { geometries: [], material, detail, name: source.name };
        groups.set(key, group);
      }
      group.geometries.push(geometry);
    });

    const addPart = (geometry: THREE.BufferGeometry, material: THREE.Material | THREE.Material[], detail: boolean, name: string): void => {
      // Custom vertex shaders may address the original vertices by gl_VertexID.
      if (!Array.isArray(material) && !(material instanceof THREE.ShaderMaterial)) indexBatch(geometry);
      const mesh = new THREE.InstancedMesh(geometry, material, capacity);
      mesh.name = 'instanced-' + classId + '-' + name;
      mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
      // Culling happens per ship before it enters a batch. Batch-wide Three.js
      // frustum culling would hide visible ships when other instances move.
      mesh.frustumCulled = false;
      mesh.count = 0;
      this.group.add(mesh);
      parts.push({ mesh, detail });
    };

    for (const group of groups.values()) {
      if (group.geometries.length === 1) {
        addPart(group.geometries[0], group.material, group.detail, group.name);
        continue;
      }
      const merged = mergeGeometries(group.geometries, false);
      if (merged) {
        group.geometries.forEach(g => g.dispose());
        addPart(merged, group.material, group.detail, group.name);
      } else {
        // Defensive fallback for unusual third-party models.
        for (const geometry of group.geometries) addPart(geometry, group.material, group.detail, group.name);
      }
    }
    // Hull layers always share transforms. Detail layers have their own
    // shorter prefix when some ships are reduced. Upload each prefix once.
    const streams: Part[] = [];
    for (const part of parts) {
      const stream = streams.find(candidate => candidate.detail === part.detail);
      if (stream) part.mesh.instanceMatrix = stream.mesh.instanceMatrix;
      else streams.push(part);
    }
    return { capacity, parts, streams };
  }

  /** A fighter launch can exceed the initial capacity mid-battle. Retain
   * the static GPU geometry and any distant surface, growing only matrices.
   * begin() repopulates every active transform before the next draw. */
  private grow(batch: Batch, capacity: number): void {
    const replacements = new Map<THREE.InstancedBufferAttribute, THREE.InstancedBufferAttribute>();
    const resize = (mesh: THREE.InstancedMesh) => {
      const old = mesh.instanceMatrix;
      let replacement = replacements.get(old);
      if (!replacement) {
        replacement = new THREE.InstancedBufferAttribute(new Float32Array(capacity * 16), 16);
        replacement.setUsage(old.usage);
        replacements.set(old, replacement);
      }
      // Release the old attribute and VAO while they are still registered.
      // InstancedMesh.dispose() does not dispose the geometry or material.
      mesh.dispose();
      mesh.instanceMatrix = replacement;
    };
    for (const part of batch.parts) resize(part.mesh);
    if (batch.distant) resize(batch.distant);
    if (batch.trail) resize(batch.trail);
    batch.capacity = capacity;
  }

  /** Battle time of the frame being filled, for hull rolls (see attitude.ts). */
  private seconds = 0;

  begin(ships: readonly ShipState[], seconds = 0): void {
    this.seconds = seconds;
    // Hulls only leave the battle; newly launched fighters and reinforcements
    // append to the stable ship array. Batch capacity therefore only needs
    // recounting when a new battle replaces the array or new ships are added.
    // Avoid a full-fleet counting/Map-allocation pass every render frame.
    if (this.measuredShips !== ships || this.measuredShipCount !== ships.length) {
      const needed = new Map<string, number>();
      for (const ship of ships) if (ship.alive && !ship.escaped) {
        needed.set(ship.classId, (needed.get(ship.classId) ?? 0) + 1);
      }
      for (const [classId, count] of needed) {
        const batch = this.batches.get(classId);
        if (!batch || batch.capacity < count) {
          const capacity = Math.max(64, 2 ** Math.ceil(Math.log2(count)));
          if (batch) this.grow(batch, capacity);
          else this.batches.set(classId, this.createBatch(classId, capacity));
        }
      }
      this.measuredShips = ships;
      this.measuredShipCount = ships.length;
    }
    for (const batch of this.batches.values()) {
      for (const part of batch.streams) part.mesh.count = 0;
      if (batch.distant) batch.distant.count = 0;
      if (batch.trail) batch.trail.count = 0;
    }
  }

  add(ship: ShipState, alpha: number, lod: LodLevel, distant = false): void {
    let batch = this.batches.get(ship.classId);
    if (!batch) throw new Error('Missing instance batch for ' + ship.classId);

    this.pos.set(
      (ship.prevPos.x + (ship.pos.x - ship.prevPos.x) * alpha) * KM,
      (ship.prevPos.y + (ship.pos.y - ship.prevPos.y) * alpha) * KM,
      (ship.prevPos.z + (ship.pos.z - ship.prevPos.z) * alpha) * KM
    );
    this.dir.set(
      ship.prevHeading.x + (ship.heading.x - ship.prevHeading.x) * alpha,
      ship.prevHeading.y + (ship.heading.y - ship.prevHeading.y) * alpha,
      ship.prevHeading.z + (ship.heading.z - ship.prevHeading.z) * alpha
    ).normalize();
    hullAttitude(this.dir, this.quat);
    // Keep the bank continuous when moving between an inspected and a batched hull.
    const bank = turnBank(ship, this.dir.x, this.dir.z, this.seconds, alpha);
    const offset = attitudeOffset(ship, this.seconds, bank);
    if(offset)this.quat.multiply(offset);
    this.matrix.compose(this.pos, this.quat, IDENTITY);
    if (distant) {
      if (batch.distant === undefined) {
        const geometry = fleetSurface(batch.parts.map(p => p.mesh), getShipTemplate(ship.classId).lengthUnits);
        if (geometry) {
          const mesh = new THREE.InstancedMesh(geometry, this.fleetMaterial, batch.capacity);
          mesh.instanceMatrix.setUsage(THREE.DynamicDrawUsage);
          mesh.name = 'fleet-range-' + ship.classId;
          mesh.frustumCulled = false;
          mesh.count = 0;
          this.group.add(mesh);
          batch.distant = mesh;
        } else batch.distant = null;
      }
      if (batch.distant) {
        const index = batch.distant.count++;
        if (index >= batch.capacity) throw new Error('Distant batch capacity exceeded for ' + ship.classId);
        batch.distant.setMatrixAt(index, this.matrix);
        return;
      }
    }
    for (const part of batch.streams) {
      if (lod === 'reduced' && part.detail) continue;
      const n = part.mesh.count++;
      if (n >= batch.capacity) throw new Error('Instancing capacity exceeded for ' + ship.classId);
      part.mesh.setMatrixAt(n, this.matrix);
    }
    const thrust=ship.engineThrust??.5;
    if (this.trailsEnabled && batch.trail && lod !== 'point' && !ship.inertialCoast && thrust>.09) {
      const i=batch.trail.count++;
      // Reuse the current hull transform but lengthen exhaust only under thrust.
      this.trailScale.z=.2+.8*thrust;
      this.matrix.compose(this.pos,this.quat,this.trailScale);
      batch.trail.setMatrixAt(i,this.matrix);
    }
  }

  private upload(mesh: THREE.InstancedMesh): void {
    if (!mesh.count) return;
    const matrices = mesh.instanceMatrix;
    matrices.clearUpdateRanges();
    matrices.addUpdateRange(0, mesh.count * matrices.itemSize);
    matrices.needsUpdate = true;
  }

  private disposeSurface(mesh: THREE.InstancedMesh): void {
    this.group.remove(mesh);
    mesh.geometry.dispose();
    mesh.dispose();
  }

  end(): void {
    for (const batch of this.batches.values()) {
      for (const stream of batch.streams) this.upload(stream.mesh);
      for (const part of batch.parts) {
        const stream = batch.streams[0].detail === part.detail ? batch.streams[0] : batch.streams[1];
        part.mesh.count = stream.mesh.count;
        part.mesh.visible = part.mesh.count > 0;
      }
      if (batch.distant) {
        batch.distant.visible = batch.distant.count > 0;
        this.upload(batch.distant);
      }
      if(batch.trail){
        batch.trail.visible=this.trailsEnabled&&batch.trail.count>0;
        if(batch.trail.count>0)batch.trail.instanceMatrix.needsUpdate=true;
      }
    }
  }

  dispose(): void {
    this.fleetMaterial.dispose();
    for (const batch of this.batches.values()) {
      if (batch.distant) this.disposeSurface(batch.distant);
      for (const part of batch.parts) {
        this.group.remove(part.mesh);
        part.mesh.geometry.dispose();
        part.mesh.dispose();
      }
      if(batch.trail){
        this.group.remove(batch.trail);
        batch.trail.geometry.dispose();
        (batch.trail.material as THREE.Material).dispose();
        batch.trail.dispose();
      }
    }
    this.batches.clear();
    this.measuredShips = undefined;
    this.measuredShipCount = -1;
  }
}
