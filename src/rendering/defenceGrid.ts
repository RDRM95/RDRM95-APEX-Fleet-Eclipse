import * as THREE from 'three';
import type { ShipState } from '@/simulation/types';
import { isFixedDefence } from '@/simulation/defence';
import { isSurfaceGun } from '@/simulation/surface';

/**
 * What makes a few dozen platforms spread over forty kilometres read as one
 * grid: the targeting links between them, and a beacon on each that can be
 * seen from across the battle. A link goes when either end of it does, so a
 * hole in the grid looks like one. Drawn only; nothing here is simulated.
 */
const KM = 10;
const LINK = { A: new THREE.Color(0x3f9dff), B: new THREE.Color(0xff5a3a) };

interface Link { a: ShipState; b: ShipState }

/** Each post to its two nearest neighbours on its own side, and stations to each other. */
export function gridLinks(posts: readonly ShipState[]): Link[] {
  const links: Link[] = [], seen = new Set<string>();
  const join = (a: ShipState, b: ShipState) => {
    const key = a.id < b.id ? a.id + '|' + b.id : b.id + '|' + a.id;
    if (seen.has(key)) return;
    seen.add(key);
    links.push({ a, b });
  };
  const gap = (a: ShipState, b: ShipState) => Math.hypot(a.pos.x - b.pos.x, a.pos.y - b.pos.y, a.pos.z - b.pos.z);
  for (const side of ['A', 'B'] as const) {
    const own = posts.filter(p => p.side === side);
    const largest = own.reduce((r, p) => Math.max(r, p.radiusKm), 0);
    const nodes = own.filter(p => p.radiusKm > largest * .7);
    for (const p of own) {
      const near = own.filter(o => o !== p).sort((a, b) => gap(p, a) - gap(p, b) || (a.id < b.id ? -1 : 1));
      for (const o of near.slice(0, 2)) join(p, o);
    }
    if (nodes.length < own.length) for (const n of nodes) {
      const near = nodes.filter(o => o !== n).sort((a, b) => gap(n, a) - gap(n, b) || (a.id < b.id ? -1 : 1));
      for (const o of near.slice(0, 2)) join(n, o);
    }
  }
  return links;
}

export class DefenceGrid {
  readonly group = new THREE.Group();
  private posts: ShipState[] = [];
  private links: Link[] = [];
  private known = -1;
  private standing = -1;
  private readonly lines = new THREE.LineSegments(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 tint; attribute vec2 along;
      varying vec3 vTint; varying vec2 vAlong; varying float vNear;
      void main(){
        vTint=tint; vAlong=along;
        vec4 mv=modelViewMatrix*vec4(position,1.);
        // Strong from across the battle, gone from beside a hull.
        vNear=smoothstep(12.,140.,-mv.z);
        gl_Position=projectionMatrix*mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      uniform float time;
      varying vec3 vTint; varying vec2 vAlong; varying float vNear;
      void main(){
        #include <logdepthbuf_fragment>
        // Data passing along the link: a slow bright pulse on a faint line.
        float pulse=fract(vAlong.x*.5-time*.11+vAlong.y);
        float bright=.17+.55*exp(-60.*(pulse-.5)*(pulse-.5));
        gl_FragColor=vec4(vTint*bright*vNear,1.);
      }`,
  }));
  private readonly beacons = new THREE.Points(new THREE.BufferGeometry(), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    uniforms: { time: { value: 0 }, scale: { value: 1 } },
    vertexShader: /* glsl */ `
      #include <common>
      #include <logdepthbuf_pars_vertex>
      attribute vec3 tint; attribute vec2 along;
      uniform float time, scale;
      varying vec3 vTint;
      void main(){
        vec4 mv=modelViewMatrix*vec4(position,1.);
        float flash=pow(max(0.,sin(time*2.1+along.y*6.283)),12.);
        vTint=tint*(.34+1.1*flash)*smoothstep(8.,90.,-mv.z);
        gl_PointSize=scale*(along.x>.5?9.:5.5)*(1.+.35*flash);
        gl_Position=projectionMatrix*mv;
        #include <logdepthbuf_vertex>
      }`,
    fragmentShader: /* glsl */ `
      #include <logdepthbuf_pars_fragment>
      varying vec3 vTint;
      void main(){
        #include <logdepthbuf_fragment>
        float d=length(gl_PointCoord-.5)*2.;
        gl_FragColor=vec4((vTint+.35*vTint.b)*(exp(-9.*d*d)+.22*exp(-3.*d))*(1.-smoothstep(.7,1.,d)),1.);
      }`,
  }));

  constructor() {
    this.group.name = 'defence-grid';
    for (const node of [this.lines, this.beacons]) { node.frustumCulled = false; this.group.add(node); }
  }

  /** Call when a battle is set: the next update reads its posts afresh. */
  clear(): void { this.known = this.standing = -1; this.posts = []; this.links = []; this.group.visible = false; }

  update(ships: readonly ShipState[], time: number, height: number): void {
    if (this.known !== ships.length) {
      this.known = ships.length;
      this.posts = ships.filter(s => isFixedDefence(s.classId) && !isSurfaceGun(s.classId));
      this.links = this.posts.length > 2 ? gridLinks(this.posts) : [];
      this.standing = -1;
    }
    this.group.visible = this.links.length > 0;
    if (!this.links.length) return;
    let alive = 0;
    for (const p of this.posts) if (p.alive) alive++;
    if (alive !== this.standing) { this.standing = alive; this.write(); }
    (this.lines.material as THREE.ShaderMaterial).uniforms.time.value = time;
    const u = (this.beacons.material as THREE.ShaderMaterial).uniforms;
    u.time.value = time; u.scale.value = Math.max(.8, height / 900);
  }

  private write(): void {
    const fill = (geometry: THREE.BufferGeometry, rows: { at: ShipState; along: number; seed: number }[]) => {
      const position = new Float32Array(rows.length * 3), tint = new Float32Array(rows.length * 3), along = new Float32Array(rows.length * 2);
      rows.forEach(({ at, along: x, seed }, i) => {
        position.set([at.pos.x * KM, at.pos.y * KM, at.pos.z * KM], i * 3);
        LINK[at.side].toArray(tint, i * 3);
        along.set([x, seed], i * 2);
      });
      geometry.setAttribute('position', new THREE.BufferAttribute(position, 3));
      geometry.setAttribute('tint', new THREE.BufferAttribute(tint, 3));
      geometry.setAttribute('along', new THREE.BufferAttribute(along, 2));
    };
    // New buffers, not resized ones: posts are lost a few times in a battle, not every frame.
    this.lines.geometry.dispose(); this.beacons.geometry.dispose();
    this.lines.geometry = new THREE.BufferGeometry(); this.beacons.geometry = new THREE.BufferGeometry();
    fill(this.lines.geometry, this.links.filter(l => l.a.alive && l.b.alive).flatMap((l, i) =>
      [{ at: l.a, along: 0, seed: i * .618 % 1 }, { at: l.b, along: 1, seed: i * .618 % 1 }]));
    fill(this.beacons.geometry, this.posts.filter(p => p.alive).map((p, i) => ({ at: p, along: p.radiusKm > .4 ? 1 : 0, seed: i * .381 % 1 })));
  }

  dispose(): void {
    for (const node of [this.lines, this.beacons]) { node.geometry.dispose(); (node.material as THREE.Material).dispose(); }
  }
}
