import { createHmac } from 'node:crypto';
import { Problem } from '../common/problem';
import { compareDigest } from '../common/http';
import { canonicalJson, Dict, get, isDict, isInt, parseJson, pyEq, pyLt } from '../common/py';

/**
 * HMAC-SHA256 (hex) of the canonical record. The canonical form is byte-identical to Python's
 * json.dumps(record, sort_keys=True, separators=(",", ":"), ensure_ascii=False), so orders signed
 * by the old server.py still verify.
 */
export function signature(record: unknown): string {
  const key = process.env.ORDER_SIGNING_KEY ?? '';
  if ([...key].length < 32) throw new Problem('Checkout is not configured.', 503);
  const canonical = canonicalJson(record);
  // Python's str.encode() raises on lone surrogates instead of substituting U+FFFD.
  if (!canonical.isWellFormed()) throw new TypeError('canonical record is not encodable as UTF-8');
  return createHmac('sha256', Buffer.from(key, 'utf8')).update(Buffer.from(canonical, 'utf8')).digest('hex');
}

/** Deterministic Paystack reference: retries of the same checkout reuse one transaction. */
export function orderReference(requestId: string): string {
  const key = process.env.ORDER_SIGNING_KEY ?? '';
  return 'NC-' + createHmac('sha256', Buffer.from(key, 'utf8')).update(requestId, 'utf8').digest('hex').slice(0, 32);
}

/** Returns the signed Nitecap order attached to a Paystack transaction, after integrity checks. */
export function extract(payment: unknown): Dict {
  let metadata = get(payment, 'metadata');
  if (typeof metadata === 'string') {
    try {
      metadata = parseJson(metadata);
    } catch {
      metadata = null;
    }
  }
  if (!isDict(metadata) || !isDict(get(metadata, 'nitecap_order'))) {
    throw new Problem('Nitecap order not found.', 404);
  }
  const record = metadata.nitecap_order as Dict;
  const supplied = get(metadata, 'nitecap_signature', '');
  if (typeof supplied !== 'string' || !compareDigest(signature(record), supplied)) {
    throw new Problem('Order integrity check failed. Please contact Nitecap.', 409);
  }
  const amount = get(payment, 'amount');
  if (!pyEq(get(record, 'version'), 1)
    || !pyEq(get(record, 'reference'), get(payment, 'reference'))
    || !pyEq(get(record, 'amount'), get(payment, 'requested_amount', amount))
    || !isInt(amount)
    || pyLt(amount, get(record, 'amount', 0))
    || !pyEq(get(payment, 'currency'), 'NGN')) {
    throw new Problem('Payment details do not match this order. Please contact Nitecap.', 409);
  }
  return record;
}
