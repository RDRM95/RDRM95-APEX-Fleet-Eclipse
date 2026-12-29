/** Bake the Joint Relief capital's world-space walk. No simulation runs in the viewer. */
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mergeGeometries, mergeVertices } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { M } from '../src/rendering/geometry';
import { instantiateShip } from '../src/rendering/ships';
import { applyReaperPose, captureReaperRig, selectReaperRigDetail } from '../src/rendering/reaperMotion';
import { poseWalker } from '../src/rendering/surfaceWalker';
import type { vancouverReplay } from './engineReplay';

const [input, output, extra] = process.argv.slice(2);
if (!input || !output || extra !== undefined || !output.endsWith('.glb') || resolve(input) === resolve(output)) {
  throw new Error('Usage: tsx scripts/export-replay-rig.ts replay.json walker.glb');
}
const replay: ReturnType<typeof vancouverReplay> = JSON.parse(readFileSync(input, 'utf8'));
if (replay.format !== 'apex.vancouver.replay' || replay.version !== 1 || !(replay.fps > 0) ||
    replay.columns.join() !== 'x,y,z,hx,hy,hz,alive,hull,grounded' || replay.frames.length < 2) {
  throw new Error('Expected a Vancouver replay v1');
}
const index = replay.units.findIndex(u => u.classId === 'reaper_capital' && u.fleetId === 'van-ground');
if (index < 0) throw new Error('Missing ground capital');
const unit = replay.units[index];
const samples = replay.frames.map(frame => frame[index]);
if (!samples.every(s => s?.length === 9 && s.every(Number.isFinite) && s[6] && s[8])) {
  throw new Error('This clip requires a living grounded capital throughout');
}

const built = instantiateShip(unit.classId);
const root = built.group;
const rig = captureReaperRig(root, unit.id);
selectReaperRigDetail(rig, true);
const rotations = [root, ...rig.shoulders, ...rig.elbows, ...rig.mandibles, ...rig.shutters]
  .map((node, i) => ({ node, name: i ? node.userData.reaperRig + '_' + node.userData.index : 'Walker', values: [] as number[] }));
const times: number[] = [], positions: number[] = [];
const dt = 1 / replay.fps;
for (let i = 0; i < samples.length; i++) {
  const [x,y,z,hx,hy,hz] = samples[i], t = i * dt;
  const pos = { x:x/1000, y:y/1000, z:z/1000 }, heading = { x:hx, y:hy, z:hz };
  // Replay positions are in metres. Reconstruct velocity in kilometres/s
  // for the browser's world-locked contact solver, including both endpoints.
  const a = Math.max(i-1,0), b = Math.min(i+1,samples.length-1);
  const speed = (axis:number) => (samples[b][axis] - samples[a][axis]) / ((b-a)*dt*1000);
  const vel = { x:speed(0), y:speed(1), z:speed(2) };
  root.position.set(x,y,z).multiplyScalar(M);
  // This track contains no firing events. The idle servos and outriggers
  // move first, then the walking solver takes ownership of the load-bearing legs.
  applyReaperPose(rig, { small:false, engaged:true, fire:false, charging:false, drive:.7 }, t, i ? dt : 0);
  poseWalker({
    id:unit.id, role:'reaper_capital', lengthKm:unit.lengthM / 1000, pos, prevPos:pos,
    heading, prevHeading:heading, vel,
  }, built, t, 1);
  times.push(t);
  positions.push(root.position.x/M, root.position.y/M, root.position.z/M);
  for (const {node, values} of rotations) node.quaternion.toArray(values, values.length);
}

// Keep each pivot and its local origin. Merge only rigid siblings under
// the same pivot and with the same material. Mesh positions become metres.
function bakeJoint(group: THREE.Object3D) {
  group.position.multiplyScalar(1/M);
  const batches = new Map<THREE.Material, THREE.BufferGeometry[]>();
  for (const node of [...group.children]) {
    if (!node.visible) { group.remove(node); continue; }
    if (!(node instanceof THREE.Mesh)) { bakeJoint(node); continue; }
    if (node.children.length || !(node.material instanceof THREE.MeshStandardMaterial)) {
      throw new Error('Unsupported rigid part: ' + node.name);
    }
    node.updateMatrix();
    const g: THREE.BufferGeometry = node.geometry.index ? node.geometry.toNonIndexed() : node.geometry.clone();
    g.applyMatrix4(node.matrix).scale(1/M,1/M,1/M);
    g.deleteAttribute('uv');
    const parts = batches.get(node.material) ?? [];
    parts.push(g);
    batches.set(node.material, parts);
    group.remove(node);
  }
  for (const [material, parts] of batches) {
    const chunk = new THREE.Mesh(mergeVertices(mergeGeometries(parts), .00001), material);
    chunk.name = group.name + '_plate_' + group.children.length;
    group.add(chunk);
  }
  group.userData = {};
}

const tracks: THREE.KeyframeTrack[] = [new THREE.VectorKeyframeTrack('Walker.position', times, positions)];
if (new Set(rotations.map(r => r.name)).size !== rotations.length) throw new Error('Duplicate walker joint');
for (const {node, name, values} of rotations) {
  node.name = name;
  node.quaternion.fromArray(values);
  tracks.push(new THREE.QuaternionKeyframeTrack(name + '.quaternion', times, values));
}
bakeJoint(root);
root.position.fromArray(positions);
const scene = new THREE.Scene();
scene.name = 'Capital';
scene.add(root);
const clip = new THREE.AnimationClip('Walk', times[times.length-1], tracks);

// Node provides Blob.arrayBuffer but the exporter uses the browser FileReader API.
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
const glb = await new GLTFExporter().parseAsync(scene, { binary:true, animations:[clip] });
if (!(glb instanceof ArrayBuffer)) throw new Error('Expected a binary glTF');
writeFileSync(output, new Uint8Array(glb));
console.log(output, unit.id, times.length, 'samples,', tracks.length, 'tracks,', glb.byteLength, 'bytes');
