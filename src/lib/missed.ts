import type { ExamQuestion, MissedQuestion } from '../types'
import type { WeakArea } from './readiness'

export function missKey(deckId: string, questionId: string): string {
  return `${deckId}:${questionId}`
}

export function recordMisses(queue: readonly MissedQuestion[], incoming: readonly MissedQuestion[]): MissedQuestion[] {
  const next = queue.map((item) => ({ ...item, choices: item.choices.map((choice) => ({ ...choice })) }))
  for (const item of incoming) {
    const index = next.findIndex((existing) => existing.deckId === item.deckId && existing.questionId === item.questionId)
    if (index < 0) {
      next.unshift({ ...item, choices: item.choices.map((choice) => ({ ...choice })), misses: Math.max(1, item.misses) })
    } else {
      const prior = next[index]
      next[index] = {
        ...prior,
        ...item,
        choices: item.choices.map((choice) => ({ ...choice })),
        misses: prior.misses + 1,
        lastMissedAt: item.lastMissedAt,
      }
    }
  }
  return next.slice(0, 200)
}

export function clearMissed(
  queue: readonly MissedQuestion[],
  keys: readonly { deckId: string; questionId: string }[],
): MissedQuestion[] {
  const drop = new Set(keys.map((key) => missKey(key.deckId, key.questionId)))
  return queue.filter((item) => !drop.has(missKey(item.deckId, item.questionId)))
}

export interface DrillItem {
  key: string
  deckId: string
  deckTitle: string
  question: ExamQuestion
  fromMiss: boolean
}

export function buildDrillQueue(input: {
  missed: readonly MissedQuestion[]
  masteredIds: readonly string[]
  decks: readonly { id: string; title: string; examQuestions: readonly ExamQuestion[] }[]
  weakTopicsByDeck: Readonly<Record<string, readonly string[]>>
  limit?: number
}): DrillItem[] {
  const mastered = new Set(input.masteredIds)
  const items: DrillItem[] = []
  const seen = new Set<string>()
  const push = (deckId: string, deckTitle: string, question: ExamQuestion, fromMiss: boolean) => {
    const key = missKey(deckId, question.id)
    if (mastered.has(key) || seen.has(key)) return
    seen.add(key)
    items.push({ key, deckId, deckTitle, question, fromMiss })
  }

  for (const miss of input.missed) {
    push(miss.deckId, input.decks.find((deck) => deck.id === miss.deckId)?.title ?? miss.topic, {
      id: miss.questionId,
      prompt: miss.prompt,
      choices: miss.choices,
      correctChoiceId: miss.correctChoiceId,
      explanation: miss.explanation,
      topic: miss.topic,
    }, true)
  }

  for (const deck of input.decks) {
    const weak = new Set(input.weakTopicsByDeck[deck.id] ?? [])
    if (weak.size === 0) continue
    for (const question of deck.examQuestions) {
      if (!weak.has(question.topic)) continue
      push(deck.id, deck.title, question, false)
    }
  }
  const limit = input.limit && input.limit > 0 ? input.limit : items.length
  return items.slice(0, limit)
}

export function weakTopicMap(
  decks: readonly { id: string; examQuestions: readonly ExamQuestion[] }[],
  areas: Readonly<Record<string, readonly WeakArea[]>>,
): Record<string, string[]> {
  const map: Record<string, string[]> = {}
  for (const deck of decks) {
    map[deck.id] = (areas[deck.id] ?? []).map((area) => area.topic)
  }
  return map
}

export function toMissed(deckId: string, question: ExamQuestion, when: string): MissedQuestion {
  return {
    id: missKey(deckId, question.id),
    deckId,
    questionId: question.id,
    prompt: question.prompt,
    choices: question.choices.map((choice) => ({ ...choice })),
    correctChoiceId: question.correctChoiceId,
    explanation: question.explanation,
    topic: question.topic,
    misses: 1,
    lastMissedAt: when,
  }
}

export function advanceDrillQueue(queue: readonly DrillItem[], currentKey: string, correct: boolean, gap = 3): DrillItem[] {
  const current = queue.find((item) => item.key === currentKey)
  const rest = queue.filter((item) => item.key !== currentKey)
  if (!current) return [...queue]
  if (correct) return rest
  if (rest.length === 0) return [current]
  const insertAt = Math.min(Math.max(1, gap), rest.length)
  return [...rest.slice(0, insertAt), current, ...rest.slice(insertAt)]
}

/** Open misses that still belong to a question in the deck's current bank; stale ones must not hold readiness back. */
export function openMissCount(
  missed: readonly MissedQuestion[],
  deckId: string,
  bank: readonly { id: string }[],
): number {
  const ids = new Set(bank.map((question) => question.id))
  return missed.filter((item) => item.deckId === deckId && ids.has(item.questionId)).length
}
