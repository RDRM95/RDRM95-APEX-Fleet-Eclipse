import * as THREE from 'three';
import type { ShipState } from '@/simulation/types';
import { canopyFrame } from '../screens/flightGlass';

const glassLights: Record<string, string> = {
  alliance: '#6fc2ff', turian: '#9fe0ff', cerberus: '#ffb14a', geth: '#8fffd0',
  quarian: '#c9a6ff', salarian: '#7fffa8', asari: '#b9a8ff',
};

/** Rasterize the cockpit's own fixed SVG geometry synchronously. An SVG
 * image load would arrive a frame too late for a still or a camera cut. */
function glass(ctx: CanvasRenderingContext2D, fighter: ShipState): void {
  const template = document.createElement('template');
  template.innerHTML = canopyFrame(fighter.faction, fighter.classId === 'alliance_interceptor');
  const light = glassLights[fighter.faction] ?? glassLights.alliance;
  const colour = (s: string) => s === 'currentColor' ? light : s;
  function paint(node: SVGGraphicsElement) {
    ctx.save();
    const m = node.transform.baseVal.consolidate()?.matrix;
    if (m) ctx.transform(m.a, m.b, m.c, m.d, m.e, m.f);
    if (node.localName === 'path') {
      const path = new Path2D(node.getAttribute('d')!);
      const fill = node.getAttribute('fill'), stroke = node.getAttribute('stroke');
      ctx.globalAlpha = Number(node.getAttribute('opacity') ?? 1);
      if (fill) { ctx.fillStyle = colour(fill); ctx.fill(path); }
      if (stroke) {
        ctx.strokeStyle = colour(stroke);
        ctx.lineWidth = Number(node.getAttribute('stroke-width') ?? 1);
        const dash = node.getAttribute('stroke-dasharray');
        if (dash) ctx.setLineDash(dash.split(' ').map(Number));
        ctx.stroke(path);
      }
    } else for (const child of Array.from(node.children)) paint(child as SVGGraphicsElement);
    ctx.restore();
  }

  // Edge tint and a shaded upper seal. Leave the central glass untouched.
  ctx.save();
  ctx.scale(2, 1);
  const edge = ctx.createRadialGradient(250, 250, 205, 250, 250, 354);
  edge.addColorStop(0, '#04132200');
  edge.addColorStop(.68, '#0413223d');
  edge.addColorStop(1, '#06101cbf');
  ctx.fillStyle = edge;
  ctx.fillRect(0, 0, 500, 500);
  ctx.restore();
  const top = ctx.createLinearGradient(0, 0, 0, 65);
  top.addColorStop(0, '#020813ad');
  top.addColorStop(1, '#02081300');
  ctx.fillStyle = top;
  ctx.fillRect(0, 0, 1000, 65);
  ctx.lineJoin = 'bevel';
  for (const node of Array.from(template.content.querySelector('svg')!.children)) paint(node as SVGGraphicsElement);
}

/** A single post-render composite. Cache the rasterized glass and bars
 * until the aspect ratio, resolution or fighter frame actually changes. */
export class FilmMatte {
  private readonly scene = new THREE.Scene();
  private readonly camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 2);
  private readonly material = new THREE.MeshBasicMaterial({
    transparent: true, depthTest: false, depthWrite: false, toneMapped: false,
  });
  private readonly quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
  private key = '';

  constructor() {
    this.camera.position.z = 1;
    this.scene.add(this.quad);
  }

  draw(renderer: THREE.WebGLRenderer, bars: boolean, fighter?: ShipState): void {
    const { width, height } = renderer.domElement;
    const inset = bars ? Math.max(0, Math.round((height - width / 2.39) / 2)) : 0;
    if ((!inset && !fighter) || !width || !height) return;
    const key = [width, height, inset, fighter?.faction, fighter?.classId].join('/');
    if (key !== this.key) {
      const canvas = document.createElement('canvas');
      // Letterbox-only shots need just one column of pixels.
      canvas.width = fighter ? width : 1;
      canvas.height = height;
      const ctx = canvas.getContext('2d')!;
      if (fighter) {
        ctx.save();
        ctx.translate(0, inset);
        ctx.scale(width / 1000, (height - 2 * inset) / 500);
        glass(ctx, fighter);
        ctx.restore();
      }
      if (inset) {
        ctx.fillStyle = '#000';
        ctx.fillRect(0, 0, canvas.width, inset);
        ctx.fillRect(0, height - inset, canvas.width, inset);
      }
      const texture = new THREE.CanvasTexture(canvas);
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.generateMipmaps = false;
      texture.minFilter = THREE.LinearFilter;
      this.material.map?.dispose();
      this.material.map = texture;
      this.key = key;
    }
    const clear = renderer.autoClear;
    renderer.autoClear = false;
    try { renderer.render(this.scene, this.camera); }
    finally { renderer.autoClear = clear; }
  }

  dispose(): void {
    this.material.map?.dispose();
    this.material.map = null;
    this.material.dispose();
    this.quad.geometry.dispose();
    this.key = '';
  }
}
