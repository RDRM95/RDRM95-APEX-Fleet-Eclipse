import { migrantRefit } from './migrant';
import { Box3, Mesh, type Group, Vector3 } from 'three';
import { getShipTemplate } from '../ships';
import { SHIP_CLASSES } from '@/data/ships';
import { RefitKit } from './kit';
import { normandyLineageRefit } from './normandyLineage';
import { allianceRefit } from './alliance';
import { alienRefit } from './alien';
import { reaperRefit } from './reaper';
import { driveRefit } from './drives';
import { serviceRuns } from './skin';
import { navalFinish } from './naval';
import { finishHull } from '../finish';

const library = new Map<string, Group>();
/**
 * Close-range fittings live in a separate scene branch. Their master buffers
 * are shared between vessels. Picking bounds, instancing, collision and the
 * original model registry continue to use the unadorned source models.
 */
export function createRefit(id: string): Group {
  let entry = library.get(id);
  if (!entry) {
    const ship = getShipTemplate(id),
      cls = SHIP_CLASSES[id];
    const k = new RefitKit();
    if (!normandyLineageRefit(id, ship, k)) {
      const tailored = allianceRefit(id, ship, k) || alienRefit(id, ship, k) || reaperRefit(id, ship, k);
      const drawingSurface = navalFinish(id, ship, k);
      if (!tailored && cls.faction !== 'reaper') serviceRuns(id, drawingSurface, k, cls.role === 'fighter');
      migrantRefit(id, ship, k);
      driveRefit(id, ship, k);
    }
    entry = k.build();
    // Keep even the bevels along the outer edge of swept wings inside the
    // authored bounding box. The template's root may carry an AU scale.
    const bounds = new Box3()
      .setFromObject(ship.group, true)
      .applyMatrix4(ship.group.matrixWorld.clone().invert());
    const point = new Vector3();
    for (const part of entry.children) {
      if (!(part instanceof Mesh)) continue;
      const position = part.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i);
        if (!bounds.containsPoint(point)) {
          point.clamp(bounds.min, bounds.max);
          position.setXYZ(i, point.x, point.y, point.z);
        }
      }
    }
    finishHull(entry);
    library.set(id, entry);
  }
  return entry.clone(true);
}
