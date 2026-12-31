import type { TopicStat } from '../types'

export type ReadinessStatus = 'not_ready' | 'getting_close' | 'exam_ready'

export interface ReadinessAttempt {
  correct: number
  total: number
  createdAt: string
  topicStats?: TopicStat[]
}

export interface WeakArea {
  topic: string
  correct: number
  total: number
  accuracy: number
}

export interface ReadinessResult {
  score: number
  status: ReadinessStatus
  accuracy: number
  coverage: number
  mastery: number
  weakAreas: WeakArea[]
  uncovered: string[]
}

function clamp(value: number): number {
  if (!Number.isFinite(value)) return 0
  return Math.max(0, Math.min(100, Math.round(value)))
}

function ratio(correct: number, total: number): number {
  if (total <= 0) return 0
  return Math.max(0, Math.min(1, Math.max(0, correct) / total))
}

export function calculateReadiness(input: {
  examAttempts?: ReadinessAttempt[]
  quizAttempts?: ReadinessAttempt[]
  bankTopics?: string[]
  missedOpen?: number
  missedCleared?: number
}): ReadinessResult {
  const attempts = [...(input.examAttempts ?? []), ...(input.quizAttempts ?? [])]
    .filter((attempt) => attempt.total > 0)
    .sort((a, b) => (a.createdAt < b.createdAt ? -1 : a.createdAt > b.createdAt ? 1 : 0))

  let accuracy = 0
  if (attempts.length > 0) {
    let weighted = 0
    let weightSum = 0
    attempts.forEach((attempt, index) => {
      const weight = index + 1
      weighted += ratio(attempt.correct, attempt.total) * weight
      weightSum += weight
    })
    // The latest attempt counts most so a strong retake is not dragged down by early misses.
    const latest = attempts[attempts.length - 1]
    accuracy = clamp(ratio(latest.correct, latest.total) * 100 * 0.6 + (weighted / weightSum) * 100 * 0.4)
  }

  const topicTotals = new Map<string, { correct: number; total: number }>()
  for (const attempt of [...(input.examAttempts ?? []), ...(input.quizAttempts ?? [])]) {
    for (const stat of attempt.topicStats ?? []) {
      const topic = stat.topic.trim()
      if (!topic || stat.total <= 0) continue
      const current = topicTotals.get(topic) ?? { correct: 0, total: 0 }
      const total = Math.max(0, stat.total)
      const correct = Math.max(0, Math.min(total, stat.correct))
      current.correct += correct
      current.total += total
      topicTotals.set(topic, current)
    }
  }

  const seen = new Set([...topicTotals.keys()])
  const bank = [...new Set((input.bankTopics ?? []).map((topic) => topic.trim()).filter(Boolean))]
  const denominator = bank.length > 0 ? bank.length : seen.size
  const numerator = bank.length > 0 ? bank.filter((topic) => seen.has(topic)).length : seen.size
  const coverage = denominator === 0 ? 0 : clamp((numerator / denominator) * 100)
  const uncovered = bank.filter((topic) => !seen.has(topic))

  const newest = attempts.length > 0 ? attempts[attempts.length - 1] : null
  const recent = newest ? clamp(ratio(newest.correct, newest.total) * 100) : 0
  const open = Math.max(0, input.missedOpen ?? 0)
  const cleared = Math.max(0, input.missedCleared ?? 0)
  const repair = open + cleared === 0 ? 1 : cleared / (open + cleared)
  const mastery = attempts.length === 0 ? 0 : clamp(recent * 0.75 + repair * 100 * 0.25)

  const score = attempts.length === 0 ? 0 : clamp(accuracy * 0.5 + coverage * 0.25 + mastery * 0.25)
  const coveredEnough = bank.length === 0 || coverage >= 60
  const startedTopics = bank.length === 0 || coverage >= 30
  const status: ReadinessStatus =
    score >= 80 && accuracy >= 75 && coveredEnough ? 'exam_ready' : score >= 50 && startedTopics ? 'getting_close' : 'not_ready'

  const weakAreas = [...topicTotals.entries()]
    .map(([topic, stat]) => ({
      topic,
      correct: stat.correct,
      total: stat.total,
      accuracy: clamp(ratio(stat.correct, stat.total) * 100),
    }))
    .filter((area) => area.accuracy < 70)
    .sort((a, b) => a.accuracy - b.accuracy || a.topic.localeCompare(b.topic))

  return { score, status, accuracy, coverage, mastery, weakAreas, uncovered }
}

export function readinessKey(status: ReadinessStatus): 'statusNotReady' | 'statusClose' | 'statusReady' {
  if (status === 'exam_ready') return 'statusReady'
  if (status === 'getting_close') return 'statusClose'
  return 'statusNotReady'
}
