# Aegis Academy

Certification readiness for cybersecurity exams. Aegis Academy is its own repository and Cloudflare Worker, separate from Lumen.

Exam codes: CISSP, SY0-701, CySA+, Network+, CEH, SC-200, SC-300, SC-100, AZ-500, AWS-SEC, GOOGLE.

## Build

```bash
npm ci
npm test
npm run build
```

`npm run build` typechecks and writes the client to `dist`. The Worker entry is `worker/index.ts`. Static files keep the content types in `public/_headers`. Client routes fall back through `assets.not_found_handling = "single-page-application"`. `run_worker_first = true` keeps HTTPS, HSTS, and CSP on every response.

## Deploy

Do this from the repository root. `wrangler.toml` already points at the live `aegis-academy-db` database. Apply migrations before deploy. Nothing in this repo deploys automatically.

```bash
npx wrangler d1 create aegis-academy-db
```

The committed `database_id` is the live `aegis-academy-db` id. Do not replace it with a placeholder.

```bash
npx wrangler d1 migrations apply aegis-academy-db --remote
npx wrangler secret put Open_router_API
npx wrangler secret put SESSION_SECRET
npx wrangler deploy
```

Bindings in `wrangler.toml`:

| Name | Value |
| --- | --- |
| Worker name | `aegis-academy` |
| `ASSETS` | `./dist` |
| `DB` | D1 `aegis-academy-db` |
| `LLM_API_URL` | `https://openrouter.ai/api/v1/chat/completions` |
| `LLM_MODEL` | `openrouter/free` |
| `APP_ENV` | `production` |
| `APP_URL` | `https://aegis-academy.yordan-borges.workers.dev` |
| `ENABLE_PREVIEW_PRO_TOGGLE` | `false` |

`APP_ENV=production` requires `SESSION_SECRET`. Stripe stays in test mode and is optional. Until `STRIPE_SECRET_KEY` and a price id are set, `/api/billing/*` returns 503 and does not charge. Optional secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_PRO_MONTHLY`, `STRIPE_PRICE_ID_PRO_ANNUAL`, `STRIPE_PRICE_ID_PRO_SEMESTER`. Use test keys only (`sk_test_...`). Do not put live keys in the repo.

Guest storage uses `aegis-academy.snapshot.v1`. The session cookie is `aegis-academy_session`. The service worker cache is `aegis-academy-shell-v1`.

## Local preview

```bash
npm run dev
```

Vite serves the client and the API plugin. `npm run worker:dev` runs the Worker. `npm run worker:check` is a dry-run deploy.
