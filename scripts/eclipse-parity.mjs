/** Check the Atlas files plus individually pinned changes, including added or
 * missing files. The original parity checker separately covers older Codex. */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
const paths=['src/simulation','src/data','src/scenarios','src/timelines','src/campaign','src/civilization','src/rendering/ships','src/rendering/refit','src/codex','src/references','src/audio','src/system','src/director'];
const from='027a29e710bba846bbc48c001a36bec4be0eb0f7';
const signature=f=>createHash('sha256').update(readFileSync(f,'utf8').replaceAll('\r\n','\n')).digest('hex');
const inventory=Object.fromEntries(paths.flatMap(folder=>readdirSync(folder, { recursive:true, withFileTypes:true })
  .filter(f=>f.isFile()).map(f=>(f.parentPath+'/'+f.name).replaceAll('\\','/'))).sort().map(f=>[f,signature(f)]));
const names=Object.keys(inventory);
const manifest=JSON.parse(readFileSync('scripts/eclipse-atlas.json','utf8'));
assert.equal(manifest.source,from);
// Keep the Atlas source manifest intact. The Eclipse-only spatial lookup
// has separate order/tie tests and a byte-level replay against live Build 02.
const reviewed = {
  'src/simulation/missileField.ts': 'a4b301248ebd1105e8daf7f7f1cd2e7024a154356e2d53193c9b9ac833200e1e',
};
assert.equal(manifest.files['src/simulation/missileField.ts'],'01202a8248322bdf0ae52710ccebfa7609fd201278c8ad239e4430fce4f62c8f');
assert.deepStrictEqual(inventory,{...manifest.files,...reviewed});
console.log('Verified '+names.length+' files against Atlas '+from+' and '+Object.keys(reviewed).length+' Eclipse revision(s).');
