/** Assert all Atlas rule/data/model files are unchanged, including added or
 * missing files. The original parity checker separately covers older Codex. */
import { readFileSync, readdirSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';
import assert from 'node:assert/strict';
const paths=['src/simulation','src/data','src/scenarios','src/timelines','src/campaign','src/civilization','src/rendering/ships','src/rendering/refit','src/codex','src/references','src/audio'];
const from='bd80e28f052fd0bcf9b330e4af25bd63bc32d5a4';
const signature=f=>createHash('sha256').update(readFileSync(f,'utf8').replaceAll('\r\n','\n')).digest('hex');
const inventory=Object.fromEntries(paths.flatMap(folder=>readdirSync(folder, { recursive:true, withFileTypes:true })
  .filter(f=>f.isFile()).map(f=>(f.parentPath+'/'+f.name).replaceAll('\\','/'))).sort().map(f=>[f,signature(f)]));
const names=Object.keys(inventory);
const start='326792a';
if(process.argv.includes('--git')) {
  execFileSync('git',['diff','--exit-code',start,'--',...paths],{stdio:'inherit'});
}
const manifest=JSON.parse(readFileSync('scripts/eclipse-atlas.json','utf8'));
assert.equal(manifest.source,from);
assert.deepStrictEqual(inventory,manifest.files);
console.log('Matched '+names.length+' simulation, content, audio and hull files against Atlas '+from+'.');
