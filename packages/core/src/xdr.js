// Minimal reader for the base64 SorobanTransactionData that simulateTransaction returns.
//
// SorobanTransactionData is: ext, resources { footprint, instructions, diskReadBytes,
// writeBytes }, resourceFee. Everything after the footprint is fixed width, so the last
// 20 bytes are always: instructions (u32), read bytes (u32), write bytes (u32),
// resourceFee (i64) — regardless of the ext variant or how large the footprint is.
// Counting footprint entries needs a walk over every LedgerKey; decodeFootprintCounts does
// that with a reader for just the XDR types a footprint can contain.

const TAIL_BYTES = 20;
// ext (4) + readOnly length (4) + readWrite length (4) + the fixed-width tail.
const MIN_BYTES = 12 + TAIL_BYTES;

/**
 * @param {string} b64
 * @returns {Uint8Array}
 */
export function base64ToBytes(b64) {
  if (typeof b64 !== 'string' || b64.length === 0) {
    throw new TypeError('expected a non-empty base64 string');
  }
  return Uint8Array.from(Buffer.from(b64, 'base64'));
}

/**
 * @param {string} transactionDataB64 base64 SorobanTransactionData
 * @returns {{ instructions: number, readBytes: number, writeBytes: number, resourceFee: bigint }}
 */
export function decodeResourceTail(transactionDataB64) {
  const bytes = base64ToBytes(transactionDataB64);
  if (bytes.length < MIN_BYTES) {
    throw new RangeError(
      `SorobanTransactionData is too short: ${bytes.length} bytes, need at least ${MIN_BYTES}`,
    );
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const start = bytes.length - TAIL_BYTES;
  return {
    instructions: view.getUint32(start),
    readBytes: view.getUint32(start + 4),
    writeBytes: view.getUint32(start + 8),
    resourceFee: view.getBigInt64(start + 12),
  };
}

// XDR types from stellar-xdr (Stellar-transaction.x, Stellar-ledger-entries.x,
// Stellar-contract.x, Stellar-types.x). Every value is a multiple of 4 bytes, big-endian.
const LEDGER_KEY = {
  ACCOUNT: 0,
  TRUSTLINE: 1,
  OFFER: 2,
  DATA: 3,
  CLAIMABLE_BALANCE: 4,
  LIQUIDITY_POOL: 5,
  CONTRACT_DATA: 6,
  CONTRACT_CODE: 7,
  CONFIG_SETTING: 8,
  TTL: 9,
};
// SCVec and SCMap can nest; a real contract data key is never this deep, so deeper input is
// treated as malformed instead of risking a stack overflow.
const MAX_SCVAL_DEPTH = 64;

class XdrReader {
  /** @param {Uint8Array} bytes */
  constructor(bytes) {
    this.bytes = bytes;
    this.view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    this.offset = 0;
  }

  get remaining() {
    return this.bytes.length - this.offset;
  }

  /** @param {number} n */
  skip(n) {
    if (n > this.remaining) {
      throw new RangeError(`XDR ends early: need ${n} bytes at offset ${this.offset}, have ${this.remaining}`);
    }
    this.offset += n;
  }

  u32() {
    const offset = this.offset;
    this.skip(4);
    return this.view.getUint32(offset);
  }

  /** Variable-length opaque or string: a u32 length, then the data padded to 4 bytes. */
  skipVar(max = Infinity) {
    const length = this.u32();
    if (length > max) throw new RangeError(`XDR length ${length} exceeds the limit of ${max}`);
    this.skip((length + 3) & ~3);
  }

  /** An optional value (`T*`): a bool saying whether it is present. */
  present() {
    const flag = this.u32();
    if (flag > 1) throw new RangeError(`invalid XDR optional flag ${flag}`);
    return flag === 1;
  }
}

/** @param {XdrReader} r */
function skipAccountId(r) {
  const type = r.u32();
  if (type !== 0) throw new RangeError(`unknown PublicKey type ${type}`);
  r.skip(32); // ed25519
}

/** @param {XdrReader} r */
function skipClaimableBalanceId(r) {
  const type = r.u32();
  if (type !== 0) throw new RangeError(`unknown ClaimableBalanceID type ${type}`);
  r.skip(32); // Hash
}

/** @param {XdrReader} r */
function skipTrustLineAsset(r) {
  const type = r.u32();
  if (type === 0) return; // native
  if (type === 1 || type === 2) {
    r.skip(type === 1 ? 4 : 12); // asset code
    skipAccountId(r); // issuer
  } else if (type === 3) {
    r.skip(32); // pool share: PoolID
  } else {
    throw new RangeError(`unknown TrustLineAsset type ${type}`);
  }
}

/** @param {XdrReader} r */
function skipScAddress(r) {
  const type = r.u32();
  switch (type) {
    case 0: // account
      return skipAccountId(r);
    case 1: // contract: ContractID
    case 4: // liquidity pool: PoolID
      return r.skip(32);
    case 2: // muxed account: uint64 id, uint256 ed25519
    case 5: // muxed contract: uint64 id, ContractID
      return r.skip(8 + 32);
    case 3: // claimable balance
      return skipClaimableBalanceId(r);
    default:
      throw new RangeError(`unknown SCAddress type ${type}`);
  }
}

/**
 * @param {XdrReader} r
 * @param {number} depth
 */
function skipScVal(r, depth) {
  if (depth > MAX_SCVAL_DEPTH) throw new RangeError('SCVal nested too deeply');
  const type = r.u32();
  switch (type) {
    case 1: // void
    case 20: // ledger key contract instance
      return;
    case 0: // bool
    case 3: // u32
    case 4: // i32
      return r.skip(4);
    case 2: // error: SCErrorType, then a u32 code or an SCErrorCode, both 4 bytes
    case 5: // u64
    case 6: // i64
    case 7: // timepoint
    case 8: // duration
    case 21: // ledger key nonce: int64
      return r.skip(8);
    case 9: // u128
    case 10: // i128
      return r.skip(16);
    case 11: // u256
    case 12: // i256
      return r.skip(32);
    case 13: // bytes
    case 14: // string
    case 22: // executable tag
      return r.skipVar();
    case 15: // symbol
      return r.skipVar(32);
    case 16: // vec
      if (r.present()) {
        for (let n = r.u32(); n > 0; n--) skipScVal(r, depth + 1);
      }
      return;
    case 17: // map
      return skipScMap(r, depth);
    case 18: // address
      return skipScAddress(r);
    case 19: // contract instance: executable, then an optional storage map
      skipContractExecutable(r);
      return skipScMap(r, depth);
    default:
      throw new RangeError(`unknown SCVal type ${type}`);
  }
}

/**
 * An optional SCMap (`SCMap*`): entries of key and value.
 * @param {XdrReader} r
 * @param {number} depth
 */
function skipScMap(r, depth) {
  if (!r.present()) return;
  for (let n = r.u32(); n > 0; n--) {
    skipScVal(r, depth + 1);
    skipScVal(r, depth + 1);
  }
}

/** @param {XdrReader} r */
function skipContractExecutable(r) {
  const type = r.u32();
  if (type === 0) return r.skip(32); // wasm hash
  if (type === 1) return; // Stellar Asset Contract
  if (type === 2) {
    // external ref: executable owner, tag
    skipScAddress(r);
    return r.skipVar();
  }
  throw new RangeError(`unknown ContractExecutable type ${type}`);
}

/** @param {XdrReader} r */
function skipLedgerKey(r) {
  const type = r.u32();
  switch (type) {
    case LEDGER_KEY.ACCOUNT:
      return skipAccountId(r);
    case LEDGER_KEY.TRUSTLINE:
      skipAccountId(r);
      return skipTrustLineAsset(r);
    case LEDGER_KEY.OFFER:
      skipAccountId(r);
      return r.skip(8); // offerID
    case LEDGER_KEY.DATA:
      skipAccountId(r);
      return r.skipVar(64); // dataName
    case LEDGER_KEY.CLAIMABLE_BALANCE:
      return skipClaimableBalanceId(r);
    case LEDGER_KEY.LIQUIDITY_POOL:
    case LEDGER_KEY.CONTRACT_CODE:
    case LEDGER_KEY.TTL:
      return r.skip(32); // PoolID or Hash
    case LEDGER_KEY.CONTRACT_DATA:
      skipScAddress(r);
      skipScVal(r, 0);
      return r.skip(4); // durability
    case LEDGER_KEY.CONFIG_SETTING:
      return r.skip(4); // ConfigSettingID
    default:
      throw new RangeError(`unknown LedgerKey type ${type}`);
  }
}

/**
 * Count the ledger entries a call reads and writes, from base64 `SorobanTransactionData`.
 * Throws if the data is not well-formed XDR or does not end with the fixed-width tail.
 *
 * @param {string} transactionDataB64 base64 SorobanTransactionData
 * @returns {{ readOnlyEntries: number, readWriteEntries: number }}
 */
export function decodeFootprintCounts(transactionDataB64) {
  const r = new XdrReader(base64ToBytes(transactionDataB64));
  const ext = r.u32();
  if (ext === 1) {
    // SorobanResourcesExtV0: indices of archived entries in the read-write footprint
    r.skip(4 * r.u32());
  } else if (ext !== 0) {
    throw new RangeError(`unknown SorobanTransactionData ext ${ext}`);
  }
  const readOnlyEntries = r.u32();
  for (let i = 0; i < readOnlyEntries; i++) skipLedgerKey(r);
  const readWriteEntries = r.u32();
  for (let i = 0; i < readWriteEntries; i++) skipLedgerKey(r);
  if (r.remaining !== TAIL_BYTES) {
    throw new RangeError(`expected ${TAIL_BYTES} bytes after the footprint, found ${r.remaining}`);
  }
  return { readOnlyEntries, readWriteEntries };
}
