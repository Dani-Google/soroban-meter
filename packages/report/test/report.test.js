import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  formatNumber,
  formatPct,
  renderDiffMarkdown,
  renderReportMarkdown,
  renderReportTable,
  renderTable,
} from '../src/index.js';

const scenario = (name, extra = {}) => ({
  name,
  ok: true,
  error: null,
  cpuInsns: 1234567,
  memBytes: null,
  readBytes: 10,
  writeBytes: 5,
  minResourceFee: 90353,
  ...extra,
});

test('formatNumber groups digits and shows a dash for missing values', () => {
  assert.equal(formatNumber(1234567), '1,234,567');
  assert.equal(formatNumber(null), '-');
  assert.equal(formatNumber(undefined), '-');
});

test('formatPct shows a sign, one decimal and n/a when unknown', () => {
  assert.equal(formatPct(12.34), '+12.3%');
  assert.equal(formatPct(-3.21), '-3.2%');
  assert.equal(formatPct(0), '0.0%');
  assert.equal(formatPct(null), 'n/a');
});

test('renderTable aligns columns', () => {
  const out = renderTable(['name', 'n'], [['a', 1], ['bbb', 22]]).split('\n');
  assert.equal(out[0], 'name   n');
  assert.equal(out[1], '----  --');
  assert.equal(out[2], 'a      1');
  assert.equal(out[3], 'bbb   22');
});

test('renderReportTable lists every scenario and failures', () => {
  const out = renderReportTable({
    scenarios: [scenario('ok.case'), scenario('bad.case', { ok: false, error: 'boom' })],
  });
  assert.match(out, /ok\.case/);
  assert.match(out, /1,234,567/);
  assert.match(out, /failed: boom/);
});

test('renderReportMarkdown emits a Markdown table', () => {
  const out = renderReportMarkdown({ scenarios: [scenario('a')] });
  assert.match(out, /^## soroban-meter report/);
  assert.match(out, /\| a \| 1,234,567 \| - \|/);
});

test('renderReportMarkdown escapes user-provided table cells', () => {
  const out = renderReportMarkdown({
    scenarios: [scenario('a|b\nc', { ok: false, error: 'bad|thing\nnext line' })],
  });
  assert.match(out, /\| a\\\|b c \|/);
  assert.match(out, /failed: bad\\\|thing next line/);
});

test('renderDiffMarkdown states the verdict, rows, failures and added/removed scenarios', () => {
  const out = renderDiffMarkdown({
    passed: false,
    maxIncreasePct: 5,
    metrics: ['cpuInsns'],
    rows: [{ name: 'a', metric: 'cpuInsns', base: 100, head: 120, pct: 20, maxIncreasePct: 5, status: 'regression' }],
    failed: [{ name: 'b', error: 'boom' }],
    added: ['c'],
    removed: ['d'],
  });
  assert.match(out, /regressions found/);
  assert.match(out, /\| a \| cpuInsns \| 100 \| 120 \| \+20\.0% \| \+5% \| regression \|/);
  assert.match(out, /- b: boom/);
  assert.match(out, /Added scenarios: c/);
  assert.match(out, /Removed scenarios: d/);
});

test('renderDiffMarkdown escapes user-provided table cells', () => {
  const out = renderDiffMarkdown({
    passed: true,
    maxIncreasePct: { default: 5, cpuInsns: 10 },
    metrics: ['cpuInsns'],
    rows: [{ name: 'a|b\nc', metric: 'cpu|Insns', base: 1, head: 2, pct: 100, maxIncreasePct: 10, status: 'regression' }],
    failed: [],
    added: [],
    removed: [],
  });
  assert.match(out, /Threshold: per metric/);
  assert.match(out, /\| a\\\|b c \| cpu\\\|Insns \|/);
  assert.match(out, /\| \+100\.0% \| \+10% \| regression \|/);
});

test('renderDiffMarkdown says no regressions when the diff passed', () => {
  const out = renderDiffMarkdown({ passed: true, maxIncreasePct: 5, metrics: ['cpuInsns'], rows: [], failed: [], added: [], removed: [] });
  assert.match(out, /no regressions/);
});
