import { describe, expect, it } from 'vitest'
import { advanceDrillQueue, buildDrillQueue, clearMissed, recordMisses, toMissed } from './missed'
import type { ExamQuestion } from '../types'

const question = (id: string, topic: string): ExamQuestion => ({
  id,
  prompt: `Question ${id}?`,
  choices: [
    { id: `${id}:ok`, text: 'Right' },
    { id: `${id}:d0`, text: 'Wrong A' },
    { id: `${id}:d1`, text: 'Wrong B' },
    { id: `${id}:d2`, text: 'Wrong C' },
  ],
  correctChoiceId: `${id}:ok`,
  explanation: 'Because the notes say so.',
  topic,
})

describe('missed-question drills', () => {
  it('queues a miss, increments repeats, and clears it after a correct answer', () => {
    const first = toMissed('deck-1', question('q1', 'Cells'), '2026-12-18T00:00:00.000Z')
    const queued = recordMisses([], [first])
    expect(queued).toHaveLength(1)
    expect(queued[0]?.misses).toBe(1)
    const again = recordMisses(queued, [{ ...first, lastMissedAt: '2026-12-18T01:00:00.000Z' }])
    expect(again[0]?.misses).toBe(2)
    expect(clearMissed(again, [{ deckId: 'deck-1', questionId: 'q1' }])).toEqual([])
  })

  it('drills missed items and weak-area questions, then drops mastered ones', () => {
    const cells = question('q1', 'Cells')
    const energy = question('q2', 'Energy')
    const missed = toMissed('deck-1', cells, '2026-12-18T00:00:00.000Z')
    const queue = buildDrillQueue({
      missed: [missed],
      masteredIds: [],
      decks: [{ id: 'deck-1', title: 'Bio', examQuestions: [cells, energy] }],
      weakTopicsByDeck: { 'deck-1': ['Energy'] },
    })
    expect(queue.map((item) => item.question.id)).toEqual(['q1', 'q2'])
    expect(queue[0]?.fromMiss).toBe(true)
    expect(queue[1]?.fromMiss).toBe(false)

    const after = buildDrillQueue({
      missed: clearMissed([missed], [{ deckId: 'deck-1', questionId: 'q1' }]),
      masteredIds: ['deck-1:q1', 'deck-1:q2'],
      decks: [{ id: 'deck-1', title: 'Bio', examQuestions: [cells, energy] }],
      weakTopicsByDeck: { 'deck-1': ['Energy'] },
    })
    expect(after).toEqual([])
  })

  it('moves a missed question later and never repeats it immediately when another remains', () => {
    const cells = question('q1', 'Cells')
    const energy = question('q2', 'Energy')
    const queue = buildDrillQueue({
      missed: [toMissed('deck-1', cells, '2026-12-18T00:00:00.000Z'), toMissed('deck-1', energy, '2026-12-18T00:00:00.000Z')],
      masteredIds: [],
      decks: [{ id: 'deck-1', title: 'Bio', examQuestions: [cells, energy] }],
      weakTopicsByDeck: {},
    })
    const afterMiss = advanceDrillQueue(queue, queue[0]!.key, false, 3)
    expect(afterMiss[0]?.key).not.toBe(queue[0]?.key)
    expect(afterMiss.map((item) => item.key)).toContain(queue[0]?.key)
    const afterHit = advanceDrillQueue(afterMiss, afterMiss[0]!.key, true)
    expect(afterHit.some((item) => item.key === afterMiss[0]?.key)).toBe(false)
  })

  it('caps the generated daily drill queue', () => {
    const items = buildDrillQueue({
      missed: [],
      masteredIds: [],
      decks: [{
        id: 'deck-1',
        title: 'Bio',
        examQuestions: ['1', '2', '3', '4', '5', '6', '7', '8', '9', '10', '11'].map((id) =>
          question(id, 'Cells'),
        ),
      }],
      weakTopicsByDeck: { 'deck-1': ['Cells'] },
      limit: 10,
    })
    expect(items).toHaveLength(10)
  })
})
