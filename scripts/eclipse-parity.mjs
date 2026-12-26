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
  'src/scenarios/index.ts': '4472f1cf15ea724fe4e40414210c82087d06098bfc8b906c092d9262f77ffc0e',
  'src/simulation/ai.ts': 'e20450d8d2cd28686218cdc487966204b6b861e3a55578bde4afa941a6b1f40a',
  'src/simulation/command.ts': 'c9dc7a3943e36a50ad66bd648e52e1b986a040d7be108672fe2d45d524e3f0b0',
  'src/simulation/commandCalls.ts': '00f814569ead4c8e5d8f3068e49b32c32b84cf81bd1e54dbbb352db4ab98f9a5',
  'src/simulation/battle.ts': '0de6cf331274a99996afeb0fa12cb2d1dc4867878c9216da56c686d3b749ba18',
  'src/simulation/battleLike.ts': '9ba24dd4c95ac88ad53313197a0561d5332c7e32fc77827f0138cf24b9166108',
  'src/simulation/remoteBattle.ts': '7ad1779d4840f23a9e495c6bfd50fdee9a60fcd3d14db111b8c921b8b3e0dd73',
  'src/simulation/simWorkerCore.ts': '596302d0f97321a8c4d5d3857dee039971a19d66d89098f48ec33847315a25b9',
  'src/simulation/defence.ts': 'f3ce05ed710bd213a840f4da1b4c2958821bd2fc184c02f783e4a8551e04f50e',
  'src/simulation/separation.ts': 'c439a8053cdb2cd3183705b1273f07b567fd0666060b570180f25ca62bf76175',
  'src/simulation/types.ts': 'a7638eb2f22e674f1b1df244c1829f38931774ab9d90c1e55f2b8ff5ab96713e',
  'src/simulation/missileField.ts': 'a4b301248ebd1105e8daf7f7f1cd2e7024a154356e2d53193c9b9ac833200e1e',
  'src/data/allianceExpansion.ts': '8c071d85b42025386c5dcfcf18968273f9d1eba656ec0e89c63c968d044ce79f',
  'src/rendering/refit/naval.ts': 'f0d277ccc99f5d7a44ffe593c90743929d671bcda8e8241c7a9b3dc6a5b5ae31',
  'src/rendering/refit/skin.ts': '438f7a5158a39e953e484eb76f845e7abc26ccdfeef01d2ef9075e6bdb1d87fb',
  'src/rendering/ships/allianceExpansion.ts': 'd79f079073f3884ef7c7cdb7375e831fee2bf6eb7ba9aa53d592396ca1d9b747',
  'src/simulation/engagementRange.ts': '067af919144b07032e25b8860b5b78d9ca1a6863a4af23f058491509af5304ea',
  'src/simulation/surface.ts': '7fac30f4ca57c28c78701b0fff41096cdd5a6fbad67292468e1f6b3f050a4852',
};
assert.equal(manifest.files['src/data/allianceExpansion.ts'],'695799f769c11bd71fafa43ecef0491f088cf0ac2e0ffd821b749d62e57dda4e');
assert.equal(manifest.files['src/rendering/refit/naval.ts'],'f8a933d0cdfc00bb72299b201acfc6c71b092568b55b8beeeeea8207418f329c');
assert.equal(manifest.files['src/rendering/refit/skin.ts'],'f1046651d0550f98088aa3aa9304344beb6c5f553c94f8dfcc957f809cf0a4de');
assert.equal(manifest.files['src/rendering/ships/allianceExpansion.ts'],'3df974ed7f3b7d67d34b4198c4955356e69fc58a4c66908adeb51cf5d0fad558');
assert.equal(manifest.files['src/simulation/engagementRange.ts'],'d90cbce78d937d80040f51b39385efc22828f509c4ffd5801d07e84076c48133');
assert.equal(manifest.files['src/simulation/missileField.ts'],'01202a8248322bdf0ae52710ccebfa7609fd201278c8ad239e4430fce4f62c8f');
assert.equal(manifest.files['src/scenarios/index.ts'],'a810b6da82159f80e0ddecc89fb44c12fc640666da5531830031cdc700260141');
assert.equal(manifest.files['src/simulation/battle.ts'],'c33159dc4f2ef5cf285e37617f79dcabd8fd1fe13e93d78a08aaa17b37ff9af6');
assert.equal(manifest.files['src/simulation/defence.ts'],'786a27402fb8a748ff1fe85ae08f58591180af54627bf42c9beab1ad37028bf5');
assert.equal(manifest.files['src/simulation/separation.ts'],'1db0f014b0a48315f65152bba41794fd23900d7200c57ebed7fbfed60cdba2c5');
assert.equal(manifest.files['src/audio/battle.ts'],'b30ff2a9a769e82c6914572a7c7ba67d103dc1836de1b09928e3f3dbd427769c');
assert.equal(manifest.files['src/audio/engine.ts'],'ff199ee7e03323a108b4cf61f816a3d4d6fc1870813aa47c11e935b06885f7d8');
assert.deepStrictEqual(inventory,{...manifest.files,...reviewed});
console.log('Verified '+names.length+' files against Atlas '+from+' and '+Object.keys(reviewed).length+' Eclipse revision(s).');
