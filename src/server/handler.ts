import { buildGeneration, type GenerateInput } from '../lib/generate'
import { FREE_MONTHLY_GENERATIONS, PRO_MONTHLY_GENERATIONS } from '../lib/pricing'
import { DEFAULT_PRICE_ID, FREE_INPUT_CAP, PRO_INPUT_CAP, isPriceId, type PriceId } from '../lib/pricing'
import { handleAuthRoutes, type AuthLimits } from './authRoutes'
import { applyStripeEvent, handleBillingRoutes, proFromUser } from './billing'
import { hmacHex, randomId } from './crypto'
import { handleDeckRoutes } from './deckRoutes'
import {
  generationDisabled,
  generationTooLong,
  isAllowedYoutubeUrl,
  resolveGenerationPlan,
  stripeSignatureMatches,
  type ApiEnv,
} from './guards'
import { clientIp, csrfBlocked, json, sessionSecret } from './http'
import { completeWithLlm, llmApiKey } from './llm'
import { fetchYoutubeTranscript } from './youtube'
import { readUser } from './session'
import { createStore, type AppStore } from './store'

export type { ApiEnv }

export interface ApiDeps {
  fetchImpl?: typeof fetch
  now?: () => number
  resolvePlan?: (request: Request) => Promise<'free' | 'pro'>
  claimStripeEvent?: (id: string, type: string) => Promise<'new' | 'duplicate'>
  store?: AppStore
  limits?: AuthLimits & { generate?: number }
  log?: (message: string) => void
}

const seenStripeEvents = new Set<string>()

function oembedUrl(canonicalWatchUrl: string): string | null {
  let watch: URL
  try {
    watch = new URL(canonicalWatchUrl)
  } catch {
    return null
  }
  if (watch.protocol !== 'https:' || watch.hostname !== 'www.youtube.com' || watch.pathname !== '/watch') return null
  const endpoint = new URL('https://www.youtube.com/oembed')
  endpoint.searchParams.set('format', 'json')
  endpoint.searchParams.set('url', watch.toString())
  return endpoint.toString()
}

async function fetchOembedTitle(url: string, fetchImpl: typeof fetch): Promise<string | null> {
  const endpoint = oembedUrl(url)
  if (!endpoint) return null
  const controller = new AbortController()
  const timer = setTimeout(() => controller.abort(), 2500)
  try {
    const response = await fetchImpl(endpoint, { signal: controller.signal, redirect: 'error' })
    if (!response.ok) return null
    const data = (await response.json()) as { title?: unknown }
    return typeof data.title === 'string' && data.title.trim() ? data.title.trim() : null
  } catch {
    return null
  } finally {
    clearTimeout(timer)
  }
}

function isGenerateInput(value: unknown): value is GenerateInput {
  if (!value || typeof value !== 'object') return false
  const record = value as { sourceType?: unknown; language?: unknown }
  const sourceOk =
    record.sourceType === 'notes' ||
    record.sourceType === 'pdf' ||
    record.sourceType === 'txt' ||
    record.sourceType === 'youtube'
  return sourceOk && (record.language === 'en' || record.language === 'es')
}

async function claimStripeEvent(
  env: ApiEnv,
  fetchImpl: typeof fetch,
  id: string,
  type: string,
): Promise<'new' | 'duplicate'> {
  if (!env.SUPABASE_URL || !env.SUPABASE_SERVICE_ROLE_KEY) {
    if (seenStripeEvents.has(id)) return 'duplicate'
    seenStripeEvents.add(id)
    return 'new'
  }
  const root = env.SUPABASE_URL.replace(/\/$/, '')
  const response = await fetchImpl(`${root}/rest/v1/stripe_events?on_conflict=id`, {
    method: 'POST',
    headers: {
      apikey: env.SUPABASE_SERVICE_ROLE_KEY,
      authorization: `Bearer ${env.SUPABASE_SERVICE_ROLE_KEY}`,
      'content-type': 'application/json',
      prefer: 'resolution=ignore-duplicates,return=representation',
    },
    body: JSON.stringify({ id, event_type: type }),
  })
  if (response.status === 409) return 'duplicate'
  if (!response.ok) throw new Error('stripe_events')
  const rows = (await response.json()) as unknown
  return Array.isArray(rows) && rows.length === 0 ? 'duplicate' : 'new'
}

async function readPriceId(request: Request): Promise<PriceId> {
  try {
    const body = (await request.json()) as { priceId?: unknown }
    return isPriceId(body?.priceId) ? body.priceId : DEFAULT_PRICE_ID
  } catch {
    return DEFAULT_PRICE_ID
  }
}

function monthStart(now: number): string {
  const date = new Date(now)
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth(), 1)).toISOString()
}

const GUEST_DAILY = 3
const DAY_MS = 24 * 60 * 60 * 1000

async function rateBucket(env: ApiEnv, prefix: string, request: Request): Promise<string> {
  const secret = sessionSecret(env) || 'rate-limit-salt'
  const mac = await hmacHex(secret, `${prefix}\n${clientIp(request)}`)
  return `${prefix}:${mac.slice(0, 32)}`
}

async function guestDaily(
  request: Request,
  env: ApiEnv,
  store: ReturnType<typeof createStore>,
  user: { id: string } | null,
  kind: string,
  now: number,
): Promise<Response | null> {
  if (user) return null
  const hit = await store.hitRate(await rateBucket(env, kind, request), GUEST_DAILY, DAY_MS, now)
  if (hit.allowed) return null
  return json({ ok: false, error: 'sign_in_required', retryAfterSec: hit.retryAfterSec }, 401)
}

export async function handleApi(request: Request, env: ApiEnv = {}, deps: ApiDeps = {}): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now?.() ?? Date.now()
  const pathname = new URL(request.url).pathname.replace(/\/$/, '') || '/'
  const store = createStore(env.DB, deps.store)

  if (csrfBlocked(request, env)) return json({ ok: false, error: 'bad_origin' }, 403)

  if (request.method === 'OPTIONS') return json({ ok: true })

  if (pathname === '/api/health' && request.method === 'GET') {
    return json({ ok: true })
  }

  if (pathname === '/api/checkout' && request.method === 'POST') {
    const priceId = await readPriceId(request)
    return json({
      ok: false,
      placeholder: true,
      charged: false,
      priceId,
    })
  }

  if (pathname === '/api/stripe/webhook' && request.method === 'POST') {
    const raw = await request.text()
    const valid = await stripeSignatureMatches(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET ?? '', now)
    if (!valid) return json({ ok: false, error: 'invalid_signature' }, 400)
    let event: { id?: unknown; type?: unknown }
    try {
      event = JSON.parse(raw) as { id?: unknown; type?: unknown }
    } catch {
      return json({ ok: false, error: 'invalid_json' }, 400)
    }
    const id = typeof event.id === 'string' ? event.id.trim() : ''
    const type = typeof event.type === 'string' && event.type.trim() ? event.type.trim() : 'unknown'
    if (!id) return json({ ok: false, error: 'invalid' }, 400)
    try {
      const claim = deps.claimStripeEvent ?? ((eventId, eventType) => claimStripeEvent(env, fetchImpl, eventId, eventType))
      const status = await claim(id, type)
      return json({ ok: true, received: true, duplicate: status === 'duplicate', charged: false })
    } catch {
      return json({ ok: false, error: 'store_failed' }, 500)
    }
  }

  if (pathname === '/api/billing/webhook' && request.method === 'POST') {
    const raw = await request.text()
    const valid = await stripeSignatureMatches(raw, request.headers.get('stripe-signature'), env.STRIPE_WEBHOOK_SECRET ?? '', now)
    if (!valid) return json({ ok: false, error: 'invalid_signature' }, 400)
    let event: { id?: unknown; type?: unknown; data?: { object?: unknown } }
    try {
      event = JSON.parse(raw) as { id?: unknown; type?: unknown; data?: { object?: unknown } }
    } catch {
      return json({ ok: false, error: 'invalid_json' }, 400)
    }
    const id = typeof event.id === 'string' ? event.id.trim() : ''
    const type = typeof event.type === 'string' && event.type.trim() ? event.type.trim() : 'unknown'
    if (!id) return json({ ok: false, error: 'invalid' }, 400)
    try {
      const status = await store.claimStripeEvent(id, type, new Date(now).toISOString())
      if (status === 'duplicate') return json({ ok: true, received: true, duplicate: true, charged: false })
      try {
        await applyStripeEvent(store, { id, type, data: event.data }, now)
      } catch (error) {
        await store.releaseStripeEvent(id)
        throw error
      }
      return json({ ok: true, received: true, duplicate: false, charged: false })
    } catch {
      return json({ ok: false, error: 'store_failed' }, 500)
    }
  }

  const billing = await handleBillingRoutes(request, env, store, pathname, { fetchImpl, now })
  if (billing) return billing

  const auth = await handleAuthRoutes(request, env, store, pathname, {
    fetchImpl,
    now,
    limits: deps.limits,
    log: deps.log,
  })
  if (auth) return auth

  const user = await readUser(request, env, store, now)
  const decks = await handleDeckRoutes(request, store, user, pathname, new Date(now).toISOString())
  if (decks) return decks

  if (pathname === '/api/youtube/transcript' && request.method === 'POST') {
    const windowMs = deps.limits?.windowMs ?? 10 * 60 * 1000
    const generateLimit = deps.limits?.generate ?? 30
    const ipHit = await store.hitRate(await rateBucket(env, 'yt', request), generateLimit, windowMs, now)
    if (!ipHit.allowed) return json({ ok: false, error: 'rate_limited', retryAfterSec: ipHit.retryAfterSec }, 429)
    if (user) {
      const userHit = await store.hitRate(`yt:user:${user.id}`, generateLimit, windowMs, now)
      if (!userHit.allowed) return json({ ok: false, error: 'rate_limited', retryAfterSec: userHit.retryAfterSec }, 429)
    }
    let body: unknown
    try {
      body = await request.json()
    } catch {
      return json({ ok: false, error: 'invalid_json' }, 400)
    }
    const record = body && typeof body === 'object' ? (body as { url?: unknown; language?: unknown }) : {}
    const language = record.language === 'es' ? 'es' : 'en'
    const url = typeof record.url === 'string' ? record.url : ''
    if (url && !isAllowedYoutubeUrl(url)) return json({ ok: false, error: 'bad_url' }, 400)
    const guest = await guestDaily(request, env, store, user, 'yt-guest', now)
    if (guest) return guest
    const result = await fetchYoutubeTranscript(url, { language, fetchImpl })
    if (!result.ok && result.error === 'bad_url') return json(result, 400)
    if (!result.ok) return json(result, 422)
    return json(result)
  }

  if (pathname === '/api/generate' && request.method === 'POST') {
    if (generationDisabled(env)) return json({ ok: false, error: 'disabled' }, 503)
    const windowMs = deps.limits?.windowMs ?? 10 * 60 * 1000
    const generateLimit = deps.limits?.generate ?? 30
    const ipHit = await store.hitRate(await rateBucket(env, 'gen', request), generateLimit, windowMs, now)
    if (!ipHit.allowed) return json({ ok: false, error: 'rate_limited', retryAfterSec: ipHit.retryAfterSec }, 429)
    if (user) {
      const userHit = await store.hitRate(`gen:user:${user.id}`, generateLimit, windowMs, now)
      if (!userHit.allowed) return json({ ok: false, error: 'rate_limited', retryAfterSec: userHit.retryAfterSec }, 429)
    }
    const raw = await request.text()
    if (raw.length > PRO_INPUT_CAP + 8_000) {
      return json({ ok: false, error: 'too_long', limit: PRO_INPUT_CAP }, 413)
    }
    let body: unknown
    try {
      body = JSON.parse(raw) as unknown
    } catch {
      return json({ ok: false, error: 'invalid_json' }, 400)
    }
    if (!isGenerateInput(body)) return json({ ok: false, error: 'invalid' }, 400)
    const youtubeUrl = typeof body.youtubeUrl === 'string' ? body.youtubeUrl : ''
    if (body.sourceType === 'youtube' && youtubeUrl && !isAllowedYoutubeUrl(youtubeUrl)) {
      return json({ ok: false, error: 'bad_url' }, 400)
    }
    const plan = deps.resolvePlan
      ? await deps.resolvePlan(request)
      : user
        ? proFromUser(user)
        : await resolveGenerationPlan(request, env, fetchImpl)
    const text = typeof body.text === 'string' ? body.text : ''
    if (generationTooLong(text, plan)) {
      return json({ ok: false, error: 'too_long', limit: plan === 'pro' ? PRO_INPUT_CAP : FREE_INPUT_CAP }, 413)
    }
    const key = llmApiKey(env)
    if (key) {
      const guest = await guestDaily(request, env, store, user, 'gen-guest', now)
      if (guest) return guest
    }
    let quotaExceeded = false
    if (key) {
      const ipHash = user ? null : (await rateBucket(env, 'usage', request)).slice('usage:'.length)
      const used = await store.countGenerations({ userId: user?.id ?? null, ipHash, since: monthStart(now) })
      const cap = plan === 'pro' ? PRO_MONTHLY_GENERATIONS : FREE_MONTHLY_GENERATIONS
      quotaExceeded = used >= cap
    }
    const result = await buildGeneration(body, {
      resolveTitle: (url) => fetchOembedTitle(url, fetchImpl),
      completeWithLlm: key && !quotaExceeded ? (input) => completeWithLlm(env, fetchImpl, input) : undefined,
    })
    if (result.ok && key && !result.fallback && !quotaExceeded) {
      await store.recordGeneration({
        id: randomId('use'),
        userId: user?.id ?? null,
        ipHash: user ? null : (await rateBucket(env, 'usage', request)).slice('usage:'.length),
        createdAt: new Date(now).toISOString(),
      })
    }
    if (result.ok && quotaExceeded) return json({ ...result, quotaExceeded: true })
    return json(result)
  }

  return json({ ok: false, error: 'not_found' }, 404)
}
