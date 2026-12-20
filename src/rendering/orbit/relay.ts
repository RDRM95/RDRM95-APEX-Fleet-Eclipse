import * as T from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';

/** A bifurcated relay with two long attitude rails, a suspended field cage and
 * stacked crescent plates. All dimensions follow the existing Charon landmark. */
export function makeCharonRelay(): T.Group {
  const root = new T.Group();
  root.name = 'charon-mass-relay';
  const metal: T.BufferGeometry[] = [], lamps: T.BufferGeometry[] = [];
  const up = new T.Vector3(0, 1, 0);
  const grey = 0x617e9b, dark = 0x192c40, shell = 0xa5bbcf, blue = 0x37a7ff, ice = 0xbdf7ff;

  function piece(g: T.BufferGeometry, color: number, lit = false) {
    const geo = g.index ? g.toNonIndexed() : g;
    geo.deleteAttribute('uv');
    const c = new T.Color(color);
    const rgb = new Float32Array(geo.attributes.position.count * 3);
    for (let i=0; i<rgb.length; i+=3) c.toArray(rgb,i);
    geo.setAttribute('color', new T.BufferAttribute(rgb, 3));
    (lit ? lamps : metal).push(geo);
  }
  // A centreline segment with a faceted taper. The local Y axis points to its end.
  function spar(a: T.Vector3, b: T.Vector3, start: number, end: number, color: number, lit = false) {
    const dir = b.clone().sub(a);
    const shape = new T.CylinderGeometry(end, start, dir.length(), lit ? 5 : 8);
    shape.applyQuaternion(new T.Quaternion().setFromUnitVectors(up, dir.normalize()));
    piece(shape.translate(...a.clone().lerp(b,.5).toArray()),color,lit);
  }
  const v = (x: number,y: number,z: number) => new T.Vector3(x,y,z);
  for (const sign of [-1,1]) {
    const path = new T.CatmullRomCurve3([
      v(39*sign,-267,-18), v(77*sign,-204,-12), v(125*sign,-65,0),
      v(123*sign,82,2), v(89*sign,172,4), v(62*sign,277,5),
    ]);
    // Breaks in the plating expose the structural spar and fine strakes.
    for (let j=0; j<24; j++) {
      const t=j/24;
      const a=path.getPointAt(t), b=path.getPointAt(t+1/24);
      const width = 5 + 15*Math.sin(Math.PI*t);
      spar(a,b,width*.78,width*.79,dark);
      const aa=a.clone().lerp(b,.03), bb=a.clone().lerp(b,.94);
      spar(aa,bb,width,width*.96,j%6===0?dark:j%3===0?shell:grey);
      for (const offset of [-1,1]) {
        const delta=v((width-1)*sign*offset,0,width*.51);
        spar(aa.clone().add(delta),bb.clone().add(delta),2.4,2.2,dark);
        if (j%6!==0) {
          delta.z+=2.4;
          spar(aa.clone().add(delta),bb.clone().add(delta),.82,.82,offset<0?ice:blue,true);
        }
      }
      if (j%3===1) {
        const delta=v(0,0,width);
        spar(aa.clone().add(delta),bb.clone().add(delta),6.5,3,shell);
        delta.z+=5;
        spar(aa.clone().add(delta),aa.clone().lerp(bb,.38).add(delta),1.3,.93,ice,true);
      }
    }
    // Parallel outer spines and mounting struts for the core.
    for (const z of [-18,18]) {
      spar(v(80*sign,-228,z),v(147*sign,-55,z),4,11,grey);
      spar(v(147*sign,-55,z),v(153*sign,120,z),11,6,dark);
      spar(v(153*sign,120,z),v(106*sign,219,z),6,1.2,shell);
      for (let i=-2;i<=2;i++)
        spar(v(149*sign,35*i,z),v(121*sign,35*i,z*.47),4,8,shell);
    }
    for (const y of [-100,-26,26,100]) {
      spar(v(120*sign,y,-3),v(69*sign,y*.32,-13),11,4,grey);
      spar(v(120*sign,y,-3),v(89*sign,y*.58,4),7,3,dark);
    }
    for (const y of [-1,1]) {
      const a=v(sign*118,y*35,2), b=v(sign*90,y*202,-1);
      spar(a,b,13,8,dark);
      spar(b,v(sign*64,y*274,4),8,2,shell);
      spar(v(sign*64,y*270,4),v(sign*63,y*280,4),2,1,ice,true);
    }
  }
  for (const z of [-20,16]) {
    piece(new T.TorusGeometry(70,5,8,80).translate(0,0,z),dark);
    for(let j=0;j<24;j++) {
      const a = Math.PI*j/12;
      piece(new T.TorusGeometry(70,6.5,8,5,.228).rotateZ(a).translate(0,0,z),j%3===0?grey:shell);
      piece(new T.TorusGeometry(61,1.5,5,5,.221).rotateZ(a).translate(0,0,z),blue,true);
    }
  }
  for(let j=0;j<3;j++){
    const rotor=new T.TorusGeometry(39 + j*7,1.1,6,90).rotateX(.76*j).rotateY(.83*(j-1));
    piece(rotor,j===1?ice:blue,true);
  }
  piece(new T.IcosahedronGeometry(19,3),ice,true);
  const skin = new T.MeshStandardMaterial({ vertexColors: true, roughness: .43, metalness: .45 });
  const trim = new T.MeshBasicMaterial({ vertexColors: true, toneMapped: false });
  root.add(new T.Mesh(mergeGeometries(metal),skin),new T.Mesh(mergeGeometries(lamps),trim));
  // A soft radial field is visible on both sides of the cage, depth-tested
  // against ships in the foreground. A DataTexture also works without a DOM.
  const data = new Uint8Array(128*128*4);
  for(let i=0; i<128*128; i++) {
    const x=(i%128-63.5)/64, y=(Math.floor(i/128)-63.5)/64, d=Math.hypot(x,y);
    const f=Math.max(0,1-d);
    data.set([57+170*f**8,145+110*f**3,255, Math.min(255,420*f**3+95*f**1.3*Math.exp(-80*Math.abs(y)))],i*4);
  }
  const map = new T.DataTexture(data,128,128);
  map.magFilter = map.minFilter = T.LinearFilter;
  map.needsUpdate = true;
  const glow = new T.Sprite(new T.SpriteMaterial({map, blending:T.AdditiveBlending, depthWrite:false, toneMapped:false}));
  glow.scale.set(224,224,1);
  root.add(glow);
  return root;
}
