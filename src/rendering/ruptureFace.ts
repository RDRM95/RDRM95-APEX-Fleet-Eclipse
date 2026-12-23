import * as THREE from 'three';
import { Rng } from '@/core/rng';
import type { Cut } from './destruction';
import { isPlating, type HullDamage } from './hullDamage';

/**
 * The plating shader keeps the original model on either side of a tear. The
 * material inside that model needs its own depth surface. Trace the actual
 * triangle sections once at the break, in hull coordinates, including the
 * final pose of any moving parts. Each closed loop is a solid component.
 * In particular, gaps between a fuselage and its nacelles stay open.
 */
type Loop = THREE.Vector3[];
type Node = { point: THREE.Vector3; neighbours: Set<Node>; pathIndex: number };

function traceMesh(mesh: THREE.Mesh, transform: THREE.Matrix4, normal: THREE.Vector3,
                   offset: number, length: number, loops: Loop[]): void {
  const { index, attributes } = mesh.geometry;
  const p = attributes.position;
  if (!p) return;
  // Transform the plane rather than every vertex. Only edges crossing the
  // plane require a full matrix multiplication.
  const m = transform.elements, { x, y, z } = normal;
  const dx = m[0]*x + m[1]*y + m[2]*z, dy = m[4]*x + m[5]*y + m[6]*z;
  const dz = m[8]*x + m[9]*y + m[10]*z, d = m[12]*x + m[13]*y + m[14]*z + offset;
  const side = (i: number) => dx*p.getX(i) + dy*p.getY(i) + dz*p.getZ(i) + d;
  const nodes = new Map<string, Node>(), precision = 100000 / length;
  const a = new THREE.Vector3(), b = new THREE.Vector3();
  function edge(i: number, j: number, si: number, sj: number): Node {
    const t = si / (si - sj);
    a.fromBufferAttribute(p, i).lerp(b.fromBufferAttribute(p, j), t).applyMatrix4(transform);
    const key = Math.round(a.x*precision) + '/' + Math.round(a.y*precision) + '/' + Math.round(a.z*precision);
    let node = nodes.get(key);
    if (!node) {
      node = { point: a.clone(), neighbours: new Set(), pathIndex: -1 };
      nodes.set(key, node);
    }
    return node;
  }
  const n = index ? index.count : p.count;
  for (let k = 0; k + 2 < n; k += 3) {
    const ia = index ? index.getX(k) : k, ib = index ? index.getX(k + 1) : k + 1, ic = index ? index.getX(k + 2) : k + 2;
    const sa = side(ia), sb = side(ib), sc = side(ic);
    const ab = (sa < 0) !== (sb < 0), ac = (sa < 0) !== (sc < 0);
    if (!ab && !ac) continue;
    const left = ab ? edge(ia, ib, sa, sb) : edge(ib, ic, sb, sc);
    const right = ac ? edge(ia, ic, sa, sc) : edge(ib, ic, sb, sc);
    if (left === right) continue;
    left.neighbours.add(right);
    right.neighbours.add(left);
  }
  // A fin can meet a sealed hull in a single vertex. Starting at the
  // free end of that strip and looking only for a return to its start
  // used to consume the entire hull outline. Walk each edge once, keeping
  // the path to each junction so *any* closed circuit seals a compartment.
  // A sheet without a circuit still has no bulkhead. Use an explicit
  // stack because a merged model can have thousands of intersections.
  const path: Node[] = [];
  for (const root of nodes.values()) {
    if (!root.neighbours.size) continue;
    root.pathIndex = 0;
    path.push(root);
    while (path.length) {
      const current = path[path.length - 1];
      if (!current.neighbours.size) {
        current.pathIndex = -1;
        path.pop();
        continue;
      }
      const next = current.neighbours.values().next().value!;
      current.neighbours.delete(next);
      next.neighbours.delete(current);
      if (next.pathIndex < 0) {
        next.pathIndex = path.length;
        path.push(next);
      } else if (path.length - next.pathIndex >= 3) {
        const loop: Loop = [];
        for (let i = next.pathIndex; i < path.length; i++) loop.push(path[i].point);
        loops.push(loop);
      }
    }
  }
}

/** Both faces of a break share the same traced outline. Never retain models
 * or geometry in a global cache, as the pose at death belongs to one ship. */
export function traceTears(hull: THREE.Object3D, cuts: Cut[], length: number): Map<Cut, Loop[]> {
  const result = new Map<Cut, Loop[]>();
  if (!cuts.length) return result;
  // Damage coordinates and nominal cut offsets are in rendered hull units.
  // Keep any scale on the template (in particular the AU Ascendant) while
  // removing the ship's position and attitude, just as the live renderer does.
  const position = new THREE.Vector3(), turn = new THREE.Quaternion(), scale = new THREE.Vector3();
  hull.matrixWorld.decompose(position, turn, scale);
  const inverse = new THREE.Matrix4().compose(position, turn, scale.setScalar(1)).invert();
  const relative = new THREE.Matrix4(), instance = new THREE.Matrix4();
  for (const cut of cuts) {
    if (result.has(cut)) continue;
    const reverse = cuts.find(c => result.has(c) && c.offset === -cut.offset &&
      c.normal.every((v, i) => v === -cut.normal[i]));
    if (reverse) { result.set(cut, result.get(reverse)!); continue; }
    const contours: Loop[] = [];
    const normal = new THREE.Vector3(...cut.normal);
    hull.traverseVisible(object => {
      const mesh = object as THREE.InstancedMesh;
      if (!mesh.isMesh || Array.isArray(mesh.material) || !isPlating(mesh.material)) return;
      relative.multiplyMatrices(inverse, mesh.matrixWorld);
      if (!mesh.isInstancedMesh) traceMesh(mesh, relative, normal, cut.offset * length, length, contours);
      else for (let i = 0; i < mesh.count; i++) {
        mesh.getMatrixAt(i, instance);
        traceMesh(mesh, instance.premultiply(relative), normal, cut.offset * length, length, contours);
      }
    });
    result.set(cut, contours);
  }
  return result;
}

/** For a double cut, the face at one tear must stop at the other tear. */
function clip(ring: Loop, cut: Cut, length: number): Loop {
  const plane = new THREE.Vector3(...cut.normal);
  const out: Loop = [];
  let a = ring[ring.length - 1], d = plane.dot(a) + cut.offset*length;
  for (const b of ring) {
    const e = plane.dot(b) + cut.offset*length;
    if (d*e < 0) out.push(a.clone().lerp(b, d/(d - e)));
    if (e >= 0) out.push(b);
    d = e;
    a = b;
  }
  return out;
}

const vertexShader = /* glsl */`
  #include <common>
  #include <logdepthbuf_pars_vertex>
  attribute float fringe;
  attribute float depth;
  varying vec2 deck;
  varying float edge;
  varying float relief;
  void main() {
    deck = uv;
    edge = fringe;
    relief = depth;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
    // The hull uses logarithmic depth. Ordinary device depth puts this
    // bulkhead behind its own back wall and even behind distant stars.
    #include <logdepthbuf_vertex>
  }
`;
const fragmentShader = /* glsl */`
  #include <logdepthbuf_pars_fragment>
  uniform float heat, innerFire, spent, reaper;
  varying vec2 deck;
  varying float edge;
  varying float relief;
  float hash(vec2 p) {
    vec3 p3 = fract(p.xyx * vec3(.1031,.1030,.0973));
    p3 += dot(p3, p3.yzx + 33.33);
    return fract((p3.x + p3.y)*p3.z);
  }
  float soot(vec2 p) {
    vec2 k = floor(p), f = fract(p);
    f = f*f*(3.-2.*f);
    return mix(mix(hash(k),hash(k+vec2(1.,0.)),f.x),mix(hash(k+vec2(0.,1.)),hash(k+1.),f.x),f.y);
  }
  // Antialias the internal structure on the way out to the tactical camera.
  float ribs(float f, float width) {
    float blur = max(.001, fwidth(f));
    return (1.-smoothstep(width, width+blur, abs(fract(f)-.5))) * (1.-smoothstep(.22,.72,blur));
  }
  void main() {
    #include <logdepthbuf_fragment>
    // Multi-scale soot, splintered metal and a few active fault lines. Keep
    // large dark regions between the hot layers even at the instant of rupture.
    float charred = soot(deck*35.3 + 2.1);
    float scale = soot(deck*99.4 + vec2(8.8,3.2));
    float ash = soot(deck*251.8 + 4.7);
    float grit = soot(deck*549.5);
    vec2 warp = vec2(charred-.5,scale-.5) + (ash-.5)*.22;
    float flecks = mix(ash,grit,.45);
    float crack = abs(soot(deck*56.+warp*.42+13.7) - .51);
    float fuel = smoothstep(.32,.76,.60*charred+.4*ash);
    float steel, light;
    if (reaper > .5) {
      // Frayed bundles of conductive fibres pass between the lamellae of
      // several mantle layers. Strands follow local curvature and break off.
      vec2 p = deck*vec2(37.,41.) + warp*.32;
      float r = length(p + vec2(.32,-.65));
      float rib = ribs(r*7.1+sin(p.y*4.3+p.x*.8)*.42+scale*.5,.085);
      float filament = ribs(p.y*7.+1.9*sin(p.x*1.8-p.y*.65)+ash*.36,.083);
      float nerve = 1.-smoothstep(.008,.048,crack);
      float bundle = ribs(r*1.22 + .21*sin(p.x*2.3+p.y*1.1),.094);
      steel = (rib*.65 + filament*.32)*scale + flecks*.38 + bundle*.29;
      light = nerve*(.14+fuel*.76) + filament*charred*flecks + (rib*.21+bundle*.38)*grit;
    } else {
      // Staggered pressure cells, deck edges and occasional diagonal braces.
      // Adjacent compartments can be completely cold or incandescent.
      vec2 q = (deck+warp*.0028)*vec2(168.,355.);
      q.x += hash(vec2(floor(q.y*.25),.1))*.62;
      float cell = hash(floor(q+.5));
      float girder = max(ribs(q.y,.06),ribs(q.x,.045));
      float brace = ribs(q.y*.5+q.x,.045)*step(.7,cell);
      float truss = max(ribs(q.y*.125,.05),ribs(q.x*.2,.033));
      steel = (girder + .6*brace)*flecks + cell*.14 + truss*.52;
      light = (.14*brace + .12*girder*scale + smoothstep(.46,.89,cell)*(1.-girder)*flecks) * (1.-.84*truss);
    }
    float hot = max(heat, innerFire*.48);
    float melt = (1.-smoothstep(0.,.125,crack)) * (.36+1.32*grit);
    vec3 metal = mix(vec3(.009,.012,.016),vec3(.12,.15,.19),steel) * (.39+.85*grit);
    vec3 ember = mix(vec3(1.,.175,.026),vec3(1.,.049,.012),reaper);
    float fire = hot * (.034 + .19*charred*flecks + light*(.17+1.17*fuel) + .85*melt*fuel + edge*(.16+.77*scale));
    vec3 colour = metal*(1.-.42*edge) + ember*fire*fire*1.7 + vec3(1.,.75,.45)*pow(max(fire-.81,0.),2.);
    gl_FragColor = vec4(colour * (1.-.94*spent) * (.68+.32*relief),1.);
    #include <tonemapping_fragment>
    #include <colorspace_fragment>
  }
`;

export interface RuptureFace {
  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.ShaderMaterial>;
  /** Locations on real exposed structure for further sparks and combustion. */
  anchors: THREE.Vector3[];
}

/** One opaque, depth-writing draw for all bulkheads and torn ribs of this section.
 * A short return lip extends beyond the deepest point of the cut shader's teeth. */
export function buildRuptureFace(traced: Map<Cut, Loop[]>, cuts: Cut[], length: number,
                                 damage: HullDamage, reaper: boolean, rng: Rng): RuptureFace | undefined {
  const position: number[] = [], uv: number[] = [], fringe: number[] = [], depth: number[] = [], index: number[] = [];
  const anchors: THREE.Vector3[] = [];
  let torn = 0;
  for (const cut of cuts) {
    const inward = new THREE.Vector3(...cut.normal);
    const other = cuts.find(c => c !== cut);
    const up = Math.abs(inward.y) > .96 ? new THREE.Vector3(0, 0, 1) : new THREE.Vector3(0, 1, 0);
    const across = up.clone().cross(inward).normalize();
    up.crossVectors(inward, across).normalize();
    const project = (p: THREE.Vector3) => new THREE.Vector2(across.dot(p)/length, up.dot(p)/length);
    const vertex = (p: THREE.Vector3, edge: number, shade: number) => {
      position.push(p.x, p.y, p.z);
      uv.push(across.dot(p)/length, up.dot(p)/length);
      fringe.push(edge); depth.push(shade);
      return fringe.length - 1;
    };
    for (const path of traced.get(cut) ?? []) {
      const ring = other ? clip(path, other, length) : path;
      if (ring.length < 3) continue;
      const contour = ring.map(project);
      const area = Math.abs(THREE.ShapeUtils.area(contour));
      if (area < 1e-7) continue;
      const faces = THREE.ShapeUtils.triangulateShape(contour, []);
      if (!faces.length) continue;
      const start = fringe.length;
      // An inset face, a short wall that seals it to the cut, and splintered
      // edges. Shapes from different materials can touch or overlap.
      for (const point of ring) {
        vertex(point, 0, 1);
        vertex(point.clone().addScaledVector(inward, length*.006), .85, .4);
      }
      for (const [a,b,c] of faces) index.push(start + a*2, start + b*2, start + c*2);
      for (let i = 0; i < ring.length; i++) {
        const j = (i + 1) % ring.length;
        const a = start + 2*i, b = start + 2*j;
        index.push(a, b, a+1, a+1, b, b+1);
        const p = ring[i], q = ring[j];
        if (area > 1e-5) anchors.push(p);
        // Exposed pressure braces bend and snap. Organic strands curl and
        // taper. Every strip begins on a real edge and remains welded to it.
        if (area < .00008 || torn >= 64) continue;
        const span = p.distanceTo(q)/length;
        const count = Math.min(reaper ? 9 : 5, Math.ceil(span*60));
        for (let k = 0; k < count && torn < 64; k++) {
          if (span < .001 || rng.chance(.21)) continue;
          torn++;
          const reach = length*rng.range(.003, reaper ? .031 : .018);
          const t = (k + rng.range(.18,.62))/count;
          const s = Math.min(1, t + Math.min(.31/count, (reaper ? .0017 : .004)/span));
          const A = p.clone().lerp(q,t), B = p.clone().lerp(q,s);
          const bend = across.clone().multiplyScalar(rng.range(-.56,.56)).addScaledVector(up, rng.range(-.56,.56));
          const divisions = reaper ? 4 : 2;
          let last = fringe.length;
          for (let step = 0; step <= divisions; step++) {
            const f = step/divisions;
            const drift = inward.clone().multiplyScalar(-reach*f).addScaledVector(bend, reach*f*f);
            const x = A.clone().add(drift);
            const y = B.clone().add(drift).lerp(x, f*(reaper ? .97 : .57));
            const left = vertex(x, .55+.45*f, f);
            vertex(y,.55+.45*f,.3+f*.7);
            if (step) index.push(last, last+1, left, left, last+1, left+1);
            last = left;
          }
        }
      }
    }
  }
  if (!index.length) return;
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(position, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uv, 2));
  geometry.setAttribute('fringe', new THREE.Float32BufferAttribute(fringe, 1));
  geometry.setAttribute('depth', new THREE.Float32BufferAttribute(depth, 1));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  const u = damage.uniforms;
  const material = new THREE.ShaderMaterial({
    vertexShader, fragmentShader, side: THREE.DoubleSide,
    uniforms: { heat: u.uCutHeat, innerFire: u.uInner, spent: u.uCrumble, reaper: { value: reaper ? 1 : 0 } },
  });
  const mesh = new THREE.Mesh(geometry, material);
  mesh.name = reaper ? 'ruptured-mantle' : 'ruptured-bulkhead';
  return { mesh, anchors };
}
