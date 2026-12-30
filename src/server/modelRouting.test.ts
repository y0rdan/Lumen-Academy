import { describe, expect, it, vi } from 'vitest'
import wranglerConfig from '../../wrangler.toml?raw'
import { SAMPLE_NOTES_EN } from '../data/samples'
import { handleApi } from './handler'
import { selectGenerationModels } from './llm'
import { MemoryStore } from './store'

const STANDARD_MODEL = 'deepseek/deepseek-v4.1-flash-1214'
const PRO_MODEL = 'deepseek/deepseek-v4-pro-0813'

const modelEnv = {
  LLM_API_KEY: 'test-key',
  LLM_API_URL: 'https://openrouter.ai/api/v1/chat/completions',
  LLM_MODEL: STANDARD_MODEL,
  LLM_MODEL_PRO: PRO_MODEL,
}

function cookiePair(response: Response): string {
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
}

function modelPayload() {
  return JSON.stringify({
    choices: [
      {
        message: {
          content: JSON.stringify({
            title: 'Photosynthesis',
            cards: [
              { front: 'One', back: 'First answer', explanation: 'From the source.' },
              { front: 'Two', back: 'Second answer', explanation: 'Also from the source.' },
              { front: 'Three', back: 'Third answer', explanation: 'Still from the source.' },
            ],
          }),
        },
      },
    ],
  })
}

function generateRequest(cookie?: string, extra: Record<string, unknown> = {}) {
  return new Request('http://lumen-academy.test/api/generate', {
    method: 'POST',
    headers: {
      'content-type': 'application/json',
      ...(cookie ? { cookie } : {}),
    },
    body: JSON.stringify({
      sourceType: 'notes',
      language: 'en',
      text: SAMPLE_NOTES_EN,
      title: 'Photosynthesis',
      ...extra,
    }),
  })
}

function sentModels(fetchImpl: ReturnType<typeof vi.fn>): string[] {
  return fetchImpl.mock.calls.map((call) => {
    const payload = JSON.parse(String((call as [string, RequestInit])[1].body)) as { model?: string }
    return payload.model ?? ''
  })
}

async function signedInUser(store: MemoryStore, email: string) {
  const signup = await handleApi(
    new Request('http://lumen-academy.test/api/auth/signup', {
      method: 'POST',
      body: JSON.stringify({ email, password: 'lumen-academy-pass-1' }),
    }),
    {},
    { store },
  )
  expect(signup.status).toBe(201)
  const created = (await signup.json()) as { user: { id: string } }
  return { id: created.user.id, cookie: cookiePair(signup) }
}

describe('Pro model routing', () => {
  it('configures a higher-powered OpenRouter model for Pro without changing the standard model', () => {
    expect(wranglerConfig).toContain(`LLM_MODEL = "${STANDARD_MODEL}"`)
    expect(wranglerConfig).toContain(`LLM_MODEL_PRO = "${PRO_MODEL}"`)
    expect(wranglerConfig).toContain('LLM_API_URL = "https://openrouter.ai/api/v1/chat/completions"')
  })

  it('selects the Pro model only for a verified Pro plan when LLM_MODEL_PRO is set', () => {
    expect(selectGenerationModels(modelEnv, 'pro')).toEqual({
      primary: PRO_MODEL,
      fallback: STANDARD_MODEL,
      tier: 'pro',
    })
    expect(selectGenerationModels(modelEnv, 'free')).toEqual({
      primary: STANDARD_MODEL,
      tier: 'standard',
    })
    expect(selectGenerationModels({ LLM_MODEL: STANDARD_MODEL }, 'pro')).toEqual({
      primary: STANDARD_MODEL,
      tier: 'standard',
    })
  })

  it('routes active and trialing Pro members to LLM_MODEL_PRO from the database record', async () => {
    for (const status of ['active', 'trialing'] as const) {
      const store = new MemoryStore()
      const account = await signedInUser(store, `${status}@example.com`)
      await store.updateUser(account.id, { plan: 'pro', planStatus: status })
      const fetchImpl = vi.fn(async () => new Response(modelPayload(), { status: 200 }))
      const response = await handleApi(generateRequest(account.cookie), modelEnv, { fetchImpl, store })
      const body = (await response.json()) as { ok: boolean; fallback: boolean; modelTier?: string }
      expect(response.status).toBe(200)
      expect(body.ok).toBe(true)
      expect(body.fallback).toBe(false)
      expect(body.modelTier).toBe('pro')
      expect(sentModels(fetchImpl)).toEqual([PRO_MODEL])
    }
  })

  it('keeps Free users and guests on LLM_MODEL even if the client claims Pro', async () => {
    const store = new MemoryStore()
    const free = await signedInUser(store, 'free@example.com')
    const spoof = { plan: 'pro', model: PRO_MODEL, modelTier: 'pro' }

    const freeFetch = vi.fn(async () => new Response(modelPayload(), { status: 200 }))
    const freeResponse = await handleApi(generateRequest(free.cookie, spoof), modelEnv, { fetchImpl: freeFetch, store })
    const freeBody = (await freeResponse.json()) as { modelTier?: string }
    expect(freeBody.modelTier).toBe('standard')
    expect(sentModels(freeFetch)).toEqual([STANDARD_MODEL])

    const guestFetch = vi.fn(async () => new Response(modelPayload(), { status: 200 }))
    const guestResponse = await handleApi(generateRequest(undefined, spoof), modelEnv, {
      fetchImpl: guestFetch,
      store: new MemoryStore(),
    })
    const guestBody = (await guestResponse.json()) as { modelTier?: string }
    expect(guestBody.modelTier).toBe('standard')
    expect(sentModels(guestFetch)).toEqual([STANDARD_MODEL])
  })

  it('does not treat a canceled Pro record as entitled to the Pro model', async () => {
    const store = new MemoryStore()
    const account = await signedInUser(store, 'canceled@example.com')
    await store.updateUser(account.id, { plan: 'pro', planStatus: 'canceled' })
    const fetchImpl = vi.fn(async () => new Response(modelPayload(), { status: 200 }))
    const response = await handleApi(generateRequest(account.cookie, { plan: 'pro' }), modelEnv, { fetchImpl, store })
    const body = (await response.json()) as { modelTier?: string }
    expect(body.modelTier).toBe('standard')
    expect(sentModels(fetchImpl)).toEqual([STANDARD_MODEL])
  })

  it('falls back to LLM_MODEL when the Pro model is rate-limited or returns an error', async () => {
    const store = new MemoryStore()
    const account = await signedInUser(store, 'pro-fallback@example.com')
    await store.updateUser(account.id, { plan: 'pro', planStatus: 'active' })
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { model?: string }
      if (payload.model === PRO_MODEL) return new Response('rate limited', { status: 429 })
      return new Response(modelPayload(), { status: 200 })
    })
    const response = await handleApi(generateRequest(account.cookie), modelEnv, { fetchImpl, store })
    const body = (await response.json()) as { ok: boolean; fallback: boolean; modelTier?: string; cards: unknown[] }
    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.fallback).toBe(false)
    expect(body.modelTier).toBe('standard')
    expect(body.cards.length).toBeGreaterThanOrEqual(3)
    expect(sentModels(fetchImpl).filter((model) => model === PRO_MODEL).length).toBeGreaterThan(0)
    expect(sentModels(fetchImpl).at(-1)).toBe(STANDARD_MODEL)
  })

  it('returns an AI failure when both the Pro model and standard model fail', async () => {
    const store = new MemoryStore()
    const account = await signedInUser(store, 'pro-local@example.com')
    await store.updateUser(account.id, { plan: 'pro', planStatus: 'trialing' })
    const fetchImpl = vi.fn(async () => new Response('unavailable', { status: 503 }))
    const response = await handleApi(generateRequest(account.cookie), modelEnv, { fetchImpl, store })
    const body = (await response.json()) as { ok: boolean; error?: string }
    expect(body.ok).toBe(false)
    expect(body.error).toBe('ai_failed')
    expect(sentModels(fetchImpl).some((model) => model === PRO_MODEL)).toBe(true)
    expect(sentModels(fetchImpl).some((model) => model === STANDARD_MODEL)).toBe(true)
  })
})
