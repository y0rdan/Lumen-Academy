import { describe, expect, it, vi } from 'vitest'
import { SAMPLE_NOTES_EN } from '../data/samples'
import { handleApi } from './handler'

const notesRequest = () =>
  new Request('http://lumen.test/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sourceType: 'notes', language: 'en', text: SAMPLE_NOTES_EN, title: 'Synapses' }),
  })

describe('generate API', () => {
  it('uses the local extractor when no model key is configured', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(notesRequest(), {}, { fetchImpl })
    const body = (await response.json()) as { ok: boolean; fallback: boolean; cards: unknown[] }
    expect(response.status).toBe(200)
    expect(body.ok).toBe(true)
    expect(body.fallback).toBe(true)
    expect(body.cards.length).toBeGreaterThanOrEqual(4)
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('accepts a model payload and falls back when the model returns junk', async () => {
    const good = vi.fn(async () =>
      new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'Cells',
                  description: 'From the model',
                  cards: [
                    { front: 'One', back: 'First answer', explanation: 'From the source.' },
                    { front: 'Two', back: 'Second answer', explanation: 'Also from the source.' },
                    { front: 'Three', back: 'Third answer', explanation: 'Still from the source.' },
                  ],
                }),
              },
            },
          ],
        }),
        { status: 200 },
      ),
    )
    const success = await handleApi(notesRequest(), { LLM_API_KEY: 'test-key' }, { fetchImpl: good })
    const successBody = (await success.json()) as { fallback: boolean; title: string }
    expect(successBody.fallback).toBe(false)
    expect(successBody.title).toBe('Synapses')

    const junk = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'nope' } }] }), { status: 200 }))
    const fallback = await handleApi(notesRequest(), { LLM_API_KEY: 'test-key' }, { fetchImpl: junk })
    const fallbackBody = (await fallback.json()) as { ok: boolean; fallback: boolean; cards: unknown[] }
    expect(fallbackBody.ok).toBe(true)
    expect(fallbackBody.fallback).toBe(true)
    expect(fallbackBody.cards.length).toBeGreaterThanOrEqual(4)
  })

  it('does not build cards when a YouTube link has no captions', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: 'youtube',
          language: 'en',
          youtubeUrl: 'https://www.youtube.com/watch?v=abcdefghijk',
        }),
      }),
      {},
      { fetchImpl },
    )
    expect(response.status).toBe(200)
    const body = (await response.json()) as { ok: boolean; error?: string; cards?: unknown }
    expect(body).toEqual({ ok: false, error: 'captions' })
    expect(body.cards).toBeUndefined()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('keeps checkout as a placeholder even if a Stripe key is present', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen.test/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ priceId: 'semester' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_placeholder' },
      { fetchImpl },
    )
    const body = (await response.json()) as { charged: boolean; placeholder: boolean; stripeKeyPresent: boolean; priceId: string }
    expect(body.charged).toBe(false)
    expect(body.placeholder).toBe(true)
    expect(body).not.toHaveProperty('stripeKeyPresent')
    expect(body.priceId).toBe('semester')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('stops generation when the kill switch is on', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(notesRequest(), { DISABLE_GENERATION: 'true', LLM_API_KEY: 'test-key' }, { fetchImpl })
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, error: 'disabled' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('caps free input at 20,000 characters and ignores a client plan claim', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: 'x'.repeat(20_001), plan: 'pro' }),
      }),
      {},
      { fetchImpl },
    )
    expect(response.status).toBe(413)
    expect(await response.json()).toMatchObject({ ok: false, error: 'too_long', limit: 20_000 })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('allows the longer cap only for a verified pro plan and caps model output tokens', async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { max_tokens?: number }
      expect(payload.max_tokens).toBe(8_192)
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  cards: [
                    { front: 'One', back: 'First answer', explanation: 'From the source.' },
                    { front: 'Two', back: 'Second answer', explanation: 'Also from the source.' },
                    { front: 'Three', back: 'Third answer', explanation: 'Still from the source.' },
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
      new Request('http://lumen.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: 'x'.repeat(20_001), title: 'Long' }),
      }),
      { LLM_API_KEY: 'test-key' },
      { fetchImpl, resolvePlan: async () => 'pro' },
    )
    expect(response.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalled()
  })

  it('refuses to fetch a YouTube host outside the allowlist', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: 'youtube',
          language: 'en',
          youtubeUrl: 'https://evil.example/watch?v=abcdefghijk',
        }),
      }),
      {},
      { fetchImpl },
    )
    expect(response.status).toBe(400)
    expect(await response.json()).toMatchObject({ ok: false, error: 'bad_url' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('requests oEmbed only from www.youtube.com', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url).startsWith('https://www.youtube.com/oembed?')).toBe(true)
      expect(url).not.toContain('evil.example')
      return new Response(JSON.stringify({ title: 'Photosynthesis basics' }), { status: 200 })
    })
    const response = await handleApi(
      new Request('http://lumen.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({
          sourceType: 'youtube',
          language: 'en',
          youtubeUrl: 'https://youtu.be/abcdefghijk',
          text: 'Photosynthesis: The process plants use to convert light into chemical energy.\n\nChlorophyll: The pigment that captures light.\n\nWhat is glucose?\nThe sugar plants store from photosynthesis.',
        }),
      }),
      {},
      { fetchImpl },
    )
    expect(response.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalledOnce()
  })
})

async function stripeHeader(secret: string, body: string, timestamp: number): Promise<string> {
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign'])
  const mac = await crypto.subtle.sign('HMAC', key, new TextEncoder().encode(`${timestamp}.${body}`))
  const hex = [...new Uint8Array(mac)].map((byte) => byte.toString(16).padStart(2, '0')).join('')
  return `t=${timestamp},v1=${hex}`
}

describe('stripe webhook', () => {
  const secret = 'whsec_test'
  const now = 1_700_000_000_000
  const payload = JSON.stringify({ id: 'evt_test_1', type: 'checkout.session.completed' })

  it('returns 400 when the signature is missing or invalid', async () => {
    const missing = await handleApi(
      new Request('http://lumen.test/api/stripe/webhook', { method: 'POST', body: payload }),
      { STRIPE_WEBHOOK_SECRET: secret },
      { now: () => now },
    )
    expect(missing.status).toBe(400)

    const header = await stripeHeader('other-secret', payload, now / 1000)
    const invalid = await handleApi(
      new Request('http://lumen.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': header },
        body: payload,
      }),
      { STRIPE_WEBHOOK_SECRET: secret },
      { now: () => now },
    )
    expect(invalid.status).toBe(400)
    expect(await invalid.json()).toMatchObject({ error: 'invalid_signature' })
  })

  it('accepts a signed event once and treats a repeat as a duplicate', async () => {
    const seen = new Set<string>()
    const header = await stripeHeader(secret, payload, now / 1000)
    const request = () =>
      new Request('http://lumen.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': header },
        body: payload,
      })
    const claimStripeEvent = async (id: string) => {
      if (seen.has(id)) return 'duplicate' as const
      seen.add(id)
      return 'new' as const
    }
    const first = await handleApi(request(), { STRIPE_WEBHOOK_SECRET: secret }, { now: () => now, claimStripeEvent })
    const second = await handleApi(request(), { STRIPE_WEBHOOK_SECRET: secret }, { now: () => now, claimStripeEvent })
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({ ok: true, duplicate: false, charged: false })
    expect(await second.json()).toMatchObject({ ok: true, duplicate: true, charged: false })
  })

  it('records the event id in stripe_events and ignores a duplicate insert', async () => {
    const header = await stripeHeader(secret, payload, now / 1000)
    const fetchImpl = vi
      .fn()
      .mockResolvedValueOnce(new Response(JSON.stringify([{ id: 'evt_test_1' }]), { status: 201 }))
      .mockResolvedValueOnce(new Response(JSON.stringify([]), { status: 201 }))
    const env = { STRIPE_WEBHOOK_SECRET: secret, SUPABASE_URL: 'https://example.supabase.co', SUPABASE_SERVICE_ROLE_KEY: 'service-role' }
    const call = () =>
      handleApi(
        new Request('http://lumen.test/api/stripe/webhook', {
          method: 'POST',
          headers: { 'stripe-signature': header },
          body: payload,
        }),
        env,
        { now: () => now, fetchImpl },
      )
    const first = await call()
    const second = await call()
    expect(await first.json()).toMatchObject({ duplicate: false, charged: false })
    expect(await second.json()).toMatchObject({ duplicate: true, charged: false })
    const [url, init] = fetchImpl.mock.calls[0] as [string, RequestInit]
    expect(url).toBe('https://example.supabase.co/rest/v1/stripe_events?on_conflict=id')
    expect(new Headers(init.headers).get('authorization')).toBe('Bearer service-role')
    expect(JSON.parse(String(init.body))).toEqual({ id: 'evt_test_1', event_type: 'checkout.session.completed' })
  })
})
