import { describe, expect, it } from 'vitest';
import * as THREE from 'three';
import { readdirSync, readFileSync, statSync } from 'node:fs';
import path from 'node:path';
import { SHIP_CLASSES } from '@/data/ships';
import { getShipTemplate, hasModel } from '@/rendering/ships';
import { SCENE_CEILING, SCENE_GUARD } from '@/rendering/bloom';

/**
 * The black square. The owner reported a large black or grey square that flickered and held, worse the more was
 * happening. One pixel that is "not a number" in the scene is blurred by the bloom into a block and shown black.
 * The pixels came from shaders: `pow()` of a base that can be negative is undefined in GLSL and is a NaN on a
 * graphics card (the barrier shell's wave and the nuclear ring both squared a signed number with it), as is
 * normalising a normal of no length. Software rendering, which is all this project's QA runs on, returns a number
 * for both, so no picture taken here ever showed it.
 */
const files = (dir: string): string[] => readdirSync(dir).flatMap((name) => {
  const full = path.join(dir, name);
  return statSync(full).isDirectory() ? files(full) : full.endsWith('.ts') ? [full] : [];
});

describe('shaders cannot make a pixel that is not a number', () => {
  it('no shader takes pow() of a base that is not held at zero or above', () => {
    const offenders: string[] = [];
    for (const file of files(path.join(process.cwd(), 'src'))) {
      const lines = readFileSync(file, 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (/^\s*(\/\/|\*|\/\*)/.test(line)) return; // a comment about pow() is not a call of it
        for (const match of line.matchAll(/(?<![\w.])pow\(/g)) {
          const after = line.slice(match.index! + 4).trimStart();
          if (!after.startsWith('max(')) offenders.push(`${path.relative(process.cwd(), file)}:${i + 1}: ${line.trim().slice(0, 90)}`);
        }
      });
    }
    expect(offenders).toEqual([]);
  });

  it('no shader takes the square root of, or normalises, something unguarded in the project\'s own effects', () => {
    const offenders: string[] = [];
    for (const name of ['barriers.ts', 'nuclear.ts', 'plating.ts', 'hullDamage.ts', 'sceneColour.ts']) {
      const lines = readFileSync(path.join(process.cwd(), 'src/rendering', name), 'utf8').split('\n');
      lines.forEach((line, i) => {
        if (/(?<![\w.])sqrt\((?!max\()/.test(line)) offenders.push(`${name}:${i + 1} sqrt`);
        // A fragment shader's normalize() of a varying: allowed only behind a length test on the same line.
        if (/(?<![\w.])normalize\(v[A-Z]/.test(line) && !/length\(/.test(line)) offenders.push(`${name}:${i + 1} normalize`);
      });
    }
    expect(offenders).toEqual([]);
  });

  it('the guard before the bloom lets through only finite, non-negative values up to its ceiling', () => {
    expect(SCENE_CEILING).toBeGreaterThanOrEqual(64);
    expect(SCENE_CEILING).toBeLessThan(65504);
    // Written three ways, since a compiler may fold any one: constant-first max and min, and a self-equality test.
    expect(SCENE_GUARD).toMatch(/max\(0\.0, x\)/);
    expect(SCENE_GUARD).toMatch(new RegExp(`min\\(${SCENE_CEILING.toFixed(1)}, x\\)`));
    expect(SCENE_GUARD).toMatch(/x == x \? x : 0\.0/);
  });

  it('no model has a normal of no length or a coordinate that is not a number', () => {
    const bad: string[] = [];
    const n = new THREE.Vector3();
    for (const id of Object.keys(SHIP_CLASSES)) {
      if (!hasModel(id)) continue;
      getShipTemplate(id).group.traverse((object) => {
        const mesh = object as THREE.Mesh<THREE.BufferGeometry>;
        if (!mesh.isMesh) return;
        const normal = mesh.geometry.getAttribute('normal'), position = mesh.geometry.getAttribute('position');
        if (!normal) { bad.push(`${id}/${mesh.name}: no normals`); return; }
        let zero = 0, wild = 0;
        for (let i = 0; i < normal.count; i++) {
          const l = n.fromBufferAttribute(normal, i).length();
          if (!Number.isFinite(l) || !Number.isFinite(position.getX(i) + position.getY(i) + position.getZ(i))) wild++;
          else if (l < 0.5) zero++;
        }
        if (zero || wild) bad.push(`${id}/${mesh.name}: ${zero} normals of no length, ${wild} not numbers, of ${normal.count}`);
      });
    }
    expect(bad).toEqual([]);
  });
});
