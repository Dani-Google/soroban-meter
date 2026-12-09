import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { base64ToBytes, decodeFootprintCounts, decodeResourceTail } from '../src/index.js';
import { makeTransactionData } from './helpers.js';

const testnet = JSON.parse(readFileSync(new URL('./fixtures/testnet-simulations.json', import.meta.url), 'utf8'));

test('decodeResourceTail reads the fixed-width tail', () => {
  const b64 = makeTransactionData({
    instructions: 1635562,
    readBytes: 1200,
    writeBytes: 300,
    resourceFee: 90353n,
  });
  assert.deepEqual(decodeResourceTail(b64), {
    instructions: 1635562,
    readBytes: 1200,
    writeBytes: 300,
    resourceFee: 90353n,
  });
});

test('decodeResourceTail ignores bytes before the tail (larger footprint or ext)', () => {
  const b64 = makeTransactionData({
    instructions: 7,
    readBytes: 8,
    writeBytes: 9,
    resourceFee: 10n,
    prefix: [1, 2, 3, 4, 5],
  });
  const tail = decodeResourceTail(b64);
  assert.equal(tail.instructions, 7);
  assert.equal(tail.readBytes, 8);
  assert.equal(tail.writeBytes, 9);
  assert.equal(tail.resourceFee, 10n);
});

test('decodeResourceTail rejects data that is too short', () => {
  assert.throws(() => decodeResourceTail(Buffer.alloc(10).toString('base64')), RangeError);
});

test('base64ToBytes rejects empty or non-string input', () => {
  assert.throws(() => base64ToBytes(''), TypeError);
  assert.throws(() => base64ToBytes(undefined), TypeError);
});

// Builders for SorobanTransactionData footprints, following the stellar-xdr definitions.
const u32 = (n) => {
  const b = Buffer.alloc(4);
  b.writeUInt32BE(n);
  return b;
};
const fixed = (n) => Buffer.alloc(n, 0xab);
const text = (s) => {
  const data = Buffer.from(s);
  return Buffer.concat([u32(data.length), data, Buffer.alloc((4 - (data.length % 4)) % 4)]);
};
const cat = (...parts) => Buffer.concat(parts);

const accountId = cat(u32(0), fixed(32));
const contractAddress = cat(u32(1), fixed(32));
const sc = {
  symbol: (s) => cat(u32(15), text(s)),
  string: (s) => cat(u32(14), text(s)),
  bytes: (n) => cat(u32(13), u32(n), fixed((n + 3) & ~3)),
  u32: (n) => cat(u32(3), u32(n)),
  i128: () => cat(u32(10), fixed(16)),
  u256: () => cat(u32(11), fixed(32)),
  vec: (...items) => cat(u32(16), u32(1), u32(items.length), ...items),
  map: (...pairs) => cat(u32(17), u32(1), u32(pairs.length / 2), ...pairs),
  address: (address) => cat(u32(18), address),
  instanceKey: () => u32(20),
  nonce: () => cat(u32(21), fixed(8)),
};
const contractData = (key, address = contractAddress) => cat(u32(6), address, key, u32(1));

function transactionData({ readOnly = [], readWrite = [], archived = null }) {
  const ext = archived === null ? u32(0) : cat(u32(1), u32(archived.length), ...archived.map(u32));
  const tail = Buffer.from(Buffer.from(makeTransactionData({ instructions: 1, readBytes: 2, writeBytes: 3 }), 'base64').subarray(12));
  return cat(ext, u32(readOnly.length), ...readOnly, u32(readWrite.length), ...readWrite, tail).toString('base64');
}

test('decodeFootprintCounts matches stellar-base on real testnet simulations', () => {
  for (const sim of testnet.simulations) {
    assert.deepEqual(decodeFootprintCounts(sim.result.transactionData), {
      readOnlyEntries: sim.readOnlyEntries,
      readWriteEntries: sim.readWriteEntries,
    }, sim.txHash);
  }
  const keys = testnet.simulations.flatMap((s) => [...s.readOnlyKeys, ...s.readWriteKeys]);
  assert.ok(keys.some((k) => k.startsWith('contractData')), 'fixtures include contract data keys');
  assert.ok(keys.includes('account'), 'fixtures include an account key');
});

test('decodeFootprintCounts reads every LedgerKey type', () => {
  const readOnly = [
    cat(u32(0), accountId), // account
    cat(u32(1), accountId, u32(0)), // trustline, native
    cat(u32(1), accountId, u32(1), fixed(4), accountId), // trustline, alphanum4
    cat(u32(1), accountId, u32(2), fixed(12), accountId), // trustline, alphanum12
    cat(u32(1), accountId, u32(3), fixed(32)), // trustline, pool share
    cat(u32(2), accountId, fixed(8)), // offer
    cat(u32(3), accountId, text('name')), // data
    cat(u32(4), u32(0), fixed(32)), // claimable balance
    cat(u32(5), fixed(32)), // liquidity pool
    cat(u32(7), fixed(32)), // contract code
    cat(u32(8), u32(3)), // config setting
    cat(u32(9), fixed(32)), // ttl
  ];
  const readWrite = [
    contractData(sc.instanceKey()),
    contractData(sc.vec(sc.symbol('Balance'), sc.address(cat(u32(0), accountId)))),
    contractData(sc.map(sc.symbol('owner'), sc.address(contractAddress), sc.u32(7), sc.i128())),
    contractData(sc.vec(sc.string('abc'), sc.bytes(5), sc.u256(), sc.nonce())),
    contractData(sc.symbol('Admin'), cat(u32(2), fixed(40))), // muxed account
    contractData(sc.symbol('Pool'), cat(u32(3), u32(0), fixed(32))), // claimable balance address
    contractData(sc.symbol('Pool'), cat(u32(4), fixed(32))), // liquidity pool address
    contractData(sc.symbol('Muxed'), cat(u32(5), fixed(40))), // muxed contract
    contractData(cat(u32(1))), // void
    contractData(cat(u32(16), u32(0))), // absent vec
  ];
  assert.deepEqual(decodeFootprintCounts(transactionData({ readOnly, readWrite })), {
    readOnlyEntries: 12,
    readWriteEntries: 10,
  });
});

test('decodeFootprintCounts reads a contract instance value with storage', () => {
  const instance = (executable) => cat(u32(19), executable, u32(1), u32(1), sc.symbol('k'), sc.u32(1));
  const readWrite = [
    contractData(sc.vec(instance(cat(u32(0), fixed(32))))), // wasm
    contractData(sc.vec(instance(u32(1)))), // Stellar Asset Contract
    contractData(sc.vec(instance(cat(u32(2), contractAddress, text('tag'))))), // external ref
  ];
  assert.deepEqual(decodeFootprintCounts(transactionData({ readWrite })), {
    readOnlyEntries: 0,
    readWriteEntries: 3,
  });
});

test('decodeFootprintCounts skips archived entry indices in ext v1', () => {
  const b64 = transactionData({ readWrite: [cat(u32(7), fixed(32)), cat(u32(9), fixed(32))], archived: [0, 1] });
  assert.deepEqual(decodeFootprintCounts(b64), { readOnlyEntries: 0, readWriteEntries: 2 });
});

test('decodeFootprintCounts rejects malformed footprints', () => {
  const valid = Buffer.from(transactionData({ readWrite: [contractData(sc.symbol('Admin'))] }), 'base64');
  const cases = {
    'unknown LedgerKey type': transactionData({ readOnly: [u32(10)] }),
    'unknown SCVal type': transactionData({ readWrite: [contractData(u32(99))] }),
    'invalid optional flag': transactionData({ readWrite: [contractData(cat(u32(16), u32(2)))] }),
    'symbol longer than 32 bytes': transactionData({ readWrite: [contractData(sc.symbol('x'.repeat(33)))] }),
    'unknown ext': cat(u32(2), valid.subarray(4)).toString('base64'),
    'cut off inside a key': valid.subarray(0, 30).toString('base64'),
    'short tail': valid.subarray(0, valid.length - 1).toString('base64'),
    'extra bytes': cat(valid, u32(0)).toString('base64'),
    'too short': u32(0).toString('base64'),
  };
  for (const [name, b64] of Object.entries(cases)) {
    assert.throws(() => decodeFootprintCounts(b64), RangeError, name);
  }
});

test('decodeFootprintCounts rejects SCVals nested too deeply', () => {
  let key = sc.u32(1);
  for (let i = 0; i < 100; i++) key = sc.vec(key);
  assert.throws(() => decodeFootprintCounts(transactionData({ readWrite: [contractData(key)] })), /nested too deeply/);
});
