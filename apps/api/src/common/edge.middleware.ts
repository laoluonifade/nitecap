import type { NextFunction, Request, Response } from 'express';
import { Problem } from './problem';
import { applyBaseHeaders, header, origins, RawRequest, send, sendError } from './http';

export const MAX_BODY_BYTES = 32768;
const BODY_ROUTES = new Set(['/api/orders', '/api/verify', '/api/paystack/webhook', '/api/admin/login']);
const STATUS_ROUTE = /^\/api\/admin\/orders\/NC-[a-f0-9]{32}\/status$/;
const takesBody = (path: string) => BODY_ROUTES.has(path) || STATUS_ROUTE.test(path);

export function pathOf(req: Request): string {
  const url = req.originalUrl ?? req.url;
  const q = url.indexOf('?');
  return q === -1 ? url : url.slice(0, q);
}

/** The fallback branch of server.py's dispatch() for anything no route handled. */
export function unmatched(method: string, path: string): Problem {
  if (path.startsWith('/api/')) return new Problem('Endpoint not found.', 404);
  if (method !== 'GET') return new Problem('Method not allowed.', 405);
  return new Problem('Page not found.', 404);
}

function readBody(req: Request, length: number): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let total = 0;
    req.on('data', (chunk: Buffer) => {
      if (total < length) chunks.push(chunk.subarray(0, length - total));
      total += chunk.length;
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

/**
 * Runs before Nest routing for every request:
 * - security + CORS headers (CORS only for allowed origins),
 * - OPTIONS preflight and HEAD handled exactly like server.py (Express would otherwise auto-answer them),
 * - POST bodies for the JSON endpoints (checkout, webhook, admin login and status changes): Content-Length must be 1..32768 bytes, raw bytes kept on
 *   req.rawBody (needed for the webhook HMAC). Content-Type is not consulted, as in server.py.
 */
export function edgeMiddleware(req: Request, res: Response, next: NextFunction): void {
  applyBaseHeaders(req, res);
  try {
    const path = pathOf(req);
    if (req.method === 'OPTIONS' && path.startsWith('/api/')) {
      const origin = header(req, 'origin');
      if (origin === undefined || !origins().has(origin)) throw new Problem('Request origin not allowed.', 403);
      send(res, 200, {});
      return;
    }
    if (req.method === 'OPTIONS' || req.method === 'HEAD') throw unmatched(req.method, path);
    if (req.method === 'POST' && takesBody(path)) {
      const declared = header(req, 'content-length');
      const length = declared ? Number(declared) : 0;
      if (!Number.isInteger(length)) throw new Problem('Invalid request.');
      if (!(length > 0 && length <= MAX_BODY_BYTES)) throw new Problem('Request too large or empty.', 413);
      readBody(req, length).then(
        (raw) => {
          (req as RawRequest).rawBody = raw;
          next();
        },
        (error) => sendError(res, error),
      );
      return;
    }
    next();
  } catch (error) {
    sendError(res, error);
  }
}
