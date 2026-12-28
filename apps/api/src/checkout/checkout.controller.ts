import { Controller, Get, Post, Req, Res } from '@nestjs/common';
import type { Request, Response } from 'express';
import { Problem } from '../common/problem';
import { readJson } from '../common/body';
import { RawRequest, send } from '../common/http';
import { isDict } from '../common/py';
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
  async webhook(@Req() req: RawRequest, @Res() res: Response): Promise<void> {
    const payload = readJson(req, true);
    if (payload.event === 'charge.success') {
      if (!isDict(payload.data)) throw new Problem('Invalid event.');
      // Re-read the transaction from Paystack (never trust the event body alone) and store it.
      // If saving fails we answer non-200, so Paystack retries the event later.
      await this.checkout.handleChargeSuccess(payload.data);
    }
    send(res, 200, { received: true });
  }
}
