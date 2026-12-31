import { describe, expect, it } from 'vitest'
import { calculateReadiness } from './readiness'

describe('readiness score', () => {
  it('starts at not ready when nothing has been attempted', () => {
    const result = calculateReadiness({ bankTopics: ['Cells', 'Energy'], missedOpen: 0, missedCleared: 0 })
    expect(result.score).toBe(0)
    expect(result.status).toBe('not_ready')
    expect(result.accuracy).toBe(0)
    expect(result.coverage).toBe(0)
    expect(result.uncovered).toEqual(['Cells', 'Energy'])
  })

  it('weighs the newest attempt more than an older miss', () => {
    const result = calculateReadiness({
      examAttempts: [
        { correct: 2, total: 10, createdAt: '2026-12-01T00:00:00.000Z', topicStats: [{ topic: 'Cells', correct: 2, total: 10 }] },
        { correct: 10, total: 10, createdAt: '2026-12-10T00:00:00.000Z', topicStats: [{ topic: 'Cells', correct: 10, total: 10 }] },
      ],
      bankTopics: ['Cells'],
      missedOpen: 0,
      missedCleared: 2,
    })
    expect(result.accuracy).toBeGreaterThan(85)
    expect(result.accuracy).toBeLessThan(95)
    expect(result.coverage).toBe(100)
    expect(result.weakAreas[0]).toMatchObject({ topic: 'Cells', accuracy: 60 })
  })

  it('marks exam ready only with strong accuracy and topic coverage', () => {
    const ready = calculateReadiness({
      examAttempts: [
        {
          correct: 8,
          total: 10,
          createdAt: '2026-12-18T00:00:00.000Z',
          topicStats: [
            { topic: 'Cells', correct: 3, total: 3 },
            { topic: 'Energy', correct: 3, total: 3 },
            { topic: 'Genetics', correct: 2, total: 4 },
          ],
        },
      ],
      quizAttempts: [{ correct: 4, total: 5, createdAt: '2026-12-17T00:00:00.000Z' }],
      bankTopics: ['Cells', 'Energy', 'Genetics'],
      missedOpen: 0,
      missedCleared: 3,
    })
    expect(ready.score).toBeGreaterThanOrEqual(80)
    expect(ready.accuracy).toBeGreaterThanOrEqual(75)
    expect(ready.coverage).toBe(100)
    expect(ready.status).toBe('exam_ready')
    expect(ready.weakAreas.map((area) => area.topic)).toEqual(['Genetics'])

    const close = calculateReadiness({
      examAttempts: [
        {
          correct: 6,
          total: 10,
          createdAt: '2026-12-18T00:00:00.000Z',
          topicStats: [
            { topic: 'Cells', correct: 5, total: 5 },
            { topic: 'Energy', correct: 1, total: 5 },
          ],
        },
      ],
      bankTopics: ['Cells', 'Energy', 'Genetics'],
      missedOpen: 2,
      missedCleared: 1,
    })
    expect(close.status).toBe('getting_close')
    expect(close.weakAreas[0]?.topic).toBe('Energy')
    expect(close.uncovered).toEqual(['Genetics'])
    expect(close.mastery).toBeLessThan(close.accuracy + 25)

    const quizzesOnly = calculateReadiness({
      quizAttempts: [{ correct: 9, total: 10, createdAt: '2026-12-18T00:00:00.000Z' }],
      bankTopics: ['Cells', 'Energy'],
      missedOpen: 0,
      missedCleared: 0,
    })
    expect(quizzesOnly.score).toBeGreaterThan(50)
    expect(quizzesOnly.coverage).toBe(0)
    expect(quizzesOnly.status).toBe('not_ready')
  })

  it('clamps invalid counts and never reports coverage above 100', () => {
    const result = calculateReadiness({
      examAttempts: [{
        correct: 20,
        total: 10,
        createdAt: '2026-12-18T00:00:00.000Z',
        topicStats: [{ topic: 'Cells', correct: 50, total: 10 }],
      }],
      bankTopics: ['Cells'],
      missedOpen: 0,
      missedCleared: 0,
    })
    expect(result.accuracy).toBe(100)
    expect(result.coverage).toBe(100)
    expect(result.weakAreas).toEqual([])
  })

  it('reaches exam ready with a perfect full exam after early misses', () => {
    const topics = ['A', 'B']
    const result = calculateReadiness({
      examAttempts: [
        { correct: 2, total: 5, createdAt: '2026-01-01T00:00:00Z', topicStats: [{ topic: 'A', correct: 1, total: 3 }] },
        { correct: 5, total: 5, createdAt: '2026-01-02T00:00:00Z', topicStats: [{ topic: 'A', correct: 3, total: 3 }, { topic: 'B', correct: 2, total: 2 }] },
      ],
      bankTopics: topics,
      missedOpen: 0,
      missedCleared: 2,
    })
    expect(result.score).toBeGreaterThanOrEqual(90)
    expect(result.status).toBe('exam_ready')
  })
})
