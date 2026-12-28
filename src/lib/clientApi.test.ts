import { afterEach, describe, expect, it, vi } from 'vitest'
import { SAMPLE_NOTES_EN } from '../data/samples'
import { generateDeck } from './clientApi'

const input = { sourceType: 'notes' as const, language: 'en' as const, text: SAMPLE_NOTES_EN, title: 'Cells' }

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('generateDeck client fallbacks', () => {
  it('returns an offline flag when the API rate-limits the request', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => new Response(JSON.stringify({ ok: false, error: 'rate_limited' }), { status: 429 })),
    )
    const result = await generateDeck(input)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.fallback).toBe(true)
    expect(result.offlineFallback).toBe(true)
    expect(result.cards.length).toBeGreaterThanOrEqual(3)
  })

  it('returns an offline flag when the network request fails', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () => {
        throw new Error('offline')
      }),
    )
    const result = await generateDeck(input)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.offlineFallback).toBe(true)
  })

  it('keeps a quotaExceeded payload from the API so the UI can show it', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async () =>
        new Response(
          JSON.stringify({
            ok: true,
            demo: false,
            fallback: true,
            truncated: false,
            quotaExceeded: true,
            title: 'Cells',
            description: 'Local',
            cards: [
              { front: 'One', back: 'First', explanation: 'From notes.' },
              { front: 'Two', back: 'Second', explanation: 'From notes.' },
              { front: 'Three', back: 'Third', explanation: 'From notes.' },
            ],
            sourceLabel: '',
            language: 'en',
            sourceType: 'notes',
            examQuestions: [],
            studyGuide: { summary: 'Guide', sections: [] },
          }),
          { status: 200 },
        ),
      ),
    )
    const result = await generateDeck(input)
    expect(result.ok).toBe(true)
    if (!result.ok) return
    expect(result.quotaExceeded).toBe(true)
  })
})
