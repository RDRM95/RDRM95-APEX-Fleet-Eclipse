// Geometric comparison of every authored hull and its close-range overlay.
// The three orthographic masks use the same pixel grid before and after the refit.
import assert from 'node:assert/strict';
import { mkdir, writeFile } from 'node:fs/promises';
import { Box3, Mesh, Vector3, type Object3D } from 'three';
import { SHIP_CLASS_LIST } from '../src/data/ships';
import { FACTIONS } from '../src/data/factions';
import { createRefit } from '../src/rendering/refit';
import { getShipTemplate, instantiateShip, MODELLED_CLASS_IDS } from '../src/rendering/ships';

const side = 384;
const point = new Vector3();
function projections(root: Object3D, box: Box3) {
  const extents = box.getSize(new Vector3());
  // Constant scale across views, leaving two pixels of margin at each edge.
  const scale = (side - 4) / Math.max(extents.x, extents.y, extents.z);
  const masks = [0,1,2].map(() => new Uint8Array(side * side));
  // Scan the triangle at the centres of each row. Fill intervals, including
  // both windings, independently of material, lighting, bloom and camera lens.
  function fill(mask: Uint8Array, x0: number, y0: number, x1: number, y1: number, x2: number, y2: number) {
    if (y0 > y1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    if (y1 > y2) { [x1, x2] = [x2, x1]; [y1, y2] = [y2, y1]; }
    if (y0 > y1) { [x0, x1] = [x1, x0]; [y0, y1] = [y1, y0]; }
    for (let row = Math.ceil(y0 - .5); row < y2 - .5; row++) {
      const y = row + .5;
      const a = x0 + (x2 - x0) * (y - y0) / (y2 - y0);
      const b = y < y1 ? x0 + (x1 - x0) * (y - y0) / (y1 - y0) : x1 + (x2 - x1) * (y - y1) / (y2 - y1);
      const start = row * side + Math.ceil(Math.min(a,b) - .5);
      const end = row * side + Math.ceil(Math.max(a,b) - .5);
      if (end > start) mask.fill(1, start, end);
    }
  }
  let count = 0;
  root.traverseVisible(o => {
    if (!(o instanceof Mesh)) return;
    const geo = o.geometry;
    const pos = geo.getAttribute('position');
    const index = geo.getIndex();
    const n = index ? index.count : pos.count;
    const pts = new Float64Array(3 * pos.count);
    for (let i = 0; i < pos.count; i++) {
      point.fromBufferAttribute(pos, i).applyMatrix4(o.matrixWorld);
      if (!Number.isFinite(point.lengthSq())) throw Error('Non-finite vertex');
      point.sub(box.min).multiplyScalar(scale).addScalar(2).toArray(pts, i * 3);
    }
    for (let j = 0; j < n; j += 3) {
      const a = 3 * (index ? index.getX(j) : j);
      const b = 3 * (index ? index.getX(j + 1) : j + 1);
      const c = 3 * (index ? index.getX(j + 2) : j + 2);
      fill(masks[0],pts[a+2],pts[a],pts[b+2],pts[b],pts[c+2],pts[c]);
      fill(masks[1],pts[a+2],pts[a+1],pts[b+2],pts[b+1],pts[c+2],pts[c+1]);
      fill(masks[2],pts[a],pts[a+1],pts[b],pts[b+1],pts[c],pts[c+1]);
      count++;
    }
  });
  return { masks, count };
}
assert.deepEqual(SHIP_CLASS_LIST.map(c => c.id).sort(), [...MODELLED_CLASS_IDS].sort());
const rows: string[] = [];
let total = 0, worst = 0, worstId = '';
for (const cls of SHIP_CLASS_LIST) {
  const ship = instantiateShip(cls.id);
  ship.group.updateMatrixWorld(true);
  const bounds = new Box3().setFromObject(ship.group, true);
  const source = projections(ship.group, bounds);
  const anchors = ship.engineNodes.map(v => v.toArray());
  const overlay = createRefit(cls.id);
  ship.group.add(overlay);
  ship.group.updateMatrixWorld(true);
  const full = new Box3().setFromObject(ship.group, true);
  assert.ok(bounds.clone().expandByScalar(1e-5).containsBox(full), cls.id + ' exceeds the author’s bounds');
  assert.deepEqual(getShipTemplate(cls.id).engineNodes.map(v => v.toArray()), anchors);
  const extra = projections(overlay, bounds);
  assert.ok(extra.count > 0 && overlay.children.length <= 2, cls.id);
  total += extra.count;
  const area = source.masks.map((mask, view) => {
    let base = 0, added = 0;
    for (let i=0; i<mask.length; i++) {
      base += mask[i];
      if (extra.masks[view][i] && !mask[i]) added++;
    }
    assert.ok(base > 0, cls.id + ' has a blank projection');
    return 100 * added / base;
  });
  const largest = Math.max(...area);
  if (largest > worst) { worst = largest; worstId = cls.id; }
  if (largest > 3) console.log(cls.id, area.map(v=>v.toFixed(2)));
  rows.push('| ' + [FACTIONS[cls.faction].shortName, cls.name, cls.lengthM.value, extra.count, ...area.map(p=>p.toFixed(2)+'%')].join(' | ') + ' |');
}
const lines = [
  '# Fleet silhouette audit', '',
  'The catalogue contains ' + rows.length + ' classes. Close views share ' + total.toLocaleString('en-US') + ' additional triangles across the class library. All checked refits stay inside the original three-dimensional hull bounds and preserve the drive coordinates.', '',
  'Each column on the right measures the area that the new fittings add outside the old silhouette, divided by the original projected area. The rasterizer tests solid triangle coverage in three orthographic views at 384 pixels. It uses a fixed scale per ship. Small details can fall between pixels. The largest single change was ' + worst.toFixed(2) + '% on `' + worstId + '`.', '',
  'This checks fidelity to the authored models. It cannot judge resemblance to concept art, evaluate materials, detect every partially buried detail or count the triangles visible during a battle. The length column uses catalogue values. Reproduce with `node --import tsx/esm scripts/fleet-audit.ts`.', '',
  '| Faction | Class | Metres | Added triangles | Top | Side | Bow |', '|---|---|---:|---:|---:|---:|---:|',
  ...rows, '',
];
await mkdir('docs/orbital', {recursive:true});
await writeFile('docs/orbital/fleet-audit.md', lines.join('\n'));
console.log('Classes', rows.length, 'Triangles', total, 'Largest change', worstId, worst);
