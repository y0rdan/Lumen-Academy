import { describe, expect, it, vi } from 'vitest'
import { PBKDF2_LEGACY, PBKDF2_PLATFORM_MAX, PBKDF2_TARGET, hashPassword, verifyPassword } from './crypto'
import { handleApi } from './handler'
import { D1Store, MemoryStore, type D1Database } from './store'

function cookiePair(response: Response): string {
  const raw = response.headers.get('set-cookie') ?? ''
  return raw.split(';')[0] ?? ''
}

async function stripeHeader(secret: string, body: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`))
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `t=${timestamp},v1=${hex}`
}

describe('password hashing', () => {
  it('requests 600,000 PBKDF2 iterations, keeps a 100,000 hash verifiable, and rejects a wrong password', async () => {
    expect(PBKDF2_TARGET).toBe(600_000)
    expect(PBKDF2_PLATFORM_MAX).toBe(100_000)
    const hashed = await hashPassword('correct-horse-1')
    expect(hashed.iterations === PBKDF2_TARGET || hashed.iterations === PBKDF2_PLATFORM_MAX).toBe(true)
    expect(hashed.salt).toHaveLength(32)
    expect(await verifyPassword('correct-horse-1', hashed.hash, hashed.salt, hashed.iterations)).toBe(true)
    expect(await verifyPassword('correct-horse-2', hashed.hash, hashed.salt, hashed.iterations)).toBe(false)
    const legacy = await hashPassword('correct-horse-1', hashed.salt, PBKDF2_LEGACY)
    expect(legacy.iterations).toBe(100_000)
    expect(await verifyPassword('correct-horse-1', legacy.hash, legacy.salt, PBKDF2_LEGACY)).toBe(true)
  })
})

describe('account auth', () => {
  it('signs up, reads the session, logs out, and rejects a bad password', async () => {
    const store = new MemoryStore()
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'Ada@Example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => 1_700_000_000_000 },
    )
    expect(signup.status).toBe(201)
    const created = (await signup.json()) as { user: { email: string; plan: string } }
    expect(created.user.email).toBe('ada@example.com')
    expect(created.user.plan).toBe('free')
    const cookie = cookiePair(signup)
    expect(cookie.startsWith('lumen-academy_session=')).toBe(true)
    expect(signup.headers.get('set-cookie')).toContain('HttpOnly')
    expect(signup.headers.get('set-cookie')).toContain('SameSite=Lax')
    expect(signup.headers.get('set-cookie')?.includes('Secure')).toBe(false)

    const me = await handleApi(new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie } }), {}, { store, now: () => 1_700_000_000_000 })
    expect(await me.json()).toMatchObject({ user: { email: 'ada@example.com' } })

    const bad = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'nope-pass-9' }),
      }),
      {},
      { store, now: () => 1_700_000_000_000 },
    )
    expect(bad.status).toBe(401)

    const logout = await handleApi(
      new Request('http://lumen-academy.test/api/auth/logout', { method: 'POST', headers: { cookie } }),
      {},
      { store, now: () => 1_700_000_000_000 },
    )
    expect(logout.status).toBe(200)
    const after = await handleApi(new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie } }), {}, { store, now: () => 1_700_000_000_000 })
    expect(await after.json()).toMatchObject({ user: null })
  })

  it('updates account email and password with the current password', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    const cookie = cookiePair(signup)
    const updated = await handleApi(
      new Request('http://lumen-academy.test/api/account', {
        method: 'PATCH',
        headers: { cookie, 'content-type': 'application/json' },
        body: JSON.stringify({
          email: 'ada.updated@example.com',
          password: 'new-lumen-pass-2',
          currentPassword: 'lumen-academy-pass-1',
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(updated.status).toBe(200)
    expect(await updated.json()).toMatchObject({ ok: true, user: { email: 'ada.updated@example.com' } })

    const login = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada.updated@example.com', password: 'new-lumen-pass-2' }),
      }),
      {},
      { store, now: () => now },
    )
    expect(login.status).toBe(200)
  })

  it('logs a reset token without email config and accepts it once', async () => {
    const store = new MemoryStore()
    const logs: string[] = []
    await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => 1_700_000_000_000, log: (message) => logs.push(message) },
    )
    const request = await handleApi(
      new Request('http://lumen-academy.test/api/auth/reset/request', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com' }),
      }),
      {},
      { store, now: () => 1_700_000_000_000, log: (message) => logs.push(message) },
    )
    expect(request.status).toBe(200)
    const line = logs.find((entry) => entry.includes('password reset token')) ?? ''
    expect(line).toContain('ada@example.com')
    const token = line.split(': ').at(-1) ?? ''
    expect(token.length).toBeGreaterThan(20)
    const confirm = await handleApi(
      new Request('http://lumen-academy.test/api/auth/reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, password: 'newer-pass-2' }),
      }),
      {},
      { store, now: () => 1_700_000_000_000 },
    )
    expect(confirm.status).toBe(200)
    const cookie = cookiePair(confirm)
    const login = await handleApi(
      new Request('http://lumen-academy.test/api/auth/login', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'newer-pass-2' }),
      }),
      {},
      { store, now: () => 1_700_000_100_000 },
    )
    expect(login.status).toBe(200)
    expect(cookie.startsWith('lumen-academy_session=')).toBe(true)
    const replay = await handleApi(
      new Request('http://lumen-academy.test/api/auth/reset/confirm', {
        method: 'POST',
        body: JSON.stringify({ token, password: 'third-pass-3' }),
      }),
      {},
      { store, now: () => 1_700_000_100_000 },
    )
    expect(replay.status).toBe(400)
  })

  it('rate limits auth attempts', async () => {
    const store = new MemoryStore()
    const call = (index: number) =>
      handleApi(
        new Request('http://lumen-academy.test/api/auth/login', {
          method: 'POST',
          headers: { 'cf-connecting-ip': '203.0.113.9' },
          body: JSON.stringify({ email: 'ada@example.com', password: `wrong-pass-${index}` }),
        }),
        {},
        { store, now: () => 1_700_000_000_000, limits: { auth: 2, windowMs: 60_000 } },
      )
    expect((await call(1)).status).toBe(401)
    expect((await call(2)).status).toBe(401)
    const blocked = await call(3)
    expect(blocked.status).toBe(429)
    expect(await blocked.json()).toMatchObject({ error: 'rate_limited' })
  })
})

describe('deck isolation', () => {
  it('does not let one account read or delete another account’s deck', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = (email: string) =>
      handleApi(
        new Request('http://lumen-academy.test/api/auth/signup', {
          method: 'POST',
          body: JSON.stringify({ email, password: 'lumen-academy-pass-1' }),
        }),
        {},
        { store, now: () => now },
      )
    const ada = cookiePair(await signup('ada@example.com'))
    const bea = cookiePair(await signup('bea@example.com'))
    const created = await handleApi(
      new Request('http://lumen-academy.test/api/decks', {
        method: 'POST',
        headers: { cookie: ada },
        body: JSON.stringify({
          id: 'deck-ada',
          title: 'Synapses',
          language: 'en',
          source: 'notes',
          cards: [{ id: 'c1', front: 'Synapse', back: 'A junction between neurons', explanation: 'From the notes.' }],
        }),
      }),
      {},
      { store, now: () => now },
    )
    expect(created.status).toBe(201)
    const hidden = await handleApi(new Request('http://lumen-academy.test/api/decks/deck-ada', { headers: { cookie: bea } }), {}, { store, now: () => now })
    expect(hidden.status).toBe(404)
    const list = await handleApi(new Request('http://lumen-academy.test/api/decks', { headers: { cookie: bea } }), {}, { store, now: () => now })
    expect(await list.json()).toMatchObject({ decks: [] })
    const removed = await handleApi(
      new Request('http://lumen-academy.test/api/decks/deck-ada', { method: 'DELETE', headers: { cookie: bea } }),
      {},
      { store, now: () => now },
    )
    expect(removed.status).toBe(404)
    const still = await handleApi(new Request('http://lumen-academy.test/api/decks/deck-ada', { headers: { cookie: ada } }), {}, { store, now: () => now })
    expect(still.status).toBe(200)
  })
})

describe('billing', () => {
  it('says billing is not enabled when Stripe is not configured', async () => {
    const store = new MemoryStore()
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store },
    )
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(signup) },
        body: JSON.stringify({ priceId: 'monthly' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_only' },
      { store, fetchImpl: vi.fn() },
    )
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ error: 'billing_disabled', message: 'Billing is not configured', charged: false })
  })

  it('allows promotion codes in Stripe Checkout', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    let checkoutBody = ''
    const fetchImpl = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const href = String(input)
      if (href.endsWith('/v1/customers') && init?.method === 'POST') {
        return new Response(JSON.stringify({ id: 'cus_123' }), { status: 200 })
      }
      if (href.includes('/v1/prices/')) {
        return new Response(JSON.stringify({ id: 'price_semester', type: 'recurring' }), { status: 200 })
      }
      if (href.includes('/v1/subscriptions') || href.includes('/v1/customers?')) {
        return new Response(JSON.stringify({ data: [] }), { status: 200 })
      }
      checkoutBody = String(init?.body ?? '')
      return new Response(JSON.stringify({ url: 'https://checkout.stripe.com/test' }), { status: 200 })
    })
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/billing/checkout', {
        method: 'POST',
        headers: { cookie: cookiePair(signup) },
        body: JSON.stringify({ priceId: 'semester' }),
      }),
      {
        STRIPE_SECRET_KEY: 'sk_test_placeholder',
        STRIPE_PRICE_ID_PRO_SEMESTER: 'price_semester',
      },
      { store, fetchImpl, now: () => now },
    )
    expect(response.status).toBe(200)
    expect(checkoutBody).toContain('allow_promotion_codes=true')
    expect(checkoutBody).toContain('subscription_data%5Btrial_period_days%5D=7')
    expect(checkoutBody).toContain('payment_method_collection=always')
    expect(checkoutBody).toContain('metadata%5Btrial_offered%5D=true')
  })

  it('upgrades the account through the legacy Stripe webhook route', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    const me = (await signup.json()) as { user: { id: string } }
    const payload = JSON.stringify({
      id: 'evt_legacy_pro',
      type: 'checkout.session.completed',
      data: { object: { client_reference_id: me.user.id, customer: 'cus_legacy', subscription: 'sub_legacy' } },
    })
    const header = await stripeHeader('whsec_liveish', payload, now / 1000)
    const webhook = await handleApi(
      new Request('http://lumen-academy.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': header },
        body: payload,
      }),
      { STRIPE_WEBHOOK_SECRET: 'whsec_liveish' },
      { store, now: () => now },
    )
    expect(await webhook.json()).toMatchObject({ ok: true, duplicate: false })
    const session = await handleApi(
      new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie: cookiePair(signup) } }),
      {},
      { store, now: () => now },
    )
    expect(await session.json()).toMatchObject({ user: { plan: 'pro', planStatus: 'active' } })
  })

  it('verifies the webhook and upgrades the matching account once', async () => {
    const store = new MemoryStore()
    const now = 1_700_000_000_000
    const signup = await handleApi(
      new Request('http://lumen-academy.test/api/auth/signup', {
        method: 'POST',
        body: JSON.stringify({ email: 'ada@example.com', password: 'lumen-academy-pass-1' }),
      }),
      {},
      { store, now: () => now },
    )
    const me = (await signup.json()) as { user: { id: string } }
    const payload = JSON.stringify({
      id: 'evt_pro_1',
      type: 'checkout.session.completed',
      data: { object: { client_reference_id: me.user.id, customer: 'cus_123', subscription: 'sub_123' } },
    })
    const header = await stripeHeader('whsec_liveish', payload, now / 1000)
    const call = () =>
      handleApi(
        new Request('http://lumen-academy.test/api/billing/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': header },
          body: payload,
        }),
        { STRIPE_WEBHOOK_SECRET: 'whsec_liveish' },
        { store, now: () => now },
      )
    const first = await call()
    const second = await call()
    expect(await first.json()).toMatchObject({ ok: true, duplicate: false, charged: false })
    expect(await second.json()).toMatchObject({ duplicate: true, charged: false })
    const session = await handleApi(
      new Request('http://lumen-academy.test/api/auth/me', { headers: { cookie: cookiePair(signup) } }),
      {},
      { store, now: () => now },
    )
    expect(await session.json()).toMatchObject({ user: { plan: 'pro', planStatus: 'active' } })
    const bad = await handleApi(
      new Request('http://lumen-academy.test/api/billing/webhook', { method: 'POST', body: payload }),
      { STRIPE_WEBHOOK_SECRET: 'whsec_liveish' },
      { store, now: () => now },
    )
    expect(bad.status).toBe(400)
  })
})

describe('generation hardening', () => {
  it('rate limits generate', async () => {
    const store = new MemoryStore()
    const body = JSON.stringify({ sourceType: 'notes', language: 'en', text: 'Synapse: A junction.\n\nAxon: A fiber.\n\nWhat is myelin?\nAn insulating sheath.' })
    const call = () =>
      handleApi(
        new Request('http://lumen-academy.test/api/generate', {
          method: 'POST',
          headers: { 'cf-connecting-ip': '203.0.113.10' },
          body,
        }),
        {},
        { store, limits: { generate: 1, windowMs: 60_000 } },
      )
    expect((await call()).status).toBe(200)
    expect((await call()).status).toBe(429)
  })

  it('chunks a long source into parallel model calls and drops response_format after a 400', async () => {
    const calls: Array<Record<string, unknown>> = []
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as Record<string, unknown>
      calls.push(payload)
      if (calls.length === 1) return new Response('nope', { status: 400 })
      const index = calls.length
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  cards: [
                    { front: `Q${index}a`, back: `A${index}a from the source`, explanation: `Explains chunk ${index} a.` },
                    { front: `Q${index}b`, back: `A${index}b from the source`, explanation: `Explains chunk ${index} b.` },
                    { front: `Q${index}c`, back: `A${index}c from the source`, explanation: `Explains chunk ${index} c.` },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      )
    })
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: 'x'.repeat(16_000), title: 'Long' }),
      }),
      { Open_router_API: 'router-key', LLM_MODEL_PRO: 'test-pro-model' },
      { fetchImpl, resolvePlan: async () => 'pro', store: new MemoryStore() },
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as { fallback: boolean; cards: unknown[] }
    expect(body.fallback).toBe(false)
    expect(body.cards.length).toBeGreaterThanOrEqual(3)
    expect(body.cards.length).toBeLessThanOrEqual(15)
    expect(calls.length).toBeGreaterThanOrEqual(3)
    expect(calls.length).toBeLessThanOrEqual(6)
    expect(calls[0]?.response_format).toEqual({ type: 'json_object' })
    expect(calls.some((payload) => payload.response_format == null)).toBe(true)
    expect(calls[0]?.max_tokens).toBe(8_192)
    const auth = new Headers((fetchImpl.mock.calls[0] as [string, RequestInit])[1].headers).get('authorization')
    expect(auth).toBe('Bearer router-key')
  })

  it('adds security headers', async () => {
    const response = await handleApi(new Request('http://lumen-academy.test/api/health'), {}, { store: new MemoryStore() })
    expect(response.headers.get('x-content-type-options')).toBe('nosniff')
    expect(response.headers.get('x-frame-options')).toBe('DENY')
    expect(response.headers.get('referrer-policy')).toBe('strict-origin-when-cross-origin')
    expect(response.headers.get('content-security-policy')).toContain("default-src 'self'")
  })
})

describe('D1 queries', () => {
  it('scopes deck reads to the user id', async () => {
    const sqls: string[] = []
    const binds: unknown[][] = []
    const db: D1Database = {
      prepare(sql: string) {
        return {
          bind(...values: unknown[]) {
            return {
              async first() {
                sqls.push(sql)
                binds.push(values)
                return null
              },
              async all() {
                sqls.push(sql)
                binds.push(values)
                return { results: [] }
              },
              async run() {
                sqls.push(sql)
                binds.push(values)
                return { success: true }
              },
            }
          },
        }
      },
    }
    const store = new D1Store(db)
    expect(await store.getDeck('user-a', 'deck-1')).toBeNull()
    expect(sqls[0]).toContain('user_id = ?')
    expect(binds[0]).toEqual(['deck-1', 'user-a'])
  })
})
