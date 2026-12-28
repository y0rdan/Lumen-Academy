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
| `LLM_API_URL` | Set to `https://openrouter.ai/api/v1/chat/completions`. |
| `LLM_MODEL` | Set to `openrouter/free`. |
| `LLM_MODEL_PRO` | Higher-powered OpenRouter model used only for active or trialing Pro members. If it is unset or the Pro request fails, generation falls back to `LLM_MODEL`. |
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
| `APP_URL` | Public origin used in reset links: `https://lumen-academy.yordan-borges.workers.dev`. |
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

Do not point this binding at another product database. Do not drop or truncate tables on `lumen-db`. Existing accounts, decks, cards, and progress stay in place.

If you ever need a brand-new empty database:

```bash
npx wrangler d1 create lumen-db
```

Inspect the live schema and applied migrations before changing production:

```bash
npx wrangler d1 migrations list lumen-db --remote
npx wrangler d1 execute lumen-db --remote --command "SELECT name FROM sqlite_master WHERE type='table' ORDER BY name;"
npx wrangler d1 execute lumen-db --remote --command "PRAGMA table_info(users);"
npx wrangler d1 execute lumen-db --remote --command "PRAGMA table_info(decks);"
npx wrangler d1 execute lumen-db --remote --command "PRAGMA table_info(study_progress);"
```

Apply the schema:

```bash
npx wrangler d1 migrations apply lumen-db --local
npx wrangler d1 migrations apply lumen-db --remote
```

Migrations are additive:

- `migrations/0001_init.sql` creates the base tables with `CREATE TABLE IF NOT EXISTS`: `users`, `sessions`, `password_resets`, `decks`, `cards`, `study_progress`, `quiz_attempts`, `usage_events`, `stripe_events`, and `rate_limits`.
- `migrations/0002_exam_study_guide.sql` adds `decks.study_guide`, `decks.exam_questions`, readiness JSON columns on `study_progress`, plus `exam_attempts` and `missed_questions`.
- `migrations/0003_password_iterations.sql` adds `users.password_iterations` with default `100000`.
- `migrations/0004_deck_cert.sql` adds `decks.cert` with default `''` and `decks_cert_idx`.

An older `lumen-db` that already applied `0001`–`0003` only needs `0004`. Wrangler skips files already recorded in `d1_migrations`. SQLite cannot `ADD COLUMN IF NOT EXISTS`, so do not re-run an `ALTER TABLE` by hand if that column already exists.

If a column was added outside Wrangler and the matching migration is still pending, apply only the missing statements:

```sql
-- 0002, only when these columns or tables are missing
ALTER TABLE decks ADD COLUMN study_guide TEXT;
ALTER TABLE decks ADD COLUMN exam_questions TEXT;
ALTER TABLE study_progress ADD COLUMN exam_attempts_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE study_progress ADD COLUMN missed_json TEXT NOT NULL DEFAULT '[]';
ALTER TABLE study_progress ADD COLUMN mastered_json TEXT NOT NULL DEFAULT '[]';
CREATE TABLE IF NOT EXISTS exam_attempts (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  deck_id TEXT,
  mode TEXT NOT NULL,
  correct INTEGER NOT NULL,
  total INTEGER NOT NULL,
  duration_ms INTEGER NOT NULL,
  readiness INTEGER NOT NULL,
  topic_stats TEXT NOT NULL DEFAULT '[]',
  missed_ids TEXT NOT NULL DEFAULT '[]',
  created_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS exam_user_idx ON exam_attempts(user_id, created_at);
CREATE TABLE IF NOT EXISTS missed_questions (
  id TEXT PRIMARY KEY,
  user_id TEXT NOT NULL,
  deck_id TEXT NOT NULL,
  question_id TEXT NOT NULL,
  prompt TEXT NOT NULL,
  choices_json TEXT NOT NULL,
  correct_choice_id TEXT NOT NULL,
  explanation TEXT NOT NULL DEFAULT '',
  topic TEXT NOT NULL DEFAULT '',
  misses INTEGER NOT NULL DEFAULT 1,
  last_missed_at TEXT NOT NULL,
  FOREIGN KEY (user_id) REFERENCES users(id) ON DELETE CASCADE
);
CREATE INDEX IF NOT EXISTS missed_user_idx ON missed_questions(user_id, deck_id);

-- 0003, only when users.password_iterations is missing
ALTER TABLE users ADD COLUMN password_iterations INTEGER NOT NULL DEFAULT 100000;

-- 0004, only when decks.cert is missing
ALTER TABLE decks ADD COLUMN cert TEXT NOT NULL DEFAULT '';
CREATE INDEX IF NOT EXISTS decks_cert_idx ON decks(user_id, cert);
```

Current Worker queries expect every table and column above, including `users.password_iterations`, `decks.cert`, `decks.study_guide`, `decks.exam_questions`, `study_progress.exam_attempts_json`, `study_progress.missed_json`, `study_progress.mastered_json`, `exam_attempts`, and `missed_questions`.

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

`wrangler.toml` already sets `APP_ENV = "production"`, `APP_URL`, `LLM_MODEL = "openrouter/free"`, and `ENABLE_PREVIEW_PRO_TOGGLE = "false"`. `APP_ENV=production` requires `SESSION_SECRET`. Until Stripe price ids are set, `/api/billing/*` returns 503 and does not charge. Guest decks use `lumen-academy.snapshot.v1`. The session cookie is `lumen-academy_session`.

Passwords are PBKDF2-SHA256. New hashes request 600,000 iterations. Deployed Workers still reject counts above 100,000, and the free plan has a 10ms CPU budget, so the hasher falls back to 100,000 and stores the count that actually ran. Existing 100,000 hashes keep working and are re-hashed on the next successful login when the runtime allows a higher count. Apply `migrations/0003_password_iterations.sql` before deploying this change if `users.password_iterations` is still missing.

## 4. Stripe test, then live

1. In the Stripe test dashboard, create recurring prices for monthly ($9.99) and annual ($59.99). Optionally add the semester pass ($29.99). Recurring Checkout sessions start a 7-day trial with `trial_period_days`; a one-time price is left without a trial. No extra Stripe Dashboard trial setting is required.
2. Put the test secret and those price ids in Worker secrets.
3. `stripe listen --forward-to http://127.0.0.1:8787/api/billing/webhook` locally, or add an endpoint in the dashboard:
   - URL: `https://<your-worker-host>/api/billing/webhook`
   - Events: `checkout.session.completed`, `customer.subscription.created`, `customer.subscription.updated`, `customer.subscription.deleted`
4. Copy the endpoint signing secret to `STRIPE_WEBHOOK_SECRET`.
5. Sign up in the app, choose a plan, and enter Stripe’s test card `4242 4242 4242 4242`. The first recurring checkout starts a 7-day trial, collects the card, and the webhook sets `plan=pro` with status `trialing`. Stripe charges the saved card after 7 days unless the subscription is canceled. No live charge happens while the secret key starts with `sk_test_`.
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
