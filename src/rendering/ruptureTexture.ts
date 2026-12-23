import * as THREE from 'three';

// A small sampled density field for expanding jets. Bake once, reuse
// across battles. The quad costs one texture fetch at any quality level.
let pixels: Uint8Array | undefined;
const size = 128;
const table = new Float32Array(256);
for (let i=0,seed=977;i<table.length;i++) {
  seed = (Math.imul(seed,1664525)+1013904223) >>> 0;
  table[i]=seed/4294967296;
}
function noise(x: number, y: number) {
  const a = Math.floor(x), b = Math.floor(y), i = a + b*37;
  let u = x-a, v = y-b;
  u *= u*(3-2*u); v *= v*(3-2*v);
  const lo = table[i&255]*(1-u)+table[(i+1)&255]*u;
  const hi = table[(i+37)&255]*(1-u)+table[(i+38)&255]*u;
  return lo+(hi-lo)*v;
}
function bake() {
  const data = new Uint8Array(size*size*4);
  for(let y=0, i=0; y<size; ++y) for(let x=0; x<size; ++x) {
    const u = 2*(x+.5)/size-1, v = 2*(y+.5)/size-1;
    const r = Math.sqrt(u*u+v*v);
    const a = u*3+noise(u*2,v*3), b = v*3+noise(v*2,u*3);
    const cell = noise(a,b);
    const detail = noise(a*2.8,b*2.8)+.53*noise(7*a,7*b)+.25*noise(15*a,15*b);
    const heat = Math.max(0, Math.min(1, 1.09-r*1.42+(cell-.47)*.86+(detail-.87)*.59));
    const rim = Math.min(1, Math.max(0, (1-r)*5));
    data[i++] = Math.min(255, 75 + heat*350);
    data[i++] = 240*heat*heat;
    data[i++] = 190*heat**4;
    data[i++] = 255*rim*(.055*(1-r)+.945*heat);
  }
  return data;
}
export function ruptureTexture() {
  const tex = new THREE.DataTexture(pixels ??= bake(),size,size);
  tex.magFilter = THREE.LinearFilter;
  tex.minFilter = THREE.LinearMipMapLinearFilter;
  tex.generateMipmaps = tex.needsUpdate = true;
  return tex;
}
