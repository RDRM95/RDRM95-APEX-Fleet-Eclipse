// node --import tsx/esm scripts/atlas-storage.mjs [--all]
// Exact typed-array byte counts, excluding instance transforms, textures,
// CPU templates, refits, transient construction storage and driver overhead.
import { compactedCorners } from '../src/rendering/batchIndex.ts';
import { InstancedFleet } from '../src/rendering/instancedFleet.ts';
import { MODELLED_CLASS_IDS } from '../src/rendering/ships/index.ts';

const classes = process.argv.includes('--all') ? MODELLED_CLASS_IDS : [
  'reaper_capital', 'harbinger', 'reaper_destroyer', 'geth_dreadnought',
  'geth_cruiser', 'alliance_dreadnought', 'reaper_oculus',
];
const fleet = new InstancedFleet();
fleet.begin(classes.map(classId => ({ classId, alive: true, escaped: false })));
let source = 0, packed = 0, originalVertices = 0, vertices = 0, batches = 0;
for (const mesh of fleet.group.children) {
  if (!mesh.isInstancedMesh || !mesh.name.startsWith('instanced-')) continue;
  const g = mesh.geometry;
  const corners = compactedCorners(g);
  const indexBytes = g.index?.array.byteLength ?? 0;
  const count = g.getAttribute('position').count;
  const bytes = Object.values(g.attributes).reduce((n, a) => n + a.array.byteLength, 0);
  // Only the buffers indexed by this optimisation previously had one
  // vertex per corner. Count all other buffers exactly as stored today.
  source += corners ? corners.length * (bytes / count) : bytes + indexBytes;
  packed += bytes + indexBytes;
  originalVertices += corners?.length ?? count;
  vertices += count;
  batches++;
}
fleet.dispose();
if (!batches || packed <= 0 || packed > source) throw Error('Unexpected batch storage');
console.log(JSON.stringify({ classes: classes.length, batches, originalVertices, vertices,
  originalBytes: source, bytes: packed, savedPercent: +(100 * (1 - packed / source)).toFixed(2) }, null, 2));
