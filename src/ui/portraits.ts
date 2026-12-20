import { el } from './dom';
import atlas from '@/art/hulls.json';

// Shared sprite sheet from the Shipyard so a long roster needs no live WebGL views.
export function portrait(id: string): HTMLElement | null {
  const i = atlas.ids.indexOf(id);
  if (i < 0) return null;
  const x = (i % atlas.cols) / Math.max(1, atlas.cols - 1);
  const y = Math.floor(i / atlas.cols) / Math.max(1, atlas.rows - 1);
  return el('i', {
    class: 'hull-portrait',
    'aria-hidden': 'true',
    style: {
      backgroundSize: atlas.cols * 100 + '% ' + atlas.rows * 100 + '%',
      backgroundPosition: x * 100 + '% ' + y * 100 + '%',
    },
  });
}
