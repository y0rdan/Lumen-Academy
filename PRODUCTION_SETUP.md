# Lumen production setup

Lumen runs as one Cloudflare Worker that serves the built app and the `/api` routes. Stripe, email, and a custom domain stay off until you set secrets. Local `npm run dev`, `npm test`, and preview deploys do not need a paid database or a live Stripe account.

## 1. Install and verify locally

```bash
npm install
npm test
npm run typecheck
npm run build
npm run dev
```

With no secrets, accounts and decks use an in-memory store inside the dev server (data resets when the process stops). Password reset tokens are printed in the server log. Checkout returns **Billing not yet enabled in this preview** and does not charge a card. Guests can still study from `localStorage`.

Optional local env (never prefix secrets with `VITE_`):

| Variable | Purpose |
| --- | --- |
| `LLM_API_KEY` or `Open_router_API` | OpenAI-compatible model key. Either one is enough. |
| `LLM_API_URL` | `https://openrouter.ai/api/v1/chat/completions`, matching the live Worker. |
| `LLM_MODEL` | `openrouter/free`, matching the live Worker. |
| `SESSION_SECRET` | Signs session cookies. A dev fallback is used outside production. |
| `APP_ENV=production` | Requires `SESSION_SECRET`, sets `Secure` cookies, and hides the preview Pro toggle unless `ENABLE_PREVIEW_PRO_TOGGLE=true`. |
| `ENABLE_PREVIEW_PRO_TOGGLE` | `true` keeps the on-device Pro preview. Production leaves it off unless this is `true`. |
| `STRIPE_SECRET_KEY` | Stripe secret. Use a test key (`sk_test_...`) until you are ready. |
| `STRIPE_WEBHOOK_SECRET` | Signing secret (`whsec_...`). |
| `STRIPE_PRICE_ID_PRO_MONTHLY` | Price id for the $9.99 monthly plan. |
| `STRIPE_PRICE_ID_PRO_ANNUAL` | Price id for the $59.99 yearly plan. |
| `STRIPE_PRICE_ID_PRO_SEMESTER` | Optional price id for the $29.99 semester pass. |
| `RESEND_API_KEY` and `EMAIL_FROM` | Send password reset mail through Resend. |
| `SMTP_WEBHOOK_URL` | Alternative: POST `{ to, subject, text, resetUrl }` to your own mail hook. |
| `APP_URL` | Public origin used in reset links, such as `https://study.example.com`. |
| `VITE_API_BASE` | Optional absolute API origin for a later Capacitor shell. Leave empty for same-origin `/api`. |

`/api/checkout` remains a non-charging compatibility route. The app uses `/api/billing/checkout` and `/api/billing/portal`.

## 2. Create D1 and migrate

The live Worker uses the existing D1 database `lumen-db`. `wrangler.toml` already binds it:

```toml
[[d1_databases]]
binding = "DB"
database_name = "lumen-db"
database_id = "b228dacd-e38c-4d14-9131-853e5f647f30"
migrations_dir = "migrations"
```

If you switch the project to `wrangler.jsonc`, do not keep both config files. Use:

```jsonc
"d1_databases": [
  {
    "binding": "DB",
    "database_name": "lumen-db",
    "database_id": "b228dacd-e38c-4d14-9131-853e5f647f30",
    "migrations_dir": "migrations"
  }
]
```

Apply the schema:

```bash
npx wrangler d1 migrations apply lumen-db --local
npx wrangler d1 migrations apply lumen-db --remote
```

`migrations/0001_init.sql` creates `users`, `sessions`, `password_resets`, `decks`, `cards`, `study_progress`, `quiz_attempts`, `usage_events`, `stripe_events`, and `rate_limits`. `migrations/0002_exam_study_guide.sql` adds `decks.study_guide`, `decks.exam_questions`, readiness JSON columns on `study_progress`, plus `exam_attempts` and `missed_questions`. Apply both before production traffic uses the exam simulator.

Apply `0001_init.sql`, `0002_exam_study_guide.sql`, and `0003_password_iterations.sql` before production traffic. Do not deploy against a database that is missing those migrations. Local tests still use the in-memory store.

## 3. Secrets and deploy

```bash
npm run build
npx wrangler secret put SESSION_SECRET
npx wrangler secret put LLM_API_KEY
# or: npx wrangler secret put Open_router_API
npx wrangler secret put STRIPE_SECRET_KEY
npx wrangler secret put STRIPE_WEBHOOK_SECRET
npx wrangler secret put STRIPE_PRICE_ID_PRO_MONTHLY
npx wrangler secret put STRIPE_PRICE_ID_PRO_ANNUAL
npx wrangler secret put RESEND_API_KEY
npx wrangler secret put EMAIL_FROM
npx wrangler deploy
```

`wrangler.toml` already sets `APP_ENV = "production"`, `APP_URL = "https://lumen.yordan-borges.workers.dev"`, and `ENABLE_PREVIEW_PRO_TOGGLE = "false"`. Production requires `SESSION_SECRET`. Add a custom domain on the Worker when you are ready.

Passwords are PBKDF2-SHA256. New hashes request 600,000 iterations. Deployed Workers still reject counts above 100,000, and the free plan has a 10ms CPU budget, so the hasher falls back to 100,000 and stores the count that actually ran. Existing 100,000 hashes keep working and are re-hashed on the next successful login when the runtime allows a higher count. Apply `migrations/0003_password_iterations.sql` before deploying this change.

## 4. Stripe test, then live

1. In the Stripe test dashboard, create recurring prices for monthly ($9.99) and annual ($59.99). Optionally add the semester pass ($29.99).
2. Put the test secret and those price ids in Worker secrets.
3. `stripe listen --forward-to http://127.0.0.1:8787/api/billing/webhook` locally, or add an endpoint in the dashboard:
   - URL: `https://<your-worker-host>/api/billing/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
4. Copy the endpoint signing secret to `STRIPE_WEBHOOK_SECRET`.
5. Sign up in the app, choose a plan, and pay with Stripe’s test card `4242 4242 4242 4242`. The webhook sets `plan=pro` on that user. No live charge happens while the secret key starts with `sk_test_`.
6. To go live, repeat the price and webhook setup in live mode and replace the secrets with live values. Keep `charged` behavior on Stripe’s side; Lumen never stores card numbers.

Free accounts: 2 decks you create, 20,000 characters per generation, 30 model generations per UTC month. Pro: no deck cap, 80,000 characters, 400 model generations per UTC month. Past those model quotas, Lumen still builds cards with the local extractor.

## 5. Installable app and a future Capacitor shell

`manifest.webmanifest`, the apple web-app meta tags, and the icons let people use **Add to Home Screen** on iOS and Android. A small service worker caches the shell only; `/api` is always networked.

API calls are same-origin (`/api/...`) unless `VITE_API_BASE` is set at build time. Point that at the Worker origin if you later wrap the static build in Capacitor. Routing is a normal SPA. The Worker assets `not_found_handling` setting serves `index.html` for client routes.

## 6. What stays safe at $0

- No `VITE_` secret is required.
- Missing Stripe, Resend, SMTP, and D1 do not crash the Worker.
- The preview Pro toggle cannot raise server limits. Server plan comes from D1 after a verified webhook.
- `DISABLE_GENERATION=true` makes `/api/generate` return 503.
