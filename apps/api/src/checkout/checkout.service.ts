import { Injectable } from '@nestjs/common';
import { Problem } from '../common/problem';
import { log } from '../common/log';
import { Dict, get, item, pyEq } from '../common/py';
import { OrderStore } from '../orders/order-store.service';
import { PaystackService } from '../paystack/paystack.service';
import { ready, textField, validate } from './orders';
import { extract, orderReference, signature } from './signing';

@Injectable()
export class CheckoutService {
  constructor(private readonly paystack: PaystackService, private readonly store: OrderStore) {}

  /** Saving to our database must never break a customer's checkout or payment check. */
  private async quietly(what: string, task: () => Promise<void>): Promise<void> {
    try {
      await task();
    } catch (error) {
      log(`orders: could not ${what} (${error instanceof Error ? error.message.slice(0, 120) : 'unknown error'})`);
    }
  }

  /** Creates (or idempotently re-reads) the Paystack transaction for a browser checkout. */
  async initialize(payload: Dict): Promise<Dict> {
    if (!ready()) {
      throw new Problem('Online checkout is being prepared. Please contact hi@nitecapcocktail.com.', 503);
    }
    const [clean, amount] = validate(payload);
    const requestId = textField(payload, 'request_id', 80, 20);
    if (!/^[a-zA-Z0-9-]{20,80}$/.test(requestId)) throw new Problem('Invalid checkout request.');
    const reference = orderReference(requestId);
    try {
      // Verify first: the same request_id always maps to the same reference, so a retry
      // never creates a second transaction.
      const existing = await this.paystack.request('/transaction/verify/' + reference, undefined, true);
      if (existing) {
        const data = item(existing, 'data');
        const saved = extract(data);
        if (!pyEq(item(saved, 'order'), clean) || !pyEq(item(saved, 'amount'), amount)) {
          throw new Problem('Your basket changed. Please start a new checkout.', 409);
        }
        if (get(data, 'status') === 'success') return { reference, status: 'paid' };
        throw new Problem(
          'This payment was already started. Check payment status or contact Nitecap before paying again.', 409);
      }
      const record = {
        version: 1, reference, order: clean, amount, created_at: Math.floor(Date.now() / 1000),
      };
      const fields: Array<[string, string, string]> = [
        ['Order', 'order_reference', reference],
        ['Cans', 'cart_items', clean.items.map((i) => `${i.name} x ${i.quantity}`).join('; ')],
        ['Customer', 'customer_name', clean.customer.name],
        ['Phone', 'customer_phone', clean.customer.phone],
        ['Delivery', 'delivery_address', clean.address],
        ['When', 'delivery_slot', clean.schedule?.label ?? 'As soon as possible'],
        ['Notes', 'order_notes', clean.notes],
      ];
      const result = await this.paystack.request('/transaction/initialize', {
        reference,
        email: clean.customer.email,
        amount,
        currency: 'NGN',
        callback_url: (process.env.SITE_URL ?? '').replace(/\/+$/, '') + '/order',
        metadata: {
          nitecap_order: record,
          nitecap_signature: signature(record),
          custom_fields: fields.map(([name, key, value]) => ({ display_name: name, variable_name: key, value })),
        },
      });
      const data = item(result, 'data');
      if (!pyEq(get(data, 'reference'), reference) || typeof get(data, 'access_code') !== 'string') {
        throw new Problem('Unable to start payment. Please contact Nitecap.', 502);
      }
      await this.quietly('save checkout', () =>
        this.store.recordCheckout(reference, clean, amount, new Date(record.created_at * 1000)));
      return { reference, access_code: get(data, 'access_code') };
    } catch (error) {
      if (error instanceof Problem) error.reference = reference;
      throw error;
    }
  }

  /** Payment status as Paystack reports it; the browser can never mark an order paid. */
  async verify(reference: string): Promise<Dict> {
    if (!/^NC-[a-f0-9]{32}$/.test(reference)) throw new Problem('Invalid order reference.');
    const result = await this.paystack.request('/transaction/verify/' + encodeURIComponent(reference), undefined, true);
    if (result === null) throw new Problem('Payment has not been started. Please retry checkout.', 404);
    const payment = item(result, 'data');
    const record = extract(payment);
    if (get(payment, 'status') === 'success') {
      await this.quietly('record payment', () => this.store.recordPayment(record, payment));
    }
    return {
      reference,
      status: get(payment, 'status') === 'success' ? 'paid' : 'pending',
      amount: item(record, 'amount'),
      charged_amount: item(payment, 'amount'),
      currency: 'NGN',
    };
  }

  /** Paystack webhook: confirm the transaction with Paystack itself, then store it as paid. */
  async handleChargeSuccess(event: Dict): Promise<void> {
    const reference = get(event, 'reference');
    if (typeof reference !== 'string' || !/^NC-[a-f0-9]{32}$/.test(reference) || !this.store.enabled) return;
    const result = await this.paystack.request('/transaction/verify/' + reference, undefined, true);
    if (!result) return;
    const payment = item(result, 'data');
    if (get(payment, 'status') !== 'success') return;
    await this.store.recordPayment(extract(payment), payment);
  }
}
