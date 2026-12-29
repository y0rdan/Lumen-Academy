import { describe, expect, it } from 'vitest'
import {
  CHUNK_OVERLAP,
  CHUNK_TRIGGER,
  interleaveCards,
  isNearDuplicate,
  MAX_PARALLEL_CHUNKS,
  selectSourceChunks,
} from './chunks'

describe('source chunks', () => {
  it('keeps a short source in one chunk', () => {
    expect(selectSourceChunks('a'.repeat(CHUNK_TRIGGER))).toHaveLength(1)
  })

  it('covers a long source with contiguous overlapping windows and no large gaps', () => {
    const text = Array.from({ length: 80_000 }, (_, index) => String.fromCharCode(65 + (index % 23))).join('')
    const chunks = selectSourceChunks(text)
    expect(chunks.length).toBeGreaterThan(1)
    expect(chunks.length).toBeLessThanOrEqual(MAX_PARALLEL_CHUNKS)
    expect(chunks[0]?.startsWith(text.slice(0, 20))).toBe(true)
    expect(chunks.at(-1)?.endsWith(text.slice(-20))).toBe(true)

    let cursor = 0
    for (const chunk of chunks) {
      const at = text.indexOf(chunk, Math.max(0, cursor - CHUNK_OVERLAP - 5))
      expect(at).toBeGreaterThanOrEqual(0)
      expect(at).toBeLessThanOrEqual(cursor)
      cursor = at + chunk.length
    }
    expect(cursor).toBe(text.length)
    expect(chunks.join('').length).toBeGreaterThan(text.length)
  })

  it('does not skip a middle region the old start/middle/end windows dropped', () => {
    const marker = 'UNIQUE_MIDDLE_MARKER_42'
    const text = `${'A'.repeat(30_000)}${marker}${'B'.repeat(30_000)}`
    const chunks = selectSourceChunks(text)
    expect(chunks.some((chunk) => chunk.includes(marker))).toBe(true)
  })
})

describe('card dedupe', () => {
  it('drops punctuation and wording variants of the same card', () => {
    const cards = interleaveCards([
      [
        { front: 'What is a firewall?', back: 'A traffic filter.', explanation: 'Policy.' },
        { front: 'What is MFA?', back: 'Two factors.', explanation: 'Identity.' },
      ],
      [
        { front: 'What is a firewall', back: 'A traffic filter', explanation: 'Policy again.' },
        { front: 'Define least privilege', back: 'Only needed access.', explanation: 'Roles.' },
      ],
    ])
    expect(cards.map((card) => card.front)).toEqual(['What is a firewall?', 'What is MFA?', 'Define least privilege'])
  })

  it('treats normalized punctuation as the same phrase', () => {
    expect(isNearDuplicate('Zero-trust access!', 'zero trust access')).toBe(true)
    expect(isNearDuplicate('What is phishing?', 'Where does photosynthesis occur?')).toBe(false)
  })
})
