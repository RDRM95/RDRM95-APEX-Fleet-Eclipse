// The selected source and test trees at 0fd2f9b were checked against
// RDRM95/reaperwarCodexBuild@edd906838759c17e68e02791430a5a91085547ba.
import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'

// Accept Windows checkouts while retaining every other whitespace difference.
const read = relative => readFileSync(new URL(relative, import.meta.url), 'utf8').replaceAll('\r\n', '\n')
const hash = content => createHash('sha256').update(content).digest('hex')
const manifest = read('./parity.sha256')
if (hash(manifest) !== '04ec405d62a82a36e5a1ad4505895e509c779f11721a0868169f8a181ac14b1f') {
  throw new Error('The original parity manifest changed. Restore scripts/parity.sha256 before checking the remaster.')
}

const entries = manifest.trimEnd().split('\n')
// The upstream manifest remains intact. Pin each deliberate simulation
// revision independently, including the worker clock and spatial changes.
// Both further edits and a silent reversion to the baseline must fail.
const revised = new Map([
  ['src/simulation/ai.ts', '6eccfd905c3ba6eb3001cfda27c4f1e1db5710bb324a4a34a972cd576f4e91f2'],
  ['src/simulation/battle.ts', 'c33159dc4f2ef5cf285e37617f79dcabd8fd1fe13e93d78a08aaa17b37ff9af6'],
  ['src/simulation/fireControl.ts', '9cb612c9b482db59b55fa2e5dda31a70347a79f463c7df53ddf19f2c75f5699f'],
  ['src/simulation/projectileBroadphase.ts', '428b7f80632393f15d16182bb922177de78d1a22825f4fd6375b3b04bc2dc52d'],
  ['src/simulation/remoteBattle.ts', 'fc47dd1cfac30e9d7ac5bcddad0ed1cd55118e9bdf50403abf21d706f11ed105'],
  ['src/simulation/separation.ts', '1db0f014b0a48315f65152bba41794fd23900d7200c57ebed7fbfed60cdba2c5'],
  ['src/simulation/simWorker.ts', '14c47c2b999303ce2edc9a4cf4de243a076fefe081330852b2af287e04fc55ea'],
  ['src/simulation/simWorkerCore.ts', '1d136394aa255a7e00d4953dc5d9b2b7f4566315278cde6cb1ced248e5508562'],
  ['src/simulation/snapshot.ts', '32dd6bf090dba8f5ebe5b1357a864767e78dc449e4fa749fa1abf992cada5515'],
  ['src/simulation/weaponTargetField.ts', '113c5fc29b67b2e14a314be1993d0f71c42357762e723c1706bbe3785294ea41'],
])
// Changes to the crossover catalogue, roster, mission registration and callsigns.
const convergence = new Map([
  ['src/data/crossover.ts', '3de518da44cf60286ad7fc462e0f6c54efe054d2821bc131fcd20ea574fbe545'],
  ['src/data/factions.ts', '290cac00e41be4a612bbbec2a65b07ac90e8fd6cb6cea736f0bb071a06fb28ea'],
  ['src/data/types.ts', '5be894dd82398d755c4d24d6e183bf67ee4eef8333ec5842789dddc2c18f6578'],
  ['src/rendering/ships/index.ts', '26c5fe536bee0deb069a2d929e5197b0a1fd604a6dd7d870f759e666198c5219'],
  ['src/scenarios/index.ts', 'a810b6da82159f80e0ddecc89fb44c12fc640666da5531830031cdc700260141'],
  ['src/simulation/shipNames.ts', 'ae35a0cbcd3a9ae754f3f30109a3b97266ba1dd92a0ea52d54e08b9762126fa5'],
  ['src/timelines/presets.ts', 'a4e12f29c68e9a74330cb39e7b793d81891e65277d56b282236a484b4e2f3073'],
  ['tests/crossover-catalogue.test.ts', '3e7f147e07a2e27944a9b6791bddde6860444663ed1926e190b43b1f1df1a625'],
  ['tests/faction-theme.test.ts', '9934e773eed0db0437868402ed9611fe1c95bdeec61e451b5b07a690a9177cb6'],
])
// Atlas also changes geometry, fleet rendering, deployment, seed controls and tests.
const atlas = new Map([
  ['tests/helpers/separationReference.ts', 'dfce05fe941e15de67da00472ec9f2d732fba2144871851470895f96bcdf7675'],
  ['tests/altitude-lanes.test.ts', '9b58dffec5eb7b93f3f7e019ce48868007d565bfdd56c7cd0899fbed72feddca'],
  ['tests/alliance-expansion.test.ts', '2681804e0b9370273763f0da48ad6aabe215f0529acdd5560e3d0907c1c71ea6'],
  ['tests/formations.test.ts', '3412bcee3d5eef48285406bb7cf5c42f66138df8873b6bcbddcb5d9c13789c84'],
  ['src/simulation/results.ts', '66f7b6f7be174d90af3d94d817c61bc5311842949e59a9627e37179fb881ca6c'],
  ['src/simulation/manoeuvre.ts', 'b995520448758ee8063c4e83d50d1743841a1bd8f654588e116d0e3a9872558a'],
  ['src/simulation/carrierBays.ts', '6d07358383619501e64be95bbd9813eb58084a598f7eb26abe6f4db9c5e42735'],
  ['src/scenarios/auLibrary.ts', 'f6a04a15913fc38fe0b276d55d429e89a18b500cad3b451da3caec74c647de89'],
  ['src/data/haloCovenant.ts', '49f31631d93c0c79523d13787611dbb7e46710fb2d41107b02af3820a21c018b'],
  ['tests/moving-director.test.ts', '2605ebf501aa5450ecfe0ef3bd7694762f931e6de5c110c031b83f59d58a41da'],
  ['tests/halo-unsc.test.ts', '941a4bbafb2ea14335de0c2d06bd69b2bc3359af0335ebf30ad48ef01808c0a2'],
  ['e2e/theatre.spec.ts', '9a7906d59e28f37dc0e44f4a8cd2982981e9a619de6c4710d6c77c658ddfca5e'],
  ['e2e/visual-polish.spec.ts', '5b074f419caff6c29c52be05ede1443a18be22f9274ff556bf1c8e99ea2f1b18'],
  ['tests/cockpit-ship-loss.test.ts', '8d6235048ddf0945495c125b19325e0aedb58dc95a180b1be1c75f40de838d56'],
  ['tests/cockpit-chase.test.ts', '82c59e743b36369d1693fb7b4bf6e58ca31c929a56693759c765744e0f54512b'],
  ['e2e/clean-interface.spec.ts', '8bca5e6b350bcee224cdf91441832abbd46468486f3b098071259ba36b22b185'],
  ['src/simulation/motion.ts', '8752261acf801c8f4b8487f929d9e882887d36655b0cafffbfaa3cbb3c2c1b1e'],
  ['src/rendering/ships/cerberus.ts', 'f7aab9ddedbc7b5fb62b19f1a57929bd56f5a62e715927c66655c069edc41d1e'],
  ['src/rendering/ships/alliance.ts', '56b2ff4c232a5f50ef869abec78e7d3d1e170e68d957a224f150eb19ab2b4d95'],
  ['src/campaign/engine.ts', 'd6c43b99adaab7ec27b6f0fb8063f5b5379cfb305c5af8eb491ddeb70ca9153c'],
  // Preserve both the 400-second attrition verdict and the later end by elimination.
  ['tests/nuclear-battery.test.ts', 'c51bc50d74652efdd346ec7737f2595e8c98e9539a46837686bb9c2b8305d212'],
  ['tests/visual-weight.test.ts', 'df33208d23e98d5ddd26198091bb121a67484094b3ec646ef5b5daa55e4c4839'],
  ['tests/snapshot-mirror.test.ts', 'd7661aa62776a337e16c06a6ec4dfbe87ea1c7cd1dc7095e13cffe836eeb8389'],
  ['tests/ship-reference.test.ts', '6b16d011c91cc0de08ae6cddfd675a79484cbb6038f744acb485732d62e26ce5'],
  ['tests/reaper-carapace.test.ts', '359ce0bbe5587e74fa4b763011aa4ad5465999fb6261031c2fcb419eef6fb766'],
  ['tests/reaper-capital-barrier.test.ts', '9d6593478f4ed8a0b7f1e9672890da43061104c6e1e38ad5514cdf7a98604ad1'],
  ['tests/opening-volley.test.ts', '282c2f9564365f789a95ae1682b8a8c0dd59267ba08a89266811a042c6655cbd'],
  ['tests/fighter-wings.test.ts', 'c7559ede81145c773c2cf8c60893b8db4f2d41816f2d88ab92bfab8d46adaa75'],
  ['tests/destruction.test.ts', 'f848fb0c902e8d1ade6db1f313d70d0ef397c8e6fd25d43482746bf1d25c9d68'],
  ['tests/damage.test.ts', '8fe42b14473d124fa0bf102d4f435e42cf7c1b409803a44db2975a2e6955f8c6'],
  ['tests/custom.test.ts', '40d53b7e48a7854e429a4a44f9c0185fb665f300f56c1484383e5206bc8d71e9'],
  ['tests/combat-engagement.test.ts', 'f771159ff8ff47b9c61300943c9e71f8f93e163ede58b421709ba347dbc9a863'],
  ['tests/cerberus-expansion.test.ts', '2a0b2d63bd1db1c209c2302cc74b4347ce89dd66b9dde05c7183afee9d7f68a1'],
  ['src/timelines/rules.ts', 'bcd73bf2fc12d9c56211ddde8ba2ffb859b7c6a85bdf66cf4f2b1433eecd0974'],
  ['src/simulation/quickBattle.ts', 'd2d7f8cb17880ed58d0b09fee4963d0aae8fe85209d04f8290b9b34ce67c3876'],
  ['src/simulation/impactGeometry.ts', 'd64ab093e75b1a4a35b1bbf1b3da69b69839df130f682f4415efa8d84f9556fc'],
  ['src/simulation/damage.ts', '56c22fedef325c4fe1bbb1c2d220927b7290e85f5ecefbea9dd0be7dfe6faf34'],
  ['src/simulation/battleLike.ts', '30d8acd584fd55f0ae2aa888e949d23e70b3e95d6c2243725757abb651e0d128'],
  ['src/references/shipQA.ts', 'a1fa73e05233995d73ae52eb8509604497a0a4bc83fa3a69fa145602d44c8950'],
  ['src/references/ShipReferenceRegistry.ts', '69d19de1994de6f273aef2e30c8a00dcb661109fc4e0a3e02ce7788518d662a2'],
  ['src/references/ShipReferenceInspector.ts', '312fdf60a593cf4f7afa3fc5ae19a361a3cadf1cc93400796af17b614b46033e'],
  ['src/data/weapons.ts', '4a8d2b2d3e474025f6d32ec3c9fd422fb2d1df6bc3ca13f9a1ae270fc68e1dae'],
  ['src/data/ships.ts', '2f7cc7c8c14846a28414fc5d5174cefe42bff2caa4cb4bf63c6e26e0c37cc79d'],
  ['src/data/cerberusExpansion.ts', 'b398704d0ad7bfc611d85e0c74111fcc89ecd6c624a0c4072458a95a2a6978a0'],
  ['src/codex/entries.ts', 'a9590c90ecf45023f5831ad37e32a2abcf6ddc72026944b1a1d8305405ad0e8e'],
  ['e2e/game.spec.ts', 'dd6d16106d68c0469f41f19d47c81839ad82430506cfa432530dfe7c1ee87201'],
  ['src/core/rng.ts', 'f72f7996c52eabb76883f4e3d31805c357224be9b386d40efbc8acf2f56712f8'],
  ['src/rendering/ships/asari.ts', '0dbb7e227761a92f42320036f24d072ea918589339e6817042cebf700ae89fcd'],
  ['src/rendering/ships/auHumanity.ts', '36052c77cce56ac114dae9a05d6759209236bde1277edb01202ab42764029753'],
  ['src/rendering/ships/crossover.ts', 'bddc2ce8740ea41a2b7da79c0b5ecbd123d2863f90b3626cca2873ce0cf535bb'],
  ['src/rendering/ships/expansion.ts', 'fd8053321d07b8850500e1c4d47382b9259263972b600b9816f3482806dd3f93'],
  ['src/rendering/ships/geth.ts', 'a2084d90226f6568fb2dd87af82caa37e207ab41e5b6eb0268a61df74a00d16c'],
  ['src/rendering/ships/halo.ts', '60f77e5c41775a20be8ec4080e94ed357d7078bb671f5acdd257769856baab9e'],
  ['src/rendering/ships/haloCovenant.ts', 'f095dea9cacbac09f90f5a5ce1ca9166a6651252833d69d1aad85c587929ec4b'],
  ['src/rendering/ships/haloUnsc.ts', '96ed836cd4da27f96ec0e86a7688ff50949945fdecc5ca0ef6f87b8b21b8fcc5'],
  ['src/rendering/ships/humanLine.ts', '148db16e0a7a60b9799a9de74a3692412e8c48fd1a03131efd35f0ad8ee45236'],
  ['src/rendering/ships/oculus.ts', '318802b4535a88ce4668692ca0d0c670387c9f6ce86b41fc09060c7018fcb60b'],
  ['src/rendering/ships/quarian.ts', '37fbdd46aff5254c2419b24aa8a865a97b370ea3a2cc77527130ebc98b8c45ed'],
  ['src/rendering/ships/reaper.ts', '6438bf46d7adab252a68f91a0bc556e3d1673fdeab25c8b709b7a743da0b0065'],
  ['src/rendering/ships/reaperAuxiliary.ts', '015d088f057da3a0bbf247960050a69f45480725ba308cb22231fba9e40810a2'],
  ['src/rendering/ships/salarian.ts', 'dc011331250c6bef52be9f74effbe80b8a168b0534044d9de2b7679ac059959c'],
  ['src/rendering/ships/turian.ts', 'cbc1cb5cf2a1b0e0bea3a587323ef6753a9628dc59753c4a0d7a21a4dd75066b'],
  ['src/simulation/constants.ts', '592e31c1c917f3d1caf2898d9a5988ea534b38c23bf0984cd130843cfa2dea98'],
  ['src/simulation/formations.ts', 'd8f39b825ffe66a660ebb5c1a150761fbdd9c8c2b0622c1b134221bc0b07b6ad'],
  ['src/simulation/types.ts', '46cf0fc92b92721768c1fc810b3b55826c0e4e19b312cfff614980ff2fcda426'],
  ['tests/alliance-hulls.test.ts', 'd2b7f83f47074b72714ef0a9b9632a008d208ff93706f77a13b0f76fd05a6a07'],
  ['tests/apex-dual-omaha.test.ts', '6c0c9e1f98a5d51ec4b5b865ae20376eb3cdaeb91f8e2861988866a5c758a243'],
  ['tests/breakup.test.ts', '5f6894a3dd7ccf7d52c8341d3f4ab1a83b58e7c0cdfd0e5e410ef4c2d0d96783'],
  ['tests/capital-hulls.test.ts', 'a3b46e50798d6e816e96995b1376514adea0cc8238a3ee95e3b4ac11c027b86a'],
  ['tests/hyper-dreadnought.test.ts', 'afd9f2e3e7d54a63421efdfde5caf97d8131b4566f75f3e4ab33e76935be8567'],
  ['tests/instanced-template-batch.test.ts', '422ab521e044b1cb349ca015bc71994f285f56f8e2133012ca27795b328ef428'],
  ['tests/new-ships-20261207.test.ts', '39be361b3541ab45bf8c3255f23bcc701c9b57609197defe31d9bf07ca047c5d'],
  ['tests/rng.test.ts', '029c0db16b417a56f7af66bd25596d77f89e3625a0e9c899ae5c7a0bff363a11'],
  ['tests/visual-models.test.ts', 'c40c1a7f46647e18067ec5e3a976fd7c567db8313f5510922d23fab7958e2e77'],
])
// Eclipse changes only the browser namespace in this tracked file.
// Keep the upstream manifest and Atlas revision table intact.
const eclipse = new Map([['src/core/storage.ts', 'cebe4ca44430a3ad4fc2541f1290bc4467d4176a845ae3f93ccfd5893ecb8825']])
// Retain every older source pin and check it against the Atlas manifest.
// Only an explicitly listed Eclipse replacement may supersede a pin.
const overrides = new Map([
  ['src/scenarios/index.ts', '766d45db13935468e2d44fba4c933b559c1bfabcf2ff9fcee8674a8949a712ff'],
  ['src/simulation/ai.ts', '366345591c75afd2d7eb60d275367859b6d238f596a5fb5feb08b1d917676172'],
  ['src/simulation/battle.ts', 'f54629978330493c365dfe867bf791686b5b9134290589aa141ae55de149ce74'],
  ['src/simulation/separation.ts', 'c439a8053cdb2cd3183705b1273f07b567fd0666060b570180f25ca62bf76175'],
  ['src/simulation/types.ts', '65cf51bf4513cae1a1552e3b54ed3c19ce2b47ace8915e4a3dba144a79c49e92'],
  ['src/simulation/battleLike.ts', '9ba24dd4c95ac88ad53313197a0561d5332c7e32fc77827f0138cf24b9166108'],
  ['src/simulation/remoteBattle.ts', '7ad1779d4840f23a9e495c6bfd50fdee9a60fcd3d14db111b8c921b8b3e0dd73'],
  ['src/simulation/simWorkerCore.ts', '596302d0f97321a8c4d5d3857dee039971a19d66d89098f48ec33847315a25b9'],
  ['src/data/allianceExpansion.ts', '4dbec0a7f7bc4b9963e23661eec89ccd9fe2b883c1dc0cce5a5c4d67a01ed25d'],
  ['src/rendering/ships/allianceExpansion.ts', '1345942d7809e8d1dd04f2a1f833a0b788551dcc67aca65fc0730f2c2223d28d'],
  ['src/scenarios/theatre.ts', '5132de4b0e46bbf51254c750e60034c0a925900539654b2722b2d9c6e4be9b06'],
  ['src/simulation/damage.ts', 'b1d4a3163578a699f4900a583a3f2e373c6f5a8524259852b9aacfb6d725fc4c'],
  ['src/simulation/fireControl.ts', 'ba82542183c77f7adde001cca7de5c70c22592f812a20573f0f7a4ec3bf63e6b'],
  ['src/simulation/volleys.ts', 'a2abc3fa390f98d7cd69e52d20a37fcfa7f021465423b2f663d2452fee795b1f'],
])
// Tests changed with Luna, the Teraton gun and localised Reaper damage: path, earlier pin, reviewed pin.
const reviewedTests = new Map([
  ['tests/nuclear-battery.test.ts', 'c51bc50d74652efdd346ec7737f2595e8c98e9539a46837686bb9c2b8305d212', 'b48eb9ca92b7dbff87b9d3846a0262cd1994466fcd8d706dabbf1ea696062b9a'],
  ['tests/engagement-3d.test.ts', '091b02dde32e2aa86d1a1c6b937e859006b7a21f233fd7bf53ac7cf49444ba52', '24b0c710cb04ef79437ccae453496a7539cf901dca3968ff52b720e1eb3f39e8'],
  ['tests/combat-engagement.test.ts', 'f771159ff8ff47b9c61300943c9e71f8f93e163ede58b421709ba347dbc9a863', '3d6884868acd51139bf3409e0104b51f551846ea973951b8ac8df773f4798e5f'],
  ['tests/carrier-station.test.ts', '143f128cfc0efb32e8823952ad2fdf5a86261a3876dd5c5b710d8e560158e171', '01e0d70daf769824d95f3d5b1dd0dd0ead9b4113b98f2c91715b9b0306f7e8b7'],
  ['tests/alliance-expansion.test.ts', '2681804e0b9370273763f0da48ad6aabe215f0529acdd5560e3d0907c1c71ea6', '44bcbaaebee26c6eec51a1d98a78756741c1907026d11ac5132e12f69416f246'],
  ['tests/artemis-rail.test.ts', '92ea4247bbb57c1f91243e6b2f7ca8f9cb64622cea598a4c3c25215e0ffb260e', 'f6c31d71282d9966195f197f51c707468deb599742eb0d0668d3f66fa1c7f753'],
  ['tests/damage-glow.test.ts', 'ee1a9e5e979800f2d7e80797c6548365c26bff58557708a6fa5e01ce93705144', '7bd35789d3eb4ee0984cc1f359fd19b601caf340cdac58247630f2dc60d14871'],
  ['tests/destruction.test.ts', 'f848fb0c902e8d1ade6db1f313d70d0ef397c8e6fd25d43482746bf1d25c9d68', 'ee1aeece931027747531b4d65a91722ce22b2eabb51fab696af683ebe9ab10f5'],
  ['tests/hyper-dreadnought.test.ts', 'afd9f2e3e7d54a63421efdfde5caf97d8131b4566f75f3e4ab33e76935be8567', '1261bdca536524daeff46dd1469ff2461f1f50d47a52f631ac3baa8686c1fc8d'],
].map(([path, from, to]) => [path, { from, to }]))
const origins = JSON.parse(read('./eclipse-atlas.json')).files
let replacements = 0
let checkedRevisions = 0
let failures = 0
for (const entry of entries) {
  const [expected, path] = entry.split('  ')
  try {
    const revision = revised.get(path) ?? convergence.get(path) ?? atlas.get(path) ?? eclipse.get(path)
    if (revision) checkedRevisions++
    const test = reviewedTests.get(path)
    const replacement = overrides.get(path) ?? test?.to
    if (replacement) {
      if ((test ? test.from : origins[path]) !== (revision ?? expected)) throw Error('Original pin mismatch at ' + path)
      replacements++
    }
    if (hash(read('../' + path)) === (replacement ?? revision ?? expected)) continue
    console.error('Changed', path)
  } catch (error) {
    console.error(error.code || 'Unreadable', path)
  }
  failures++
}

if (replacements !== overrides.size + reviewedTests.size) throw Error('Unknown Eclipse replacement')
if (checkedRevisions !== revised.size + convergence.size + atlas.size + eclipse.size) throw Error('A revision is missing from the original manifest.')
if (failures) {
  console.error(`${failures} of ${entries.length} tracked files failed verification.`)
  process.exitCode = 1
} else {
  console.log(`Verified ${entries.length - checkedRevisions} files identical to edd9068 with ${revised.size} pinned simulation revisions, ${convergence.size} Convergence revisions, ${atlas.size} Atlas revisions and one Eclipse storage namespace, with ${replacements} reviewed replacements.`)
}
