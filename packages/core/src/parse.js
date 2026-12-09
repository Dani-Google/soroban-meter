import { decodeFootprintCounts, decodeResourceTail } from './xdr.js';

function toNumberOrNull(value) {
  if (value === undefined || value === null || value === '') return null;
  const n = Number(value);
  return Number.isFinite(n) ? n : null;
}

const NO_METRICS = {
  cpuInsns: null,
  memBytes: null,
  readBytes: null,
  writeBytes: null,
  readOnlyEntries: null,
  readWriteEntries: null,
  minResourceFee: null,
};

/**
 * One measured call. When `ok` is false every resource field is `null`.
 *
 * @typedef {object} Measurement
 * @property {boolean} ok true when the simulation succeeded and reported resource data.
 * @property {string|null} error why the call could not be measured; `null` when `ok`.
 * @property {number|null} cpuInsns CPU instructions. Never `null` when `ok`.
 * @property {number|null} memBytes memory in bytes, from `cost`; `null` when the RPC does not return it.
 * @property {number|null} readBytes bytes read from disk-backed ledger entries; `null` without `transactionData`.
 * @property {number|null} writeBytes bytes written to the ledger; `null` without `transactionData`.
 * @property {number|null} minResourceFee minimum resource fee in stroops; `null` when missing.
 * @property {number|null} latestLedger the ledger the simulation ran against; `null` when missing.
 */

/**
 * Turn the `result` object of a simulateTransaction response into a flat measurement.
 *
 * CPU instructions, read/write bytes and footprint entry counts come from `transactionData`.
 * The entry counts are `null` when the footprint cannot be decoded. `cost` is not in the
 * documented response schema, so it is only used for memory and as a CPU fallback.
 *
 * @param {object} result the JSON-RPC `result` field
 * @returns {Measurement}
 */
export function parseSimulation(result) {
  if (result === null || typeof result !== 'object') {
    throw new TypeError('simulation result must be an object');
  }
  const latestLedger = toNumberOrNull(result.latestLedger);

  if (typeof result.error === 'string' && result.error !== '') {
    return { ok: false, error: result.error, ...NO_METRICS, latestLedger };
  }

  let tail = null;
  let footprint = null;
  if (typeof result.transactionData === 'string' && result.transactionData !== '') {
    try {
      tail = decodeResourceTail(result.transactionData);
    } catch {
      tail = null;
    }
    try {
      footprint = decodeFootprintCounts(result.transactionData);
    } catch {
      footprint = null;
    }
  }

  const cost = result.cost !== null && typeof result.cost === 'object' ? result.cost : {};
  const cpuInsns = tail ? tail.instructions : toNumberOrNull(cost.cpuInsns);
  if (cpuInsns === null) {
    return {
      ok: false,
      error: 'simulation result contained no resource data',
      ...NO_METRICS,
      latestLedger,
    };
  }

  return {
    ok: true,
    error: null,
    cpuInsns,
    memBytes: toNumberOrNull(cost.memBytes),
    readBytes: tail ? tail.readBytes : null,
    writeBytes: tail ? tail.writeBytes : null,
    readOnlyEntries: footprint ? footprint.readOnlyEntries : null,
    readWriteEntries: footprint ? footprint.readWriteEntries : null,
    minResourceFee: toNumberOrNull(result.minResourceFee),
    latestLedger,
  };
}
