// The built reference lives in baseline/. Supply --previous to include
// previous/ on this same machine. Copy the same worker-pace.mjs into all
// checkouts before comparing them. No rendering, HUD, or wall-clock pacing.
import { execFileSync } from 'node:child_process';
import { writeFileSync } from 'node:fs';
import assert from 'node:assert/strict';

const group = process.argv[2] ?? 'all';
assert.ok(['all', 'opening', 'sustained'].includes(group));
const trees = process.argv.includes('--previous') ? ['baseline', 'previous', 'candidate'] : ['baseline', 'candidate'];
// Use the longer fight to time the dense second half independently.
// Two reversed trials keep the 60 s workload at the same total tick count.
const minute = process.argv.includes('--minute');
const traces = [], report = [];
const median = values => {
  const a = [...values].sort((a, b) => a - b);
  return (a[(a.length - 1) >> 1] + a[a.length >> 1]) / 2;
};
const round = value => +value.toFixed(3);
for (const [label, ticks, four, rounds] of [
  ['12,351 opening', 120, true, 4], ['4,096 control', 360, false, 4],
  ['12,351 sustained', minute ? 1200 : 600, true, minute ? 2 : 4],
]) {
  if (group !== 'all' && (ticks >= 600 ? 'sustained' : 'opening') !== group) continue;
  let expected;
  const runs = Object.fromEntries(trees.map(key => [key, []]));
  for (let i = 0; i < rounds; i++) {
    for (const key of (i % 2 ? [...trees].reverse() : trees)) {
      const result = JSON.parse(execFileSync(process.execPath,
        ['scripts/worker-pace.mjs','dist',String(ticks), ...(four ? ['--four-fleets'] : [])],
        { cwd: key === 'candidate' ? '.' : key, encoding: 'utf8', stdio: ['ignore','pipe','inherit'] }));
      const { host, seed, layout, rules, byFleet, startingDistanceKm, snapshots, events, fired, aliveAtEnd } = result;
      const check = { host, seed, layout, rules, byFleet, startingDistanceKm, snapshots, events, fired, aliveAtEnd };
      expected ??= check;
      assert.deepStrictEqual(check, expected, 'Mismatched runs ' + label);
      assert.equal(snapshots, ticks);
      assert.equal(result.secondHalf.ticks, ticks / 2);
      assert.ok(result.secondHalf.wallMs > 0 && result.secondHalf.wallMs <= result.wallMs);
      assert.ok(result.snapshotBufferBytes >= result.snapshotArrayBytes);
      traces.push({ label, key, result });
      runs[key].push(result);
      console.log(label, i + 1, key, result.wallMs, 'ms', result.pace, 'x', events, 'events');
      writeFileSync('worker-traces.json', JSON.stringify(traces, null, 2));
    }
  }
  const stats = rows => {
    const m = fn => round(median(rows.map(fn)));
    const wallMs = m(x => x.wallMs);
    const firstHalfMs = m(x => x.wallMs - x.secondHalf.wallMs);
    const secondHalfMs = m(x => x.secondHalf.wallMs);
    return { wallMs, firstHalfMs, firstHalfPace: round(ticks * 25 / firstHalfMs), secondHalfMs, secondHalfPace: round(ticks * 25 / secondHalfMs), pace: round(ticks * 50 / wallMs), p95Ms: m(x => x.roundTrip.p95Ms),
      mirrorMeanMs: m(x => x.mirrorAndRequest.meanMs),
      bufferKiB: m(x => x.snapshotBufferBytes / (1024 * ticks)),
      activeKiB: m(x => x.snapshotArrayBytes / (1024 * ticks)) };
  };
  const baseline = stats(runs.baseline), candidate = stats(runs.candidate);
  const row = { label, rounds, baseline, candidate, timeSavedPct: round(100 * (1 - candidate.wallMs / baseline.wallMs)) };
  if (runs.previous) {
    row.previous = stats(runs.previous);
    row.sincePreviousPct = round(100 * (1 - candidate.wallMs / row.previous.wallMs));
    row.secondHalfSincePreviousPct = round(100 * (1 - candidate.secondHalfMs / row.previous.secondHalfMs));
  }
  console.log('Summary', JSON.stringify(row));
  report.push(row);
  writeFileSync('worker-report.json', JSON.stringify(report, null, 2));
}
