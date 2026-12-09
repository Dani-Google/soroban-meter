import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { RpcError, resolveRpcUrl, simulateTransaction } from '../src/index.js';

let server;
let rpcUrl;
let handler = (_req, res) => res.end('{}');
const requests = [];

before(async () => {
  server = http.createServer((req, res) => {
    let raw = '';
    req.on('data', (chunk) => (raw += chunk));
    req.on('end', () => {
      requests.push(JSON.parse(raw));
      handler(req, res);
    });
  });
  await new Promise((resolve) => server.listen(0, '127.0.0.1', resolve));
  rpcUrl = `http://127.0.0.1:${server.address().port}`;
});

after(async () => {
  server.closeAllConnections();
  await new Promise((resolve) => server.close(resolve));
});

const reply = (res, status, payload) => {
  res.writeHead(status, { 'content-type': 'application/json' });
  res.end(JSON.stringify(payload));
};

test('sends a JSON-RPC simulateTransaction request and returns result', async () => {
  requests.length = 0;
  handler = (_req, res) => reply(res, 200, { jsonrpc: '2.0', id: 1, result: { latestLedger: 9 } });
  const result = await simulateTransaction({ rpcUrl, transaction: 'AAAA', retryDelayMs: 1 });
  assert.deepEqual(result, { latestLedger: 9 });
  assert.equal(requests[0].method, 'simulateTransaction');
  assert.deepEqual(requests[0].params, { transaction: 'AAAA' });
});

test('sends resourceConfig.instructionLeeway only when given', async () => {
  requests.length = 0;
  handler = (_req, res) => reply(res, 200, { result: {} });
  await simulateTransaction({ rpcUrl, transaction: 'AAAA', instructionLeeway: 0, retryDelayMs: 1 });
  assert.deepEqual(requests[0].params.resourceConfig, { instructionLeeway: 0 });
});

test('retries HTTP 503 and then succeeds', async () => {
  requests.length = 0;
  let calls = 0;
  handler = (_req, res) => {
    calls += 1;
    if (calls < 3) return reply(res, 503, {});
    return reply(res, 200, { result: { latestLedger: 1 } });
  };
  const result = await simulateTransaction({ rpcUrl, transaction: 'AAAA', retries: 2, retryDelayMs: 1 });
  assert.equal(result.latestLedger, 1);
  assert.equal(calls, 3);
});

test('gives up after the configured number of retries', async () => {
  handler = (_req, res) => reply(res, 500, {});
  await assert.rejects(
    simulateTransaction({ rpcUrl, transaction: 'AAAA', retries: 1, retryDelayMs: 1 }),
    (err) => err instanceof RpcError && err.status === 500 && err.retryable,
  );
});

test('does not retry a JSON-RPC error', async () => {
  requests.length = 0;
  handler = (_req, res) => reply(res, 200, { error: { code: -32602, message: 'invalid params' } });
  await assert.rejects(
    simulateTransaction({ rpcUrl, transaction: 'AAAA', retries: 3, retryDelayMs: 1 }),
    (err) => err instanceof RpcError && err.code === -32602 && !err.retryable,
  );
  assert.equal(requests.length, 1);
});

test('does not retry HTTP 400', async () => {
  requests.length = 0;
  handler = (_req, res) => reply(res, 400, {});
  await assert.rejects(simulateTransaction({ rpcUrl, transaction: 'AAAA', retries: 3, retryDelayMs: 1 }), RpcError);
  assert.equal(requests.length, 1);
});

test('validates the URL and transaction before sending', async () => {
  await assert.rejects(simulateTransaction({ rpcUrl: 'not a url', transaction: 'AAAA' }), TypeError);
  await assert.rejects(simulateTransaction({ rpcUrl: 'ftp://x.test', transaction: 'AAAA' }), TypeError);
  await assert.rejects(simulateTransaction({ rpcUrl, transaction: '' }), TypeError);
});

test('resolveRpcUrl prefers an explicit URL and requires one for mainnet', () => {
  assert.equal(resolveRpcUrl({ network: 'testnet' }), 'https://soroban-testnet.stellar.org');
  assert.equal(resolveRpcUrl({ network: 'mainnet', rpcUrl: 'https://rpc.example' }), 'https://rpc.example');
  assert.throws(() => resolveRpcUrl({ network: 'mainnet' }), RangeError);
  assert.throws(() => resolveRpcUrl({ network: 'nope' }), RangeError);
});

test('resolveRpcUrl rejects inherited object property names', () => {
  assert.throws(
    () => resolveRpcUrl({ network: 'toString' }),
    (error) => error instanceof RangeError && /unknown network "toString"/.test(error.message),
  );
});

test('times out after timeoutMs and throws a retryable RpcError', async () => {
  handler = (_req, _res) => {
    // Intentionally never respond, so AbortSignal.timeout fires.
  };
  await assert.rejects(
    simulateTransaction({ rpcUrl, transaction: 'AAAA', timeoutMs: 50, retries: 0, retryDelayMs: 1 }),
    (err) => err instanceof RpcError && err.retryable === true,
  );
});

test('includes a snippet of the body when the response is not JSON', async () => {
  requests.length = 0;
  handler = (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end('<!DOCTYPE html>\n<html><body><h1>502 Bad Gateway</h1></body></html>');
  };
  await assert.rejects(
    simulateTransaction({ rpcUrl, transaction: 'AAAA', retryDelayMs: 1 }),
    (err) => err instanceof RpcError && /invalid JSON/.test(err.message) && err.message.includes('<!DOCTYPE html>'),
  );
  assert.equal(requests.length, 1);
});

test('truncates the body snippet in the invalid JSON error to 200 characters', async () => {
  const filler = 'A'.repeat(300);
  handler = (_req, res) => {
    res.writeHead(200, { 'content-type': 'text/html' });
    res.end(`<!DOCTYPE html>${filler}UNIQUE_TAIL`);
  };
  await assert.rejects(
    simulateTransaction({ rpcUrl, transaction: 'AAAA', retryDelayMs: 1 }),
    (err) => {
      assert.ok(err instanceof RpcError);
      assert.match(err.message, /RPC returned invalid JSON: /);
      assert.ok(err.message.includes('<!DOCTYPE html>'));
      assert.ok(!err.message.includes('UNIQUE_TAIL'));
      return true;
    },
  );
});