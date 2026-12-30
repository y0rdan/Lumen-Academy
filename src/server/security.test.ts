import { describe, expect, it, vi } from 'vitest'
import headersFile from '../../public/_headers?raw'
import wranglerConfig from '../../wrangler.toml?raw'
import worker from '../../worker/index'
import { PBKDF2_LEGACY, hashPassword } from './crypto'
import { handleApi } from './handler'
import { HSTS, SECURITY_HEADERS, httpsRedirect } from './http'
import { MemoryStore } from './store'
import { isAllowedYoutubeUrl } from '../lib/youtube'

function cookiePair(response: Response): string {
  return (response.headers.get('set-cookie') ?? '').split(';')[0] ?? ''
}

describe('transport and browser guards', () => {
  it('redirects production http to https and sends one HSTS and one CSP', () => {
    const redirected = httpsRedirect(new Request('http://lumen-academy.test/deck/1'), { APP_ENV: 'production' })
    expect(redirected?.status).toBe(301)
    expect(redirected?.headers.get('location')).toBe('https://lumen-academy.test/deck/1')
    expect(redirected?.headers.get('strict-transport-security')).toBe(HSTS)
    expect(httpsRedirect(new Request('http://lumen-academy.test/'), {})).toBeNull()
    expect(httpsRedirect(new Request('https://lumen-academy.test/'), { APP_ENV: 'production' })).toBeNull()
    expect(SECURITY_HEADERS['strict-transport-security']).toBe('max-age=31536000; includeSubDomains')
    expect(headersFile).not.toContain('Content-Security-Policy')
    expect(SECURITY_HEADERS['content-security-policy']).toContain("default-src 'self'")
  })

  it('sends every request through the Worker so pages get the redirect and headers', async () => {
    expect(wranglerConfig).toMatch(/run_worker_first\s*=\s*true/)
    expect(wranglerConfig).not.toMatch(/run_worker_first\s*=\s*\[/)
    expect(wranglerConfig).toContain('LLM_API_URL = "https://openrouter.ai/api/v1/chat/completions"')
    expect(wranglerConfig).toContain('LLM_MODEL = "deepseek/deepseek-v4.1-flash-1214"')

    const assets = {
      fetch: async () => new Response('<html></html>', { headers: { 'content-type': 'text/html' } }),
    }
    const page = await worker.fetch(new Request('https://lumen-academy.test/'), { APP_ENV: 'production', ASSETS: assets })
    expect(page.status).toBe(200)
    expect(page.headers.get('strict-transport-security')).toBe(HSTS)
    expect(page.headers.get('content-security-policy')).toContain("default-src 'self'")

    const httpPage = await worker.fetch(new Request('http://lumen-academy.test/app'), { APP_ENV: 'production', ASSETS: assets })
    expect(httpPage.status).toBe(301)
    expect(httpPage.headers.get('location')).toBe('https://lumen-academy.test/app')
  })

  it('rejects a foreign Origin on state-changing routes and still accepts Stripe webhooks', async () => {
    const foreign = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        headers: { origin: 'https://evil.example', 'content-type': 'application/json' },
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-pass-1' }),
      }),
      { APP_URL: 'https://lumen-academy.test' },
    )
    expect(foreign.status).toBe(403)
    expect(await foreign.json()).toMatchObject({ error: 'bad_origin' })

    const same = await handleApi(
      new Request('http://lumen-academy.test/api/health', { headers: { origin: 'http://lumen-academy.test' } }),
      {},
    )
    expect(same.status).toBe(200)

    const webhook = await handleApi(
      new Request('http://lumen-academy.test/api/stripe/webhook', {
        method: 'POST',
        headers: { origin: 'https://evil.example' },
        body: '{}',
      }),
      {},
    )
    expect(webhook.status).not.toBe(403)
  })

  it('reports model availability on health without exposing secrets', async () => {
    const configured = await handleApi(new Request('http://lumen-academy.test/api/health'), { LLM_API_KEY: 'secret', APP_ENV: 'production' })
    const configuredBody = await configured.json()
    expect(configuredBody).toEqual({
      ok: true,
      llmConfigured: true,
      models: { standard: 'gpt-4o-mini', pro: 'gpt-4o-mini' },
    })
    expect(JSON.stringify(configuredBody)).not.toContain('secret')
    expect(configured.headers.get('strict-transport-security')).toBe(HSTS)

    const configuredModels = await handleApi(new Request('http://lumen-academy.test/api/health'), {
      LLM_MODEL: 'standard-model',
      LLM_MODEL_PRO: 'pro-model',
    })
    expect(await configuredModels.json()).toMatchObject({
      models: { standard: 'standard-model', pro: 'pro-model' },
    })

    const openRouter = await handleApi(new Request('http://lumen-academy.test/api/health'), { Open_router_API: 'router-secret' })
    expect(await openRouter.json()).toEqual({
      ok: true,
      llmConfigured: true,
      models: { standard: 'gpt-4o-mini', pro: 'gpt-4o-mini' },
    })

    const disabled = await handleApi(
      new Request('http://lumen-academy.test/api/health'),
      { LLM_API_KEY: 'secret', DISABLE_GENERATION: 'true' },
    )
    expect(await disabled.json()).toEqual({
      ok: true,
      llmConfigured: false,
      models: { standard: 'gpt-4o-mini', pro: 'gpt-4o-mini' },
    })

    const missing = await handleApi(new Request('http://lumen-academy.test/api/health'), { APP_ENV: 'production' })
    expect(await missing.json()).toEqual({
      ok: true,
      llmConfigured: false,
      models: { standard: 'gpt-4o-mini', pro: 'gpt-4o-mini' },
    })

    const checkout = await handleApi(
      new Request('http://lumen-academy.test/api/checkout', { method: 'POST', body: JSON.stringify({ priceId: 'monthly' }) }),
      { STRIPE_SECRET_KEY: 'sk_test_secret' },
    )
    const body = (await checkout.json()) as Record<string, unknown>
    expect(checkout.status).toBe(404)
    expect(body.stripeKeyPresent).toBeUndefined()
    expect(body.charged).toBeUndefined()
    expect(JSON.stringify(body)).not.toContain('sk_test_secret')
  })

  it('keeps Capacitor CORS on /api/health', async () => {
    const health = await worker.fetch(
      new Request('https://lumen-academy.test/api/health', {
        headers: { origin: 'capacitor://localhost' },
      }),
      { APP_URL: 'https://lumen-academy.test', LLM_API_KEY: 'secret' },
    )
    expect(health.status).toBe(200)
    expect(health.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
    expect(health.headers.get('access-control-allow-credentials')).toBe('true')
    expect(await health.json()).toEqual({
      ok: true,
      llmConfigured: true,
      models: { standard: 'gpt-4o-mini', pro: 'gpt-4o-mini' },
    })

    const preflight = await worker.fetch(
      new Request('https://lumen-academy.test/api/health', {
        method: 'OPTIONS',
        headers: {
          origin: 'capacitor://localhost',
          'access-control-request-method': 'GET',
        },
      }),
      { APP_URL: 'https://lumen-academy.test' },
    )
    expect(preflight.status).toBe(200)
    expect(preflight.headers.get('access-control-allow-origin')).toBe('capacitor://localhost')
  })
})

describe('accounts', () => {
  it('does not answer email_taken and upgrades a 100k hash on login', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const first = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(first.status).toBe(201)
    const again = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(again.status).not.toBe(409)
    expect(await again.json()).toMatchObject({ ok: false, error: 'signup_rejected' })

    const legacy = await hashPassword('old-pass-1', undefined, PBKDF2_LEGACY)
    await store.createUser({
      id: 'usr_old',
      email: 'old@example.com',
      passwordHash: legacy.hash,
      passwordSalt: legacy.salt,
      passwordIterations: PBKDF2_LEGACY,
      plan: 'free',
      planStatus: 'none',
      stripeCustomerId: null,
      stripeSubscriptionId: null,
      currentPeriodEnd: null,
      createdAt: new Date(now).toISOString(),
      updatedAt: new Date(now).toISOString(),
    })
    const login = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'old@example.com', password: 'old-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(login.status).toBe(200)
    const upgraded = await store.findUserByEmail('old@example.com')
    expect(upgraded && upgraded.passwordIterations > PBKDF2_LEGACY).toBe(true)
  })

  it('locks an account after repeated bad passwords without storing the raw IP', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.5' },
        body: JSON.stringify({ email: 'bea@example.com', password: 'lumen-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    for (let attempt = 0; attempt < 5; attempt += 1) {
      const failed = await handleApi(
        new Request('http://lumen-academy.test/api/auth/login', {
          method: 'POST',
          headers: { 'cf-connecting-ip': '203.0.113.5' },
          body: JSON.stringify({ email: 'bea@example.com', password: 'wrong-pass-1' }),
        }),
        {},
        { store, now: () => now },
      )
      expect(failed.status).toBe(401)
    }
    const locked = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        headers: { 'cf-connecting-ip': '203.0.113.5' },
        body: JSON.stringify({ email: 'bea@example.com', password: 'wrong-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(locked.status).toBe(429)
    const buckets = [...store.rates.keys()].join(' ')
    expect(buckets).not.toContain('203.0.113.5')
  })

  it('exports one account and deletes only that user', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = async (email: string) => {
      const response = await handleApi(
        new Request('http://lumen-academy.test/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email, password: 'lumen-pass-1' }),
        }),
        {},
        { store, now: () => now },
      )
      return cookiePair(response)
    }
    const ada = await signup('ada@example.com')
    const bea = await signup('bea@example.com')
    await handleApi(
      new Request('http://lumen-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie: ada, 'content-type': 'application/json' },
        body: JSON.stringify({
          id: 'deck-ada',
          title: 'Ada',
          language: 'en',
          source: 'notes',
          cards: [{ id: 'c1', front: 'Term', back: 'Definition', explanation: 'Because.' }],
        }),
      }),
      {},
      { store, now: () => now },
    )
    const exported = await handleApi(new Request('http://lumen-academy.test/api/account/export', { headers: { cookie: ada } }), {}, { store, now: () => now })
    const body = (await exported.json()) as { user: { email: string }; decks: Array<{ id: string }> }
    expect(body.user.email).toBe('ada@example.com')
    expect(body.decks.map((deck) => deck.id)).toContain('deck-ada')
    expect(JSON.stringify(body)).not.toContain('passwordHash')

    const removed = await handleApi(
      new Request('http://lumen-academy.test/api/account', {
        method: 'DELETE',
        headers: { cookie: ada, 'content-type': 'application/json' },
        body: JSON.stringify({ password: 'lumen-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(removed.status).toBe(200)
    expect(await store.findUserByEmail('ada@example.com')).toBeNull()
    expect(await store.findUserByEmail('bea@example.com')).not.toBeNull()
    const still = await handleApi(new Request('http://lumen-academy.test/api/decks', { headers: { cookie: bea } }), {}, { store, now: () => now })
    expect(still.status).toBe(200)
  })
})

describe('guest model quota', () => {
  it('allows three successful remote model generations per day and then asks for sign-in', async () => {
    const store = new MemoryStore()
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({
        choices: [{ message: { content: JSON.stringify({
          title: 'Synapses',
          cards: [
            { front: 'Synapse', back: 'A junction between neurons.', explanation: 'From the source.' },
            { front: 'Myelin', back: 'An insulating sheath around some axons.', explanation: 'From the source.' },
            { front: 'Plasticity', back: 'The ability of a circuit to change with practice.', explanation: 'From the source.' },
          ],
        }) } }],
      }), { status: 200 }),
    )
    const call = () =>
      handleApi(
        new Request('http://lumen-academy.test/api/generate', {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          body: JSON.stringify({
            sourceType: 'notes',
            language: 'en',
            text: 'Synapse: A junction between neurons that passes a signal onward.\n\nMyelin: An insulating sheath around some axons.\n\nPlasticity: The ability of a circuit to change with practice.\n\nNeurotransmitter: A chemical messenger released at a synapse.',
          }),
        }),
        { LLM_API_KEY: 'test-key' },
        { store, fetchImpl, now: () => 1_700_000_000_000, llmRuntime: { sleep: async () => undefined } },
      )
    for (let index = 0; index < 3; index += 1) expect((await call()).status).toBe(200)
    const blocked = await call()
    expect(blocked.status).toBe(401)
    expect(await blocked.json()).toMatchObject({ error: 'sign_in_required' })
  })

  it('only links YouTube source labels', () => {
    expect(isAllowedYoutubeUrl('https://www.youtube.com/watch?v=abcdefghijk')).toBe(true)
    expect(isAllowedYoutubeUrl('http://example.com/notes')).toBe(false)
    expect(isAllowedYoutubeUrl('https://evil.example/watch?v=abcdefghijk')).toBe(false)
  })
})
