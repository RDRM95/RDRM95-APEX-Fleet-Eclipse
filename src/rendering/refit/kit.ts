import * as T from 'three';

/** Collect class-specific detail into two static buffers, independent of the number of fittings. */
export class RefitKit {
  private solid = new Surface();
  private glow = new Surface();

  box(
    colour: number,
    x: number,
    y: number,
    z: number,
    width: number,
    height: number,
    depth: number,
    rx = 0,
    ry = 0,
    rz = 0,
    lit = false,
  ): void {
    const geom = new T.BoxGeometry(width, height, depth);
    if (rx || ry || rz) geom.applyMatrix4(new T.Matrix4().makeRotationFromEuler(new T.Euler(rx, ry, rz)));
    this.part(geom.translate(x, y, z), colour, lit);
  }

  part(geom: T.BufferGeometry, colour: number, lit = false): void {
    if (!geom.getAttribute('normal')) geom.computeVertexNormals();
    (lit ? this.glow : this.solid).add(geom, colour);
    geom.dispose();
  }

  build(): T.Group {
    const root = new T.Group();
    root.name = 'refit';
    this.solid.attach(root, false);
    this.glow.attach(root, true);
    return root;
  }
}

class Surface {
  private positions: number[] = [];
  private normals: number[] = [];
  private colours: number[] = [];
  add(geom: T.BufferGeometry, hex: number) {
    const pos = geom.getAttribute('position'),
      n = geom.getAttribute('normal'),
      idx = geom.index;
    const colour = new T.Color(hex);
    const a = new T.Vector3(),
      b = new T.Vector3(),
      c = new T.Vector3(),
      p = new T.Vector3(),
      normal = new T.Vector3();
    const vert = (i: number) => (idx ? idx.getX(i) : i);
    for (let i = 0; i + 2 < (idx?.count ?? pos.count); i += 3) {
      a.fromBufferAttribute(pos, vert(i));
      b.fromBufferAttribute(pos, vert(i + 1));
      c.fromBufferAttribute(pos, vert(i + 2));
      b.sub(a).cross(c.sub(a));
      if (!(b.lengthSq() > 1e-27)) continue;
      for (let j = 0; j < 3; j++) {
        const index = vert(i + j);
        p.fromBufferAttribute(pos, index);
        normal.fromBufferAttribute(n, index);
        if (!(normal.lengthSq() > 0.01)) normal.copy(b);
        normal.normalize();
        this.positions.push(p.x, p.y, p.z);
        this.normals.push(normal.x, normal.y, normal.z);
        this.colours.push(colour.r, colour.g, colour.b);
      }
    }
  }

  attach(root: T.Group, lit: boolean) {
    if (!this.positions.length) return;
    const g = new T.BufferGeometry();
    g.setAttribute('position', new T.Float32BufferAttribute(this.positions, 3));
    g.setAttribute('normal', new T.Float32BufferAttribute(this.normals, 3));
    g.setAttribute('color', new T.Float32BufferAttribute(this.colours, 3));
    const m = lit
      ? new T.MeshBasicMaterial({ vertexColors: true, color: new T.Color(2.2, 2.2, 2.2), toneMapped: false })
      : new T.MeshStandardMaterial({ vertexColors: true, metalness: 0.5, roughness: 0.47, envMapIntensity: 1.05 });
    const mesh = new T.Mesh(g, m);
    mesh.name = lit ? 'refit-optics' : 'refit-metal';
    root.add(mesh);
  }
}
