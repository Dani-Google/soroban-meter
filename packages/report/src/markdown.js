import { formatNumber, formatPct } from './format.js';

function escapeCell(value) {
  return String(value).replace(/\r\n?|\n/g, ' ').replace(/\|/g, '\\|');
}

/** @param {{ scenarios: object[] }} report */
export function renderReportMarkdown(report) {
  const lines = [
    '## soroban-meter report',
    '',
    '| Scenario | CPU insns | Mem bytes | Read bytes | Write bytes | Min fee (stroops) | Status |',
    '| --- | ---: | ---: | ---: | ---: | ---: | --- |',
  ];
  for (const s of report.scenarios) {
    lines.push(
      `| ${escapeCell(s.name)} | ${formatNumber(s.cpuInsns)} | ${formatNumber(s.memBytes)} | ${formatNumber(s.readBytes)} | ${formatNumber(s.writeBytes)} | ${formatNumber(s.minResourceFee)} | ${s.ok ? 'ok' : `failed: ${escapeCell(s.error)}`} |`,
    );
  }
  return `${lines.join('\n')}\n`;
}

/** @param {ReturnType<import('@soroban-meter/core').diffReports>} diff */
export function renderDiffMarkdown(diff) {
  const lines = [
    `## soroban-meter: ${diff.passed ? 'no regressions' : 'regressions found'}`,
    '',
    `Threshold: ${typeof diff.maxIncreasePct === 'number' ? `+${diff.maxIncreasePct}%` : 'per metric'} on ${diff.metrics.join(', ')}`,
    '',
  ];
  if (diff.rows.length > 0) {
    lines.push('| Scenario | Metric | Base | Head | Change | Max increase | Status |', '| --- | --- | ---: | ---: | ---: | ---: | --- |');
    for (const row of diff.rows) {
      lines.push(
        `| ${escapeCell(row.name)} | ${escapeCell(row.metric)} | ${formatNumber(row.base)} | ${formatNumber(row.head)} | ${formatPct(row.pct)} | +${row.maxIncreasePct}% | ${row.status} |`,
      );
    }
    lines.push('');
  }
  if (diff.failed.length > 0) {
    lines.push('**Failed scenarios**', '');
    for (const f of diff.failed) lines.push(`- ${escapeCell(f.name)}: ${escapeCell(f.error)}`);
    lines.push('');
  }
  if (diff.added.length > 0) lines.push(`Added scenarios: ${diff.added.join(', ')}`, '');
  if (diff.removed.length > 0) lines.push(`Removed scenarios: ${diff.removed.join(', ')}`, '');
  return `${lines.join('\n').trimEnd()}\n`;
}
