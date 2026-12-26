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
  'src/scenarios/index.ts': '766d45db13935468e2d44fba4c933b559c1bfabcf2ff9fcee8674a8949a712ff',
  'src/simulation/ai.ts': '366345591c75afd2d7eb60d275367859b6d238f596a5fb5feb08b1d917676172',
  'src/simulation/command.ts': '6f091abe7f54d787798fd274a9dae804c6544e0dfc6a0247c61c7d186afc5e86',
  'src/simulation/commandCalls.ts': '00f814569ead4c8e5d8f3068e49b32c32b84cf81bd1e54dbbb352db4ab98f9a5',
  'src/simulation/battle.ts': 'f54629978330493c365dfe867bf791686b5b9134290589aa141ae55de149ce74',
  'src/simulation/battleLike.ts': '9ba24dd4c95ac88ad53313197a0561d5332c7e32fc77827f0138cf24b9166108',
  'src/simulation/remoteBattle.ts': '7ad1779d4840f23a9e495c6bfd50fdee9a60fcd3d14db111b8c921b8b3e0dd73',
  'src/simulation/simWorkerCore.ts': '596302d0f97321a8c4d5d3857dee039971a19d66d89098f48ec33847315a25b9',
  'src/simulation/defence.ts': 'c007c92f26aa32e37bb3756748e4e015525e3aa49e4cea816fe3c5e774efab73',
  'src/simulation/separation.ts': 'c439a8053cdb2cd3183705b1273f07b567fd0666060b570180f25ca62bf76175',
  'src/simulation/types.ts': '65cf51bf4513cae1a1552e3b54ed3c19ce2b47ace8915e4a3dba144a79c49e92',
  'src/simulation/missileField.ts': 'a4b301248ebd1105e8daf7f7f1cd2e7024a154356e2d53193c9b9ac833200e1e',
  'src/data/allianceExpansion.ts': '4dbec0a7f7bc4b9963e23661eec89ccd9fe2b883c1dc0cce5a5c4d67a01ed25d',
  'src/rendering/refit/naval.ts': 'f0d277ccc99f5d7a44ffe593c90743929d671bcda8e8241c7a9b3dc6a5b5ae31',
  'src/rendering/refit/skin.ts': '438f7a5158a39e953e484eb76f845e7abc26ccdfeef01d2ef9075e6bdb1d87fb',
  'src/rendering/ships/allianceExpansion.ts': '1345942d7809e8d1dd04f2a1f833a0b788551dcc67aca65fc0730f2c2223d28d',
  'src/simulation/engagementRange.ts': '067af919144b07032e25b8860b5b78d9ca1a6863a4af23f058491509af5304ea',
  'src/simulation/surface.ts': '7fac30f4ca57c28c78701b0fff41096cdd5a6fbad67292468e1f6b3f050a4852',
  'src/scenarios/approaches.ts': '92e325e9b963755591d4ffc88d332511cb9dc26115b524955c106a542ecd14f3',
  'src/scenarios/theatre.ts': '5132de4b0e46bbf51254c750e60034c0a925900539654b2722b2d9c6e4be9b06',
  'src/simulation/reaperDoctrine.ts': '8abf85fc9872075ea0ecc29527e8e018ca9ed98c737254679a9e921a6324a09e',
  'src/simulation/damage.ts': 'b1d4a3163578a699f4900a583a3f2e373c6f5a8524259852b9aacfb6d725fc4c',
  'src/simulation/fireControl.ts': 'ba82542183c77f7adde001cca7de5c70c22592f812a20573f0f7a4ec3bf63e6b',
  'src/simulation/fireDiscipline.ts': 'b232873a9eca8b3041eb94db3b24ef2988f9752d47a8d80d3ec5b3e77a1ef429',
  'src/simulation/volleys.ts': 'a2abc3fa390f98d7cd69e52d20a37fcfa7f021465423b2f663d2452fee795b1f',
};
assert.equal(manifest.files['src/simulation/damage.ts'],'56c22fedef325c4fe1bbb1c2d220927b7290e85f5ecefbea9dd0be7dfe6faf34');
assert.equal(manifest.files['src/simulation/fireControl.ts'],'9cb612c9b482db59b55fa2e5dda31a70347a79f463c7df53ddf19f2c75f5699f');
assert.equal(manifest.files['src/simulation/volleys.ts'],'adb262e83d2f562346d345a11d5528c470e43b071f268cf49485c9efd07b104a');
assert.equal(manifest.files['src/scenarios/theatre.ts'],'00db05564819fded0fa6c7be7d882e1de0db578a1b62c649e019ec10202a8fd7');
assert.equal(manifest.files['src/simulation/reaperDoctrine.ts'],'748ce003aa48fce8d03246236921c42bcb8c8f328eef2776767f9d3a883f594a');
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
