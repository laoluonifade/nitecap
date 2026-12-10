import { Injectable } from '@nestjs/common';
import { Problem } from '../common/problem';
import { Dict, get, item, pyEq, pyIter, pyLt } from '../common/py';
import { PaystackService } from '../paystack/paystack.service';
import { ready, textField, validate } from './orders';
import { extract, orderReference, signature } from './signing';

@Injectable()
export class CheckoutService {
  constructor(private readonly paystack: PaystackService) {}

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
    return {
      reference,
      status: get(payment, 'status') === 'success' ? 'paid' : 'pending',
      amount: item(record, 'amount'),
      charged_amount: item(payment, 'amount'),
      currency: 'NGN',
    };
  }

  /** One page (100 provider transactions) of signed Nitecap orders, for the private order desk. */
  async listOrders(page: number): Promise<Dict> {
    const result = await this.paystack.request('/transaction?perPage=100&page=' + page);
    const orders: Dict[] = [];
    for (const payment of pyIter(item(result, 'data'))) {
      const ref = get(payment, 'reference', '');
      if (typeof ref !== 'string' || !ref.startsWith('NC-')) continue;
      let record: Dict;
      try {
        record = extract(payment);
      } catch (error) {
        if (error instanceof Problem) continue;
        throw error;
      }
      const paid = get(payment, 'status') === 'success';
      orders.push({
        reference: item(record, 'reference'),
        payload: item(record, 'order'),
        amount: item(record, 'amount'),
        charged_amount: item(payment, 'amount'),
        created_at: item(record, 'created_at'),
        paid_at: paid ? get(payment, 'paid_at') : null,
        status: paid ? 'paid' : get(payment, 'status', 'pending'),
      });
    }
    const pagination = get(result, 'meta', {});
    return { orders, page, has_more: pyLt(page, get(pagination, 'pageCount', page)) };
  }
}
