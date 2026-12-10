import { INestApplication } from '@nestjs/common';
import { ExpressAdapter } from '@nestjs/platform-express';
import express from 'express';
import { edgeMiddleware } from './common/edge.middleware';

/**
 * Express instance with server.py's exact path matching (case-sensitive, no trailing-slash
 * leniency) and no framework headers. Must be configured before Nest registers routes.
 */
export function createAdapter(): ExpressAdapter {
  const server = express();
  server.set('case sensitive routing', true);
  server.set('strict routing', true);
  server.disable('x-powered-by');
  server.disable('etag');
  return new ExpressAdapter(server);
}

/**
 * Nest's JSON body parser is disabled (bodyParser: false at creation): server.py ignored
 * Content-Type, capped bodies at 32768 bytes and needs the exact raw bytes for the webhook
 * HMAC, so edgeMiddleware reads the body itself and stores it on req.rawBody.
 */
export function configureApp(app: INestApplication): INestApplication {
  app.use(edgeMiddleware);
  return app;
}
