import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync, readdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import { createReport, diffReports, parseThreshold, validateReport } from '../src/index.js';
import { scenario } from './helpers.js';

const report = (...scenarios) => createReport({ network: 'testnet', scenarios });

test('flags a regression above the threshold', () => {
  const diff = diffReports(
    report(scenario('a', { cpuInsns: 1000 })),
    report(scenario('a', { cpuInsns: 1100 })),
    { maxIncreasePct: 5, metrics: ['cpuInsns'] },
  );
  assert.equal(diff.passed, false);
  assert.equal(diff.regressions.length, 1);
  assert.equal(diff.rows[0].status, 'regression');
  assert.equal(diff.rows[0].delta, 100);
  assert.ok(Math.abs(diff.rows[0].pct - 10) < 1e-9);
});

test('an increase within the threshold is allowed', () => {
  const diff = diffReports(
    report(scenario('a', { cpuInsns: 1000 })),
    report(scenario('a', { cpuInsns: 1040 })),
    { maxIncreasePct: 5, metrics: ['cpuInsns'] },
  );
  assert.equal(diff.passed, true);
  assert.equal(diff.rows[0].status, 'increased');
});

test('reports improvements and unchanged values', () => {
  const diff = diffReports(
    report(scenario('a', { cpuInsns: 1000 }), scenario('b', { cpuInsns: 500 })),
    report(scenario('a', { cpuInsns: 900 }), scenario('b', { cpuInsns: 500 })),
    { metrics: ['cpuInsns'] },
  );
  assert.deepEqual(diff.rows.map((r) => r.status), ['improved', 'unchanged']);
});

test('tracks added and removed scenarios without failing', () => {
  const diff = diffReports(report(scenario('old')), report(scenario('new')));
  assert.deepEqual(diff.added, ['new']);
  assert.deepEqual(diff.removed, ['old']);
  assert.equal(diff.passed, true);
});

test('a scenario that failed in head fails the diff', () => {
  const diff = diffReports(
    report(scenario('a')),
    report(scenario('a', { ok: false, error: 'boom', cpuInsns: null })),
  );
  assert.equal(diff.passed, false);
  assert.deepEqual(diff.failed, [{ name: 'a', error: 'boom' }]);
});

test('missing values are n/a and never regress', () => {
  const diff = diffReports(
    report(scenario('a', { memBytes: null })),
    report(scenario('a', { memBytes: 10 })),
    { metrics: ['memBytes'] },
  );
  assert.equal(diff.rows[0].status, 'n/a');
  assert.equal(diff.passed, true);
});

test('a metric going from zero to non-zero is a regression', () => {
  const diff = diffReports(
    report(scenario('a', { writeBytes: 0 })),
    report(scenario('a', { writeBytes: 8 })),
    { metrics: ['writeBytes'] },
  );
  assert.equal(diff.rows[0].status, 'regression');
  assert.equal(diff.rows[0].pct, null);
});

test('per-metric thresholds override the default and are echoed on each row', () => {
  const diff = diffReports(
    report(scenario('a', { cpuInsns: 100, minResourceFee: 100 })),
    report(scenario('a', { cpuInsns: 106, minResourceFee: 108 })),
    { maxIncreasePct: { default: 5, minResourceFee: 10 }, metrics: ['cpuInsns', 'minResourceFee'] },
  );
  assert.deepEqual(diff.rows.map(({ status, maxIncreasePct }) => [status, maxIncreasePct]), [
    ['regression', 5],
    ['increased', 10],
  ]);
  assert.equal(diff.passed, false);
});

test('invalid per-metric thresholds throw RangeError', () => {
  const base = report(scenario('a'));
  assert.throws(() => diffReports(base, base, { maxIncreasePct: -1 }), RangeError);
  assert.throws(() => diffReports(base, base, { maxIncreasePct: { default: 5, cpuInsns: NaN } }), RangeError);
  assert.throws(() => diffReports(base, base, { maxIncreasePct: { cpuInsns: 5 } }), RangeError);
});

test('minDelta suppresses small absolute increases, including from zero', () => {
  const diff = diffReports(
    report(scenario('small', { writeBytes: 8 }), scenario('zero', { writeBytes: 0 })),
    report(scenario('small', { writeBytes: 17 }), scenario('zero', { writeBytes: 9 })),
    { minDelta: 10, metrics: ['writeBytes'] },
  );
  assert.deepEqual(diff.rows.map((row) => row.status), ['increased', 'increased']);
  assert.equal(diff.passed, true);
});

test('minDelta defaults to zero and rejects invalid values', () => {
  const base = report(scenario('a', { writeBytes: 8 }));
  const head = report(scenario('a', { writeBytes: 9 }));
  assert.equal(diffReports(base, head, { metrics: ['writeBytes'] }).rows[0].status, 'regression');
  assert.throws(() => diffReports(base, head, { minDelta: -1 }), RangeError);
});

test('parseThreshold accepts 5, "5" and "5%" and rejects bad input', () => {
  assert.equal(parseThreshold(5), 5);
  assert.equal(parseThreshold('5'), 5);
  assert.equal(parseThreshold('2.5%'), 2.5);
  assert.throws(() => parseThreshold('abc'), RangeError);
  assert.throws(() => parseThreshold('-1%'), RangeError);
  assert.throws(() => parseThreshold(''), RangeError);
});

test('validateReport rejects unsupported versions and duplicate names', () => {
  assert.throws(() => validateReport({ version: 2, scenarios: [] }), RangeError);
  assert.throws(() => validateReport({ version: 1, scenarios: [{ name: 'a' }, { name: 'a' }] }), RangeError);
  assert.throws(() => validateReport({ version: 1, scenarios: [{}] }), TypeError);
  assert.throws(() => validateReport(null), TypeError);
});

test('every shipped JSON fixture is a valid report', () => {
  const fixtureDir = fileURLToPath(new URL('../../../fixtures/', import.meta.url));
  const fixtures = readdirSync(fixtureDir).filter((name) => name.endsWith('.json'));
  assert.ok(fixtures.length > 0, 'expected at least one shipped JSON fixture');
  for (const fixture of fixtures) {
    const report = JSON.parse(readFileSync(new URL(`../../../fixtures/${fixture}`, import.meta.url), 'utf8'));
    assert.doesNotThrow(() => validateReport(report), fixture);
  }
});
