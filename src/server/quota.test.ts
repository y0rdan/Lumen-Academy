import { describe, expect, it, vi } from 'vitest'
import { SAMPLE_NOTES_EN } from '../data/samples'
import { FREE_MONTHLY_GENERATIONS } from '../lib/pricing'
import { handleApi } from './handler'
import { MemoryStore } from './store'

function notesRequest() {
  return new Request('http://lumen-academy.test/api/generate', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ sourceType: 'notes', language: 'en', text: SAMPLE_NOTES_EN, title: 'Cells' }),
  })
}

function okModel() {
  return vi.fn(async () =>
    new Response(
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
    ),
  )
}

describe('generation quotas', () => {
  it('lets only one of two parallel requests take the last monthly slot', async () => {
    const store = new MemoryStore()
    const now = Date.UTC(2026, 11, 15)
    const fetchImpl = okModel()
    const first = await handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl, store, now: () => now, llmRuntime: { sleep: async () => undefined } })
    const firstBody = (await first.json()) as { fallback: boolean; quotaExceeded?: boolean }
    expect(firstBody.fallback).toBe(false)
    const ipHash = store.usage[0]?.ipHash ?? null
    expect(ipHash).toBeTruthy()
    while (store.usage.length < FREE_MONTHLY_GENERATIONS - 1) {
      store.usage.push({
        id: `fill-${store.usage.length}`,
        userId: null,
        ipHash,
        createdAt: new Date(now).toISOString(),
      })
    }

    const [a, b] = await Promise.all([
      handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl: okModel(), store, now: () => now, llmRuntime: { sleep: async () => undefined } }),
      handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl: okModel(), store, now: () => now, llmRuntime: { sleep: async () => undefined } }),
    ])
    const bodies = [(await a.json()) as { quotaExceeded?: boolean; fallback: boolean }, (await b.json()) as { quotaExceeded?: boolean; fallback: boolean }]
    expect(bodies.filter((body) => body.quotaExceeded).length).toBe(1)
    expect(bodies.filter((body) => !body.quotaExceeded && !body.fallback).length).toBe(1)
  })

  it('releases a monthly reservation when remote AI fails', async () => {
    const store = new MemoryStore()
    const junk = vi.fn(async () => new Response(JSON.stringify({ choices: [{ message: { content: 'nope' } }] }), { status: 200 }))
    const response = await handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl: junk, store, llmRuntime: { sleep: async () => undefined } })
    const body = (await response.json()) as { ok: boolean; error?: string }
    expect(body.ok).toBe(false)
    expect(body.error).toBe('ai_failed')
    expect(store.usage).toHaveLength(0)
  })

  it('does not charge a guest daily slot when generation fails', async () => {
    const store = new MemoryStore()
    const response = await handleApi(
      new Request('http://lumen-academy.test/api/generate', {
        method: 'POST',
        body: JSON.stringify({ sourceType: 'notes', language: 'en', text: '   ', title: 'Empty' }),
      }),
      { LLM_API_KEY: 'k' },
      { store, fetchImpl: okModel() },
    )
    expect(response.status).toBe(200)
    expect(await response.json()).toMatchObject({ ok: false, error: 'empty' })
    const followUp = okModel()
    for (let index = 0; index < 3; index += 1) {
      const next = await handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl: followUp, store, llmRuntime: { sleep: async () => undefined } })
      expect(next.status).toBe(200)
    }
    const blocked = await handleApi(notesRequest(), { LLM_API_KEY: 'k' }, { fetchImpl: followUp, store, llmRuntime: { sleep: async () => undefined } })
    expect(blocked.status).toBe(401)
  })

  it('reuses a cached draft instead of calling the model again', async () => {
    const store = new MemoryStore()
    const fetchImpl = okModel()
    const env = { LLM_API_KEY: 'k', LLM_MODEL: 'std-model' }
    const first = await handleApi(notesRequest(), env, { fetchImpl, store, llmRuntime: { sleep: async () => undefined } })
    expect(((await first.json()) as { fallback: boolean }).fallback).toBe(false)
    expect(fetchImpl).toHaveBeenCalledTimes(1)
    const secondFetch = okModel()
    const second = await handleApi(notesRequest(), env, { fetchImpl: secondFetch, store, llmRuntime: { sleep: async () => undefined } })
    expect(((await second.json()) as { fallback: boolean }).fallback).toBe(false)
    expect(secondFetch).not.toHaveBeenCalled()
  })
})
