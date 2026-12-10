import { parseArgs } from 'node:util';
import { resolve } from 'node:path';
import { METRICS, diffReports, parseThreshold, validateReport } from '@soroban-meter/core';
import { formatNumber, formatPct, renderDiffMarkdown, renderTable } from '@soroban-meter/report';
import { UsageError } from '../errors.js';
import { readJson } from '../io.js';

function loadReport(io, file) {
  const path = resolve(io.cwd, file);
  try {
    return validateReport(readJson(path));
  } catch (error) {
    if (error instanceof UsageError) throw error;
    throw new UsageError(`${path}: ${error.message}`);
  }
}

function renderDiffText(diff) {
  const lines = [];
  const threshold = typeof diff.maxIncreasePct === 'number'
    ? `+${diff.maxIncreasePct}%`
    : 'per-metric thresholds';
  if (diff.rows.length > 0) {
    lines.push(
      renderTable(
        ['scenario', 'metric', 'base', 'head', 'change', 'max increase', 'status'],
        diff.rows.map((r) => [
          r.name,
          r.metric,
          formatNumber(r.base),
          formatNumber(r.head),
          formatPct(r.pct),
          `+${r.maxIncreasePct}%`,
          r.status,
        ]),
      ),
    );
  }
  for (const f of diff.failed) lines.push(`FAILED  ${f.name}: ${f.error}`);
  if (diff.added.length > 0) lines.push(`added: ${diff.added.join(', ')}`);
  if (diff.removed.length > 0) lines.push(`removed: ${diff.removed.join(', ')}`);
  lines.push(
    diff.passed
      ? `OK: no regressions above ${threshold}`
      : `REGRESSION: ${diff.regressions.length} metric(s) above ${threshold}, ${diff.failed.length} failed scenario(s)`,
  );
  return `${lines.join('\n')}\n`;
}

export async function diffCommand(args, io) {
  let parsed;
  try {
    parsed = parseArgs({
      args,
      allowPositionals: true,
      options: {
        'max-increase': { type: 'string', default: '5%' },
        metrics: { type: 'string', default: 'cpuInsns,minResourceFee' },
        markdown: { type: 'boolean' },
      },
    });
  } catch (error) {
    throw new UsageError(error.message);
  }
  const { values, positionals } = parsed;
  if (positionals.length !== 2) throw new UsageError('usage: meter diff <base.json> <head.json> [options]');

  let maxIncreasePct;
  try {
    maxIncreasePct = parseThreshold(values['max-increase']);
  } catch (error) {
    throw new UsageError(error.message);
  }
  const metrics = values.metrics.split(',').map((m) => m.trim()).filter(Boolean);
  const unknown = metrics.filter((m) => !METRICS.includes(m));
  if (metrics.length === 0 || unknown.length > 0) {
    throw new UsageError(`--metrics must be a comma-separated list of: ${METRICS.join(', ')}`);
  }

  const diff = diffReports(loadReport(io, positionals[0]), loadReport(io, positionals[1]), { maxIncreasePct, metrics });
  io.stdout.write(values.markdown ? renderDiffMarkdown(diff) : renderDiffText(diff));
  return diff.passed ? 0 : 1;
}
