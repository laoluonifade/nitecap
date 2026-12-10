import { Injectable } from '@nestjs/common';
import { Problem } from '../common/problem';
import { log } from '../common/log';
import { Dict, dumps, get, isDict, parseJson } from '../common/py';

export const PAYSTACK_API = 'https://api.paystack.co';
export const PAYSTACK_TIMEOUT_MS = 18_000;

/** Thrown internally for non-2xx answers (urllib's HTTPError). */
class HttpError extends Error {
  constructor(readonly code: number, readonly body: string) {
    super(`HTTP ${code}`);
  }
}

class Unreachable extends Error {}

/**
 * Thin Paystack REST client. Paystack is the durable order store, so callers rely on:
 * - a resolved value always having `status: true`,
 * - `missingOk` turning "transaction not found" answers into null,
 * - every other failure becoming a 502 Problem (no secrets or customer data logged).
 */
@Injectable()
export class PaystackService {
  async request(path: string, payload?: unknown, missingOk = false): Promise<Dict | null> {
    const key = process.env.PAYSTACK_SECRET_KEY;
    if (key === undefined) throw new TypeError('PAYSTACK_SECRET_KEY is not set');
    try {
      const text = await this.fetchText(path, key, payload);
      let result: unknown;
      try {
        result = parseJson(text);
      } catch {
        throw new Unreachable();
      }
      if (get(result, 'status') !== true) throw new Unreachable();
      return result as Dict;
    } catch (error) {
      if (error instanceof HttpError) return this.rejected(path, error, missingOk);
      if (error instanceof Unreachable) {
        throw new Problem('Could not reach Paystack. Please check payment status before retrying.', 502);
      }
      throw error;
    }
  }

  private async fetchText(path: string, key: string, payload: unknown): Promise<string> {
    let response: Response;
    let text: string;
    try {
      response = await fetch(PAYSTACK_API + path, {
        method: payload !== undefined ? 'POST' : 'GET',
        body: payload !== undefined ? dumps(payload) : undefined,
        headers: {
          Authorization: 'Bearer ' + key,
          'Content-Type': 'application/json',
          'User-Agent': 'NitecapCheckout/1.0 (+https://nitecapcocktail.com)',
        },
        signal: AbortSignal.timeout(PAYSTACK_TIMEOUT_MS),
      });
      text = await response.text();
    } catch {
      // Network failure, DNS, TLS, timeout or aborted body read.
      throw new Unreachable();
    }
    if (response.status < 200 || response.status >= 300) throw new HttpError(response.status, text);
    return text;
  }

  private rejected(path: string, error: HttpError, missingOk: boolean): null {
    if (error.code === 403) {
      let providerMessage: unknown;
      try {
        providerMessage = get(parseJson(error.body), 'message', '');
      } catch (parseError) {
        if (parseError instanceof TypeError) throw parseError; // non-dict JSON: AttributeError in server.py
        providerMessage = 'non-JSON gateway response';
      }
      // Diagnostic category only; never print API keys or request/customer data.
      const lowered = String(providerMessage).toLowerCase();
      const category = ['ip', 'permission', 'key', 'disabled', 'blocked'].find((w) => lowered.includes(w)) ?? 'gateway';
      log('Paystack forbidden category: ' + category);
    }
    if (missingOk && [400, 403, 404].includes(error.code)) {
      let message = '';
      try {
        const parsed = parseJson(error.body);
        const value = isDict(parsed) ? get(parsed, 'message', '') : null;
        message = typeof value === 'string' ? value.toLowerCase() : '';
      } catch {
        message = '';
      }
      if (error.code === 404 || message.includes('not found') || message.includes('invalid transaction reference')) {
        return null;
      }
    }
    const action = path.startsWith('/transaction/verify/') ? 'verification' : 'initialization';
    log(`Paystack request rejected: HTTP ${error.code} on ${action}`);
    throw new Problem('Paystack could not complete the request. Please check payment status before retrying.', 502);
  }
}
