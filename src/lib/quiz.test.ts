import { describe, expect, it } from 'vitest'
import { buildQuiz, scoreQuiz } from './quiz'

const cards = [
  { id: 'a', front: 'Q1', back: 'Alpha answer', explanation: 'Because alpha' },
  { id: 'b', front: 'Q2', back: 'Beta answer', explanation: 'Because beta' },
  { id: 'c', front: 'Q3', back: 'Gamma answer', explanation: 'Because gamma' },
  { id: 'd', front: 'Q4', back: 'Delta answer', explanation: 'Because delta' },
  { id: 'e', front: 'Q5', back: 'Epsilon answer', explanation: 'Because epsilon' },
]

describe('quiz scoring', () => {
  it('scores an empty quiz as zero', () => {
    expect(scoreQuiz([])).toEqual({ correct: 0, total: 0, percent: 0, missed: 0, avgSeconds: 0 })
  })

  it('rounds the percent and the average time', () => {
    expect(
      scoreQuiz([
        { cardId: 'a', correct: true, elapsedMs: 10_000 },
        { cardId: 'b', correct: false, elapsedMs: 20_000 },
        { cardId: 'c', correct: true, elapsedMs: 0 },
      ]),
    ).toEqual({ correct: 2, total: 3, percent: 67, missed: 1, avgSeconds: 10 })
  })

  it('counts a timeout as a miss', () => {
    const score = scoreQuiz([{ cardId: 'a', correct: false, elapsedMs: 30_000 }])
    expect(score.percent).toBe(0)
    expect(score.missed).toBe(1)
    expect(score.correct).toBe(0)
  })
})

describe('quiz building', () => {
  it('builds a deterministic quiz with one correct choice per question', () => {
    const first = buildQuiz(cards, { seed: 'deck-1', language: 'en', limit: 4 })
    const second = buildQuiz(cards, { seed: 'deck-1', language: 'en', limit: 4 })
    expect(first).toEqual(second)
    expect(first).toHaveLength(4)
    for (const question of first) {
      expect(question.choices).toHaveLength(4)
      const correct = question.choices.filter((choice) => choice.id === question.correctChoiceId)
      expect(correct).toHaveLength(1)
      expect(correct[0]?.text).toBe(cards.find((card) => card.id === question.cardId)?.back)
      expect(new Set(question.choices.map((choice) => choice.text)).size).toBe(4)
    }
  })

  it('pads a short deck with filler choices in the requested language', () => {
    const quiz = buildQuiz(cards.slice(0, 2), { seed: 'short', language: 'es', limit: 8 })
    expect(quiz).toHaveLength(2)
    expect(quiz[0]?.choices).toHaveLength(4)
    const texts = quiz[0]?.choices.map((choice) => choice.text) ?? []
    expect(texts.some((text) => text === 'Ninguna de las otras opciones' || text === 'Esto no está en el mazo')).toBe(
      true,
    )
  })
})
