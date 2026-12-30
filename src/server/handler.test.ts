import { describe, expect, it, vi } from 'vitest'
import { SAMPLE_NOTES_EN } from '../data/samples'
import { handleApi } from './handler'
import { MemoryStore } from './store'

const notesRequest = () =>
  new Request('http://lumen-academy.test/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sourceType: 'notes', language: 'en', text: SAMPLE_NOTES_EN, title: 'Synapses' }),
  })

describe('generate API', () => {
  it('requires a configured remote model instead of using the local extractor', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(notesRequest(), {}, { fetchImpl })
    const body = (await response.json()) as { ok: boolean; error?: string }
    expect(body.ok).toBe(false)
    expect(body.error).toBe('ai_failed')
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('accepts a model payload and returns an error when the model returns junk', async () => {
    const good = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        title: 'Cells',
        description: 'From the model',
        cards: [
          { front: 'One', back: 'First answer', explanation: 'From the source.' },
          { front: 'Two', back: 'Second answer', explanation: 'Also from the source.' },
          { front: 'Three', back: 'Third answer', explanation: 'Still from the source.' },
        ],
      }) } }] }), { status: 200 }),
    )
    const store = new MemoryStore()
    const success = await handleApi(notesRequest(), { LLM_API_KEY: 'test-key' }, { fetchImpl: good, store })
    const successBody = (await success.json()) as { fallback: boolean; title: string }
    expect(successBody.fallback).toBe(false)
    expect(successBody.title).toBe('Synapses')

    const junk = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'nope' } }] }), { status: 200 }))
    const failed = await handleApi(notesRequest(), { LLM_API_KEY: 'test-key' }, { fetchImpl: junk, store: new MemoryStore() })
    const failedBody = (await failed.json()) as { ok: boolean; error?: string; detail?: string }
    expect(failedBody.ok).toBe(false)
    expect(failedBody.error).toBe('ai_failed')
    expect(failedBody.detail?.toLowerCase()).toContain('provider')
  })

  it('sends the deck name to the model and infers exam style when cert is omitted', async () => {
    const fetchImpl = vi.fn(async (_url: RequestInfo | URL, init?: RequestInit) => {
      const payload = JSON.parse(String(init?.body)) as { messages?: Array<{ role?: string; content?: string }> }
      const userPrompt = payload.messages?.find((message) => message.role === 'user')?.content ?? ''
      expect(userPrompt).toContain('<deck_name>\nsc-100\n</deck_name>')
      expect(userPrompt).toContain('Microsoft SC-100 (SC-100)')
      expect(userPrompt).toContain('style of that specific exam')
      expect(userPrompt).toContain('source notes remain the only source of facts')
      return new Response(
        JSON.stringify({
          choices: [
            {
              message: {
                content: JSON.stringify({
                  title: 'SC-100',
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
      new Request('http://lumen-academy.test/api/generate', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: SAMPLE_NOTES_EN, title: 'sc-100' }),
      }),
      { LLM_API_KEY: 'test-key' },
      { fetchImpl, store: new MemoryStore() },
    )
    expect(response.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalled()
  })

  it('does not build cards when a YouTube link has no captions', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/generate', {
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
    expect(response.status).toBe(503)
    const body = (await response.json()) as { ok: boolean; error?: string; cards?: unknown }
    expect(body).toEqual({ ok: false, error: 'disabled' })
    expect(body.cards).toBeUndefined()
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('returns 404 for the deprecated checkout route', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/checkout', {
        method: 'POST',
        body: JSON.stringify({ priceId: 'semester' }),
      }),
      { STRIPE_SECRET_KEY: 'sk_test_placeholder' },
      { fetchImpl },
    )
    expect(response.status).toBe(404)
    expect(await response.json()).toMatchObject({ ok: false, error: 'not_found' })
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
      new Request('http://lumen-academy.test/api/generate', {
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
      new Request('http://lumen-academy.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: 'x'.repeat(20_001), title: 'Long' }),
      }),
      { LLM_API_KEY: 'test-key', LLM_MODEL_PRO: 'test-pro-model' },
      { fetchImpl, resolvePlan: async () => 'pro' },
    )
    expect(response.status).toBe(200)
    expect(fetchImpl).toHaveBeenCalled()
  })

  it('refuses to fetch a YouTube host outside the allowlist', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/generate', {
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
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, error: 'disabled' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('requests oEmbed only from www.youtube.com', async () => {
    const fetchImpl = vi.fn(async (url: RequestInfo | URL) => {
      expect(String(url).startsWith('https://www.youtube.com/oembed?')).toBe(true)
      expect(url).not.toContain('evil.example')
      return new Response(JSON.stringify({ title: 'Photosynthesis basics' }), { status: 200 })
    })
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/generate', {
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
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, error: 'disabled' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })

  it('continues AI generation when the D1 generation cache is unavailable', async () => {
    class BrokenCacheStore extends MemoryStore {
      override async getGenerationCache(): Promise<string | null> {
        throw new Error('D1_ERROR: no such table: generation_cache')
      }
      override async putGenerationCache(): Promise<void> {
        throw new Error('D1_ERROR: database temporarily unavailable')
      }
    }
    const fetchImpl = vi.fn(async () =>
      new Response(JSON.stringify({ choices: [{ message: { content: JSON.stringify({
        title: 'Cells',
        description: 'Generated without cache',
        cards: [
          { front: 'One', back: 'First answer', explanation: 'From the source.' },
          { front: 'Two', back: 'Second answer', explanation: 'From the source.' },
          { front: 'Three', back: 'Third answer', explanation: 'From the source.' },
        ],
      }) } }] }), { status: 200 }),
    )
    const logs: string[] = []
    const response = await handleApi(notesRequest(), { LLM_API_KEY: 'test-key' }, {
      fetchImpl,
      store: new BrokenCacheStore(),
      log: (message) => logs.push(message),
    })
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ fallback: false, title: 'Synapses' })
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    expect(logs.some((message) => message.includes('cache read failed'))).toBe(true)
    expect(logs.some((message) => message.includes('cache write failed'))).toBe(true)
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
      new Request('http://lumen-academy.test/api/stripe/webhook', { method: 'POST', body: payload }),
      { STRIPE_WEBHOOK_SECRET: secret },
      { now: () => now },
    )
    expect(missing.status).toBe(400)

    const header = await stripeHeader('other-secret', payload, now / 1000)
    const invalid = await handleApi(
      new Request('http://lumen-academy.test/api/stripe/webhook', {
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
    const store = new MemoryStore()
    const header = await stripeHeader(secret, payload, now / 1000)
    const request = () =>
      new Request('http://lumen-academy.test/api/stripe/webhook', {
        method: 'POST',
        headers: { 'stripe-signature': header },
        body: payload,
      })
    const first = await handleApi(request(), { STRIPE_WEBHOOK_SECRET: secret }, { now: () => now, store })
    const second = await handleApi(request(), { STRIPE_WEBHOOK_SECRET: secret }, { now: () => now, store })
    expect(first.status).toBe(200)
    expect(await first.json()).toMatchObject({ ok: true, duplicate: false, charged: false })
    expect(await second.json()).toMatchObject({ ok: true, duplicate: true, charged: false })
  })

})
