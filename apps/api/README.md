# @nitecap/api

NestJS port of the stateless Paystack checkout that used to live in `server.py`. No database: each
order is attached to its Paystack transaction as signed metadata, and Paystack is the durable record.
This service no longer serves the storefront; `apps/web` is deployed separately as a static site.

```sh
pnpm --filter @nitecap/api dev     # watch mode
pnpm --filter @nitecap/api test    # Jest + supertest, Paystack mocked
pnpm --filter @nitecap/api build && pnpm --filter @nitecap/api start
docker build -f apps/api/Dockerfile .   # from the repo root
```

Endpoints: `GET /health`, `GET /api/catalog`, `GET /api/admin/orders?page=N` (Bearer `ADMIN_TOKEN`),
`POST /api/orders`, `POST /api/verify`, `POST /api/paystack/webhook`, and `OPTIONS` preflight on `/api/*`.

Environment variables are listed in `.env.example`. Notes:

- `ORDER_SIGNING_KEY` must stay identical to the value the Python server used; order signatures and
  references are byte-compatible with it.
- `CORS_ORIGINS` (new, optional) adds comma-separated browser origins, such as `http://localhost:5173`
  for local web development. It applies to CORS headers, preflight, and the Origin check on POSTs.
- Paystack now returns customers to `${SITE_URL}/order` (it was `/order.html`).
- Set the Paystack webhook URL to `<api origin>/api/paystack/webhook`.
