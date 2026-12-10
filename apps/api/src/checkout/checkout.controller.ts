import { Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { createHmac } from 'node:crypto';
import { Problem } from '../common/problem';
import { compareDigest, header, origins, RawRequest, send } from '../common/http';
import { Dict, isDict, parseJsonBytes, pyStrip } from '../common/py';
import { CheckoutService } from './checkout.service';
import { catalogProducts, fulfilment, ready, scheduleConfig, textField } from './orders';

@Controller()
export class CheckoutController {
  constructor(private readonly checkout: CheckoutService) {}

  @Get('health')
  health(@Res() res: Response): void {
    send(res, 200, { ok: true });
  }

  @Get('api/catalog')
  catalog(@Res() res: Response): void {
    const products = catalogProducts();
    const options = fulfilment();
    send(res, 200, { products, fulfilment: options, schedule: scheduleConfig(), enabled: ready() });
  }

  @Get('api/admin/orders')
  async adminOrders(@Req() req: Request, @Res() res: Response): Promise<void> {
    const token = process.env.ADMIN_TOKEN ?? '';
    if ([...token].length < 32 || !compareDigest(header(req, 'authorization') ?? '', 'Bearer ' + token)) {
      throw new Problem('Unauthorized.', 401);
    }
    send(res, 200, await this.checkout.listOrders(parsePage(req.originalUrl)));
  }

  @Post('api/orders')
  async orders(@Req() req: RawRequest, @Res() res: Response): Promise<void> {
    send(res, 200, await this.checkout.initialize(readJson(req, false)));
  }

  @Post('api/verify')
  async verify(@Req() req: RawRequest, @Res() res: Response): Promise<void> {
    const payload = readJson(req, false);
    send(res, 200, await this.checkout.verify(textField(payload, 'reference', 40)));
  }

  @Post('api/paystack/webhook')
  webhook(@Req() req: RawRequest, @Res() res: Response): void {
    const payload = readJson(req, true);
    if (payload.event === 'charge.success' && !isDict(payload.data)) throw new Problem('Invalid event.');
    // Paystack is the durable record: acknowledge authenticated events without local side
    // effects. The verification/list APIs independently validate the signed order and the
    // provider-requested amount before displaying PAID.
    send(res, 200, { received: true });
  }
}

/** Webhook: HMAC-SHA512 of the raw body. Browser endpoints: reject foreign Origins. Then parse JSON. */
function readJson(req: RawRequest, webhook: boolean): Dict {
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

/** urllib.parse.unquote(..., errors="replace") after "+" -> " " (as parse_qs does). */
function unquotePlus(value: string): string {
  const bytes: number[] = [];
  const s = value.replaceAll('+', ' ');
  for (let i = 0; i < s.length; i++) {
    const hex = s.slice(i + 1, i + 3);
    if (s[i] === '%' && /^[0-9a-fA-F]{2}$/.test(hex)) {
      bytes.push(parseInt(hex, 16));
      i += 2;
    } else {
      const cp = s.codePointAt(i)!;
      if (cp > 0xffff) i++;
      bytes.push(...Buffer.from(String.fromCodePoint(cp), 'utf8'));
    }
  }
  return new TextDecoder('utf-8').decode(Uint8Array.from(bytes));
}

/** int(parse_qs(query).get("page", ["1"])[0]) restricted to 1..10000. */
function parsePage(url: string): number {
  const q = url.indexOf('?');
  let value = '1';
  if (q !== -1) {
    for (const pair of url.slice(q + 1).split('&')) {
      const eq = pair.indexOf('=');
      if (eq === -1 || eq === pair.length - 1) continue; // parse_qs drops blank values
      if (unquotePlus(pair.slice(0, eq)) === 'page') {
        value = unquotePlus(pair.slice(eq + 1));
        break;
      }
    }
  }
  const text = pyStrip(value);
  const page = /^[+-]?[0-9]+(_[0-9]+)*$/.test(text) ? Number(text.replaceAll('_', '')) : NaN;
  if (!(page >= 1 && page <= 10000)) throw new Problem('Invalid page.');
  return page;
}
