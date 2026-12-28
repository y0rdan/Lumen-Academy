# Lumen Academy

General-purpose study and practice app for notes, PDFs, quizzes, flashcards, and review.



## Build

```bash
npm ci
npm test
npm run build
```

`npm run build` typechecks and writes the client to `dist`. The Worker entry is `worker/index.ts`. Static files keep the content types in `public/_headers`. Client routes fall back through `assets.not_found_handling = "single-page-application"`. `run_worker_first = true` keeps HTTPS, HSTS, and CSP on every response.

## Deploy

Do this from the repository root. `wrangler.toml` already points at the live `lumen-db` database. Apply migrations before deploy. Nothing in this repo deploys automatically.

```bash
npx wrangler d1 create lumen-db
```

The committed `database_id` is the live `lumen-db` id `b228dacd-e38c-4d14-9131-853e5f647f30`. Do not replace it with a placeholder or another product database.

```bash
npx wrangler d1 migrations apply lumen-db --remote
npx wrangler secret put Open_router_API
npx wrangler secret put SESSION_SECRET
npx wrangler deploy
```

Bindings in `wrangler.toml`:

| Name | Value |
| --- | --- |
| Worker name | `lumen-academy` |
| `ASSETS` | `./dist` |
| `DB` | D1 `lumen-db` |
| `LLM_API_URL` | `https://openrouter.ai/api/v1/chat/completions` |
| `LLM_MODEL` | `openrouter/free` |
| `LLM_MODEL_PRO` | Higher-powered OpenRouter model for active or trialing Pro deck creation |
| `APP_ENV` | `production` |
| `APP_URL` | `https://lumen-academy.yordan-borges.workers.dev` |
| `ENABLE_PREVIEW_PRO_TOGGLE` | `false` |

`APP_ENV=production` requires `SESSION_SECRET`. Stripe stays in test mode and is optional. Until `STRIPE_SECRET_KEY` and a price id are set, `/api/billing/*` returns 503 and does not charge. Optional secrets: `STRIPE_SECRET_KEY`, `STRIPE_WEBHOOK_SECRET`, `STRIPE_PRICE_ID_PRO_MONTHLY`, `STRIPE_PRICE_ID_PRO_ANNUAL`, `STRIPE_PRICE_ID_PRO_SEMESTER`. Use test keys only (`sk_test_...`). Do not put live keys in the repo.

Guest storage uses `lumen-academy.snapshot.v1`. The session cookie is `lumen-academy_session`. The service worker cache is `lumen-academy-shell-v1`.

## Local preview

```bash
npm run dev
```

Vite serves the client and the API plugin. `npm run worker:dev` runs the Worker. `npm run worker:check` is a dry-run deploy.

## iPhone

The Capacitor iOS project lives in `ios/`. See `IOS_SETUP.md` for Xcode signing, installing on a device with a free Apple ID, and TestFlight notes.
