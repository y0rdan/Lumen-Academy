import { EXAM_QUESTION_CAP } from './studyPack'
import type { ExamAttempt, ExamQuestion, GuideSection, MissedQuestion, StudyGuide, TopicStat } from '../types'

function clip(value: unknown, max: number): string {
  if (typeof value !== 'string') return ''
  return value.trim().slice(0, max)
}

function asRecord(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' ? (value as Record<string, unknown>) : null
}

export function parseExamQuestions(value: unknown): ExamQuestion[] {
  if (!Array.isArray(value)) return []
  const questions: ExamQuestion[] = []
  for (const item of value.slice(0, EXAM_QUESTION_CAP)) {
    const record = asRecord(item)
    if (!record) continue
    const prompt = clip(record.prompt, 300)
    const id = clip(record.id, 80)
    const correctChoiceId = clip(record.correctChoiceId, 80)
    const explanation = clip(record.explanation, 500)
    const topic = clip(record.topic, 80)
    if (!id || prompt.length < 2 || !correctChoiceId || !topic) continue
    const choices: ExamQuestion['choices'] = []
    if (Array.isArray(record.choices)) {
      for (const choice of record.choices.slice(0, 4)) {
        const row = asRecord(choice)
        if (!row) continue
        const choiceId = clip(row.id, 80)
        const text = clip(row.text, 300)
        if (!choiceId || text.length < 1) continue
        choices.push({ id: choiceId, text })
      }
    }
    if (choices.length !== 4 || !choices.some((choice) => choice.id === correctChoiceId)) continue
    questions.push({ id, prompt, choices, correctChoiceId, explanation, topic })
  }
  return questions
}

export function parseStudyGuide(value: unknown): StudyGuide | null {
  const record = asRecord(value)
  if (!record) return null
  const summary = clip(record.summary, 600)
  if (!summary || !Array.isArray(record.sections)) return null
  const sections: GuideSection[] = []
  for (const item of record.sections.slice(0, 8)) {
    const section = asRecord(item)
    if (!section) continue
    const title = clip(section.title, 80)
    const id = clip(section.id, 80) || `sec_${sections.length}`
    if (!title) continue
    const takeaways = stringList(section.takeaways, 6, 240)
    const formulas = stringList(section.formulas, 4, 200)
    const examTips = stringList(section.examTips, 4, 240)
    const terms: GuideSection['terms'] = []
    if (Array.isArray(section.terms)) {
      for (const termValue of section.terms.slice(0, 8)) {
        const term = asRecord(termValue)
        if (!term) continue
        const name = clip(term.term, 80)
        const definition = clip(term.definition, 300)
        if (!name || !definition) continue
        terms.push({ term: name, definition })
      }
    }
    if (takeaways.length === 0 && terms.length === 0) continue
    sections.push({ id, title, takeaways, terms, formulas, examTips })
  }
  if (sections.length === 0) return null
  return { summary, sections }
}

function stringList(value: unknown, max: number, itemMax: number): string[] {
  if (!Array.isArray(value)) return []
  const out: string[] = []
  for (const item of value) {
    const text = clip(item, itemMax)
    if (text.length < 2) continue
    out.push(text)
    if (out.length >= max) break
  }
  return out
}

function parseTopicStats(value: unknown): TopicStat[] {
  if (!Array.isArray(value)) return []
  const stats: TopicStat[] = []
  for (const item of value.slice(0, 24)) {
    const record = asRecord(item)
    if (!record) continue
    const topic = clip(record.topic, 80)
    if (!topic) continue
    stats.push({
      topic,
      correct: number(record.correct),
      total: number(record.total),
    })
  }
  return stats
}

function number(value: unknown): number {
  return typeof value === 'number' && Number.isFinite(value) ? Math.max(0, Math.round(value)) : 0
}

export function parseExamAttempts(value: unknown): ExamAttempt[] {
  if (!Array.isArray(value)) return []
  const attempts: ExamAttempt[] = []
  for (const item of value.slice(0, 30)) {
    const record = asRecord(item)
    if (!record) continue
    const id = clip(record.id, 80)
    if (!id) continue
    const mode = record.mode === 'timed' ? 'timed' : 'practice'
    attempts.push({
      id,
      deckId: typeof record.deckId === 'string' ? record.deckId.slice(0, 80) : null,
      mode,
      correct: number(record.correct),
      total: number(record.total),
      durationMs: number(record.durationMs),
      readiness: Math.min(100, number(record.readiness)),
      topicStats: parseTopicStats(record.topicStats),
      missedIds: stringList(record.missedIds, 20, 80),
      createdAt: clip(record.createdAt, 40) || new Date().toISOString(),
    })
  }
  return attempts
}

export function parseMissed(value: unknown): MissedQuestion[] {
  if (!Array.isArray(value)) return []
  const items: MissedQuestion[] = []
  for (const item of value.slice(0, 200)) {
    const record = asRecord(item)
    if (!record) continue
    const deckId = clip(record.deckId, 80)
    const questionId = clip(record.questionId, 80)
    const prompt = clip(record.prompt, 300)
    const correctChoiceId = clip(record.correctChoiceId, 80)
    if (!deckId || !questionId || prompt.length < 2 || !correctChoiceId) continue
    const choices: MissedQuestion['choices'] = []
    if (Array.isArray(record.choices)) {
      for (const choice of record.choices.slice(0, 4)) {
        const row = asRecord(choice)
        if (!row) continue
        const id = clip(row.id, 80)
        const text = clip(row.text, 300)
        if (!id || !text) continue
        choices.push({ id, text })
      }
    }
    if (choices.length < 2) continue
    items.push({
      id: clip(record.id, 120) || `${deckId}:${questionId}`,
      deckId,
      questionId,
      prompt,
      choices,
      correctChoiceId,
      explanation: clip(record.explanation, 500),
      topic: clip(record.topic, 80) || 'Core ideas',
      misses: Math.max(1, number(record.misses)),
      lastMissedAt: clip(record.lastMissedAt, 40) || new Date().toISOString(),
    })
  }
  return items
}

export function parseMasteredIds(value: unknown): string[] {
  return stringList(value, 400, 160)
}

export function mergeExamAttempts(current: ExamAttempt[], incoming: ExamAttempt[]): ExamAttempt[] {
  const byId = new Map<string, ExamAttempt>()
  for (const attempt of [...incoming, ...current]) byId.set(attempt.id, attempt)
  return [...byId.values()].sort((a, b) => (a.createdAt < b.createdAt ? 1 : -1)).slice(0, 30)
}

export function mergeMastered(current: string[], incoming: string[], incomingMisses: MissedQuestion[]): string[] {
  const mastered = new Set([...current, ...incoming])
  for (const item of incomingMisses) mastered.delete(`${item.deckId}:${item.questionId}`)
  return [...mastered].slice(0, 400)
}

export function mergeMissed(current: MissedQuestion[], incoming: MissedQuestion[], mastered: readonly string[]): MissedQuestion[] {
  const blocked = new Set(mastered)
  const map = new Map<string, MissedQuestion>()
  for (const item of [...current, ...incoming]) {
    const key = `${item.deckId}:${item.questionId}`
    if (blocked.has(key)) continue
    const prior = map.get(key)
    if (!prior || item.lastMissedAt >= prior.lastMissedAt) {
      map.set(key, { ...item, misses: Math.max(item.misses, prior?.misses ?? 0) })
    } else if (item.misses > prior.misses) {
      map.set(key, { ...prior, misses: item.misses })
    }
  }
  return [...map.values()].slice(0, 200)
}
