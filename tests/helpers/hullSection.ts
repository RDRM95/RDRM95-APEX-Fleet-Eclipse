import { Box3, Mesh, Vector3 } from 'three';
import type { BuiltShip } from '@/rendering/ships/types';

/** Cut the real armour triangles at a longitudinal station. Both station and
 * output distances are fractions of catalogue length. Taking vertices *near*
 * the station would miss the middle of a long slab, or pick up a neighbouring
 * wing root. Skip trim, lamps and drive effects even when measuring full beam. */
export function hullSection(ship: BuiltShip, station: number, layer?: 'hull' | 'hullDark') {
  const box = new Box3();
  const p = new Vector3(), q = new Vector3();
  const z = station * ship.lengthUnits;
  ship.group.updateMatrixWorld(true);
  ship.group.traverse(m => {
    if (!(m instanceof Mesh)) return;
    if (layer ? m.name !== layer : m.name !== 'hull' && m.name !== 'hullDark') return;
    const pos = m.geometry.getAttribute('position'), index = m.geometry.index;
    const load = (v: Vector3, i: number) =>
      v.fromBufferAttribute(pos, index ? index.getX(i) : i).applyMatrix4(m.matrixWorld);
    for (let t = 0; t < (index?.count ?? pos.count); t += 3) {
      for (let i = 0; i < 3; i++) {
        load(p, t + i);
        load(q, t + (i + 1) % 3);
        if (p.z === z) box.expandByPoint(p);
        if ((p.z - z) * (q.z - z) < 0) box.expandByPoint(p.lerp(q, (z - p.z) / (q.z - p.z)));
      }
    }
  });
  if (box.isEmpty()) throw new Error('Missing hull at station ' + station);
  const port = -box.min.x / ship.lengthUnits, starboard = box.max.x / ship.lengthUnits;
  return { port, starboard, beam: port + starboard, height: (box.max.y - box.min.y) / ship.lengthUnits };
}
