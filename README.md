# Nitecap

Website and checkout for Nitecap ready-to-drink cocktails. A pnpm monorepo with two apps:

| App | Stack | What it does |
|---|---|---|
| [`apps/web`](apps/web) | React 19 · Vite · TypeScript · Tailwind v4 · React Router | The website, basket/checkout UI and private order desk |
| [`apps/api`](apps/api) | NestJS · TypeScript | Paystack checkout API: prices, payment initialization, verification, webhooks, order storage (Postgres) and the admin dashboard API |

## Run it locally

Requires Node 22+ and pnpm 10 (`corepack enable`).

```sh
pnpm install
cp apps/api/.env.example apps/api/.env   # fill in test values
pnpm dev                                 # web on http://localhost:5173, API on http://localhost:3000
```

In development the web app proxies `/api/*` to the API, so no CORS setup is needed.

Other scripts (run from the repo root): `pnpm build`, `pnpm test`, `pnpm typecheck`. Target one app with `pnpm dev:web` / `pnpm dev:api`.

## Project layout

```
apps/web/src
  data/site.ts            flavours, prices, contact links — edit copy here
  components/             site chrome (nav, loader, cursor, footer) + shared pieces
  pages/                  one file per route; home sections in pages/home/
  features/checkout/      basket + Paystack state machine (useCheckout)
  hooks/ lib/             scroll/reveal hooks, API client, motion helpers
  styles/                 brand tokens (index.css) + component layers
apps/api/src              Nest modules: checkout, paystack, signing, guards
```

Styling: brand tokens are exposed to Tailwind (`bg-clay`, `text-whip-dim`, `font-serif`, `ease-spring`, `rounded-brand`, `px-gutter`, …). Layout lives in Tailwind utilities; scroll-driven and keyframe-heavy components (loader, manifesto, lineup, collage, cursor) live in `styles/*.css` inside `@layer components`, so utilities can still override them.

## How checkout works

Single cocktail cans cost ₦6,000 and the Strawberry Bliss mocktail ₦5,000, bundles (Solo Night, Date Night, Gift Box, House Party, Girls' Trip) have their own prices, plus a delivery fee by zone (Lagos Mainland ₦3,500, Mainland outskirts ₦10,000, Island ₦5,000, Island outskirts ₦7,000, nationwide ₦15,000; no international delivery). Customers build a basket, enter contact and delivery details, and pay in Paystack's popup.

- The API computes every price; amounts sent from the browser are ignored.
- Each order is signed (HMAC) and attached to the Paystack transaction as metadata, and also saved in Postgres: as unpaid when checkout starts, then paid when Paystack confirms (verification or webhook). A database hiccup never blocks a checkout.
- References are deterministic per checkout attempt, so retries never create a second transaction.
- Payment is confirmed only by server-side verification or a signed webhook — never by the browser.
- The private **admin dashboard** at `/admin` (`/orders` redirects there): sign in with the seeded username and password to see revenue, orders, cans sold, average order, best sellers, delivery areas, and every order with its status (New → Out for delivery → Delivered, or Cancelled). Sessions last 12 hours; 5 wrong passwords lock that username for 15 minutes on that network.
- **Log a sale** on the dashboard records sales made outside the website (in person, WhatsApp, Instagram, Chowdeck, events): date of sale (today or earlier), products and quantities, total paid, optional customer, delivery date (future allowed), address, notes and up to 5 PDF/photo attachments (5 MB each, stored in Postgres, viewable in the order panel). Logged sales count in every stat, show who logged them, can be filtered by channel, and can be deleted; website orders can only be cancelled.

## Deploy (Render)

[`render.yaml`](render.yaml) defines both services:

- **nitecap-web**: static site built from `apps/web` (custom domain goes here). SPA rewrites and redirects from the old `.html` URLs are included.
- **nitecap-server**: Docker web service built from `apps/api/Dockerfile` (Starter plan, always on).

Orders and admin logins live in Postgres 17 on the Hetzner server (`/opt/apps/nitecap`, container `nitecap-postgres`, port 5438). It accepts only TLS connections from the `nitecap` user to the `nitecap` database. The API pins the server's self-signed certificate via `DATABASE_CA_CERT`. Nightly dumps go to `/opt/apps/nitecap/backups` (kept 14 days).

- Password: `ssh hetzner "grep NITECAP_APP_PASSWORD /opt/apps/nitecap/.env"`
- Certificate: `ssh hetzner cat /opt/apps/nitecap/certs/server.crt | pbcopy`
- The Hetzner Cloud Firewall must allow TCP 5438, ideally only from Render's outbound IPs.

API environment variables (set in the Render dashboard):

| Variable | Purpose |
|---|---|
| `PAYSTACK_SECRET_KEY` | `sk_test_…` first, `sk_live_…` after a successful test payment |
| `SITE_URL` | Public website origin, e.g. `https://nitecapcocktail.com`. Paystack returns customers to `SITE_URL/order` |
| `ADMIN_TOKEN` | Signs dashboard sessions (auto-generated). Changing it signs everyone out |
| `DATABASE_URL` | `postgres://nitecap:<password>@91.98.196.78:5438/nitecap` (no `sslmode`; TLS comes from the certificate below) |
| `DATABASE_CA_CERT` | The database's TLS certificate (whole PEM), so the API verifies it's really our server |
| `ADMIN_USERNAME` / `ADMIN_PASSWORD` | Dashboard login, seeded on every start. Change the password here to reset it (old sessions end) |
| `ORDER_SIGNING_KEY` | Signs orders (auto-generated). **Never change it** — older orders would stop verifying. Back it up |
| `CHECKOUT_ENABLED` | Set to `true` once the above are configured |
| `FULFILMENT_OPTIONS` | Optional JSON list of delivery/pickup options |
| `CORS_ORIGINS` | Optional extra allowed origins, comma-separated |

Set the Paystack webhook to `https://nitecap-server.onrender.com/api/paystack/webhook`.

Web build variable: `VITE_API_URL` (defaults to the Render API URL above).
