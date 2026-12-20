import * as THREE from 'three';

/** Closed, bent strips with torn edges. Each station lists offset, height,
 * half width, cross slope and thickness. Distinct topology along both edges
 * breaks the silhouette even when a strip is seen almost edge-on. */
type Rib = [x: number, y: number, half: number, tilt: number, gauge: number];
const stock: Rib[][] = [
  [[-.19,.12,.04,-.6,.031],[-.16,.04,.25,-.5,.035],[.02,.01,.43,-.25,.043],
   [.07,-.07,.38,.08,.032],[.16,.02,.24,.13,.028],[.1,.08,.045,.37,.025]],
  [[.03,-.22,.012,.4,.02],[.10,-.15,.085,.24,.044],[.11,-.04,.19,-.24,.026],
   [-.04,.055,.23,-.51,.038],[-.09,.04,.12,-.76,.031],[-.16,.11,.018,-.45,.016]],
  [[-.09,.04,.03,.34,.02],[-.03,-.05,.062,.12,.046],[.02,-.09,.11,.29,.04],
   [-.01,.04,.087,.9,.053],[.14,.14,.058,.81,.042],[.28,.23,.013,.42,.022]],
];

export function tornFragments(): THREE.BufferGeometry[] {
  return stock.map((ribs, type) => {
    const points: number[] = [], fracture: number[] = [], triangles: number[] = [];
    const quad = (a: number, b: number, c: number, d: number) => triangles.push(a,b,c,a,c,d);
    ribs.forEach(([x,y,half,tilt,h], i) => {
      const z = (i / (ribs.length - 1) - .5) * [1.24, 1.42, 2.03][type];
      for (let j = 0; j < 4; j++) {
        const side = j === 0 || j === 3 ? -1 : 1;
        points.push(x + side * half, y + tilt * side * half + (j < 2 ? h : -h),
          z + side * (.059 * Math.sin(i * 4 + type * 3) + .034));
        // A few splinters carry a bright hot edge. Everything else cools to dull metal.
        fracture.push(i === 0 || (j === 1 && i === 1) ? 1 : i === ribs.length - 1 ? .34 : .02);
      }
      if (i) for (let j = 0; j < 4; j++) {
        const k = i * 4 + j, n = i * 4 + (j + 1) % 4;
        quad(k - 4, k, n, n - 4);
      }
    });
    const last = points.length / 3 - 4;
    quad(0,1,2,3);
    quad(last + 3,last + 2,last + 1,last);
    const indexed = new THREE.BufferGeometry();
    indexed.setAttribute('position', new THREE.Float32BufferAttribute(points, 3));
    indexed.setAttribute('fracture', new THREE.Float32BufferAttribute(fracture, 1));
    indexed.setIndex(triangles);
    const result = indexed.toNonIndexed();
    result.computeVertexNormals();
    indexed.dispose();
    return result;
  });
}

export function spallMaterial(): THREE.MeshStandardMaterial {
  const material = new THREE.MeshStandardMaterial({color: 0x707981, metalness: .64, roughness: .58});
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float fracture; varying float tornHeat;\n' + shader.vertexShader.replace(
      '#include <begin_vertex>', `#include <begin_vertex>
      tornHeat = fracture;
      #ifdef USE_INSTANCING_COLOR
        tornHeat *= max(0.0, (instanceColor.r - 0.62) * 2.63);
      #endif`);
    shader.fragmentShader = 'varying float tornHeat;\n' + shader.fragmentShader.replace(
      '#include <emissivemap_fragment>', `#include <emissivemap_fragment>
      totalEmissiveRadiance += vec3(1.0, 0.21, 0.034) * tornHeat * tornHeat * 1.85;`);
  };
  return material;
}
