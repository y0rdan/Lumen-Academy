import { describe, expect, it, vi } from 'vitest'
import { handleApi } from './handler'
import { MemoryStore } from './store'

describe('YouTube transcript endpoint', () => {
  it('disables transcript fetching while YouTube support is hidden', async () => {
    const fetchImpl = vi.fn()
    const response = await handleApi(
      new Request('http://aegis-academy.test/api/youtube/transcript', {
        method: 'POST',
        body: JSON.stringify({
          url: 'https://www.youtube.com/watch?v=k7jcXFceKSY',
          language: 'en',
        }),
      }),
      {},
      { fetchImpl, store: new MemoryStore() },
    )
    expect(response.status).toBe(503)
    expect(await response.json()).toMatchObject({ ok: false, error: 'disabled' })
    expect(fetchImpl).not.toHaveBeenCalled()
  })
})
