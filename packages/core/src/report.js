export const METRICS = [
  'cpuInsns',
  'memBytes',
  'readBytes',
  'writeBytes',
  'readOnlyEntries',
  'readWriteEntries',
  'minResourceFee',
];

/**
 * @param {{ network?: string|null, rpcUrl?: string|null, scenarios: object[], generatedAt?: Date }} input
 */
export function createReport({ network = null, rpcUrl = null, scenarios, generatedAt = new Date() }) {
  if (!Array.isArray(scenarios)) throw new TypeError('scenarios must be an array');
  return {
    version: 1,
    tool: 'soroban-meter',
    network,
    rpcUrl,
    generatedAt: generatedAt.toISOString(),
    scenarios,
  };
}

/**
 * Throws if `report` is not a version 1 soroban-meter report. Returns it unchanged.
 * @param {unknown} report
 */
export function validateReport(report) {
  if (report === null || typeof report !== 'object') {
    throw new TypeError('report must be an object');
  }
  if (report.version !== 1) {
    throw new RangeError(`unsupported report version: ${report.version}`);
  }
  if (!Array.isArray(report.scenarios)) {
    throw new TypeError('report.scenarios must be an array');
  }
  const seen = new Set();
  for (const scenario of report.scenarios) {
    if (typeof scenario?.name !== 'string' || scenario.name === '') {
      throw new TypeError('every scenario needs a name');
    }
    if (seen.has(scenario.name)) {
      throw new RangeError(`duplicate scenario name: ${scenario.name}`);
    }
    seen.add(scenario.name);
  }
  return report;
}
