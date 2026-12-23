import * as THREE from 'three';
import type { PlotContact } from './instruments';

/** A single, persistent line buffer for the raised part of the tactical
 * projector. The flat atlas is its datum. Local +Z points out of the glass. */
export class VolumePlot {
  private readonly vertices = new THREE.BufferAttribute(new Float32Array(4096 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly colours = new THREE.BufferAttribute(new Float32Array(4096 * 3), 3).setUsage(THREE.DynamicDrawUsage);
  private readonly material = new THREE.LineBasicMaterial({ vertexColors: true, transparent: true, opacity: .87,
    blending: THREE.AdditiveBlending, depthWrite: false, toneMapped: false });
  readonly lines = new THREE.LineSegments(new THREE.BufferGeometry().setAttribute('position', this.vertices)
    .setAttribute('color', this.colours), this.material);
  private readonly tint = new THREE.Color();
  private n = 0;

  constructor() {
    this.lines.name = 'Command plot / elevation';
    this.lines.frustumCulled = false;
    this.lines.rotation.x = -Math.PI / 2 + .215;
    this.lines.renderOrder = 6;
    this.lines.geometry.setDrawRange(0,0);
  }

  private point(x: number, y: number, z: number, alpha: number) {
    this.vertices.setXYZ(this.n, x, y, z);
    this.colours.setXYZ(this.n++, this.tint.r*alpha, this.tint.g*alpha, this.tint.b*alpha);
  }

  paint(contacts: readonly PlotContact[], ink: number, time: number) {
    this.n = 0;
    this.tint.setHex(ink);
    // Broken latitude lines over the emitter. Only draw the far half so
    // the near side and the ship's heading stay legible.
    for (let j=0; j<3; j++) {
      const z = .08 + j*.12, radius = Math.sqrt(1 - z*z*4);
      for (let i=0; i<48; ++i) {
        const a = Math.PI*i/48, b = a+Math.PI/55;
        const intensity = .15 + .36*Math.pow(Math.max(0,Math.cos(a-time*.75)), 14);
        this.point(radius*Math.cos(a),radius*Math.sin(a),z,intensity);
        this.point(radius*Math.cos(b),radius*Math.sin(b),z,intensity);
      }
    }
    let placed = 0;
    for (const c of contacts) {
      if (!c.target && (!c.weight || placed >= 48)) continue;
      if (this.n > 4040) break;
      ++placed;
      const x=c.x*.943, y=c.y*.943;
      const z=.16+Math.max(-.134,Math.min(.22, c.lift*1.7));
      this.tint.setHex(c.friend ? 0x69eaff : 0xff604a);
      const size = c.target ? .055 : .014 + c.weight*.009;
      const intensity = c.target ? 1.9 : .98;
      this.point(x,y,0,.16); this.point(x,y,z,.65);
      const segments = c.friend ? 3 : 4;
      for (let i=0; i<segments; i++) {
        const a=i*2*Math.PI/segments, b=(i+1)*2*Math.PI/segments;
        this.point(x+size*Math.sin(a),y,z+size*Math.cos(a),intensity);
        this.point(x+size*Math.sin(b),y,z+size*Math.cos(b),intensity);
      }
      if (c.target) {
        this.tint.setHex(0xffc778);
        this.point(0,0,.16,.75); this.point(x,y,z,1);
        for (const sign of [-1,1]) {
          this.point(x+sign*.12,y,z,.3); this.point(x+sign*.072,y,z,1);
        }
      }
    }
    this.lines.geometry.setDrawRange(0,this.n);
    for (const attribute of [this.vertices,this.colours]) {
      attribute.clearUpdateRanges();
      attribute.addUpdateRange(0,this.n*3);
      attribute.needsUpdate = true;
    }
  }

  dispose() {
    this.lines.removeFromParent();
    this.lines.geometry.dispose();
    this.material.dispose();
  }
}
