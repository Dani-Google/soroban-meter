export class RpcError extends Error {
  /**
   * @param {string} message
   * @param {{ status?: number|null, code?: number|null, retryable?: boolean }} [details]
   */
  constructor(message, { status = null, code = null, retryable = false } = {}) {
    super(message);
    this.name = 'RpcError';
    this.status = status;
    this.code = code;
    this.retryable = retryable;
  }
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

function parseRpcUrl(rpcUrl) {
  let url;
  try {
    url = new URL(rpcUrl);
  } catch {
    throw new TypeError(`invalid RPC URL: ${rpcUrl}`);
  }
  if (url.protocol !== 'http:' && url.protocol !== 'https:') {
    throw new TypeError(`RPC URL must be http(s): ${rpcUrl}`);
  }
  return url;
}

async function attemptOnce({ url, body, timeoutMs, fetchImpl }) {
  let response;
  try {
    response = await fetchImpl(url, {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body,
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (cause) {
    throw new RpcError(`network error: ${cause.message}`, { retryable: true });
  }
  if (response.status === 429 || response.status >= 500) {
    throw new RpcError(`RPC returned HTTP ${response.status}`, { status: response.status, retryable: true });
  }
  if (!response.ok) {
    throw new RpcError(`RPC returned HTTP ${response.status}`, { status: response.status });
  }
  let raw;
  try {
    raw = await response.text();
  } catch (cause) {
    throw new RpcError(`failed to read RPC response body: ${cause.message}`, { status: response.status });
  }
  let payload;
  try {
    payload = JSON.parse(raw);
  } catch {
    throw new RpcError(`RPC returned invalid JSON: ${raw.slice(0, 200)}`, { status: response.status });
  }
  if (payload.error) {
    throw new RpcError(`RPC error ${payload.error.code}: ${payload.error.message}`, {
      code: payload.error.code ?? null,
    });
  }
  if (!payload.result) throw new RpcError('RPC response had no result');
  return payload.result;
}

/**
 * Call the Soroban RPC simulateTransaction method and return the JSON-RPC `result`.
 * Network errors, timeouts, HTTP 429 and HTTP 5xx are retried with exponential backoff.
 *
 * @param {object} options
 * @param {string} options.rpcUrl
 * @param {string} options.transaction base64 TransactionEnvelope with one invokeHostFunction operation
 * @param {number} [options.instructionLeeway] sent as resourceConfig.instructionLeeway when set
 * @param {number} [options.timeoutMs]
 * @param {number} [options.retries] extra attempts after the first
 * @param {number} [options.retryDelayMs] base delay, doubled after each failed attempt
 * @param {typeof fetch} [options.fetchImpl]
 */
export async function simulateTransaction({
  rpcUrl,
  transaction,
  instructionLeeway,
  timeoutMs = 15000,
  retries = 2,
  retryDelayMs = 500,
  fetchImpl = globalThis.fetch,
}) {
  const url = parseRpcUrl(rpcUrl);
  if (typeof transaction !== 'string' || transaction === '') {
    throw new TypeError('transaction must be a non-empty base64 string');
  }
  const params = { transaction };
  if (instructionLeeway !== undefined) params.resourceConfig = { instructionLeeway };
  const body = JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'simulateTransaction', params });

  for (let attempt = 0; ; attempt += 1) {
    try {
      return await attemptOnce({ url, body, timeoutMs, fetchImpl });
    } catch (error) {
      if (!error.retryable || attempt >= retries) throw error;
      await sleep(retryDelayMs * 2 ** attempt);
    }
  }
}
