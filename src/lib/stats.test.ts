import { describe, expect, it } from 'vitest'
import { countDailyCards } from './stats'
import type { Deck } from '../types'

function deck(id: string, dueCount: number): Deck {
  return {
    id,
    title: id,
    description: '',
    language: 'en',
    source: 'notes',
    sourceLabel: '',
    cert: '',
    demo: false,
    createdAt: '2026-12-18T00:00:00.000Z',
    cards: Array.from({ length: dueCount }, (_, index) => ({
      id: `${id}:${index}`,
      front: `Q${index}`,
      back: 'A',
      explanation: '',
      ease: 2.5,
      interval: 0,
      repetitions: 0,
      lapses: 0,
      due: '2026-12-18',
    })),
  }
}

describe('daily card queue', () => {
  it('caps the displayed daily queue at ten cards', () => {
    expect(countDailyCards([deck('a', 6), deck('b', 6)], '2026-12-18')).toBe(10)
  })

  it('counts fewer than ten when only a small queue is due', () => {
    expect(countDailyCards([deck('a', 3)], '2026-12-18')).toBe(3)
  })
})
