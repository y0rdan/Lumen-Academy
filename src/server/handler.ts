/**
 * Purpose: HTTP API entry point: routes requests, validates payloads, enforces authentication and quotas, resolves the user's plan, and coordinates generation.
 *
 * Keep authorization and subscription decisions in the trusted server layer.
 * Client input must not override server-verified account entitlements.
 */

import { buildGeneration, type GenerateInput, type LlmDraft } from '../lib/generate'
import { FREE_MONTHLY_GENERATIONS, PRO_MONTHLY_GENERATIONS } from '../lib/pricing'
import { FREE_INPUT_CAP, PRO_INPUT_CAP } from '../lib/pricing'
import { handleAuthRoutes, type AuthLimits } from './authRoutes'
import { applyStripeEvent, handleBillingRoutes, proFromUser } from './billing'
import { hmacHex, randomId } from './crypto'
import { handleDeckRoutes } from './deckRoutes'
import {
  generationDisabled,
  generationTooLong,
  resolveGenerationPlan,
  stripeSignatureMatches,
  type ApiEnv,
} from './guards'
import { clientIp, csrfBlocked, json, sessionSecret } from './http'
import { completeWithLlm, generationCacheKey, llmApiKey, selectGenerationModels, type LlmRuntime } from './llm'
import { readUser } from './session'
import { createStore, type AppStore } from './store'

export type { ApiEnv }

export interface ApiDeps {
  fetchImpl?: typeof fetch
  now?: () => number
  resolvePlan?: (request: Request) => Promise<'free' | 'pro'>
  store?: AppStore
  limits?: AuthLimits & { generate?: number }
  log?: (message: string) => void
  llmRuntime?: LlmRuntime
}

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
): Promise<{ blocked: Response | null; reserved: boolean; key: string | null }> {
  if (user) return { blocked: null, reserved: false, key: null }
  const key = await rateBucket(env, kind, request)
  const hit = await store.hitRate(key, GUEST_DAILY, DAY_MS, now)
  if (hit.allowed) return { blocked: null, reserved: true, key }
  return { blocked: json({ ok: false, error: 'sign_in_required', retryAfterSec: hit.retryAfterSec }, 401), reserved: false, key }
}

function readCachedDraft(payload: string | null): LlmDraft | null {
  if (!payload) return null
  try {
    const parsed = JSON.parse(payload) as LlmDraft
    if (!parsed || !Array.isArray(parsed.cards) || parsed.cards.length < 3) return null
    return parsed
  } catch {
    return null
  }
}

export async function handleApi(request: Request, env: ApiEnv = {}, deps: ApiDeps = {}): Promise<Response> {
  const fetchImpl = deps.fetchImpl ?? fetch
  const now = deps.now?.() ?? Date.now()
  const pathname = new URL(request.url).pathname.replace(/\/$/, '') || '/'
  const store = createStore(env.DB, deps.store)

  if (csrfBlocked(request, env)) return json({ ok: false, error: 'bad_origin' }, 403)

  if (request.method === 'OPTIONS') return json({ ok: true })

  if (pathname === '/api/health' && request.method === 'GET') {
    return json({
      ok: true,
      llmConfigured: Boolean(llmApiKey(env)) && !generationDisabled(env),
      models: {
        standard: selectGenerationModels(env, 'free').primary,
        pro: selectGenerationModels(env, 'pro').primary,
      },
    })
  }

  if (pathname === '/api/checkout' && request.method === 'POST') {
    return json({ ok: false, error: 'not_found' }, 404)
  }

  if (pathname === '/api/stripe/webhook' && request.method === 'POST') {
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
    return json({ ok: false, error: 'disabled' }, 503)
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
    if (body.sourceType === 'youtube') return json({ ok: false, error: 'disabled' }, 503)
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
    let guestReserved = false
    let guestKey: string | null = null
    if (key) {
      const guest = await guestDaily(request, env, store, user, 'gen-guest', now)
      if (guest.blocked) return guest.blocked
      guestReserved = guest.reserved
      guestKey = guest.key
    }
    let quotaExceeded = false
    let reservationId: string | null = null
    const ipHash = user ? null : (await rateBucket(env, 'usage', request)).slice('usage:'.length)
    if (key) {
      reservationId = randomId('use')
      const cap = plan === 'pro' ? PRO_MONTHLY_GENERATIONS : FREE_MONTHLY_GENERATIONS
      const reserved = await store.reserveGeneration(
        {
          id: reservationId,
          userId: user?.id ?? null,
          ipHash,
          createdAt: new Date(now).toISOString(),
        },
        cap,
        monthStart(now),
      )
      if (!reserved) {
        reservationId = null
        quotaExceeded = true
      }
    }
    if (quotaExceeded) {
      if (guestReserved && guestKey) await store.releaseRate(guestKey, DAY_MS, now)
      return json({ ok: false, error: 'quota' }, 429)
    }
    let modelTier: 'pro' | 'standard' = 'standard'
    let generationErrorDetail: string | undefined
    const releaseGuest = async () => {
      if (guestReserved && guestKey) {
        await store.releaseRate(guestKey, DAY_MS, now)
        guestReserved = false
      }
    }
    const releaseQuota = async () => {
      if (reservationId) {
        await store.releaseGeneration(reservationId)
        reservationId = null
      }
    }
    try {
      const result = await buildGeneration(body, {
        resolveTitle: (url) => fetchOembedTitle(url, fetchImpl),
        completeWithLlm: key && !quotaExceeded
          ? async (input) => {
              const selection = selectGenerationModels(env, plan)
              const cacheKey = await generationCacheKey({
                text: input.text,
                language: input.language,
                title: input.title,
                cert: input.cert,
                plan,
                model: selection.primary,
              })
              // Cache is an optimization, never a dependency of AI generation.
              let cached: LlmDraft | null = null
              try {
                cached = readCachedDraft(await store.getGenerationCache(cacheKey))
              } catch (error) {
                deps.log?.(`Generation cache read failed; continuing without cache: ${error instanceof Error ? error.message : String(error)}`)
              }
              if (cached) {
                modelTier = selection.tier
                return cached
              }
              const completed = await completeWithLlm(env, fetchImpl, input, { plan, ...deps.llmRuntime })
              modelTier = completed.modelTier
              generationErrorDetail = completed.errorDetail
              if (completed.draft) {
                try {
                  await store.putGenerationCache(cacheKey, JSON.stringify(completed.draft), new Date(now).toISOString())
                } catch (error) {
                  deps.log?.(`Generation cache write failed; returning generated deck: ${error instanceof Error ? error.message : String(error)}`)
                }
              }
              return completed.draft
            }
          : undefined,
      })
      if (!result.ok) {
        await releaseQuota()
        await releaseGuest()
        return json({ ...result, ...(generationErrorDetail ? { detail: generationErrorDetail } : {}) })
      }
      if (result.fallback || quotaExceeded) {
        await releaseQuota()
      }
      const payload = { ...result, modelTier: result.fallback ? 'standard' : modelTier }
      if (quotaExceeded) return json({ ...payload, quotaExceeded: true })
      return json(payload)
    } catch (error) {
      await releaseQuota()
      await releaseGuest()
      throw error
    }
  }

  return json({ ok: false, error: 'not_found' }, 404)
}
