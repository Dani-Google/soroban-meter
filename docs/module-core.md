# Module: core

Package `@soroban-meter/core` in `packages/core`. Pure functions, no dependencies, no I/O.

## Public API

| Export | Purpose |
| --- | --- |
| `parseSimulation(result)` | Turn the JSON-RPC `result` of `simulateTransaction` into a `Measurement`: `{ ok, error, cpuInsns, memBytes, readBytes, writeBytes, minResourceFee, latestLedger }`. The JSDoc typedef in `src/parse.js` gives each field's type and when it is `null`. |
| `decodeResourceTail(b64)` | Read instructions, read bytes, write bytes and resource fee from base64 `SorobanTransactionData`. |
| `decodeFootprintCounts(b64)` | Count the read-only and read-write ledger entries in the footprint of base64 `SorobanTransactionData`. Throws on malformed XDR. |
| `base64ToBytes(b64)` | Base64 to `Uint8Array`, rejecting empty input. |
| `createReport({ network, rpcUrl, scenarios })` | Build a version 1 report. |
| `validateReport(report)` | Throw if a report is malformed or has duplicate scenario names. |
| `diffReports(base, head, { maxIncreasePct, minDelta, metrics })` | Compare two reports. `maxIncreasePct` may be a number or per-metric object with an optional `default`; each row includes its effective `maxIncreasePct`. `minDelta` defaults to `0`. Returns `rows`, `added`, `removed`, `failed`, `regressions` and `passed`. |
| `parseThreshold(input)` | `"5%"` or `5` to the number 5. |
| `METRICS` | `cpuInsns`, `memBytes`, `readBytes`, `writeBytes`, `readOnlyEntries`, `readWriteEntries`, `minResourceFee`. |

## How resources are decoded

`SorobanTransactionData` is `ext`, then `resources` (footprint, instructions, read bytes, write bytes), then `resourceFee`. Everything after the footprint is fixed width, so the last 20 bytes are always instructions (u32), read bytes (u32), write bytes (u32) and resourceFee (i64), whatever the size of the footprint. `decodeResourceTail` reads exactly those bytes.

The footprint is two arrays of `LedgerKey`: the entries the call only reads (`readOnlyEntries`) and the entries it may write (`readWriteEntries`). Each entry it touches adds to the fee, so the counts are worth gating on. Keys have different sizes (a contract data key holds an address and an `ScVal` of any shape), so `decodeFootprintCounts` walks every key with a small reader for the XDR types a footprint can contain: the `ext` union (including the archived-entry indices of `SorobanResourcesExtV0`), every `LedgerKey` type, `SCAddress` and `ScVal`. It only accepts data that ends exactly at the 20-byte tail, so a walk that went wrong cannot produce a count. `parseSimulation` sets both counts to `null` when decoding fails; it never throws for them.

The tests check the counts against simulations captured from testnet (`test/fixtures/testnet-simulations.json`), decoded independently with `@stellar/stellar-base`.

## Diff statuses

`regression` (increase above both thresholds), `increased` (up but within the percentage threshold or at most `minDelta`), `unchanged`, `improved`, `n/a` (a value is missing on either side). `maxIncreasePct` values and `minDelta` must be finite, non-negative numbers. A scenario that fails in head fails the whole diff.

## Tests

`node --test packages/core/test`
