// Compare worker-visible snapshots and the complete event sequence from
// Eclipse 02 against this build. Run from the candidate checkout.
// node scripts/eclipse-replay.mjs ../reference --minute --reserves
import assert from 'node:assert/strict';
import { build } from 'esbuild';
import { createHash } from 'node:crypto';
import { mkdtemp, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

const temp = await mkdtemp(join(tmpdir(), 'apex-replay-'));
async function engine(root, id) {
  const outfile = join(temp, id + '.mjs');
  await build({
    stdin: { resolveDir: root, contents: `
      export { BattleSimulation } from './src/simulation/battle';
      export { SnapshotEncoder } from './src/simulation/snapshot';
      export { withOculus, OCULUS_DEFAULT } from './src/scenarios/oculus';
      export { buildCustomBattle } from './src/scenarios';
      export * from './src/ui/screens/fleetSize';
      ${id === 'after' && process.argv.includes('--reserves') ? "export { buildApexOperation } from './src/scenarios/apexCampaign';" : ''}
    ` },
    tsconfig: join(root, 'tsconfig.json'), platform: 'node', format: 'esm',
    bundle: true, outfile,
  });
  return import(pathToFileURL(outfile).href);
}

function run(engine, ReferenceEncoder, config, ticks) {
  const sim = new engine.BattleSimulation(structuredClone(config));
  // Use a common wire format so every decoded value has the same layout.
  const encoder = new ReferenceEncoder(sim);
  const digests = [];
  let buffers;
  let stepMs = 0;
  for (let i = 0; i <= ticks; ++i) {
    if (i) {
      const t = performance.now();
      sim.step();
      stepMs += performance.now() - t;
    }
    assert.equal(sim.tick, i);
    const { ships, weapons, projectiles, missiles, flashes, details, streams, ...rest } = encoder.encode(buffers);
    const rows = [ships, weapons, projectiles, missiles, flashes, details, streams].filter(Boolean);
    const hash = createHash('sha256');
    hash.update(JSON.stringify(rest, (_, v) => v instanceof Map ? [...v] : v));
    hash.update(JSON.stringify(rows.map(a => a.length)));
    for (const a of rows) hash.update(a);
    buffers = rows.map(a => a.buffer);
    digests.push(hash.digest('hex'));
  }
  const history = createHash('sha256');
  for (const event of sim.events) history.update(JSON.stringify(event)).update('\n');
  return { digests, history: history.digest('hex'), events: sim.events.length, stepMs: Math.round(stepMs) };
}

try {
  const previous = await engine(resolve(process.argv[2] || '../reference'), 'before');
  const current = await engine(resolve('.'), 'after');
  const spec = current.fourFleetPreset();
  const custom = spec => current.withOculus(current.buildCustomBattle(spec), current.OCULUS_DEFAULT);
  const deploymentTicks = process.argv.includes('--minute') ? 1200
    : process.argv.includes('--sustained') ? 600 : 120;
  const cases = [
    ['Armada', custom(current.fleetPreset(spec, 2048)), 300],
    ['Four fleets', custom(spec), deploymentTicks],
  ];
  if (process.argv.includes('--reserves')) {
    // Compress the wait for late fleets in the test fixture only. Exercise
    // roster growth, launches and FTL arrivals without a long idle prelude.
    const operation = current.buildApexOperation('second-earth', 95);
    for (const fleet of operation.fleets) if (fleet.arrivalTime) fleet.arrivalTime = fleet.side === 'A' ? 1 : 2;
    cases.push(['Second Earth (early reserves)', operation, 100]);
  }
  for (const [name, config, ticks] of cases) {
    const before = run(previous, previous.SnapshotEncoder, config, ticks);
    const after = run(current, previous.SnapshotEncoder, config, ticks);
    for (const [tick, digest] of before.digests.entries()) {
      assert.equal(after.digests[tick], digest, name + ' diverged at tick ' + tick);
    }
    assert.equal(before.events,after.events);
    assert.equal(before.history,after.history,name+' event mismatch');
    console.log(name, JSON.stringify({ ticks, history:after.history, events: after.events, identicalSnapshots: ticks + 1,
      baselineStepMs: before.stepMs, currentStepMs: after.stepMs }));
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
