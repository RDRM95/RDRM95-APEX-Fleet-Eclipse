// Measure exactly what changed between Convergence Build 8 and the current
// checkout. Only visible vertices, at rest, transformed into the ship frame.
// Comparing triangle streams catches reordering too, so this is a scope
// inventory. It cannot assess artistic quality or time a frame.
import { build } from 'esbuild';
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { writeFile } from 'node:fs/promises';
import { strict as assert } from 'node:assert';

const root = fileURLToPath(new URL('..', import.meta.url));
const baseline = resolve(root, process.argv[2] || '../convergence');
const base = '62e77b768de9783358755e110c4484f3d6a2386a';
const git = (...args) => execFileSync('git', ['--no-optional-locks', '-C', baseline, ...args], { encoding: 'utf8' }).trim();
assert.equal(git('rev-parse', 'HEAD'), base, 'Baseline must be Convergence Build 8');
assert.equal(git('status', '--porcelain', '--', 'src', 'tsconfig.json'), '', 'Use a clean Build 8 worktree');

async function inspect(source) {
  // Use separate registries and resolve aliases against each source tree.
  const { outputFiles } = await build({
    absWorkingDir: source, tsconfig: resolve(source, 'tsconfig.json'), nodePaths: [resolve(root, 'node_modules')],
    write: false, bundle: true, platform: 'node', format: 'esm', target: 'node22',
    stdin: { resolveDir: source, contents: `
      import { createHash } from 'node:crypto';
      import { Vector3 } from 'three';
      import { SHIP_CLASS_LIST } from './src/data/ships';
      import { instantiateShip } from './src/rendering/ships';
      import { createRefit } from './src/rendering/refit';
      function stream(group) {
        const hash = createHash('sha256');
        let triangles = 0;
        const v = new Vector3();
        group.traverseVisible(part => {
          if (!part.isMesh) return;
          const g = part.geometry, pos = g.getAttribute('position');
          const count = g.index?.count ?? pos.count;
          const points = new Float32Array(count*3);
          for (let i = 0; i < count; i++) {
            v.fromBufferAttribute(pos, g.index ? g.index.getX(i) : i)
              .applyMatrix4(part.matrixWorld).toArray(points, i*3);
          }
          hash.update(points);
          triangles += count/3;
        });
        return { triangles, hash: hash.digest('hex') };
      }
      export default SHIP_CLASS_LIST.map(({ id, lengthM }) => {
        const ship = instantiateShip(id);
        ship.group.updateMatrixWorld(true);
        const hull = stream(ship.group);
        const overlay = createRefit(id);
        ship.group.add(overlay);
        ship.group.updateMatrixWorld(true);
        return { id, length: lengthM.value, hull, overlay: stream(overlay) };
      });
    ` },
  });
  const module = await import('data:text/javascript;base64,' + Buffer.from(outputFiles[0].contents).toString('base64'));
  return module.default;
}
const before = await inspect(baseline);
const after = await inspect(root);
const additions = ['cerberus_klendagon', 'sovereign'];
const previous = new Map(before.map(row => [row.id, row]));
assert.deepEqual(after.filter(row => !previous.has(row.id)).map(row => row.id).sort(), additions);
assert.deepEqual(after.filter(row => previous.has(row.id)).map(row => [row.id, row.length]).sort(),
  before.map(row => [row.id, row.length]).sort());
let hulls = 0, details = 0;
const rows = after.map(({id, length, hull, overlay}) => {
  const a = previous.get(id);
  if (!a) return '| ' + ['`' + id + '`', length, 'New', '—', hull.triangles, overlay.triangles].join(' | ') + ' |';
  const change = hull.hash !== a.hull.hash ? 'Hull' : overlay.hash !== a.overlay.hash ? 'Fittings' : 'Unchanged';
  if (change === 'Hull') hulls++;
  if (change === 'Fittings') details++;
  return '| ' + [`\`${id}\``, length, change, a.hull.triangles, hull.triangles, overlay.triangles].join(' | ') + ' |';
});
const summary = `Atlas fields ${rows.length} classes, including the new Sovereign and Project Klendagon. Of the ${before.length} shared classes, ${hulls} base hulls have different triangle data, ${details} more have revised close fittings alone and ${before.length - hulls - details} retain their geometry. All shared catalogue lengths match Build 8.`;
console.log(summary);
await writeFile(resolve(root, 'docs/atlas/roster.md'), [
  '# Atlas ship inventory', '', summary, '',
  'The check compares visible triangle positions in ship space, including the neutral pose of articulated parts. A small attachment change or reordered triangles also counts. A material change alone does not. The last column is added only when the camera draws close details. The fleet renderer uses several levels of detail, so these counts cannot predict frame rate.', '',
  'Reproduce with `node scripts/atlas-roster.mjs ../convergence` using a clean worktree of [Build 8](https://github.com/RDRM95/APEX-Fleet-NextGen/tree/' + base + ').', '',
  '| Class | Length (m) | Changed geometry | Build 8 triangles | Atlas triangles | Extra close triangles |',
  '|---|---:|---|---:|---:|---:|', ...rows, '',
].join('\n'));
