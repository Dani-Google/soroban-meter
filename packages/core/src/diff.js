import { METRICS, validateReport } from './report.js';

/**
 * Parse a threshold such as "5%" or "5" into a number of percent.
 * @param {string|number} input
 */
export function parseThreshold(input) {
  const text = String(input).trim().replace(/%$/, '');
  const value = Number(text);
  if (text === '' || !Number.isFinite(value) || value < 0) {
    throw new RangeError(`invalid threshold: ${input}`);
  }
  return value;
}

/**
 * Compare two reports scenario by scenario.
 *
 * Row status is one of: regression, increased (up, but within the threshold),
 * unchanged, improved, n/a (a value is missing on either side).
 *
 * @param {object} base report from the baseline (for example main)
 * @param {object} head report from the change under review
 * @param {{ maxIncreasePct?: number|Record<string, number>, minDelta?: number, metrics?: string[] }} [options]
 */
export function diffReports(base, head, {
  maxIncreasePct = 5,
  minDelta = 0,
  metrics = ['cpuInsns', 'minResourceFee'],
} = {}) {
  validateReport(base);
  validateReport(head);

  const thresholds = resolveThresholds(maxIncreasePct, metrics);
  if (!isNonNegativeNumber(minDelta)) {
    throw new RangeError(`invalid minDelta: ${minDelta}`);
  }

  const baseByName = new Map(base.scenarios.map((s) => [s.name, s]));
  const headByName = new Map(head.scenarios.map((s) => [s.name, s]));

  const rows = [];
  const added = [];
  const failed = [];
  const removed = [...baseByName.keys()].filter((name) => !headByName.has(name));

  for (const [name, headScenario] of headByName) {
    const baseScenario = baseByName.get(name);
    if (!baseScenario) {
      added.push(name);
      continue;
    }
    if (!headScenario.ok) {
      failed.push({ name, error: headScenario.error });
      continue;
    }
    for (const metric of metrics) {
      rows.push(compareMetric(
        name,
        metric,
        baseScenario[metric],
        headScenario[metric],
        thresholds.get(metric),
        minDelta,
      ));
    }
  }

  const regressions = rows.filter((row) => row.status === 'regression');
  return {
    rows,
    added,
    removed,
    failed,
    regressions,
    passed: regressions.length === 0 && failed.length === 0,
    maxIncreasePct,
    minDelta,
    metrics,
  };
}

function isNonNegativeNumber(value) {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function resolveThresholds(maxIncreasePct, metrics) {
  if (typeof maxIncreasePct === 'number') {
    if (!isNonNegativeNumber(maxIncreasePct)) {
      throw new RangeError(`invalid maxIncreasePct: ${maxIncreasePct}`);
    }
    return new Map(metrics.map((metric) => [metric, maxIncreasePct]));
  }

  if (maxIncreasePct === null || typeof maxIncreasePct !== 'object' || Array.isArray(maxIncreasePct)) {
    throw new RangeError('maxIncreasePct must be a non-negative number or an object of thresholds');
  }

  for (const [metric, value] of Object.entries(maxIncreasePct)) {
    if (metric !== 'default' && !METRICS.includes(metric)) {
      throw new RangeError(`invalid maxIncreasePct metric: ${metric}`);
    }
    if (!isNonNegativeNumber(value)) {
      throw new RangeError(`invalid maxIncreasePct for ${metric}: ${value}`);
    }
  }

  const thresholds = new Map();
  for (const metric of metrics) {
    const value = Object.prototype.hasOwnProperty.call(maxIncreasePct, metric)
      ? maxIncreasePct[metric]
      : maxIncreasePct.default;
    if (!isNonNegativeNumber(value)) {
      throw new RangeError(`missing or invalid maxIncreasePct for ${metric}`);
    }
    thresholds.set(metric, value);
  }
  return thresholds;
}

function compareMetric(name, metric, base, head, maxIncreasePct, minDelta) {
  const row = { name, metric, base, head, delta: null, pct: null, maxIncreasePct, status: 'n/a' };
  if (typeof base !== 'number' || typeof head !== 'number') return row;

  row.delta = head - base;
  if (base === 0) {
    row.status = head > 0
      ? (row.delta <= minDelta ? 'increased' : 'regression')
      : 'unchanged';
    return row;
  }
  row.pct = (row.delta / base) * 100;
  if (row.pct > 0 && row.delta <= minDelta) row.status = 'increased';
  else if (row.pct > maxIncreasePct) row.status = 'regression';
  else if (row.pct > 0) row.status = 'increased';
  else if (row.pct < 0) row.status = 'improved';
  else row.status = 'unchanged';
  return row;
}
