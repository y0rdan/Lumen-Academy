import { describe, expect, it } from 'vitest'
import { assertCanAdd, canCreateDeck, DeckLimitError, FREE_DECK_LIMIT, freeDeckUsage } from './limits'

const starters = [
  { id: 'starter-cellular', source: 'starter' },
  { id: 'starter-revolucion', source: 'starter' },
]

const user = (count: number) =>
  Array.from({ length: count }, (_, index) => ({ id: `user-${index}`, source: 'notes' }))

describe('free tier deck limit', () => {
  it('caps free accounts at 2 created decks and ignores starters', () => {
    expect(FREE_DECK_LIMIT).toBe(2)
    expect(canCreateDeck(starters, 'free')).toBe(true)
    expect(freeDeckUsage(starters)).toEqual({ used: 0, limit: 2 })
    expect(canCreateDeck([...starters, ...user(1)], 'free')).toBe(true)
    expect(canCreateDeck([...starters, ...user(2)], 'free')).toBe(false)
    expect(freeDeckUsage([...starters, ...user(2)])).toEqual({ used: 2, limit: 2 })
    expect(canCreateDeck([...starters, ...user(3)], 'free')).toBe(false)
  })

  it('lets Pro add decks past the free cap', () => {
    expect(canCreateDeck([...starters, ...user(2)], 'pro')).toBe(true)
    expect(() => assertCanAdd([...starters, ...user(2)], 'pro', { id: 'new', source: 'pdf' })).not.toThrow()
  })

  it('throws when a free account saves a third deck, and allows edits', () => {
    const decks = [...starters, ...user(2)]
    expect(() => assertCanAdd(decks, 'free', { id: 'new', source: 'notes' })).toThrow(DeckLimitError)
    expect(() => assertCanAdd(decks, 'free', { id: 'user-0', source: 'notes' })).not.toThrow()
    expect(() => assertCanAdd(decks, 'free', { id: 'starter-extra', source: 'starter' })).not.toThrow()
  })
})
