import type { Locale } from '../types'
import { seededShuffle } from './seed'

export const QUESTION_LIMIT_MS = 30_000

export interface QuizCard {
  id: string
  front: string
  back: string
  explanation: string
}

export interface QuizChoice {
  id: string
  text: string
}

export interface QuizQuestion {
  cardId: string
  prompt: string
  choices: QuizChoice[]
  correctChoiceId: string
  explanation: string
}

export interface QuizAnswer {
  cardId: string
  correct: boolean
  elapsedMs: number
}

export interface QuizScore {
  correct: number
  total: number
  percent: number
  missed: number
  avgSeconds: number
}

const FILLERS: Record<Locale, readonly string[]> = {
  en: ['None of the other statements', 'This is not in the deck', 'The notes do not say this'],
  es: ['Ninguna de las otras opciones', 'Esto no está en el mazo', 'Los apuntes no dicen esto'],
}

export function scoreQuiz(answers: readonly QuizAnswer[]): QuizScore {
  const total = answers.length
  const correct = answers.filter((answer) => answer.correct).length
  const missed = total - correct
  const percent = total === 0 ? 0 : Math.round((correct / total) * 100)
  const avgSeconds =
    total === 0 ? 0 : Math.round(answers.reduce((sum, answer) => sum + answer.elapsedMs, 0) / total / 1000)
  return { correct, total, percent, missed, avgSeconds }
}

export function buildQuiz(
  cards: readonly QuizCard[],
  options: { seed: string; language: Locale; limit?: number },
): QuizQuestion[] {
  const limit = options.limit ?? 8
  const picked = seededShuffle(cards, options.seed).slice(0, Math.min(limit, cards.length))
  return picked.map((card) => {
    const correctText = card.back.trim()
    const pool = [
      ...new Set(
        cards
          .filter((other) => other.id !== card.id)
          .map((other) => other.back.trim())
          .filter((text) => text.length > 0 && text !== correctText),
      ),
    ]
    const distractors = seededShuffle(pool, `${options.seed}:${card.id}`).slice(0, 3)
    let fillerIndex = 0
    while (distractors.length < 3) {
      const filler = FILLERS[options.language][fillerIndex % FILLERS[options.language].length]
      fillerIndex += 1
      if (filler !== correctText && !distractors.includes(filler)) distractors.push(filler)
      if (fillerIndex > 8) break
    }
    const choices = seededShuffle(
      [
        { id: `${card.id}:ok`, text: correctText },
        ...distractors.map((text, index) => ({ id: `${card.id}:d${index}`, text })),
      ],
      `${options.seed}:choices:${card.id}`,
    )
    return {
      cardId: card.id,
      prompt: card.front,
      choices,
      correctChoiceId: `${card.id}:ok`,
      explanation: card.explanation.trim() || correctText,
    }
  })
}
