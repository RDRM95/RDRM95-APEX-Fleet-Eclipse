/** Bake the browser's static presentation meshes once per class for the native replay viewer. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M, KM } from '../src/rendering/geometry';
import { hasModel, instantiateShip } from '../src/rendering/ships';
import { poseWalker } from '../src/rendering/surfaceWalker';
import type { vancouverReplay } from './engineReplay';

const [input, output, extra] = process.argv.slice(2);
if (!input || !output || extra !== undefined || !output.endsWith('.glb') || resolve(input) === resolve(output)) {
  throw new Error('Usage: tsx scripts/export-replay-models.ts replay.json ships.glb');
}
const replay: ReturnType<typeof vancouverReplay> = JSON.parse(readFileSync(input, 'utf8'));
if (replay.format !== 'apex.vancouver.replay' || replay.version !== 1 || !Array.isArray(replay.units)) {
  throw new Error('Expected a Vancouver replay v1');
}

// Three's binary exporter reads its generated blobs through the browser FileReader API.
// This CLI handles procedural, texture-free meshes only.
if (typeof FileReader === 'undefined') {
  Object.assign(globalThis, { FileReader: class {
    result?: ArrayBuffer;
    onloadend?: () => void;
    async readAsArrayBuffer(blob: Blob) {
      this.result = await blob.arrayBuffer();
      this.onloadend?.();
    }
  } });
}

function bake(classId: string, grounded = false) {
  const built = instantiateShip(classId), root = built.group;
  const name = classId + (grounded ? '_ground' : '');
  if (grounded) {
    // Plant the feet on dry land. The replay supplies the translation and yaw.
    const lengthKm = built.lengthUnits / KM;
    const pos = { x: 2, y: lengthKm * .44, z: 0 }, heading = { x: 0, y: 0, z: 1 };
    root.position.set(pos.x, pos.y, pos.z).multiplyScalar(KM);
    poseWalker({
      id: name, role: classId === 'reaper_capital' ? 'reaper_capital' : 'reaper_destroyer',
      lengthKm, pos, prevPos: pos, heading, prevHeading: heading, vel: {x:0,y:0,z:0},
    }, built, 0, 1);
    root.position.set(0, 0, 0);
  }
  root.updateMatrixWorld(true);
  // Bake all the visible joints in one coordinate frame. A template can also
  // carry hidden static limbs. Exporting those would give a walker two rigs.
  const byMaterial = new Map<THREE.Material, THREE.BufferGeometry[]>();
  root.traverseVisible(node => {
    if (!(node instanceof THREE.Mesh)) return;
    const mat = node.material;
    if (!(mat instanceof THREE.MeshStandardMaterial) || mat.map || node instanceof THREE.InstancedMesh) {
      throw new Error('Unsupported replay mesh: ' + name + '/' + node.name);
    }
    if (!mat.visible) return;
    const g: THREE.BufferGeometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
    g.applyMatrix4(node.matrixWorld).scale(1 / M, 1 / M, 1 / M);
    // Retain the per-vertex variations on the carapace. Other plates take
    // their colour solely from the material and need a neutral multiplier.
    for (const key of Object.keys(g.attributes)) {
      if (key !== 'position' && key !== 'normal' && key !== 'color') g.deleteAttribute(key);
    }
    if (!mat.vertexColors || !g.hasAttribute('color')) {
      g.setAttribute('color', new THREE.BufferAttribute(new Float32Array(g.attributes.position.count * 3).fill(1), 3));
    }
    const batch = byMaterial.get(mat) ?? [];
    batch.push(g);
    byMaterial.set(mat, batch);
  });
  // Keep original PBR and emission values, with one surface per distinct
  // material. The native player can share this mesh across all its tracks.
  const parts = [...byMaterial.values()].map(batch => mergeGeometries(batch));
  if (!parts.length) throw new Error('No visible model for ' + name);
  const geometry = mergeVertices(mergeGeometries(parts, true), .00001);
  const mesh = new THREE.Mesh(geometry, [...byMaterial.keys()]);
  mesh.name = name;
  return mesh;
}

const scene = new THREE.Scene();
scene.name = 'APEX';
const classes = new Set(replay.units.filter(u => u.groundKind === null).map(u => u.classId));
if (!classes.size) throw new Error('No flight tracks to export');
for (const id of classes) {
  if (!hasModel(id)) throw new Error('Unknown replay model: ' + id);
  scene.add(bake(id));
  if (id === 'reaper_capital' || id === 'reaper_destroyer') scene.add(bake(id, true));
}
const glb = await new GLTFExporter().parseAsync(scene, {binary: true});
if (!(glb instanceof ArrayBuffer)) throw new Error('Expected a binary glTF');
writeFileSync(output, new Uint8Array(glb));
console.log(output, scene.children.length, 'models,', glb.byteLength, 'bytes');
