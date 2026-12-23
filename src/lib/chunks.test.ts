import { describe, expect, it } from 'vitest'
import { CHUNK_SIZE, CHUNK_TRIGGER, selectSourceChunks } from './chunks'

describe('source chunks', () => {
  it('keeps a short source in one chunk', () => {
    expect(selectSourceChunks('a'.repeat(CHUNK_TRIGGER))).toHaveLength(1)
  })

  it('takes three evenly spaced chunks from a long source', () => {
    const text = Array.from({ length: 65_000 }, (_, index) => String.fromCharCode(65 + (index % 23))).join('')
    const chunks = selectSourceChunks(text)
    const middle = Math.floor((text.length - CHUNK_SIZE) / 2)
    const end = text.length - CHUNK_SIZE
    expect(chunks).toEqual([text.slice(0, CHUNK_SIZE), text.slice(middle, middle + CHUNK_SIZE), text.slice(end)])
    expect(middle).toBeGreaterThan(10_000)
    expect(end - middle).toBeGreaterThan(10_000)
  })
})
