# Lumen

A bilingual exam-readiness app. Paste notes, drop a PDF or text file, or add a YouTube link. Lumen builds a practice exam with a readiness score, a high-yield study guide, missed-question drills, and flashcards as a quick-drill mode.

The app runs with no API keys. Guests keep decks in `localStorage`. Sign-in, decks, and billing use Cloudflare D1 when that binding exists, and an in-memory store otherwise. See `PRODUCTION_SETUP.md` for D1, secrets, and Stripe test mode. Nothing charges a card until Stripe price ids are configured. Aegis now lives in its own repository.

Billing uses the existing checkout, customer portal, and webhook routes. Keep Stripe in test mode. If the secret key or price ids are missing, `/api/billing/checkout` and `/api/billing/portal` return 503 and charge nothing. Going live still needs test-mode verification, a webhook endpoint, D1, and only then live Stripe keys stored as Worker secrets.

## Scripts

```bash
npm install
npm test
npm run typecheck
npm run dev
npm run build
```

Open the dev server and switch **English / Español** from the navigation menu. Starter decks load on the first visit: cellular respiration in English, and the French Revolution in Spanish. They do not count toward the free plan.

Free accounts can save 2 decks they create. Paid plans are **$9.99/month** (with a pause for summer), a **$29.99** 4-month semester pass, and **$59.99/year** (about $5 a month). The semester pass is the highlighted default. `/api/billing/checkout` creates a Stripe Checkout session only when the secret key and price ids are set; otherwise the UI says billing is not enabled and nothing is charged. **Preview Pro locally** only flips a flag on this device, and that toggle stays off in production unless `ENABLE_PREVIEW_PRO_TOGGLE=true`.

## How generation works

`POST /api/generate` lives in the Worker (`worker/index.ts`) and in the Vite dev server. With `LLM_API_KEY` or `Open_router_API` set, the worker calls an OpenAI-compatible chat API and asks for JSON cards, exam questions, and a study guide grounded in the source text. The model call sets `max_tokens` to 8,192. Sources longer than 15,000 characters are split into up to three chunks, and exam questions plus guide sections are merged. If the key is missing, the call fails, or the payload is unusable, the same deterministic extractor builds the deck, the exam, and the study guide.

Free input stops at 20,000 characters. Pro stops at 80,000, and the Worker only applies that higher cap after it reads `profiles.plan` for the signed-in user. A plan sent in the request body does not raise the cap. `DISABLE_GENERATION=true` makes `/api/generate` return 503.

A YouTube link with an empty captions box calls `POST /api/youtube/transcript`. The Worker accepts only `youtube.com`, `www.youtube.com`, `m.youtube.com`, and `youtu.be` over HTTPS, reads the public watch page (then the innertube player if needed), and downloads one timedtext track. Manual captions are preferred over auto-generated ones, in the chosen language, then English or Spanish, then any track. The transcript is capped around 200,000 characters and sent through the same generation path as pasted notes. If captions cannot be fetched, Lumen does not invent a deck. Paste the transcript from YouTube (`...more` → `Show transcript`) instead. oEmbed is still used only to title a deck when you already pasted captions.

`POST /api/stripe/webhook` reads the raw body and checks `Stripe-Signature` with Web Crypto. A missing or invalid signature returns 400. A valid event id is stored in `stripe_events` so a repeat delivery is ignored. The route does not charge a card. Stripe, model, and service-role keys belong in Worker secrets, not in `VITE_` variables.

PDFs and `.txt` files are read in the browser. The extracted text is what gets turned into cards.

## Deploy on Cloudflare

One Worker serves the built app and the API.

```bash
npm run build
npx wrangler deploy
```

Secrets:

```bash
npx wrangler secret put LLM_API_KEY
```

`wrangler.toml` binds D1 `lumen-db` and sets production vars: `APP_ENV`, `APP_URL`, OpenRouter model settings, `run_worker_first = true`, and `preview_urls = false`. Apply migrations and set Worker secrets before a production deploy.

`/api/checkout` stays a non-charging compatibility route. Live plan changes go through `/api/billing/webhook`.

You can also publish `dist/` to Cloudflare Pages. Client routes fall back to `index.html`. If the API is not on the same origin, the app uses the local extractor.

## Supabase, when you want accounts

1. Run `supabase/schema.sql` in the SQL editor.
2. Build with `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY`.
3. Sign a user in. `src/storage/supabaseRepository.ts` and `src/auth/supabaseAuth.ts` use the same deck and progress shape as the local demo.

Until those variables are set, the app stays a guest on this device. Starter decks and the 2-deck free cap are enforced in `src/lib/limits.ts` and again in the repository before a save. `free_decks_remaining()` mirrors the cap in SQL.

## Study rules

Ratings follow SM-2:

| Button | Quality | Effect |
| --- | --- | --- |
| Again | 1 | Ease drops, repetitions reset, due tomorrow. The card also returns later in the session. |
| Hard | 3 | Ease drops a little. The interval still advances. |
| Good | 4 | 1 day, then 6 days, then interval × ease. |
| Easy | 5 | Same steps, with a higher ease. |

Ease never goes below 1.3. Quizzes give 30 seconds per question, then show the explanation and a score.

Keyboard on a card: Space flips. 1 Again, 2 Hard, 3 Good, 4 Easy.
