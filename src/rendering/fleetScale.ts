import * as THREE from 'three';
import { compactedCorners } from './batchIndex';
import type { GraphicsQuality } from '@/core/hardwareProfile';

/** Selection is an order state. Promoting 3,000 selected ships to individual
 * scene graphs would defeat both instancing and frustum culling. */
export function inspectSelection(count: number): boolean {
  return count > 0 && count <= 12;
}

/** Length on the actual drawing buffer, in pixels. Tiny hulls get the
 * cheaper surface earlier in large crowds. This is independent of frame
 * time, so a paused camera does not oscillate between representations. */
export function fleetThreshold(count: number, quality: GraphicsQuality, enabled: boolean): number {
  if (!enabled || count < 256) return 0;
  const max = quality === 'ultra' ? 19 : quality === 'high' ? 23 : quality === 'medium' ? 27 : 32;
  return max * Math.min(1, 0.5 + count / 3072);
}

/**
 * Collapse subpixel features once per class. Input parts already have
 * the source template's local transforms (including Reaper joints) baked
 * in. Preserve distinct connected panels by keeping their original faces.
 * Shared cells weld the source's material seams and coincident vertices.
 */
export function fleetSurface(
  parts: readonly THREE.InstancedMesh[],
  length: number,
): THREE.BufferGeometry | undefined {
  const cells = new Map<string, number>();
  const faces = new Set<string>();
  const positions: number[] = [],
    colours: number[] = [],
    indices: number[] = [];
  const counts: number[] = [];
  const resolution = 24 / length;
  let stern = Infinity, bow = -Infinity;
  for (const part of parts) {
    const g = part.geometry;
    const p = g.getAttribute('position'),
      vertex = g.getAttribute('color');
    const material = (
      Array.isArray(part.material) ? part.material[0] : part.material
    ) as THREE.MeshStandardMaterial;
    const pigment = material.color;
    if (!p || !pigment) continue;
    const ids = new Uint32Array(p.count);
    // Preserve the exact original summation order and weight of repeated
    // corners after storage compaction. Authored index buffers stay untouched.
    const corners = compactedCorners(g);
    for (let j = 0; j < (corners?.length ?? p.count); j++) {
      const i = corners?.[j] ?? j;
      const x = p.getX(i),
        y = p.getY(i),
        z = p.getZ(i);
      const key = Math.round(x * resolution) + '/' + Math.round(y * resolution) + '/' + Math.round(z * resolution);
      let id = cells.get(key);
      if (id === undefined) {
        id = cells.size;
        cells.set(key, id);
        positions.push(0, 0, 0);
        colours.push(0, 0, 0);
        counts.push(0);
      }
      ids[i] = id;
      const k = id * 3;
      counts[id]++;
      positions[k] += x;
      positions[k + 1] += y;
      positions[k + 2] += z;
      const tint = material.vertexColors && vertex;
      const light = material.emissive;
      const glow = Math.min(1, material.emissiveIntensity ?? 0);
      colours[k] += pigment.r * (tint ? tint.getX(i) : 1) + (light?.r ?? 0) * glow;
      colours[k + 1] += pigment.g * (tint ? tint.getY(i) : 1) + (light?.g ?? 0) * glow;
      colours[k + 2] += pigment.b * (tint ? tint.getZ(i) : 1) + (light?.b ?? 0) * glow;
    }
    const source = g.index?.array;
    for (let i = 0; i < (source?.length ?? p.count); i += 3) {
      const ia = source?.[i] ?? i, ib = source?.[i + 1] ?? i + 1, ic = source?.[i + 2] ?? i + 2;
      const za = p.getZ(ia), zb = p.getZ(ib), zc = p.getZ(ic);
      stern = Math.min(stern, za, zb, zc);
      bow = Math.max(bow, za, zb, zc);
      const a = ids[ia], b = ids[ib], c = ids[ic];
      if (a === b || b === c || c === a) continue;
      const lo = Math.min(a, b, c),
        hi = Math.max(a, b, c);
      const key = lo + '/' + (a + b + c - lo - hi) + '/' + hi;
      if (faces.has(key)) continue;
      faces.add(key);
      indices.push(a, b, c);
    }
  }
  if (!indices.length) return;
  for (let i = 0; i < positions.length; i++) {
    const count = counts[Math.floor(i / 3)];
    positions[i] /= count;
    colours[i] /= count;
  }
  // Welding can collapse an entire prow to unused vertices. Measure both
  // ends from *drawn triangles*, then taper the lost length into the last
  // two cells at each end. No changes to beam, midships or face count.
  let aft = Infinity, fore = -Infinity;
  for (const id of indices) {
    const z = positions[3 * id + 2];
    aft = Math.min(aft, z);
    fore = Math.max(fore, z);
  }
  const band = Math.min(2 / resolution, (fore - aft) * .5);
  if (band > 0) {
    for (let i = 2; i < positions.length; i += 3) {
      const z = positions[i];
      if (z < aft || z > fore) continue; // orphaned by collapsed triangles
      if (z < aft + band) positions[i] += (stern - aft) * (1 - THREE.MathUtils.smoothstep(z, aft, aft + band));
      else if (z > fore - band) positions[i] += (bow - fore) * THREE.MathUtils.smoothstep(z, fore - band, fore);
    }
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colours, 3));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  return geometry;
}
