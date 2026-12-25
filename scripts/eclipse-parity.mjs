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
// Keep the Atlas source manifest intact. The additional lookups and optional
// orbital setup have dedicated tests plus a replay against live Build 02.
// The audio changes hand over existing streams and resume an interrupted
// context. Keep their original manifest pins as well as the tested revisions.
const reviewed = {
  'src/audio/battle.ts': 'f4da540e5ff0170db7ecc3c213d247fa7530acdf4858d817c86e7b30ad9c662c',
  'src/audio/engine.ts': '18c48efb5fa0b8b028014cf23d51d5c4aef7daa19fcf2d7a033ea3c15753555b',
  'src/scenarios/index.ts': '514ca6dfddaa45ce29db828804dc346612507b21a9edc4a95fd6ede8b2ec6e30',
  'src/simulation/ai.ts': 'e20450d8d2cd28686218cdc487966204b6b861e3a55578bde4afa941a6b1f40a',
  'src/simulation/command.ts': 'c8ea39e69df1ebc1d91c825b74dcdf6f93dad3a6d5942b19c13cc84209d71d75',
  'src/simulation/commandCalls.ts': '00f814569ead4c8e5d8f3068e49b32c32b84cf81bd1e54dbbb352db4ab98f9a5',
  'src/simulation/battle.ts': '477c4d9732316846b2e028f6cb49ad38683b4703644e9e8b51a24f84ce35e464',
  'src/simulation/battleLike.ts': '9ba24dd4c95ac88ad53313197a0561d5332c7e32fc77827f0138cf24b9166108',
  'src/simulation/remoteBattle.ts': '7ad1779d4840f23a9e495c6bfd50fdee9a60fcd3d14db111b8c921b8b3e0dd73',
  'src/simulation/simWorkerCore.ts': '596302d0f97321a8c4d5d3857dee039971a19d66d89098f48ec33847315a25b9',
  'src/simulation/defence.ts': 'da27fa0c1a98fdf6ec98c55673760bb759a7f3567e8c04ec88adf2b31efaaf04',
  'src/simulation/separation.ts': 'c439a8053cdb2cd3183705b1273f07b567fd0666060b570180f25ca62bf76175',
  'src/simulation/types.ts': 'a7638eb2f22e674f1b1df244c1829f38931774ab9d90c1e55f2b8ff5ab96713e',
  'src/simulation/missileField.ts': 'a4b301248ebd1105e8daf7f7f1cd2e7024a154356e2d53193c9b9ac833200e1e',
};
assert.equal(manifest.files['src/simulation/missileField.ts'],'01202a8248322bdf0ae52710ccebfa7609fd201278c8ad239e4430fce4f62c8f');
assert.equal(manifest.files['src/scenarios/index.ts'],'a810b6da82159f80e0ddecc89fb44c12fc640666da5531830031cdc700260141');
assert.equal(manifest.files['src/simulation/battle.ts'],'c33159dc4f2ef5cf285e37617f79dcabd8fd1fe13e93d78a08aaa17b37ff9af6');
assert.equal(manifest.files['src/simulation/defence.ts'],'786a27402fb8a748ff1fe85ae08f58591180af54627bf42c9beab1ad37028bf5');
assert.equal(manifest.files['src/simulation/separation.ts'],'1db0f014b0a48315f65152bba41794fd23900d7200c57ebed7fbfed60cdba2c5');
assert.equal(manifest.files['src/audio/battle.ts'],'b30ff2a9a769e82c6914572a7c7ba67d103dc1836de1b09928e3f3dbd427769c');
assert.equal(manifest.files['src/audio/engine.ts'],'ff199ee7e03323a108b4cf61f816a3d4d6fc1870813aa47c11e935b06885f7d8');
assert.deepStrictEqual(inventory,{...manifest.files,...reviewed});
console.log('Verified '+names.length+' files against Atlas '+from+' and '+Object.keys(reviewed).length+' Eclipse revision(s).');
