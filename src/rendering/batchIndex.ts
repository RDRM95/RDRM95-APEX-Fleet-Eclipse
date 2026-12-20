import * as THREE from 'three';

// A naturally indexed model contributes once per source vertex to fleetSurface.
// A newly indexed batch must still contribute once per original corner.
const compacted = new WeakSet<THREE.BufferGeometry>();
export function compactedCorners(geometry: THREE.BufferGeometry) {
  return compacted.has(geometry) ? geometry.index?.array : undefined;
}

interface Column {
  name: string;
  source: THREE.BufferAttribute;
  words: Uint32Array;
  width: number;
}

function equal(columns: Column[], first: number, corner: number) {
  for (let i = 0; i < columns.length; i++) {
    const { words, width } = columns[i];
    for (let k = 0; k < width; k++) if (words[first * width + k] !== words[corner * width + k]) return false;
  }
  return true;
}

/**
 * Index a private, fully transformed triangle batch before its first upload.
 * Compare raw words from every channel, preserving UV seams, hard normals,
 * signed zero and even distinct NaN payloads. No tolerance or face reordering.
 */
export function indexBatch(geometry: THREE.BufferGeometry): boolean {
  const count = geometry.attributes.position?.count;
  // Tiny batches seldom repay a separate index allocation.
  if (!count || count < 192 || count % 3 || geometry.index || geometry.groups.length ||
      'isInstancedBufferGeometry' in geometry || Object.keys(geometry.morphAttributes).length) return false;

  const columns: Column[] = [];
  let stride = 0;
  for (const [name, source] of Object.entries(geometry.attributes)) {
    if (!(source instanceof THREE.BufferAttribute) || 'isInstancedBufferAttribute' in source ||
        source.count !== count || source.usage !== THREE.StaticDrawUsage || !(source.array instanceof Float32Array)) return false;
    const { array, itemSize } = source;
    const words = new Uint32Array(array.buffer, array.byteOffset, array.length);
    columns.push({ name, source, words, width: itemSize });
    stride += itemSize;
  }

  // At most half full. The hash only selects a candidate, never establishes
  // equality. Store index+1 in each slot to leave zero as an empty sentinel.
  const capacity = 2 ** Math.ceil(Math.log2(count * 2));
  const table = new Uint32Array(capacity);
  const first = new Uint32Array(count);
  const indices = new Uint32Array(count);
  let unique = 0;
  for (let corner = 0; corner < count; corner++) {
    let hash = 0x811c9dc5;
    for (let j = 0; j < columns.length; j++) {
      const { words, width } = columns[j];
      for (let k = 0; k < width; k++) hash = Math.imul(hash ^ words[corner * width + k], 0x01000193);
    }
    let slot = (hash ^ (hash >>> 16)) & (capacity - 1);
    let probes = 0;
    while (table[slot] && !equal(columns, first[table[slot] - 1], corner)) {
      // Pathological collisions should leave a correct unindexed mesh,
      // rather than stalling a frame during a class's initial deployment.
      if (++probes > 128) return false;
      slot = (slot + 1) & (capacity - 1);
    }
    if (!table[slot]) {
      first[unique] = corner;
      table[slot] = ++unique;
    }
    indices[corner] = table[slot] - 1;
  }

  const narrow = unique <= 65535;
  if (unique * stride * 4 + count * (narrow ? 2 : 4) >= count * stride * 4) return false;
  for (const { name, source, words, width } of columns) {
    const packed = new Uint32Array(unique * width);
    for (let v = 0; v < unique; v++) {
      for (let k = 0; k < width; k++) packed[v * width + k] = words[first[v] * width + k];
    }
    const attribute = new THREE.BufferAttribute(new Float32Array(packed.buffer), width, source.normalized);
    attribute.name = source.name;
    attribute.gpuType = source.gpuType;
    geometry.setAttribute(name, attribute);
  }
  geometry.setIndex(new THREE.BufferAttribute(narrow ? new Uint16Array(indices) : indices, 1));
  compacted.add(geometry);
  return true;
}
