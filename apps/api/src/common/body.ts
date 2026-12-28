import { createHmac } from 'node:crypto';
import { Problem } from './problem';
import { compareDigest, header, origins, RawRequest } from './http';
import { Dict, isDict, parseJsonBytes } from './py';

/** Webhook: HMAC-SHA512 of the raw body. Browser endpoints: reject foreign Origins. Then parse JSON. */
export function readJson(req: RawRequest, webhook: boolean): Dict {
  const raw = req.rawBody ?? Buffer.alloc(0);
  if (webhook) {
    const secret = process.env.PAYSTACK_SECRET_KEY ?? '';
    const expected = createHmac('sha512', Buffer.from(secret, 'utf8')).update(raw).digest('hex');
    if (!secret || !compareDigest(expected, header(req, 'x-paystack-signature') ?? '')) {
      throw new Problem('Invalid signature.', 401);
    }
  } else {
    const origin = header(req, 'origin');
    if (origin && !origins().has(origin)) throw new Problem('Request origin not allowed.', 403);
  }
  let payload: unknown;
  try {
    payload = parseJsonBytes(raw);
  } catch {
    throw new Problem('Invalid JSON.');
  }
  if (!isDict(payload)) throw new Problem('Invalid request.');
  return payload;
}

