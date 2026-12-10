import type { Request, Response } from 'express';
import { timingSafeEqual } from 'node:crypto';
import { dumps } from './py';
import { Problem } from './problem';
import { log } from './log';

/** Request with the raw POST body captured by the edge middleware. */
export interface RawRequest extends Request {
  rawBody?: Buffer;
}

const ALWAYS_ALLOWED = [
  'https://nitecapcocktail.com',
  'https://www.nitecapcocktail.com',
  'https://nitecap-checkout.onrender.com',
];

const rstripSlash = (value: string) => value.replace(/\/+$/, '');

/** SITE_URL, the production origins, and any extra CORS_ORIGINS (comma separated, e.g. local dev). */
export function origins(): Set<string> {
  const extra = (process.env.CORS_ORIGINS ?? '').split(',').map((o) => rstripSlash(o.trim()));
  const all = new Set([rstripSlash(process.env.SITE_URL ?? ''), ...ALWAYS_ALLOWED, ...extra]);
  all.delete('');
  return all;
}

export function header(req: Request, name: string): string | undefined {
  const value = req.headers[name];
  return Array.isArray(value) ? value[0] : value;
}

/** hmac.compare_digest for str: ASCII-only (TypeError otherwise), constant time for equal lengths. */
export function compareDigest(a: string, b: string): boolean {
  if (/[^\x00-\x7f]/.test(a) || /[^\x00-\x7f]/.test(b)) {
    throw new TypeError('comparing strings with non-ASCII characters is not supported');
  }
  const x = Buffer.from(a, 'latin1');
  const y = Buffer.from(b, 'latin1');
  if (x.length !== y.length) {
    timingSafeEqual(y, y);
    return false;
  }
  return timingSafeEqual(x, y);
}

/** Security headers on every response; CORS headers only for allowed origins. */
export function applyBaseHeaders(req: Request, res: Response): void {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('Referrer-Policy', 'same-origin');
  res.setHeader('X-Frame-Options', 'SAMEORIGIN');
  const origin = header(req, 'origin');
  if (origin !== undefined && origins().has(origin)) {
    res.setHeader('Access-Control-Allow-Origin', origin);
    res.setHeader('Vary', 'Origin');
    res.setHeader('Access-Control-Allow-Methods', 'GET, POST, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Authorization');
  }
}

/** Serialize like Python's json.dumps(value) and send. */
export function send(res: Response, status: number, value: unknown): void {
  const body = Buffer.from(dumps(value), 'utf8');
  res.status(status);
  res.setHeader('Content-Type', 'application/json; charset=utf-8');
  res.setHeader('Content-Length', String(body.length));
  res.end(body);
}

export function sendProblem(res: Response, error: Problem): void {
  send(res, error.status, { error: error.message, reference: error.reference });
}

export const GENERIC_FAILURE = 'Something went wrong. Please retry or contact Nitecap.';

/** The catch-all from server.py's app(): Problems render as-is, anything else is a 500 without details. */
export function sendError(res: Response, error: unknown): void {
  if (res.headersSent) {
    res.end();
    return;
  }
  if (error instanceof Problem) {
    sendProblem(res, error);
    return;
  }
  log('Checkout request failed; inspect server health.');
  send(res, 500, { error: GENERIC_FAILURE });
}
