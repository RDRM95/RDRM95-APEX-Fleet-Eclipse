import { describe, expect, it } from 'vitest';
import { Color, type Mesh } from 'three';
import { CONVERGENCE_SHIPS } from '@/data/convergence';
import { createRefit } from '@/rendering/refit';
import { getShipTemplate } from '@/rendering/ships';

// Identify the new banks inside the production kit by their dedicated
// optical materials. Sampling both flanks catches a broken mirrored patch.
const optics: Record<string, number> = {
  galactic_empire: 0x6eeaab,
  super_earth: 0xffdc85,
  starfleet: 0xadf6ff,
  sangheili: 0x68f6df,
};

describe('Convergence close inspection', () => {
  it.each(Object.values(CONVERGENCE_SHIPS))(
    '$id fits its mirrored fittings into the existing pair of buffers',
    (ship) => {
      const refit = createRefit(ship.id);
      expect(refit.children.map((c) => c.name)).toEqual(['refit-metal', 'refit-optics']);
      const light = refit.getObjectByName('refit-optics') as Mesh;
      const colours = light.geometry.getAttribute('color');
      const p = light.geometry.getAttribute('position');
      const tint = new Color(optics[ship.faction]);
      const banks = new Set<number>();
      for (let i = 0; i < colours.count; i++) {
        if (
          Math.abs(colours.getX(i) - tint.r) +
            Math.abs(colours.getY(i) - tint.g) +
            Math.abs(colours.getZ(i) - tint.b) <
          1e-5
        ) {
          banks.add(Math.sign(p.getX(i)));
        }
      }
      expect(banks).toEqual(new Set([-1, 1]));
      expect(getShipTemplate(ship.id).group.getObjectByName('refit')).toBeUndefined();
      const second = createRefit(ship.id).getObjectByName('refit-optics') as Mesh;
      expect(second.geometry).toBe(light.geometry);
    },
  );
});
