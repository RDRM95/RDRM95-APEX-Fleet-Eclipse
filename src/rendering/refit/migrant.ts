import * as T from 'three';
import { loft } from '../ships/loft';
import type { BuiltShip } from '../ships/types';
import type { RefitKit } from './kit';

const amber = 0xffcc7b;
const rubber = 0x29262d;
const ceramic = 0xb5a385;

/** Close-range Quarian fittings. The ring craft have forward and aft
 * galleries on opposite sides of each wheel. Their measured engine datum
 * follows the scale correction applied to the original hull builder. */
export function migrantRefit(id: string, ship: BuiltShip, kit: RefitKit): void {
  if (!id.startsWith('quarian_') || id === 'quarian_fighter') return;
  const farm = id === 'quarian_liveship', heavy = id === 'quarian_heavy', shuttle = id === 'quarian_frigate';
  const scale = farm ? 1 : -ship.engineNodes[0].z / (heavy ? 4.32 : shuttle ? .51 : .505);
  const add = (g: T.BufferGeometry, tone: number, lit = false) => kit.part(g.scale(scale,scale,scale),tone,lit);

  function gallery(z: number, y: number, r: number, depth: number, height: number, half = false) {
    const count = half ? 7 : 16;
    const sector = (half ? Math.PI : Math.PI*2)/count;
    for (const face of [-1,1]) for (let i=0; i<count; i++) {
      const theta = sector * (i+.5);
      const arc = (offset: number, size: number, arcWidth: number, axial: number, colour: number, lit = false) => {
        const angle = arcWidth*sector;
        add(new T.TorusGeometry(r*(1+offset), r*size, 4, 5, angle)
          .rotateZ(theta - angle/2).scale(1,height,1).translate(0,y,z+face*depth*axial),colour,lit);
      };
      arc(0, .042, .94, .99, rubber);
      arc(0, .029, .83, 1.095, i%4 === 0 ? 0xb36a38 : ceramic);
      arc(-.022,.011, i%3 === 0 ? .32 : .56,1.17,amber,true);
    }
  }
  if (farm) {
    gallery(-6.2,0,3.23,.585,1);
    gallery(5.8,0,3.86,.585,1);
    // Narrow panes between the transverse pressure ribs, with alternating
    // banks of sun shades over the farms. No translucent hole in the deck.
    for (let i=0;i<6;i++) {
      const z = -7.7 + 3*i;
      for (let j=0; j<16; j++) {
        const phi = (j+.04)*Math.PI/8;
        add(new T.SphereGeometry(1.241,3,5,phi,.91*Math.PI/8,.13,1.37)
          .scale(1,.8,1).translate(0,1.68,z),
          j % 4 === i%4 ? 0xa49974 : j%2 ? 0x436258 : 0x365157);
      }
      for (const side of [-1,1]) {
        const x=side*1.97;
        kit.box(rubber,x,.78,z,.175,.56,2.54,0,0,side*.17);
        for (let panel=0;panel<6;panel++) {
          kit.box(panel%3 ? 0x998668 : 0x756452, x,.78,z-1.02+panel*.407,.23,.46,.34,0,0,side*.17);
        }
      }
    }
  } else if (heavy) {
    // Armoured saddles span the adapted freighter's cargo modules. Short
    // forward yokes tie the exposed collar to the pressure hull.
    for (const side of [-1,1]) {
      const plate = (rows: number[][], colour: number) =>
        add(loft(rows.map(([z,x,y,w,top])=>({z,x:side*x,y,w,top})),{section:'chamfer',chamfer:.35}),colour);
      plate([[1.48,.43,.27,.15,.15],[2.16,.454,.25,.207,.233],[2.9,.3,.13,.142,.185],[3.23,.21,.105,.08,.132]],0x796750);
      plate([[-3.39,.4,.22,.05,.17],[-2.6,.67,.28,.28,.24],[-1.7,.76,.28,.245,.21],[-.64,.68,.29,.105,.12]],ceramic);
      for (let i=0;i<5;i++) {
        const z=(side>0?-.3:-.28)*8.2+i*1.05, y=side>0?.12:.02;
        plate([[z-.38,.798,y,.24,.19],[z-.11,.899,y,.32,.292],[z+.21,.866,y,.306,.26],[z+.36,.789,y,.221,.21]],
          i===3 && side<0 ? 0xaf6c35 : i%2===0 ? 0x8e8274 : 0x9f8c74);
        kit.box(rubber,side*1.196*scale,y*scale,z*scale,.035*scale,.235*scale,.36*scale);
        kit.box(amber,side*1.216*scale,(y+.051)*scale,z*scale,.012*scale,.017*scale,.226*scale,0,0,0,true);
      }
    }
  } else if (shuttle) {
    gallery(-.06,.02,.2,.045,1,true);
  } else {
    gallery(.08,0,.22,.068,1.12);
  }
}
